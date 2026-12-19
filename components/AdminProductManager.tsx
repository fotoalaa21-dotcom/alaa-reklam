import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Product, Variant, Category, Lang, ActivityLog } from '../types';
import { CATEGORIES, OFFICIAL_UMBRELLAS, PRODUCTS_DB } from '../constants';
import { semanticSearchProducts } from '../searchUtils';
import { useCurrency } from '../CurrencyContext';
import { triggerActionPopup } from '../utils/actionPopup';
import {
  saveProductToFirestore,
  saveProductsBatchToFirestore,
  listenToCategoryOverrides,
  hydrateAdminPrivateFinancials,
  fetchSingleProductPrivateFinancials
} from '../firebaseService';
import {
  deleteProductFromFirestore,
  deleteProductsBatchFromFirestore,
  saveActivityLogToFirestore,
  purgeProductsAndSetupMasterTemplate,
  saveCategoryOverridesToFirestore
} from '../adminFirebaseService';
import {
  generateProductsXlsxBlob,
  generateProductsCsv,
  syncAndApplyGoogleSheet,
  inferCategoryIdFromSubCat,
  resolveEnrichedSubCatTreePath
} from '../utils/excelProductSync';
import { hasProductAssignedSupplier, sanitizeExternalSupplierUrl } from '../utils/excelProductValidation';
import { getProductSubFolderTitleAr } from '../utils/productFolderGrouping';
import { resolveEffectiveFieldInstallEnabled } from '../utils/productSpecs';
import { uploadProductStudioImage, getOptimizedImageUrl, buildProductStudioAssetIdentity } from '../utils/cloudinary';
import { sanitizeDemoUrl } from '../utils/digitalSubscription';
import { authFetch } from '../utils/authFetch';
import {
  detectNeedsLocalization,
  isTextMissingArabicOrTurkish,
  localizeAndProofreadBatch,
  LocalizableProductPayload
} from '../utils/productLocalizationAI';
import { isPlaceholderImage, NO_IMAGE_PLACEHOLDER_SVG, resolveAlaaHouseSamplePhoto, resolveCloudinaryCatalogUrl } from '../utils/productImageHelper';
import {
  getProductQuantityVariantsInfo,
  syncImageAcrossQuantityVariants,
  findQuantitySiblingProducts,
  findSameModelDifferentSizeProducts,
} from '../utils/productQuantityFamily';
import { ProductPromoBadgesStack } from './ProductPromoBadge';

const AdminCuratedBundlesManager = React.lazy(() =>
  import('./AdminCuratedBundlesManager').then((m) => ({ default: m.AdminCuratedBundlesManager }))
);
const excelSheetModulePromise = import('./AdminProductsExcelSheet');
const AdminProductsExcelSheet = React.lazy(() =>
  excelSheetModulePromise.then((m) => ({ default: m.AdminProductsExcelSheet }))
);
const ProductPage = React.lazy(() =>
  import('./ProductPage').then((m) => ({ default: m.ProductPage }))
);
const SimplifiedContentManagerModal = React.lazy(() =>
  import('./SimplifiedContentManagerModal').then((m) => ({ default: m.SimplifiedContentManagerModal }))
);
const AdminBadgesAdvisorModal = React.lazy(() =>
  import('./AdminBadgesAdvisorModal').then((m) => ({ default: m.AdminBadgesAdvisorModal }))
);
const AdminCatalogPromptStudioModal = React.lazy(() =>
  import('./AdminCatalogPromptStudioModal').then((m) => ({ default: m.AdminCatalogPromptStudioModal }))
);

export interface ProductFinancialAnalysis {
  sellingPrice: number; // Column J
  turmatsanCost?: number;
  sentezCost?: number;
  toramanCost?: number;
  vinilturkCostTRY?: number;
  vinilturkCostUSD?: number;
  teknobaskiCostTRY?: number;
  teknobaskiCostUSD?: number;
  prestijCostTRY?: number;
  prestijCostUSD?: number;
  rifCostTRY?: number;
  rifCostUSD?: number;
  customSuppliers: { name: string; costTRY?: number; costUSD?: number; effectiveCostTRY: number }[];
  otherSuppliers: { name: string; cost: number }[];
  cheapestCost?: number;
  cheapestSupplierKey?: string;
  cheapestSupplierName?: string;
  netProfit?: number; // Selling Price - Cheapest Cost
  profitMarginPercent?: number; // (Net Profit / Selling Price) * 100
  isLoss?: boolean;
}

export function getProductFinancialAnalysis(prod: Product, usdRate: number = 34.50): ProductFinancialAnalysis {
  const sellingPrice = Number(prod.price) || 0;

  let turmatsanCost: number | undefined = 
    prod.supplierTurmatsanCostTRY !== undefined && prod.supplierTurmatsanCostTRY !== null && Number(prod.supplierTurmatsanCostTRY) > 0
      ? Number(prod.supplierTurmatsanCostTRY)
      : undefined;

  let sentezCost: number | undefined = 
    prod.supplierSentezCostTRY !== undefined && prod.supplierSentezCostTRY !== null && Number(prod.supplierSentezCostTRY) > 0
      ? Number(prod.supplierSentezCostTRY)
      : undefined;

  let toramanCost: number | undefined = 
    prod.supplierToramanCostTRY !== undefined && prod.supplierToramanCostTRY !== null && Number(prod.supplierToramanCostTRY) > 0
      ? Number(prod.supplierToramanCostTRY)
      : undefined;

  let vinilturkCostTRY: number | undefined =
    prod.supplierVinilturkCostTRY !== undefined && prod.supplierVinilturkCostTRY !== null && Number(prod.supplierVinilturkCostTRY) > 0
      ? Number(prod.supplierVinilturkCostTRY)
      : undefined;

  let vinilturkCostUSD: number | undefined =
    prod.supplierVinilturkCostUSD !== undefined && prod.supplierVinilturkCostUSD !== null && Number(prod.supplierVinilturkCostUSD) > 0
      ? Number(prod.supplierVinilturkCostUSD)
      : undefined;

  let teknobaskiCostTRY: number | undefined =
    prod.supplierTeknobaskiCostTRY !== undefined && prod.supplierTeknobaskiCostTRY !== null && Number(prod.supplierTeknobaskiCostTRY) > 0
      ? Number(prod.supplierTeknobaskiCostTRY)
      : undefined;

  let teknobaskiCostUSD: number | undefined =
    prod.supplierTeknobaskiCostUSD !== undefined && prod.supplierTeknobaskiCostUSD !== null && Number(prod.supplierTeknobaskiCostUSD) > 0
      ? Number(prod.supplierTeknobaskiCostUSD)
      : undefined;

  let prestijCostTRY: number | undefined =
    prod.supplierPrestijCostTRY !== undefined && prod.supplierPrestijCostTRY !== null && Number(prod.supplierPrestijCostTRY) > 0
      ? Number(prod.supplierPrestijCostTRY)
      : undefined;

  let prestijCostUSD: number | undefined =
    prod.supplierPrestijCostUSD !== undefined && prod.supplierPrestijCostUSD !== null && Number(prod.supplierPrestijCostUSD) > 0
      ? Number(prod.supplierPrestijCostUSD)
      : undefined;

  let rifCostTRY: number | undefined =
    prod.supplierRifCostTRY !== undefined && prod.supplierRifCostTRY !== null && Number(prod.supplierRifCostTRY) > 0
      ? Number(prod.supplierRifCostTRY)
      : undefined;

  let rifCostUSD: number | undefined =
    prod.supplierRifCostUSD !== undefined && prod.supplierRifCostUSD !== null && Number(prod.supplierRifCostUSD) > 0
      ? Number(prod.supplierRifCostUSD)
      : undefined;

  const customSuppliersProcessed: { name: string; costTRY?: number; costUSD?: number; effectiveCostTRY: number }[] = [];
  if (prod.customSuppliers && Array.isArray(prod.customSuppliers)) {
    prod.customSuppliers.forEach(cs => {
      const name = cs.name?.trim();
      const costTRY = cs.costTRY && Number(cs.costTRY) > 0 ? Number(cs.costTRY) : undefined;
      const costUSD = cs.costUSD && Number(cs.costUSD) > 0 ? Number(cs.costUSD) : undefined;
      let eff = costTRY;
      if (eff === undefined && costUSD !== undefined) {
        eff = costUSD * usdRate;
      }
      if (name && eff !== undefined && eff > 0) {
        customSuppliersProcessed.push({ name, costTRY, costUSD, effectiveCostTRY: eff });
      }
    });
  }

  const otherSuppliers: { name: string; cost: number }[] = [];

  const checkSupplier = (name?: string, cost?: number) => {
    if (cost === undefined || cost === null || Number(cost) <= 0) return;
    const cleanName = (name || '').trim();
    const lower = cleanName.toLowerCase();
    const numCost = Number(cost);

    if (lower.includes('toraman') || lower.includes('تورامان')) {
      if (toramanCost === undefined || numCost < toramanCost) toramanCost = numCost;
    } else if (lower.includes('turmat') || lower.includes('türmat') || lower.includes('تورماتسان')) {
      if (turmatsanCost === undefined || numCost < turmatsanCost) turmatsanCost = numCost;
    } else if (lower.includes('sentez') || lower.includes('سنتيز')) {
      if (sentezCost === undefined || numCost < sentezCost) sentezCost = numCost;
    } else if (lower.includes('vinil') || lower.includes('فينيل')) {
      if (vinilturkCostTRY === undefined || numCost < vinilturkCostTRY) vinilturkCostTRY = numCost;
    } else if (lower.includes('prestij') || lower.includes('برستيج')) {
      if (prestijCostTRY === undefined || numCost < prestijCostTRY) prestijCostTRY = numCost;
    } else if (lower.includes('teknobaski') || lower.includes('تكنوباسكي')) {
      if (teknobaskiCostTRY === undefined || numCost < teknobaskiCostTRY) teknobaskiCostTRY = numCost;
    } else if (lower === 'rif' || lower.includes('rif ') || lower.includes('ريف')) {
      if (rifCostTRY === undefined || numCost < rifCostTRY) rifCostTRY = numCost;
    } else if (cleanName) {
      otherSuppliers.push({ name: cleanName, cost: numCost });
    }
  };

  checkSupplier(prod.supplier1Name, prod.supplier1CostTRY);
  checkSupplier(prod.supplier2Name, prod.supplier2CostTRY);
  checkSupplier(prod.supplier3Name, prod.supplier3CostTRY);

  if (
    turmatsanCost === undefined &&
    sentezCost === undefined &&
    toramanCost === undefined &&
    vinilturkCostTRY === undefined &&
    vinilturkCostUSD === undefined &&
    teknobaskiCostTRY === undefined &&
    teknobaskiCostUSD === undefined &&
    prestijCostTRY === undefined &&
    prestijCostUSD === undefined &&
    rifCostTRY === undefined &&
    rifCostUSD === undefined &&
    customSuppliersProcessed.length === 0 &&
    otherSuppliers.length === 0
  ) {
    if (prod.costPriceTRY !== undefined && prod.costPriceTRY !== null && Number(prod.costPriceTRY) > 0) {
      const sup = prod.supplier?.trim() || 'المورد المسجل';
      otherSuppliers.push({ name: sup, cost: Number(prod.costPriceTRY) });
    } else if (prod.costPriceUSD !== undefined && prod.costPriceUSD !== null && Number(prod.costPriceUSD) > 0) {
      const sup = prod.supplier?.trim() || 'المورد المسجل ($)';
      otherSuppliers.push({ name: sup, cost: Number(prod.costPriceUSD) * usdRate });
    }
  }

  const candidates: { key: string; name: string; cost: number }[] = [];
  // المطبوعات الورقية: Turmatsan -> SENTEZ -> Toraman
  if (turmatsanCost !== undefined) candidates.push({ key: 'turmatsan', name: 'Turmatsan', cost: turmatsanCost });
  if (sentezCost !== undefined) candidates.push({ key: 'sentez', name: 'SENTEZ', cost: sentezCost });
  if (toramanCost !== undefined) candidates.push({ key: 'toraman', name: 'Toraman', cost: toramanCost });

  // مطبوعات الديجيتال: Vinilturk -> teknobaski -> Prestij -> rif
  // Vinilturk TRY vs USD
  let effectiveVinilturkCost: number | undefined = vinilturkCostTRY;
  if (vinilturkCostUSD !== undefined) {
    const converted = vinilturkCostUSD * usdRate;
    if (effectiveVinilturkCost === undefined || converted < effectiveVinilturkCost) {
      effectiveVinilturkCost = converted;
    }
  }
  if (effectiveVinilturkCost !== undefined) {
    candidates.push({ key: 'vinilturk', name: 'Vinilturk', cost: effectiveVinilturkCost });
  }

  // teknobaski TRY vs USD
  let effectiveTeknobaskiCost: number | undefined = teknobaskiCostTRY;
  if (teknobaskiCostUSD !== undefined) {
    const converted = teknobaskiCostUSD * usdRate;
    if (effectiveTeknobaskiCost === undefined || converted < effectiveTeknobaskiCost) {
      effectiveTeknobaskiCost = converted;
    }
  }
  if (effectiveTeknobaskiCost !== undefined) {
    candidates.push({ key: 'teknobaski', name: 'teknobaski', cost: effectiveTeknobaskiCost });
  }

  // Prestij TRY vs USD
  let effectivePrestijCost: number | undefined = prestijCostTRY;
  if (prestijCostUSD !== undefined) {
    const converted = prestijCostUSD * usdRate;
    if (effectivePrestijCost === undefined || converted < effectivePrestijCost) {
      effectivePrestijCost = converted;
    }
  }
  if (effectivePrestijCost !== undefined) {
    candidates.push({ key: 'prestij', name: 'Prestij', cost: effectivePrestijCost });
  }

  // rif TRY vs USD
  let effectiveRifCost: number | undefined = rifCostTRY;
  if (rifCostUSD !== undefined) {
    const converted = rifCostUSD * usdRate;
    if (effectiveRifCost === undefined || converted < effectiveRifCost) {
      effectiveRifCost = converted;
    }
  }
  if (effectiveRifCost !== undefined) {
    candidates.push({ key: 'rif', name: 'rif', cost: effectiveRifCost });
  }

  // Custom Suppliers
  customSuppliersProcessed.forEach(cs => {
    candidates.push({ key: `custom_${cs.name}`, name: cs.name, cost: cs.effectiveCostTRY });
  });

  // Other Suppliers
  otherSuppliers.forEach(s => candidates.push({ key: 'other', name: s.name, cost: s.cost }));

  let cheapestCost: number | undefined = undefined;
  let cheapestSupplierKey: string | undefined = undefined;
  let cheapestSupplierName: string | undefined = undefined;

  if (candidates.length > 0) {
    candidates.sort((a, b) => a.cost - b.cost);
    cheapestCost = candidates[0].cost;
    cheapestSupplierKey = candidates[0].key;
    cheapestSupplierName = candidates[0].name;
  }

  const netProfit = cheapestCost !== undefined ? sellingPrice - cheapestCost : undefined;
  const profitMarginPercent = (cheapestCost !== undefined && sellingPrice > 0)
    ? Math.round((netProfit! / sellingPrice) * 100)
    : undefined;

  const isLoss = netProfit !== undefined && netProfit < 0;

  return {
    sellingPrice,
    turmatsanCost,
    sentezCost,
    toramanCost,
    vinilturkCostTRY,
    vinilturkCostUSD,
    teknobaskiCostTRY,
    teknobaskiCostUSD,
    prestijCostTRY,
    prestijCostUSD,
    rifCostTRY,
    rifCostUSD,
    customSuppliers: customSuppliersProcessed,
    otherSuppliers,
    cheapestCost,
    cheapestSupplierKey,
    cheapestSupplierName,
    netProfit,
    profitMarginPercent,
    isLoss
  };
}

interface AdminProductManagerProps {
  lang: Lang;
  products: Product[];
  setProducts: React.Dispatch<React.SetStateAction<Product[]>>;
  showToast: (message: string, type: 'success' | 'error' | 'info') => void;
  currentUser?: any;
  onOpenExcelSyncModal: () => void;
  subView?: 'catalog' | 'excel_sheet' | 'categories' | 'financial' | 'bundles' | 'excel_sync';
  setSubView?: (view: 'catalog' | 'excel_sheet' | 'categories' | 'financial' | 'bundles' | 'excel_sync') => void;
  openAddProductTrigger?: number;
  resetEditorTrigger?: number;
}

export const AdminProductManager: React.FC<AdminProductManagerProps> = ({
  lang,
  products,
  setProducts,
  showToast,
  currentUser,
  onOpenExcelSyncModal,
  subView = 'catalog',
  setSubView,
  openAddProductTrigger,
  resetEditorTrigger
}) => {
  // Active View Mode synced with prop
  const [activeViewMode, setActiveViewMode] = useState<'catalog' | 'categories' | 'financial' | 'bundles'>(
    subView === 'financial' ? 'financial' : (subView === 'categories' ? 'categories' : (subView === 'bundles' ? 'bundles' : 'catalog'))
  );
  const [catalogDisplayMode, setCatalogDisplayMode] = useState<'cards' | 'excel'>(() => {
    try {
      localStorage.removeItem('alaa_catalog_display_mode_v1');
    } catch {}
    return subView === 'excel_sheet' ? 'excel' : 'cards';
  });

  const excelAnchorRef = useRef<HTMLDivElement>(null);

  const handleChangeCatalogDisplayMode = (mode: 'cards' | 'excel') => {
    if (mode === 'excel') {
      triggerActionPopup({
        id: Date.now(),
        category: 'info',
        title: lang === 'ar' ? 'جاري فتح جدول الإكسل...' : 'Excel tablosu açılıyor...',
        message: lang === 'ar'
          ? `يتم الآن تجهيز ${safeUniqueProducts.length} منتجاً في عرض الإكسل.`
          : `${safeUniqueProducts.length} ürün Excel görünümünde hazırlanıyor.`,
        autoDismissMs: 2200,
      });
    }
    React.startTransition(() => {
      setCatalogDisplayMode(mode);
      if (setSubView && subView !== 'catalog') {
        setSubView('catalog');
      }
    });
  };
  
  useEffect(() => {
    if (subView === 'excel_sheet') {
      setActiveViewMode('catalog');
      setCatalogDisplayMode('excel');
    } else if (subView === 'catalog') {
      setActiveViewMode('catalog');
      setCatalogDisplayMode('cards');
    } else if (subView && (subView === 'categories' || subView === 'financial' || subView === 'bundles')) {
      setActiveViewMode(subView);
    }
  }, [subView]);

  useEffect(() => {
    if (catalogDisplayMode !== 'excel' || activeViewMode !== 'catalog') return;
    const timer = window.setTimeout(() => {
      excelAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [catalogDisplayMode, activeViewMode]);

  // Selected Category expanded in categories view
  const [expandedCatId, setExpandedCatId] = useState<number | null>(null);

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'single' | 'parent' | 'has_variants'>('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>('all');
  const [supplierFilter, setSupplierFilter] = useState<'all' | 'no_supplier' | 'has_supplier'>('all');

  // Financial Analysis Exchange Rate & Currency View Toggle (Live Synced)
  const { rates } = useCurrency();
  const liveUsdRate = rates?.usdToTry || 34.50;
  const [usdRate, setUsdRate] = useState<number>(liveUsdRate);
  const [financialCurrency, setFinancialCurrency] = useState<'TRY' | 'USD'>('TRY');

  useEffect(() => {
    if (rates?.usdToTry && rates.usdToTry > 0) {
      setUsdRate(rates.usdToTry);
    }
  }, [rates?.usdToTry]);

  // 🔐 Hydrate confidential supplier prices (/products/{id}/private_financials/costs) for authenticated admins
  const hydratedFinancialsForCountRef = React.useRef<number>(0);
  useEffect(() => {
    if (!products || products.length === 0) return;
    if (hydratedFinancialsForCountRef.current === products.length) return;
    let cancelled = false;
    hydrateAdminPrivateFinancials(products).then(({ products: hydrated, hydratedCount }) => {
      if (!cancelled && hydratedCount > 0) {
        hydratedFinancialsForCountRef.current = products.length;
        setProducts(hydrated);
      }
    }).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [products.length]);

  const formatMoney = (tryAmount?: number, usdAmount?: number, decimals: number = 2) => {
    if (tryAmount === undefined || tryAmount === null || isNaN(tryAmount)) return '-';
    if (financialCurrency === 'USD') {
      const valUSD = usdAmount !== undefined && usdAmount > 0 ? usdAmount : (tryAmount / (usdRate || liveUsdRate));
      return `${valUSD.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })} $`;
    }
    return `${Math.round(tryAmount).toLocaleString('en-US')} TL`;
  };

  // Category Folders Collapsed / Expanded Map
  const [collapsedCategories, setCollapsedCategories] = useState<Record<number, boolean>>({});
  const [isAllCollapsed, setIsAllCollapsed] = useState(false);
  const [catUpdateVersion, setCatUpdateVersion] = useState(0);
  // Progressive mount limit so initial click on الكتالوج renders instantaneously (<25ms) instead of mounting 42 tables at once
  const [visibleCategoriesLimit, setVisibleCategoriesLimit] = useState<number>(3);

  useEffect(() => {
    if (visibleCategoriesLimit >= CATEGORIES.length + 5) return;
    const timer = window.setTimeout(() => {
      setVisibleCategoriesLimit((prev) => Math.min(CATEGORIES.length + 5, prev + 8));
    }, 35);
    return () => window.clearTimeout(timer);
  }, [visibleCategoriesLimit]);

  useEffect(() => {
    const handleCatUpdated = () => setCatUpdateVersion(v => v + 1);
    window.addEventListener('alaa-categories-updated', handleCatUpdated);
    return () => window.removeEventListener('alaa-categories-updated', handleCatUpdated);
  }, []);

  // Count products for each category
  const categoryCounts = useMemo(() => {
    const counts: Record<number, number> = {};
    products.forEach(p => {
      const catId = p.catId || 999;
      counts[catId] = (counts[catId] || 0) + 1;
    });
    return counts;
  }, [products]);

  // Sync state
  const [isSyncingSheets, setIsSyncingSheets] = useState(false);
  const [sheetsUrl, setSheetsUrl] = useState(() => {
    const saved = localStorage.getItem('alaa_last_google_sheet_url') || '';
    if (saved.includes('1bQvsUq_bCHiv1hv8Oks5DbTt13vjLkKVaIjJQ1Rkg0s')) {
      try { localStorage.removeItem('alaa_last_google_sheet_url'); } catch (_) {}
      return '';
    }
    return saved;
  });

  // In-Window Product Editor (Modal / Drawer) & Live Customer Store Page View
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [livePreviewProduct, setLivePreviewProduct] = useState<Product | null>(null);
  const savedCatalogScrollYRef = useRef<number>(0);
  const lastCatalogProductIdRef = useRef<string | null>(null);
  const [highlightedReturnedProductId, setHighlightedReturnedProductId] = useState<string | null>(null);
  const [draggingRowImageId, setDraggingRowImageId] = useState<string | null>(null);
  const [uploadingRowImageId, setUploadingRowImageId] = useState<string | null>(null);
  const [isDraggingFormMainImage, setIsDraggingFormMainImage] = useState(false);

  const captureCatalogScrollBeforeLeave = (prodId?: string | null) => {
    if (typeof window !== 'undefined' && !isEditorOpen && !livePreviewProduct) {
      savedCatalogScrollYRef.current = window.scrollY || document.documentElement.scrollTop || 0;
    }
    if (prodId) {
      lastCatalogProductIdRef.current = prodId;
    }
  };

  const restoreCatalogScrollAfterReturn = () => {
    const targetY = savedCatalogScrollYRef.current;
    const targetProdId = lastCatalogProductIdRef.current;
    if (targetProdId) {
      setHighlightedReturnedProductId(targetProdId);
      setTimeout(() => setHighlightedReturnedProductId((cur) => (cur === targetProdId ? null : cur)), 2600);
    }
    if (typeof window !== 'undefined') {
      requestAnimationFrame(() => {
        window.scrollTo({ top: targetY, left: 0, behavior: 'instant' as ScrollBehavior });
        setTimeout(() => {
          window.scrollTo({ top: targetY, left: 0, behavior: 'instant' as ScrollBehavior });
        }, 45);
      });
    }
  };

  const openLiveCustomerPreview = (prod: Product) => {
    captureCatalogScrollBeforeLeave(prod.id);
    setLivePreviewProduct(prod);
  };

  const closeLiveCustomerPreview = () => {
    setLivePreviewProduct(null);
    restoreCatalogScrollAfterReturn();
  };

  const closeFullPageEditor = () => {
    setIsEditorOpen(false);
    restoreCatalogScrollAfterReturn();
  };

  // Form Fields
  const [formSku, setFormSku] = useState('');
  const [formParentSku, setFormParentSku] = useState('');
  const [formProductType, setFormProductType] = useState<'single' | 'parent' | 'variant' | 'منتج' | 'أب' | 'متغير'>('منتج');
  const [formSubCatName, setFormSubCatName] = useState('');
  const [formCatId, setFormCatId] = useState<number>(1);
  const [formNameAr, setFormNameAr] = useState('');
  const [formNameTr, setFormNameTr] = useState('');
  const [formDescAr, setFormDescAr] = useState('');
  const [formDescTr, setFormDescTr] = useState('');
  const [formImage, setFormImage] = useState('');
  const [formImages, setFormImages] = useState<string[]>([]);
  const formImagesRef = React.useRef<string[]>([]);
  formImagesRef.current = formImages;
  const formImageRef = React.useRef<string>('');
  formImageRef.current = formImage;
  const [isUploadingGalleryImage, setIsUploadingGalleryImage] = useState(false);
  const [draggedGalleryIdx, setDraggedGalleryIdx] = useState<number | null>(null);
  const [dragOverGalleryIdx, setDragOverGalleryIdx] = useState<number | null>(null);
  const [centerSaveNotice, setCenterSaveNotice] = useState<{ title: string; subtitle?: string } | null>(null);
  const centerSaveTimerRef = React.useRef<number | null>(null);

  const triggerCenterSaveNotice = (title: string, subtitle?: string) => {
    setCenterSaveNotice({ title, subtitle });
    if (centerSaveTimerRef.current !== null) {
      window.clearTimeout(centerSaveTimerRef.current);
    }
    centerSaveTimerRef.current = window.setTimeout(() => {
      setCenterSaveNotice(null);
      centerSaveTimerRef.current = null;
    }, 2300);
  };

  useEffect(() => {
    return () => {
      if (centerSaveTimerRef.current !== null) {
        window.clearTimeout(centerSaveTimerRef.current);
      }
    };
  }, []);
  const [formPricingMode, setFormPricingMode] = useState<'unit' | 'area'>('unit');
  const [formPrice, setFormPrice] = useState<number | string>(0);
  const [formCostPriceTRY, setFormCostPriceTRY] = useState<number | string>('');
  const [formCostPriceUSD, setFormCostPriceUSD] = useState<number | string>('');
  const [formSupplierTurmatsanCostTRY, setFormSupplierTurmatsanCostTRY] = useState<number | string>('');
  const [formSupplierSentezCostTRY, setFormSupplierSentezCostTRY] = useState<number | string>('');
  const [formSupplierToramanCostTRY, setFormSupplierToramanCostTRY] = useState<number | string>('');
  const [formSupplierVinilturkCostTRY, setFormSupplierVinilturkCostTRY] = useState<number | string>('');
  const [formSupplierVinilturkCostUSD, setFormSupplierVinilturkCostUSD] = useState<number | string>('');
  const [formSupplierTeknobaskiCostTRY, setFormSupplierTeknobaskiCostTRY] = useState<number | string>('');
  const [formSupplierTeknobaskiCostUSD, setFormSupplierTeknobaskiCostUSD] = useState<number | string>('');
  const [formSupplierPrestijCostTRY, setFormSupplierPrestijCostTRY] = useState<number | string>('');
  const [formSupplierPrestijCostUSD, setFormSupplierPrestijCostUSD] = useState<number | string>('');
  const [formSupplierRifCostTRY, setFormSupplierRifCostTRY] = useState<number | string>('');
  const [formSupplierRifCostUSD, setFormSupplierRifCostUSD] = useState<number | string>('');
  const [formCustomSuppliers, setFormCustomSuppliers] = useState<{ id: string; name: string; code: string; url: string; costTRY: number | string; costUSD: number | string }[]>([]);
  const [formSupplier1Name, setFormSupplier1Name] = useState('');
  const [formSupplier1CostTRY, setFormSupplier1CostTRY] = useState<number | string>('');
  const [formSupplier2Name, setFormSupplier2Name] = useState('');
  const [formSupplier2CostTRY, setFormSupplier2CostTRY] = useState<number | string>('');
  const [formSupplier3Name, setFormSupplier3Name] = useState('');
  const [formSupplier3CostTRY, setFormSupplier3CostTRY] = useState<number | string>('');
  const [formEbat, setFormEbat] = useState('');
  const [formUnitNote, setFormUnitNote] = useState('');
  const [formMaterial, setFormMaterial] = useState('');
  const [formPrepTime, setFormPrepTime] = useState('');
  const [formWeightKg, setFormWeightKg] = useState('');
  const [formSeoTitle, setFormSeoTitle] = useState('');
  const [formSeoMetaDesc, setFormSeoMetaDesc] = useState('');
  const [formExpandedDescAr, setFormExpandedDescAr] = useState('');
  const [formExpandedDescTr, setFormExpandedDescTr] = useState('');
  const [formPrintType, setFormPrintType] = useState('');
  const [formDevNotes, setFormDevNotes] = useState('');
  const [formSupplier, setFormSupplier] = useState('');
  const [formSupplierCode, setFormSupplierCode] = useState('');
  const [formSupplierUrl, setFormSupplierUrl] = useState('');
  const [formInternalNotes, setFormInternalNotes] = useState('');
  const [formStock, setFormStock] = useState<number | string>(100);
  const [formKeywords, setFormKeywords] = useState('');
  const [formNote, setFormNote] = useState('');
  const [formAvailabilityStatus, setFormAvailabilityStatus] = useState<'available' | 'in_production' | 'out_of_stock'>('available');
  const [formSpecifications, setFormSpecifications] = useState('');
  const [formFileInstructions, setFormFileInstructions] = useState('');
  const [formShippingInfo, setFormShippingInfo] = useState('');
  const [isFullAiGenerating, setIsFullAiGenerating] = useState(false);
  const [isProofreadingForm, setIsProofreadingForm] = useState(false);
  const [isBatchLocalizingCatalog, setIsBatchLocalizingCatalog] = useState(false);
  const [catalogLocalizeProgress, setCatalogLocalizeProgress] = useState<{ done: number; total: number } | null>(null);
  const [filterCompleteness, setFilterCompleteness] = useState<'all' | 'incomplete' | 'complete'>('all');
  const [formVariants, setFormVariants] = useState<Variant[]>([]);

  // Trendyol / Marketing Badges & Feature States
  const [formFreeShipping, setFormFreeShipping] = useState(false);
  const [formHasCoupon, setFormHasCoupon] = useState(false);
  const [formIsAdvantageous, setFormIsAdvantageous] = useState(false);
  const [formFastDelivery, setFormFastDelivery] = useState(false);
  const [formBestSeller, setFormBestSeller] = useState(false);
  const [formLocalProduction, setFormLocalProduction] = useState(false);
  const [formMarketingBadges, setFormMarketingBadges] = useState('');
  const [isBadgesAdvisorOpen, setIsBadgesAdvisorOpen] = useState(false);
  const [isCatalogPromptStudioOpen, setIsCatalogPromptStudioOpen] = useState(false);
  const [formHasDesignTemplate, setFormHasDesignTemplate] = useState(false);
  const [formDesignTemplateUrl, setFormDesignTemplateUrl] = useState('');
  const [formDemoUrl, setFormDemoUrl] = useState('');
  const [formFieldInstallMode, setFormFieldInstallMode] = useState<'auto' | 'enabled' | 'disabled'>('auto');

  // 🏛️ Product Page Concept Pillars & Detailed Breakdown
  const [formConceptSummary, setFormConceptSummary] = useState('');
  const [formMaterialAndLetterType, setFormMaterialAndLetterType] = useState('');
  const [formLightingAndPower, setFormLightingAndPower] = useState('');
  const [formMountingAndInstallation, setFormMountingAndInstallation] = useState('');
  const [formPackagingAndTransit, setFormPackagingAndTransit] = useState('');

  // 📋 Product Page Extra Details (Warranty, Limit, Origin, Care, Safety)
  const [formSalesInfo, setFormSalesInfo] = useState('');
  const [formMaxOrderLimit, setFormMaxOrderLimit] = useState<number | string>('20');
  const [formWarrantyPolicy, setFormWarrantyPolicy] = useState('');
  const [formOriginCountry, setFormOriginCountry] = useState('TR 🇹🇷 (تركيا)');
  const [formCareInstructions, setFormCareInstructions] = useState('');
  const [formSafetyInfo, setFormSafetyInfo] = useState('');
  const [formPackagingOptions, setFormPackagingOptions] = useState('');
  const [formFinishOptions, setFormFinishOptions] = useState('');
  const [formRelatedProductSkus, setFormRelatedProductSkus] = useState('');

  // Image Upload & AI States
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isGeneratingAiDescAr, setIsGeneratingAiDescAr] = useState(false);
  const [isGeneratingAiDescTr, setIsGeneratingAiDescTr] = useState(false);
  const [isGeneratingBothAi, setIsGeneratingBothAi] = useState(false);
  const [isTranslatingDesc, setIsTranslatingDesc] = useState(false);
  const [retryCountAr, setRetryCountAr] = useState(0);
  const [retryCountTr, setRetryCountTr] = useState(0);
  const [isGeneratingAiImage, setIsGeneratingAiImage] = useState(false);
  const [aiDraftImage, setAiDraftImage] = useState('');
  const [aiImageStatus, setAiImageStatus] = useState<'pending' | 'approved' | 'rejected' | undefined>(undefined);
  const [enhancingFields, setEnhancingFields] = useState<Record<string, boolean>>({});

  // Variant sub-form state
  const [editingVariantIndex, setEditingVariantIndex] = useState<number | null>(null);
  const [newVarNameAr, setNewVarNameAr] = useState('');
  const [newVarNameTr, setNewVarNameTr] = useState('');
  const [newVarDescAr, setNewVarDescAr] = useState('');
  const [newVarDescTr, setNewVarDescTr] = useState('');
  const [newVarImage, setNewVarImage] = useState('');
  const [newVarDesignTemplateUrl, setNewVarDesignTemplateUrl] = useState('');
  const [newVarSku, setNewVarSku] = useState('');
  const [newVarPrice, setNewVarPrice] = useState<number | string>(0);
  const [newVarCostTRY, setNewVarCostTRY] = useState<number | string>('');
  const [newVarEbat, setNewVarEbat] = useState('');
  const [newVarMaterial, setNewVarMaterial] = useState('');
  const [newVarStock, setNewVarStock] = useState<number | string>(100);
  const [newVarPricingMode, setNewVarPricingMode] = useState<'unit' | 'area'>('unit');
  const [showVariantForm, setShowVariantForm] = useState(false);
  const [expandedProductVariants, setExpandedProductVariants] = useState<Record<string, boolean>>({});

  // 🔲 Multi-Select & Batch Delete State
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
  const [isBatchDeleting, setIsBatchDeleting] = useState(false);

  // ✏️ Edit Category Name State
  const [isCatEditorOpen, setIsCatEditorOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [catEditNameAr, setCatEditNameAr] = useState('');
  const [catEditNameTr, setCatEditNameTr] = useState('');
  const [catEditIcon, setCatEditIcon] = useState('fa-folder');

  // ✏️ Inline Category Edit State
  const [inlineEditingCatId, setInlineEditingCatId] = useState<number | null>(null);
  const [inlineCatNameAr, setInlineCatNameAr] = useState('');
  const [inlineCatNameTr, setInlineCatNameTr] = useState('');

  // 📁 Batch Category Change State
  const [isBatchCategoryModalOpen, setIsBatchCategoryModalOpen] = useState(false);
  const [batchTargetCatId, setBatchTargetCatId] = useState<number>(1);

  // 📝 Simplified Content Manager Input Modal State
  const [isSimplifiedContentManagerOpen, setIsSimplifiedContentManagerOpen] = useState(false);

  // Expand / Collapse Category
  const toggleCategoryCollapse = (catId: number) => {
    setCollapsedCategories(prev => ({
      ...prev,
      [catId]: !prev[catId]
    }));
  };

  const toggleAllCategories = () => {
    const nextState = !isAllCollapsed;
    setIsAllCollapsed(nextState);
    const newCollapsedMap: Record<number, boolean> = {};
    CATEGORIES.forEach(c => {
      newCollapsedMap[c.id] = nextState;
    });
    setCollapsedCategories(newCollapsedMap);
  };

  // Deduplicated and accurately mapped products
  const safeUniqueProducts = useMemo(() => {
    const seen = new Set<string>();
    const list: Product[] = [];
    (products || []).forEach(p => {
      if (!p || !p.id) return;
      const key = p.id;
      if (!seen.has(key)) {
        seen.add(key);
        list.push(p);
      }
    });
    return list;
  }, [products]);

  // Central Smart Semantic Search Matched IDs
  const searchMatchedProductIds = useMemo(() => {
    if (!searchQuery.trim()) return null;
    const matched = semanticSearchProducts(searchQuery, lang);
    return new Set(matched.map(p => p.id));
  }, [searchQuery, lang]);

  // Filtered Products
  const [isAutoOrganizingCats, setIsAutoOrganizingCats] = useState(false);

  const [filterZeroPriceOnly, setFilterZeroPriceOnly] = useState(false);
  const [showZeroPriceList, setShowZeroPriceList] = useState(false);

  const totalVariantsCount = useMemo(
    () => safeUniqueProducts.reduce((sum, p) => sum + (Array.isArray(p.variants) ? p.variants.length : 0), 0),
    [safeUniqueProducts]
  );

  const noSupplierCount = useMemo(
    () => safeUniqueProducts.filter((p) => !hasProductAssignedSupplier(p)).length,
    [safeUniqueProducts]
  );

  const catalogAuditStats = useMemo(() => {
    const mainCount = safeUniqueProducts.length;
    const variantsCount = totalVariantsCount;
    const totalSkus = mainCount + variantsCount;
    let zeroPriceMain = 0;
    let zeroPriceVariants = 0;
    let freeTrialCount = 0;
    const zeroPriceItems: Array<{
      product: Product;
      isVariant: boolean;
      variantId?: string;
      variantNameAr?: string;
      variantNameTr?: string;
    }> = [];
    const zeroPriceProductIdSet = new Set<string>();

    const isIntentionalFreeTrial = (id?: string, nameAr?: string, nameTr?: string): boolean => {
      const text = `${id || ''} ${nameAr || ''} ${nameTr || ''}`.toLowerCase();
      return (
        /(?:^|[-_\s])trial(?:$|[-_\s])/.test(text) ||
        text.includes('تجربة مجانية') ||
        text.includes('فترة تجريبية') ||
        text.includes('ücretsiz deneme') ||
        text.includes('free trial')
      );
    };

    for (const p of safeUniqueProducts) {
      const vars = Array.isArray(p.variants) ? p.variants : [];
      if (vars.length === 0) {
        if (!p.price || Number(p.price) <= 0) {
          if (isIntentionalFreeTrial(p.id, p.nameAr, p.nameTr)) {
            freeTrialCount += 1;
          } else {
            zeroPriceMain += 1;
            zeroPriceProductIdSet.add(p.id);
            zeroPriceItems.push({
              product: p,
              isVariant: false,
            });
          }
        }
      } else {
        for (const v of vars) {
          if (!v.price || Number(v.price) <= 0) {
            if (isIntentionalFreeTrial(v.id, v.nameAr, v.nameTr)) {
              freeTrialCount += 1;
            } else {
              zeroPriceVariants += 1;
              zeroPriceProductIdSet.add(p.id);
              zeroPriceItems.push({
                product: p,
                isVariant: true,
                variantId: v.id,
                variantNameAr: v.nameAr,
                variantNameTr: v.nameTr,
              });
            }
          }
        }
      }
    }
    return {
      mainCount,
      variantsCount,
      totalSkus,
      zeroPriceMain,
      zeroPriceVariants,
      freeTrialCount,
      totalZeroPrice: zeroPriceMain + zeroPriceVariants,
      zeroPriceItems,
      zeroPriceProductIdSet,
    };
  }, [safeUniqueProducts, totalVariantsCount]);

  const misclassifiedCategoryItems = useMemo(() => {
    const items: Array<{ product: Product; currentCatId: number; suggestedCatId: number }> = [];
    for (const p of safeUniqueProducts) {
      if (!p.subCatName) continue;
      const suggested = inferCategoryIdFromSubCat(p.subCatName);
      if (suggested && suggested !== Number(p.catId)) {
        items.push({ product: p, currentCatId: Number(p.catId) || 1, suggestedCatId: suggested });
      }
    }
    return items;
  }, [safeUniqueProducts]);

  const misclassifiedBreakdownText = useMemo(() => {
    if (misclassifiedCategoryItems.length === 0) return '';
    const countsByTarget = new Map<number, number>();
    for (const item of misclassifiedCategoryItems) {
      countsByTarget.set(item.suggestedCatId, (countsByTarget.get(item.suggestedCatId) || 0) + 1);
    }
    return Array.from(countsByTarget.entries())
      .map(([catId, cnt]) => {
        const cat = CATEGORIES.find((c) => c.id === catId);
        const label = lang === 'ar' ? (cat?.nameAr || `#${catId}`) : (cat?.nameTr || `#${catId}`);
        return lang === 'ar' ? `${cnt} منتج ← «${label}»` : `${cnt} ürün → «${label}»`;
      })
      .join(' • ');
  }, [misclassifiedCategoryItems, lang]);

  const handleAutoOrganizeCategories = async () => {
    if (misclassifiedCategoryItems.length === 0 || isAutoOrganizingCats) return;
    setIsAutoOrganizingCats(true);
    try {
      const updatedBatch: Product[] = misclassifiedCategoryItems.map(({ product, suggestedCatId }) => ({
        ...product,
        catId: suggestedCatId,
      }));
      await saveProductsBatchToFirestore(updatedBatch);
      const updatedMap = new Map<string, Product>(updatedBatch.map((p) => [p.id, p]));
      const nextAll = products.map((p) => updatedMap.get(p.id) || p);
      PRODUCTS_DB.length = 0;
      PRODUCTS_DB.push(...nextAll);
      setProducts(nextAll);
      try {
        localStorage.setItem('alaa_cached_products', JSON.stringify(nextAll));
      } catch {}
      showToast(
        lang === 'ar'
          ? `✅ تم نقل وتنظيم ${updatedBatch.length} منتجاً إلى أقسامها الصحيحة وحفظها في قاعدة البيانات بنجاح!`
          : `✅ ${updatedBatch.length} ürün doğru kategorilere taşındı ve kaydedildi!`,
        'success'
      );
    } catch (err: any) {
      showToast(
        lang === 'ar'
          ? `⚠️ تعذر تحديث الأقسام: ${err?.message || 'خطأ غير معروف'}`
          : `⚠️ Kategoriler güncellenemedi: ${err?.message || 'Hata'}`,
        'error'
      );
    } finally {
      setIsAutoOrganizingCats(false);
    }
  };

  const filteredProducts = useMemo(() => {
    return safeUniqueProducts.filter(p => {
      // Zero-price quick audit filter
      if (filterZeroPriceOnly && !catalogAuditStats.zeroPriceProductIdSet.has(p.id)) {
        return false;
      }

      // Category filter
      if (selectedCategoryFilter !== 'all' && String(p.catId) !== selectedCategoryFilter) {
        return false;
      }

      // Product Type filter
      if (typeFilter === 'parent' && p.productType !== 'parent' && p.productType !== 'أب') {
        return false;
      }
      if (typeFilter === 'has_variants' && (!p.variants || p.variants.length === 0)) {
        return false;
      }
      if (typeFilter === 'single' && (p.variants && p.variants.length > 0)) {
        return false;
      }

      // Stock filter
      const currentStock = p.stock ?? 100;
      if (stockFilter === 'out_of_stock' && currentStock > 0) return false;
      if (stockFilter === 'low_stock' && (currentStock > 10 || currentStock <= 0)) return false;
      if (stockFilter === 'in_stock' && currentStock <= 10) return false;

      // Data Completeness Guard filter (Missing Subcategory or Material)
      if (filterCompleteness === 'incomplete') {
        const isMissing = !p.subCatName?.trim() || !p.material?.trim();
        if (!isMissing) return false;
      } else if (filterCompleteness === 'complete') {
        const isComplete = Boolean(p.subCatName?.trim() && p.material?.trim());
        if (!isComplete) return false;
      }

      // Supplier Assignment Filter (Products without supplier for research & price comparison)
      if (supplierFilter === 'no_supplier' && hasProductAssignedSupplier(p)) return false;
      if (supplierFilter === 'has_supplier' && !hasProductAssignedSupplier(p)) return false;

      // Central Smart Semantic Search
      if (searchQuery.trim()) {
        const isMatchedBySemantic = searchMatchedProductIds ? searchMatchedProductIds.has(p.id) : false;
        if (isMatchedBySemantic) return true;

        // Extra fallback for SKU, subCatName, material, or ebat
        const q = searchQuery.toLowerCase().trim();
        const skuMatch = (p.sku || p.id || '').toLowerCase().includes(q);
        const subCatMatch = (p.subCatName || '').toLowerCase().includes(q);
        const materialMatch = (p.material || '').toLowerCase().includes(q);
        const ebatMatch = (p.ebat || '').toLowerCase().includes(q);
        return skuMatch || subCatMatch || materialMatch || ebatMatch;
      }

      return true;
    });
  }, [safeUniqueProducts, filterZeroPriceOnly, catalogAuditStats.zeroPriceProductIdSet, searchQuery, searchMatchedProductIds, selectedCategoryFilter, typeFilter, stockFilter, filterCompleteness, supplierFilter, lang]);

  // Real-time calculation of supplier pricing & profit inside product editor
  const liveSupplierCosts = useMemo(() => {
    const list: { key: string; name: string; cost: number; originalText: string }[] = [];
    
    // المطبوعات الورقية: Turmatsan -> SENTEZ -> Toraman
    if (formSupplierTurmatsanCostTRY !== '' && Number(formSupplierTurmatsanCostTRY) > 0) {
      list.push({ key: 'turmatsan', name: 'Turmatsan (₺)', cost: Number(formSupplierTurmatsanCostTRY), originalText: `${formSupplierTurmatsanCostTRY} ₺` });
    }
    if (formSupplierSentezCostTRY !== '' && Number(formSupplierSentezCostTRY) > 0) {
      list.push({ key: 'sentez', name: 'SENTEZ (₺)', cost: Number(formSupplierSentezCostTRY), originalText: `${formSupplierSentezCostTRY} ₺` });
    }
    if (formSupplierToramanCostTRY !== '' && Number(formSupplierToramanCostTRY) > 0) {
      list.push({ key: 'toraman', name: 'Toraman (₺)', cost: Number(formSupplierToramanCostTRY), originalText: `${formSupplierToramanCostTRY} ₺` });
    }
    
    // مطبوعات الديجيتال: Vinilturk -> teknobaski -> Prestij -> rif
    // Vinilturk
    const vtTry = formSupplierVinilturkCostTRY !== '' && Number(formSupplierVinilturkCostTRY) > 0 ? Number(formSupplierVinilturkCostTRY) : undefined;
    const vtUsd = formSupplierVinilturkCostUSD !== '' && Number(formSupplierVinilturkCostUSD) > 0 ? Number(formSupplierVinilturkCostUSD) : undefined;
    if (vtTry !== undefined || vtUsd !== undefined) {
      let eff = vtTry;
      let label = `${vtTry} ₺`;
      if (eff === undefined && vtUsd !== undefined) {
        eff = vtUsd * usdRate;
        label = `${vtUsd} $ (~${eff.toFixed(1)} ₺)`;
      } else if (vtTry !== undefined && vtUsd !== undefined) {
        const usdInTry = vtUsd * usdRate;
        if (usdInTry < vtTry) {
          eff = usdInTry;
          label = `${vtUsd} $ (~${usdInTry.toFixed(1)} ₺)`;
        }
      }
      if (eff !== undefined) list.push({ key: 'vinilturk', name: 'Vinilturk', cost: eff, originalText: label });
    }

    // teknobaski
    const tkTry = formSupplierTeknobaskiCostTRY !== '' && Number(formSupplierTeknobaskiCostTRY) > 0 ? Number(formSupplierTeknobaskiCostTRY) : undefined;
    const tkUsd = formSupplierTeknobaskiCostUSD !== '' && Number(formSupplierTeknobaskiCostUSD) > 0 ? Number(formSupplierTeknobaskiCostUSD) : undefined;
    if (tkTry !== undefined || tkUsd !== undefined) {
      let eff = tkTry;
      let label = `${tkTry} ₺`;
      if (eff === undefined && tkUsd !== undefined) {
        eff = tkUsd * usdRate;
        label = `${tkUsd} $ (~${eff.toFixed(1)} ₺)`;
      } else if (tkTry !== undefined && tkUsd !== undefined) {
        const usdInTry = tkUsd * usdRate;
        if (usdInTry < tkTry) {
          eff = usdInTry;
          label = `${tkUsd} $ (~${usdInTry.toFixed(1)} ₺)`;
        }
      }
      if (eff !== undefined) list.push({ key: 'teknobaski', name: 'teknobaski', cost: eff, originalText: label });
    }

    // Prestij
    const prTry = formSupplierPrestijCostTRY !== '' && Number(formSupplierPrestijCostTRY) > 0 ? Number(formSupplierPrestijCostTRY) : undefined;
    const prUsd = formSupplierPrestijCostUSD !== '' && Number(formSupplierPrestijCostUSD) > 0 ? Number(formSupplierPrestijCostUSD) : undefined;
    if (prTry !== undefined || prUsd !== undefined) {
      let eff = prTry;
      let label = `${prTry} ₺`;
      if (eff === undefined && prUsd !== undefined) {
        eff = prUsd * usdRate;
        label = `${prUsd} $ (~${eff.toFixed(1)} ₺)`;
      } else if (prTry !== undefined && prUsd !== undefined) {
        const usdInTry = prUsd * usdRate;
        if (usdInTry < prTry) {
          eff = usdInTry;
          label = `${prUsd} $ (~${usdInTry.toFixed(1)} ₺)`;
        }
      }
      if (eff !== undefined) list.push({ key: 'prestij', name: 'Prestij', cost: eff, originalText: label });
    }

    // rif
    const rfTry = formSupplierRifCostTRY !== '' && Number(formSupplierRifCostTRY) > 0 ? Number(formSupplierRifCostTRY) : undefined;
    const rfUsd = formSupplierRifCostUSD !== '' && Number(formSupplierRifCostUSD) > 0 ? Number(formSupplierRifCostUSD) : undefined;
    if (rfTry !== undefined || rfUsd !== undefined) {
      let eff = rfTry;
      let label = `${rfTry} ₺`;
      if (eff === undefined && rfUsd !== undefined) {
        eff = rfUsd * usdRate;
        label = `${rfUsd} $ (~${eff.toFixed(1)} ₺)`;
      } else if (rfTry !== undefined && rfUsd !== undefined) {
        const usdInTry = rfUsd * usdRate;
        if (usdInTry < rfTry) {
          eff = usdInTry;
          label = `${rfUsd} $ (~${usdInTry.toFixed(1)} ₺)`;
        }
      }
      if (eff !== undefined) list.push({ key: 'rif', name: 'rif', cost: eff, originalText: label });
    }

    // Custom suppliers
    formCustomSuppliers.forEach(cs => {
      const name = cs.name?.trim();
      const cTry = cs.costTRY !== '' && Number(cs.costTRY) > 0 ? Number(cs.costTRY) : undefined;
      const cUsd = cs.costUSD !== '' && Number(cs.costUSD) > 0 ? Number(cs.costUSD) : undefined;
      let eff = cTry;
      let label = `${cTry} ₺`;
      if (eff === undefined && cUsd !== undefined) {
        eff = cUsd * usdRate;
        label = `${cUsd} $ (~${eff.toFixed(1)} ₺)`;
      } else if (cTry !== undefined && cUsd !== undefined) {
        const usdInTry = cUsd * usdRate;
        if (usdInTry < cTry) {
          eff = usdInTry;
          label = `${cUsd} $ (~${usdInTry.toFixed(1)} ₺)`;
        }
      }
      if (name && eff !== undefined) {
        list.push({ key: cs.id, name, cost: eff, originalText: label });
      }
    });

    list.sort((a, b) => a.cost - b.cost);
    return list;
  }, [
    formSupplierTurmatsanCostTRY,
    formSupplierSentezCostTRY,
    formSupplierToramanCostTRY,
    formSupplierVinilturkCostTRY,
    formSupplierVinilturkCostUSD,
    formSupplierTeknobaskiCostTRY,
    formSupplierTeknobaskiCostUSD,
    formSupplierPrestijCostTRY,
    formSupplierPrestijCostUSD,
    formSupplierRifCostTRY,
    formSupplierRifCostUSD,
    formCustomSuppliers,
    usdRate
  ]);

  const bestSupplierItem = liveSupplierCosts[0];
  const liveSellingPrice = Number(formPrice) || 0;
  const liveNetProfit = bestSupplierItem ? (liveSellingPrice - bestSupplierItem.cost) : undefined;
  const liveProfitMargin = (bestSupplierItem && liveSellingPrice > 0) ? ((liveNetProfit! / liveSellingPrice) * 100) : undefined;

  // Group filtered products by Category Folder
  const categoryGroups = useMemo(() => {
    const groups: {
      category: Category;
      products: Product[];
      totalVariants: number;
    }[] = [];

    CATEGORIES.forEach(cat => {
      const catProds = filteredProducts.filter(p => p.catId === cat.id);
      if (
        catProds.length > 0 ||
        (cat.id === 45 && !searchQuery.trim() && supplierFilter === 'all' && (selectedCategoryFilter === 'all' || selectedCategoryFilter === '45')) ||
        (selectedCategoryFilter === String(cat.id) && searchQuery === '')
      ) {
        const totalVariants = catProds.reduce((sum, p) => sum + (p.variants?.length || 0), 0);
        groups.push({
          category: cat,
          products: catProds,
          totalVariants
        });
      }
    });

    // Handle any products with unknown or unmapped categories
    const unmappedProds = filteredProducts.filter(p => !CATEGORIES.some(c => c.id === p.catId));
    if (unmappedProds.length > 0) {
      groups.push({
        category: { id: 999, nameAr: 'تصنيفات أخرى / عامة', nameTr: 'Diğer / Genel', icon: 'fa-box-open' },
        products: unmappedProds,
        totalVariants: unmappedProds.reduce((sum, p) => sum + (p.variants?.length || 0), 0)
      });
    }

    return groups;
  }, [filteredProducts, selectedCategoryFilter, searchQuery, supplierFilter, catUpdateVersion]);

  // Export to Desktop (Excel XLSX)
  const handleExportXlsx = () => {
    try {
      const blob = generateProductsXlsxBlob(safeUniqueProducts, CATEGORIES);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const dateStr = new Date().toISOString().split('T')[0];
      link.setAttribute('href', url);
      link.setAttribute('download', `alaa_reklam_products_master_${dateStr}.xlsx`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast(
        lang === 'ar'
          ? `📊 تم تصدير كتالوج المنتجات بالكامل (${safeUniqueProducts.length} منتج) إلى ملف Excel بنجاح!`
          : `📊 Tüm ürün kataloğu (${safeUniqueProducts.length} ürün) Excel olarak dışa aktarıldı!`,
        'success'
      );
    } catch (err: any) {
      console.error('Export Excel error:', err);
      showToast(lang === 'ar' ? '⚠️ حدث خطأ أثناء تصدير ملف الإكسل' : 'Excel indirme hatası', 'error');
    }
  };

  // Manual Sync with Admin's Configured Google Sheets
  const handleSyncWithGoogleSheets = async () => {
    const targetUrl = sheetsUrl.trim();
    if (!targetUrl) {
      showToast(
        lang === 'ar'
          ? '⚠️ يرجى إدخال رابط جدول Google Sheets أولاً في خانة الرابط قبل المزامنة'
          : '⚠️ Lütfen önce Google Sheets bağlantı linkini girin',
        'error'
      );
      return;
    }

    const confirmMsg = lang === 'ar'
      ? 'هل أنت متأكد من بدء مزامنة وتحديث المنتجات من جدول Google Sheets المدخل؟'
      : 'Girilen Google Sheets tablosundan ürünleri eşitlemek istediğinizden emin misiniz?';
    if (!window.confirm(confirmMsg)) return;

    setIsSyncingSheets(true);
    try {
      showToast(
        lang === 'ar'
          ? '⏳ جاري المزامنة مع جدول Google Sheets وحفظ التعديلات في السحابة...'
          : '⏳ Google Sheets tablosundan ürün verileri eşitleniyor...',
        'info'
      );

      const result = await syncAndApplyGoogleSheet(targetUrl, PRODUCTS_DB, true);

      if (result.success) {
        setProducts([...PRODUCTS_DB]);
        const changedDetail = result.changedCount !== undefined
          ? (lang === 'ar' ? ` (${result.changedCount} منتج تم تحديثه في السحابة)` : ` (${result.changedCount} ürün veritabanında güncellendi)`)
          : '';
        showToast(
          lang === 'ar'
            ? `🎉 تمت المزامنة بنجاح! إجمالي المنتجات المعتمدة: ${result.count} منتج${changedDetail}.`
            : `🎉 Eşitleme başarılı! Toplam onaylı ürün: ${result.count}${changedDetail}.`,
          'success'
        );
      } else {
        showToast(
          lang === 'ar'
            ? `⚠️ تعذر إتمام المزامنة: ${result.errors.join(' - ')}`
            : `⚠️ Eşitleme hatası: ${result.errors.join(' - ')}`,
          'error'
        );
      }
    } catch (err: any) {
      console.error('Google Sheet sync error:', err);
      showToast(
        lang === 'ar' ? `⚠️ خطأ في المزامنة: ${err.message || ''}` : `⚠️ Hata: ${err.message || ''}`,
        'error'
      );
    } finally {
      setIsSyncingSheets(false);
    }
  };

  // Open Unified Product Editor
  const handleOpenEditor = (prod?: Product, defaultCatId?: number) => {
    captureCatalogScrollBeforeLeave(prod?.id || null);
    if (prod) {
      setEditingProduct(prod);
      setFormSku(prod.sku || prod.id || '');
      setFormParentSku(prod.parentSku || '');
      setFormProductType(prod.productType || (prod.parentSku ? 'متغير' : (prod.variants && prod.variants.length > 0 ? 'أب' : 'منتج')));
      setFormSubCatName(prod.subCatName || '');
      setFormCatId(prod.catId || 1);
      setFormNameAr(prod.nameAr || '');
      setFormNameTr(prod.nameTr || '');
      setFormDescAr(prod.descAr || '');
      setFormDescTr(prod.descTr || '');
      const resolvedMain = prod.image && !isPlaceholderImage(prod.image)
        ? (resolveCloudinaryCatalogUrl(prod.image) || prod.image)
        : '';
      setFormImage(resolvedMain);
      const initialGallery: string[] = [];
      const seenGal = new Set<string>();
      const pushGal = (u?: string | null) => {
        if (!u || typeof u !== 'string') return;
        const clean = (resolveCloudinaryCatalogUrl(u.trim()) || u.trim());
        if (!clean || isPlaceholderImage(clean) || seenGal.has(clean)) return;
        seenGal.add(clean);
        initialGallery.push(clean);
      };
      if (resolvedMain) pushGal(resolvedMain);
      if (Array.isArray(prod.images)) prod.images.forEach(pushGal);
      const houseSlide2 = resolveAlaaHouseSamplePhoto(prod);
      if (houseSlide2) pushGal(houseSlide2);
      setFormImages(initialGallery);
      setFormPricingMode(prod.pricingMode || 'unit');
      setFormPrice(prod.price ?? 0);
      setFormCostPriceTRY(prod.costPriceTRY !== undefined ? prod.costPriceTRY : '');
      setFormCostPriceUSD(prod.costPriceUSD !== undefined ? prod.costPriceUSD : '');
      setFormSupplierTurmatsanCostTRY(prod.supplierTurmatsanCostTRY !== undefined ? prod.supplierTurmatsanCostTRY : '');
      setFormSupplierSentezCostTRY(prod.supplierSentezCostTRY !== undefined ? prod.supplierSentezCostTRY : '');
      setFormSupplierToramanCostTRY(prod.supplierToramanCostTRY !== undefined ? prod.supplierToramanCostTRY : '');
      setFormSupplierVinilturkCostTRY(prod.supplierVinilturkCostTRY !== undefined ? prod.supplierVinilturkCostTRY : '');
      setFormSupplierVinilturkCostUSD(prod.supplierVinilturkCostUSD !== undefined ? prod.supplierVinilturkCostUSD : '');
      setFormSupplierTeknobaskiCostTRY(prod.supplierTeknobaskiCostTRY !== undefined ? prod.supplierTeknobaskiCostTRY : '');
      setFormSupplierTeknobaskiCostUSD(prod.supplierTeknobaskiCostUSD !== undefined ? prod.supplierTeknobaskiCostUSD : '');
      setFormSupplierPrestijCostTRY(prod.supplierPrestijCostTRY !== undefined ? prod.supplierPrestijCostTRY : '');
      setFormSupplierPrestijCostUSD(prod.supplierPrestijCostUSD !== undefined ? prod.supplierPrestijCostUSD : '');
      setFormSupplierRifCostTRY(prod.supplierRifCostTRY !== undefined ? prod.supplierRifCostTRY : '');
      setFormSupplierRifCostUSD(prod.supplierRifCostUSD !== undefined ? prod.supplierRifCostUSD : '');
      setFormCustomSuppliers(
        prod.customSuppliers && Array.isArray(prod.customSuppliers)
          ? prod.customSuppliers.map((cs, idx) => ({
              id: cs.id || `cs_${idx}_${Date.now()}`,
              name: cs.name || '',
              code: cs.code || '',
              url: cs.url || '',
              costTRY: cs.costTRY !== undefined ? cs.costTRY : '',
              costUSD: cs.costUSD !== undefined ? cs.costUSD : ''
            }))
          : []
      );
      setFormSupplier1Name(prod.supplier1Name || '');
      setFormSupplier1CostTRY(prod.supplier1CostTRY !== undefined ? prod.supplier1CostTRY : '');
      setFormSupplier2Name(prod.supplier2Name || '');
      setFormSupplier2CostTRY(prod.supplier2CostTRY !== undefined ? prod.supplier2CostTRY : '');
      setFormSupplier3Name(prod.supplier3Name || '');
      setFormSupplier3CostTRY(prod.supplier3CostTRY !== undefined ? prod.supplier3CostTRY : '');
      setFormEbat(prod.ebat || '');
      setFormUnitNote(prod.unitNote || '');
      setFormMaterial(prod.material || '');
      setFormPrepTime(prod.productionDuration || prod.prepTime || '');
      setFormWeightKg(prod.weightKg !== undefined ? String(prod.weightKg) : '');
      setFormSeoTitle(prod.seoTitle || '');
      setFormSeoMetaDesc(prod.seoMetaDesc || '');
      setFormExpandedDescAr(prod.expandedDescAr || '');
      setFormExpandedDescTr(prod.expandedDescTr || '');
      setFormPrintType(prod.printType || '');
      setFormDevNotes(prod.devNotes || '');
      setFormSupplier(prod.supplier || '');
      setFormSupplierCode(prod.supplierCode || '');
      setFormSupplierUrl(prod.supplierUrl || '');
      setFormInternalNotes(prod.internalNotes || '');
      // 🔐 Fetch latest confidential supplier prices on-demand when opening editor
      fetchSingleProductPrivateFinancials(prod.id).then((priv) => {
        if (!priv) return;
        if (priv.costPriceTRY !== undefined) setFormCostPriceTRY(priv.costPriceTRY);
        if (priv.costPriceUSD !== undefined) setFormCostPriceUSD(priv.costPriceUSD);
        if (priv.supplierTurmatsanCostTRY !== undefined) setFormSupplierTurmatsanCostTRY(priv.supplierTurmatsanCostTRY);
        if (priv.supplierSentezCostTRY !== undefined) setFormSupplierSentezCostTRY(priv.supplierSentezCostTRY);
        if (priv.supplierToramanCostTRY !== undefined) setFormSupplierToramanCostTRY(priv.supplierToramanCostTRY);
        if (priv.supplierVinilturkCostTRY !== undefined) setFormSupplierVinilturkCostTRY(priv.supplierVinilturkCostTRY);
        if (priv.supplierVinilturkCostUSD !== undefined) setFormSupplierVinilturkCostUSD(priv.supplierVinilturkCostUSD);
        if (priv.supplierTeknobaskiCostTRY !== undefined) setFormSupplierTeknobaskiCostTRY(priv.supplierTeknobaskiCostTRY);
        if (priv.supplierTeknobaskiCostUSD !== undefined) setFormSupplierTeknobaskiCostUSD(priv.supplierTeknobaskiCostUSD);
        if (priv.supplierPrestijCostTRY !== undefined) setFormSupplierPrestijCostTRY(priv.supplierPrestijCostTRY);
        if (priv.supplierPrestijCostUSD !== undefined) setFormSupplierPrestijCostUSD(priv.supplierPrestijCostUSD);
        if (priv.supplierRifCostTRY !== undefined) setFormSupplierRifCostTRY(priv.supplierRifCostTRY);
        if (priv.supplierRifCostUSD !== undefined) setFormSupplierRifCostUSD(priv.supplierRifCostUSD);
        if (priv.supplier1Name) setFormSupplier1Name(priv.supplier1Name);
        if (priv.supplier1CostTRY !== undefined) setFormSupplier1CostTRY(priv.supplier1CostTRY);
        if (priv.supplier2Name) setFormSupplier2Name(priv.supplier2Name);
        if (priv.supplier2CostTRY !== undefined) setFormSupplier2CostTRY(priv.supplier2CostTRY);
        if (priv.supplier3Name) setFormSupplier3Name(priv.supplier3Name);
        if (priv.supplier3CostTRY !== undefined) setFormSupplier3CostTRY(priv.supplier3CostTRY);
        if (priv.supplier) setFormSupplier(priv.supplier);
        if (priv.supplierCode) setFormSupplierCode(priv.supplierCode);
        if (priv.supplierUrl) setFormSupplierUrl(priv.supplierUrl);
        if (priv.internalNotes) setFormInternalNotes(priv.internalNotes);
        if (Array.isArray(priv.customSuppliers) && priv.customSuppliers.length > 0) {
          setFormCustomSuppliers(
            priv.customSuppliers.map((cs: any, idx: number) => ({
              id: cs.id || `cs_${idx}_${Date.now()}`,
              name: cs.name || '',
              code: cs.code || '',
              url: cs.url || '',
              costTRY: cs.costTRY !== undefined ? cs.costTRY : '',
              costUSD: cs.costUSD !== undefined ? cs.costUSD : ''
            }))
          );
        }
      }).catch(() => {});
      setFormStock(prod.stock !== undefined ? prod.stock : 100);
      setFormKeywords(Array.isArray(prod.keywords) ? prod.keywords.join(', ') : (prod.keywords || ''));
      setFormNote(prod.note || '');
      setFormFreeShipping(Boolean(prod.freeShipping));
      setFormHasCoupon(Boolean(prod.hasCoupon));
      setFormIsAdvantageous(Boolean(prod.isAdvantageous));
      setFormFastDelivery(Boolean(prod.fastDelivery));
      setFormBestSeller(Boolean(prod.bestSeller));
      setFormLocalProduction(Boolean(prod.localProduction));
      setFormMarketingBadges(prod.marketingBadges || '');
      setFormHasDesignTemplate(Boolean(prod.hasDesignTemplate || prod.enableTemplateDownload));
      setFormDesignTemplateUrl(prod.designTemplateUrl || '');
      setFormDemoUrl(prod.demo_url || prod.demoUrl || '');
      setFormFieldInstallMode(prod.fieldInstallMode || 'auto');
      setFormAvailabilityStatus(prod.availabilityStatus || 'available');
      setFormSpecifications(Array.isArray(prod.specifications) ? prod.specifications.join('\n') : (prod.specifications || ''));
      setFormFileInstructions(Array.isArray(prod.fileInstructions) ? prod.fileInstructions.join('\n') : (prod.fileInstructions || ''));
      setFormShippingInfo(Array.isArray(prod.shippingInfo) ? prod.shippingInfo.join('\n') : (prod.shippingInfo || ''));
      
      // Concept pillars
      setFormConceptSummary(prod.conceptSummary || '');
      setFormMaterialAndLetterType(prod.materialAndLetterType || '');
      setFormLightingAndPower(prod.lightingAndPower || '');
      setFormMountingAndInstallation(prod.mountingAndInstallation || '');
      setFormPackagingAndTransit(prod.packagingAndTransit || '');

      // Extra details
      setFormSalesInfo(prod.salesInfo || '');
      setFormMaxOrderLimit(prod.maxOrderLimit !== undefined ? String(prod.maxOrderLimit) : '20');
      setFormWarrantyPolicy(prod.warrantyPolicy || '');
      setFormOriginCountry(prod.originCountry || 'TR 🇹🇷 (تركيا)');
      setFormCareInstructions(prod.careInstructions || '');
      setFormSafetyInfo(prod.safetyInfo || '');
      setFormPackagingOptions(Array.isArray(prod.packagingOptions) ? prod.packagingOptions.join(', ') : (prod.packagingOptions || ''));
      setFormFinishOptions(Array.isArray(prod.finishOptions) ? prod.finishOptions.join(', ') : (prod.finishOptions || ''));
      setFormRelatedProductSkus(Array.isArray(prod.relatedProductSkus) ? prod.relatedProductSkus.join(', ') : (prod.relatedProductSkus || ''));

      setAiDraftImage(prod.aiDraftImage || '');
      setAiImageStatus(prod.aiImageStatus);

      // Populate existing variants if available or look up matching child variants
      const existingVariants = (prod.variants && Array.isArray(prod.variants) && prod.variants.length > 0)
        ? prod.variants
        : products.filter(p => p.parentSku && (p.parentSku === prod.sku || p.parentSku === prod.id)).map(p => ({
            id: p.id || p.sku || '',
            sku: p.sku || p.id,
            nameAr: p.nameAr,
            nameTr: p.nameTr,
            descAr: p.descAr,
            descTr: p.descTr,
            price: p.price,
            costPriceTRY: p.costPriceTRY,
            pricingMode: p.pricingMode || 'unit',
            ebat: p.ebat,
            material: p.material,
            stock: p.stock
          }));
      setFormVariants(existingVariants);
    } else {
      setEditingProduct(null);
      setFormSku(`SKU-${defaultCatId || 1}-${Date.now().toString().slice(-4)}`);
      setFormParentSku('');
      setFormProductType('منتج');
      setFormSubCatName('');
      setFormCatId(defaultCatId || 1);
      setFormNameAr('');
      setFormNameTr('');
      setFormDescAr('');
      setFormDescTr('');
      setFormExpandedDescAr('');
      setFormExpandedDescTr('');
      setFormImage('');
      setFormImages([]);
      setFormPricingMode('unit');
      setFormPrice(100);
      setFormCostPriceTRY('');
      setFormCostPriceUSD('');
      setFormSupplierTurmatsanCostTRY('');
      setFormSupplierSentezCostTRY('');
      setFormSupplierToramanCostTRY('');
      setFormSupplierVinilturkCostTRY('');
      setFormSupplierVinilturkCostUSD('');
      setFormSupplierTeknobaskiCostTRY('');
      setFormSupplierTeknobaskiCostUSD('');
      setFormSupplierPrestijCostTRY('');
      setFormSupplierPrestijCostUSD('');
      setFormSupplierRifCostTRY('');
      setFormSupplierRifCostUSD('');
      setFormCustomSuppliers([]);
      setFormSupplier1Name('');
      setFormSupplier1CostTRY('');
      setFormSupplier2Name('');
      setFormSupplier2CostTRY('');
      setFormSupplier3Name('');
      setFormSupplier3CostTRY('');
      setFormEbat('');
      setFormUnitNote('Adet');
      setFormMaterial('');
      setFormPrepTime('1-2 يوم عمل');
      setFormWeightKg('');
      setFormSeoTitle('');
      setFormSeoMetaDesc('');
      setFormPrintType('');
      setFormDevNotes('');
      setFormSupplier('');
      setFormSupplierCode('');
      setFormSupplierUrl('');
      setFormInternalNotes('');
      setFormStock(100);
      setFormKeywords('');
      setFormNote('');
      setFormVariants([]);
      setFormFreeShipping(false);
      setFormHasCoupon(false);
      setFormIsAdvantageous(false);
      setFormFastDelivery(false);
      setFormBestSeller(false);
      setFormLocalProduction(false);
      setFormMarketingBadges('');
      setFormHasDesignTemplate(false);
      setFormDesignTemplateUrl('');
      setFormDemoUrl('');
      setFormFieldInstallMode('auto');
      setFormConceptSummary('');
      setFormMaterialAndLetterType('');
      setFormLightingAndPower('');
      setFormMountingAndInstallation('');
      setFormPackagingAndTransit('');
      setFormSalesInfo('');
      setFormMaxOrderLimit('20');
      setFormWarrantyPolicy('');
      setFormOriginCountry('TR 🇹🇷 (تركيا)');
      setFormCareInstructions('');
      setFormSafetyInfo('');
      setFormPackagingOptions('');
      setFormFinishOptions('');
      setFormRelatedProductSkus('');
      setAiDraftImage('');
      setAiImageStatus(undefined);
    }
    setShowVariantForm(false);
    setEditingVariantIndex(null);
    setIsEditorOpen(true);
  };

  useEffect(() => {
    if (openAddProductTrigger && openAddProductTrigger > 0) {
      handleOpenEditor();
    }
  }, [openAddProductTrigger]);

  useEffect(() => {
    if (resetEditorTrigger && resetEditorTrigger > 0) {
      setIsEditorOpen(false);
      setEditingProduct(null);
      setLivePreviewProduct(null);
    }
  }, [resetEditorTrigger]);

  useEffect(() => {
    setIsEditorOpen(false);
    setEditingProduct(null);
    setLivePreviewProduct(null);
  }, [subView]);

  const [isDistributingFormImage, setIsDistributingFormImage] = useState(false);

  const formDraftProduct = useMemo<Product>(
    () => ({
      id: editingProduct?.id || formSku.trim() || '__draft__',
      sku: formSku.trim() || editingProduct?.sku,
      parentSku: formParentSku.trim() || undefined,
      catId: Number(formCatId) || 1,
      nameAr: formNameAr.trim(),
      nameTr: formNameTr.trim(),
      descAr: formDescAr.trim(),
      ebat: formEbat.trim() || undefined,
      material: formMaterial.trim() || undefined,
      image: formImage.trim(),
      pricingMode: formPricingMode,
      price: Number(formPrice) || 0,
      variants: formVariants,
    }),
    [editingProduct, formSku, formParentSku, formCatId, formNameAr, formNameTr, formDescAr, formEbat, formMaterial, formImage, formPricingMode, formPrice, formVariants]
  );

  const formQuantityVariantsInfo = useMemo(
    () => getProductQuantityVariantsInfo(formDraftProduct, lang === 'ar'),
    [formDraftProduct, lang]
  );

  const formQuantitySiblings = useMemo(
    () => (formNameAr.trim() ? findQuantitySiblingProducts(formDraftProduct, products) : []),
    [formDraftProduct, formNameAr, products]
  );

  const formSameModelSiblings = useMemo(
    () => (formNameAr.trim() ? findSameModelDifferentSizeProducts(formDraftProduct, products) : []),
    [formDraftProduct, formNameAr, products]
  );

  const handleDistributeFormImageToSiblings = async (targets: Product[], labelAr: string, labelTr: string) => {
    const cleanUrl = formImage.trim();
    if (!cleanUrl || isPlaceholderImage(cleanUrl) || targets.length === 0) return;
    setIsDistributingFormImage(true);
    try {
      const updatedBatch = targets.map((t) =>
        syncImageAcrossQuantityVariants(t, cleanUrl, t.images && t.images.length > 0 ? Array.from(new Set([cleanUrl, ...t.images.filter((u) => u && !isPlaceholderImage(u))])) : [cleanUrl])
      );
      await saveProductsBatchToFirestore(updatedBatch);
      const updatedMap = new Map(updatedBatch.map((p) => [p.id, p]));
      setProducts((prev) => prev.map((p) => updatedMap.get(p.id) || p));
      showToast(
        lang === 'ar'
          ? `✅ تم تعميم الصورة على ${updatedBatch.length} منتج (${labelAr}) وجميع أعدادها بنجاح!`
          : `✅ Görsel ${updatedBatch.length} ürüne (${labelTr}) başarıyla uygulandı!`,
        'success'
      );
    } catch (err) {
      console.error('Distribute form image error:', err);
      showToast(lang === 'ar' ? '❌ تعذّر تعميم الصورة على المنتجات المطابقة' : '❌ Görsel dağıtılamadı', 'error');
    } finally {
      setIsDistributingFormImage(false);
    }
  };

  // Upload Product Image to Cloudinary
  const handleUploadImageFile = async (file: File) => {
    if (!file) return;
    setIsUploadingImage(true);
    try {
      const namingCtx = {
        productId: editingProduct?.id || formSku || undefined,
        sku: formSku || editingProduct?.sku || undefined,
        categoryId: Number(formCatId || editingProduct?.catId || 9),
        subCategoryAr: formSubCatName || editingProduct?.subCatName || '',
        nameAr: formNameAr || editingProduct?.nameAr || '',
        nameTr: formNameTr || editingProduct?.nameTr || '',
        slideIndex: 0,
      };
      const identity = buildProductStudioAssetIdentity(namingCtx);
      showToast(
        lang === 'ar'
          ? `⏳ جاري توحيد الصورة (1200×1200 HD) ورفعها مباشرة إلى Cloudinary (${identity.studioFilename})...`
          : `⏳ Görsel 1200×1200 HD (${identity.studioFilename}) doğrudan Cloudinary'ye yükleniyor...`,
        'info'
      );
      const uploaded = await uploadProductStudioImage(file, namingCtx);
      const url = uploaded.url;
      const stemLower = uploaded.studioFilename.toLowerCase();
      const matchesSameAsset = (u: string) => {
        const clean = (u || '').split('?')[0].trim();
        return clean === uploaded.cleanPublicPath || clean.toLowerCase().endsWith(`/${stemLower}`);
      };
      const nextGallery = [
        url,
        ...formImages.filter((u, idx) => idx !== 0 && u && !isPlaceholderImage(u) && !matchesSameAsset(u) && u !== url),
      ];
      let nextVariants = formVariants;
      if (formVariants.length > 0) {
        const synced = syncImageAcrossQuantityVariants({ ...formDraftProduct, image: url }, url, nextGallery);
        if (synced.variants) nextVariants = synced.variants;
      }
      setFormImage(url);
      setFormImages(nextGallery);
      if (nextVariants !== formVariants) setFormVariants(nextVariants);

      // Immediately persist image change to Firestore + Server Cache when editing an existing product
      // so refreshing the page (F5) ALWAYS preserves the new Cloudinary image!
      let persistedToDb = false;
      if (editingProduct?.id) {
        const baseProduct = products.find((p) => p.id === editingProduct.id) || editingProduct;
        const syncedProduct = syncImageAcrossQuantityVariants(
          { ...baseProduct, image: url, images: nextGallery, variants: nextVariants.length > 0 ? nextVariants : baseProduct.variants },
          url,
          nextGallery
        );
        await saveProductToFirestore(syncedProduct);
        const dbIdx = PRODUCTS_DB.findIndex((p) => p.id === syncedProduct.id);
        if (dbIdx !== -1) PRODUCTS_DB[dbIdx] = syncedProduct;
        setProducts((prev) => prev.map((p) => (p.id === syncedProduct.id ? syncedProduct : p)));
        setEditingProduct(syncedProduct);
        window.dispatchEvent(new Event('alaa-products-updated'));
        persistedToDb = true;
      }

      const cloudLabelAr = uploaded.uploadedToCloudinary ? 'ورفعها مباشرة إلى Cloudinary' : 'محلياً (بانتظار السحابة)';
      const saveLabelAr = persistedToDb ? 'وتم تثبيتها في المنتج فوراً' : '(اضغط حفظ المنتج لإنشائه)';
      showToast(
        formQuantityVariantsInfo.hasQuantityVariants
          ? (lang === 'ar'
              ? `✅ تم اعتماد الصورة (${uploaded.studioFilename}) ${cloudLabelAr} ${saveLabelAr} وتعميمها على الأعداد (${formQuantityVariantsInfo.quantityVariants.length}) — بانتظار رفعك لها على Google Drive!`
              : `✅ Görsel (${uploaded.studioFilename}) Cloudinary'ye yüklendi ve kaydedildi — Google Drive arşivi için hazır!`)
          : (lang === 'ar'
              ? `✅ تم اعتماد الصورة (${uploaded.studioFilename}) ${cloudLabelAr} ${saveLabelAr} — بانتظار رفعك لها على Google Drive!`
              : `✅ Görsel (${uploaded.studioFilename}) Cloudinary'ye yüklendi ve kaydedildi — Google Drive için hazır!`),
        'success'
      );
    } catch (err: any) {
      console.error('Upload product image error:', err);
      showToast(err?.message || (lang === 'ar' ? '❌ فشل رفع وحفظ الصورة' : '❌ Görsel yüklenemedi'), 'error');
    } finally {
      setIsUploadingImage(false);
    }
  };

  // Multi-image gallery helpers (Slide 1, Slide 2, Slide 3...)
  const handleUploadGalleryImageFile = async (file: File, replaceIndex?: number) => {
    if (!file) return;
    setIsUploadingGalleryImage(true);
    try {
      const currentGallery =
        formImagesRef.current.length > 0
          ? [...formImagesRef.current]
          : formImageRef.current.trim() && !isPlaceholderImage(formImageRef.current)
          ? [formImageRef.current.trim()]
          : [];

      const isExplicitReplace =
        typeof replaceIndex === 'number' && replaceIndex >= 0 && replaceIndex < currentGallery.length;

      // Pick a slideIndex that never collides with existing image filenames when appending
      let targetSlideIndex = isExplicitReplace ? replaceIndex! : currentGallery.length;
      if (!isExplicitReplace) {
        const existingBasenames = new Set(
          currentGallery.map((u) => (u || '').split('?')[0].split('/').pop()?.toLowerCase() || '')
        );
        while (targetSlideIndex < 50) {
          const probe = buildProductStudioAssetIdentity({
            productId: editingProduct?.id || formSku || undefined,
            sku: formSku || editingProduct?.sku || undefined,
            categoryId: Number(formCatId || editingProduct?.catId || 9),
            subCategoryAr: formSubCatName || editingProduct?.subCatName || '',
            nameAr: formNameAr || editingProduct?.nameAr || '',
            nameTr: formNameTr || editingProduct?.nameTr || '',
            slideIndex: targetSlideIndex,
          });
          if (!existingBasenames.has(probe.studioFilename.toLowerCase())) break;
          targetSlideIndex += 1;
        }
      }

      const namingCtx = {
        productId: editingProduct?.id || formSku || undefined,
        sku: formSku || editingProduct?.sku || undefined,
        categoryId: Number(formCatId || editingProduct?.catId || 9),
        subCategoryAr: formSubCatName || editingProduct?.subCatName || '',
        nameAr: formNameAr || editingProduct?.nameAr || '',
        nameTr: formNameTr || editingProduct?.nameTr || '',
        slideIndex: targetSlideIndex,
      };
      const identity = buildProductStudioAssetIdentity(namingCtx);
      showToast(
        lang === 'ar'
          ? `⏳ جاري توحيد الصورة (1200×1200 HD) ورفعها مباشرة إلى Cloudinary (${identity.studioFilename})...`
          : `⏳ Galeri görseli (${identity.studioFilename}) doğrudan Cloudinary'ye yükleniyor...`,
        'info'
      );
      const uploaded = await uploadProductStudioImage(file, namingCtx);
      const url = uploaded.url;

      const nextGallery = [...currentGallery];
      let nextMain = formImageRef.current;
      if (isExplicitReplace) {
        nextGallery[replaceIndex!] = url;
        if (replaceIndex === 0) nextMain = url;
      } else {
        if (nextGallery.length === 0 && (!nextMain.trim() || isPlaceholderImage(nextMain))) {
          nextMain = url;
        }
        nextGallery.push(url);
      }
      if ((!nextMain.trim() || isPlaceholderImage(nextMain)) && nextGallery[0]) {
        nextMain = nextGallery[0];
      }

      formImagesRef.current = nextGallery;
      formImageRef.current = nextMain;
      setFormImages(nextGallery);
      setFormImage(nextMain);

      let persistedToDb = false;
      if (editingProduct?.id) {
        const baseProduct = products.find((p) => p.id === editingProduct.id) || editingProduct;
        const syncedProduct = syncImageAcrossQuantityVariants(
          { ...baseProduct, image: nextMain, images: nextGallery },
          nextMain,
          nextGallery
        );
        await saveProductToFirestore(syncedProduct);
        const dbIdx = PRODUCTS_DB.findIndex((p) => p.id === syncedProduct.id);
        if (dbIdx !== -1) PRODUCTS_DB[dbIdx] = syncedProduct;
        setProducts((prev) => prev.map((p) => (p.id === syncedProduct.id ? syncedProduct : p)));
        setEditingProduct(syncedProduct);
        window.dispatchEvent(new Event('alaa-products-updated'));
        persistedToDb = true;
      }

      showToast(
        lang === 'ar'
          ? `✅ تم رفع الصورة (${uploaded.studioFilename}) مباشرة إلى Cloudinary ${persistedToDb ? 'وتثبيتها في معرض المنتج فوراً' : ''}`
          : `✅ Görsel (${uploaded.studioFilename}) Cloudinary'ye yüklendi ve galeriye kaydedildi`,
        'success'
      );
      triggerCenterSaveNotice(
        lang === 'ar'
          ? isExplicitReplace
            ? 'تم استبدال الصورة وحفظ التعديل'
            : `تمت إضافة الصورة رقم ${nextGallery.length} بنجاح`
          : isExplicitReplace
          ? 'Görsel güncellendi'
          : `${nextGallery.length}. görsel eklendi`,
        lang === 'ar'
          ? `إجمالي صور المنتج الآن: ${nextGallery.length}`
          : `Toplam ürün görseli: ${nextGallery.length}`
      );
    } catch (err: any) {
      console.error('Upload gallery image error:', err);
      showToast(err?.message || (lang === 'ar' ? '❌ فشل رفع وحفظ صورة المعرض' : '❌ Galeri görseli yüklenemedi'), 'error');
    } finally {
      setIsUploadingGalleryImage(false);
    }
  };

  // Direct Drag-and-Drop / Quick Upload on any Product Row Thumbnail in the Catalog Table
  // Always APPENDS new images to existing product gallery instead of deleting old images!
  const handleQuickRowImageUpload = async (prod: Product, rawFiles: FileList | File[]) => {
    const files = Array.from(rawFiles || []).filter(
      (f) => f && (f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(f.name))
    );
    if (files.length === 0) return;
    setUploadingRowImageId(prod.id);
    try {
      const existingImages = (
        prod.images && prod.images.length > 0 ? prod.images : prod.image ? [prod.image] : []
      ).filter((u) => Boolean(u) && !isPlaceholderImage(u));

      const existingBasenames = new Set(
        existingImages.map((u) => u.split('?')[0].split('/').pop()?.toLowerCase() || '')
      );
      let nextSlideIdx = existingImages.length;

      const assignedNames: string[] = [];
      const uploadedUrls: string[] = [];
      for (let idx = 0; idx < files.length; idx++) {
        const file = files[idx];
        while (nextSlideIdx < 50) {
          const probe = buildProductStudioAssetIdentity({
            productId: prod.id,
            sku: prod.sku,
            categoryId: prod.catId,
            subCategoryAr: prod.subCatName,
            nameAr: prod.nameAr,
            nameTr: prod.nameTr,
            slideIndex: nextSlideIdx,
          });
          if (!existingBasenames.has(probe.studioFilename.toLowerCase())) break;
          nextSlideIdx += 1;
        }
        const namingCtx = {
          productId: prod.id,
          sku: prod.sku,
          categoryId: prod.catId,
          subCategoryAr: prod.subCatName,
          nameAr: prod.nameAr,
          nameTr: prod.nameTr,
          slideIndex: nextSlideIdx,
        };
        const identity = buildProductStudioAssetIdentity(namingCtx);
        existingBasenames.add(identity.studioFilename.toLowerCase());
        nextSlideIdx += 1;

        if (idx === 0) {
          showToast(
            lang === 'ar'
              ? `⏳ جاري إضافة ${files.length > 1 ? `${files.length} صور` : 'صورة'} (${identity.studioFilename}) إلى معرض "${prod.nameAr}"...`
              : `⏳ "${prod.nameTr}" galerisine görsel (${identity.studioFilename}) ekleniyor...`,
            'info'
          );
        }
        const uploaded = await uploadProductStudioImage(file, namingCtx);
        assignedNames.push(uploaded.studioFilename);
        uploadedUrls.push(uploaded.url);
      }
      if (uploadedUrls.length === 0) return;

      // Preserve existing images in their original order and append newly dropped images
      const combined = Array.from(new Set([...existingImages, ...uploadedUrls]));
      const nextMain = existingImages[0] || uploadedUrls[0] || prod.image || '';

      const syncedProduct = syncImageAcrossQuantityVariants(prod, nextMain, combined);
      await saveProductToFirestore(syncedProduct);
      const dbIdx = PRODUCTS_DB.findIndex((p) => p.id === syncedProduct.id);
      if (dbIdx !== -1) {
        PRODUCTS_DB[dbIdx] = syncedProduct;
      }
      setProducts((prev) => prev.map((p) => (p.id === syncedProduct.id ? syncedProduct : p)));
      window.dispatchEvent(new Event('alaa-products-updated'));
      showToast(
        lang === 'ar'
          ? `✅ تمت إضافة ${assignedNames.length === 1 ? 'صورة إضافية' : `${assignedNames.length} صور إضافية`} (${assignedNames.join(' ، ')}) مع الحفاظ على الصور القديمة!`
          : `✅ ${assignedNames.length} yeni görsel mevcut görseller korunarak eklendi!`,
        'success'
      );
      triggerCenterSaveNotice(
        lang === 'ar' ? 'تم حفظ الصور الجديدة بنجاح' : 'Yeni görseller kaydedildi',
        lang === 'ar'
          ? `${prod.nameAr} — إجمالي الصور: ${combined.length}`
          : `${prod.nameTr} — Toplam görsel: ${combined.length}`
      );
    } catch (err: any) {
      console.error('Quick row image upload error:', err);
      showToast(err?.message || (lang === 'ar' ? '❌ تعذر رفع وحفظ الصورة' : '❌ Görsel yüklenemedi'), 'error');
    } finally {
      setUploadingRowImageId(null);
    }
  };

  const persistModalGalleryChange = async (nextMain: string, nextGallery: string[]) => {
    if (!editingProduct?.id) return;
    try {
      const baseProduct = products.find((p) => p.id === editingProduct.id) || editingProduct;
      const syncedProduct = syncImageAcrossQuantityVariants(
        { ...baseProduct, image: nextMain, images: nextGallery },
        nextMain,
        nextGallery
      );
      await saveProductToFirestore(syncedProduct);
      const dbIdx = PRODUCTS_DB.findIndex((p) => p.id === syncedProduct.id);
      if (dbIdx !== -1) PRODUCTS_DB[dbIdx] = syncedProduct;
      setProducts((prev) => prev.map((p) => (p.id === syncedProduct.id ? syncedProduct : p)));
      setEditingProduct(syncedProduct);
      window.dispatchEvent(new Event('alaa-products-updated'));
    } catch (err) {
      console.warn('Auto-save gallery change failed:', err);
    }
  };

  const handleMoveGalleryImage = (fromIdx: number, toIdx: number) => {
    const baseList =
      formImages.length > 0
        ? [...formImages]
        : formImage.trim()
        ? [formImage.trim()]
        : [];
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= baseList.length ||
      toIdx >= baseList.length
    ) {
      return;
    }
    const [moved] = baseList.splice(fromIdx, 1);
    baseList.splice(toIdx, 0, moved);
    const nextMain = baseList[0] || '';
    formImagesRef.current = baseList;
    formImageRef.current = nextMain;
    setFormImages(baseList);
    setFormImage(nextMain);
    void persistModalGalleryChange(nextMain, baseList);
    triggerCenterSaveNotice(
      lang === 'ar' ? 'تم حفظ ترتيب الصور' : 'Görsel sırası kaydedildi',
      lang === 'ar'
        ? `تم نقل الصورة إلى الترتيب رقم ${toIdx + 1}${toIdx === 0 ? ' (الصورة الرئيسية)' : ''}`
        : `Görsel ${toIdx + 1}. sıraya taşındı`
    );
  };

  const handleSetGalleryImageAsMain = (idx: number) => {
    handleMoveGalleryImage(idx, 0);
  };

  const handleRemoveGalleryImage = (idx: number) => {
    const next = formImages.filter((_, i) => i !== idx);
    const nextMain = idx === 0 ? next[0] || '' : formImage;
    formImagesRef.current = next;
    formImageRef.current = nextMain;
    setFormImages(next);
    if (idx === 0) {
      setFormImage(nextMain);
    }
    void persistModalGalleryChange(nextMain, next);
  };

  const handleUpdateGalleryImageUrl = (idx: number, newUrl: string) => {
    setFormImages((prev) => {
      const next = [...prev];
      next[idx] = newUrl;
      formImagesRef.current = next;
      if (idx === 0) {
        formImageRef.current = newUrl;
        setFormImage(newUrl);
      }
      return next;
    });
  };

  const renderMultiGallerySection = (compact = false) => {
    const galleryList = formImages.length > 0
      ? formImages
      : (formImage.trim() ? [formImage.trim()] : []);
    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onDrop={async (e) => {
          e.preventDefault();
          e.stopPropagation();
          const files = Array.from(e.dataTransfer?.files || []).filter(
            (f) => f && (f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(f.name))
          );
          for (const file of files) {
            await handleUploadGalleryImageFile(file);
          }
        }}
        className={`${compact ? 'p-3' : 'p-4'} bg-white rounded-2xl border-2 border-dashed border-slate-200 hover:border-emerald-400 transition space-y-3`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-black text-slate-900">
              {lang === 'ar'
                ? `معرض صور المنتج (${galleryList.length} ${galleryList.length === 1 ? 'صورة' : 'صور'})`
                : `Ürün Galerisi (${galleryList.length} Görsel)`}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-bold">
              {lang === 'ar' ? 'اسحب وأفلت الصور هنا أو اضغط للرفع (1200×1200 HD)' : 'Sürükle & Bırak (1200×1200 HD)'}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setFormImages((prev) => [...prev, ''])}
              className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition cursor-pointer"
            >
              {lang === 'ar' ? '+ إضافة رابط صورة' : '+ Link Ekle'}
            </button>
            <label className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition">
              <i className={`fas ${isUploadingGalleryImage ? 'fa-spinner fa-spin' : 'fa-plus'}`}></i>
              <span>{lang === 'ar' ? 'رفع / سحب صور إضافية (2، 3...)' : 'Ek Görsel Yükle'}</span>
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                disabled={isUploadingGalleryImage}
                onChange={async (e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = '';
                  for (const file of files) {
                    await handleUploadGalleryImageFile(file);
                  }
                }}
              />
            </label>
          </div>
        </div>

        {galleryList.length === 0 ? (
          <p className="text-[11px] text-slate-400 font-semibold text-center py-3">
            {lang === 'ar' ? 'اسحب وأفلت صور المنتج هنا أو اضغط على زر الرفع أعلاه.' : 'Görselleri buraya sürükleyip bırakın.'}
          </p>
        ) : (
          <div className="space-y-2">
            {galleryList.map((imgUrl, idx) => (
              <div
                key={`gal-slot-${idx}`}
                draggable={galleryList.length > 1}
                onDragStart={(e) => {
                  if ((e.target as HTMLElement)?.tagName === 'INPUT') {
                    e.preventDefault();
                    return;
                  }
                  setDraggedGalleryIdx(idx);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', String(idx));
                }}
                onDragEnd={() => {
                  setDraggedGalleryIdx(null);
                  setDragOverGalleryIdx(null);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (draggedGalleryIdx !== null && draggedGalleryIdx !== idx) {
                    setDragOverGalleryIdx(idx);
                  }
                }}
                onDragLeave={() => {
                  if (dragOverGalleryIdx === idx) setDragOverGalleryIdx(null);
                }}
                onDrop={async (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const files = Array.from(e.dataTransfer?.files || []).filter(
                    (f) => f && (f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(f.name))
                  );
                  if (files.length > 0) {
                    setDraggedGalleryIdx(null);
                    setDragOverGalleryIdx(null);
                    for (const file of files) {
                      await handleUploadGalleryImageFile(file);
                    }
                    return;
                  }
                  if (draggedGalleryIdx !== null && draggedGalleryIdx !== idx) {
                    handleMoveGalleryImage(draggedGalleryIdx, idx);
                  }
                  setDraggedGalleryIdx(null);
                  setDragOverGalleryIdx(null);
                }}
                className={`flex flex-col sm:flex-row sm:items-center gap-2.5 p-2.5 rounded-xl border transition ${
                  dragOverGalleryIdx === idx
                    ? 'border-2 border-dashed border-orange-500 bg-orange-50/70 ring-2 ring-orange-500/20'
                    : draggedGalleryIdx === idx
                    ? 'opacity-50 border-slate-300 bg-slate-100'
                    : idx === 0
                    ? 'bg-emerald-50/50 border-emerald-200'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 shrink-0">
                  {galleryList.length > 1 && (
                    <span
                      title={lang === 'ar' ? 'اسحب لتغيير ترتيب العرض' : 'Sırayı değiştirmek için sürükleyin'}
                      className="text-slate-400 hover:text-slate-700 cursor-grab active:cursor-grabbing px-1 py-1"
                    >
                      <i className="fas fa-grip-vertical text-xs"></i>
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-black shrink-0 ${
                      idx === 0 ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-white'
                    }`}
                  >
                    {idx === 0
                      ? (lang === 'ar' ? 'صورة 1 ★ رئيسية' : '1 ★ Ana')
                      : (lang === 'ar' ? `صورة ${idx + 1}` : `Görsel ${idx + 1}`)}
                  </span>
                  {imgUrl ? (
                    <img
                      src={getOptimizedImageUrl(imgUrl, { width: 100, height: 100, quality: 'auto' })}
                      alt={`Slide ${idx + 1}`}
                      className="w-12 h-12 object-cover rounded-lg border border-slate-300 bg-white shrink-0"
                      loading="lazy"
                      decoding="async"
                      width={48}
                      height={48}
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center text-slate-300 shrink-0">
                      <i className="fas fa-image"></i>
                    </div>
                  )}
                </div>

                <input
                  type="text"
                  dir="ltr"
                  value={imgUrl}
                  onChange={(e) => handleUpdateGalleryImageUrl(idx, e.target.value)}
                  placeholder="https://res.cloudinary.com/..."
                  className="flex-1 min-w-0 border border-slate-200 bg-white rounded-lg px-2.5 py-1.5 text-[11px] font-mono focus:border-emerald-500 focus:outline-hidden"
                />

                <div className="flex items-center gap-1 shrink-0">
                  {galleryList.length > 1 && (
                    <>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveGalleryImage(idx, idx - 1)}
                        title={lang === 'ar' ? 'تقديم للأعلى في الترتيب' : 'Yukarı taşı'}
                        className="px-2 py-1.5 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-30 text-slate-700 border border-slate-200 text-[10px] font-bold transition cursor-pointer disabled:cursor-not-allowed"
                      >
                        <i className="fas fa-arrow-up"></i>
                      </button>
                      <button
                        type="button"
                        disabled={idx === galleryList.length - 1}
                        onClick={() => handleMoveGalleryImage(idx, idx + 1)}
                        title={lang === 'ar' ? 'تأخير للأسفل في الترتيب' : 'Aşağı taşı'}
                        className="px-2 py-1.5 rounded-lg bg-white hover:bg-slate-100 disabled:opacity-30 text-slate-700 border border-slate-200 text-[10px] font-bold transition cursor-pointer disabled:cursor-not-allowed"
                      >
                        <i className="fas fa-arrow-down"></i>
                      </button>
                    </>
                  )}
                  <label
                    title={lang === 'ar' ? 'استبدال هذه الصورة فقط من جهازك' : 'Bu görseli değiştir'}
                    className="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-bold cursor-pointer transition"
                  >
                    <i className="fas fa-upload"></i>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={isUploadingGalleryImage}
                      onChange={(e) => {
                        if (e.target.files?.[0]) handleUploadGalleryImageFile(e.target.files[0], idx);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={() => handleSetGalleryImageAsMain(idx)}
                      title={lang === 'ar' ? 'تعيين كصورة رئيسية (1)' : 'Ana görsel yap'}
                      className="px-2 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-800 text-[10px] font-black transition cursor-pointer"
                    >
                      ★
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveGalleryImage(idx)}
                    title={lang === 'ar' ? 'حذف هذه الصورة من المعرض' : 'Görseli kaldır'}
                    className="px-2 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[10px] font-bold transition cursor-pointer"
                  >
                    <i className="fas fa-trash"></i>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  // AI Auto-translate & Description generator via Gemini API
  const handleGenerateAiDescription = async (targetLang: 'ar' | 'tr') => {
    const prodName = targetLang === 'ar' ? (formNameAr || formNameTr) : (formNameTr || formNameAr);
    if (!prodName || !prodName.trim()) {
      showToast(lang === 'ar' ? '⚠️ يرجى كتابة اسم المنتج أولاً.' : '⚠️ Lütfen ürün adını girin.', 'error');
      return;
    }

    if (targetLang === 'ar') setIsGeneratingAiDescAr(true);
    else setIsGeneratingAiDescTr(true);

    const currentRetry = targetLang === 'ar' ? retryCountAr + 1 : retryCountTr + 1;
    if (targetLang === 'ar') setRetryCountAr(currentRetry);
    else setRetryCountTr(currentRetry);

    try {
      const selectedCat = CATEGORIES.find(c => c.id === Number(formCatId));
      const catLabel = selectedCat ? (lang === 'ar' ? selectedCat.nameAr : selectedCat.nameTr) : '';

      const res = await authFetch('/api/generate-product-description', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productName: prodName,
          category: catLabel,
          keywords: formKeywords,
          lang: targetLang,
          retryCount: currentRetry
        })
      });

      const data = await res.json();
      if (!res.ok || !data.description) {
        throw new Error(data.error || 'فشل توليد الوصف');
      }

      if (targetLang === 'ar') {
        setFormDescAr(data.description);
      } else {
        setFormDescTr(data.description);
      }

      showToast(
        lang === 'ar' 
          ? `✨ تم توليد نموذج وصف جديد (#${data.variationIndex || currentRetry}) بنجاح!` 
          : `✨ Yeni açıklama varyasyonu (#${data.variationIndex || currentRetry}) oluşturuldu!`,
        'success'
      );
    } catch (err: any) {
      console.error('Error generating product description:', err);
      showToast(lang === 'ar' ? `❌ خطأ في التوليد: ${err.message}` : `❌ Hata: ${err.message}`, 'error');
    } finally {
      if (targetLang === 'ar') setIsGeneratingAiDescAr(false);
      else setIsGeneratingAiDescTr(false);
    }
  };

  const handleGenerateBothAiDescriptions = async () => {
    const prodName = formNameAr || formNameTr;
    if (!prodName || !prodName.trim()) {
      showToast(lang === 'ar' ? '⚠️ يرجى كتابة اسم المنتج أولاً.' : '⚠️ Lütfen ürün adını girin.', 'error');
      return;
    }

    setIsGeneratingBothAi(true);
    const nextRetry = Math.max(retryCountAr, retryCountTr) + 1;
    setRetryCountAr(nextRetry);
    setRetryCountTr(nextRetry);

    try {
      const selectedCat = CATEGORIES.find(c => c.id === Number(formCatId));
      const catLabel = selectedCat ? (lang === 'ar' ? selectedCat.nameAr : selectedCat.nameTr) : '';

      const res = await authFetch('/api/generate-product-description', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productName: prodName,
          category: catLabel,
          keywords: formKeywords,
          generateBoth: true,
          retryCount: nextRetry
        })
      });

      const data = await res.json();
      if (!res.ok || (!data.descriptionAr && !data.descriptionTr)) {
        throw new Error(data.error || 'فشل توليد الوصفين');
      }

      if (data.descriptionAr) setFormDescAr(data.descriptionAr);
      if (data.descriptionTr) setFormDescTr(data.descriptionTr);

      showToast(
        lang === 'ar' 
          ? `✨ تم توليد الوصفين (العربي والتركي) بنموذج رقم (#${data.variationIndex || nextRetry}) بنجاح!` 
          : `✨ Arapça ve Türkçe açıklamalar başarıyla oluşturuldu!`,
        'success'
      );
    } catch (err: any) {
      showToast(lang === 'ar' ? `❌ خطأ في التوليد: ${err.message}` : `❌ Hata: ${err.message}`, 'error');
    } finally {
      setIsGeneratingBothAi(false);
    }
  };

  const handleTranslateDescription = async (sourceLang: 'ar' | 'tr') => {
    const sourceText = sourceLang === 'ar' ? formDescAr : formDescTr;
    if (!sourceText || !sourceText.trim()) {
      showToast(lang === 'ar' ? '⚠️ لا يوجد نص للترجمة.' : '⚠️ Çevrilecek metin yok.', 'error');
      return;
    }

    setIsTranslatingDesc(true);
    try {
      const targetLang = sourceLang === 'ar' ? 'tr' : 'ar';
      const res = await authFetch('/api/translate-product-description', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: sourceText,
          sourceLang,
          targetLang
        })
      });

      const data = await res.json();
      if (!res.ok || !data.translatedText) {
        throw new Error(data.error || 'فشلت الترجمة');
      }

      if (targetLang === 'tr') {
        setFormDescTr(data.translatedText);
      } else {
        setFormDescAr(data.translatedText);
      }

      showToast(
        lang === 'ar' ? '🌐 تم ترجمة الوصف بدقة عالية بين اللغتين!' : '🌐 Açıklama başarıyla çevrildi!',
        'success'
      );
    } catch (err: any) {
      showToast(lang === 'ar' ? `❌ خطأ في الترجمة: ${err.message}` : `❌ Çeviri hatası: ${err.message}`, 'error');
    } finally {
      setIsTranslatingDesc(false);
    }
  };

  // 🪄 Magic Wand AI Enhancer / Generator for any product field
  const handleAiEnhanceField = async (fieldName: string) => {
    const prodName = formNameAr || formNameTr;
    if (!prodName || !prodName.trim()) {
      showToast(
        lang === 'ar' 
          ? '⚠️ يرجى كتابة اسم المنتج أولاً لتتمكن العصا السحرية من صياغة وتوليد المحتوى بدقة.' 
          : '⚠️ Lütfen önce ürün adını girin.', 
        'error'
      );
      return;
    }

    setEnhancingFields(prev => ({ ...prev, [fieldName]: true }));
    try {
      const selectedCat = CATEGORIES.find(c => c.id === Number(formCatId));
      const catLabel = selectedCat ? (lang === 'ar' ? selectedCat.nameAr : selectedCat.nameTr) : '';

      let currentText = '';
      if (fieldName === 'specifications') currentText = formSpecifications;
      else if (fieldName === 'fileInstructions') currentText = formFileInstructions;
      else if (fieldName === 'shippingInfo') currentText = formShippingInfo;
      else if (fieldName === 'material') currentText = formMaterial;
      else if (fieldName === 'nameAr') currentText = formNameAr;
      else if (fieldName === 'descAr') currentText = formDescAr;

      const res = await authFetch('/api/ai/enhance-product-field', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          field: fieldName,
          currentText,
          productName: prodName,
          category: catLabel,
          material: formMaterial,
          ebat: formEbat
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشلت معالجة الحقل بالذكاء الاصطناعي');

      if (fieldName === 'allTechnicalSpecs') {
        if (data.data) {
          if (data.data.specifications) setFormSpecifications(data.data.specifications);
          if (data.data.fileInstructions) setFormFileInstructions(data.data.fileInstructions);
          if (data.data.shippingInfo) setFormShippingInfo(data.data.shippingInfo);
          showToast(
            lang === 'ar' 
              ? '🪄 تم توليد وتنسيق كافة المواصفات والتعليمات الفنية بنجاح!' 
              : '🪄 Teknik özellikler başarıyla oluşturuldu!', 
            'success'
          );
        }
      } else if (data.text) {
        if (fieldName === 'specifications') setFormSpecifications(data.text);
        else if (fieldName === 'fileInstructions') setFormFileInstructions(data.text);
        else if (fieldName === 'shippingInfo') setFormShippingInfo(data.text);
        else if (fieldName === 'material') setFormMaterial(data.text);
        else if (fieldName === 'nameAr') setFormNameAr(data.text);
        else if (fieldName === 'descAr') setFormDescAr(data.text);
        else if (fieldName === 'seoTitle') setFormSeoTitle(data.text);
        else if (fieldName === 'keywords') setFormKeywords(data.text);
        else if (fieldName === 'seoMetaDesc') setFormSeoMetaDesc(data.text);
        else if (fieldName === 'expandedDescAr') setFormExpandedDescAr(data.text);
        else if (fieldName === 'expandedDescTr') setFormExpandedDescTr(data.text);
        else if (fieldName === 'prepTime') setFormPrepTime(data.text);
        else if (fieldName === 'weightKg') setFormWeightKg(data.text);
        else if (fieldName === 'supplier') setFormSupplier(data.text);
        else if (fieldName === 'internalNotes') setFormInternalNotes(data.text);
        else if (fieldName === 'printType') setFormPrintType(data.text);
        else if (fieldName === 'devNotes') setFormDevNotes(data.text);
        showToast(
          lang === 'ar' 
            ? '🪄 تم تحسين وصياغة النص بنجاح!' 
            : '🪄 Metin başarıyla iyileştirildi!', 
            'success'
        );
      }
    } catch (err: any) {
      console.error('Error enhancing field:', err);
      showToast(lang === 'ar' ? `❌ خطأ في المعالجة: ${err.message}` : `❌ Hata: ${err.message}`, 'error');
    } finally {
      setEnhancingFields(prev => ({ ...prev, [fieldName]: false }));
    }
  };

  // 🌟 AI Auto-Pilot: Full Store-Ready Product Generation via Gemini
  const handleFullAiProductGeneration = async () => {
    const prodName = formNameAr || formNameTr;
    const sku = formSku;
    if (!prodName?.trim() && !sku?.trim()) {
      showToast(
        lang === 'ar' 
          ? '⚠️ يرجى كتابة اسم المنتج أو كود الـ SKU أولاً للبدء بالتوليد الشامل.' 
          : '⚠️ Lütfen ürün adı veya SKU kodunu girin.', 
        'error'
      );
      return;
    }

    setIsFullAiGenerating(true);
    try {
      const selectedCat = CATEGORIES.find(c => c.id === Number(formCatId));
      const catLabel = selectedCat ? (lang === 'ar' ? selectedCat.nameAr : selectedCat.nameTr) : '';

      const res = await authFetch('/api/ai/full-product-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productName: prodName,
          sku: sku,
          category: catLabel,
          material: formMaterial,
          currentEbat: formEbat,
          currentPrice: formPrice
        })
      });

      const resData = await res.json();
      if (!res.ok || !resData.success || !resData.data) {
        throw new Error(resData.error || 'فشل التوليد الذكي للمنتج');
      }

      const d = resData.data;
      if (d.nameAr && (!formNameAr.trim() || isTextMissingArabicOrTurkish(formNameAr))) setFormNameAr(d.nameAr);
      if (d.nameTr && (!formNameTr.trim() || formNameTr === formNameAr)) setFormNameTr(d.nameTr);
      if (d.descriptionAr) setFormDescAr(d.descriptionAr);
      if (d.descriptionTr) setFormDescTr(d.descriptionTr);
      if (d.seoTitle) setFormSeoTitle(d.seoTitle);
      if (d.seoKeywords) setFormKeywords(d.seoKeywords);
      if (d.material && !formMaterial) setFormMaterial(d.material);
      if (d.specifications) setFormSpecifications(d.specifications);
      if (d.fileInstructions) setFormFileInstructions(d.fileInstructions);
      if (d.shippingInfo) setFormShippingInfo(d.shippingInfo);
      if (d.prepTime) setFormPrepTime(d.prepTime);
      if (d.suggestedUnitNote && !formUnitNote) setFormUnitNote(d.suggestedUnitNote);

      showToast(
        lang === 'ar' 
          ? '✨ تم توليد كافة بيانات ومواصفات المنتج الإعلانية والتقنية بنجاح وأصبح جاهزاً للمتجر (Store-Ready)!' 
          : '✨ Ürün verileri ve teknik özellikleri yapay zeka ile başarıyla oluşturuldu!',
        'success'
      );
    } catch (err: any) {
      console.error('Error in handleFullAiProductGeneration:', err);
      showToast(lang === 'ar' ? `❌ خطأ في التوليد الذكي: ${err.message}` : `❌ Hata: ${err.message}`, 'error');
    } finally {
      setIsFullAiGenerating(false);
    }
  };

  // 🌐✨ AI Translator & Proofreader for Single Product Form (Arabic ⇄ Turkish)
  const handleProofreadAndTranslateForm = async () => {
    if (!formNameAr.trim() && !formNameTr.trim()) {
      showToast(
        lang === 'ar'
          ? '⚠️ اكتب اسم المنتج (بالعربية أو بالتركية) أولاً ليقوم المترجم والمصحح بضبط الحقول.'
          : '⚠️ Önce ürün adını (Arapça veya Türkçe) girin.',
        'error'
      );
      return;
    }

    setIsProofreadingForm(true);
    try {
      const payloads: LocalizableProductPayload[] = [
        {
          key: 'main',
          nameAr: formNameAr,
          nameTr: formNameTr,
          subCatName: formSubCatName,
          descAr: formDescAr,
          descTr: formDescTr,
          expandedDescAr: formExpandedDescAr,
          expandedDescTr: formExpandedDescTr,
          material: formMaterial,
          specifications: formSpecifications,
          fileInstructions: formFileInstructions,
          shippingInfo: formShippingInfo,
          prepTime: formPrepTime,
          unitNote: formUnitNote,
          seoTitle: formSeoTitle,
          seoMetaDesc: formSeoMetaDesc,
        }
      ];

      formVariants.forEach((v, idx) => {
        if (v.nameAr?.trim() || v.nameTr?.trim()) {
          payloads.push({
            key: `var:${idx}`,
            nameAr: v.nameAr || '',
            nameTr: v.nameTr || '',
            descAr: v.descAr || '',
            descTr: v.descTr || '',
            material: v.material || '',
            prepTime: v.prepTime || '',
            unitNote: v.unitNote || '',
          });
        }
      });

      const localizedMap = await localizeAndProofreadBatch(payloads);
      const mainLoc = localizedMap.get('main');
      if (mainLoc) {
        if (mainLoc.nameAr?.trim()) setFormNameAr(mainLoc.nameAr.trim());
        if (mainLoc.nameTr?.trim()) setFormNameTr(mainLoc.nameTr.trim());
        if (mainLoc.subCatName?.trim()) setFormSubCatName(mainLoc.subCatName.trim());
        if (mainLoc.descAr?.trim()) setFormDescAr(mainLoc.descAr.trim());
        if (mainLoc.descTr?.trim()) setFormDescTr(mainLoc.descTr.trim());
        if (mainLoc.expandedDescAr?.trim()) setFormExpandedDescAr(mainLoc.expandedDescAr.trim());
        if (mainLoc.expandedDescTr?.trim()) setFormExpandedDescTr(mainLoc.expandedDescTr.trim());
        if (mainLoc.material?.trim()) setFormMaterial(mainLoc.material.trim());
        if (mainLoc.specifications?.trim()) setFormSpecifications(mainLoc.specifications.trim());
        if (mainLoc.fileInstructions?.trim()) setFormFileInstructions(mainLoc.fileInstructions.trim());
        if (mainLoc.shippingInfo?.trim()) setFormShippingInfo(mainLoc.shippingInfo.trim());
        if (mainLoc.prepTime?.trim()) setFormPrepTime(mainLoc.prepTime.trim());
        if (mainLoc.unitNote?.trim()) setFormUnitNote(mainLoc.unitNote.trim());
        if (mainLoc.seoTitle?.trim()) setFormSeoTitle(mainLoc.seoTitle.trim());
        if (mainLoc.seoMetaDesc?.trim()) setFormSeoMetaDesc(mainLoc.seoMetaDesc.trim());
      }

      if (formVariants.length > 0) {
        setFormVariants((prev) =>
          prev.map((v, idx) => {
            const vLoc = localizedMap.get(`var:${idx}`);
            if (!vLoc) return v;
            return {
              ...v,
              nameAr: vLoc.nameAr?.trim() || v.nameAr,
              nameTr: vLoc.nameTr?.trim() || v.nameTr,
              descAr: vLoc.descAr?.trim() || v.descAr,
              descTr: vLoc.descTr?.trim() || v.descTr,
              material: vLoc.material?.trim() || v.material,
              prepTime: vLoc.prepTime?.trim() || v.prepTime,
              unitNote: vLoc.unitNote?.trim() || v.unitNote,
            };
          })
        );
      }

      showToast(
        lang === 'ar'
          ? '✨ تم تدقيق العربية إملائياً وترجمة كافة الحقول (والخيارات) بين العربية والتركية بنجاح!'
          : '✨ Tüm alanlar başarıyla çevrildi ve imla kontrolü yapıldı!',
        'success'
      );
    } catch (err: any) {
      showToast(
        lang === 'ar'
          ? `⚠️ تعذر الترجمة والتدقيق: ${err?.message || 'خطأ غير معروف'}`
          : `⚠️ Çeviri hatası: ${err?.message || 'Bilinmeyen hata'}`,
        'error'
      );
    } finally {
      setIsProofreadingForm(false);
    }
  };

  // Count products currently needing Arabic/Turkish translation cleanup
  const catalogProductsNeedingLocalization = useMemo(() => {
    return products.filter((p) => {
      if (detectNeedsLocalization(p)) return true;
      if (Array.isArray(p.variants) && p.variants.some((v) => detectNeedsLocalization(v))) return true;
      return false;
    });
  }, [products]);

  // 🌐✨ Batch Translator & Proofreader for Existing Catalog Products
  const handleBatchLocalizeCatalog = async () => {
    const targetProducts =
      selectedProductIds.size > 0
        ? products.filter((p) => selectedProductIds.has(p.id))
        : catalogProductsNeedingLocalization;

    if (targetProducts.length === 0) {
      showToast(
        lang === 'ar'
          ? '✅ جميع منتجات الكتالوج الحالي مضبوطة بالعربية والتركية! يمكنك تحديد منتجات معينة بالصح لتدقيقها إملائياً.'
          : '✅ Katalogdaki tüm ürünler zaten Arapça ve Türkçe olarak eksiksiz!',
        'info'
      );
      return;
    }

    setIsBatchLocalizingCatalog(true);
    const payloads: LocalizableProductPayload[] = [];
    targetProducts.forEach((p) => {
      payloads.push({
        key: `p:${p.id}`,
        nameAr: p.nameAr,
        nameTr: p.nameTr,
        nameEn: p.nameEn,
        subCatName: p.subCatName,
        descAr: p.descAr,
        descTr: p.descTr,
        descEn: p.descEn,
        expandedDescAr: p.expandedDescAr,
        expandedDescTr: p.expandedDescTr,
        expandedDescEn: p.expandedDescEn,
        material: p.material,
        specifications: Array.isArray(p.specifications) ? p.specifications.join('\n') : p.specifications,
        fileInstructions: Array.isArray(p.fileInstructions) ? p.fileInstructions.join('\n') : p.fileInstructions,
        shippingInfo: Array.isArray(p.shippingInfo) ? p.shippingInfo.join('\n') : p.shippingInfo,
        prepTime: p.prepTime,
        unitNote: p.unitNote,
        seoTitle: p.seoTitle,
        seoMetaDesc: p.seoMetaDesc,
      });
      if (Array.isArray(p.variants)) {
        p.variants.forEach((v, vIdx) => {
          if (selectedProductIds.size > 0 || detectNeedsLocalization(v)) {
            payloads.push({
              key: `v:${p.id}:${vIdx}`,
              nameAr: v.nameAr,
              nameTr: v.nameTr,
              nameEn: v.nameEn,
              descAr: v.descAr,
              descTr: v.descTr,
              descEn: (v as any).descEn,
              material: v.material,
              prepTime: v.prepTime,
              unitNote: v.unitNote,
            });
          }
        });
      }
    });

    setCatalogLocalizeProgress({ done: 0, total: payloads.length });
    try {
      const localizedMap = await localizeAndProofreadBatch(payloads, (done, total) => {
        setCatalogLocalizeProgress({ done, total });
      });

      const updatedProducts: Product[] = targetProducts.map((p) => {
        const pLoc = localizedMap.get(`p:${p.id}`);
        const updatedVariants = Array.isArray(p.variants)
          ? p.variants.map((v, vIdx) => {
              const vLoc = localizedMap.get(`v:${p.id}:${vIdx}`);
              if (!vLoc) return v;
              return {
                ...v,
                nameAr: vLoc.nameAr?.trim() || v.nameAr,
                nameTr: vLoc.nameTr?.trim() || v.nameTr,
                nameEn: vLoc.nameEn?.trim() || v.nameEn,
                descAr: vLoc.descAr?.trim() || v.descAr,
                descTr: vLoc.descTr?.trim() || v.descTr,
                material: vLoc.material?.trim() || v.material,
                prepTime: vLoc.prepTime?.trim() || v.prepTime,
                unitNote: vLoc.unitNote?.trim() || v.unitNote,
              };
            })
          : p.variants;

        return {
          ...p,
          nameAr: pLoc?.nameAr?.trim() || p.nameAr,
          nameTr: pLoc?.nameTr?.trim() || p.nameTr,
          nameEn: pLoc?.nameEn?.trim() || p.nameEn,
          subCatName: pLoc?.subCatName?.trim() || p.subCatName,
          descAr: pLoc?.descAr?.trim() || p.descAr,
          descTr: pLoc?.descTr?.trim() || p.descTr,
          descEn: pLoc?.descEn?.trim() || p.descEn,
          expandedDescAr: pLoc?.expandedDescAr?.trim() || p.expandedDescAr,
          expandedDescTr: pLoc?.expandedDescTr?.trim() || p.expandedDescTr,
          expandedDescEn: pLoc?.expandedDescEn?.trim() || p.expandedDescEn,
          material: pLoc?.material?.trim() || p.material,
          specifications: pLoc?.specifications?.trim() || p.specifications,
          fileInstructions: pLoc?.fileInstructions?.trim() || p.fileInstructions,
          shippingInfo: pLoc?.shippingInfo?.trim() || p.shippingInfo,
          prepTime: pLoc?.prepTime?.trim() || p.prepTime,
          unitNote: pLoc?.unitNote?.trim() || p.unitNote,
          seoTitle: pLoc?.seoTitle?.trim() || p.seoTitle,
          seoMetaDesc: pLoc?.seoMetaDesc?.trim() || p.seoMetaDesc,
          variants: updatedVariants,
        };
      });

      await saveProductsBatchToFirestore(updatedProducts);

      // Update in-memory PRODUCTS_DB, React state, and local cache
      const prodMap = new Map<string, Product>();
      products.forEach((p) => prodMap.set(p.id, p));
      updatedProducts.forEach((p) => prodMap.set(p.id, p));
      const merged = Array.from(prodMap.values());
      PRODUCTS_DB.length = 0;
      PRODUCTS_DB.push(...merged);
      setProducts(merged);
      try {
        localStorage.setItem('alaa_cached_products', JSON.stringify(PRODUCTS_DB));
      } catch (_) {}

      showToast(
        lang === 'ar'
          ? `✨ تم ترجمة وتدقيق ${updatedProducts.length} منتج إملائياً وحفظها في المتجر بنجاح!`
          : `✨ ${updatedProducts.length} ürün başarıyla çevrildi, düzeltildi ve kaydedildi!`,
        'success'
      );
    } catch (err: any) {
      showToast(
        lang === 'ar'
          ? `⚠️ تعذر تدقيق وترجمة الكتالوج: ${err?.message || 'خطأ غير معروف'}`
          : `⚠️ Toplu çeviri hatası: ${err?.message || 'Bilinmeyen hata'}`,
        'error'
      );
    } finally {
      setIsBatchLocalizingCatalog(false);
      setCatalogLocalizeProgress(null);
    }
  };

  // Save Product (Single unified window)
  const handleSaveProductForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNameAr.trim() || !formNameTr.trim()) {
      showToast(lang === 'ar' ? '⚠️ يرجى إدخال اسم المنتج بالعربية والتركية' : '⚠️ Lütfen hem Arapça hem Türkçe ürün adı girin', 'error');
      return;
    }

    try {
      const isNew = !editingProduct;
      const finalSku = formSku.trim() || `SKU-${formCatId}-${Date.now().toString().slice(-4)}`;
      const prodId = isNew ? finalSku : editingProduct.id;

      // Dedicated Print House Costs
      const turmatsanCost = formSupplierTurmatsanCostTRY !== '' && !isNaN(Number(formSupplierTurmatsanCostTRY)) ? Number(formSupplierTurmatsanCostTRY) : undefined;
      const sentezCost = formSupplierSentezCostTRY !== '' && !isNaN(Number(formSupplierSentezCostTRY)) ? Number(formSupplierSentezCostTRY) : undefined;
      const toramanCost = formSupplierToramanCostTRY !== '' && !isNaN(Number(formSupplierToramanCostTRY)) ? Number(formSupplierToramanCostTRY) : undefined;
      const vinilturkTRY = formSupplierVinilturkCostTRY !== '' && !isNaN(Number(formSupplierVinilturkCostTRY)) ? Number(formSupplierVinilturkCostTRY) : undefined;
      const vinilturkUSD = formSupplierVinilturkCostUSD !== '' && !isNaN(Number(formSupplierVinilturkCostUSD)) ? Number(formSupplierVinilturkCostUSD) : undefined;
      const teknobaskiTRY = formSupplierTeknobaskiCostTRY !== '' && !isNaN(Number(formSupplierTeknobaskiCostTRY)) ? Number(formSupplierTeknobaskiCostTRY) : undefined;
      const teknobaskiUSD = formSupplierTeknobaskiCostUSD !== '' && !isNaN(Number(formSupplierTeknobaskiCostUSD)) ? Number(formSupplierTeknobaskiCostUSD) : undefined;
      const prestijTRY = formSupplierPrestijCostTRY !== '' && !isNaN(Number(formSupplierPrestijCostTRY)) ? Number(formSupplierPrestijCostTRY) : undefined;
      const prestijUSD = formSupplierPrestijCostUSD !== '' && !isNaN(Number(formSupplierPrestijCostUSD)) ? Number(formSupplierPrestijCostUSD) : undefined;
      const rifTRY = formSupplierRifCostTRY !== '' && !isNaN(Number(formSupplierRifCostTRY)) ? Number(formSupplierRifCostTRY) : undefined;
      const rifUSD = formSupplierRifCostUSD !== '' && !isNaN(Number(formSupplierRifCostUSD)) ? Number(formSupplierRifCostUSD) : undefined;

      const processedCustomSuppliers = formCustomSuppliers
        .filter(cs => cs.name.trim() || cs.url.trim() || cs.code.trim())
        .map(cs => {
          const cleanUrl = sanitizeExternalSupplierUrl(cs.url);
          return {
            id: cs.id,
            name: cs.name.trim() || 'مورد خارجي',
            code: cs.code.trim() || undefined,
            url: cleanUrl || undefined,
            costTRY: cs.costTRY !== '' && !isNaN(Number(cs.costTRY)) ? Number(cs.costTRY) : undefined,
            costUSD: cs.costUSD !== '' && !isNaN(Number(cs.costUSD)) ? Number(cs.costUSD) : undefined
          };
        });

      // Effective lowest cost calculation
      const s1 = formSupplier1CostTRY !== '' && !isNaN(Number(formSupplier1CostTRY)) ? Number(formSupplier1CostTRY) : undefined;
      const s2 = formSupplier2CostTRY !== '' && !isNaN(Number(formSupplier2CostTRY)) ? Number(formSupplier2CostTRY) : undefined;
      const s3 = formSupplier3CostTRY !== '' && !isNaN(Number(formSupplier3CostTRY)) ? Number(formSupplier3CostTRY) : undefined;
      const supplierCosts = [
        s1, s2, s3, turmatsanCost, sentezCost, toramanCost,
        vinilturkTRY,
        vinilturkUSD ? vinilturkUSD * usdRate : undefined,
        teknobaskiTRY,
        teknobaskiUSD ? teknobaskiUSD * usdRate : undefined,
        prestijTRY,
        prestijUSD ? prestijUSD * usdRate : undefined,
        rifTRY,
        rifUSD ? rifUSD * usdRate : undefined,
        ...processedCustomSuppliers.map(cs => cs.costTRY !== undefined ? cs.costTRY : (cs.costUSD ? cs.costUSD * usdRate : undefined))
      ].filter((c): c is number => c !== undefined && c > 0);

      const effectiveCostTRY = supplierCosts.length > 0
        ? Math.min(...supplierCosts)
        : (formCostPriceTRY !== '' && !isNaN(Number(formCostPriceTRY)) ? Number(formCostPriceTRY) : undefined);

      const finalGalleryImages = Array.from(
        new Set(
          [formImage.trim(), ...formImages.map((u) => (u || '').trim())]
            .filter((u) => Boolean(u) && !isPlaceholderImage(u))
        )
      );
      const finalPrimaryImage = finalGalleryImages[0] || formImage.trim();

      const productPayload: Product = {
        id: prodId,
        sku: finalSku,
        parentSku: formParentSku.trim() || undefined,
        productType: formProductType,
        subCatName: formSubCatName.trim() || undefined,
        catId: Number(formCatId),
        nameAr: formNameAr.trim(),
        nameTr: formNameTr.trim(),
        descAr: formDescAr.trim(),
        descTr: formDescTr.trim() || '',
        image: finalPrimaryImage,
        images: finalGalleryImages,
        aiDraftImage: aiDraftImage || undefined,
        aiImageStatus: aiImageStatus || undefined,
        pricingMode: formPricingMode,
        price: Number(formPrice) || 0,
        freeShipping: formFreeShipping,
        hasCoupon: formHasCoupon,
        isAdvantageous: formIsAdvantageous,
        fastDelivery: formFastDelivery,
        bestSeller: formBestSeller,
        localProduction: formLocalProduction,
        marketingBadges: formMarketingBadges.trim() || undefined,
        hasDesignTemplate: formHasDesignTemplate,
        enableTemplateDownload: formHasDesignTemplate,
        designTemplateUrl: formDesignTemplateUrl.trim() || undefined,
        demo_url: sanitizeDemoUrl(formDemoUrl) || undefined,
        fieldInstallMode: formFieldInstallMode !== 'auto' ? formFieldInstallMode : undefined,
        conceptSummary: formConceptSummary.trim() || undefined,
        materialAndLetterType: formMaterialAndLetterType.trim() || undefined,
        lightingAndPower: formLightingAndPower.trim() || undefined,
        mountingAndInstallation: formMountingAndInstallation.trim() || undefined,
        packagingAndTransit: formPackagingAndTransit.trim() || undefined,
        salesInfo: formSalesInfo.trim() || undefined,
        maxOrderLimit: formMaxOrderLimit !== '' ? Number(formMaxOrderLimit) : undefined,
        warrantyPolicy: formWarrantyPolicy.trim() || undefined,
        originCountry: formOriginCountry.trim() || undefined,
        careInstructions: formCareInstructions.trim() || undefined,
        safetyInfo: formSafetyInfo.trim() || undefined,
        packagingOptions: formPackagingOptions ? formPackagingOptions.split(',').map(s => s.trim()).filter(Boolean) : undefined,
        finishOptions: formFinishOptions ? formFinishOptions.split(',').map(s => s.trim()).filter(Boolean) : undefined,
        relatedProductSkus: formRelatedProductSkus ? formRelatedProductSkus.split(',').map(s => s.trim()).filter(Boolean) : undefined,
        supplier1Name: formSupplier1Name.trim() || undefined,
        supplier1CostTRY: s1,
        supplier2Name: formSupplier2Name.trim() || undefined,
        supplier2CostTRY: s2,
        supplier3Name: formSupplier3Name.trim() || undefined,
        supplier3CostTRY: s3,
        supplierTurmatsanCostTRY: turmatsanCost,
        supplierSentezCostTRY: sentezCost,
        supplierToramanCostTRY: toramanCost,
        supplierVinilturkCostTRY: vinilturkTRY,
        supplierVinilturkCostUSD: vinilturkUSD,
        supplierTeknobaskiCostTRY: teknobaskiTRY,
        supplierTeknobaskiCostUSD: teknobaskiUSD,
        supplierPrestijCostTRY: prestijTRY,
        supplierPrestijCostUSD: prestijUSD,
        supplierRifCostTRY: rifTRY,
        supplierRifCostUSD: rifUSD,
        customSuppliers: processedCustomSuppliers,
        costPriceTRY: effectiveCostTRY,
        costPriceUSD: formCostPriceUSD !== '' && !isNaN(Number(formCostPriceUSD)) ? Number(formCostPriceUSD) : undefined,
        ebat: formEbat.trim() || undefined,
        unitNote: formUnitNote.trim() || undefined,
        material: formMaterial.trim() || undefined,
        prepTime: formPrepTime.trim() || undefined,
        productionDuration: formPrepTime.trim() || undefined,
        weightKg: formWeightKg.trim() || undefined,
        seoTitle: formSeoTitle.trim() || undefined,
        seoMetaDesc: formSeoMetaDesc.trim() || undefined,
        expandedDescAr: formExpandedDescAr.trim() || undefined,
        expandedDescTr: formExpandedDescTr.trim() || undefined,
        printType: formPrintType.trim() || undefined,
        devNotes: formDevNotes.trim() || undefined,
        supplier: formSupplier.trim() || undefined,
        supplierCode: formSupplierCode.trim() || undefined,
        supplierUrl: sanitizeExternalSupplierUrl(formSupplierUrl) || undefined,
        internalNotes: formInternalNotes.trim() || undefined,
        stock: Number(formStock) || 0,
        availabilityStatus: formAvailabilityStatus,
        specifications: formSpecifications.trim() || undefined,
        fileInstructions: formFileInstructions.trim() || undefined,
        shippingInfo: formShippingInfo.trim() || undefined,
        note: formNote.trim() || undefined,
        keywords: formKeywords ? formKeywords.split(',').map(k => k.trim()).filter(Boolean) : [],
        variants: formVariants
      };

      // Guarantee all quantity-only variants (e.g. 250 / 500 / 1000 / 2000 قطعة) inherit the unified product image
      const syncedPayload = syncImageAcrossQuantityVariants(productPayload, productPayload.image || '');
      if (syncedPayload.variants) {
        productPayload.variants = syncedPayload.variants;
      }

      await saveProductToFirestore(productPayload);

      // Mutate local array immediately for instantaneous feedback
      setProducts(prev => {
        const idx = prev.findIndex(p => p.id === prodId || p.sku === finalSku);
        if (idx !== -1) {
          const next = [...prev];
          next[idx] = productPayload;
          return next;
        }
        return [productPayload, ...prev];
      });

      // Save Activity Log
      try {
        const adminEmail = currentUser?.email || '';
        const logId = `log-prod-${prodId}-${Date.now()}`;
        const activityLog: ActivityLog = {
          id: logId,
          adminEmail,
          actionType: isNew ? 'product_create' : 'product_price_update',
          detailsAr: isNew ? `إضافة منتج جديد: "${productPayload.nameAr}" بسعر ${productPayload.price} TL` : `تعديل بيانات وسعر منتج: "${productPayload.nameAr}"`,
          detailsTr: isNew ? `Yeni ürün eklendi: "${productPayload.nameTr}"` : `Ürün güncellendi: "${productPayload.nameTr}"`,
          timestamp: new Date().toISOString(),
          targetId: prodId
        };
        await saveActivityLogToFirestore(activityLog);
      } catch (_) {}

      showToast(
        lang === 'ar'
          ? `🎉 تم حفظ المنتج "${productPayload.nameAr}" بنجاح!`
          : `🎉 "${productPayload.nameTr}" başarıyla kaydedildi!`,
        'success'
      );
      triggerCenterSaveNotice(
        lang === 'ar' ? 'تم حفظ التعديل بنجاح' : 'Değişiklikler kaydedildi',
        lang === 'ar' ? productPayload.nameAr : productPayload.nameTr
      );

      setIsEditorOpen(false);
    } catch (err: any) {
      console.error('Error saving product:', err);
      showToast(lang === 'ar' ? '⚠️ فشل في حفظ المنتج.' : '⚠️ Ürün kaydedilemedi.', 'error');
    }
  };

  // Delete Product
  const handleDeleteProduct = async (product: Product) => {
    const confirmMsg = lang === 'ar'
      ? `هل أنت متأكد من حذف المنتج "${product.nameAr}" (SKU: ${product.sku || product.id}) نهائياً من قاعدة البيانات؟`
      : `"${product.nameTr}" ürününü silmek istediğinize emin misiniz?`;

    if (!window.confirm(confirmMsg)) return;

    try {
      await deleteProductFromFirestore(product.id);

      setProducts(prev => prev.filter(p => p.id !== product.id));

      showToast(
        lang === 'ar' ? `🗑️ تم حذف المنتج "${product.nameAr}" بنجاح.` : `🗑️ "${product.nameTr}" silindi.`,
        'success'
      );
    } catch (err) {
      console.error('Delete product error:', err);
      showToast(lang === 'ar' ? '⚠️ فشل في حذف المنتج' : '⚠️ Silme başarısız', 'error');
    }
  };

  // Multi-Select Toggle for Single Product
  const toggleSelectProduct = (productId: string) => {
    setSelectedProductIds(prev => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }
      return next;
    });
  };

  // Multi-Select Toggle for All Products in a Group/Category
  const toggleSelectGroupProducts = (groupProds: Product[]) => {
    const groupIds = groupProds.map(p => p.id);
    const allSelected = groupIds.length > 0 && groupIds.every(id => selectedProductIds.has(id));

    setSelectedProductIds(prev => {
      const next = new Set(prev);
      if (allSelected) {
        groupIds.forEach(id => next.delete(id));
      } else {
        groupIds.forEach(id => next.add(id));
      }
      return next;
    });
  };

  // Clear All Selected
  const clearSelectedProducts = () => {
    setSelectedProductIds(new Set());
  };

  // Batch Delete Selected Products
  const handleBatchDeleteSelected = async () => {
    const selectedList = Array.from(selectedProductIds);
    if (selectedList.length === 0) return;

    const confirmMsg = lang === 'ar'
      ? `⚠️ هل أنت متأكد من حذف (${selectedList.length}) منتج محدد نهائياً من قاعدة البيانات؟`
      : `⚠️ Seçilen (${selectedList.length}) ürünü kalıcı olarak silmek istediğinizden emin misiniz?`;

    if (!window.confirm(confirmMsg)) return;

    try {
      setIsBatchDeleting(true);
      const deletedCount = await deleteProductsBatchFromFirestore(selectedList);

      setProducts(prev => prev.filter(p => !selectedProductIds.has(p.id)));
      setSelectedProductIds(new Set());

      showToast(
        lang === 'ar'
          ? `🗑️ تم حذف (${deletedCount}) منتج بنجاح!`
          : `🗑️ (${deletedCount}) ürün başarıyla silindi!`,
        'success'
      );
    } catch (err: any) {
      console.error('Batch delete error:', err);
      showToast(
        lang === 'ar'
          ? `⚠️ حدث خطأ أثناء حذف المنتجات المحددة: ${err?.message || err}`
          : `Hata: ${err?.message || err}`,
        'error'
      );
    } finally {
      setIsBatchDeleting(false);
    }
  };

  // Category Editor Handlers
  const handleOpenCategoryEditor = (category: Category) => {
    setEditingCategory(category);
    setCatEditNameAr(category.nameAr || '');
    setCatEditNameTr(category.nameTr || '');
    setCatEditIcon(category.icon || 'fa-folder');
    setIsCatEditorOpen(true);
  };

  const handleSaveCategoryEditor = async () => {
    if (!editingCategory) return;
    if (!catEditNameAr.trim() || !catEditNameTr.trim()) {
      showToast(lang === 'ar' ? '⚠️ يرجى كتابة اسم الفئة باللغتين العربية والتركية' : 'Lütfen kategori adlarını girin', 'error');
      return;
    }

    try {
      const catId = editingCategory.id;
      const cleanAr = catEditNameAr.trim();
      const cleanTr = catEditNameTr.trim();
      const cleanIcon = catEditIcon.trim() || 'fa-folder';

      // 1. Mutate memory array CATEGORIES
      const targetCat = CATEGORIES.find(c => c.id === catId);
      if (targetCat) {
        targetCat.nameAr = cleanAr;
        targetCat.nameTr = cleanTr;
        targetCat.icon = cleanIcon;
      }

      // 2. Persist to Firestore and localStorage
      const mapRaw = localStorage.getItem('alaa_custom_categories_v7_map') || '{}';
      const map = JSON.parse(mapRaw);
      map[catId] = { nameAr: cleanAr, nameTr: cleanTr, icon: cleanIcon };

      await saveCategoryOverridesToFirestore(map);

      showToast(
        lang === 'ar'
          ? `✏️ تم تعديل اسم الفئة إلى "${cleanAr}" بنجاح!`
          : `✏️ Kategori adı "${cleanTr}" olarak güncellendi!`,
        'success'
      );

      setIsCatEditorOpen(false);
      setEditingCategory(null);

      // Trigger re-render
      window.dispatchEvent(new Event('alaa-categories-updated'));
    } catch (err: any) {
      console.error('Error saving category edit:', err);
      showToast(lang === 'ar' ? '⚠️ فشل في تعديل الفئة' : 'Kategori güncellenemedi', 'error');
    }
  };

  // Start Inline Editing for Category Name
  const startInlineEditingCat = (cat: Category) => {
    setInlineEditingCatId(cat.id);
    setInlineCatNameAr(cat.nameAr || '');
    setInlineCatNameTr(cat.nameTr || '');
  };

  // Save Inline Category Name Edit directly to Firestore
  const handleSaveInlineCategory = async (catId: number) => {
    if (!inlineCatNameAr.trim()) {
      showToast(lang === 'ar' ? '⚠️ يرجى كتابة اسم الفئة' : 'Kategori adını girin', 'error');
      return;
    }

    try {
      const cleanAr = inlineCatNameAr.trim();
      const cleanTr = inlineCatNameTr.trim() || cleanAr;

      // Update in-memory CATEGORIES
      const targetCat = CATEGORIES.find(c => c.id === catId);
      if (targetCat) {
        targetCat.nameAr = cleanAr;
        targetCat.nameTr = cleanTr;
      }

      // Persist to Firestore and localStorage
      const mapRaw = localStorage.getItem('alaa_custom_categories_v7_map') || '{}';
      const map = JSON.parse(mapRaw);
      map[catId] = {
        ...(map[catId] || {}),
        nameAr: cleanAr,
        nameTr: cleanTr,
        icon: targetCat?.icon || 'fa-folder'
      };

      await saveCategoryOverridesToFirestore(map);

      showToast(
        lang === 'ar'
          ? `✏️ تم تحديث اسم الفئة إلى "${cleanAr}" بنجاح!`
          : `✏️ Kategori adı güncellendi!`,
        'success'
      );

      setInlineEditingCatId(null);
      window.dispatchEvent(new Event('alaa-categories-updated'));
    } catch (err) {
      console.error('Error saving inline category:', err);
      showToast(lang === 'ar' ? '⚠️ فشل في تعديل اسم الفئة' : 'Hata oluştu', 'error');
    }
  };

  // Category Reordering (Move Up / Move Down ⬆️ ⬇️)
  const moveCategoryUp = async (catId: number) => {
    const index = CATEGORIES.findIndex(c => c.id === catId);
    if (index <= 0) return;

    const temp = CATEGORIES[index];
    CATEGORIES[index] = CATEGORIES[index - 1];
    CATEGORIES[index - 1] = temp;

    const mapRaw = localStorage.getItem('alaa_custom_categories_v7_map') || '{}';
    const map = JSON.parse(mapRaw);

    CATEGORIES.forEach((cat, idx) => {
      map[cat.id] = {
        ...(map[cat.id] || {}),
        nameAr: cat.nameAr,
        nameTr: cat.nameTr,
        icon: cat.icon,
        order: idx
      };
    });

    await saveCategoryOverridesToFirestore(map);
    window.dispatchEvent(new Event('alaa-categories-updated'));
    showToast(lang === 'ar' ? '⬆️ تم تقديم الفئة للأعلى' : 'Kategori yukarı taşındı', 'success');
  };

  const moveCategoryDown = async (catId: number) => {
    const index = CATEGORIES.findIndex(c => c.id === catId);
    if (index === -1 || index >= CATEGORIES.length - 1) return;

    const temp = CATEGORIES[index];
    CATEGORIES[index] = CATEGORIES[index + 1];
    CATEGORIES[index + 1] = temp;

    const mapRaw = localStorage.getItem('alaa_custom_categories_v7_map') || '{}';
    const map = JSON.parse(mapRaw);

    CATEGORIES.forEach((cat, idx) => {
      map[cat.id] = {
        ...(map[cat.id] || {}),
        nameAr: cat.nameAr,
        nameTr: cat.nameTr,
        icon: cat.icon,
        order: idx
      };
    });

    await saveCategoryOverridesToFirestore(map);
    window.dispatchEvent(new Event('alaa-categories-updated'));
    showToast(lang === 'ar' ? '⬇️ تم إنزال الفئة للأسفل' : 'Kategori aşağı taşındı', 'success');
  };

  // Product Reordering (Move Up / Move Down ⬆️ ⬇️)
  const moveProductUp = (product: Product, groupProds: Product[]) => {
    const idx = groupProds.findIndex(p => p.id === product.id);
    if (idx <= 0) return;

    const prevProd = groupProds[idx - 1];

    setProducts(prev => {
      const list = [...prev];
      const i1 = list.findIndex(p => p.id === product.id);
      const i2 = list.findIndex(p => p.id === prevProd.id);
      if (i1 !== -1 && i2 !== -1) {
        const temp = list[i1];
        list[i1] = list[i2];
        list[i2] = temp;
      }
      return list;
    });

    showToast(lang === 'ar' ? '⬆️ تم رفع ترتيب المنتج' : 'Ürün yukarı taşındı', 'success');
  };

  const moveProductDown = (product: Product, groupProds: Product[]) => {
    const idx = groupProds.findIndex(p => p.id === product.id);
    if (idx === -1 || idx >= groupProds.length - 1) return;

    const nextProd = groupProds[idx + 1];

    setProducts(prev => {
      const list = [...prev];
      const i1 = list.findIndex(p => p.id === product.id);
      const i2 = list.findIndex(p => p.id === nextProd.id);
      if (i1 !== -1 && i2 !== -1) {
        const temp = list[i1];
        list[i1] = list[i2];
        list[i2] = temp;
      }
      return list;
    });

    showToast(lang === 'ar' ? '⬇️ تم تنزيل ترتيب المنتج' : 'Ürün aşağı taşındı', 'success');
  };

  // Batch Category Change Handler
  const handleBatchChangeCategory = async (newCatId: number) => {
    const selectedList = Array.from(selectedProductIds);
    if (selectedList.length === 0) return;

    try {
      setProducts(prev => prev.map(p => {
        if (selectedProductIds.has(p.id)) {
          const updated = { ...p, catId: newCatId };
          saveProductToFirestore(updated).catch(() => {});
          return updated;
        }
        return p;
      }));

      const catObj = CATEGORIES.find(c => c.id === newCatId);
      showToast(
        lang === 'ar'
          ? `📁 تم تغيير قسم (${selectedList.length}) منتج إلى "${catObj?.nameAr || newCatId}" بنجاح!`
          : `📁 (${selectedList.length}) ürün yeni kategoriye taşındı!`,
        'success'
      );

      setIsBatchCategoryModalOpen(false);
      setSelectedProductIds(new Set());
    } catch (err) {
      showToast(lang === 'ar' ? '⚠️ فشل في نقل المنتجات' : 'Taşıma başarısız', 'error');
    }
  };

  // Quick Duplicate Product
  const handleDuplicateProduct = async (product: Product) => {
    const newSku = `SKU-${product.catId}-${Date.now().toString().slice(-4)}`;
    const duplicated: Product = {
      ...product,
      id: newSku,
      sku: newSku,
      nameAr: `${product.nameAr} (نسخة)`,
      nameTr: `${product.nameTr} (Kopya)`,
      variants: product.variants ? product.variants.map((v, i) => ({ ...v, id: `${newSku}-v${i + 1}`, sku: `${newSku}-v${i + 1}` })) : []
    };

    try {
      await saveProductToFirestore(duplicated);
      setProducts(prev => [duplicated, ...prev]);
      showToast(
        lang === 'ar' ? `📋 تم تكرار المنتج "${product.nameAr}" بنجاح!` : `📋 Ürün kopyalandı!`,
        'success'
      );
    } catch (err) {
      showToast(lang === 'ar' ? '⚠️ فشل في تكرار المنتج' : '⚠️ Kopyalama başarısız', 'error');
    }
  };

  // Variant Management inside Unified Editor
  const handleSaveVariant = () => {
    if (!newVarNameAr.trim() || !newVarNameTr.trim()) {
      showToast(lang === 'ar' ? 'يرجى إدخال اسم المتغير بالعربية والتركية' : 'Varyant adını girin', 'error');
      return;
    }

    const varId = newVarSku.trim() || `var-${Date.now().toString().slice(-6)}`;
    const varObj: Variant = {
      id: varId,
      sku: newVarSku.trim() || varId,
      nameAr: newVarNameAr.trim(),
      nameTr: newVarNameTr.trim(),
      descAr: newVarDescAr.trim() || undefined,
      descTr: newVarDescTr.trim() || undefined,
      image: newVarImage.trim() || undefined,
      designTemplateUrl: newVarDesignTemplateUrl.trim() || undefined,
      hasDesignTemplate: newVarDesignTemplateUrl.trim() ? true : undefined,
      price: Number(newVarPrice) || 0,
      costPriceTRY: newVarCostTRY !== '' ? Number(newVarCostTRY) : undefined,
      ebat: newVarEbat.trim() || undefined,
      material: newVarMaterial.trim() || undefined,
      stock: Number(newVarStock) || 100,
      pricingMode: newVarPricingMode
    };

    if (editingVariantIndex !== null && editingVariantIndex >= 0) {
      const nextVars = [...formVariants];
      nextVars[editingVariantIndex] = varObj;
      setFormVariants(nextVars);
    } else {
      setFormVariants(prev => [...prev, varObj]);
    }

    // Reset variant form
    setEditingVariantIndex(null);
    setNewVarNameAr('');
    setNewVarNameTr('');
    setNewVarDescAr('');
    setNewVarDescTr('');
    setNewVarImage('');
    setNewVarDesignTemplateUrl('');
    setNewVarSku('');
    setNewVarPrice(0);
    setNewVarCostTRY('');
    setNewVarEbat('');
    setNewVarMaterial('');
    setNewVarStock(100);
    setShowVariantForm(false);
  };

  const handleEditVariant = (v: Variant, index: number) => {
    setEditingVariantIndex(index);
    setNewVarNameAr(v.nameAr || '');
    setNewVarNameTr(v.nameTr || '');
    setNewVarDescAr(v.descAr || '');
    setNewVarDescTr(v.descTr || '');
    setNewVarImage(v.image || '');
    setNewVarDesignTemplateUrl(v.designTemplateUrl || '');
    setNewVarSku(v.sku || v.id || '');
    setNewVarPrice(v.price ?? 0);
    setNewVarCostTRY(v.costPriceTRY ?? '');
    setNewVarEbat(v.ebat || '');
    setNewVarMaterial(v.material || '');
    setNewVarStock(v.stock ?? 100);
    setNewVarPricingMode(v.pricingMode || 'unit');
    setShowVariantForm(true);
  };

  const handleDeleteVariant = (index: number) => {
    setFormVariants(prev => prev.filter((_, i) => i !== index));
  };

  // Dedicated Full Page Editor View when isEditorOpen is true
  if (isEditorOpen) {
    return (
      <div className="space-y-6 animate-fade-in max-w-7xl mx-auto pb-16 text-start">
        {/* Sticky Top Header Navigation */}
        <div className="bg-white/95 backdrop-blur-md p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4 sticky top-4 z-40">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={closeFullPageEditor}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-black transition flex items-center gap-2 cursor-pointer border border-slate-200/80 shadow-2xs"
            >
              <i className="fas fa-arrow-right text-xs"></i>
              <span>{lang === 'ar' ? 'العودة لجدول المنتجات' : 'Ürün Listesine Dön'}</span>
            </button>
            <div className="h-6 w-px bg-slate-200 hidden sm:block"></div>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 text-lg shrink-0">
                <i className="fas fa-box-open"></i>
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-black text-slate-900 leading-snug">
                  {editingProduct
                    ? (lang === 'ar' ? `تعديل المنتج: ${editingProduct.nameAr}` : `Ürünü Düzenle: ${editingProduct.nameTr}`)
                    : (lang === 'ar' ? 'إضافة منتج جديد للكتالوج' : 'Yeni Ürün Ekle')}
                </h2>
                <p className="text-xs text-slate-500 font-medium">
                  {lang === 'ar'
                    ? 'صفحة كاملة ومستقلة لإدارة وتحديث بيانات المنتج، الأسعار، المواصفات والخيارات بدون نوافذ منبثقة'
                    : 'Ürün detaylarını tam sayfada yönetin'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {editingProduct && (
              <button
                type="button"
                onClick={() => {
                  setIsEditorOpen(false);
                  setLivePreviewProduct(editingProduct);
                }}
                className="px-4 py-2.5 bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 rounded-2xl text-xs font-black transition cursor-pointer flex items-center gap-1.5"
              >
                <i className="fas fa-eye text-xs text-orange-600"></i>
                <span>{lang === 'ar' ? 'عرض وتعديل على صفحة الزبون' : 'Müşteri Sayfasında Gör & Düzenle'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={closeFullPageEditor}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-bold transition cursor-pointer"
            >
              {lang === 'ar' ? 'إلغاء' : 'İptal'}
            </button>
            <button
              type="button"
              onClick={() => {
                const formEl = document.getElementById('full-page-product-form') as HTMLFormElement;
                if (formEl) formEl.requestSubmit();
              }}
              className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black shadow-md shadow-emerald-600/20 transition cursor-pointer flex items-center gap-2"
            >
              <i className="fas fa-check text-xs"></i>
              <span>
                {editingProduct
                  ? (lang === 'ar' ? 'حفظ كافة التعديلات' : 'Değişiklikleri Kaydet')
                  : (lang === 'ar' ? 'إضافة المنتج للكتالوج' : 'Ürünü Ekle')}
              </span>
            </button>
          </div>
        </div>

        {/* Main Full Page Form Container */}
        <div className="bg-white rounded-3xl p-6 sm:p-10 border border-slate-200 shadow-sm space-y-8">
          <form id="full-page-product-form" onSubmit={handleSaveProductForm} className="space-y-8 text-xs">
            {/* 🌟 AI Auto-Pilot: Smart One-Click Store-Ready Generation */}
            <div className="bg-gradient-to-r from-purple-50 via-indigo-50 to-amber-50 p-4 sm:p-5 rounded-2xl border border-purple-200/80 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-purple-600 to-indigo-600 flex items-center justify-center text-white text-lg shadow-md shadow-purple-500/20 shrink-0">
                  <i className="fas fa-wand-magic-sparkles"></i>
                </div>
                <div>
                  <h4 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                    <span>{lang === 'ar' ? 'الطيار الآلي للذكاء الاصطناعي (AI Auto-Pilot)' : 'Yapay Zeka Otomatik Pilot'}</span>
                    <span className="text-[10px] bg-purple-600 text-white font-extrabold px-2 py-0.5 rounded-full shadow-2xs">Store-Ready</span>
                  </h4>
                  <p className="text-[11px] text-slate-600 font-medium">
                    {lang === 'ar' 
                      ? 'أدخل اسم المنتج أو الـ SKU فقط، وسيتكفل الذكاء الاصطناعي بتوليد الاسم التركي، الوصف التسويقي، الـ SEO، والمواصفات الفنية الصناعية بضغطة زر واحدة.' 
                      : 'Sadece ürün adı veya SKU girin, yapay zeka Türkçe isim, pazarlama açıklaması, SEO ve teknik detayları tek tıkla tamamlasın.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full md:w-auto shrink-0">
                <button
                  type="button"
                  onClick={handleProofreadAndTranslateForm}
                  disabled={isProofreadingForm || isFullAiGenerating}
                  className="flex-1 md:flex-none px-4 py-2.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-300 font-black text-xs rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-60"
                  title={lang === 'ar' ? 'يصحح الإملاء العربي ويترجم أي نص تركي للعربية في الواجهة العربية ويضبط التركية للغات الأخرى مع إبقاء الخامة' : 'Arapça & Türkçe çevir ve imla düzelt'}
                >
                  <i className={`fas ${isProofreadingForm ? 'fa-spinner fa-spin' : 'fa-language'} text-indigo-600 text-sm`}></i>
                  <span>
                    {isProofreadingForm
                      ? (lang === 'ar' ? 'جاري الترجمة والتدقيق...' : 'Çevriliyor...')
                      : (lang === 'ar' ? 'مترجم ومصحح (عربي ⇄ تركي)' : 'Çevir & Düzelt (AR ⇄ TR)')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleFullAiProductGeneration}
                  disabled={isFullAiGenerating || isProofreadingForm}
                  className="flex-1 md:flex-none px-5 py-2.5 bg-gradient-to-r from-purple-600 via-indigo-600 to-purple-700 hover:from-purple-700 hover:to-indigo-700 text-white font-black text-xs rounded-xl shadow-md shadow-purple-600/30 transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95 disabled:opacity-60"
                >
                  <i className={`fas ${isFullAiGenerating ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-amber-300 text-xs`}></i>
                  <span>
                    {isFullAiGenerating
                      ? (lang === 'ar' ? 'جاري العمل...' : 'Hazırlanıyor...')
                      : (lang === 'ar' ? 'توليد شامل 🪄' : 'Tam Oluştur 🪄')}
                  </span>
                </button>
              </div>
            </div>

            {/* Section 1: Basic Details */}
            <div className="space-y-4">
              <h4 className="font-black text-slate-900 text-sm flex items-center gap-2 border-b border-slate-100 pb-3">
                <i className="fas fa-info-circle text-emerald-600 text-base"></i>
                <span>{lang === 'ar' ? '1. البيانات الأساسية والهوية' : '1. Temel Bilgiler'}</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block font-bold text-slate-700">
                      {lang === 'ar' ? 'اسم المنتج (العربي) *' : 'Ürün Adı (Arapça) *'}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleAiEnhanceField('nameAr')}
                      disabled={Boolean(enhancingFields['nameAr'])}
                      className="text-[10px] font-black text-indigo-700 hover:text-slate-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 px-2 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                      title={lang === 'ar' ? 'عصا سحرية: صياغة عنوان تجاري جذاب' : 'AI ile İyileştir'}
                    >
                      <i className={`fas ${enhancingFields['nameAr'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-indigo-600`}></i>
                      <span>🪄</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    value={formNameAr}
                    onChange={(e) => setFormNameAr(e.target.value)}
                    placeholder="مثال: كرت شخصي فاخر 350 غرام"
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'اسم المنتج (التركي) *' : 'Ürün Adı (Türkçe) *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formNameTr}
                    onChange={(e) => setFormNameTr(e.target.value)}
                    placeholder="Örn: Lüks Kartvizit 350gr Mat Kuşe"
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'القسم الرئيسي (Folder)' : 'Ana Kategori'}
                  </label>
                  <select
                    value={formCatId}
                    onChange={(e) => setFormCatId(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  >
                    {CATEGORIES.map(c => (
                      <option key={c.id} value={c.id}>
                        {lang === 'ar' ? c.nameAr : c.nameTr}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'كود المنتج (SKU)' : 'Ürün Kodu (SKU)'}
                  </label>
                  <input
                    type="text"
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    placeholder="SKU-..."
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-mono font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5 flex items-center justify-between">
                    <span>{lang === 'ar' ? 'القسم الفرعي الهرمي (Sub-Category)' : 'Alt Kategori'}</span>
                    <span className="text-[10px] font-normal text-emerald-600 font-mono">الأب &gt; الابن</span>
                  </label>
                  <input
                    type="text"
                    value={formSubCatName}
                    onChange={(e) => setFormSubCatName(e.target.value)}
                    placeholder={lang === 'ar' ? 'مثال: مطبوعات ورقية > كروت فيزيت > كروت فاخرة' : 'Örn: Matbaa > Kartvizit > Lüks'}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    {lang === 'ar' 
                      ? '💡 اكتب المسار الهرمي كاملاً بنظام الأب والابن باستخدام إشارة (>) للفصل بين المظلة الكبرى والقسم الفرعي.' 
                      : '💡 Hiyerarşik yolu (>) işareti ile yazabilirsiniz (Örn: Ana Kategori > Alt Kategori).'}
                  </p>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'نوع المنتج' : 'Ürün Tipi'}
                  </label>
                  <select
                    value={formProductType}
                    onChange={(e) => setFormProductType(e.target.value as any)}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  >
                    <option value="منتج">{lang === 'ar' ? 'منتج عادي مفرد' : 'Tekil Ürün'}</option>
                    <option value="أب">{lang === 'ar' ? 'منتج أب (يحتوي خيارات ومقاسات)' : 'Ana Ürün (Varyantlı)'}</option>
                    <option value="متغير">{lang === 'ar' ? 'متغير تابع لمنتج أب' : 'Alt Varyant'}</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Section 2: Pricing & Print Shop Production Status */}
            <div className="space-y-4">
              <h4 className="font-black text-slate-900 text-sm flex items-center gap-2 border-b border-slate-100 pb-3">
                <i className="fas fa-tag text-emerald-600 text-base"></i>
                <span>{lang === 'ar' ? '2. الأسعار والإنتاج (طباعة حسب الطلب)' : '2. Fiyatlandırma & Baskı Durumu'}</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'سعر البيع (₺TRY) *' : 'Satış Fiyatı (₺TRY) *'}
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-mono font-black text-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'طريقة التسعير' : 'Fiyatlandırma Modu'}
                  </label>
                  <select
                    value={formPricingMode}
                    onChange={(e) => setFormPricingMode(e.target.value as any)}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  >
                    <option value="unit">{lang === 'ar' ? 'بالقطعة / الباقة (Unit)' : 'Adet Başı'}</option>
                    <option value="area">{lang === 'ar' ? 'بالمتر المربع (m² Area)' : 'Metrekare (m²)'}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'سعر التكلفة الداخلي (₺TRY)' : 'Maliyet (₺TRY)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formCostPriceTRY}
                    onChange={(e) => setFormCostPriceTRY(e.target.value)}
                    placeholder="اختياري"
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-mono text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                {/* Availability Dropdown with Clean Icons */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5 flex items-center justify-between">
                    <span>{lang === 'ar' ? 'حالة التوفر والإنتاج *' : 'Ürün Durumu & Üretim *'}</span>
                    <span className="text-[10px] text-slate-400 font-normal">Availability</span>
                  </label>
                  <select
                    value={formAvailabilityStatus}
                    onChange={(e) => {
                      const val = e.target.value as any;
                      setFormAvailabilityStatus(val);
                      if (val === 'out_of_stock') setFormStock(0);
                      else if (val === 'in_production') setFormStock(9999);
                      else if (Number(formStock) <= 0) setFormStock(100);
                    }}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs cursor-pointer"
                  >
                    <option value="available">⚡ {lang === 'ar' ? 'متوفر وجاهز للطلب (Available)' : 'Mevcut (Available)'}</option>
                    <option value="in_production">🖨️ {lang === 'ar' ? 'قيد الإنتاج والتفصيل (In Production)' : 'Üretimde (In Production)'}</option>
                    <option value="out_of_stock">❌ {lang === 'ar' ? 'غير متوفر حالياً / نفد (Out of Stock)' : 'Tükendi (Out of Stock)'}</option>
                  </select>
                </div>
              </div>

              {/* 🏭 Multi-Supplier Pricing Hub (The Engine) */}
              <div className="bg-slate-50/80 p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-3">
                  <div>
                    <span className="font-black text-slate-900 text-xs flex items-center gap-2">
                      <i className="fas fa-industry text-orange-600"></i>
                      <span>{lang === 'ar' ? 'محرك مقارنة تكاليف الموردين (Multi-Supplier Pricing Hub):' : 'Tedarikçi Maliyet Karşılaştırma Merkezi:'}</span>
                    </span>
                    <p className="text-[11px] text-slate-500 font-medium">
                      {lang === 'ar'
                        ? 'مقارنة أسعار المطابع المعتمدة واحتساب أقل تكلفة تلقائياً لحساب صافي الربح الحقيقي'
                        : 'En düşük tedarikçi maliyetini ve net kârı otomatik hesaplayın'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFormCustomSuppliers(prev => [
                        ...prev,
                        { id: `cs_${Date.now()}`, name: '', code: '', url: '', costTRY: '', costUSD: '' }
                      ]);
                    }}
                    className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-xl text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs shrink-0"
                  >
                    <i className="fas fa-plus text-emerald-600 text-[10px]"></i>
                    <span>{lang === 'ar' ? '+ إضافة مطبعة/مورد إضافي' : '+ Özel Matbaa Ekle'}</span>
                  </button>
                </div>

                {/* المطبوعات الورقية: Turmatsan -> SENTEZ -> Toraman */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-100/80 text-amber-900 border border-amber-300 text-[11px] font-black">
                      <i className="fas fa-book-open text-amber-700 text-[10px]"></i>
                      <span>{lang === 'ar' ? 'المطبوعات الورقية' : 'Kağıt & Ofset Matbaa'}</span>
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {/* 1. سعر Turmatsan */}
                    <div className={`p-3 rounded-xl border transition-all ${
                      bestSupplierItem?.key === 'turmatsan'
                        ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-400/30 shadow-xs'
                        : 'bg-white border-slate-200'
                    }`}>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-black text-slate-800 flex items-center gap-1">
                          <span>سعر Turmatsan (₺)</span>
                        </label>
                        {bestSupplierItem?.key === 'turmatsan' && (
                          <span className="text-[11px] font-black bg-emerald-600 text-white px-1.5 py-0.5 rounded shadow-2xs">
                            {lang === 'ar' ? '🟢 الأرخص' : '🟢 En Ucuz'}
                          </span>
                        )}
                      </div>
                      <input
                        type="number"
                        placeholder="سعر Turmatsan (₺)"
                        value={formSupplierTurmatsanCostTRY}
                        onChange={(e) => setFormSupplierTurmatsanCostTRY(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs font-mono font-bold text-slate-900 focus:bg-white focus:border-emerald-500 transition"
                      />
                    </div>

                    {/* 2. سعر SENTEZ */}
                    <div className={`p-3 rounded-xl border transition-all ${
                      bestSupplierItem?.key === 'sentez'
                        ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-400/30 shadow-xs'
                        : 'bg-white border-slate-200'
                    }`}>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-black text-slate-800 flex items-center gap-1">
                          <span>سعر SENTEZ (₺)</span>
                        </label>
                        {bestSupplierItem?.key === 'sentez' && (
                          <span className="text-[11px] font-black bg-emerald-600 text-white px-1.5 py-0.5 rounded shadow-2xs">
                            {lang === 'ar' ? '🟢 الأرخص' : '🟢 En Ucuz'}
                          </span>
                        )}
                      </div>
                      <input
                        type="number"
                        placeholder="سعر SENTEZ (₺)"
                        value={formSupplierSentezCostTRY}
                        onChange={(e) => setFormSupplierSentezCostTRY(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs font-mono font-bold text-slate-900 focus:bg-white focus:border-emerald-500 transition"
                      />
                    </div>

                    {/* 3. سعر Toraman */}
                    <div className={`p-3 rounded-xl border transition-all ${
                      bestSupplierItem?.key === 'toraman'
                        ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-400/30 shadow-xs'
                        : 'bg-white border-slate-200'
                    }`}>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-black text-slate-800 flex items-center gap-1">
                          <span>سعر Toraman (₺)</span>
                        </label>
                        {bestSupplierItem?.key === 'toraman' && (
                          <span className="text-[11px] font-black bg-emerald-600 text-white px-1.5 py-0.5 rounded shadow-2xs">
                            {lang === 'ar' ? '🟢 الأرخص' : '🟢 En Ucuz'}
                          </span>
                        )}
                      </div>
                      <input
                        type="number"
                        placeholder="سعر Toraman (₺)"
                        value={formSupplierToramanCostTRY}
                        onChange={(e) => setFormSupplierToramanCostTRY(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs font-mono font-bold text-slate-900 focus:bg-white focus:border-emerald-500 transition"
                      />
                    </div>
                  </div>
                </div>

                {/* مطبوعات الديجيتال: Vinilturk -> teknobaski -> Prestij -> rif */}
                <div className="space-y-2 pt-2 border-t border-slate-200/80">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-100/80 text-indigo-900 border border-indigo-300 text-[11px] font-black">
                      <i className="fas fa-print text-indigo-700 text-[10px]"></i>
                      <span>{lang === 'ar' ? 'مطبوعات الديجيتال' : 'Dijital Baskı Matbaaları'}</span>
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {/* 1. سعر Vinilturk */}
                    <div className={`p-3 rounded-xl border transition-all ${
                      bestSupplierItem?.key === 'vinilturk'
                        ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-400/30 shadow-xs'
                        : 'bg-white border-slate-200'
                    }`}>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-black text-slate-800 flex items-center gap-1">
                          <span>سعر Vinilturk (₺ / $)</span>
                        </label>
                        {bestSupplierItem?.key === 'vinilturk' && (
                          <span className="text-[11px] font-black bg-emerald-600 text-white px-1.5 py-0.5 rounded shadow-2xs">
                            {lang === 'ar' ? '🟢 الأرخص' : '🟢 En Ucuz'}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="number"
                          placeholder="₺ TRY"
                          value={formSupplierVinilturkCostTRY}
                          onChange={(e) => setFormSupplierVinilturkCostTRY(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold text-slate-900 focus:bg-white focus:border-emerald-500 transition"
                        />
                        <input
                          type="number"
                          placeholder="$ USD"
                          value={formSupplierVinilturkCostUSD}
                          onChange={(e) => setFormSupplierVinilturkCostUSD(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold text-slate-900 focus:bg-white focus:border-emerald-500 transition"
                        />
                      </div>
                    </div>

                    {/* 2. سعر teknobaski */}
                    <div className={`p-3 rounded-xl border transition-all ${
                      bestSupplierItem?.key === 'teknobaski'
                        ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-400/30 shadow-xs'
                        : 'bg-white border-slate-200'
                    }`}>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-black text-slate-800 flex items-center gap-1">
                          <span>سعر teknobaski (₺ / $)</span>
                        </label>
                        {bestSupplierItem?.key === 'teknobaski' && (
                          <span className="text-[11px] font-black bg-emerald-600 text-white px-1.5 py-0.5 rounded shadow-2xs">
                            {lang === 'ar' ? '🟢 الأرخص' : '🟢 En Ucuz'}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="number"
                          placeholder="₺ TRY"
                          value={formSupplierTeknobaskiCostTRY}
                          onChange={(e) => setFormSupplierTeknobaskiCostTRY(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold text-slate-900 focus:bg-white focus:border-emerald-500 transition"
                        />
                        <input
                          type="number"
                          placeholder="$ USD"
                          value={formSupplierTeknobaskiCostUSD}
                          onChange={(e) => setFormSupplierTeknobaskiCostUSD(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold text-slate-900 focus:bg-white focus:border-emerald-500 transition"
                        />
                      </div>
                    </div>

                    {/* 3. سعر Prestij */}
                    <div className={`p-3 rounded-xl border transition-all ${
                      bestSupplierItem?.key === 'prestij'
                        ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-400/30 shadow-xs'
                        : 'bg-white border-slate-200'
                    }`}>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-black text-slate-800 flex items-center gap-1">
                          <span>سعر Prestij (₺ / $)</span>
                        </label>
                        {bestSupplierItem?.key === 'prestij' && (
                          <span className="text-[11px] font-black bg-emerald-600 text-white px-1.5 py-0.5 rounded shadow-2xs">
                            {lang === 'ar' ? '🟢 الأرخص' : '🟢 En Ucuz'}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="number"
                          placeholder="₺ TRY"
                          value={formSupplierPrestijCostTRY}
                          onChange={(e) => setFormSupplierPrestijCostTRY(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold text-slate-900 focus:bg-white focus:border-emerald-500 transition"
                        />
                        <input
                          type="number"
                          placeholder="$ USD"
                          value={formSupplierPrestijCostUSD}
                          onChange={(e) => setFormSupplierPrestijCostUSD(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold text-slate-900 focus:bg-white focus:border-emerald-500 transition"
                        />
                      </div>
                    </div>

                    {/* 4. سعر rif */}
                    <div className={`p-3 rounded-xl border transition-all ${
                      bestSupplierItem?.key === 'rif'
                        ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-400/30 shadow-xs'
                        : 'bg-white border-slate-200'
                    }`}>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-[11px] font-black text-slate-800 flex items-center gap-1">
                          <span>سعر rif (₺ / $)</span>
                        </label>
                        {bestSupplierItem?.key === 'rif' && (
                          <span className="text-[11px] font-black bg-emerald-600 text-white px-1.5 py-0.5 rounded shadow-2xs">
                            {lang === 'ar' ? '🟢 الأرخص' : '🟢 En Ucuz'}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="number"
                          placeholder="₺ TRY"
                          value={formSupplierRifCostTRY}
                          onChange={(e) => setFormSupplierRifCostTRY(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold text-slate-900 focus:bg-white focus:border-emerald-500 transition"
                        />
                        <input
                          type="number"
                          placeholder="$ USD"
                          value={formSupplierRifCostUSD}
                          onChange={(e) => setFormSupplierRifCostUSD(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold text-slate-900 focus:bg-white focus:border-emerald-500 transition"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Dynamic Custom Suppliers */}
                {formCustomSuppliers.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-200">
                    <span className="text-[11px] font-black text-slate-700 block">
                      {lang === 'ar' ? 'المطابع الإضافية المخصصة:' : 'Ekstra Özel Matbaalar:'}
                    </span>
                    <div className="space-y-2">
                      {formCustomSuppliers.map((cs, idx) => {
                        const safeRowUrl = sanitizeExternalSupplierUrl(cs.url);
                        return (
                          <div key={cs.id} className="flex flex-wrap items-center gap-2 bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                            <input
                              type="text"
                              placeholder="اسم المورد / المطبعة"
                              value={cs.name}
                              onChange={(e) => {
                                const val = e.target.value;
                                setFormCustomSuppliers(prev => {
                                  const next = [...prev];
                                  next[idx] = { ...next[idx], name: val };
                                  return next;
                                });
                              }}
                              className="flex-1 min-w-[140px] bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-bold"
                            />
                            <input
                              type="text"
                              dir="ltr"
                              placeholder="كود المورد (Code)"
                              value={cs.code}
                              onChange={(e) => {
                                const val = e.target.value;
                                setFormCustomSuppliers(prev => {
                                  const next = [...prev];
                                  next[idx] = { ...next[idx], code: val };
                                  return next;
                                });
                              }}
                              className="w-28 bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold"
                            />
                            <div className="flex items-center gap-1 flex-1 min-w-[180px]">
                              <input
                                type="url"
                                dir="ltr"
                                placeholder="رابط المورد (https://...)"
                                value={cs.url}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setFormCustomSuppliers(prev => {
                                    const next = [...prev];
                                    next[idx] = { ...next[idx], url: val };
                                    return next;
                                  });
                                }}
                                className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono"
                              />
                              {safeRowUrl && (
                                <a
                                  href={safeRowUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold shrink-0"
                                  title={lang === 'ar' ? 'فتح رابط المورد' : 'Tedarikçi Linkini Aç'}
                                >
                                  <i className="fas fa-external-link-alt text-[10px]"></i>
                                </a>
                              )}
                            </div>
                            <input
                              type="number"
                              placeholder="التكلفة (₺TRY)"
                              value={cs.costTRY}
                              onChange={(e) => {
                                const val = e.target.value;
                                setFormCustomSuppliers(prev => {
                                  const next = [...prev];
                                  next[idx] = { ...next[idx], costTRY: val };
                                  return next;
                                });
                              }}
                              className="w-24 bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold"
                            />
                            <input
                              type="number"
                              placeholder="التكلفة ($USD)"
                              value={cs.costUSD}
                              onChange={(e) => {
                                const val = e.target.value;
                                setFormCustomSuppliers(prev => {
                                  const next = [...prev];
                                  next[idx] = { ...next[idx], costUSD: val };
                                  return next;
                                });
                              }}
                              className="w-24 bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setFormCustomSuppliers(prev => prev.filter((_, i) => i !== idx));
                              }}
                              className="text-rose-500 hover:text-rose-700 p-1.5 transition cursor-pointer"
                              title="حذف"
                            >
                              <i className="fas fa-trash text-xs"></i>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 📊 Real-Time Profit Logic Banner */}
                <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-md">
                  <div className="flex items-center gap-4 flex-wrap">
                    <div>
                      <span className="text-[10px] text-slate-400 block font-bold">{lang === 'ar' ? 'سعر البيع الخاص بي' : 'Satış Fiyatım'}</span>
                      <span dir="ltr" className="text-sm font-black font-mono text-amber-400">{liveSellingPrice} ₺</span>
                    </div>

                    <div className="h-6 w-px bg-slate-700"></div>

                    <div>
                      <span className="text-[10px] text-slate-400 block font-bold">{lang === 'ar' ? 'أقل تكلفة مورد' : 'En Düşük Maliyet'}</span>
                      <span className="text-sm font-black font-mono text-emerald-400">
                        {bestSupplierItem ? `${bestSupplierItem.cost.toFixed(1)} ₺ (${bestSupplierItem.name})` : (formCostPriceTRY ? `${formCostPriceTRY} ₺` : 'غير محدد')}
                      </span>
                    </div>

                    <div className="h-6 w-px bg-slate-700"></div>

                    <div>
                      <span className="text-[10px] text-slate-400 block font-bold">{lang === 'ar' ? 'صافي الربح المتوقع' : 'Net Kâr'}</span>
                      <span className={`text-sm font-black font-mono ${
                        liveNetProfit !== undefined && liveNetProfit >= 0 ? 'text-emerald-300' : 'text-rose-400'
                      }`}>
                        {liveNetProfit !== undefined ? `${liveNetProfit.toFixed(1)} ₺` : '-'}
                      </span>
                    </div>
                  </div>

                  {liveProfitMargin !== undefined && (
                    <div className="bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg text-center shrink-0">
                      <span className="text-[11px] text-slate-400 block font-bold">{lang === 'ar' ? 'هامش الربح' : 'Kâr Marjı'}</span>
                      <span className={`text-xs font-black font-mono ${
                        liveProfitMargin >= 30 ? 'text-emerald-400' : (liveProfitMargin >= 10 ? 'text-amber-400' : 'text-rose-400')
                      }`}>
                        %{liveProfitMargin.toFixed(1)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Section 3: Technical Specifications */}
            <div className="space-y-4">
              <h4 className="font-black text-slate-900 text-sm flex items-center gap-2 border-b border-slate-100 pb-3">
                <i className="fas fa-ruler-combined text-emerald-600 text-base"></i>
                <span>{lang === 'ar' ? '3. المواصفات الفنية والقياسات' : '3. Teknik Özellikler & Ölçüler'}</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'المقاس / الأبعاد (Ebat)' : 'Ölçü / Ebat'}
                  </label>
                  <input
                    type="text"
                    value={formEbat}
                    onChange={(e) => setFormEbat(e.target.value)}
                    placeholder="مثال: 8.5x5.5 سم أو 50x70 سم"
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block font-bold text-slate-700">
                      {lang === 'ar' ? 'المادة والخامة (Material)' : 'Materyal & Malzeme'}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleAiEnhanceField('material')}
                      disabled={Boolean(enhancingFields['material'])}
                      className="text-[10px] font-black text-indigo-700 hover:text-slate-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 px-2 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                      title={lang === 'ar' ? 'عصا سحرية: اقتراح أو تدقيق الخامة' : 'AI ile Öner'}
                    >
                      <i className={`fas ${enhancingFields['material'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-indigo-600`}></i>
                      <span>🪄</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={formMaterial}
                    onChange={(e) => setFormMaterial(e.target.value)}
                    placeholder="مثال: فينيل ألماني، ورق كوشيه 350غ"
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'وقت التجهيز والتنفيذ' : 'Hazırlık Süresi'}
                  </label>
                  <input
                    type="text"
                    value={formPrepTime}
                    onChange={(e) => setFormPrepTime(e.target.value)}
                    placeholder="مثال: 2-3 أيام عمل"
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'الوحدة / الملاحظة' : 'Birim Notu'}
                  </label>
                  <input
                    type="text"
                    value={formUnitNote}
                    onChange={(e) => setFormUnitNote(e.target.value)}
                    placeholder="مثال: 1000 كرت، قطعة، م²"
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                {/* 3 Technical Industry Knowledge Hub Fields */}
                <div className="col-span-1 sm:col-span-2 lg:col-span-4 space-y-3 pt-3 border-t border-slate-100">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                      <i className="fas fa-file-invoice text-indigo-600"></i>
                      <span>{lang === 'ar' ? 'تبويبات المواصفات الفنية وتعليمات الطباعة:' : 'Teknik & Dosya Özellikleri:'}</span>
                    </span>

                    {/* Master Magic Wand Button for all 3 technical tabs */}
                    <button
                      type="button"
                      onClick={() => handleAiEnhanceField('allTechnicalSpecs')}
                      disabled={Boolean(enhancingFields['allTechnicalSpecs'])}
                      className="px-3 py-1.5 bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700 hover:from-indigo-700 hover:to-purple-700 text-white rounded-xl text-xs font-black shadow-xs flex items-center gap-1.5 transition active:scale-95 disabled:opacity-50 cursor-pointer shrink-0"
                      title={lang === 'ar' ? 'عصا سحرية: توليد كافة التبويبات الفنية' : 'Tümünü AI ile Doldur'}
                    >
                      <i className={`fas ${enhancingFields['allTechnicalSpecs'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-amber-300 text-xs`}></i>
                      <span>🪄</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block font-bold text-slate-700 text-[11px]">
                          {lang === 'ar' ? 'المواصفات الفنية (Technical Specs)' : 'Teknik Özellikler'}
                        </label>
                        <button
                          type="button"
                          onClick={() => handleAiEnhanceField('specifications')}
                          disabled={Boolean(enhancingFields['specifications'])}
                          className="text-[10px] font-black text-indigo-700 hover:text-slate-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 px-2 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                          title={lang === 'ar' ? 'عصا سحرية: تحسين أو توليد المواصفات الفنية' : 'AI ile İyileştir'}
                        >
                          <i className={`fas ${enhancingFields['specifications'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-indigo-600`}></i>
                          <span>🪄</span>
                        </button>
                      </div>
                      <textarea
                        rows={3}
                        value={formSpecifications}
                        onChange={(e) => setFormSpecifications(e.target.value)}
                        placeholder={lang === 'ar' ? 'سماكة الورق، دقة الطباعة 1440 DPI، سلوفان حراري...' : 'Gramaj, baskı çözünürlüğü...'}
                        className="w-full border border-slate-300 rounded-lg p-2 text-xs font-medium text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs leading-relaxed"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block font-bold text-slate-700 text-[11px]">
                          {lang === 'ar' ? 'تعليمات وتجهيز الملفات للطباعة (File Prep)' : 'Dosya Hazırlama Rehberi'}
                        </label>
                        <button
                          type="button"
                          onClick={() => handleAiEnhanceField('fileInstructions')}
                          disabled={Boolean(enhancingFields['fileInstructions'])}
                          className="text-[10px] font-black text-indigo-700 hover:text-slate-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 px-2 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                          title={lang === 'ar' ? 'عصا سحرية: تحسين أو توليد تعليمات الملفات' : 'AI ile İyileştir'}
                        >
                          <i className={`fas ${enhancingFields['fileInstructions'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-indigo-600`}></i>
                          <span>🪄</span>
                        </button>
                      </div>
                      <textarea
                        rows={3}
                        value={formFileInstructions}
                        onChange={(e) => setFormFileInstructions(e.target.value)}
                        placeholder={lang === 'ar' ? 'هوامش الأمان 3 مم، نظام CMYK، تحويل الخطوط Curves...' : 'Taşma payı, CMYK, fontlar...'}
                        className="w-full border border-slate-300 rounded-lg p-2 text-xs font-medium text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs leading-relaxed"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block font-bold text-slate-700 text-[11px]">
                          {lang === 'ar' ? 'معلومات الإنتاج والشحن (Shipping Info)' : 'Üretim ve Kargo Bilgisi'}
                        </label>
                        <button
                          type="button"
                          onClick={() => handleAiEnhanceField('shippingInfo')}
                          disabled={Boolean(enhancingFields['shippingInfo'])}
                          className="text-[10px] font-black text-indigo-700 hover:text-slate-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 px-2 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                          title={lang === 'ar' ? 'عصا سحرية: تحسين أو توليد معلومات الشحن' : 'AI ile İyileştir'}
                        >
                          <i className={`fas ${enhancingFields['shippingInfo'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-indigo-600`}></i>
                          <span>🪄</span>
                        </button>
                      </div>
                      <textarea
                        rows={3}
                        value={formShippingInfo}
                        onChange={(e) => setFormShippingInfo(e.target.value)}
                        placeholder={lang === 'ar' ? 'مدة التجهيز 2-3 أيام، تغليف كرتوني مقوى، شحن سريع...' : 'Hazırlık süresi, paketleme...'}
                        className="w-full border border-slate-300 rounded-lg p-2 text-xs font-medium text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs leading-relaxed"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Section 4: Options / Variants Manager */}
            <div className="space-y-4 bg-indigo-50/40 border border-indigo-100 rounded-3xl p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center text-base">
                    <i className="fas fa-layer-group"></i>
                  </div>
                  <div>
                    <h4 className="font-black text-slate-950 text-sm">
                      {lang === 'ar' ? '4. خيارات ومقاسات المنتج (Product Variants & Options)' : '4. Ürün Varyantları'}
                    </h4>
                    <p className="text-xs text-indigo-600 font-medium">
                      {lang === 'ar'
                        ? `لديك (${formVariants.length}) خيار مضاف لهذا المنتج`
                        : `Bu ürüne ait (${formVariants.length}) varyant bulunmaktadır`}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEditingVariantIndex(null);
                    setNewVarNameAr('');
                    setNewVarNameTr('');
                    setNewVarDescAr('');
                    setNewVarDescTr('');
                    setNewVarImage('');
                    setNewVarSku(`${formSku || 'VAR'}-${formVariants.length + 1}`);
                    setNewVarPrice(formPrice);
                    setNewVarCostTRY('');
                    setNewVarEbat(formEbat);
                    setNewVarMaterial(formMaterial);
                    setNewVarStock(9999);
                    setShowVariantForm(true);
                  }}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black transition flex items-center gap-2 cursor-pointer shadow-xs"
                >
                  <i className="fas fa-plus text-xs"></i>
                  <span>{lang === 'ar' ? 'إضافة مقاس / خيار جديد' : 'Yeni Varyant Ekle'}</span>
                </button>
              </div>

              {/* Variant List Table */}
              {formVariants.length > 0 ? (
                <div className="bg-white rounded-2xl border border-indigo-100 overflow-hidden shadow-2xs">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-indigo-50/80 border-b border-indigo-100 text-xs font-black text-slate-950">
                        <th className="p-3 text-start">{lang === 'ar' ? 'اسم الخيار (عربي / تركي)' : 'Varyant Adı'}</th>
                        <th className="p-3 text-start">{lang === 'ar' ? 'كود SKU' : 'SKU'}</th>
                        <th className="p-3 text-start">{lang === 'ar' ? 'المقاس / الخامة' : 'Ölçü / Materyal'}</th>
                        <th className="p-3 text-start">{lang === 'ar' ? 'سعر البيع' : 'Satış Fiyatı'}</th>
                        <th className="p-3 text-start">{lang === 'ar' ? 'التكلفة' : 'Maliyet'}</th>
                        <th className="p-3 text-start">{lang === 'ar' ? 'حالة التوفر' : 'Durum'}</th>
                        <th className="p-3 text-end">{lang === 'ar' ? 'إجراء' : 'İşlem'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-indigo-50">
                      {formVariants.map((v, i) => (
                        <tr key={i} className="hover:bg-indigo-50/40 transition-colors">
                          <td className="p-3 font-bold text-slate-800">
                            <div>{v.nameAr}</div>
                            <div className="text-[11px] text-slate-400 font-normal">{v.nameTr}</div>
                            {v.descAr && (
                              <div className="text-[10px] text-indigo-700 bg-indigo-50/70 p-1.5 rounded-lg mt-1 border border-indigo-150 font-medium whitespace-pre-line line-clamp-2">
                                📝 {v.descAr}
                              </div>
                            )}
                          </td>
                          <td className="p-3 font-mono font-bold text-slate-600">{v.sku || v.id}</td>
                          <td className="p-3 text-slate-600">{v.ebat || v.material || '-'}</td>
                          <td dir="ltr" className="p-3 font-mono font-black text-emerald-600">{v.price} ₺</td>
                          <td dir="ltr" className="p-3 font-mono text-slate-500">{v.costPriceTRY ? `${v.costPriceTRY} ₺` : '-'}</td>
                          <td className="p-3 font-mono">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">
                              <i className="fas fa-print text-[10px]"></i>
                              {lang === 'ar' ? 'طباعة حسب الطلب' : 'İsteğe Bağlı'}
                            </span>
                          </td>
                          <td className="p-3 text-end">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleEditVariant(v, i)}
                                className="p-2 text-blue-600 hover:bg-blue-50 rounded-xl transition cursor-pointer"
                              >
                                <i className="fas fa-edit"></i>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteVariant(i)}
                                className="p-2 text-rose-600 hover:bg-rose-50 rounded-xl transition cursor-pointer"
                              >
                                <i className="fas fa-trash"></i>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-slate-500 text-xs italic text-center py-4 bg-white/70 rounded-2xl border border-dashed border-indigo-200">
                  {lang === 'ar'
                    ? 'لا توجد خيارات فرعية لهذا المنتج بعد. يمكنك إضافتها بسهولة عبر الزر أعلاه (مثال: مقاسات مختلفة، خامات، ألوان).'
                    : 'Bu ürüne ait varyant bulunmamaktadır.'}
                </p>
              )}

              {/* Sub-form for adding / editing a variant */}
              {showVariantForm && (
                <div className="bg-white p-5 rounded-2xl border border-indigo-200 space-y-4 mt-3 shadow-md animate-fade-in">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <span className="font-black text-slate-900 text-xs flex items-center gap-2">
                      <i className="fas fa-sliders text-indigo-600"></i>
                      {editingVariantIndex !== null ? (lang === 'ar' ? 'تعديل الخيار' : 'Varyantı Düzenle') : (lang === 'ar' ? 'إضافة خيار جديد' : 'Yeni Varyant')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowVariantForm(false)}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <i className="fas fa-times"></i>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 text-xs mb-1">{lang === 'ar' ? 'اسم الخيار (عربي) *' : 'Varyant Adı (Ar)'}</label>
                      <input
                        type="text"
                        value={newVarNameAr}
                        onChange={(e) => setNewVarNameAr(e.target.value)}
                        placeholder="مثال: مقاس 35x50 سم"
                        className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 text-xs mb-1">{lang === 'ar' ? 'اسم الخيار (تركي) *' : 'Varyant Adı (Tr)'}</label>
                      <input
                        type="text"
                        value={newVarNameTr}
                        onChange={(e) => setNewVarNameTr(e.target.value)}
                        placeholder="Örn: 35x50 cm Ebat"
                        className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 text-xs mb-1">{lang === 'ar' ? 'كود SKU للمتغير' : 'Varyant SKU'}</label>
                      <input
                        type="text"
                        value={newVarSku}
                        onChange={(e) => setNewVarSku(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 text-xs mb-1">{lang === 'ar' ? 'سعر البيع (₺TRY)' : 'Fiyat'}</label>
                      <input
                        type="number"
                        value={newVarPrice}
                        onChange={(e) => setNewVarPrice(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-mono font-black text-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 text-xs mb-1">{lang === 'ar' ? 'التكلفة (₺TRY)' : 'Maliyet'}</label>
                      <input
                        type="number"
                        value={newVarCostTRY}
                        onChange={(e) => setNewVarCostTRY(e.target.value)}
                        placeholder="اختياري"
                        className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 text-xs mb-1">{lang === 'ar' ? 'المقاس / الأبعاد' : 'Ölçü'}</label>
                      <input
                        type="text"
                        value={newVarEbat}
                        onChange={(e) => setNewVarEbat(e.target.value)}
                        placeholder="مثال: 50x70 سم"
                        className="w-full border border-slate-200 rounded-xl p-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 text-xs mb-1">{lang === 'ar' ? 'المادة والخامة' : 'Materyal'}</label>
                      <input
                        type="text"
                        value={newVarMaterial}
                        onChange={(e) => setNewVarMaterial(e.target.value)}
                        placeholder="مثال: قماش كانفاس فاخر"
                        className="w-full border border-slate-200 rounded-xl p-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 text-xs mb-1">{lang === 'ar' ? 'رابط صورة الخيار (اختياري)' : 'Görsel URL'}</label>
                      <input
                        type="text"
                        value={newVarImage}
                        onChange={(e) => setNewVarImage(e.target.value)}
                        placeholder="https://..."
                        className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 text-xs mb-1">{lang === 'ar' ? 'رابط قالب القص PDF الخاص بالخيار (اختياري)' : 'Varyant Kesim Şablonu PDF URL'}</label>
                      <input
                        type="url"
                        dir="ltr"
                        value={newVarDesignTemplateUrl}
                        onChange={(e) => setNewVarDesignTemplateUrl(e.target.value)}
                        placeholder="https://... (قالب هذه القصة تحديداً)"
                        className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-mono"
                      />
                    </div>
                  </div>

                  {/* Variant Description with AI Magic Wand */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between">
                      <label className="block font-bold text-slate-800 text-xs flex items-center gap-1.5">
                        <i className="fas fa-file-alt text-indigo-600"></i>
                        <span>{lang === 'ar' ? 'وصف وشرح هذا الخيار (بالعربي) *' : 'Varyant Açıklaması (Arapça)'}</span>
                      </label>
                      <button
                        type="button"
                        onClick={async () => {
                          const varName = newVarNameAr || newVarNameTr || formNameAr;
                          if (!varName) {
                            showToast(lang === 'ar' ? '⚠️ اكتب اسم الخيار أو اسم المنتج أولاً.' : '⚠️ Önce varyant adını yazın.', 'error');
                            return;
                          }
                          try {
                            const res = await authFetch('/api/ai/enhance-product-field', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                field: 'descAr',
                                currentText: newVarDescAr,
                                productName: `${formNameAr} - ${varName}`,
                                category: '',
                                ebat: newVarEbat,
                                material: newVarMaterial
                              })
                            });
                            const data = await res.json();
                            if (data.text) {
                              setNewVarDescAr(data.text);
                              showToast(lang === 'ar' ? '✨ تم كتابة وصف الخيار بالذكاء الاصطناعي!' : '✨ Varyant açıklaması oluşturuldu!', 'success');
                            }
                          } catch (e: any) {
                            showToast(e.message || 'خطأ في التوليد', 'error');
                          }
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2 py-0.5 rounded-lg transition cursor-pointer"
                        title={lang === 'ar' ? 'توليد أو تحسين وصف الخيار بالذكاء الاصطناعي' : 'AI ile Açıklama Oluştur'}
                      >
                        <i className="fas fa-magic text-amber-500"></i>
                        <span>🪄</span>
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={newVarDescAr}
                      onChange={(e) => setNewVarDescAr(e.target.value)}
                      placeholder={lang === 'ar' ? 'اكتب وصفاً مميزاً لهذا المقاس أو الخيار المحدد...' : 'Bu varyant için özel açıklama yazın...'}
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-xs text-slate-700 leading-relaxed focus:border-indigo-500 focus:outline-hidden"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setShowVariantForm(false)}
                      className="px-4 py-2 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold"
                    >
                      {lang === 'ar' ? 'إلغاء' : 'İptal'}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveVariant}
                      className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                    >
                      {lang === 'ar' ? 'حفظ الخيار' : 'Varyantı Kaydet'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Section 5: Image & Cloudinary / AI */}
            <div className="space-y-4">
              <h4 className="font-black text-slate-900 text-sm flex items-center gap-2 border-b border-slate-100 pb-3">
                <i className="fas fa-image text-emerald-600 text-base"></i>
                <span>{lang === 'ar' ? '5. صورة المنتج (Cloudinary مباشر — يدعم السحب والإفلات 1200×1200 HD)' : '5. Ürün Görseli (Sürükle & Bırak 1200×1200 HD)'}</span>
              </h4>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!isDraggingFormMainImage) setIsDraggingFormMainImage(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setIsDraggingFormMainImage(false);
                  }
                }}
                onDrop={async (e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingFormMainImage(false);
                  const files = Array.from(e.dataTransfer?.files || []).filter(
                    (f) => f && (f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(f.name))
                  );
                  if (files.length > 0) {
                    const hasExistingMain = Boolean(formImageRef.current.trim()) && !isPlaceholderImage(formImageRef.current);
                    if (hasExistingMain) {
                      for (const file of files) {
                        await handleUploadGalleryImageFile(file);
                      }
                    } else {
                      await handleUploadImageFile(files[0]);
                      for (let i = 1; i < files.length; i++) {
                        await handleUploadGalleryImageFile(files[i]);
                      }
                    }
                  }
                }}
                className={`space-y-3 rounded-2xl p-3 border-2 border-dashed transition ${
                  isDraggingFormMainImage
                    ? 'border-orange-500 bg-orange-50/50 ring-4 ring-orange-500/15'
                    : 'border-slate-200 bg-slate-50/40'
                }`}
              >
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={formImage}
                    onChange={(e) => {
                      const v = e.target.value;
                      setFormImage(v);
                      setFormImages((prev) => {
                        if (prev.length === 0) return v.trim() ? [v] : [];
                        const next = [...prev];
                        next[0] = v;
                        return next;
                      });
                    }}
                    placeholder={lang === 'ar' ? 'https://res.cloudinary.com/... أو اسحب الصورة وأفلتها هنا مباشرة' : 'https://res.cloudinary.com/... veya görseli buraya sürükleyin'}
                    className="flex-1 border border-slate-200 bg-white rounded-xl p-3 text-xs font-mono focus:border-emerald-500 focus:outline-hidden"
                  />
                  <label className="px-5 py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer shrink-0 transition shadow-xs">
                    <i className={`fas ${isUploadingImage ? 'fa-spinner fa-spin text-amber-400' : 'fa-cloud-arrow-up text-amber-400'}`}></i>
                    <span>{lang === 'ar' ? 'رفع / سحب صورة رئيسية' : 'Ana Görsel Yükle'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      disabled={isUploadingImage}
                      onChange={async (e) => {
                        const files = Array.from(e.target.files || []);
                        e.target.value = '';
                        if (files.length > 0) {
                          await handleUploadImageFile(files[0]);
                          for (let i = 1; i < files.length; i++) {
                            await handleUploadGalleryImageFile(files[i]);
                          }
                        }
                      }}
                    />
                  </label>
                </div>

                {renderMultiGallerySection(false)}

                {(formQuantityVariantsInfo.hasQuantityVariants || formQuantitySiblings.length > 0 || formSameModelSiblings.length > 0) && (
                  <div className="p-3.5 bg-emerald-50/80 border border-emerald-200 rounded-2xl space-y-2 text-xs">
                    {formQuantityVariantsInfo.hasQuantityVariants && (
                      <div className="flex items-start gap-2 text-emerald-900 font-bold">
                        <i className="fas fa-link text-emerald-600 mt-0.5 shrink-0"></i>
                        <span>
                          {lang === 'ar'
                            ? `منتج واحد بـ ${formQuantityVariantsInfo.quantityVariants.length} أعداد (${formQuantityVariantsInfo.labels.join(' • ')}) — الصورة تتوزع تلقائياً على جميع هذه الأعداد معاً.`
                            : `${formQuantityVariantsInfo.quantityVariants.length} adet seçeneği (${formQuantityVariantsInfo.labels.join(' • ')}) tek ürün olarak algılandı — görsel tüm adetlere otomatik uygulanır.`}
                        </span>
                      </div>
                    )}
                    {formImage.trim() && !isPlaceholderImage(formImage) && (formQuantitySiblings.length > 0 || formSameModelSiblings.length > 0) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-emerald-200/70">
                        {formQuantitySiblings.length > 0 && (
                          <button
                            type="button"
                            disabled={isDistributingFormImage}
                            onClick={() => handleDistributeFormImageToSiblings(formQuantitySiblings, 'نفس المنتج بأعداد أخرى', 'Aynı Ürün Farklı Adetler')}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[11px] font-black flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                          >
                            <i className={`fas ${isDistributingFormImage ? 'fa-spinner fa-spin' : 'fa-copy'}`}></i>
                            <span>
                              {lang === 'ar'
                                ? `تعميم الصورة على ${formQuantitySiblings.length} منتج مطابق (فرق العدد فقط)`
                                : `Aynı ürüne (${formQuantitySiblings.length}) uygula`}
                            </span>
                          </button>
                        )}
                        {formSameModelSiblings.length > 0 && (
                          <button
                            type="button"
                            disabled={isDistributingFormImage}
                            onClick={() => handleDistributeFormImageToSiblings(formSameModelSiblings, 'نفس الموديل بمقاسات أخرى', 'Aynı Model Farklı Ebatlar')}
                            className="px-3 py-1.5 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl text-[11px] font-black flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                          >
                            <i className={`fas ${isDistributingFormImage ? 'fa-spinner fa-spin' : 'fa-layer-group'}`}></i>
                            <span>
                              {lang === 'ar'
                                ? `تعميم على نفس الموديل بكل المقاسات (${formSameModelSiblings.length})`
                                : `Aynı model tüm ebatlara (${formSameModelSiblings.length})`}
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Section 6: Descriptions & AI Translation */}
            <div className="space-y-4 bg-slate-50/50 border border-slate-200/90 rounded-2xl p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 pb-3">
                <div>
                  <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
                    <i className="fas fa-pen-nib text-emerald-600 text-base"></i>
                    <span>{lang === 'ar' ? '6. الوصف والشرح التسويقي الاحترافي' : '6. Ürün Açıklaması'}</span>
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {lang === 'ar' ? 'توليد نصوص إعلانية وشرح تسويقي متكامل باللغة العربية بالذكاء الاصطناعي.' : 'AI destekli ürün açıklaması.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {/* Arabic Generation / Retry */}
                  <button
                    type="button"
                    onClick={() => handleGenerateAiDescription('ar')}
                    disabled={isGeneratingAiDescAr}
                    className="px-3 py-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl text-xs font-black shadow-xs flex items-center gap-1.5 transition cursor-pointer active:scale-95 disabled:opacity-50"
                    title={lang === 'ar' ? 'عصا سحرية: توليد الوصف' : 'Açıklama Üret'}
                  >
                    <i className={`fas ${isGeneratingAiDescAr ? 'fa-spinner fa-spin' : (retryCountAr > 0 ? 'fa-rotate' : 'fa-wand-magic-sparkles')}`}></i>
                    <span>🪄</span>
                  </button>
                </div>
              </div>

              {/* Only Arabic Description Field */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block font-black text-slate-800 text-xs flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                    <span>{lang === 'ar' ? 'الوصف (باللغة العربية)' : 'Açıklama (Arapça)'}</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => handleAiEnhanceField('descAr')}
                    disabled={Boolean(enhancingFields['descAr'])}
                    className="text-[10px] font-black text-indigo-700 hover:text-slate-900 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 px-2.5 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                    title={lang === 'ar' ? 'عصا سحرية: تحسين وصياغة النص الحالي بالذكاء الاصطناعي' : 'Metni İyileştir'}
                  >
                    <i className={`fas ${enhancingFields['descAr'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-indigo-600`}></i>
                    <span>🪄</span>
                  </button>
                </div>
                <textarea
                  rows={6}
                  value={formDescAr}
                  onChange={(e) => setFormDescAr(e.target.value)}
                  placeholder={lang === 'ar' ? 'اكتب مواصفات المنتج ومميزاته بالتفصيل بالعربي...' : 'Ürün özelliklerini detaylı yazın...'}
                  className="w-full border border-slate-200/90 bg-white rounded-xl p-3.5 text-xs font-medium focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 focus:outline-hidden leading-relaxed shadow-2xs"
                />
              </div>
            </div>

            {/* Section 6B: Expanded Product Description (Arabic Only) */}
            <div className="space-y-4 bg-slate-50/70 border border-slate-200/90 rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
                <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
                  <i className="fas fa-file-alt text-indigo-600 text-base"></i>
                  <span>{lang === 'ar' ? 'الوصف الموسّع والشامل للمنتج (باللغة العربية)' : 'Detaylı Ürün Açıklaması (Arapça)'}</span>
                </h4>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="block font-bold text-slate-700 text-xs">
                    {lang === 'ar' ? 'الوصف الموسّع' : 'Genişletilmiş Açıklama'}
                  </label>
                  <button
                    type="button"
                    onClick={() => handleAiEnhanceField('expandedDescAr')}
                    disabled={Boolean(enhancingFields['expandedDescAr'])}
                    className="text-[10px] font-black text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 px-2 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                    title={lang === 'ar' ? 'عصا سحرية: صياغة الوصف الموسّع' : 'Sihirli Değnek'}
                  >
                    <i className={`fas ${enhancingFields['expandedDescAr'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-indigo-600`}></i>
                    <span>🪄</span>
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={formExpandedDescAr}
                  onChange={(e) => setFormExpandedDescAr(e.target.value)}
                  placeholder="وصف تفصيلي شامل يشمل المميزات، مجالات الاستخدام، الضمان ورضا العملاء..."
                  className="w-full border border-slate-300 rounded-xl p-3 text-xs font-medium bg-white focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition shadow-2xs leading-relaxed"
                />
              </div>
            </div>

            {/* Section 6C: SEO Optimization Fields */}
            <div className="space-y-4 bg-purple-50/40 border border-purple-100 rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between border-b border-purple-100 pb-3">
                <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
                  <i className="fas fa-search text-purple-600 text-base"></i>
                  <span>{lang === 'ar' ? 'تحسين محركات البحث والـ SEO' : 'SEO & Arama Motoru Ayarları'}</span>
                </h4>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* SEO Title */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block font-bold text-slate-700 text-xs">
                      {lang === 'ar' ? 'عنوان الـ SEO (SEO Title)' : 'SEO Başlığı'}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleAiEnhanceField('seoTitle')}
                      disabled={Boolean(enhancingFields['seoTitle'])}
                      className="text-[10px] font-black text-purple-700 bg-purple-100/70 hover:bg-purple-200/80 border border-purple-200 px-2 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                      title={lang === 'ar' ? 'عصا سحرية: صياغة عنوان SEO' : 'SEO Başlığı Oluştur'}
                    >
                      <i className={`fas ${enhancingFields['seoTitle'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-purple-600`}></i>
                      <span>🪄</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={formSeoTitle}
                    onChange={(e) => setFormSeoTitle(e.target.value)}
                    placeholder="عنوان جذاب ومستهدف لمحركات البحث..."
                    className="w-full border border-slate-300 rounded-xl p-2.5 text-xs font-bold bg-white focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition shadow-2xs"
                  />
                </div>

                {/* SEO Keywords */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block font-bold text-slate-700 text-xs">
                      {lang === 'ar' ? 'الكلمات المفتاحية (SEO Keywords)' : 'Anahtar Kelimeler'}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleAiEnhanceField('keywords')}
                      disabled={Boolean(enhancingFields['keywords'])}
                      className="text-[10px] font-black text-purple-700 bg-purple-100/70 hover:bg-purple-200/80 border border-purple-200 px-2 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                      title={lang === 'ar' ? 'عصا سحرية: توليد كلمات مفتاحية' : 'Anahtar Kelime Oluştur'}
                    >
                      <i className={`fas ${enhancingFields['keywords'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-purple-600`}></i>
                      <span>🪄</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={formKeywords}
                    onChange={(e) => setFormKeywords(e.target.value)}
                    placeholder="كلمة1, كلمة2, كلمة3..."
                    className="w-full border border-slate-300 rounded-xl p-2.5 text-xs font-bold bg-white focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition shadow-2xs"
                  />
                </div>

                {/* SEO Meta Description */}
                <div className="col-span-1 md:col-span-2 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block font-bold text-slate-700 text-xs">
                      {lang === 'ar' ? 'وصف الميتا لمحركات البحث (SEO Meta Description)' : 'Meta Açıklaması'}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleAiEnhanceField('seoMetaDesc')}
                      disabled={Boolean(enhancingFields['seoMetaDesc'])}
                      className="text-[10px] font-black text-purple-700 bg-purple-100/70 hover:bg-purple-200/80 border border-purple-200 px-2 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                      title={lang === 'ar' ? 'عصا سحرية: صياغة وصف الميتا' : 'Meta Açıklaması Oluştur'}
                    >
                      <i className={`fas ${enhancingFields['seoMetaDesc'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-purple-600`}></i>
                      <span>🪄</span>
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={formSeoMetaDesc}
                    onChange={(e) => setFormSeoMetaDesc(e.target.value)}
                    placeholder="وصف مختصر ومحفز لنقر الزوار في نتائج البحث (150 حرف تقريباً)..."
                    className="w-full border border-slate-300 rounded-xl p-2.5 text-xs bg-white focus:outline-hidden focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 transition shadow-2xs"
                  />
                </div>
              </div>
            </div>

            {/* Section 6D: Logistics Fields Section */}
            <div className="space-y-4 bg-amber-50/40 border border-amber-100 rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between border-b border-amber-100 pb-3">
                <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
                  <i className="fas fa-truck text-amber-600 text-base"></i>
                  <span>{lang === 'ar' ? 'الحقول اللوجستية ومعلومات الإنتاج والشحن' : 'Lojistik & Kargo Bilgileri'}</span>
                </h4>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Prep Time */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block font-bold text-slate-700 text-xs">
                      {lang === 'ar' ? 'وقت التحضير والتنفيذ (Prep Time)' : 'Hazırlık Süresi'}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleAiEnhanceField('prepTime')}
                      disabled={Boolean(enhancingFields['prepTime'])}
                      className="text-[10px] font-black text-amber-800 bg-amber-100/70 hover:bg-amber-200/80 border border-amber-200 px-2 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                      title={lang === 'ar' ? 'عصا سحرية: اقتراح وقت التحضير' : 'Hazırlık Süresi Öner'}
                    >
                      <i className={`fas ${enhancingFields['prepTime'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-amber-600`}></i>
                      <span>🪄</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={formPrepTime}
                    onChange={(e) => setFormPrepTime(e.target.value)}
                    placeholder="مثال: 1-2 يوم عمل / جاهز للشحن الفوري"
                    className="w-full border border-slate-300 rounded-xl p-2.5 text-xs font-bold bg-white focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600 transition shadow-2xs"
                  />
                </div>

                {/* Weight in kg */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block font-bold text-slate-700 text-xs">
                      {lang === 'ar' ? 'الوزن التقريبي للشحن (كجم)' : 'Ağırlık (Kg)'}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleAiEnhanceField('weightKg')}
                      disabled={Boolean(enhancingFields['weightKg'])}
                      className="text-[10px] font-black text-amber-800 bg-amber-100/70 hover:bg-amber-200/80 border border-amber-200 px-2 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                      title={lang === 'ar' ? 'عصا سحرية: تقدير الوزن' : 'Ağırlık Öner'}
                    >
                      <i className={`fas ${enhancingFields['weightKg'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-amber-600`}></i>
                      <span>🪄</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={formWeightKg}
                    onChange={(e) => setFormWeightKg(e.target.value)}
                    placeholder="مثال: 0.5 كجم"
                    className="w-full border border-slate-300 rounded-xl p-2.5 text-xs font-bold bg-white focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600 transition shadow-2xs"
                  />
                </div>

                {/* Shipping & Production Info */}
                <div className="col-span-1 md:col-span-2 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block font-bold text-slate-700 text-xs">
                      {lang === 'ar' ? 'معلومات وتفاصيل الشحن والتغليف والإنتاج' : 'Kargo & Üretim Bilgisi'}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleAiEnhanceField('shippingInfo')}
                      disabled={Boolean(enhancingFields['shippingInfo'])}
                      className="text-[10px] font-black text-amber-800 bg-amber-100/70 hover:bg-amber-200/80 border border-amber-200 px-2 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                      title={lang === 'ar' ? 'عصا سحرية: معلومات الشحن والإنتاج' : 'Kargo Bilgisi Oluştur'}
                    >
                      <i className={`fas ${enhancingFields['shippingInfo'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-amber-600`}></i>
                      <span>🪄</span>
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={formShippingInfo}
                    onChange={(e) => setFormShippingInfo(e.target.value)}
                    placeholder="معلومات التغليف الكرتوني المحمي وتفاصيل الشحن لكافة الولايات..."
                    className="w-full border border-slate-300 rounded-xl p-2.5 text-xs bg-white focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-600 transition shadow-2xs"
                  />
                </div>
              </div>
            </div>

            {/* Section 6E: Internal Workshop & Operations */}
            <div className="space-y-4 bg-slate-100/80 border border-slate-200 rounded-2xl p-4 sm:p-5">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
                  <i className="fas fa-user-shield text-slate-700 text-base"></i>
                  <span>{lang === 'ar' ? 'الحقول الإدارية والعمليات الداخلية' : 'İç Notlar & Operasyon'}</span>
                </h4>
                <span className="text-[10px] bg-slate-200 text-slate-700 font-bold px-2 py-0.5 rounded">
                  {lang === 'ar' ? 'سري للمشرف فقط' : 'Sadece Admin'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Supplier */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block font-bold text-slate-700 text-xs">
                      {lang === 'ar' ? 'المورد / اسم المطبعة المعتمدة' : 'Tedarikçi / Matbaa Adı'}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleAiEnhanceField('supplier')}
                      disabled={Boolean(enhancingFields['supplier'])}
                      className="text-[10px] font-black text-slate-700 bg-slate-200/80 hover:bg-slate-300 border border-slate-300 px-2 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                      title={lang === 'ar' ? 'عصا سحرية: اقتراح المورد' : 'Tedarikçi Öner'}
                    >
                      <i className={`fas ${enhancingFields['supplier'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-slate-600`}></i>
                      <span>🪄</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={formSupplier}
                    onChange={(e) => setFormSupplier(e.target.value)}
                    placeholder="مثال: مطبعة تورامان - إسطنبول"
                    className="w-full border border-slate-300 rounded-xl p-2.5 text-xs font-bold bg-white focus:outline-hidden focus:ring-2 focus:ring-slate-500/20 focus:border-slate-600 transition shadow-2xs"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="block font-bold text-slate-600 text-[11px] mb-1">
                        {lang === 'ar' ? 'كود المورد / المصنع (سري للأدمن)' : 'Tedarikçi Kodu (Gizli)'}
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={formSupplierCode}
                        onChange={(e) => setFormSupplierCode(e.target.value)}
                        placeholder="مثال: TRD-8821 أو KT1-M"
                        className="w-full border border-slate-300 rounded-xl p-2 text-xs font-mono font-bold bg-white focus:outline-hidden focus:ring-2 focus:ring-slate-500/20"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-600 text-[11px] mb-1">
                        {lang === 'ar' ? 'رابط المنتج عند المورد (سري للأدمن)' : 'Tedarikçi URL (Gizli)'}
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="url"
                          dir="ltr"
                          value={formSupplierUrl}
                          onChange={(e) => setFormSupplierUrl(e.target.value)}
                          placeholder="https://..."
                          className="flex-1 border border-slate-300 rounded-xl p-2 text-xs font-mono bg-white focus:outline-hidden focus:ring-2 focus:ring-slate-500/20"
                        />
                        {sanitizeExternalSupplierUrl(formSupplierUrl) && (
                          <a
                            href={sanitizeExternalSupplierUrl(formSupplierUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 text-[11px] font-black shrink-0 flex items-center gap-1"
                            title={lang === 'ar' ? 'فتح رابط المورد' : 'Linki Aç'}
                          >
                            <span>{lang === 'ar' ? 'فتح' : 'Aç'}</span>
                            <i className="fas fa-external-link-alt text-[10px]"></i>
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Print Type */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block font-bold text-slate-700 text-xs">
                      {lang === 'ar' ? 'نوع المطبوعات والتقنية (Print Type)' : 'Baskı Türü & Teknolojisi'}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleAiEnhanceField('printType')}
                      disabled={Boolean(enhancingFields['printType'])}
                      className="text-[10px] font-black text-slate-700 bg-slate-200/80 hover:bg-slate-300 border border-slate-300 px-2 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                      title={lang === 'ar' ? 'عصا سحرية: نوع التقنية والطباعة' : 'Baskı Türü Öner'}
                    >
                      <i className={`fas ${enhancingFields['printType'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-slate-600`}></i>
                      <span>🪄</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={formPrintType}
                    onChange={(e) => setFormPrintType(e.target.value)}
                    placeholder="مثال: أوفست 4 ألوان CMYK + سلوفان حراري"
                    className="w-full border border-slate-300 rounded-xl p-2.5 text-xs font-bold bg-white focus:outline-hidden focus:ring-2 focus:ring-slate-500/20 focus:border-slate-600 transition shadow-2xs"
                  />
                </div>

                {/* Internal Notes */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block font-bold text-slate-700 text-xs">
                      {lang === 'ar' ? 'ملاحظات الورشة والربحية الداخلية' : 'Atölye & İç Notlar'}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleAiEnhanceField('internalNotes')}
                      disabled={Boolean(enhancingFields['internalNotes'])}
                      className="text-[10px] font-black text-slate-700 bg-slate-200/80 hover:bg-slate-300 border border-slate-300 px-2 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                      title={lang === 'ar' ? 'عصا سحرية: صياغة الملاحظات' : 'Not Oluştur'}
                    >
                      <i className={`fas ${enhancingFields['internalNotes'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-slate-600`}></i>
                      <span>🪄</span>
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={formInternalNotes}
                    onChange={(e) => setFormInternalNotes(e.target.value)}
                    placeholder="ملاحظات سرية حول شروط التنفيذ والربحية..."
                    className="w-full border border-slate-300 rounded-xl p-2.5 text-xs bg-white focus:outline-hidden focus:ring-2 focus:ring-slate-500/20 focus:border-slate-600 transition shadow-2xs"
                  />
                </div>

                {/* Dev Notes */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block font-bold text-slate-700 text-xs">
                      {lang === 'ar' ? 'ملاحظات برمجة وتطوير (Dev Notes)' : 'Yazılım & Dev Notları'}
                    </label>
                    <button
                      type="button"
                      onClick={() => handleAiEnhanceField('devNotes')}
                      disabled={Boolean(enhancingFields['devNotes'])}
                      className="text-[10px] font-black text-slate-700 bg-slate-200/80 hover:bg-slate-300 border border-slate-300 px-2 py-0.5 rounded-lg flex items-center gap-1 transition cursor-pointer"
                      title={lang === 'ar' ? 'عصا سحرية: ملاحظات Dev' : 'Dev Notu Oluştur'}
                    >
                      <i className={`fas ${enhancingFields['devNotes'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-slate-600`}></i>
                      <span>🪄</span>
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={formDevNotes}
                    onChange={(e) => setFormDevNotes(e.target.value)}
                    placeholder="ملاحظات تقنية وبرمجية خاصة بالسيستم أو الربط..."
                    className="w-full border border-slate-300 rounded-xl p-2.5 text-xs font-mono bg-white focus:outline-hidden focus:ring-2 focus:ring-slate-500/20 focus:border-slate-600 transition shadow-2xs"
                  />
                </div>
              </div>
            </div>

            {/* Section 7: Synced Promotional Badges & Marketing */}
            <div className="space-y-4 bg-slate-50/80 border border-slate-200 rounded-3xl p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
                <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
                  <i className="fas fa-tags text-orange-500 text-base"></i>
                  <span>{lang === 'ar' ? '7. الشارات الترويجية الموحّدة (تظهر على البطاقة وصورة المنتج معاً)' : '7. Senkronize Promosyon Rozetleri'}</span>
                </h4>
                <ProductPromoBadgesStack
                  product={{
                    id: editingProduct?.id || 'preview',
                    catId: Number(formCatId) || 1,
                    nameAr: formNameAr || 'معاينة',
                    nameTr: formNameTr || 'Önizleme',
                    descAr: '',
                    descTr: '',
                    image: '',
                    pricingMode: formPricingMode,
                    marketingBadges: formMarketingBadges || undefined,
                    freeShipping: formFreeShipping,
                    bestSeller: formBestSeller,
                    fastDelivery: formFastDelivery,
                    hasCoupon: formHasCoupon,
                    isAdvantageous: formIsAdvantageous,
                    localProduction: formLocalProduction,
                  }}
                  lang={lang}
                  size="md"
                  maxBadges={4}
                />
              </div>

              {/* Custom Marketing Badge Text Input */}
              <div className="space-y-1.5">
                <label className="block text-xs font-black text-slate-700">
                  {lang === 'ar' ? 'نص الشارة الترويجية المخصصة (مثال: تريند إنستغرام #1، جودة ملكية VIP، خيار الشركات الأول):' : 'Özel Promosyon Rozeti Metni:'}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={formMarketingBadges}
                    onChange={(e) => setFormMarketingBadges(e.target.value)}
                    placeholder={lang === 'ar' ? 'مثال: تريند إنستغرام #1' : 'Örn: Instagram Trendi #1'}
                    className="flex-1 bg-white border border-slate-200 focus:border-orange-500 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-800 focus:outline-hidden"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { ar: 'الأكثر طلباً', key: 'bestSeller' as const, active: formBestSeller, toggle: () => setFormBestSeller(!formBestSeller) },
                      { ar: 'تسليم سريع', key: 'fastDelivery' as const, active: formFastDelivery, toggle: () => setFormFastDelivery(!formFastDelivery) },
                      { ar: 'إنتاج ورشتنا', key: 'localProduction' as const, active: formLocalProduction, toggle: () => setFormLocalProduction(!formLocalProduction) },
                    ].map((btn) => (
                      <button
                        key={btn.key}
                        type="button"
                        onClick={btn.toggle}
                        className={`px-3 py-1.5 rounded-xl text-[11px] font-black border transition cursor-pointer ${
                          btn.active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        {btn.ar}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-1">
                {/* Badge 1: Kargo Bedava */}
                <div 
                  onClick={() => setFormFreeShipping(!formFreeShipping)}
                  className={`border-2 rounded-2xl p-3.5 cursor-pointer transition flex items-center justify-between ${
                    formFreeShipping ? 'bg-slate-900 border-slate-900 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs ${formFreeShipping ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600'}`}>
                      <i className="fas fa-box-open"></i>
                    </div>
                    <div>
                      <p className="font-black text-xs leading-snug">
                        {lang === 'ar' ? 'شحن مجاني' : 'Kargo Bedava'}
                      </p>
                      <p className={`text-[11px] ${formFreeShipping ? 'text-slate-300' : 'text-slate-400'}`}>
                        [ 📦 KARGO BEDAVA ]
                      </p>
                    </div>
                  </div>
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${formFreeShipping ? 'bg-emerald-500 text-white' : 'border border-slate-300'}`}>
                    {formFreeShipping && <i className="fas fa-check"></i>}
                  </div>
                </div>

                {/* Badge 2: Kuponlu Ürün */}
                <div 
                  onClick={() => setFormHasCoupon(!formHasCoupon)}
                  className={`border-2 rounded-2xl p-3.5 cursor-pointer transition flex items-center justify-between ${
                    formHasCoupon ? 'bg-rose-500 border-rose-500 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs ${formHasCoupon ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-600'}`}>
                      <i className="fas fa-ticket-alt"></i>
                    </div>
                    <div>
                      <p className="font-black text-xs leading-snug">
                        {lang === 'ar' ? 'منتج بكوبون' : 'Kuponlu Ürün'}
                      </p>
                      <p className={`text-[11px] ${formHasCoupon ? 'text-rose-100' : 'text-slate-400'}`}>
                        [ 🏷️ KUPONLU ÜRÜN ]
                      </p>
                    </div>
                  </div>
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${formHasCoupon ? 'bg-white text-rose-600 font-bold' : 'border border-slate-300'}`}>
                    {formHasCoupon && <i className="fas fa-check"></i>}
                  </div>
                </div>

                {/* Badge 3: Avantajlı Ürün */}
                <div 
                  onClick={() => setFormIsAdvantageous(!formIsAdvantageous)}
                  className={`border-2 rounded-2xl p-3.5 cursor-pointer transition flex items-center justify-between ${
                    formIsAdvantageous ? 'bg-purple-700 border-purple-700 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs ${formIsAdvantageous ? 'bg-purple-800 text-amber-300' : 'bg-purple-50 text-purple-600'}`}>
                      <i className="fas fa-star"></i>
                    </div>
                    <div>
                      <p className="font-black text-xs leading-snug">
                        {lang === 'ar' ? 'منتج مميز واقتصادي' : 'Avantajlı Ürün'}
                      </p>
                      <p className={`text-[11px] ${formIsAdvantageous ? 'text-purple-200' : 'text-slate-400'}`}>
                        [ ⭐⭐ AVANTAJLI ]
                      </p>
                    </div>
                  </div>
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${formIsAdvantageous ? 'bg-amber-400 text-purple-950 font-bold' : 'border border-slate-300'}`}>
                    {formIsAdvantageous && <i className="fas fa-check"></i>}
                  </div>
                </div>

                {/* Badge 4: Download Design Template (تحميل قالب التصميم لبعض المنتجات) */}
                <div 
                  onClick={() => setFormHasDesignTemplate(!formHasDesignTemplate)}
                  className={`border-2 rounded-2xl p-3.5 cursor-pointer transition flex items-center justify-between ${
                    formHasDesignTemplate ? 'bg-blue-600 border-blue-600 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs ${formHasDesignTemplate ? 'bg-blue-700 text-white' : 'bg-blue-50 text-blue-600'}`}>
                      <i className="fas fa-file-download"></i>
                    </div>
                    <div>
                      <p className="font-black text-xs leading-snug">
                        {lang === 'ar' ? 'تحميل قالب التصميم' : 'Tasarım Şablonu'}
                      </p>
                      <p className={`text-[11px] ${formHasDesignTemplate ? 'text-blue-100' : 'text-slate-400'}`}>
                        [ 📥 PDF / AI / PSD ]
                      </p>
                    </div>
                  </div>
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${formHasDesignTemplate ? 'bg-white text-blue-600 font-bold' : 'border border-slate-300'}`}>
                    {formHasDesignTemplate && <i className="fas fa-check"></i>}
                  </div>
                </div>

                {/* Badge 5: Fast Delivery (توصيل سريع) */}
                <div 
                  onClick={() => setFormFastDelivery(!formFastDelivery)}
                  className={`border-2 rounded-2xl p-3.5 cursor-pointer transition flex items-center justify-between ${
                    formFastDelivery ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs ${formFastDelivery ? 'bg-emerald-700 text-white' : 'bg-emerald-50 text-emerald-600'}`}>
                      <i className="fas fa-bolt"></i>
                    </div>
                    <div>
                      <p className="font-black text-xs leading-snug">
                        {lang === 'ar' ? 'توصيل سريع' : 'Hızlı Teslimat'}
                      </p>
                      <p className={`text-[11px] ${formFastDelivery ? 'text-emerald-100' : 'text-slate-400'}`}>
                        [ ⚡ HIZLI TESLİMAT ]
                      </p>
                    </div>
                  </div>
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${formFastDelivery ? 'bg-white text-emerald-600 font-bold' : 'border border-slate-300'}`}>
                    {formFastDelivery && <i className="fas fa-check"></i>}
                  </div>
                </div>

                {/* Badge 6: Best Seller (الأكثر مبيعاً) */}
                <div 
                  onClick={() => setFormBestSeller(!formBestSeller)}
                  className={`border-2 rounded-2xl p-3.5 cursor-pointer transition flex items-center justify-between ${
                    formBestSeller ? 'bg-amber-500 border-amber-500 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs ${formBestSeller ? 'bg-amber-600 text-white' : 'bg-amber-50 text-amber-600'}`}>
                      <i className="fas fa-fire"></i>
                    </div>
                    <div>
                      <p className="font-black text-xs leading-snug">
                        {lang === 'ar' ? 'الأكثر مبيعاً' : 'Çok Satan'}
                      </p>
                      <p className={`text-[11px] ${formBestSeller ? 'text-amber-100' : 'text-slate-400'}`}>
                        [ 🔥 EN ÇOK SATAN ]
                      </p>
                    </div>
                  </div>
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${formBestSeller ? 'bg-white text-amber-600 font-bold' : 'border border-slate-300'}`}>
                    {formBestSeller && <i className="fas fa-check"></i>}
                  </div>
                </div>

                {/* Badge 7: Local Turkish Production (إنتاج تركي 100%) */}
                <div 
                  onClick={() => setFormLocalProduction(!formLocalProduction)}
                  className={`border-2 rounded-2xl p-3.5 cursor-pointer transition flex items-center justify-between ${
                    formLocalProduction ? 'bg-red-600 border-red-600 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs ${formLocalProduction ? 'bg-red-700 text-white' : 'bg-red-50 text-red-600'}`}>
                      <i className="fas fa-flag"></i>
                    </div>
                    <div>
                      <p className="font-black text-xs leading-snug">
                        {lang === 'ar' ? 'إنتاج محلي 100%' : 'Yerli Üretim'}
                      </p>
                      <p className={`text-[11px] ${formLocalProduction ? 'text-red-100' : 'text-slate-400'}`}>
                        [ 🇹🇷 %100 YERLİ ]
                      </p>
                    </div>
                  </div>
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${formLocalProduction ? 'bg-white text-red-600 font-bold' : 'border border-slate-300'}`}>
                    {formLocalProduction && <i className="fas fa-check"></i>}
                  </div>
                </div>

                {/* Badge 8: Field Installation Service (خدمة التركيب الميداني) */}
                {(() => {
                  const effOn = resolveEffectiveFieldInstallEnabled({
                    id: editingProduct?.id || formSku,
                    sku: formSku,
                    catId: Number(formCatId),
                    nameAr: formNameAr,
                    nameTr: formNameTr,
                    subCatName: formSubCatName,
                    descAr: formDescAr,
                    ebat: formEbat,
                    unitNote: formUnitNote,
                    fieldInstallMode: formFieldInstallMode,
                  });
                  return (
                    <div
                      onClick={() =>
                        setFormFieldInstallMode((prev) =>
                          prev === 'auto' ? (effOn ? 'disabled' : 'enabled') : prev === 'enabled' ? 'disabled' : 'auto'
                        )
                      }
                      className={`border-2 rounded-2xl p-3.5 cursor-pointer transition flex items-center justify-between ${
                        effOn
                          ? 'bg-orange-600 border-orange-600 text-white shadow-sm'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs shrink-0 ${effOn ? 'bg-orange-700 text-white' : 'bg-orange-50 text-orange-600'}`}>
                          <i className="fas fa-tools"></i>
                        </div>
                        <div className="min-w-0">
                          <p className="font-black text-xs leading-snug truncate">
                            {lang === 'ar' ? 'خدمة التركيب الميداني' : 'Yerinde Montaj'}
                          </p>
                          <p className={`text-[11px] truncate ${effOn ? 'text-orange-100' : 'text-slate-400'}`}>
                            {formFieldInstallMode === 'auto'
                              ? (effOn ? (lang === 'ar' ? 'تلقائي (مفعّل)' : 'Otomatik (Açık)') : (lang === 'ar' ? 'تلقائي (ملغى)' : 'Otomatik (Kapalı)'))
                              : formFieldInstallMode === 'enabled'
                              ? (lang === 'ar' ? 'مفعّل يدوياً' : 'Manuel Açık')
                              : (lang === 'ar' ? 'ملغى يدوياً' : 'Manuel Kapalı')}
                          </p>
                        </div>
                      </div>
                      <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] shrink-0 ${effOn ? 'bg-white text-orange-600 font-bold' : 'border border-slate-300 text-slate-400'}`}>
                        {effOn ? <i className="fas fa-check"></i> : <i className="fas fa-ban"></i>}
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Optional custom URL for design template when enabled */}
              {formHasDesignTemplate && (
                <div className="mt-2.5 bg-blue-50/70 border border-blue-200 rounded-xl p-3 flex flex-col sm:flex-row items-center gap-2 text-start animate-fade-in">
                  <div className="flex items-center gap-1.5 text-blue-800 text-xs font-bold shrink-0">
                    <i className="fas fa-link text-blue-600"></i>
                    <span>{lang === 'ar' ? 'رابط تحميل القالب (اختياري):' : 'Şablon İndirme Linki (İsteğe bağlı):'}</span>
                  </div>
                  <input
                    type="url"
                    value={formDesignTemplateUrl}
                    onChange={(e) => setFormDesignTemplateUrl(e.target.value)}
                    placeholder="https://... أو اتركه فارغاً لاستخدام قوالب النظام الافتراضية"
                    className="flex-1 w-full bg-white border border-blue-300 rounded-lg px-3 py-1.5 text-xs text-slate-800 font-mono outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
              )}

              {/* Live Demo URL (demo_url) — Shows prominent "معاينة تجريبية حية (Canlı Demo)" button on product page when populated */}
              <div className="mt-3 bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 space-y-2 text-start">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-emerald-900 text-xs font-black">
                    <i className="fas fa-desktop text-emerald-600"></i>
                    <span>
                      {lang === 'ar'
                        ? 'رابط المعاينة الحية (demo_url / Canlı Demo):'
                        : 'Canlı Demo Bağlantısı (demo_url):'}
                    </span>
                  </div>
                  <span className="text-[11px] font-bold text-emerald-700">
                    {lang === 'ar'
                      ? 'عند تعبئته يظهر زر "معاينة تجريبية حية (Canlı Demo)" بارز للعميل'
                      : 'Doldurulduğunda ürün sayfasında belirgin Canlı Demo butonu görünür'}
                  </span>
                </div>
                <input
                  type="url"
                  dir="ltr"
                  value={formDemoUrl}
                  onChange={(e) => setFormDemoUrl(e.target.value)}
                  placeholder="https://demo.alaareklam.com/qr-menu"
                  className="w-full bg-white border border-emerald-300 rounded-lg px-3 py-2 text-xs text-slate-800 font-mono outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
                {formDemoUrl.trim() !== '' && !sanitizeDemoUrl(formDemoUrl) && (
                  <p className="text-[11px] font-bold text-red-600 flex items-center gap-1">
                    <i className="fas fa-exclamation-triangle"></i>
                    <span>
                      {lang === 'ar'
                        ? 'يجب أن يبدأ الرابط بـ https:// أو http:// بشكل صحيح ليتم حفظه وعرضه للعملاء.'
                        : 'Geçerli bir https:// veya http:// bağlantısı girin.'}
                    </span>
                  </p>
                )}
              </div>
            </div>

            {/* Bottom Action Bar */}
            <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-6">
              <button
                type="button"
                onClick={closeFullPageEditor}
                className="px-6 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-black transition cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء والعودة' : 'İptal'}
              </button>
              <button
                type="submit"
                className="px-8 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black shadow-md shadow-emerald-600/20 transition cursor-pointer flex items-center gap-2"
              >
                <i className="fas fa-check"></i>
                <span>{editingProduct ? (lang === 'ar' ? 'حفظ كافة التعديلات' : 'Değişiklikleri Kaydet') : (lang === 'ar' ? 'إضافة المنتج للكتالوج' : 'Ürünü Ekle')}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-start">
      {/* 👁️ Full-Viewport Customer Storefront Live View & Direct Edit Overlay (Keeps Catalog Table Mounted & Preserves Exact Scroll Offset!) */}
      {livePreviewProduct && (
        <div
          id="admin-customer-storefront-overlay"
          className="fixed inset-0 z-[9990] bg-slate-100 overflow-y-auto animate-fade-in"
          dir={lang === 'ar' ? 'rtl' : 'ltr'}
        >
          <React.Suspense
            fallback={
              <div className="p-16 text-center text-sm font-bold text-slate-500">
                {lang === 'ar' ? 'جاري تحميل صفحة المنتج كما يراها الزبون...' : 'Müşteri ürün sayfası yükleniyor...'}
              </div>
            }
          >
            <ProductPage
              product={livePreviewProduct}
              lang={lang}
              addToCart={() => {
                showToast(
                  lang === 'ar'
                    ? '🛒 تمت تجربة الإضافة للسلة بنجاح (وضع معاينة المدير)'
                    : '🛒 Sepete ekleme testi başarılı (Yönetici Önizleme)',
                  'info'
                );
              }}
              setPage={() => closeLiveCustomerPreview()}
              onOpenProductModal={(p) => {
                if (p) {
                  setLivePreviewProduct(p);
                  const overlayEl = document.getElementById('admin-customer-storefront-overlay');
                  if (overlayEl) overlayEl.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              currentUser={currentUser || ({ id: 'admin', name: 'المدير', email: '', role: 'admin', isAdmin: true } as any)}
              setCurrentUser={() => {}}
              isAdminLiveView={true}
              onCloseAdminLiveView={() => closeLiveCustomerPreview()}
              onOpenFullAdminEditor={(prod) => {
                setLivePreviewProduct(null);
                handleOpenEditor(prod);
              }}
              {...(() => {
                const navList = filteredProducts.length > 0 ? filteredProducts : products;
                const curIdx = navList.findIndex((p) => p.id === livePreviewProduct.id);
                if (curIdx === -1) return {};
                const scrollTopOverlay = () => {
                  const overlayEl = document.getElementById('admin-customer-storefront-overlay');
                  if (overlayEl) overlayEl.scrollTo({ top: 0, behavior: 'smooth' });
                };
                return {
                  adminProductPositionLabel: `${curIdx + 1} / ${navList.length}`,
                  onPrevAdminProduct: curIdx > 0 ? () => {
                    setLivePreviewProduct(navList[curIdx - 1]);
                    scrollTopOverlay();
                  } : undefined,
                  onNextAdminProduct: curIdx < navList.length - 1 ? () => {
                    setLivePreviewProduct(navList[curIdx + 1]);
                    scrollTopOverlay();
                  } : undefined,
                };
              })()}
              onAdminProductUpdated={(updatedProd) => {
                setLivePreviewProduct(updatedProd);
                setProducts((prev) => prev.map((p) => (p.id === updatedProd.id ? updatedProd : p)));
                showToast(
                  lang === 'ar'
                    ? `✅ تم حفظ تعديلات "${updatedProd.nameAr}" وتحديث السيرفر مباشرة!`
                    : `✅ "${updatedProd.nameTr}" değişiklikleri sunucuda kaydedildi!`,
                  'success'
                );
              }}
            />
          </React.Suspense>
        </div>
      )}
      {/* Top Banner & Stats Card */}
      <div className="bg-white border border-slate-200/90 rounded-3xl p-6 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 text-xl shadow-xs">
              <i className="fas fa-boxes-stacked"></i>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-black text-slate-900">
                  {lang === 'ar' ? 'إدارة المنتجات' : 'Ürün Yönetimi'}
                </h2>
                <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 text-[11px] font-black rounded-full">
                  {lang === 'ar' ? 'قائمة تفاعلية' : 'Tablo Görünümü'}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                {lang === 'ar'
                  ? `إجمالي المنتجات المعتمدة: ${safeUniqueProducts.length} منتج | مصدر البيانات: Google Sheets`
                  : `Toplam Onaylı Ürün: ${safeUniqueProducts.length} adet | Ana Kaynak: Google Sheets`}
              </p>
            </div>
          </div>

          {/* Compact Action Buttons Toolbar */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Dynamic Google Sheet URL Input (Compact) */}
            <div className="flex items-center gap-1.5 bg-emerald-50 border border-emerald-300 rounded-xl px-2 py-1 max-w-full">
              <i className="fas fa-file-spreadsheet text-emerald-600 text-xs shrink-0"></i>
              <input
                type="url"
                value={sheetsUrl}
                onChange={(e) => {
                  const val = e.target.value;
                  setSheetsUrl(val);
                  try {
                    localStorage.setItem('alaa_last_google_sheet_url', val.trim());
                  } catch (_) {}
                }}
                placeholder={lang === 'ar' ? 'رابط Google Sheets...' : 'Google Sheets linki...'}
                className="text-[11px] font-mono bg-white border border-emerald-200 rounded-lg px-2 py-1 w-32 sm:w-44 focus:outline-hidden focus:ring-1 focus:ring-emerald-500 text-slate-800"
                title={lang === 'ar' ? 'رابط جدول Google Sheets الخاص بك للمزامنة' : 'Eşitleme için Google Sheets linkiniz'}
              />
              {sheetsUrl.trim() && (
                <a
                  href={sheetsUrl.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1 text-emerald-700 hover:text-emerald-900 transition shrink-0"
                  title={lang === 'ar' ? 'فتح الجدول في علامة تبويب جديدة' : 'Tabloyu yeni sekmede aç'}
                >
                  <i className="fas fa-external-link-alt text-xs"></i>
                </a>
              )}
            </div>

            {/* Export to Desktop (Excel XLSX) - Compact Icon */}
            <button
              type="button"
              onClick={handleExportXlsx}
              className="w-9 h-9 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition flex items-center justify-center cursor-pointer border border-slate-200 shrink-0"
              title={lang === 'ar' ? 'تصدير XLSX (Excel)' : 'Excel (.xlsx) İndir'}
              aria-label={lang === 'ar' ? 'تصدير XLSX' : 'Excel İndir'}
            >
              <i className="fas fa-file-excel text-emerald-600 text-sm"></i>
            </button>

            {/* Google Sheets Sync Button - Compact Icon */}
            <button
              type="button"
              onClick={handleSyncWithGoogleSheets}
              disabled={isSyncingSheets}
              className="w-9 h-9 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl transition flex items-center justify-center cursor-pointer shadow-xs shrink-0"
              title={lang === 'ar' ? 'مزامنة من Google Sheets' : 'Google Sheets Eşitle'}
              aria-label={lang === 'ar' ? 'مزامنة من Google Sheets' : 'Google Sheets Eşitle'}
            >
              <i className={`fas fa-sync-alt text-sm ${isSyncingSheets ? 'fa-spin text-amber-400' : 'text-amber-400'}`}></i>
            </button>

            {/* Advanced Excel & Webhook Modal Button - Compact Icon */}
            <button
              type="button"
              onClick={onOpenExcelSyncModal}
              className="w-9 h-9 bg-amber-500 hover:bg-amber-600 text-white rounded-xl transition flex items-center justify-center cursor-pointer shadow-xs shadow-amber-500/20 shrink-0"
              title={lang === 'ar' ? 'خيارات متقدمة & Webhook' : 'Gelişmiş & Webhook Ayarları'}
              aria-label={lang === 'ar' ? 'خيارات متقدمة & Webhook' : 'Gelişmiş & Webhook'}
            >
              <i className="fas fa-gear text-sm text-white"></i>
            </button>

            {/* 🌐 AI Catalog Translator & Proofreader Button - Compact Icon */}
            <button
              type="button"
              onClick={handleBatchLocalizeCatalog}
              disabled={isBatchLocalizingCatalog}
              className="relative w-9 h-9 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl transition flex items-center justify-center cursor-pointer shadow-xs shadow-indigo-600/20 shrink-0"
              title={
                isBatchLocalizingCatalog && catalogLocalizeProgress
                  ? (lang === 'ar'
                      ? `جاري الترجمة والتدقيق (${catalogLocalizeProgress.done}/${catalogLocalizeProgress.total})...`
                      : `Çevriliyor (${catalogLocalizeProgress.done}/${catalogLocalizeProgress.total})...`)
                  : lang === 'ar'
                  ? 'المترجم والمصحح الذكي للكتالوج'
                  : 'Akıllı Katalog Çevirmeni & İmla Düzeltici'
              }
              aria-label={lang === 'ar' ? 'المترجم والمصحح' : 'Çevirmen & İmla'}
            >
              <i className={`fas ${isBatchLocalizingCatalog ? 'fa-spinner fa-spin' : 'fa-language'} text-sm text-indigo-50`}></i>
              {!isBatchLocalizingCatalog && (selectedProductIds.size > 0 || catalogProductsNeedingLocalization.length > 0) && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black flex items-center justify-center shadow-xs">
                  {selectedProductIds.size > 0 ? selectedProductIds.size : catalogProductsNeedingLocalization.length}
                </span>
              )}
            </button>

            {/* Delete Selected Batch Button - Compact */}
            {selectedProductIds.size > 0 && (
              <button
                type="button"
                onClick={handleBatchDeleteSelected}
                disabled={isBatchDeleting}
                className="px-2.5 h-9 bg-rose-600 hover:bg-rose-700 active:scale-95 text-white rounded-xl text-xs font-black transition flex items-center gap-1.5 shadow-md shadow-rose-600/30 cursor-pointer disabled:opacity-50 shrink-0"
                title={lang === 'ar' ? `حذف المنتجات المحددة (${selectedProductIds.size})` : `Seçilenleri Sil (${selectedProductIds.size})`}
              >
                <i className={`fas ${isBatchDeleting ? 'fa-spinner fa-spin' : 'fa-trash-alt'} text-xs`}></i>
                <span className="font-mono">{selectedProductIds.size}</span>
              </button>
            )}

            {/* 📝 Simplified Content Manager Input Trigger Button - Compact Icon */}
            <button
              type="button"
              onClick={() => setIsSimplifiedContentManagerOpen(true)}
              className="w-9 h-9 bg-gradient-to-r from-indigo-900 via-slate-900 to-indigo-950 hover:from-indigo-800 hover:to-slate-800 text-white rounded-xl transition flex items-center justify-center shadow-sm border border-indigo-700/40 cursor-pointer shrink-0"
              title={lang === 'ar' ? 'واجهة إدخال مدير المحتوى (إدخال سريع ⚡)' : 'Hızlı Ürün Girişi ⚡'}
              aria-label={lang === 'ar' ? 'إدخال سريع' : 'Hızlı Giriş'}
            >
              <i className="fas fa-bolt text-sm text-amber-400"></i>
            </button>

            {/* Add New Product Button - Compact "+" Icon Only */}
            <button
              type="button"
              onClick={() => handleOpenEditor()}
              className="w-9 h-9 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl transition flex items-center justify-center shadow-sm shadow-emerald-600/20 cursor-pointer shrink-0"
              title={lang === 'ar' ? 'إضافة منتج جديد' : 'Yeni Ürün Ekle'}
              aria-label={lang === 'ar' ? 'إضافة منتج جديد' : 'Yeni Ürün Ekle'}
            >
              <i className="fas fa-plus text-base font-black"></i>
            </button>
          </div>
        </div>

        {/* Quick KPI Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 bg-slate-50 border border-slate-100 rounded-2xl">
            <span className="text-[10px] text-slate-400 font-bold block">
              {lang === 'ar' ? 'المنتجات الرئيسية (إجمالي الأصناف)' : 'Ana Ürünler (Toplam Çeşit)'}
            </span>
            <div className="flex items-baseline gap-1.5 mt-0.5">
              <span className="text-base font-black text-slate-800 font-mono">{catalogAuditStats.mainCount}</span>
              {catalogAuditStats.variantsCount > 0 && (
                <span className="text-[11px] font-black text-emerald-700 bg-emerald-100/80 px-1.5 py-0.5 rounded-md font-mono">
                  {lang === 'ar' ? `الإجمالي ${catalogAuditStats.totalSkus}` : `Toplam ${catalogAuditStats.totalSkus}`}
                </span>
              )}
            </div>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-100 rounded-2xl">
            <span className="text-[10px] text-slate-400 font-bold block">{lang === 'ar' ? 'الأقسام والمجلدات' : 'Kategori Sayısı'}</span>
            <span className="text-base font-black text-slate-800 font-mono">{CATEGORIES.length}</span>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-100 rounded-2xl">
            <span className="text-[10px] text-slate-400 font-bold block">{lang === 'ar' ? 'الخيارات والمتغيرات' : 'Toplam Varyant'}</span>
            <span className="text-base font-black text-indigo-600 font-mono">
              {catalogAuditStats.variantsCount}
            </span>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-100 rounded-2xl">
            <span className="text-[10px] text-slate-400 font-bold block">{lang === 'ar' ? 'المطابق للبحث الحالي' : 'Filtrelenen'}</span>
            <span className="text-base font-black text-emerald-600 font-mono">{filteredProducts.length}</span>
          </div>
        </div>

        {/* Live Catalog Count & Price Health Explanation Bar */}
        {catalogAuditStats.mainCount > 0 && (
          <div
            className={`rounded-2xl px-4 py-3 border flex flex-col gap-3 text-start ${
              catalogAuditStats.totalZeroPrice === 0
                ? 'bg-emerald-50/75 border-emerald-200/90 text-emerald-950'
                : 'bg-amber-50/85 border-amber-200/90 text-amber-950'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                    catalogAuditStats.totalZeroPrice === 0
                      ? 'bg-emerald-600 text-white'
                      : 'bg-amber-500 text-white'
                  }`}
                >
                  <i className={`fas ${catalogAuditStats.totalZeroPrice === 0 ? 'fa-shield-check' : 'fa-triangle-exclamation'} text-xs`}></i>
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-black flex flex-wrap items-center gap-1.5">
                    <span>
                      {lang === 'ar'
                        ? `فحص المنتجات وتوضيح رقم ${catalogAuditStats.mainCount}:`
                        : `Ürün Denetimi (${catalogAuditStats.mainCount} Ana Ürün):`}
                    </span>
                    <span className="font-mono bg-white/80 px-2 py-0.5 rounded-lg border border-emerald-200/80 text-emerald-800 text-[11px]">
                      {catalogAuditStats.mainCount} + {catalogAuditStats.variantsCount} = {catalogAuditStats.totalSkus}
                    </span>
                  </div>
                  <p className="text-[11px] font-medium mt-0.5 leading-relaxed opacity-90">
                    {lang === 'ar'
                      ? catalogAuditStats.totalZeroPrice === 0
                        ? `جميع أصنافك الـ ${catalogAuditStats.totalSkus} محفوظة بالكامل بدون أي نقص أو خطأ في الأسعار${catalogAuditStats.freeTrialCount > 0 ? ` (بما في ذلك ${catalogAuditStats.freeTrialCount} باقات تجربة مجانية 0 ليرة مفعّلة بشكل نظامي)` : ' (لا يوجد أي منتج بسعر 0)'}. الرقم ${catalogAuditStats.mainCount} هو عدد المنتجات الرئيسية فقط وبداخلها ${catalogAuditStats.variantsCount} متغيرات.`
                        : `الرقم ${catalogAuditStats.mainCount} هو عدد المنتجات الرئيسية وبداخلها ${catalogAuditStats.variantsCount} متغيرات (الإجمالي ${catalogAuditStats.totalSkus} صنفاً). تنبيه: يوجد ${catalogAuditStats.totalZeroPrice} صنف بسعر 0 بحاجة للمراجعة.`
                      : catalogAuditStats.totalZeroPrice === 0
                        ? `Toplam ${catalogAuditStats.totalSkus} çeşidin tamamı eksiksiz ve hatasız kayıtlıdır${catalogAuditStats.freeTrialCount > 0 ? ` (${catalogAuditStats.freeTrialCount} adet ücretsiz deneme paketi hariç)` : ''} (${catalogAuditStats.mainCount} ana ürün + ${catalogAuditStats.variantsCount} varyant).`
                        : `${catalogAuditStats.mainCount} ana ürün ve ${catalogAuditStats.variantsCount} varyant (toplam ${catalogAuditStats.totalSkus}). Uyarı: ${catalogAuditStats.totalZeroPrice} kalemde fiyat 0 TL.`}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {catalogAuditStats.totalZeroPrice > 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowZeroPriceList((prev) => !prev)}
                      className="text-[11px] font-black px-3 py-1.5 rounded-xl border bg-white hover:bg-amber-100/70 text-amber-900 border-amber-300 transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                    >
                      <i className={`fas ${showZeroPriceList ? 'fa-eye-slash' : 'fa-eye'} text-amber-600`}></i>
                      <span>
                        {lang === 'ar'
                          ? showZeroPriceList
                            ? 'إخفاء القائمة'
                            : `كشف الـ ${catalogAuditStats.totalZeroPrice} أصناف (سعر 0)`
                          : showZeroPriceList
                            ? 'Listeyi Gizle'
                            : `${catalogAuditStats.totalZeroPrice} Sıfır Fiyatlıyı Göster`}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const next = !filterZeroPriceOnly;
                        setFilterZeroPriceOnly(next);
                        if (next) {
                          setSelectedCategoryFilter('all');
                          setSearchQuery('');
                        }
                      }}
                      className={`text-[11px] font-black px-3 py-1.5 rounded-xl border font-mono transition flex items-center gap-1.5 cursor-pointer shadow-2xs ${
                        filterZeroPriceOnly
                          ? 'bg-amber-600 text-white border-amber-700'
                          : 'bg-white text-amber-800 border-amber-300 hover:bg-amber-100/60'
                      }`}
                      title={lang === 'ar' ? 'فلترة الجدول لعرض المنتجات التي بسعر 0 فقط' : 'Tabloda sadece 0 fiyatlı ürünleri filtrele'}
                    >
                      <i className={`fas ${filterZeroPriceOnly ? 'fa-times-circle' : 'fa-filter'}`}></i>
                      <span>
                        {lang === 'ar'
                          ? filterZeroPriceOnly
                            ? 'إلغاء فلتر (سعر 0)'
                            : `⚠️ فلترة الجدول (${catalogAuditStats.totalZeroPrice} بسعر 0)`
                          : filterZeroPriceOnly
                            ? 'Filtreyi Kaldır'
                            : `⚠️ Tabloda Filtrele (${catalogAuditStats.totalZeroPrice})`}
                      </span>
                    </button>
                  </>
                ) : (
                  <span className="text-[11px] font-black px-2.5 py-1 rounded-xl border font-mono bg-white text-emerald-700 border-emerald-200">
                    {lang === 'ar' ? '✓ 0 أخطاء أسعار' : '✓ 0 Fiyat Hatası'}
                  </span>
                )}
              </div>
            </div>

            {/* Expandable Panel listing the exact zero-price products/variants with one-click Edit */}
            {showZeroPriceList && catalogAuditStats.zeroPriceItems.length > 0 && (
              <div className="pt-2.5 border-t border-amber-200/80 space-y-2">
                <div className="text-[11px] font-black text-amber-900 flex items-center justify-between">
                  <span>
                    {lang === 'ar'
                      ? `قائمة الأصناف التي سعرها 0 ليرة (${catalogAuditStats.zeroPriceItems.length}):`
                      : `Fiyatı 0 TL Olan Kalemler (${catalogAuditStats.zeroPriceItems.length}):`}
                  </span>
                  <span className="text-[10px] font-semibold text-amber-700">
                    {lang === 'ar' ? 'اضغط على أي صنف لفتحه وتعديل سعره مباشرة' : 'Fiyatı düzenlemek için ürüne tıklayın'}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  {catalogAuditStats.zeroPriceItems.map((item, idx) => (
                    <div
                      key={`${item.product.id}-${item.variantId || idx}`}
                      className="p-2.5 rounded-xl bg-white border border-amber-200/90 flex items-center justify-between gap-2 shadow-2xs hover:border-amber-400 transition"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] font-black px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                            {item.isVariant ? item.variantId : item.product.id}
                          </span>
                          <span className="text-[10px] font-bold text-slate-400 truncate">
                            {item.isVariant ? `(${lang === 'ar' ? 'متغير داخل' : 'Varyant:'} ${item.product.id})` : ''}
                          </span>
                        </div>
                        <div className="text-xs font-black text-slate-800 truncate mt-1" title={lang === 'ar' ? (item.variantNameAr || item.product.nameAr) : (item.variantNameTr || item.product.nameTr)}>
                          {lang === 'ar'
                            ? item.isVariant
                              ? `${item.variantNameAr || item.variantId} — ${item.product.nameAr}`
                              : item.product.nameAr
                            : item.isVariant
                              ? `${item.variantNameTr || item.variantId} — ${item.product.nameTr}`
                              : item.product.nameTr}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenEditor(item.product)}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-black shrink-0 flex items-center gap-1 cursor-pointer transition"
                      >
                        <i className="fas fa-pen text-[10px]"></i>
                        <span>{lang === 'ar' ? 'تعديل' : 'Düzenle'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Navigation Tabs + Display Mode & AI Tools — Single Balanced Row */}
        <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-200/80 overflow-x-auto pb-0.5">
          <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg border border-slate-200/80 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveViewMode('catalog');
                if (setSubView) setSubView('catalog');
              }}
              className={`flex items-center gap-1.5 px-2.5 h-8 rounded-md text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                activeViewMode === 'catalog'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <i className="fas fa-book-open text-emerald-600 text-[10px]"></i>
              <span>{lang === 'ar' ? 'الكتالوج والأسعار' : 'Ürün Kataloğu'}</span>
              <span className={`text-[10px] font-mono tabular-nums ${activeViewMode === 'catalog' ? 'text-emerald-700 font-extrabold' : 'text-slate-400'}`}>
                {totalVariantsCount > 0
                  ? `${safeUniqueProducts.length}/${safeUniqueProducts.length + totalVariantsCount}`
                  : safeUniqueProducts.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveViewMode('financial');
                if (setSubView) setSubView('financial');
              }}
              className={`flex items-center gap-1.5 px-2.5 h-8 rounded-md text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                activeViewMode === 'financial'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <i className={`fas fa-chart-line text-[10px] ${activeViewMode === 'financial' ? 'text-white' : 'text-emerald-600'}`}></i>
              <span>{lang === 'ar' ? 'المالي والمطابع' : 'Maliyet & Matbaalar'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveViewMode('categories');
                if (setSubView) setSubView('categories');
              }}
              className={`flex items-center gap-1.5 px-2.5 h-8 rounded-md text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                activeViewMode === 'categories'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <i className="fas fa-tags text-emerald-600 text-[10px]"></i>
              <span>{lang === 'ar' ? 'الأقسام' : 'Bölümler'}</span>
              <span className={`text-[10px] font-mono tabular-nums ${activeViewMode === 'categories' ? 'text-emerald-700 font-extrabold' : 'text-slate-400'}`}>
                {CATEGORIES.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveViewMode('bundles');
                if (setSubView) setSubView('bundles');
              }}
              className={`flex items-center gap-1.5 px-2.5 h-8 rounded-md text-[11px] font-bold transition cursor-pointer whitespace-nowrap ${
                activeViewMode === 'bundles'
                  ? 'bg-orange-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <i className={`fas fa-layer-group text-[10px] ${activeViewMode === 'bundles' ? 'text-white' : 'text-orange-600'}`}></i>
              <span>{lang === 'ar' ? 'باقات ومجموعات' : 'Özel Paketler'}</span>
            </button>
          </div>

          {/* 2-Mode Catalog Display Switcher + AI Advisors */}
          {activeViewMode === 'catalog' && (
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="inline-flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg border border-slate-200/80">
                <button
                  type="button"
                  onClick={() => handleChangeCatalogDisplayMode('cards')}
                  className={`px-2 h-8 rounded-md text-[11px] font-bold transition flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    catalogDisplayMode === 'cards'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <i className="fas fa-list-ul text-slate-500 text-[10px]"></i>
                  <span>{lang === 'ar' ? 'أساسي' : 'Standart'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeCatalogDisplayMode('excel')}
                  className={`px-2 h-8 rounded-md text-[11px] font-bold transition flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    catalogDisplayMode === 'excel'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-emerald-700 hover:bg-emerald-50'
                  }`}
                >
                  <i className={`fas fa-table-cells text-[10px] ${catalogDisplayMode === 'excel' ? 'text-white' : 'text-emerald-600'}`}></i>
                  <span>{lang === 'ar' ? 'الإكسل' : 'Excel'}</span>
                </button>
              </div>

              <span className="w-px h-5 bg-slate-200 shrink-0" aria-hidden="true"></span>

              <button
                type="button"
                onClick={() => setIsBadgesAdvisorOpen(true)}
                className="h-9 px-2.5 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition shadow-2xs"
                title={lang === 'ar' ? 'يحلل المستشار الذكي منتجاتك ويقترح الشارات الترويجية الموحّدة مع معاينة حية' : 'AI Promosyon Rozeti Danışmanı'}
              >
                <i className="fas fa-wand-magic-sparkles text-amber-100 text-[10px]"></i>
                <span>{lang === 'ar' ? 'مستشار الشارات' : 'AI Rozetler'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsCatalogPromptStudioOpen(true)}
                className="h-9 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition shadow-2xs"
                title={lang === 'ar' ? 'محادثة مباشرة مع مستشار الكتالوج للتشاور وتعديل وإضافة المنتجات بالبرومبت' : 'AI Katalog Danışmanı ile Sohbet'}
              >
                <i className="fas fa-comments text-amber-400 text-[10px]"></i>
                <span>{lang === 'ar' ? 'مصلّح بالبرومبت' : 'AI Katalog'}</span>
              </button>
            </div>
          )}
        </div>

        {selectedCategoryFilter !== 'all' && (
          <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg text-xs">
            <span className="text-emerald-800 font-bold">
              {lang === 'ar' ? 'القسم المفلتر حالياً:' : 'Filtrelenen:'} {CATEGORIES.find(c => String(c.id) === selectedCategoryFilter)?.nameAr || selectedCategoryFilter}
            </span>
            <button
              type="button"
              onClick={() => setSelectedCategoryFilter('all')}
              className="text-emerald-700 hover:text-emerald-900 font-bold text-xs underline cursor-pointer"
            >
              {lang === 'ar' ? 'إلغاء التصفية' : 'Temizle'}
            </button>
          </div>
        )}

        {/* Search + Filter Grid (Full-width search, zero crushed inputs or orphan wrapped filters) */}
        <div className="space-y-2.5 pt-2.5 border-t border-slate-100">
          {/* Row 1: Full-width Search Input + Expand/Collapse Button */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <i className="fas fa-search absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none"></i>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={lang === 'ar' ? 'بحث فوري باسم المنتج، كود SKU، الخامة، أو الكلمات المفتاحية...' : 'Ürün adı, SKU veya materyal ile anında ara...'}
                className="w-full h-10 ps-10 pe-9 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 placeholder:text-slate-400 focus:outline-hidden focus:bg-white focus:border-emerald-500 transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs cursor-pointer"
                >
                  <i className="fas fa-times"></i>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={toggleAllCategories}
              className="h-10 px-4 shrink-0 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-lg text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              title={isAllCollapsed ? (lang === 'ar' ? 'فتح جميع المجلدات' : 'Tümünü Aç') : (lang === 'ar' ? 'طي جميع المجلدات' : 'Tümünü Daralt')}
            >
              <i className={`fas ${isAllCollapsed ? 'fa-folder-open text-amber-500' : 'fa-folder text-slate-400'} text-xs`}></i>
              <span>{isAllCollapsed ? (lang === 'ar' ? 'فتح الكل' : 'Genişlet') : (lang === 'ar' ? 'طي الكل' : 'Daralt')}</span>
            </button>
          </div>

          {/* Row 2: Balanced 5-Column Filter Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {/* Category Filter Grouped by 7 Official Umbrellas */}
            <div className="relative min-w-0">
              <select
                value={selectedCategoryFilter}
                onChange={(e) => setSelectedCategoryFilter(e.target.value)}
                className="w-full h-9 ps-3 pe-8 bg-slate-50 hover:bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 truncate focus:outline-hidden focus:bg-white focus:border-emerald-500 transition cursor-pointer"
              >
                <option value="all">{lang === 'ar' ? `كل المظلات والأقسام (${CATEGORIES.length})` : `Tüm Bölümler (${CATEGORIES.length})`}</option>
                {OFFICIAL_UMBRELLAS.map(umb => (
                  <optgroup key={umb.id} label={lang === 'ar' ? umb.nameAr : umb.nameTr}>
                    {CATEGORIES.filter(c => umb.catIds.includes(c.id)).map(c => (
                      <option key={c.id} value={String(c.id)}>
                        {lang === 'ar' ? c.nameAr : c.nameTr}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <i className="fas fa-chevron-down text-[10px] text-slate-400 absolute end-2.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            </div>

            {/* Product Type Filter */}
            <div className="relative min-w-0">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as any)}
                className="w-full h-9 ps-3 pe-8 bg-slate-50 hover:bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 truncate focus:outline-hidden focus:bg-white focus:border-emerald-500 transition cursor-pointer"
              >
                <option value="all">{lang === 'ar' ? 'كل الأنواع' : 'Tüm Tipler'}</option>
                <option value="has_variants">{lang === 'ar' ? 'منتجات بها خيارات ومقاسات' : 'Varyantlı Ürünler'}</option>
                <option value="parent">{lang === 'ar' ? 'منتج أب رئيسي' : 'Ana Ürün'}</option>
                <option value="single">{lang === 'ar' ? 'منتج مفرد' : 'Tekil Ürün'}</option>
              </select>
              <i className="fas fa-chevron-down text-[10px] text-slate-400 absolute end-2.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            </div>

            {/* Stock / Availability Filter */}
            <div className="relative min-w-0">
              <select
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value as any)}
                className="w-full h-9 ps-3 pe-8 bg-slate-50 hover:bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 truncate focus:outline-hidden focus:bg-white focus:border-emerald-500 transition cursor-pointer"
              >
                <option value="all">{lang === 'ar' ? 'كل حالات التوفر' : 'Tüm Durumlar'}</option>
                <option value="in_stock">{lang === 'ar' ? 'متوفر / طباعة حسب الطلب' : 'Baskı / Stokta Var'}</option>
                <option value="low_stock">{lang === 'ar' ? 'كمية محدودة' : 'Sınırlı Stok'}</option>
                <option value="out_of_stock">{lang === 'ar' ? 'متوقف مؤقتاً' : 'Durduruldu'}</option>
              </select>
              <i className="fas fa-chevron-down text-[10px] text-slate-400 absolute end-2.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            </div>

            {/* Data Completeness Guard Filter */}
            <div className="relative min-w-0">
              <select
                value={filterCompleteness}
                onChange={(e) => setFilterCompleteness(e.target.value as any)}
                className="w-full h-9 ps-3 pe-8 bg-slate-50 hover:bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 truncate focus:outline-hidden focus:bg-white focus:border-emerald-500 transition cursor-pointer"
              >
                <option value="all">{lang === 'ar' ? 'اكتمال البيانات (الكل)' : 'Veri Tamlığı (Tümü)'}</option>
                <option value="incomplete">{lang === 'ar' ? 'بيانات ناقصة فقط' : 'Sadece Eksik Veriler'}</option>
                <option value="complete">{lang === 'ar' ? 'بيانات مكتملة بالكامل' : 'Tamamlanmış Ürünler'}</option>
              </select>
              <i className="fas fa-chevron-down text-[10px] text-slate-400 absolute end-2.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            </div>

            {/* Supplier Filter */}
            <div className="relative min-w-0">
              <select
                value={supplierFilter}
                onChange={(e) => setSupplierFilter(e.target.value as any)}
                className={`w-full h-9 ps-3 pe-8 border rounded-lg text-xs font-bold truncate focus:outline-hidden transition cursor-pointer ${
                  supplierFilter === 'no_supplier'
                    ? 'bg-rose-50 border-rose-300 text-rose-800'
                    : supplierFilter === 'has_supplier'
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-slate-50 hover:bg-white border-slate-200 text-slate-700 focus:bg-white focus:border-emerald-500'
                }`}
                title={lang === 'ar' ? 'تصفية المنتجات حسب وجود مورد أو كود/رابط مورد' : 'Tedarikçisiz ürünleri filtrele'}
              >
                <option value="all">{lang === 'ar' ? 'كل الموردين' : 'Tüm Tedarikçiler'}</option>
                <option value="no_supplier">
                  {lang === 'ar' ? `بدون مورد (${noSupplierCount})` : `Tedarikçisiz (${noSupplierCount})`}
                </option>
                <option value="has_supplier">{lang === 'ar' ? 'لها مورد محدد' : 'Tedarikçisi Var'}</option>
              </select>
              <i className="fas fa-chevron-down text-[10px] text-slate-400 absolute end-2.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
            </div>
          </div>
        </div>

        {/* Smart Advisor Banner: Auto-Organize Misclassified Published Products in 1 Click */}
        {misclassifiedCategoryItems.length > 0 && (
          <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-start shadow-2xs">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                <i className="fas fa-sitemap text-xs"></i>
              </div>
              <div className="min-w-0">
                <div className="text-xs font-black text-amber-950">
                  {lang === 'ar'
                    ? `توصية المستشار: يوجد ${misclassifiedCategoryItems.length} منتجاً يمكن تنظيمها في أقسامها الصحيحة تلقائياً`
                    : `Akıllı Öneri: ${misclassifiedCategoryItems.length} ürün doğru kategorilere taşınabilir`}
                </div>
                <p className="text-[11px] text-amber-800/90 font-medium mt-0.5">
                  {misclassifiedBreakdownText || (lang === 'ar'
                    ? 'مثل نقل منتجات «اللوحات الداخلية» إلى قسم «لوغو وديكور داخلي»، و«اللوحات العقارية» إلى قسمها المستقل «اللوحات العقارية»، والمغناطيس الإعلاني إلى «طباعة الألواح الصلبة».'
                    : 'İç mekan tabelaları, emlak tabelaları ve reklam magnetleri doğru ana kategorilere otomatik taşınır.')}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isAutoOrganizingCats}
              onClick={handleAutoOrganizeCategories}
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-black shadow-xs transition flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <i className={`fas ${isAutoOrganizingCats ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`}></i>
              <span>
                {isAutoOrganizingCats
                  ? (lang === 'ar' ? 'جاري التنظيم...' : 'Düzenleniyor...')
                  : (lang === 'ar'
                    ? `تنظيم ونقل الـ ${misclassifiedCategoryItems.length} منتجاً الآن`
                    : `${misclassifiedCategoryItems.length} Ürünü Şimdi Düzenle`)}
              </span>
            </button>
          </div>
        )}

        {/* Batch Selection Banner */}
        {selectedProductIds.size > 0 && (
          <div className="bg-rose-50 border-2 border-rose-200/90 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 animate-fade-in text-start shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center font-black shadow-xs shrink-0">
                <i className="fas fa-check-double text-sm"></i>
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-slate-900 text-xs sm:text-sm">
                    {lang === 'ar' ? `تم تحديد (${selectedProductIds.size}) منتج` : `(${selectedProductIds.size}) Ürün Seçildi`}
                  </span>
                  <span className="bg-rose-100 text-rose-800 text-[10px] font-black px-2 py-0.5 rounded-full border border-rose-200">
                    {lang === 'ar' ? 'جاهز للحذف' : 'Toplu Silme'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 font-medium">
                  {lang === 'ar' ? 'انقر على "حذف المحدد" لمسح كافة المنتجات المحددة بخانة الاختيار دفعة واحدة' : 'Seçili tüm ürünleri silmek için "Seçilenleri Sil" butonuna tıklayın'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  const allFilteredIds = filteredProducts.map(p => p.id);
                  const isAllFilteredSelected = allFilteredIds.length > 0 && allFilteredIds.every(id => selectedProductIds.has(id));
                  if (isAllFilteredSelected) {
                    clearSelectedProducts();
                  } else {
                    setSelectedProductIds(new Set(allFilteredIds));
                  }
                }}
                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-black text-xs rounded-xl transition cursor-pointer"
              >
                {filteredProducts.length > 0 && filteredProducts.every(p => selectedProductIds.has(p.id))
                  ? (lang === 'ar' ? 'إلغاء تحديد الكل' : 'Seçimi Kaldır')
                  : (lang === 'ar' ? `تحديد الكل المعروض (${filteredProducts.length})` : `Tümünü Seç (${filteredProducts.length})`)}
              </button>

              <button
                type="button"
                onClick={clearSelectedProducts}
                className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs rounded-xl transition cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء التحديد' : 'Temizle'}
              </button>

              <button
                type="button"
                onClick={handleBatchDeleteSelected}
                disabled={isBatchDeleting}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs rounded-xl shadow-md transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <i className={`fas ${isBatchDeleting ? 'fa-spinner fa-spin' : 'fa-trash-alt'} text-xs`}></i>
                <span>{lang === 'ar' ? `حذف المحدد (${selectedProductIds.size}) 🗑️` : `Seçilenleri Sil (${selectedProductIds.size})`}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Curated Bundles Manager View */}
      {activeViewMode === 'bundles' ? (
        <React.Suspense fallback={<div className="p-8 text-center text-sm font-bold text-slate-500">{lang === 'ar' ? 'جاري تحميل إدارة الباقات...' : 'Paketler yükleniyor...'}</div>}>
          <AdminCuratedBundlesManager
            lang={lang}
            products={products}
            showToast={showToast}
          />
        </React.Suspense>
      ) : (activeViewMode === 'categories' || subView === 'categories') ? (
        <div className="space-y-6 animate-fade-in">
          {/* Header Banner for Categories Hub */}
          <div className="bg-gradient-to-r from-emerald-900 to-teal-950 text-white rounded-3xl p-6 sm:p-7 border border-emerald-800/80 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-black">
                <i className="fas fa-sitemap"></i>
                <span>{lang === 'ar' ? `شجرة المظلات الثمانية المعتمدة (${CATEGORIES.length} قسماً فرعياً)` : `${OFFICIAL_UMBRELLAS.length} Ana Kategori & ${CATEGORIES.length} Alt Bölüm`}</span>
              </div>
              <h2 className="text-xl font-black text-white">
                {lang === 'ar' ? 'إدارة المظلات الثمانية والأقسام الفرعية المعتمدة' : 'Tüm Ana Kategorileri ve Alt Bölümleri Yönet'}
              </h2>
              <p className="text-xs text-emerald-200/80 max-w-xl">
                {lang === 'ar'
                  ? `مقسمة وفق دستور المتجر الرسمي إلى ${OFFICIAL_UMBRELLAS.length} مظلات رئيسية تضم ${CATEGORIES.length} قسماً فرعياً مطابقاً لعمود (القسم الفرعي) في ملفات Excel/TSV.`
                  : `Mağazanın ${OFFICIAL_UMBRELLAS.length} ana şemsiye kategorisi ve Excel/TSV dosyalarındaki ${CATEGORIES.length} alt bölümü.`}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveViewMode('catalog');
                  if (setSubView) setSubView('catalog');
                }}
                className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-black transition border border-white/20 flex items-center gap-2 cursor-pointer"
              >
                <i className="fas fa-book-open"></i>
                <span>{lang === 'ar' ? 'الذهاب للكتالوج الشامل' : 'Kataloğa Dön'}</span>
              </button>
            </div>
          </div>

          {/* 7 Official Umbrellas & their 41 Sub-Categories */}
          <div className="space-y-8">
            {OFFICIAL_UMBRELLAS.map((umb) => {
              const umbrellaCategories = CATEGORIES.filter(c => umb.catIds.includes(c.id));
              const umbrellaProdCount = umbrellaCategories.reduce((sum, c) => sum + (categoryCounts[c.id] || 0), 0);

              return (
                <div key={umb.id} className="bg-slate-50/90 border border-slate-200/90 rounded-3xl p-5 sm:p-6 space-y-4 shadow-xs">
                  {/* Umbrella Master Header */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                    <div className="flex items-center gap-3.5 text-start">
                      <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center text-lg shadow-sm shrink-0">
                        <i className={`fas ${umb.icon}`}></i>
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base sm:text-lg font-black text-slate-900">
                            {lang === 'ar' ? umb.nameAr : umb.nameTr}
                          </h3>
                          <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 text-[11px] font-black rounded-full">
                            {lang === 'ar' ? `${umbrellaCategories.length} أقسام فرعية` : `${umbrellaCategories.length} Alt Bölüm`}
                          </span>
                        </div>
                        <p className="text-xs font-bold text-slate-500 mt-0.5">
                          {lang === 'ar' ? umb.nameTr : umb.nameAr}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-start sm:self-center">
                      <span className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs font-black text-slate-700 font-mono">
                        {lang === 'ar' ? `إجمالي المنتجات: ${umbrellaProdCount}` : `Toplam Ürün: ${umbrellaProdCount}`}
                      </span>
                    </div>
                  </div>

                  {/* Sub-Categories Grid inside this Umbrella */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                    {umbrellaCategories.map(category => {
                      const prodCount = categoryCounts[category.id] || 0;
                      const isExpanded = expandedCatId === category.id;
                      const catProds = products.filter(p => p.catId === category.id);

                      return (
                        <div 
                          key={category.id}
                          className={`bg-white border rounded-2xl p-4 shadow-2xs transition-all flex flex-col justify-between group space-y-3.5 text-start relative overflow-hidden ${
                            isExpanded ? 'border-emerald-500 ring-2 ring-emerald-500/20 shadow-md' : 'border-slate-200 hover:border-emerald-400'
                          }`}
                        >
                          <div className="flex items-start justify-between">
                            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 text-base shadow-2xs group-hover:bg-emerald-600 group-hover:text-white transition-all">
                              <i className={`fas ${category.icon || 'fa-folder'}`}></i>
                            </div>
                            <span className="px-2 py-0.5 bg-slate-100 text-slate-600 text-[10px] font-black rounded-full font-mono">
                              #{category.id}
                            </span>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-start justify-between gap-1">
                              <h4 className="text-xs sm:text-sm font-black text-slate-900 leading-snug group-hover:text-emerald-700 transition-colors">
                                {lang === 'ar' ? category.nameAr : category.nameTr}
                              </h4>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenCategoryEditor(category);
                                }}
                                className="p-1 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition cursor-pointer shrink-0"
                                title={lang === 'ar' ? 'تعديل اسم القسم الفرعي ✏️' : 'Alt Bölüm Adını Düzenle'}
                              >
                                <i className="fas fa-pen text-[10px]"></i>
                              </button>
                            </div>
                            <p className="text-[10px] text-slate-400 font-bold truncate">
                              {lang === 'ar' ? category.nameTr : category.nameAr}
                            </p>
                            <p className="text-[11px] text-emerald-700 font-black pt-0.5">
                              {lang === 'ar' ? `${prodCount} منتج في هذا القسم الفرعي` : `${prodCount} Onaylı Ürün`}
                            </p>
                          </div>

                          {/* Quick Action Buttons */}
                          <div className="pt-2 border-t border-slate-100 flex flex-col gap-1.5">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCategoryFilter(String(category.id));
                                  setActiveViewMode('catalog');
                                  if (setSubView) setSubView('catalog');
                                }}
                                className="flex-1 py-1.5 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-black text-[11px] rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
                              >
                                <i className="fas fa-list text-[10px]"></i>
                                <span>{lang === 'ar' ? 'عرض بالكتالوج' : 'Katalog'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setExpandedCatId(isExpanded ? null : category.id)}
                                className={`py-1.5 px-2.5 font-black text-[11px] rounded-xl transition flex items-center justify-center gap-1 cursor-pointer ${
                                  isExpanded ? 'bg-slate-900 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                }`}
                              >
                                <i className={`fas ${isExpanded ? 'fa-chevron-up' : 'fa-eye'} text-[10px]`}></i>
                                <span>{isExpanded ? (lang === 'ar' ? 'إغلاق' : 'Kapat') : (lang === 'ar' ? 'معاينة' : 'İncele')}</span>
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleOpenEditor(undefined, category.id)}
                              className="w-full py-1 text-center text-[10px] text-slate-500 hover:text-emerald-700 font-black hover:underline flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <i className="fas fa-plus text-[10px]"></i>
                              <span>{lang === 'ar' ? '+ إضافة منتج في هذا القسم' : '+ Ürün Ekle'}</span>
                            </button>
                          </div>

                          {/* Inline Expanded Product Preview */}
                          {isExpanded && (
                            <div className="mt-2 pt-2.5 border-t border-slate-200 space-y-1.5 max-h-52 overflow-y-auto custom-scrollbar animate-fade-in bg-slate-50 p-2 rounded-xl">
                              {catProds.length === 0 ? (
                                <p className="text-[10px] text-slate-400 py-2 text-center">
                                  {lang === 'ar' ? 'لا توجد منتجات مسجلة في هذا القسم الفرعي حالياً' : 'Bu bölümde ürün yok'}
                                </p>
                              ) : (
                                catProds.map(p => (
                                  <div 
                                    key={p.id}
                                    className="flex items-center justify-between gap-2 p-1.5 bg-white rounded-lg border border-slate-200/80 hover:border-emerald-300 transition"
                                  >
                                    <div className="flex items-center gap-2 overflow-hidden">
                                      {p.image && !isPlaceholderImage(p.image) ? (
                                        <img src={p.image} alt={p.nameAr} className="w-7 h-7 object-cover rounded-md shrink-0 border border-slate-200" referrerPolicy="no-referrer"  loading="lazy" decoding="async" width={28} height={28}/>
                                      ) : (
                                        <div className="w-7 h-7 bg-slate-100 rounded-md flex items-center justify-center text-slate-400 text-xs shrink-0"><i className="fas fa-box"></i></div>
                                      )}
                                      <div className="overflow-hidden">
                                        <p className="text-[11px] font-black text-slate-800 truncate">{lang === 'ar' ? p.nameAr : p.nameTr}</p>
                                        <p dir="ltr" className="text-[10px] text-slate-500 font-mono">{p.price} TL</p>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditor(p)}
                                      className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md text-[10px] font-bold shrink-0 cursor-pointer"
                                    >
                                      <i className="fas fa-edit"></i>
                                    </button>
                                  </div>
                                ))
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : activeViewMode === 'financial' ? (
        /* ------------------------------------------------------------- */
        /* 📊 FINANCIAL VIEW & SUPPLIER COMPARISON HUB                   */
        /* ------------------------------------------------------------- */
        <div className="space-y-6 animate-fade-in">
          {/* Banner */}
          <div className="bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 text-white rounded-3xl p-5 sm:p-6 border border-emerald-800/80 shadow-lg flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="space-y-1 text-start min-w-0">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-black border border-emerald-400/30">
                <i className="fas fa-coins"></i>
                <span>{lang === 'ar' ? 'منظومة مقارنة أسعار الموردين وهامش الربح' : 'Tedarikçi Maliyet Karşılaştırması'}</span>
              </div>
              <h2 className="text-lg sm:text-xl font-black text-white">
                {lang === 'ar' ? 'العرض المالي الشامل: مقارنة أسعار الموردين والربح الصافي' : 'Tüm Tedarikçi Fiyatları ve Net Kâr Analizi'}
              </h2>
              <p className="text-xs text-emerald-200/80 max-w-xl">
                {lang === 'ar'
                  ? 'تستعرض هذه الشاشة أسعار كافة الموردين المعتمدين جنباً إلى جنب مع تمييز المورد الأرخص باللون الأخضر وتلقائياً تحديد صافي الربح = سعر البيع (العمود J) - [أقل تكلفة مورد].'
                  : 'Bu görünüm tüm tedarikçi fiyatlarını yan yana karşılaştırır, en ucuz tedarikçiyi yeşil ile vurgular ve net kârı hesaplar.'}
              </p>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-2.5 shrink-0">
              {/* Currency View Toggle */}
              <div className="bg-white border border-slate-200/90 shadow-xs rounded-2xl p-1 h-10 flex items-center gap-1 text-xs shrink-0">
                <button
                  type="button"
                  onClick={() => setFinancialCurrency('TRY')}
                  className={`px-2.5 h-8 rounded-xl font-black transition flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    financialCurrency === 'TRY'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                  title={lang === 'ar' ? 'عرض التكاليف بالليرة التركية ₺' : 'Türk Lirası Görünümü'}
                >
                  <i className="fas fa-turkish-lira-sign text-[10px]"></i>
                  <span>TRY (₺)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFinancialCurrency('USD')}
                  className={`px-2.5 h-8 rounded-xl font-black transition flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                    financialCurrency === 'USD'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                  title={lang === 'ar' ? 'عرض التكاليف بالدولار الأمريكي $' : 'Amerikan Doları Görünümü'}
                >
                  <i className="fas fa-dollar-sign text-[10px]"></i>
                  <span>USD ($)</span>
                </button>
              </div>

              {/* Dollar Exchange Rate Input (Synced with Live Rates) */}
              <div className="bg-white border border-slate-200/90 shadow-xs rounded-2xl px-3 h-10 flex items-center gap-1.5 text-xs shrink-0">
                <span className="text-emerald-700 font-extrabold whitespace-nowrap flex items-center gap-1">
                  💵 {lang === 'ar' ? 'سعر الصرف (1$ =)' : 'Dolar Kuru ($1 =)'}
                  {rates?.isLive && (
                    <span className="bg-emerald-100 text-emerald-800 text-[10px] px-1.5 py-0.5 rounded-md font-bold" title={lang === 'ar' ? 'سعر مباشر ملموس من البنك المركز/السوق' : 'Canlı Piyasa Kuru'}>
                      ⚡ {lang === 'ar' ? 'مباشر' : 'Canlı'}
                    </span>
                  )}
                </span>
                <input
                  type="number"
                  step="0.05"
                  value={usdRate}
                  onChange={(e) => setUsdRate(Math.max(1, parseFloat(e.target.value) || liveUsdRate))}
                  className="w-16 bg-emerald-50/50 border border-emerald-300/80 rounded-lg px-1.5 py-1 text-center font-mono font-black text-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
                <span className="text-emerald-700 font-black">₺</span>

                {Math.abs(usdRate - liveUsdRate) > 0.01 && (
                  <button
                    type="button"
                    onClick={() => setUsdRate(liveUsdRate)}
                    className="text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded-md font-bold transition cursor-pointer whitespace-nowrap"
                    title={lang === 'ar' ? `إعادة التعيين إلى سعر السوق المباشر (${liveUsdRate} ₺)` : `Canlı Kura Sıfırla (${liveUsdRate} TL)`}
                  >
                    🔄 {liveUsdRate} ₺
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={onOpenExcelSyncModal}
                className="px-3.5 h-10 bg-emerald-500 hover:bg-emerald-600 text-white rounded-2xl text-xs font-black transition shadow-md flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
              >
                <i className="fas fa-file-excel"></i>
                <span>{lang === 'ar' ? 'تحديث الأسعار عبر Excel / الشيت' : 'Excel Fiyat Güncelle'}</span>
              </button>
            </div>
          </div>

          {/* Financial Comparison Summary Cards */}
          {(() => {
            let totalProductsAnalyzed = 0;
            let totalSellingSum = 0;
            let totalCostSum = 0;

            safeUniqueProducts.forEach(prod => {
              const fin = getProductFinancialAnalysis(prod, usdRate);
              totalProductsAnalyzed++;
              totalSellingSum += fin.sellingPrice;
              if (fin.cheapestCost !== undefined) {
                totalCostSum += fin.cheapestCost;
              }
            });

            const avgSelling = totalProductsAnalyzed > 0 ? (totalSellingSum / totalProductsAnalyzed) : 0;
            const avgCost = totalProductsAnalyzed > 0 ? (totalCostSum / totalProductsAnalyzed) : 0;
            const avgProfit = avgSelling - avgCost;
            const avgMargin = avgSelling > 0 ? Math.round((avgProfit / avgSelling) * 100) : 0;

            return (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-1 text-start">
                  <span className="text-[10px] text-slate-400 font-bold uppercase">{lang === 'ar' ? 'إجمالي المنتجات المشمولة' : 'Toplam Ürün'}</span>
                  <div className="text-xl font-black text-slate-900 font-mono">{totalProductsAnalyzed}</div>
                  <span className="text-[10px] text-slate-500">{lang === 'ar' ? 'منتج مفرد وأب بأسعار مخصصة' : 'Ürün kataloğu'}</span>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-1 text-start">
                  <span className="text-[10px] text-slate-400 font-bold uppercase">
                    {lang === 'ar' ? `متوسط سعر البيع (${financialCurrency === 'USD' ? '$' : '₺'})` : 'Ortalama Satış Fiyatı'}
                  </span>
                  <div className="text-xl font-black text-emerald-600 font-mono">
                    {formatMoney(avgSelling)}
                  </div>
                  <span className="text-[10px] text-slate-500">{lang === 'ar' ? 'متوسط السعر للعميل النهائي' : 'Müşteri satış ortalaması'}</span>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-1 text-start">
                  <span className="text-[10px] text-slate-400 font-bold uppercase">
                    {lang === 'ar' ? `متوسط أقل تكلفة (${financialCurrency === 'USD' ? '$' : '₺'})` : 'Ortalama En Düşük Maliyet'}
                  </span>
                  <div className="text-xl font-black text-slate-700 font-mono">
                    {formatMoney(avgCost)}
                  </div>
                  <span className="text-[10px] text-slate-500">{lang === 'ar' ? 'حسب المورد الأرخص لكل طلب' : 'En uygun tedarikçi maliyeti'}</span>
                </div>

                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 shadow-2xs space-y-1 text-start">
                  <span className="text-[10px] text-emerald-800 font-bold uppercase">
                    {lang === 'ar' ? `متوسط الربح الصافي (${financialCurrency === 'USD' ? '$' : '₺'})` : 'Ortalama Net Kâr'}
                  </span>
                  <div className="text-xl font-black text-emerald-800 font-mono flex items-center gap-2">
                    <span>{avgProfit >= 0 ? '+' : ''}{formatMoney(avgProfit)}</span>
                    <span className="text-xs bg-emerald-200/80 px-2 py-0.5 rounded-full text-emerald-900 font-bold">{avgMargin}%</span>
                  </div>
                  <span className="text-[10px] text-emerald-700">{lang === 'ar' ? 'نسبة هامش أرباح ممتاز' : 'Kâr marjı ortalaması'}</span>
                </div>
              </div>
            );
          })()}

          {/* Financial Table */}
          <div className="bg-white border border-slate-200 rounded-3xl shadow-xs overflow-hidden">
            <div className="p-4 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 text-start">
              <div className="space-y-0.5">
                <h3 className="text-xs font-black text-slate-900 flex items-center gap-2">
                  <i className="fas fa-scale-balanced text-emerald-600"></i>
                  <span>{lang === 'ar' ? 'جدول المقارنة المالية جنبًا إلى جنب' : 'Tedarikçi Fiyat Yan Yana Karşılaştırma'}</span>
                </h3>
                <p className="text-[10px] text-slate-500">
                  {lang === 'ar' ? 'يتم تمييز المورد الأرخص لكل منتج باللون الأخضر مع حساب صافي الربح الفوري' : 'En uygun fiyatlı tedarikçi yeşil renk ile vurgulanmaktadır'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[10px] bg-emerald-100 text-emerald-800 font-extrabold px-2.5 py-1 rounded-lg border border-emerald-300">
                  🟢 {lang === 'ar' ? 'الأخضر = السعر الأقل (المورد الأرخص)' : 'Yeşil = En Düşük Fiyat'}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead>
                  {/* Group Headers Row: المطبوعات الورقية & مطبوعات الديجيتال */}
                  <tr className="bg-slate-200/60 border-b border-slate-200 text-[10px] font-black text-slate-700">
                    <th colSpan={4} className="px-3 py-2 text-start bg-slate-100/90 border-e border-slate-200">
                      {lang === 'ar' ? 'العرض المالي والمطابع • الأرخص' : 'Maliyet & Matbaalar • En Ucuz'}
                    </th>
                    <th colSpan={3} className="px-3 py-2 text-center bg-amber-50/90 text-amber-900 border-e border-amber-200/80">
                      <i className="fas fa-book-open me-1.5 text-amber-700"></i>
                      <span>{lang === 'ar' ? 'المطبوعات الورقية' : 'Kağıt & Ofset Matbaa'}</span>
                    </th>
                    <th colSpan={4} className="px-3 py-2 text-center bg-indigo-50/90 text-indigo-900 border-e border-indigo-200/80">
                      <i className="fas fa-print me-1.5 text-indigo-700"></i>
                      <span>{lang === 'ar' ? 'مطبوعات الديجيتال' : 'Dijital Baskı'}</span>
                    </th>
                    <th colSpan={4} className="px-3 py-2 text-center bg-emerald-50/80 text-emerald-900">
                      <span>{lang === 'ar' ? 'الأرخص وصافي الربح' : 'En Ucuz & Net Kâr'}</span>
                    </th>
                  </tr>
                  <tr className="bg-slate-100/70 border-b border-slate-200/80 text-[10px] font-black text-slate-600 tracking-wider">
                    <th className="px-3 py-3 text-center w-10">
                      <input
                        type="checkbox"
                        checked={filteredProducts.length > 0 && filteredProducts.every(p => selectedProductIds.has(p.id))}
                        onChange={() => {
                          const allFilteredIds = filteredProducts.map(p => p.id);
                          const isAllSelected = allFilteredIds.length > 0 && allFilteredIds.every(id => selectedProductIds.has(id));
                          if (isAllSelected) {
                            clearSelectedProducts();
                          } else {
                            setSelectedProductIds(new Set(allFilteredIds));
                          }
                        }}
                        className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer"
                        title={lang === 'ar' ? 'تحديد كافة منتجات القائمة المالية' : 'Tümünü Seç'}
                      />
                    </th>
                    <th className="px-3 py-3 text-start w-12">{lang === 'ar' ? 'صورة' : 'Görsel'}</th>
                    <th className="px-4 py-3 text-start min-w-[150px]">{lang === 'ar' ? 'اسم المنتج & SKU' : 'Ürün Adı & SKU'}</th>
                    <th className="px-3 py-3 text-start w-24 bg-blue-50/50 text-slate-900 font-extrabold border-x border-blue-100">
                      {lang === 'ar' ? `سعر البيع (${financialCurrency === 'USD' ? '$' : '₺'})` : `Satış (${financialCurrency === 'USD' ? '$' : '₺'})`}
                    </th>
                    {/* المطبوعات الورقية: Turmatsan -> SENTEZ -> Toraman */}
                    <th className="px-3 py-3 text-start w-24 bg-amber-50/30">{lang === 'ar' ? `سعر Turmatsan` : `Turmatsan`}</th>
                    <th className="px-3 py-3 text-start w-24 bg-amber-50/30">{lang === 'ar' ? `سعر SENTEZ` : `SENTEZ`}</th>
                    <th className="px-3 py-3 text-start w-24 bg-amber-50/30 border-e border-amber-100">{lang === 'ar' ? `سعر Toraman` : `Toraman`}</th>
                    {/* مطبوعات الديجيتال: Vinilturk -> teknobaski -> Prestij -> rif */}
                    <th className="px-3 py-3 text-start w-28 bg-indigo-50/20">{lang === 'ar' ? `سعر Vinilturk` : `Vinilturk`}</th>
                    <th className="px-3 py-3 text-start w-28 bg-indigo-50/20">{lang === 'ar' ? `سعر teknobaski` : `teknobaski`}</th>
                    <th className="px-3 py-3 text-start w-28 bg-indigo-50/20">{lang === 'ar' ? `سعر Prestij` : `Prestij`}</th>
                    <th className="px-3 py-3 text-start w-28 bg-indigo-50/20 border-e border-indigo-100">{lang === 'ar' ? `سعر rif` : `rif`}</th>
                    <th className="px-3 py-3 text-start w-28">{lang === 'ar' ? `مطابع إضافية` : 'Diğer Matbaalar'}</th>
                    <th className="px-3.5 py-3 text-start w-36 bg-emerald-50/80 text-emerald-900 font-extrabold border-x border-emerald-200">
                      {lang === 'ar' ? `🏆 الأرخص (${financialCurrency === 'USD' ? '$' : '₺'})` : `🏆 En Ucuz (${financialCurrency === 'USD' ? '$' : '₺'})`}
                    </th>
                    <th className="px-3.5 py-3 text-start w-32 bg-emerald-100/50 text-emerald-950 font-extrabold">
                      {lang === 'ar' ? `صافي الربح (${financialCurrency === 'USD' ? '$' : '₺'})` : `Net Kâr (${financialCurrency === 'USD' ? '$' : '₺'})`}
                    </th>
                    <th className="px-3 py-3 text-end w-20">{lang === 'ar' ? 'إجراء' : 'İşlem'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProducts.length === 0 ? (
                    <tr>
                      <td colSpan={15} className="px-4 py-8 text-center text-slate-400 font-bold">
                        {lang === 'ar' ? 'لا توجد منتجات مطابقة لفلترة الأسعار الحالية' : 'Eşleşen ürün bulunamadı'}
                      </td>
                    </tr>
                  ) : (
                    filteredProducts.map((prod) => {
                      const fin = getProductFinancialAnalysis(prod, usdRate);

                      return (
                        <tr key={prod.id} className={`hover:bg-slate-50/80 transition-colors ${selectedProductIds.has(prod.id) ? 'bg-emerald-50/40' : ''}`}>
                          {/* Checkbox */}
                          <td className="px-3 py-2.5 align-middle text-center w-10" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              checked={selectedProductIds.has(prod.id)}
                              onChange={() => toggleSelectProduct(prod.id)}
                              className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer"
                            />
                          </td>
                          {/* Image */}
                          <td className="px-3 py-2.5 align-middle">
                            <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden shrink-0">
                              <img
                                src={getOptimizedImageUrl(prod.image, { width: 70, height: 70, quality: 'auto' })}
                                alt={prod.nameAr}
                                className="w-full h-full object-cover"
                                loading="lazy"
                               decoding="async" width={400} height={400}/>
                            </div>
                          </td>

                          {/* Name & SKU */}
                          <td className="px-4 py-2.5 align-middle">
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-black text-slate-900 text-xs block truncate max-w-[170px]" title={prod.nameAr}>
                                  {lang === 'ar' ? prod.nameAr : prod.nameTr}
                                </span>

                                {/* ⚠️ Data Completeness Guard: Visual Alert */}
                                {(!prod.subCatName?.trim() || !prod.material?.trim()) && (
                                  <span 
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-black bg-amber-100 text-amber-800 border border-amber-300 shadow-2xs cursor-help shrink-0"
                                    title={
                                      lang === 'ar' 
                                        ? `⚠️ بيانات ناقصة: ${!prod.subCatName?.trim() ? 'القسم الفرعي غير محدد' : ''} ${!prod.material?.trim() ? (!prod.subCatName?.trim() ? ' • ' : '') + 'الخامة غير محددة' : ''}` 
                                        : `⚠️ Eksik Bilgi: ${!prod.subCatName?.trim() ? 'Alt Kategori Yok' : ''} ${!prod.material?.trim() ? 'Malzeme Yok' : ''}`
                                    }
                                  >
                                    <i className="fas fa-exclamation-triangle text-amber-600 text-[11px]"></i>
                                    <span>{lang === 'ar' ? 'بيانات ناقصة' : 'Eksik Veri'}</span>
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 font-mono text-[10px] text-slate-400 flex-wrap">
                                <span className="bg-slate-100 px-1.5 py-0.5 rounded font-bold text-slate-600">{prod.sku || prod.id}</span>
                                {prod.subCatName && <span className="truncate max-w-[80px] bg-indigo-50 text-indigo-700 px-1 rounded font-sans font-medium">{prod.subCatName}</span>}
                                {prod.material && <span className="truncate max-w-[90px] text-slate-500 font-sans text-[10px]">({prod.material})</span>}
                                {prod.availabilityStatus && (
                                  <span className={`text-[11px] font-bold px-1.5 py-0.5 rounded font-sans ${
                                    prod.availabilityStatus === 'available'
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : prod.availabilityStatus === 'in_production'
                                      ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                                  }`}>
                                    {prod.availabilityStatus === 'available' && '⚡ متوفر'}
                                    {prod.availabilityStatus === 'in_production' && '🖨️ قيد الإنتاج'}
                                    {prod.availabilityStatus === 'out_of_stock' && '❌ نفد'}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Selling Price (Column J) */}
                          <td className="px-3 py-2.5 align-middle font-mono font-black text-blue-700 text-xs bg-blue-50/20 border-x border-blue-100/60">
                            {formatMoney(fin.sellingPrice)}
                          </td>

                          {/* 1. المطبوعات الورقية: سعر Turmatsan */}
                          <td className="px-3 py-2.5 align-middle font-mono text-xs">
                            {fin.turmatsanCost !== undefined ? (
                              <span className={`px-2 py-1 rounded-md font-bold ${
                                fin.cheapestSupplierKey === 'turmatsan'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 ring-1 ring-emerald-400 font-extrabold shadow-2xs'
                                  : 'text-slate-700 bg-slate-100/80'
                              }`}>
                                {formatMoney(fin.turmatsanCost)}
                              </span>
                            ) : (
                              <span className="text-slate-300 font-mono text-[10px]">-</span>
                            )}
                          </td>

                          {/* 2. المطبوعات الورقية: سعر SENTEZ */}
                          <td className="px-3 py-2.5 align-middle font-mono text-xs">
                            {fin.sentezCost !== undefined ? (
                              <span className={`px-2 py-1 rounded-md font-bold ${
                                fin.cheapestSupplierKey === 'sentez'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 ring-1 ring-emerald-400 font-extrabold shadow-2xs'
                                  : 'text-slate-700 bg-slate-100/80'
                              }`}>
                                {formatMoney(fin.sentezCost)}
                              </span>
                            ) : (
                              <span className="text-slate-300 font-mono text-[10px]">-</span>
                            )}
                          </td>

                          {/* 3. المطبوعات الورقية: سعر Toraman */}
                          <td className="px-3 py-2.5 align-middle font-mono text-xs border-e border-amber-100/60">
                            {fin.toramanCost !== undefined ? (
                              <span className={`px-2 py-1 rounded-md font-bold ${
                                fin.cheapestSupplierKey === 'toraman'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 ring-1 ring-emerald-400 font-extrabold shadow-2xs'
                                  : 'text-slate-700 bg-slate-100/80'
                              }`}>
                                {formatMoney(fin.toramanCost)}
                              </span>
                            ) : (
                              <span className="text-slate-300 font-mono text-[10px]">-</span>
                            )}
                          </td>

                          {/* 4. مطبوعات الديجيتال: سعر Vinilturk */}
                          <td className="px-3 py-2.5 align-middle font-mono text-xs">
                            {(fin.vinilturkCostTRY !== undefined || fin.vinilturkCostUSD !== undefined) ? (
                              <span className={`px-2 py-1 rounded-md font-bold block ${
                                fin.cheapestSupplierKey === 'vinilturk'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 ring-1 ring-emerald-400 font-extrabold shadow-2xs'
                                  : 'text-slate-700 bg-slate-100/80'
                              }`}>
                                {formatMoney(
                                  fin.vinilturkCostTRY !== undefined ? fin.vinilturkCostTRY : (fin.vinilturkCostUSD ? fin.vinilturkCostUSD * usdRate : undefined),
                                  fin.vinilturkCostUSD
                                )}
                              </span>
                            ) : (
                              <span className="text-slate-300 font-mono text-[10px]">-</span>
                            )}
                          </td>

                          {/* 5. مطبوعات الديجيتال: سعر teknobaski */}
                          <td className="px-3 py-2.5 align-middle font-mono text-xs">
                            {(fin.teknobaskiCostTRY !== undefined || fin.teknobaskiCostUSD !== undefined) ? (
                              <span className={`px-2 py-1 rounded-md font-bold block ${
                                fin.cheapestSupplierKey === 'teknobaski'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 ring-1 ring-emerald-400 font-extrabold shadow-2xs'
                                  : 'text-slate-700 bg-slate-100/80'
                              }`}>
                                {formatMoney(
                                  fin.teknobaskiCostTRY !== undefined ? fin.teknobaskiCostTRY : (fin.teknobaskiCostUSD ? fin.teknobaskiCostUSD * usdRate : undefined),
                                  fin.teknobaskiCostUSD
                                )}
                              </span>
                            ) : (
                              <span className="text-slate-300 font-mono text-[10px]">-</span>
                            )}
                          </td>

                          {/* 6. مطبوعات الديجيتال: سعر Prestij */}
                          <td className="px-3 py-2.5 align-middle font-mono text-xs">
                            {(fin.prestijCostTRY !== undefined || fin.prestijCostUSD !== undefined) ? (
                              <span className={`px-2 py-1 rounded-md font-bold block ${
                                fin.cheapestSupplierKey === 'prestij'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 ring-1 ring-emerald-400 font-extrabold shadow-2xs'
                                  : 'text-slate-700 bg-slate-100/80'
                              }`}>
                                {formatMoney(
                                  fin.prestijCostTRY !== undefined ? fin.prestijCostTRY : (fin.prestijCostUSD ? fin.prestijCostUSD * usdRate : undefined),
                                  fin.prestijCostUSD
                                )}
                              </span>
                            ) : (
                              <span className="text-slate-300 font-mono text-[10px]">-</span>
                            )}
                          </td>

                          {/* 7. مطبوعات الديجيتال: سعر rif */}
                          <td className="px-3 py-2.5 align-middle font-mono text-xs border-e border-indigo-100/60">
                            {(fin.rifCostTRY !== undefined || fin.rifCostUSD !== undefined) ? (
                              <span className={`px-2 py-1 rounded-md font-bold block ${
                                fin.cheapestSupplierKey === 'rif'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 ring-1 ring-emerald-400 font-extrabold shadow-2xs'
                                  : 'text-slate-700 bg-slate-100/80'
                              }`}>
                                {formatMoney(
                                  fin.rifCostTRY !== undefined ? fin.rifCostTRY : (fin.rifCostUSD ? fin.rifCostUSD * usdRate : undefined),
                                  fin.rifCostUSD
                                )}
                              </span>
                            ) : (
                              <span className="text-slate-300 font-mono text-[10px]">-</span>
                            )}
                          </td>

                          {/* Custom Printers */}
                          <td className="px-3 py-2.5 align-middle font-mono text-xs">
                            {fin.customSuppliers.length > 0 ? (
                              <div className="space-y-1">
                                {fin.customSuppliers.map((s, idx) => (
                                  <span key={idx} className={`block text-[11px] px-1.5 py-0.5 rounded font-bold ${
                                    fin.cheapestSupplierKey === `custom_${s.name}`
                                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 font-black'
                                      : 'text-slate-600 bg-slate-50'
                                  }`}>
                                    {s.name}: {formatMoney(s.effectiveCostTRY, s.costUSD)}
                                  </span>
                                ))}
                              </div>
                            ) : fin.otherSuppliers.length > 0 ? (
                              <div className="space-y-1">
                                {fin.otherSuppliers.map((s, idx) => (
                                  <span key={idx} className="block text-[11px] px-1.5 py-0.5 rounded font-bold text-slate-600 bg-slate-50">
                                    {s.name}: {formatMoney(s.cost)}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-slate-300 font-mono text-[10px]">-</span>
                            )}
                          </td>

                          {/* Winning / Cheapest Supplier Highlight */}
                          <td className="px-3.5 py-2.5 align-middle bg-emerald-50/50 border-x border-emerald-100/80">
                            {fin.cheapestCost !== undefined ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1 bg-emerald-600 text-white font-black text-[11px] px-2.5 py-1 rounded-lg shadow-2xs">
                                  <i className="fas fa-check-circle text-[10px]"></i>
                                  <span>{formatMoney(fin.cheapestCost)}</span>
                                </span>
                                <p className="text-[10px] font-bold text-emerald-900 truncate max-w-[130px]" title={fin.cheapestSupplierName}>
                                  🏆 {fin.cheapestSupplierName}
                                </p>
                              </div>
                            ) : (
                              <span className="text-[10px] text-amber-700 font-bold bg-amber-50 border border-amber-200 px-2 py-1 rounded-md inline-block">
                                ⚠️ {lang === 'ar' ? 'يحتاج تسجيل أسعار الموردين' : 'Maliyet Girilmeyen'}
                              </span>
                            )}
                          </td>

                          {/* Net Profit Calculation */}
                          <td className="px-3.5 py-2.5 align-middle bg-emerald-100/30 font-mono">
                            {fin.netProfit !== undefined ? (
                              <div className="space-y-0.5">
                                <div className={`font-black text-xs ${fin.isLoss ? 'text-rose-600' : 'text-emerald-800'}`}>
                                  {fin.netProfit >= 0 ? `+${formatMoney(fin.netProfit)}` : formatMoney(fin.netProfit)}
                                </div>
                                {fin.profitMarginPercent !== undefined && (
                                  <span className={`inline-block text-[11px] font-extrabold px-1.5 py-0.5 rounded ${
                                    fin.isLoss
                                      ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                      : fin.profitMarginPercent >= 35
                                      ? 'bg-emerald-200 text-emerald-900 font-black'
                                      : 'bg-amber-100 text-amber-900'
                                  }`}>
                                    {fin.profitMarginPercent}% {lang === 'ar' ? 'هامش ربح' : 'kâr'}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-[10px] text-slate-400 font-medium">-</span>
                            )}
                          </td>

                          {/* Actions */}
                          <td className="px-3 py-2.5 align-middle text-end">
                            <button
                              type="button"
                              onClick={() => handleOpenEditor(prod)}
                              className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer"
                              title={lang === 'ar' ? 'تعديل أسعار الموردين والبيع' : 'Fiyatları Düzenle'}
                            >
                              <i className="fas fa-edit text-slate-600"></i>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : catalogDisplayMode === 'excel' ? (
        <div ref={excelAnchorRef} className="scroll-mt-4">
          <React.Suspense
            fallback={
              <div
                dir={lang === 'ar' ? 'rtl' : 'ltr'}
                className="fixed inset-0 z-[1000040] flex items-center justify-center p-4 bg-slate-950/35 backdrop-blur-[2px]"
                role="status"
                aria-live="polite"
              >
                <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 shadow-2xl w-full max-w-md text-start space-y-4 animate-toast-center">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center text-lg shrink-0">
                        <i className="fas fa-file-excel animate-pulse"></i>
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-black text-slate-900">
                          {lang === 'ar' ? 'جاري فتح جدول الإكسل...' : 'Excel tablosu açılıyor...'}
                        </div>
                        <div className="text-xs font-semibold text-slate-500 mt-0.5">
                          {lang === 'ar'
                            ? `تحميل البيانات (${safeUniqueProducts.length} منتج)`
                            : `Veriler yükleniyor (${safeUniqueProducts.length} ürün)`}
                        </div>
                      </div>
                    </div>
                    <i className="fas fa-spinner fa-spin text-emerald-600 text-base shrink-0"></i>
                  </div>
                  <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full w-2/3 rounded-full bg-gradient-to-l from-emerald-500 via-teal-500 to-emerald-600 animate-pulse" />
                  </div>
                </div>
              </div>
            }
          >
            <AdminProductsExcelSheet
              lang={lang}
              products={safeUniqueProducts}
              setProducts={setProducts}
              showToast={showToast}
              searchQuery={searchQuery}
              selectedCategoryFilter={selectedCategoryFilter}
            />
          </React.Suspense>
        </div>
      ) : (
        <div className="space-y-4">
        {categoryGroups.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-3xl p-12 text-center space-y-3">
            <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mx-auto text-2xl">
              <i className="fas fa-search"></i>
            </div>
            <h3 className="text-base font-black text-slate-800">
              {lang === 'ar' ? 'لا توجد منتجات مطابقة لخيارات البحث' : 'Aramanızla eşleşen ürün bulunamadı'}
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {lang === 'ar'
                ? 'جرب البحث بكلمات أخرى أو قم بإلغاء التصفيات الحالية لعرض كافة المنتجات.'
                : 'Filtreleri sıfırlayarak tüm ürünleri görüntüleyebilirsiniz.'}
            </p>
            <button
              onClick={() => {
                setSearchQuery('');
                setSelectedCategoryFilter('all');
                setTypeFilter('all');
                setStockFilter('all');
              }}
              className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition"
            >
              {lang === 'ar' ? 'إعادة ضبط البحث' : 'Filtreleri Sıfırla'}
            </button>
          </div>
        ) : (
          (searchQuery.trim() || selectedCategoryFilter !== 'all'
            ? categoryGroups
            : categoryGroups.slice(0, visibleCategoriesLimit)
          ).map(({ category, products: groupProds, totalVariants }) => {
            const isCollapsed = !!collapsedCategories[category.id];

            return (
              <div
                key={category.id}
                style={{ contentVisibility: 'auto', containIntrinsicSize: '1px 280px' }}
                className="bg-white border border-slate-200/90 rounded-3xl shadow-xs overflow-hidden transition-all duration-200"
              >
                {/* Collapsible Folder Header */}
                <div
                  onClick={() => toggleCategoryCollapse(category.id)}
                  className="px-6 py-4 bg-slate-50/80 hover:bg-slate-100/80 border-b border-slate-200/70 flex items-center justify-between gap-4 cursor-pointer select-none transition"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-emerald-600 text-sm shadow-2xs">
                      <i className={`fas ${category.icon || 'fa-folder'}`}></i>
                    </div>
                    <div>
                      <div className="flex items-center gap-2.5">
                        {inlineEditingCatId === category.id ? (
                          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="text"
                              value={inlineCatNameAr}
                              onChange={(e) => setInlineCatNameAr(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveInlineCategory(category.id);
                                if (e.key === 'Escape') setInlineEditingCatId(null);
                              }}
                              placeholder="اسم الفئة بالعربية"
                              className="bg-white border-2 border-emerald-500 rounded-xl px-3 py-1 text-xs font-black text-slate-900 outline-none shadow-xs"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveInlineCategory(category.id)}
                              className="p-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black transition cursor-pointer shadow-xs"
                              title={lang === 'ar' ? 'حفظ التغيير' : 'Kaydet'}
                            >
                              <i className="fas fa-check text-[11px]"></i>
                            </button>
                            <button
                              type="button"
                              onClick={() => setInlineEditingCatId(null)}
                              className="p-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer"
                              title={lang === 'ar' ? 'إلغاء' : 'İptal'}
                            >
                              <i className="fas fa-times text-[11px]"></i>
                            </button>
                          </div>
                        ) : (
                          <div
                            className="flex items-center gap-1.5 group/catTitle cursor-pointer"
                            onClick={(e) => {
                              e.stopPropagation();
                              startInlineEditingCat(category);
                            }}
                          >
                            <h3
                              className="text-sm font-black text-slate-900 group-hover/catTitle:text-emerald-700 transition-colors"
                              title={lang === 'ar' ? 'اضغط للتحرير السريع المباشر ✏️' : 'Düzenlemek için tıklayın'}
                            >
                              {lang === 'ar' ? category.nameAr : category.nameTr}
                            </h3>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                startInlineEditingCat(category);
                              }}
                              className="p-1 hover:bg-emerald-100 text-slate-400 hover:text-emerald-700 rounded-md transition cursor-pointer"
                              title={lang === 'ar' ? 'تعديل اسم الفئة والمجموعة مباشرة ✏️' : 'Kategori Adını Düzenle'}
                            >
                              <i className="fas fa-pen text-[11px]"></i>
                            </button>
                          </div>
                        )}

                        <span className="px-2 py-0.5 bg-slate-200/80 text-slate-700 text-[10px] font-black rounded-lg font-mono">
                          {groupProds.length} {lang === 'ar' ? 'منتج' : 'ürün'}
                        </span>
                        {totalVariants > 0 && (
                          <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-100 text-[10px] font-bold rounded-lg font-mono">
                            {totalVariants} {lang === 'ar' ? 'خيار/مقاس' : 'varyant'}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 font-mono">
                        Folder ID: {category.id} | {lang === 'ar' ? category.nameTr : category.nameAr}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    {/* Move Up / Move Down Buttons for Category Order */}
                    <div className="inline-flex items-center bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                      <button
                        type="button"
                        onClick={() => moveCategoryUp(category.id)}
                        className="p-1.5 hover:bg-emerald-50 text-slate-500 hover:text-emerald-700 transition cursor-pointer text-xs"
                        title={lang === 'ar' ? 'تمرين الفئة للأعلى ⬆️' : 'Yukarı Taşımak'}
                      >
                        <i className="fas fa-arrow-up text-[10px]"></i>
                      </button>
                      <div className="w-[1px] h-3.5 bg-slate-200"></div>
                      <button
                        type="button"
                        onClick={() => moveCategoryDown(category.id)}
                        className="p-1.5 hover:bg-emerald-50 text-slate-500 hover:text-emerald-700 transition cursor-pointer text-xs"
                        title={lang === 'ar' ? 'تمرين الفئة للأسفل ⬇️' : 'Aşağı Taşımak'}
                      >
                        <i className="fas fa-arrow-down text-[10px]"></i>
                      </button>
                    </div>

                    <button
                      onClick={() => handleOpenEditor(undefined, category.id)}
                      className="px-3 py-1.5 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-bold transition flex items-center gap-1 shadow-2xs cursor-pointer"
                      title={lang === 'ar' ? 'إضافة منتج داخل هذا القسم' : 'Bu kategoriye ürün ekle'}
                    >
                      <i className="fas fa-plus text-[10px]"></i>
                      <span className="hidden sm:inline">{lang === 'ar' ? 'إضافة هنا' : 'Ekle'}</span>
                    </button>

                    <button
                      onClick={() => toggleCategoryCollapse(category.id)}
                      className="w-8 h-8 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-500 flex items-center justify-center transition shadow-2xs cursor-pointer"
                    >
                      <i className={`fas ${isCollapsed ? 'fa-chevron-down' : 'fa-chevron-up'} text-xs`}></i>
                    </button>
                  </div>
                </div>

                {/* Collapsible Content: Sleek Table */}
                {!isCollapsed && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-start">
                      <thead>
                        <tr className="bg-slate-50/50 border-b border-slate-200/60 text-[11px] font-black text-slate-500 uppercase tracking-wider">
                          <th className="px-3 py-3 text-center w-10">
                            <input
                              type="checkbox"
                              checked={groupProds.length > 0 && groupProds.every(p => selectedProductIds.has(p.id))}
                              onChange={(e) => {
                                e.stopPropagation();
                                toggleSelectGroupProducts(groupProds);
                              }}
                              className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer"
                              title={lang === 'ar' ? 'تحديد كافة منتجات هذا القسم' : 'Tümünü Seç'}
                            />
                          </th>
                          <th className="px-4 py-3 text-start w-16">{lang === 'ar' ? 'الصورة' : 'Görsel'}</th>
                          <th className="px-4 py-3 text-start">{lang === 'ar' ? 'اسم المنتج & القسم الفرعي' : 'Ürün Adı & Alt Kategori'}</th>
                          <th className="px-4 py-3 text-start w-32">{lang === 'ar' ? 'كود SKU' : 'SKU'}</th>
                          <th className="px-4 py-3 text-start w-28">{lang === 'ar' ? 'سعر البيع (₺)' : 'Satış Fiyatı'}</th>
                          <th className="px-4 py-3 text-start w-28">{lang === 'ar' ? 'التكلفة (₺)' : 'Maliyet'}</th>
                          <th className="px-4 py-3 text-start w-32">{lang === 'ar' ? 'حالة التوفر والإنتاج' : 'Baskı & Durum'}</th>
                          <th className="px-4 py-3 text-start w-28">{lang === 'ar' ? 'الخيارات' : 'Varyantlar'}</th>
                          <th className="px-4 py-3 text-end w-36">{lang === 'ar' ? 'إجراءات' : 'İşlemler'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {groupProds.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="px-4 py-8 text-center text-slate-400 font-bold">
                              {lang === 'ar' ? 'لا توجد منتجات في هذا المجلد بعد' : 'Bu kategoride henüz ürün yok'}
                            </td>
                          </tr>
                        ) : (
                          groupProds.map((prod) => {
                            const variantsCount = prod.variants?.length || 0;
                            const hasVariants = variantsCount > 0;
                            const stockCount = prod.stock ?? 100;

                            return (
                              <React.Fragment key={prod.id}>
                                <tr
                                  id={`admin-prod-row-${prod.id}`}
                                  className={`hover:bg-slate-50/80 transition-colors group ${
                                    highlightedReturnedProductId === prod.id
                                      ? 'bg-amber-50/90 ring-2 ring-amber-400/70'
                                      : selectedProductIds.has(prod.id)
                                        ? 'bg-emerald-50/40'
                                        : ''
                                  }`}
                                >
                                {/* Select Checkbox */}
                                <td className="px-3 py-3 align-middle text-center w-10" onClick={(e) => e.stopPropagation()}>
                                  <input
                                    type="checkbox"
                                    checked={selectedProductIds.has(prod.id)}
                                    onChange={() => toggleSelectProduct(prod.id)}
                                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer"
                                  />
                                </td>
                                {/* Thumbnail Image (Supports Direct Drag-and-Drop & Click Upload 1200x1200 HD) */}
                                <td className="px-4 py-3 align-middle">
                                  <label
                                    onClick={(e) => e.stopPropagation()}
                                    onDragOver={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      if (draggingRowImageId !== prod.id) setDraggingRowImageId(prod.id);
                                    }}
                                    onDragLeave={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                                        setDraggingRowImageId((cur) => (cur === prod.id ? null : cur));
                                      }
                                    }}
                                    onDrop={async (e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setDraggingRowImageId(null);
                                      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
                                        await handleQuickRowImageUpload(prod, e.dataTransfer.files);
                                      }
                                    }}
                                    title={
                                      lang === 'ar'
                                        ? 'اسحب وأفلت صورة المنتج هنا أو اضغط لرفعها وتوحيد مقاسها تلقائياً (1200×1200 HD 1:1)'
                                        : 'Görseli buraya sürükleyin veya tıklayarak yükleyin (1200×1200 HD)'
                                    }
                                    className={`w-12 h-12 rounded-xl bg-slate-100 border overflow-hidden relative group/img block cursor-pointer transition ${
                                      draggingRowImageId === prod.id
                                        ? 'border-2 border-dashed border-orange-500 ring-4 ring-orange-500/20 scale-105'
                                        : 'border-slate-200 hover:border-orange-400'
                                    }`}
                                  >
                                    <img
                                      src={
                                        !prod.image || isPlaceholderImage(prod.image)
                                          ? NO_IMAGE_PLACEHOLDER_SVG
                                          : getOptimizedImageUrl(prod.image, { width: 90, height: 90, quality: 'auto' })
                                      }
                                      alt={prod.nameAr}
                                      className="w-full h-full object-cover"
                                      loading="lazy"
                                      decoding="async"
                                      width={48}
                                      height={48}
                                      onError={(e) => {
                                        (e.target as HTMLImageElement).src = NO_IMAGE_PLACEHOLDER_SVG;
                                      }}
                                    />
                                    <div
                                      className={`absolute inset-0 bg-slate-950/60 flex items-center justify-center text-white text-xs transition ${
                                        uploadingRowImageId === prod.id || draggingRowImageId === prod.id
                                          ? 'opacity-100'
                                          : 'opacity-0 group-hover/img:opacity-100'
                                      }`}
                                    >
                                      <i className={`fas ${uploadingRowImageId === prod.id ? 'fa-spinner fa-spin text-amber-400' : 'fa-camera text-amber-300'}`}></i>
                                    </div>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      multiple
                                      className="hidden"
                                      disabled={uploadingRowImageId === prod.id}
                                      onChange={async (e) => {
                                        if (e.target.files && e.target.files.length > 0) {
                                          await handleQuickRowImageUpload(prod, e.target.files);
                                        }
                                        e.target.value = '';
                                      }}
                                    />
                                    {prod.aiImageStatus === 'approved' && (
                                      <span className="absolute bottom-0.5 right-0.5 bg-emerald-500 text-white text-[11px] px-1 rounded-sm font-bold pointer-events-none">
                                        AI
                                      </span>
                                    )}
                                  </label>
                                </td>

                                {/* Product Name & Subcategory */}
                                <td className="px-4 py-3 align-middle">
                                  <div className="space-y-0.5">
                                    <div className="flex items-center gap-2">
                                      <span className="font-black text-slate-900 text-xs">
                                        {lang === 'ar' ? prod.nameAr : prod.nameTr}
                                      </span>
                                      {prod.productType === 'parent' && (
                                        <span className="px-1.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-bold rounded">
                                          {lang === 'ar' ? 'منتج أب' : 'Ana Ürün'}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-400 font-medium">
                                      {lang === 'ar' ? prod.nameTr : prod.nameAr}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                      <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                                        {lang === 'ar' ? category.nameAr : category.nameTr}
                                      </span>
                                      {prod.ebat && (
                                        <span className="text-[10px] text-slate-500 font-mono">
                                          📐 {prod.ebat}
                                        </span>
                                      )}
                                      {prod.material && (
                                        <span className="text-[10px] text-slate-500">
                                          🏷️ {prod.material}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </td>

                                {/* SKU / Code */}
                                <td className="px-4 py-3 align-middle">
                                  <span className="font-mono text-xs font-bold text-slate-600 bg-slate-100 px-2 py-1 rounded-md">
                                    {prod.sku || prod.id}
                                  </span>
                                  {prod.parentSku && (
                                    <p className="text-[10px] text-slate-400 font-mono mt-1">
                                      Parent: {prod.parentSku}
                                    </p>
                                  )}
                                </td>

                                {/* Selling Price */}
                                <td className="px-4 py-3 align-middle">
                                  <div dir="ltr" className="font-mono font-black text-emerald-600 text-xs inline-block">
                                    {(Number(prod.price) || 0).toLocaleString('en-US')} ₺
                                  </div>
                                  <span className="block text-[10px] text-slate-400">
                                    {prod.pricingMode === 'area' ? 'لكل م²' : (prod.unitNote || 'لكل قطعة')}
                                  </span>
                                </td>

                                {/* Wholesale / Cost Price */}
                                <td className="px-4 py-3 align-middle">
                                  {(() => {
                                    const fin = getProductFinancialAnalysis(prod, usdRate || liveUsdRate);
                                    const variantCosts = Array.isArray(prod.variants)
                                      ? prod.variants
                                          .map((v) => Number(v.costPriceTRY || v.supplierTurmatsanCostTRY || v.supplierSentezCostTRY || v.supplierToramanCostTRY || 0))
                                          .filter((c) => Number.isFinite(c) && c > 0)
                                      : [];
                                    const minVariantCost = variantCosts.length > 0 ? Math.min(...variantCosts) : 0;
                                    const displayCost = fin.cheapestCost && fin.cheapestCost > 0
                                      ? fin.cheapestCost
                                      : (Number(prod.costPriceTRY) > 0 ? Number(prod.costPriceTRY) : minVariantCost);
                                    const isFromVariantsOnly = !(fin.cheapestCost && fin.cheapestCost > 0) && !(Number(prod.costPriceTRY) > 0) && minVariantCost > 0;
                                    const supplierLabel = fin.cheapestSupplierName || prod.supplier1Name || prod.supplier || '';

                                    if (displayCost > 0) {
                                      return (
                                        <button
                                          type="button"
                                          onClick={() => handleOpenEditor(prod)}
                                          className="text-start group cursor-pointer hover:bg-amber-50 rounded-lg px-1.5 py-1 -mx-1.5 transition"
                                          title={lang === 'ar' ? 'اضغط لتعديل أسعار الموردين والتكلفة' : 'Tedarikçi fiyatlarını düzenle'}
                                        >
                                          <div dir="ltr" className="font-mono font-bold text-slate-800 group-hover:text-amber-700 text-xs inline-flex items-center gap-1">
                                            {isFromVariantsOnly && <span className="text-[9px] text-indigo-600 font-sans">{lang === 'ar' ? 'من' : 'min'}</span>}
                                            <span>{Math.round(displayCost).toLocaleString('en-US')} ₺</span>
                                          </div>
                                          {supplierLabel ? (
                                            <p className="text-[10px] text-emerald-700 font-bold truncate max-w-[120px]" title={supplierLabel}>
                                              {supplierLabel}
                                            </p>
                                          ) : isFromVariantsOnly ? (
                                            <p className="text-[10px] text-indigo-600 font-semibold">
                                              {lang === 'ar' ? `تكلفة ${variantCosts.length} خيارات` : `${variantCosts.length} varyant`}
                                            </p>
                                          ) : null}
                                        </button>
                                      );
                                    }
                                    return (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenEditor(prod)}
                                        className="text-[10px] text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2 py-1 rounded-md font-bold cursor-pointer transition"
                                        title={lang === 'ar' ? 'اضغط لإضافة سعر المورد لهذا المنتج' : 'Tedarikçi fiyatı ekle'}
                                      >
                                        + {lang === 'ar' ? 'أضف مورد' : 'Maliyet'}
                                      </button>
                                    );
                                  })()}
                                </td>

                                {/* Stock Status */}
                                <td className="px-4 py-3 align-middle">
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold ${
                                      stockCount === 0
                                        ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                        : stockCount >= 9000
                                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                        : 'bg-blue-50 text-blue-800 border border-blue-200'
                                    }`}
                                  >
                                    <i className={`fas ${
                                      stockCount === 0 ? 'fa-ban text-rose-500' : stockCount >= 9000 ? 'fa-print text-emerald-600' : 'fa-check-circle text-blue-500'
                                    }`}></i>
                                    <span>
                                      {stockCount === 0
                                        ? (lang === 'ar' ? 'متوقف موقتاً' : 'Durduruldu')
                                        : stockCount >= 9000
                                        ? (lang === 'ar' ? 'طباعة حسب الطلب' : 'İsteğe Bağlı Baskı')
                                        : (lang === 'ar' ? `جاهز (${stockCount})` : `Stokta (${stockCount})`)}
                                    </span>
                                  </span>
                                </td>

                                {/* Variants / Options Count */}
                                <td className="px-4 py-3 align-middle">
                                  {hasVariants ? (
                                    <button
                                      type="button"
                                      onClick={() => setExpandedProductVariants(prev => ({ ...prev, [prod.id]: !prev[prod.id] }))}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-[10px] font-black transition cursor-pointer shadow-2xs"
                                      title={lang === 'ar' ? 'عرض خيارات وأوصاف هذا المنتج' : 'Varyantları ve Açıklamaları Göster'}
                                    >
                                      <i className="fas fa-layer-group text-[10px]"></i>
                                      <span>{variantsCount} {lang === 'ar' ? 'خيارات' : 'seçenek'}</span>
                                      <i className={`fas fa-chevron-${expandedProductVariants[prod.id] ? 'up' : 'down'} text-[11px]`}></i>
                                    </button>
                                  ) : (
                                    <button
                                      onClick={() => handleOpenEditor(prod)}
                                      className="text-[10px] text-slate-400 hover:text-indigo-600 font-medium transition cursor-pointer"
                                    >
                                      + {lang === 'ar' ? 'إضافة خيارات' : 'Varyant Ekle'}
                                    </button>
                                  )}
                                </td>

                                {/* Action Buttons */}
                                <td className="px-4 py-3 align-middle text-end">
                                  <div className="flex items-center justify-end gap-1.5">
                                    {/* Move Up / Move Down Product Order */}
                                    <div className="inline-flex items-center bg-slate-100 border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          moveProductUp(prod, groupProds);
                                        }}
                                        className="p-1.5 hover:bg-emerald-50 text-slate-500 hover:text-emerald-700 transition cursor-pointer text-[10px]"
                                        title={lang === 'ar' ? 'رفع المنتج للأعلى ⬆️' : 'Yukarı Taşı'}
                                      >
                                        <i className="fas fa-chevron-up"></i>
                                      </button>
                                      <div className="w-[1px] h-3 bg-slate-200"></div>
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          moveProductDown(prod, groupProds);
                                        }}
                                        className="p-1.5 hover:bg-emerald-50 text-slate-500 hover:text-emerald-700 transition cursor-pointer text-[10px]"
                                        title={lang === 'ar' ? 'تنزيل المنتج للأسفل ⬇️' : 'Aşağı Taşı'}
                                      >
                                        <i className="fas fa-chevron-down"></i>
                                      </button>
                                    </div>

                                    {/* Edit Button */}
                                    <button
                                      onClick={() => handleOpenEditor(prod)}
                                      className="p-2 bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-600 rounded-xl text-xs transition cursor-pointer"
                                      title={lang === 'ar' ? 'تعديل كافة بيانات المنتج والخيارات' : 'Düzenle'}
                                    >
                                      <i className="fas fa-pen-to-square"></i>
                                    </button>

                                    {/* View & Edit on Customer Store Page Button (Replaces Duplicate Button) */}
                                    <button
                                      onClick={() => openLiveCustomerPreview(prod)}
                                      className="p-2 bg-orange-50 hover:bg-orange-500 text-orange-600 hover:text-white border border-orange-200/80 rounded-xl text-xs transition cursor-pointer shadow-2xs"
                                      title={lang === 'ar' ? 'عرض المنتج كما يراه الزبون في المتجر مع التعديل المباشر' : 'Müşteri Görünümünde Aç ve Canlı Düzenle'}
                                    >
                                      <i className="fas fa-eye"></i>
                                    </button>

                                    {/* Delete Button */}
                                    <button
                                      onClick={() => handleDeleteProduct(prod)}
                                      className="p-2 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 rounded-xl text-xs transition cursor-pointer"
                                      title={lang === 'ar' ? 'حذف المنتج' : 'Sil'}
                                    >
                                      <i className="fas fa-trash-can"></i>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                              {hasVariants && expandedProductVariants[prod.id] && (
                                <tr className="bg-indigo-50/20 border-b border-indigo-150 animate-fade-in">
                                  <td colSpan={8} className="p-3">
                                    <div className="bg-white rounded-xl border border-indigo-100 p-3.5 space-y-2.5 shadow-2xs">
                                      <div className="flex items-center justify-between border-b border-indigo-100 pb-2">
                                        <h5 className="font-bold text-xs text-slate-950 flex items-center gap-2">
                                          <i className="fas fa-layer-group text-indigo-600"></i>
                                          <span>{lang === 'ar' ? `تفاصيل وأوصاف خيارات المنتج (${prod.variants?.length} خيارات متاحة):` : `Ürün Seçenekleri ve Açıklamaları (${prod.variants?.length}):`}</span>
                                        </h5>
                                        <button
                                          type="button"
                                          onClick={() => handleOpenEditor(prod)}
                                          className="text-[10px] text-indigo-600 hover:underline font-bold flex items-center gap-1 cursor-pointer"
                                        >
                                          <i className="fas fa-pen-to-square"></i>
                                          <span>{lang === 'ar' ? 'تعديل الخيارات' : 'Varyantları Düzenle'}</span>
                                        </button>
                                      </div>
                                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 text-start">
                                        {prod.variants?.map((v, vIdx) => (
                                          <div key={v.id || vIdx} className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/60 text-xs space-y-1.5">
                                            <div className="flex items-center justify-between font-bold text-slate-800">
                                              <span>{v.nameAr}</span>
                                              <span dir="ltr" className="font-mono text-emerald-600 font-black">{v.price} ₺</span>
                                            </div>
                                            <div className="text-[10px] text-slate-500 font-mono">
                                              SKU: {v.sku || v.id} {v.ebat ? `| 📐 ${v.ebat}` : ''} {v.material ? `| 🧵 ${v.material}` : ''}
                                            </div>
                                            {v.descAr ? (
                                              <p className="text-[11px] text-slate-600 bg-white p-2 rounded border border-slate-100 leading-relaxed whitespace-pre-line">
                                                📝 {v.descAr}
                                              </p>
                                            ) : (
                                              <p className="text-[10px] text-slate-400 italic">
                                                {lang === 'ar' ? 'لا يوجد وصف منفصل (يتبع الوصف العام)' : 'Özel açıklama yok'}
                                              </p>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })
        )}
        </div>
      )}

      {/* UNIFIED SINGLE-WINDOW PRODUCT & OPTIONS EDITOR MODAL (Disabled in favor of full page editor) */}
      {false && (
        <div className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 text-start">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-6 shadow-2xl border border-slate-100 space-y-6 my-auto animate-scale-up max-h-[92vh] overflow-y-auto custom-scrollbar">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 text-lg">
                  <i className="fas fa-box-open"></i>
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    {editingProduct
                      ? (lang === 'ar' ? `تعديل المنتج: ${editingProduct.nameAr}` : `Ürünü Düzenle: ${editingProduct.nameTr}`)
                      : (lang === 'ar' ? 'إضافة منتج جديد للكتالوج' : 'Yeni Ürün Ekle')}
                  </h3>
                  <p className="text-xs text-slate-400 font-medium">
                    {lang === 'ar'
                      ? 'نافذة شاملة لإدارة الأسعار، الخيارات والمقاسات، الموردين والصور في مكان واحد'
                      : 'Tüm ürün detayları ve varyantları tek pencereden yönetin'}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setIsEditorOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-400 hover:text-slate-600 flex items-center justify-center transition cursor-pointer"
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            </div>

            <form onSubmit={handleSaveProductForm} className="space-y-6 text-xs">
              {/* Section 1: Basic Details */}
              <div className="space-y-3">
                <h4 className="font-black text-slate-900 text-xs flex items-center gap-2 border-b border-slate-100 pb-2">
                  <i className="fas fa-info-circle text-emerald-600"></i>
                  <span>{lang === 'ar' ? '1. البيانات الأساسية والهوية' : '1. Temel Bilgiler'}</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'اسم المنتج (العربي) *' : 'Ürün Adı (Arapça) *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={formNameAr}
                      onChange={(e) => setFormNameAr(e.target.value)}
                      placeholder="مثال: كرت شخصي فاخر 350 غرام"
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold focus:border-emerald-500 focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'اسم المنتج (التركي) *' : 'Ürün Adı (Türkçe) *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={formNameTr}
                      onChange={(e) => setFormNameTr(e.target.value)}
                      placeholder="Örn: Lüks Kartvizit 350gr Mat Kuşe"
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold focus:border-emerald-500 focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'القسم الرئيسي (Folder)' : 'Ana Kategori'}
                    </label>
                    <select
                      value={formCatId}
                      onChange={(e) => setFormCatId(Number(e.target.value))}
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold bg-slate-50 focus:border-emerald-500 focus:outline-hidden"
                    >
                      {CATEGORIES.map(c => (
                        <option key={c.id} value={c.id}>
                          {lang === 'ar' ? c.nameAr : c.nameTr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'كود المنتج (SKU)' : 'Ürün Kodu (SKU)'}
                    </label>
                    <input
                      type="text"
                      value={formSku}
                      onChange={(e) => setFormSku(e.target.value)}
                      placeholder="SKU-..."
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-mono font-bold focus:border-emerald-500 focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'القسم الفرعي (Sub-Category)' : 'Alt Kategori'}
                    </label>
                    <input
                      type="text"
                      value={formSubCatName}
                      onChange={(e) => setFormSubCatName(e.target.value)}
                      placeholder="مثال: كروت سلفان مطفي، أرمات مضيئة..."
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold focus:border-emerald-500 focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'نوع المنتج' : 'Ürün Tipi'}
                    </label>
                    <select
                      value={formProductType}
                      onChange={(e) => setFormProductType(e.target.value as any)}
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold bg-slate-50 focus:border-emerald-500 focus:outline-hidden"
                    >
                      <option value="منتج">{lang === 'ar' ? 'منتج عادي مفرد' : 'Tekil Ürün'}</option>
                      <option value="أب">{lang === 'ar' ? 'منتج أب (يحتوي خيارات ومقاسات)' : 'Ana Ürün (Varyantlı)'}</option>
                      <option value="متغير">{lang === 'ar' ? 'متغير تابع لمنتج أب' : 'Alt Varyant'}</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Section 2: Pricing & Wholesale Cost */}
              <div className="space-y-3">
                <h4 className="font-black text-slate-900 text-xs flex items-center gap-2 border-b border-slate-100 pb-2">
                  <i className="fas fa-tag text-emerald-600"></i>
                  <span>{lang === 'ar' ? '2. الأسعار والتكلفة وهوامش الربح' : '2. Fiyatlandırma & Maliyet'}</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'سعر البيع (₺TRY) *' : 'Satış Fiyatı (₺TRY) *'}
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={formPrice}
                      onChange={(e) => setFormPrice(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-mono font-black text-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'طريقة التسعير' : 'Fiyatlandırma Modu'}
                    </label>
                    <select
                      value={formPricingMode}
                      onChange={(e) => setFormPricingMode(e.target.value as any)}
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                    >
                      <option value="unit">{lang === 'ar' ? 'بالقطعة / الباقة (Unit)' : 'Adet Başı'}</option>
                      <option value="area">{lang === 'ar' ? 'بالمتر المربع (m² Area)' : 'Metrekare (m²)'}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'سعر التكلفة الداخلي (₺TRY)' : 'Maliyet (₺TRY)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={formCostPriceTRY}
                      onChange={(e) => setFormCostPriceTRY(e.target.value)}
                      placeholder="اختياري"
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-mono text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'الكمية في المخزون' : 'Stok Miktarı'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={formStock}
                      onChange={(e) => setFormStock(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-mono font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                    />
                  </div>
                </div>

                {/* Supplier Comparison Section */}
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="font-black text-slate-800 text-xs flex items-center gap-2">
                      <i className="fas fa-print text-emerald-600"></i>
                      <span>{lang === 'ar' ? 'أسعار التكلفة لدى المطابع والموردين المعتمدين (سري للأدمن):' : 'Tedarikçi & Matbaa Maliyet Fiyatları:'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setFormCustomSuppliers(prev => [
                          ...prev,
                          { id: `cs_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`, name: '', code: '', url: '', costTRY: '', costUSD: '' }
                        ]);
                      }}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[11px] font-black transition flex items-center gap-1 cursor-pointer shadow-2xs"
                    >
                      <i className="fas fa-plus text-[10px]"></i>
                      <span>{lang === 'ar' ? 'إضافة مطبعة إضافية' : 'Ek Matbaa Ekle'}</span>
                    </button>
                  </div>

                  {/* المطبوعات الورقية: Turmatsan -> SENTEZ -> Toraman */}
                  <div className="space-y-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-100/80 text-amber-900 border border-amber-300 text-[11px] font-black">
                      <i className="fas fa-book-open text-amber-700 text-[10px]"></i>
                      <span>{lang === 'ar' ? 'المطبوعات الورقية' : 'Kağıt & Ofset Matbaa'}</span>
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {/* 1. سعر Turmatsan */}
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-1">
                        <label className="text-[11px] font-extrabold text-slate-800 block">سعر Turmatsan (₺)</label>
                        <input
                          type="number"
                          placeholder="سعر Turmatsan (₺)"
                          value={formSupplierTurmatsanCostTRY}
                          onChange={(e) => setFormSupplierTurmatsanCostTRY(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs font-mono font-bold"
                        />
                      </div>

                      {/* 2. سعر SENTEZ */}
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-1">
                        <label className="text-[11px] font-extrabold text-slate-800 block">سعر SENTEZ (₺)</label>
                        <input
                          type="number"
                          placeholder="سعر SENTEZ (₺)"
                          value={formSupplierSentezCostTRY}
                          onChange={(e) => setFormSupplierSentezCostTRY(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs font-mono font-bold"
                        />
                      </div>

                      {/* 3. سعر Toraman */}
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-1">
                        <label className="text-[11px] font-extrabold text-slate-800 block">سعر Toraman (₺)</label>
                        <input
                          type="number"
                          placeholder="سعر Toraman (₺)"
                          value={formSupplierToramanCostTRY}
                          onChange={(e) => setFormSupplierToramanCostTRY(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-xs font-mono font-bold"
                        />
                      </div>
                    </div>
                  </div>

                  {/* مطبوعات الديجيتال: Vinilturk -> teknobaski -> Prestij -> rif */}
                  <div className="space-y-2 pt-2 border-t border-slate-200/80">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-100/80 text-indigo-900 border border-indigo-300 text-[11px] font-black">
                      <i className="fas fa-print text-indigo-700 text-[10px]"></i>
                      <span>{lang === 'ar' ? 'مطبوعات الديجيتال' : 'Dijital Baskı Matbaaları'}</span>
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {/* 1. سعر Vinilturk */}
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-1.5">
                        <label className="text-[11px] font-extrabold text-slate-800 block">سعر Vinilturk (₺ / $)</label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="number"
                            placeholder="₺ TRY"
                            value={formSupplierVinilturkCostTRY}
                            onChange={(e) => setFormSupplierVinilturkCostTRY(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold"
                          />
                          <input
                            type="number"
                            placeholder="$ USD"
                            value={formSupplierVinilturkCostUSD}
                            onChange={(e) => setFormSupplierVinilturkCostUSD(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold"
                          />
                        </div>
                      </div>

                      {/* 2. سعر teknobaski */}
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-1.5">
                        <label className="text-[11px] font-extrabold text-slate-800 block">سعر teknobaski (₺ / $)</label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="number"
                            placeholder="₺ TRY"
                            value={formSupplierTeknobaskiCostTRY}
                            onChange={(e) => setFormSupplierTeknobaskiCostTRY(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold"
                          />
                          <input
                            type="number"
                            placeholder="$ USD"
                            value={formSupplierTeknobaskiCostUSD}
                            onChange={(e) => setFormSupplierTeknobaskiCostUSD(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold"
                          />
                        </div>
                      </div>

                      {/* 3. سعر Prestij */}
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-1.5">
                        <label className="text-[11px] font-extrabold text-slate-800 block">سعر Prestij (₺ / $)</label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="number"
                            placeholder="₺ TRY"
                            value={formSupplierPrestijCostTRY}
                            onChange={(e) => setFormSupplierPrestijCostTRY(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold"
                          />
                          <input
                            type="number"
                            placeholder="$ USD"
                            value={formSupplierPrestijCostUSD}
                            onChange={(e) => setFormSupplierPrestijCostUSD(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold"
                          />
                        </div>
                      </div>

                      {/* 4. سعر rif */}
                      <div className="bg-white p-2.5 rounded-xl border border-slate-200 space-y-1.5">
                        <label className="text-[11px] font-extrabold text-slate-800 block">سعر rif (₺ / $)</label>
                        <div className="grid grid-cols-2 gap-1.5">
                          <input
                            type="number"
                            placeholder="₺ TRY"
                            value={formSupplierRifCostTRY}
                            onChange={(e) => setFormSupplierRifCostTRY(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold"
                          />
                          <input
                            type="number"
                            placeholder="$ USD"
                            value={formSupplierRifCostUSD}
                            onChange={(e) => setFormSupplierRifCostUSD(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Dynamic Custom Suppliers */}
                  {formCustomSuppliers.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-slate-200">
                      <span className="text-[11px] font-extrabold text-slate-700 block">
                        {lang === 'ar' ? 'المطابع الإضافية المخصصة لهذا المنتج:' : 'Ekstra Özel Matbaalar:'}
                      </span>
                      <div className="space-y-2">
                        {formCustomSuppliers.map((cs, idx) => {
                          const safeRowUrl = sanitizeExternalSupplierUrl(cs.url);
                          return (
                            <div key={cs.id} className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-xl border border-slate-200 shadow-2xs">
                              <input
                                type="text"
                                placeholder="اسم المطبعة / المورد"
                                value={cs.name}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setFormCustomSuppliers(prev => {
                                    const next = [...prev];
                                    next[idx] = { ...next[idx], name: val };
                                    return next;
                                  });
                                }}
                                className="flex-1 min-w-[130px] bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-bold"
                              />
                              <input
                                type="text"
                                dir="ltr"
                                placeholder="كود المورد"
                                value={cs.code}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setFormCustomSuppliers(prev => {
                                    const next = [...prev];
                                    next[idx] = { ...next[idx], code: val };
                                    return next;
                                  });
                                }}
                                className="w-28 bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold"
                              />
                              <div className="flex items-center gap-1 flex-1 min-w-[170px]">
                                <input
                                  type="url"
                                  dir="ltr"
                                  placeholder="رابط المورد (https://...)"
                                  value={cs.url}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setFormCustomSuppliers(prev => {
                                      const next = [...prev];
                                      next[idx] = { ...next[idx], url: val };
                                      return next;
                                    });
                                  }}
                                  className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono"
                                />
                                {safeRowUrl && (
                                  <a
                                    href={safeRowUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-2 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold shrink-0"
                                    title={lang === 'ar' ? 'فتح رابط المورد' : 'Linki Aç'}
                                  >
                                    <i className="fas fa-external-link-alt text-[10px]"></i>
                                  </a>
                                )}
                              </div>
                              <input
                                type="number"
                                placeholder="التكلفة (₺TRY)"
                                value={cs.costTRY}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setFormCustomSuppliers(prev => {
                                    const next = [...prev];
                                    next[idx] = { ...next[idx], costTRY: val };
                                    return next;
                                  });
                                }}
                                className="w-24 bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold"
                              />
                              <input
                                type="number"
                                placeholder="التكلفة ($USD)"
                                value={cs.costUSD}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setFormCustomSuppliers(prev => {
                                    const next = [...prev];
                                    next[idx] = { ...next[idx], costUSD: val };
                                    return next;
                                  });
                                }}
                                className="w-24 bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-xs font-mono font-bold"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setFormCustomSuppliers(prev => prev.filter((_, i) => i !== idx));
                                }}
                                className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg"
                              >
                                <i className="fas fa-trash text-xs"></i>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Section 3: Physical Specifications */}
              <div className="space-y-3">
                <h4 className="font-black text-slate-900 text-xs flex items-center gap-2 border-b border-slate-100 pb-2">
                  <i className="fas fa-ruler-combined text-emerald-600"></i>
                  <span>{lang === 'ar' ? '3. المواصفات الفنية والقياسات' : '3. Teknik Özellikler & Ölçüler'}</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'المقاس / الأبعاد (Ebat)' : 'Ölçü / Ebat'}
                    </label>
                    <input
                      type="text"
                      value={formEbat}
                      onChange={(e) => setFormEbat(e.target.value)}
                      placeholder="مثال: 8.5x5.5 سم أو 50x70 سم"
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'المادة والخامة (Material)' : 'Materyal & Malzeme'}
                    </label>
                    <input
                      type="text"
                      value={formMaterial}
                      onChange={(e) => setFormMaterial(e.target.value)}
                      placeholder="مثال: فينيل ألماني، ورق كوشيه 350غ"
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'وقت التجهيز والتنفيذ' : 'Hazırlık Süresi'}
                    </label>
                    <input
                      type="text"
                      value={formPrepTime}
                      onChange={(e) => setFormPrepTime(e.target.value)}
                      placeholder="مثال: 2-3 أيام عمل"
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'الوحدة / الملاحظة' : 'Birim Notu'}
                    </label>
                    <input
                      type="text"
                      value={formUnitNote}
                      onChange={(e) => setFormUnitNote(e.target.value)}
                      placeholder="مثال: 1000 كرت، قطعة، م²"
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                    />
                  </div>
                </div>
              </div>

              {/* Section 4: Options / Variants Manager (CRITICAL IN-WINDOW MANAGEMENT) */}
              <div className="space-y-3 bg-indigo-50/40 border border-indigo-100 rounded-2xl p-4">
                <div className="flex items-center justify-between border-b border-indigo-100 pb-3">
                  <div className="flex items-center gap-2">
                    <i className="fas fa-layer-group text-indigo-600"></i>
                    <div>
                      <h4 className="font-black text-slate-950 text-xs">
                        {lang === 'ar' ? '4. خيارات ومقاسات المنتج (Product Variants & Options)' : '4. Ürün Varyantları'}
                      </h4>
                      <p className="text-[11px] text-indigo-600 font-medium">
                        {lang === 'ar'
                          ? `لديك (${formVariants.length}) خيار مضاف لهذا المنتج`
                          : `Bu ürüne ait (${formVariants.length}) varyant bulunmaktadır`}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingVariantIndex(null);
                      setNewVarNameAr('');
                      setNewVarNameTr('');
                      setNewVarSku(`${formSku || 'VAR'}-${formVariants.length + 1}`);
                      setNewVarPrice(formPrice);
                      setNewVarCostTRY('');
                      setNewVarEbat(formEbat);
                      setNewVarMaterial(formMaterial);
                      setNewVarStock(100);
                      setShowVariantForm(true);
                    }}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <i className="fas fa-plus text-[10px]"></i>
                    <span>{lang === 'ar' ? 'إضافة مقاس / خيار جديد' : 'Yeni Varyant Ekle'}</span>
                  </button>
                </div>

                {/* Variant List Table */}
                {formVariants.length > 0 ? (
                  <div className="bg-white rounded-xl border border-indigo-100 overflow-hidden">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-indigo-50/70 border-b border-indigo-100 text-[10px] font-black text-slate-900">
                          <th className="p-2.5 text-start">{lang === 'ar' ? 'اسم الخيار (عربي / تركي)' : 'Varyant Adı'}</th>
                          <th className="p-2.5 text-start">{lang === 'ar' ? 'كود SKU' : 'SKU'}</th>
                          <th className="p-2.5 text-start">{lang === 'ar' ? 'المقاس / الخامة' : 'Ölçü / Materyal'}</th>
                          <th className="p-2.5 text-start">{lang === 'ar' ? 'سعر البيع' : 'Satış Fiyatı'}</th>
                          <th className="p-2.5 text-start">{lang === 'ar' ? 'التكلفة' : 'Maliyet'}</th>
                          <th className="p-2.5 text-start">{lang === 'ar' ? 'المخزون' : 'Stok'}</th>
                          <th className="p-2.5 text-end">{lang === 'ar' ? 'إجراء' : 'İşlem'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-indigo-50">
                        {formVariants.map((v, i) => (
                          <tr key={i} className="hover:bg-indigo-50/30">
                            <td className="p-2.5 font-bold text-slate-800">
                              <div>{v.nameAr}</div>
                              <div className="text-[10px] text-slate-400 font-normal">{v.nameTr}</div>
                            </td>
                            <td className="p-2.5 font-mono font-bold text-slate-600">{v.sku || v.id}</td>
                            <td className="p-2.5 text-slate-600">{v.ebat || v.material || '-'}</td>
                            <td dir="ltr" className="p-2.5 font-mono font-black text-emerald-600">{v.price} ₺</td>
                            <td dir="ltr" className="p-2.5 font-mono text-slate-500">{v.costPriceTRY ? `${v.costPriceTRY} ₺` : '-'}</td>
                            <td className="p-2.5 font-mono">{v.stock ?? 100}</td>
                            <td className="p-2.5 text-end">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleEditVariant(v, i)}
                                  className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg"
                                >
                                  <i className="fas fa-edit"></i>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteVariant(i)}
                                  className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                                >
                                  <i className="fas fa-trash"></i>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-slate-400 text-xs italic text-center py-2">
                    {lang === 'ar'
                      ? 'لا توجد خيارات فرعية لهذا المنتج بعد. يمكنك إضافتها بسهولة عبر الزر أعلاه (مثال: مقاسات مختلفة، خامات، ألوان).'
                      : 'Bu ürüne ait varyant bulunmamaktadır.'}
                  </p>
                )}

                {/* Sub-form for adding / editing a variant */}
                {showVariantForm && (
                  <div className="bg-white p-4 rounded-2xl border border-indigo-200 space-y-3 mt-3 shadow-sm animate-fade-in">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <span className="font-black text-slate-900 text-xs">
                        {editingVariantIndex !== null ? (lang === 'ar' ? 'تعديل الخيار' : 'Varyantı Düzenle') : (lang === 'ar' ? 'إضافة خيار جديد' : 'Yeni Varyant')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowVariantForm(false)}
                        className="text-slate-400 hover:text-slate-600"
                      >
                        <i className="fas fa-times"></i>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-700 text-[11px] mb-1">{lang === 'ar' ? 'اسم الخيار (عربي) *' : 'Varyant Adı (Ar)'}</label>
                        <input
                          type="text"
                          value={newVarNameAr}
                          onChange={(e) => setNewVarNameAr(e.target.value)}
                          placeholder="مثال: مقاس 35x50 سم"
                          className="w-full border border-slate-200 rounded-lg p-2 text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 text-[11px] mb-1">{lang === 'ar' ? 'اسم الخيار (تركي) *' : 'Varyant Adı (Tr)'}</label>
                        <input
                          type="text"
                          value={newVarNameTr}
                          onChange={(e) => setNewVarNameTr(e.target.value)}
                          placeholder="Örn: 35x50 cm Ebat"
                          className="w-full border border-slate-200 rounded-lg p-2 text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 text-[11px] mb-1">{lang === 'ar' ? 'كود SKU للمتغير' : 'Varyant SKU'}</label>
                        <input
                          type="text"
                          value={newVarSku}
                          onChange={(e) => setNewVarSku(e.target.value)}
                          className="w-full border border-slate-200 rounded-lg p-2 text-xs font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 text-[11px] mb-1">{lang === 'ar' ? 'سعر البيع (₺TRY)' : 'Fiyat'}</label>
                        <input
                          type="number"
                          value={newVarPrice}
                          onChange={(e) => setNewVarPrice(e.target.value)}
                          className="w-full border border-slate-200 rounded-lg p-2 text-xs font-mono font-black text-emerald-600"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 text-[11px] mb-1">{lang === 'ar' ? 'التكلفة (₺TRY)' : 'Maliyet'}</label>
                        <input
                          type="number"
                          value={newVarCostTRY}
                          onChange={(e) => setNewVarCostTRY(e.target.value)}
                          placeholder="اختياري"
                          className="w-full border border-slate-200 rounded-lg p-2 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 text-[11px] mb-1">{lang === 'ar' ? 'المقاس / الأبعاد' : 'Ölçü'}</label>
                        <input
                          type="text"
                          value={newVarEbat}
                          onChange={(e) => setNewVarEbat(e.target.value)}
                          placeholder="مثال: 50x70 سم"
                          className="w-full border border-slate-200 rounded-lg p-2 text-xs"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setShowVariantForm(false)}
                        className="px-3 py-1.5 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold"
                      >
                        {lang === 'ar' ? 'إلغاء' : 'İptal'}
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveVariant}
                        className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                      >
                        {lang === 'ar' ? 'حفظ الخيار' : 'Varyantı Kaydet'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Section 5: Image & Cloudinary / AI */}
              <div className="space-y-3">
                <h4 className="font-black text-slate-900 text-xs flex items-center gap-2 border-b border-slate-100 pb-2">
                  <i className="fas fa-image text-emerald-600"></i>
                  <span>{lang === 'ar' ? '5. صورة المنتج (Cloudinary مباشر)' : '5. Ürün Görseli'}</span>
                </h4>

                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={formImage}
                      onChange={(e) => {
                        const v = e.target.value;
                        setFormImage(v);
                        setFormImages((prev) => {
                          if (prev.length === 0) return v.trim() ? [v] : [];
                          const next = [...prev];
                          next[0] = v;
                          return next;
                        });
                      }}
                      placeholder="https://res.cloudinary.com/..."
                      className="flex-1 border border-slate-200 rounded-xl p-2.5 text-xs font-mono focus:border-emerald-500 focus:outline-hidden"
                    />
                    <label className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer shrink-0 transition shadow-xs">
                      <i className={`fas ${isUploadingImage ? 'fa-spinner fa-spin text-amber-400' : 'fa-cloud-arrow-up text-amber-400'}`}></i>
                      <span>{lang === 'ar' ? 'استبدال / رفع رئيسية' : 'Ana Görsel Yükle'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={isUploadingImage}
                        onChange={(e) => {
                          if (e.target.files?.[0]) handleUploadImageFile(e.target.files[0]);
                        }}
                      />
                    </label>
                  </div>

                  {renderMultiGallerySection(true)}

                  {(formQuantityVariantsInfo.hasQuantityVariants || formQuantitySiblings.length > 0 || formSameModelSiblings.length > 0) && (
                    <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-2xl space-y-2 text-[11px]">
                      {formQuantityVariantsInfo.hasQuantityVariants && (
                        <div className="flex items-start gap-2 text-emerald-900 font-bold">
                          <i className="fas fa-link text-emerald-600 mt-0.5 shrink-0"></i>
                          <span>
                            {lang === 'ar'
                              ? `منتج واحد بـ ${formQuantityVariantsInfo.quantityVariants.length} أعداد (${formQuantityVariantsInfo.labels.join(' • ')}) — الصورة تتوزع تلقائياً على جميع هذه الأعداد.`
                              : `${formQuantityVariantsInfo.quantityVariants.length} adet seçeneği tek ürün olarak algılandı — görsel tüm adetlere otomatik uygulanır.`}
                          </span>
                        </div>
                      )}
                      {formImage.trim() && !isPlaceholderImage(formImage) && (formQuantitySiblings.length > 0 || formSameModelSiblings.length > 0) && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-emerald-200/70">
                          {formQuantitySiblings.length > 0 && (
                            <button
                              type="button"
                              disabled={isDistributingFormImage}
                              onClick={() => handleDistributeFormImageToSiblings(formQuantitySiblings, 'نفس المنتج بأعداد أخرى', 'Aynı Ürün Farklı Adetler')}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-black flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                            >
                              <i className={`fas ${isDistributingFormImage ? 'fa-spinner fa-spin' : 'fa-copy'}`}></i>
                              <span>
                                {lang === 'ar'
                                  ? `تعميم على ${formQuantitySiblings.length} منتج مطابق (فرق العدد فقط)`
                                  : `Aynı ürüne (${formQuantitySiblings.length}) uygula`}
                              </span>
                            </button>
                          )}
                          {formSameModelSiblings.length > 0 && (
                            <button
                              type="button"
                              disabled={isDistributingFormImage}
                              onClick={() => handleDistributeFormImageToSiblings(formSameModelSiblings, 'نفس الموديل بمقاسات أخرى', 'Aynı Model Farklı Ebatlar')}
                              className="px-2.5 py-1 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-[10px] font-black flex items-center gap-1 transition cursor-pointer disabled:opacity-50"
                            >
                              <i className={`fas ${isDistributingFormImage ? 'fa-spinner fa-spin' : 'fa-layer-group'}`}></i>
                              <span>
                                {lang === 'ar'
                                  ? `تعميم على نفس الموديل بكل المقاسات (${formSameModelSiblings.length})`
                                  : `Aynı model tüm ebatlara (${formSameModelSiblings.length})`}
                              </span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Section 6: Descriptions & AI Translation */}
              <div className="space-y-4 bg-slate-50/50 border border-slate-200/90 rounded-2xl p-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200/80 pb-3">
                  <div>
                    <h4 className="font-black text-slate-900 text-xs sm:text-sm flex items-center gap-2">
                      <i className="fas fa-pen-nib text-emerald-600"></i>
                      <span>{lang === 'ar' ? '6. الوصف والشرح التسويقي الاحترافي' : '6. Ürün Açıklaması'}</span>
                    </h4>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      {lang === 'ar' ? 'توليد نصوص إعلانية بتصاميم متعددة مع إمكانية إعادة التوليد والترجمة التلقائية.' : 'AI destekli açıklama oluşturma ve çift dilli çeviri.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {/* Both Languages Button */}
                    <button
                      type="button"
                      onClick={handleGenerateBothAiDescriptions}
                      disabled={isGeneratingBothAi || isGeneratingAiDescAr || isGeneratingAiDescTr}
                      className="px-2.5 py-1 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white rounded-lg text-[10px] font-black shadow-2xs flex items-center gap-1 transition cursor-pointer active:scale-95 disabled:opacity-50"
                      title={lang === 'ar' ? 'توليد الوصفين معاً (عربي + تركي)' : 'İki dilde açıklama üret'}
                    >
                      <i className={`fas ${isGeneratingBothAi ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`}></i>
                      <span>{lang === 'ar' ? 'توليد الوصفين معاً ✨' : 'İki Dilde Üret ✨'}</span>
                    </button>

                    {/* Arabic Generation / Retry */}
                    <button
                      type="button"
                      onClick={() => handleGenerateAiDescription('ar')}
                      disabled={isGeneratingAiDescAr || isGeneratingBothAi}
                      className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300/80 rounded-lg text-[10px] font-bold flex items-center gap-1 transition cursor-pointer active:scale-95 disabled:opacity-50"
                    >
                      <i className={`fas ${isGeneratingAiDescAr ? 'fa-spinner fa-spin' : 'fa-rotate'}`}></i>
                      <span>{lang === 'ar' ? (retryCountAr > 0 ? `إعادة العربي (#${retryCountAr + 1})` : 'توليد عربي (AI)') : 'Arapça Üret'}</span>
                    </button>

                    {/* Turkish Generation / Retry */}
                    <button
                      type="button"
                      onClick={() => handleGenerateAiDescription('tr')}
                      disabled={isGeneratingAiDescTr || isGeneratingBothAi}
                      className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-slate-900 border border-blue-300/80 rounded-lg text-[10px] font-bold flex items-center gap-1 transition cursor-pointer active:scale-95 disabled:opacity-50"
                    >
                      <i className={`fas ${isGeneratingAiDescTr ? 'fa-spinner fa-spin' : 'fa-rotate'}`}></i>
                      <span>{lang === 'ar' ? (retryCountTr > 0 ? `إعادة التركي (#${retryCountTr + 1})` : 'توليد تركي (AI)') : 'Türkçe Üret'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Arabic Box */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block font-black text-slate-800 text-xs flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                        <span>{lang === 'ar' ? 'الوصف (باللغة العربية)' : 'Açıklama (Arapça)'}</span>
                      </label>

                      {formDescTr?.trim() && (
                        <button
                          type="button"
                          onClick={() => handleTranslateDescription('tr')}
                          disabled={isTranslatingDesc}
                          className="text-[11px] font-bold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200/80 px-1.5 py-0.5 rounded-md transition flex items-center gap-1 cursor-pointer"
                        >
                          <i className={`fas ${isTranslatingDesc ? 'fa-spinner fa-spin' : 'fa-language'}`}></i>
                          <span>{lang === 'ar' ? 'ترجمة من التركية 🌐' : 'Türkçeden Çevir'}</span>
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={4}
                      value={formDescAr}
                      onChange={(e) => setFormDescAr(e.target.value)}
                      placeholder="اكتب مواصفات المنتج ومميزاته بالتفصيل..."
                      className="w-full border border-slate-200/90 bg-white rounded-xl p-2.5 text-xs font-medium focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200 focus:outline-hidden leading-relaxed shadow-2xs"
                    />
                  </div>

                  {/* Turkish Box */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block font-black text-slate-800 text-xs flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                        <span>{lang === 'ar' ? 'الوصف (باللغة التركية)' : 'Açıklama (Türkçe)'}</span>
                      </label>

                      {formDescAr?.trim() && (
                        <button
                          type="button"
                          onClick={() => handleTranslateDescription('ar')}
                          disabled={isTranslatingDesc}
                          className="text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 px-1.5 py-0.5 rounded-md transition flex items-center gap-1 cursor-pointer"
                        >
                          <i className={`fas ${isTranslatingDesc ? 'fa-spinner fa-spin' : 'fa-language'}`}></i>
                          <span>{lang === 'ar' ? 'ترجمة من العربية 🌐' : 'Arapçadan Çevir'}</span>
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={4}
                      value={formDescTr}
                      onChange={(e) => setFormDescTr(e.target.value)}
                      placeholder="Ürün özelliklerini detaylı yazın..."
                      className="w-full border border-slate-200/90 bg-white rounded-xl p-2.5 text-xs font-medium focus:border-blue-500 focus:ring-2 focus:ring-blue-200 focus:outline-hidden leading-relaxed shadow-2xs"
                    />
                  </div>
                </div>
              </div>

              {/* Section 6B: Expanded Product Description */}
              <div className="space-y-3 bg-slate-50/70 border border-slate-200/90 rounded-2xl p-4">
                <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                  <h4 className="font-black text-slate-900 text-xs sm:text-sm flex items-center gap-2">
                    <i className="fas fa-file-alt text-indigo-600"></i>
                    <span>{lang === 'ar' ? 'الوصف الموسّع والشامل للمنتج' : 'Detaylı & Genişletilmiş Ürün Açıklaması'}</span>
                  </h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Arabic Expanded Description */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block font-bold text-slate-700 text-xs">
                        {lang === 'ar' ? 'الوصف الموسّع (عربي)' : 'Genişletilmiş Açıklama (Arapça)'}
                      </label>
                      <button
                        type="button"
                        onClick={() => handleAiEnhanceField('expandedDescAr')}
                        disabled={Boolean(enhancingFields['expandedDescAr'])}
                        className="text-[11px] font-black text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 px-1.5 py-0.5 rounded flex items-center gap-1 transition cursor-pointer"
                      >
                        <i className={`fas ${enhancingFields['expandedDescAr'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-indigo-600`}></i>
                        <span>{lang === 'ar' ? 'عصا سحرية 🪄' : 'Sihirli Değnek 🪄'}</span>
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      value={formExpandedDescAr}
                      onChange={(e) => setFormExpandedDescAr(e.target.value)}
                      placeholder="وصف تفصيلي شامل..."
                      className="w-full border border-slate-300 rounded-xl p-2.5 text-xs bg-white focus:outline-hidden leading-relaxed shadow-2xs"
                    />
                  </div>

                  {/* Turkish Expanded Description */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block font-bold text-slate-700 text-xs">
                        {lang === 'ar' ? 'الوصف الموسّع (تركي)' : 'Genişletilmiş Açıklama (Türkçe)'}
                      </label>
                      <button
                        type="button"
                        onClick={() => handleAiEnhanceField('expandedDescTr')}
                        disabled={Boolean(enhancingFields['expandedDescTr'])}
                        className="text-[11px] font-black text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 px-1.5 py-0.5 rounded flex items-center gap-1 transition cursor-pointer"
                      >
                        <i className={`fas ${enhancingFields['expandedDescTr'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-indigo-600`}></i>
                        <span>{lang === 'ar' ? 'عصا سحرية 🪄' : 'Sihirli Değnek 🪄'}</span>
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      value={formExpandedDescTr}
                      onChange={(e) => setFormExpandedDescTr(e.target.value)}
                      placeholder="Genişletilmiş ürün açıklaması..."
                      className="w-full border border-slate-300 rounded-xl p-2.5 text-xs bg-white focus:outline-hidden leading-relaxed shadow-2xs"
                    />
                  </div>
                </div>
              </div>

              {/* Section 6C: SEO Fields */}
              <div className="space-y-3 bg-purple-50/40 border border-purple-100 rounded-2xl p-4">
                <div className="flex items-center justify-between border-b border-purple-100 pb-2">
                  <h4 className="font-black text-slate-900 text-xs flex items-center gap-2">
                    <i className="fas fa-search text-purple-600"></i>
                    <span>{lang === 'ar' ? 'تحسين محركات البحث والـ SEO' : 'SEO Ayarları'}</span>
                  </h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* SEO Title */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block font-bold text-slate-700 text-xs">
                        {lang === 'ar' ? 'عنوان SEO Title' : 'SEO Başlığı'}
                      </label>
                      <button
                        type="button"
                        onClick={() => handleAiEnhanceField('seoTitle')}
                        disabled={Boolean(enhancingFields['seoTitle'])}
                        className="text-[11px] font-black text-purple-700 bg-purple-100 hover:bg-purple-200 border border-purple-200 px-1.5 py-0.5 rounded flex items-center gap-1 transition cursor-pointer"
                      >
                        <i className={`fas ${enhancingFields['seoTitle'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-purple-600`}></i>
                        <span>{lang === 'ar' ? 'عصا سحرية 🪄' : 'Sihirli Değnek 🪄'}</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={formSeoTitle}
                      onChange={(e) => setFormSeoTitle(e.target.value)}
                      placeholder="عنوان SEO..."
                      className="w-full border border-slate-300 rounded-xl p-2 text-xs font-bold bg-white focus:outline-hidden shadow-2xs"
                    />
                  </div>

                  {/* SEO Keywords */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block font-bold text-slate-700 text-xs">
                        {lang === 'ar' ? 'الكلمات المفتاحية Keywords' : 'Anahtar Kelimeler'}
                      </label>
                      <button
                        type="button"
                        onClick={() => handleAiEnhanceField('keywords')}
                        disabled={Boolean(enhancingFields['keywords'])}
                        className="text-[11px] font-black text-purple-700 bg-purple-100 hover:bg-purple-200 border border-purple-200 px-1.5 py-0.5 rounded flex items-center gap-1 transition cursor-pointer"
                      >
                        <i className={`fas ${enhancingFields['keywords'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-purple-600`}></i>
                        <span>{lang === 'ar' ? 'عصا سحرية 🪄' : 'Sihirli Değnek 🪄'}</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={formKeywords}
                      onChange={(e) => setFormKeywords(e.target.value)}
                      placeholder="كلمات مفتاحية..."
                      className="w-full border border-slate-300 rounded-xl p-2 text-xs font-bold bg-white focus:outline-hidden shadow-2xs"
                    />
                  </div>

                  {/* SEO Meta Description */}
                  <div className="col-span-1 sm:col-span-2 space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block font-bold text-slate-700 text-xs">
                        {lang === 'ar' ? 'وصف الميتا SEO Meta Description' : 'Meta Açıklaması'}
                      </label>
                      <button
                        type="button"
                        onClick={() => handleAiEnhanceField('seoMetaDesc')}
                        disabled={Boolean(enhancingFields['seoMetaDesc'])}
                        className="text-[11px] font-black text-purple-700 bg-purple-100 hover:bg-purple-200 border border-purple-200 px-1.5 py-0.5 rounded flex items-center gap-1 transition cursor-pointer"
                      >
                        <i className={`fas ${enhancingFields['seoMetaDesc'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-purple-600`}></i>
                        <span>{lang === 'ar' ? 'عصا سحرية 🪄' : 'Sihirli Değnek 🪄'}</span>
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={formSeoMetaDesc}
                      onChange={(e) => setFormSeoMetaDesc(e.target.value)}
                      placeholder="وصف ميتا..."
                      className="w-full border border-slate-300 rounded-xl p-2 text-xs bg-white focus:outline-hidden shadow-2xs"
                    />
                  </div>
                </div>
              </div>

              {/* Section 6D: Logistics Fields */}
              <div className="space-y-3 bg-amber-50/40 border border-amber-100 rounded-2xl p-4">
                <div className="flex items-center justify-between border-b border-amber-100 pb-2">
                  <h4 className="font-black text-slate-900 text-xs flex items-center gap-2">
                    <i className="fas fa-truck text-amber-600"></i>
                    <span>{lang === 'ar' ? 'الحقول اللوجستية ومعلومات الشحن والوزن' : 'Lojistik & Kargo'}</span>
                  </h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Prep Time */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block font-bold text-slate-700 text-xs">
                        {lang === 'ar' ? 'وقت التحضير Prep Time' : 'Hazırlık Süresi'}
                      </label>
                      <button
                        type="button"
                        onClick={() => handleAiEnhanceField('prepTime')}
                        disabled={Boolean(enhancingFields['prepTime'])}
                        className="text-[11px] font-black text-amber-800 bg-amber-100 hover:bg-amber-200 border border-amber-200 px-1.5 py-0.5 rounded flex items-center gap-1 transition cursor-pointer"
                      >
                        <i className={`fas ${enhancingFields['prepTime'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-amber-600`}></i>
                        <span>{lang === 'ar' ? 'عصا سحرية 🪄' : 'Sihirli Değnek 🪄'}</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={formPrepTime}
                      onChange={(e) => setFormPrepTime(e.target.value)}
                      placeholder="1-2 يوم عمل"
                      className="w-full border border-slate-300 rounded-xl p-2 text-xs font-bold bg-white focus:outline-hidden shadow-2xs"
                    />
                  </div>

                  {/* Weight in kg */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block font-bold text-slate-700 text-xs">
                        {lang === 'ar' ? 'الوزن (كجم)' : 'Ağırlık (Kg)'}
                      </label>
                      <button
                        type="button"
                        onClick={() => handleAiEnhanceField('weightKg')}
                        disabled={Boolean(enhancingFields['weightKg'])}
                        className="text-[11px] font-black text-amber-800 bg-amber-100 hover:bg-amber-200 border border-amber-200 px-1.5 py-0.5 rounded flex items-center gap-1 transition cursor-pointer"
                      >
                        <i className={`fas ${enhancingFields['weightKg'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-amber-600`}></i>
                        <span>{lang === 'ar' ? 'عصا سحرية 🪄' : 'Sihirli Değnek 🪄'}</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={formWeightKg}
                      onChange={(e) => setFormWeightKg(e.target.value)}
                      placeholder="0.5 كجم"
                      className="w-full border border-slate-300 rounded-xl p-2 text-xs font-bold bg-white focus:outline-hidden shadow-2xs"
                    />
                  </div>

                  {/* Shipping Info */}
                  <div className="col-span-1 sm:col-span-2 space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block font-bold text-slate-700 text-xs">
                        {lang === 'ar' ? 'معلومات الإنتاج والشحن' : 'Kargo Bilgisi'}
                      </label>
                      <button
                        type="button"
                        onClick={() => handleAiEnhanceField('shippingInfo')}
                        disabled={Boolean(enhancingFields['shippingInfo'])}
                        className="text-[11px] font-black text-amber-800 bg-amber-100 hover:bg-amber-200 border border-amber-200 px-1.5 py-0.5 rounded flex items-center gap-1 transition cursor-pointer"
                      >
                        <i className={`fas ${enhancingFields['shippingInfo'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-amber-600`}></i>
                        <span>{lang === 'ar' ? 'عصا سحرية 🪄' : 'Sihirli Değnek 🪄'}</span>
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={formShippingInfo}
                      onChange={(e) => setFormShippingInfo(e.target.value)}
                      placeholder="معلومات الشحن والإنتاج..."
                      className="w-full border border-slate-300 rounded-xl p-2 text-xs bg-white focus:outline-hidden shadow-2xs"
                    />
                  </div>
                </div>
              </div>

              {/* Section 6E: Internal Operations */}
              <div className="space-y-3 bg-slate-100/80 border border-slate-200 rounded-2xl p-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <h4 className="font-black text-slate-900 text-xs flex items-center gap-2">
                    <i className="fas fa-user-shield text-slate-700"></i>
                    <span>{lang === 'ar' ? 'الحقول الإدارية والعمليات الداخلية' : 'İç Operasyon'}</span>
                  </h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Supplier */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block font-bold text-slate-700 text-xs">
                        {lang === 'ar' ? 'المورد / المطبعة' : 'Tedarikçi'}
                      </label>
                      <button
                        type="button"
                        onClick={() => handleAiEnhanceField('supplier')}
                        disabled={Boolean(enhancingFields['supplier'])}
                        className="text-[11px] font-black text-slate-700 bg-slate-200 hover:bg-slate-300 border border-slate-300 px-1.5 py-0.5 rounded flex items-center gap-1 transition cursor-pointer"
                      >
                        <i className={`fas ${enhancingFields['supplier'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-slate-600`}></i>
                        <span>{lang === 'ar' ? 'عصا سحرية 🪄' : 'Sihirli Değnek 🪄'}</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={formSupplier}
                      onChange={(e) => setFormSupplier(e.target.value)}
                      placeholder="المورد..."
                      className="w-full border border-slate-300 rounded-xl p-2 text-xs font-bold bg-white focus:outline-hidden shadow-2xs"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                      <div>
                        <label className="block font-bold text-slate-600 text-[11px] mb-1">
                          {lang === 'ar' ? 'كود المورد (سري للأدمن)' : 'Tedarikçi Kodu'}
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={formSupplierCode}
                          onChange={(e) => setFormSupplierCode(e.target.value)}
                          placeholder="TRD-101..."
                          className="w-full border border-slate-300 rounded-xl p-2 text-xs font-mono font-bold bg-white focus:outline-hidden shadow-2xs"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-600 text-[11px] mb-1">
                          {lang === 'ar' ? 'رابط المورد (سري للأدمن)' : 'Tedarikçi URL'}
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            type="url"
                            dir="ltr"
                            value={formSupplierUrl}
                            onChange={(e) => setFormSupplierUrl(e.target.value)}
                            placeholder="https://..."
                            className="flex-1 border border-slate-300 rounded-xl p-2 text-xs font-mono bg-white focus:outline-hidden shadow-2xs"
                          />
                          {sanitizeExternalSupplierUrl(formSupplierUrl) && (
                            <a
                              href={sanitizeExternalSupplierUrl(formSupplierUrl)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 text-[11px] font-black shrink-0"
                              title={lang === 'ar' ? 'فتح رابط المورد' : 'Linki Aç'}
                            >
                              <i className="fas fa-external-link-alt text-[10px]"></i>
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Print Type */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block font-bold text-slate-700 text-xs">
                        {lang === 'ar' ? 'نوع المطبوعات' : 'Baskı Türü'}
                      </label>
                      <button
                        type="button"
                        onClick={() => handleAiEnhanceField('printType')}
                        disabled={Boolean(enhancingFields['printType'])}
                        className="text-[11px] font-black text-slate-700 bg-slate-200 hover:bg-slate-300 border border-slate-300 px-1.5 py-0.5 rounded flex items-center gap-1 transition cursor-pointer"
                      >
                        <i className={`fas ${enhancingFields['printType'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-slate-600`}></i>
                        <span>{lang === 'ar' ? 'عصا سحرية 🪄' : 'Sihirli Değnek 🪄'}</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={formPrintType}
                      onChange={(e) => setFormPrintType(e.target.value)}
                      placeholder="أوفست CMYK..."
                      className="w-full border border-slate-300 rounded-xl p-2 text-xs font-bold bg-white focus:outline-hidden shadow-2xs"
                    />
                  </div>

                  {/* Internal Notes */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block font-bold text-slate-700 text-xs">
                        {lang === 'ar' ? 'ملاحظات داخلية' : 'İç Notlar'}
                      </label>
                      <button
                        type="button"
                        onClick={() => handleAiEnhanceField('internalNotes')}
                        disabled={Boolean(enhancingFields['internalNotes'])}
                        className="text-[11px] font-black text-slate-700 bg-slate-200 hover:bg-slate-300 border border-slate-300 px-1.5 py-0.5 rounded flex items-center gap-1 transition cursor-pointer"
                      >
                        <i className={`fas ${enhancingFields['internalNotes'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-slate-600`}></i>
                        <span>{lang === 'ar' ? 'عصا سحرية 🪄' : 'Sihirli Değnek 🪄'}</span>
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={formInternalNotes}
                      onChange={(e) => setFormInternalNotes(e.target.value)}
                      placeholder="ملاحظات ورشة وربحية..."
                      className="w-full border border-slate-300 rounded-xl p-2 text-xs bg-white focus:outline-hidden shadow-2xs"
                    />
                  </div>

                  {/* Dev Notes */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="block font-bold text-slate-700 text-xs">
                        {lang === 'ar' ? 'ملاحظات برمجة' : 'Dev Notları'}
                      </label>
                      <button
                        type="button"
                        onClick={() => handleAiEnhanceField('devNotes')}
                        disabled={Boolean(enhancingFields['devNotes'])}
                        className="text-[11px] font-black text-slate-700 bg-slate-200 hover:bg-slate-300 border border-slate-300 px-1.5 py-0.5 rounded flex items-center gap-1 transition cursor-pointer"
                      >
                        <i className={`fas ${enhancingFields['devNotes'] ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-slate-600`}></i>
                        <span>{lang === 'ar' ? 'عصا سحرية 🪄' : 'Sihirli Değnek 🪄'}</span>
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={formDevNotes}
                      onChange={(e) => setFormDevNotes(e.target.value)}
                      placeholder="ملاحظات برمجية..."
                      className="w-full border border-slate-300 rounded-xl p-2 text-xs font-mono bg-white focus:outline-hidden shadow-2xs"
                    />
                  </div>
                </div>
              </div>

              {/* Section 7: Synced Promotional Badges & Shipping Management */}
              <div className="space-y-3 bg-slate-50/80 border border-slate-200 rounded-2xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
                  <h4 className="font-black text-slate-900 text-xs flex items-center gap-2">
                    <i className="fas fa-tags text-orange-500"></i>
                    <span>{lang === 'ar' ? '7. الشارات الترويجية الموحّدة (البطاقة + صورة المنتج)' : '7. Senkronize Promosyon Rozetleri'}</span>
                  </h4>
                  <ProductPromoBadgesStack
                    product={{
                      id: editingProduct?.id || 'preview2',
                      catId: Number(formCatId) || 1,
                      nameAr: formNameAr || 'معاينة',
                      nameTr: formNameTr || 'Önizleme',
                      descAr: '',
                      descTr: '',
                      image: '',
                      pricingMode: formPricingMode,
                      marketingBadges: formMarketingBadges || undefined,
                      freeShipping: formFreeShipping,
                      bestSeller: formBestSeller,
                      fastDelivery: formFastDelivery,
                      hasCoupon: formHasCoupon,
                      isAdvantageous: formIsAdvantageous,
                      localProduction: formLocalProduction,
                    }}
                    lang={lang}
                    size="sm"
                    maxBadges={4}
                  />
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={formMarketingBadges}
                    onChange={(e) => setFormMarketingBadges(e.target.value)}
                    placeholder={lang === 'ar' ? 'نص الشارة الخاصة (مثال: تريند إنستغرام #1 أو جودة ملكية VIP)...' : 'Özel promosyon rozeti...'}
                    className="flex-1 bg-white border border-slate-200 focus:border-orange-500 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-800 focus:outline-hidden"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { ar: 'الأكثر طلباً', key: 'bestSeller' as const, active: formBestSeller, toggle: () => setFormBestSeller(!formBestSeller) },
                      { ar: 'تسليم سريع', key: 'fastDelivery' as const, active: formFastDelivery, toggle: () => setFormFastDelivery(!formFastDelivery) },
                      { ar: 'إنتاج ورشتنا', key: 'localProduction' as const, active: formLocalProduction, toggle: () => setFormLocalProduction(!formLocalProduction) },
                    ].map((btn) => (
                      <button
                        key={btn.key}
                        type="button"
                        onClick={btn.toggle}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-black border transition cursor-pointer ${
                          btn.active
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        {btn.ar}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  {/* Badge 1: Kargo Bedava */}
                  <div 
                    onClick={() => setFormFreeShipping(!formFreeShipping)}
                    className={`border-2 rounded-xl p-3 cursor-pointer transition flex items-center justify-between ${
                      formFreeShipping ? 'bg-slate-900 border-slate-900 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs ${formFreeShipping ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600'}`}>
                        <i className="fas fa-box-open"></i>
                      </div>
                      <div>
                        <p className="font-black text-xs leading-snug">
                          {lang === 'ar' ? 'شحن مجاني' : 'Kargo Bedava'}
                        </p>
                        <p className={`text-[10px] ${formFreeShipping ? 'text-slate-300' : 'text-slate-400'}`}>
                          [ 📦 KARGO BEDAVA ]
                        </p>
                      </div>
                    </div>
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${formFreeShipping ? 'bg-emerald-500 text-white' : 'border border-slate-300'}`}>
                      {formFreeShipping && <i className="fas fa-check"></i>}
                    </div>
                  </div>

                  {/* Badge 2: Kuponlu Ürün */}
                  <div 
                    onClick={() => setFormHasCoupon(!formHasCoupon)}
                    className={`border-2 rounded-xl p-3 cursor-pointer transition flex items-center justify-between ${
                      formHasCoupon ? 'bg-rose-500 border-rose-500 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs ${formHasCoupon ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-600'}`}>
                        <i className="fas fa-ticket-alt"></i>
                      </div>
                      <div>
                        <p className="font-black text-xs leading-snug">
                          {lang === 'ar' ? 'منتج بكوبون' : 'Kuponlu Ürün'}
                        </p>
                        <p className={`text-[10px] ${formHasCoupon ? 'text-rose-100' : 'text-slate-400'}`}>
                          [ 🏷️ KUPONLU ÜRÜN ]
                        </p>
                      </div>
                    </div>
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${formHasCoupon ? 'bg-white text-rose-600 font-bold' : 'border border-slate-300'}`}>
                      {formHasCoupon && <i className="fas fa-check"></i>}
                    </div>
                  </div>

                  {/* Badge 3: Avantajlı Ürün */}
                  <div 
                    onClick={() => setFormIsAdvantageous(!formIsAdvantageous)}
                    className={`border-2 rounded-xl p-3 cursor-pointer transition flex items-center justify-between ${
                      formIsAdvantageous ? 'bg-purple-700 border-purple-700 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs ${formIsAdvantageous ? 'bg-purple-800 text-amber-300' : 'bg-purple-50 text-purple-600'}`}>
                        <i className="fas fa-star"></i>
                      </div>
                      <div>
                        <p className="font-black text-xs leading-snug">
                          {lang === 'ar' ? 'منتج مميز واقتصادي' : 'Avantajlı Ürün'}
                        </p>
                        <p className={`text-[10px] ${formIsAdvantageous ? 'text-purple-200' : 'text-slate-400'}`}>
                          [ ⭐⭐ AVANTAJLI ]
                        </p>
                      </div>
                    </div>
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${formIsAdvantageous ? 'bg-amber-400 text-purple-950 font-bold' : 'border border-slate-300'}`}>
                      {formIsAdvantageous && <i className="fas fa-check"></i>}
                    </div>
                  </div>
                  {/* Badge 4: Field Installation Service (خدمة التركيب الميداني) */}
                  {(() => {
                    const effOn = resolveEffectiveFieldInstallEnabled({
                      id: editingProduct?.id || formSku,
                      sku: formSku,
                      catId: Number(formCatId),
                      nameAr: formNameAr,
                      nameTr: formNameTr,
                      subCatName: formSubCatName,
                      descAr: formDescAr,
                      ebat: formEbat,
                      unitNote: formUnitNote,
                      fieldInstallMode: formFieldInstallMode,
                    });
                    return (
                      <div
                        onClick={() =>
                          setFormFieldInstallMode((prev) =>
                            prev === 'auto' ? (effOn ? 'disabled' : 'enabled') : prev === 'enabled' ? 'disabled' : 'auto'
                          )
                        }
                        className={`border-2 rounded-xl p-3 cursor-pointer transition flex items-center justify-between ${
                          effOn
                            ? 'bg-orange-600 border-orange-600 text-white shadow-sm'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs shrink-0 ${effOn ? 'bg-orange-700 text-white' : 'bg-orange-50 text-orange-600'}`}>
                            <i className="fas fa-tools"></i>
                          </div>
                          <div className="min-w-0">
                            <p className="font-black text-xs leading-snug truncate">
                              {lang === 'ar' ? 'التركيب الميداني' : 'Yerinde Montaj'}
                            </p>
                            <p className={`text-[10px] truncate ${effOn ? 'text-orange-100' : 'text-slate-400'}`}>
                              {formFieldInstallMode === 'auto'
                                ? (effOn ? (lang === 'ar' ? 'تلقائي (مفعّل)' : 'Oto (Açık)') : (lang === 'ar' ? 'تلقائي (ملغى)' : 'Oto (Kapalı)'))
                                : formFieldInstallMode === 'enabled'
                                ? (lang === 'ar' ? 'مفعّل يدوياً' : 'Açık')
                                : (lang === 'ar' ? 'ملغى يدوياً' : 'Kapalı')}
                            </p>
                          </div>
                        </div>
                        <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] shrink-0 ${effOn ? 'bg-white text-orange-600 font-bold' : 'border border-slate-300 text-slate-400'}`}>
                          {effOn ? <i className="fas fa-check"></i> : <i className="fas fa-ban"></i>}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Form Action Buttons */}
              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setIsEditorOpen(false)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-black transition cursor-pointer"
                >
                  {lang === 'ar' ? 'إلغاء' : 'İptal'}
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-sm shadow-emerald-600/20 transition cursor-pointer flex items-center gap-2"
                >
                  <i className="fas fa-check"></i>
                  <span>{editingProduct ? (lang === 'ar' ? 'حفظ كافة التعديلات' : 'Değişiklikleri Kaydet') : (lang === 'ar' ? 'إضافة المنتج للكتالوج' : 'Ürünü Ekle')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* 🔲 Floating Multi-Select Batch Delete Bar */}
      {selectedProductIds.size > 0 && (
        <div className="fixed bottom-6 right-6 left-6 sm:right-12 sm:left-12 z-50 bg-slate-900 text-white rounded-2xl p-4 shadow-2xl border border-slate-700 flex flex-wrap items-center justify-between gap-3 animate-slide-up">
          <div className="flex items-center gap-3 text-start">
            <div className="w-10 h-10 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center font-black text-lg border border-rose-500/30 shrink-0">
              <i className="fas fa-check-double"></i>
            </div>
            <div>
              <p className="text-xs font-black text-white flex items-center gap-2">
                <span>{lang === 'ar' ? `تم تحديد (${selectedProductIds.size}) منتج` : `(${selectedProductIds.size}) ürün seçildi`}</span>
              </p>
              <p className="text-[11px] text-slate-400">
                {lang === 'ar' ? 'يمكنك حذف كافة المنتجات المحددة بنقرة واحدة دفعة واحدة.' : 'Seçili tüm ürünleri topluca silebilirsiniz.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsBatchCategoryModalOpen(true)}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black shadow-md transition flex items-center gap-2 cursor-pointer"
            >
              <i className="fas fa-folder-tree"></i>
              <span>{lang === 'ar' ? 'تغيير قسم المحدد 📁' : 'Kategori Değiştir'}</span>
            </button>

            <button
              type="button"
              onClick={handleBatchDeleteSelected}
              disabled={isBatchDeleting}
              className="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-xl text-xs font-black shadow-md transition flex items-center gap-2 cursor-pointer"
            >
              <i className={`fas ${isBatchDeleting ? 'fa-spinner fa-spin' : 'fa-trash-alt'}`}></i>
              <span>{lang === 'ar' ? `حذف المحدد (${selectedProductIds.size})` : `Seçilenleri Sil (${selectedProductIds.size})`}</span>
            </button>

            <button
              type="button"
              onClick={clearSelectedProducts}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition cursor-pointer"
            >
              {lang === 'ar' ? 'إلغاء التحديد' : 'Seçimi Temizle'}
            </button>
          </div>
        </div>
      )}

      {/* ✏️ Category Name Edit Modal */}
      {isCatEditorOpen && editingCategory && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 text-start space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 text-base font-bold shrink-0">
                  <i className={`fas ${catEditIcon || 'fa-folder'}`}></i>
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    {lang === 'ar' ? 'تعديل اسم الفئة / المجموعة ✏️' : 'Kategori Adını Düzenle ✏️'}
                  </h3>
                  <p className="text-[11px] text-slate-400 font-mono">
                    Folder ID: {editingCategory.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCatEditorOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition cursor-pointer"
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-black text-slate-700 mb-1.5">
                  {lang === 'ar' ? 'اسم الفئة (بالعربية) *' : 'Kategori Adı (Arapça) *'}
                </label>
                <input
                  type="text"
                  value={catEditNameAr}
                  onChange={(e) => setCatEditNameAr(e.target.value)}
                  placeholder="مثال: الخدمات البرمجية والحلول الرقمية"
                  className="w-full border border-slate-300 rounded-xl p-3 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition"
                />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700 mb-1.5">
                  {lang === 'ar' ? 'اسم الفئة (بالتركية) *' : 'Kategori Adı (Türkçe) *'}
                </label>
                <input
                  type="text"
                  value={catEditNameTr}
                  onChange={(e) => setCatEditNameTr(e.target.value)}
                  placeholder="Örn: Yazılım ve Dijital Hizmetler"
                  className="w-full border border-slate-300 rounded-xl p-3 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition"
                />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700 mb-1.5">
                  {lang === 'ar' ? 'أيقونة الفئة (FontAwesome Icon)' : 'Kategori İkonu'}
                </label>
                <input
                  type="text"
                  value={catEditIcon}
                  onChange={(e) => setCatEditIcon(e.target.value)}
                  placeholder="fa-laptop-code"
                  className="w-full border border-slate-300 rounded-xl p-3 text-xs font-mono font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setIsCatEditorOpen(false)}
                className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'İptal'}
              </button>
              <button
                type="button"
                onClick={handleSaveCategoryEditor}
                className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-md shadow-emerald-600/20 transition cursor-pointer flex items-center gap-1.5"
              >
                <i className="fas fa-check"></i>
                <span>{lang === 'ar' ? 'حفظ الاسم الجديد' : 'Kaydet'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 📁 Batch Change Category Modal */}
      {isBatchCategoryModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in text-start">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 text-base font-bold shrink-0">
                  <i className="fas fa-folder-tree"></i>
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    {lang === 'ar' ? 'نقل المنتجات المحددة إلى قسم آخر 📁' : 'Seçili Ürünlerin Kategorisini Değiştir 📁'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {lang === 'ar' ? `سيتم نقل عدد (${selectedProductIds.size}) منتج محدد` : `(${selectedProductIds.size}) ürün taşınacak`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBatchCategoryModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition cursor-pointer"
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            </div>

            <div className="space-y-3">
              <label className="block text-xs font-black text-slate-700">
                {lang === 'ar' ? 'اختر القسم والفرع المستهدف الجديد:' : 'Yeni Hedef Kategori:'}
              </label>
              <select
                value={batchTargetCatId}
                onChange={(e) => setBatchTargetCatId(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-xl p-3 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition cursor-pointer"
              >
                {CATEGORIES.map(c => (
                  <option key={c.id} value={c.id}>
                    {lang === 'ar' ? c.nameAr : c.nameTr} (ID: {c.id})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setIsBatchCategoryModalOpen(false)}
                className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'İptal'}
              </button>
              <button
                type="button"
                onClick={() => handleBatchChangeCategory(batchTargetCatId)}
                className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black shadow-md shadow-indigo-600/20 transition cursor-pointer flex items-center gap-1.5"
              >
                <i className="fas fa-check"></i>
                <span>{lang === 'ar' ? 'تأكيد ونقل المنتجات' : 'Taşı'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 📝 Simplified Content Manager Input Modal */}
      {isSimplifiedContentManagerOpen && (
        <React.Suspense fallback={null}>
          <SimplifiedContentManagerModal
            isOpen={isSimplifiedContentManagerOpen}
            onClose={() => setIsSimplifiedContentManagerOpen(false)}
            lang={lang}
            currentUser={currentUser}
            onSuccess={() => {
              // Keep modal open or ready for next input
            }}
          />
        </React.Suspense>
      )}

      {/* Smart AI Promotional Badges Advisor Modal */}
      {isBadgesAdvisorOpen && (
        <React.Suspense fallback={null}>
          <AdminBadgesAdvisorModal
            isOpen={isBadgesAdvisorOpen}
            onClose={() => setIsBadgesAdvisorOpen(false)}
            lang={lang}
            products={products}
            onProductsUpdated={(updated) => {
              setProducts(updated);
            }}
          />
        </React.Suspense>
      )}

      {/* Interactive AI Catalog Prompt Consultant & Editor Modal */}
      {isCatalogPromptStudioOpen && (
        <React.Suspense fallback={null}>
          <AdminCatalogPromptStudioModal
            isOpen={isCatalogPromptStudioOpen}
            onClose={() => setIsCatalogPromptStudioOpen(false)}
            lang={lang}
            products={products}
            initialProductId={editingProduct?.id || null}
            onProductsUpdated={(updated) => {
              setProducts(updated);
            }}
            showToast={showToast}
          />
        </React.Suspense>
      )}
      {/* Centered Auto-Dismissing Save Confirmation Popup */}
      {centerSaveNotice && (
        <div
          className="fixed inset-0 z-[200] pointer-events-none flex items-center justify-center p-4"
          role="status"
          aria-live="polite"
        >
          <div className="bg-slate-900/95 text-white border border-emerald-400/40 rounded-2xl shadow-2xl px-7 py-5 flex flex-col items-center text-center gap-2 max-w-sm backdrop-blur-md animate-[fadeIn_0.18s_ease-out]">
            <div className="w-12 h-12 rounded-full bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-400 text-xl">
              <i className="fas fa-check"></i>
            </div>
            <div className="text-base font-black tracking-tight">{centerSaveNotice.title}</div>
            {centerSaveNotice.subtitle && (
              <div className="text-xs text-slate-300 font-medium line-clamp-2">{centerSaveNotice.subtitle}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
