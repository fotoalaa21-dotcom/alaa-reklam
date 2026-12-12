import React, { useState, useMemo, useEffect, useRef } from 'react';
import { CATEGORIES, OFFICIAL_UMBRELLAS, PRODUCTS_DB } from '../constants';
import { Lang, Product, CartItem, User } from '../types';
import ProductCard from './ProductCard';
import { getUserInterestProfile } from '../recommendationEngine';
import SEOHelmet from './SEOHelmet';
import { t, getCategoryName, getProductName } from '../src/utils/translations';
import { getProductAllCategoryIds } from '../utils/productCategoryUtils';
import { buildCategoryFoldersAndEntries, CategoryDisplayEntry, ProductSubFolder } from '../utils/productFolderGrouping';
import { getCategoryUrl, getProductUrl, isModifiedClick } from '../utils/urlRoutes';

interface ShopSectionProps {
  lang: Lang;
  selectedCategory?: number | null;
  setSelectedCategory?: (catId: number | null) => void;
  onOpenModal: (product: Product) => void;
  onOpenOptionModal?: (product: Product) => void;
  favorites: string[];
  toggleFavorite: (id: string) => void;
  searchQuery?: string;
  setSearchQuery?: (q: string) => void;
  onOpenAISearch?: (q?: string) => void;
  addToCart?: (item: CartItem) => void;
  currentUser?: User | null;
}

const getGroupName = (group: any, lang: Lang) => {
  if (lang === 'ar') return group.nameAr;
  if (lang === 'tr') return group.nameTr;
  const englishMap: Record<string, string> = {
    all: 'All Categories',
    umbrella1: 'Signage & Large Format (Tabela & Dış Mekan)',
    umbrella2: 'Display Stands & Flags (Display & Bayrak)',
    umbrella3: 'Paper & Corporate Printing (Matbaa & Kurumsal)',
    umbrella4: 'Packaging, Boxes & HoReCa (Ambalaj & Kutu)',
    umbrella5: 'Promotional Gifts & Apparel (Promosyon & Tekstil)',
    umbrella6: 'Laser, Events & Epoxy (Özel Tasarım & El Sanatları)',
    umbrella7: 'Digital Agency, Web & Marketing',
    umbrella8: 'Photography, Video & Albums'
  };
  return englishMap[group.id] || group.nameTr;
};

type SuperGroupId = 'flags' | 'stands';

interface SidebarSuperGroup {
  id: SuperGroupId;
  umbrellaId: string;
  nameAr: string;
  nameTr: string;
  nameEn: string;
  icon: string;
  catIds: number[];
}

const SIDEBAR_SUPER_GROUPS: SidebarSuperGroup[] = [
  {
    id: 'flags',
    umbrellaId: 'umbrella2',
    nameAr: 'الأعلام',
    nameTr: 'Bayraklar',
    nameEn: 'Flags & Feather Banners',
    icon: 'fa-flag',
    catIds: [5, 29, 30, 31],
  },
  {
    id: 'stands',
    umbrellaId: 'umbrella2',
    nameAr: 'الستاندات',
    nameTr: 'Stand Sistemleri',
    nameEn: 'Display Stands',
    icon: 'fa-display',
    catIds: [6, 32, 33],
  },
];

const getSuperGroupLabel = (sg: SidebarSuperGroup, lang: Lang): string => {
  if (lang === 'ar') return sg.nameAr;
  if (lang === 'en') return sg.nameEn;
  return sg.nameTr;
};

const ShopSection: React.FC<ShopSectionProps> = ({
  lang,
  selectedCategory,
  setSelectedCategory,
  onOpenModal,
  onOpenOptionModal,
  favorites,
  toggleFavorite,
  searchQuery = '',
  setSearchQuery,
  onOpenAISearch,
  addToCart,
  currentUser,
}) => {
  const isAr = lang === 'ar';
  
  // Local state for debouncing search input to optimize performance & UI responsiveness
  const [localSearchQuery, setLocalSearchQuery] = useState<string>(searchQuery);
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState<string>(searchQuery);

  // Sync with searchQuery prop if updated externally
  useEffect(() => {
    if (searchQuery !== debouncedSearchQuery) {
      setLocalSearchQuery(searchQuery);
      setDebouncedSearchQuery(searchQuery);
    }
  }, [searchQuery]);

  // Debounce logic: update debouncedSearchQuery and parent searchQuery after 300ms
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearchQuery(localSearchQuery);
      if (setSearchQuery && localSearchQuery !== searchQuery) {
        setSearchQuery(localSearchQuery);
      }
    }, 300);

    return () => {
      clearTimeout(handler);
    };
  }, [localSearchQuery]);

  const isDebouncing = localSearchQuery !== debouncedSearchQuery;

  // Selected top department group for horizontal umbrella bar
  const [selectedDept, setSelectedDept] = useState<string>(() => {
    if (selectedCategory && selectedCategory < 0) {
      return `umbrella${Math.abs(selectedCategory)}`;
    }
    if (selectedCategory && selectedCategory > 0) {
      const parentUmb = OFFICIAL_UMBRELLAS.find(u => u.catIds.includes(selectedCategory));
      if (parentUmb) return parentUmb.id;
    }
    return 'all';
  });
  // View mode for mobile ('list' = full detailed product cards grid, 'grid' = visual square tiles)
  const [mobileViewMode, setMobileViewMode] = useState<'grid' | 'list'>('list');

  const DEPARTMENT_GROUPS = useMemo(() => [
    { id: 'all', nameAr: 'جميع الأقسام', nameTr: 'Tüm Kategoriler', catIds: [] as number[] },
    ...OFFICIAL_UMBRELLAS.map(u => ({
      id: u.id,
      umbrellaId: u.umbrellaId,
      nameAr: u.shortNameAr,
      nameTr: u.shortNameTr,
      fullNameAr: u.nameAr,
      fullNameTr: u.nameTr,
      icon: u.icon,
      catIds: u.catIds
    }))
  ], []);

  // Filtered categories for selected top department
  const filteredCategoriesForDept = useMemo(() => {
    if (selectedDept === 'all') return CATEGORIES;
    const group = DEPARTMENT_GROUPS.find(g => g.id === selectedDept);
    if (!group || !group.catIds || group.catIds.length === 0) return CATEGORIES;
    const list = CATEGORIES.filter(c => group.catIds.includes(c.id));
    return list.length > 0 ? list : CATEGORIES;
  }, [selectedDept, DEPARTMENT_GROUPS]);

  // 🚀 Default to 0 (All Products / جميع المنتجات) unless explicit selectedCategory > 0 or URL ?cat= is provided
  const [activeCat, setActiveCat] = useState<number>(() => {
    if (selectedCategory && selectedCategory > 0 && CATEGORIES.some(c => c.id === selectedCategory)) {
      return selectedCategory;
    }
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlCat = Number(params.get('cat'));
      if (!isNaN(urlCat) && urlCat > 0 && CATEGORIES.some(c => c.id === urlCat)) {
        return urlCat;
      }
    }
    return 0; // 0 = ALL PRODUCTS in selected Umbrella or entire store
  });

  // Unified Super-Group folder state (e.g. 'flags' -> [5,29,30,31], 'stands' -> [6,32,33])
  const [activeSuperGroupId, setActiveSuperGroupId] = useState<SuperGroupId | null>(() => {
    if (selectedCategory && selectedCategory > 0) return null;
    if (typeof window !== 'undefined') {
      const g = new URLSearchParams(window.location.search).get('group');
      if (g === 'flags' || g === 'stands') return g;
    }
    return null;
  });

  // Sync activeCat & activeSuperGroupId to URL query params (?cat= / ?group=) for deep linking & sharing
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (activeCat > 0) {
        url.searchParams.set('cat', String(activeCat));
        url.searchParams.delete('group');
      } else if (activeSuperGroupId) {
        url.searchParams.delete('cat');
        url.searchParams.set('group', activeSuperGroupId);
      } else {
        url.searchParams.delete('cat');
        url.searchParams.delete('group');
      }
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    } catch (_) {}
  }, [activeCat, activeSuperGroupId]);

  // Mobile Collapsible Sidebar State
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(true);
  const [productsVersion, setProductsVersion] = useState<number>(0);

  // Desktop Sidebar collapse state & scroll container refs
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const desktopSidebarScrollRef = useRef<HTMLDivElement>(null);
  const mobileSidebarScrollRef = useRef<HTMLDivElement>(null);

  // Track viewport breakpoint so we only mount ONE product grid (Mobile OR Desktop, never 660+ cards twice!)
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const handleChange = (e: MediaQueryListEvent | MediaQueryList) => {
      setIsMobileViewport(e.matches);
    };
    handleChange(mq);
    if (mq.addEventListener) {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
  }, []);

  // Map category product counts (including secondary/extra categories for multi-category products)
  const categoryProductCounts = useMemo(() => {
    const counts: Record<number, number> = { 0: PRODUCTS_DB.length };
    PRODUCTS_DB.forEach(p => {
      const allCats = getProductAllCategoryIds(p);
      allCats.forEach(cid => {
        counts[cid] = (counts[cid] || 0) + 1;
      });
    });
    return counts;
  }, [productsVersion]);

  // Re-render immediately when products are updated or synced from Excel/Firestore & when categories are updated
  useEffect(() => {
    const handleProductsSynced = () => {
      setProductsVersion(v => v + 1);
    };

    window.addEventListener('alaa-products-synced', handleProductsSynced);
    window.addEventListener('alaa-categories-updated', handleProductsSynced);
    return () => {
      window.removeEventListener('alaa-products-synced', handleProductsSynced);
      window.removeEventListener('alaa-categories-updated', handleProductsSynced);
    };
  }, []);

  // Keep state in sync if prop changes
  useEffect(() => {
    if (selectedCategory !== undefined && selectedCategory !== null) {
      if (selectedCategory < 0) {
        const umbId = Math.abs(selectedCategory);
        const umbObj = OFFICIAL_UMBRELLAS.find((u) => u.umbrellaId === umbId);
        setSelectedDept(`umbrella${umbId}`);
        // If this umbrella has only 1 category (e.g. Umbrella 8 -> Cat 24), open it directly without redundant wrapper
        if (umbObj && umbObj.catIds.length === 1) {
          setActiveCat(umbObj.catIds[0]);
        } else {
          setActiveCat(0);
        }
        setActiveSuperGroupId(null);
      } else if (selectedCategory === 0) {
        setSelectedDept('all');
        setActiveCat(0);
        setActiveSuperGroupId(null);
      } else if (CATEGORIES.some(c => c.id === selectedCategory)) {
        setActiveCat(selectedCategory);
        setActiveSuperGroupId(null);
        const parentUmb = OFFICIAL_UMBRELLAS.find(u => u.catIds.includes(selectedCategory));
        if (parentUmb) {
          setSelectedDept(parentUmb.id);
        }
      }
    }
  }, [selectedCategory]);

  // Auto-scroll sidebar internally so the currently active umbrella or category is always visible
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const desktopContainer = desktopSidebarScrollRef.current;
      if (desktopContainer) {
        if (activeCat === 0 && selectedDept === 'all' && !activeSuperGroupId) {
          desktopContainer.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          const selector =
            activeCat > 0
              ? `[data-sidebar-cat="${activeCat}"]`
              : activeSuperGroupId
              ? `[data-sidebar-supergroup="${activeSuperGroupId}"]`
              : `[data-sidebar-umbrella="${selectedDept}"]`;
          const targetEl = desktopContainer.querySelector<HTMLElement>(selector);
          if (targetEl) {
            const cRect = desktopContainer.getBoundingClientRect();
            const tRect = targetEl.getBoundingClientRect();
            const targetTop = Math.max(0, tRect.top - cRect.top + desktopContainer.scrollTop - 8);
            desktopContainer.scrollTo({ top: targetTop, behavior: 'smooth' });
          }
        }
      }

      const mobileContainer = mobileSidebarScrollRef.current;
      if (mobileContainer) {
        const mobileKey = activeSuperGroupId
          ? `group-${activeSuperGroupId}`
          : String(activeCat);
        const targetMobileEl = mobileContainer.querySelector<HTMLElement>(
          `[data-mobile-sidebar-cat="${mobileKey}"]`
        );
        if (targetMobileEl) {
          const cRect = mobileContainer.getBoundingClientRect();
          const tRect = targetMobileEl.getBoundingClientRect();
          const targetTop = Math.max(0, tRect.top - cRect.top + mobileContainer.scrollTop - 8);
          mobileContainer.scrollTo({ top: targetTop, behavior: 'smooth' });
        }
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [activeCat, activeSuperGroupId, selectedDept, isSidebarCollapsed, isMobileViewport]);

  // Active Super-Group object (when viewing unified 'الأعلام' or 'الستاندات')
  const activeSuperGroup = useMemo(
    () => (activeSuperGroupId ? SIDEBAR_SUPER_GROUPS.find((g) => g.id === activeSuperGroupId) || null : null),
    [activeSuperGroupId]
  );

  // Current active category object
  const activeCategoryObj = useMemo(() => {
    if (activeCat === 0) {
      if (activeSuperGroup) {
        return {
          id: 0,
          nameAr: activeSuperGroup.nameAr,
          nameTr: activeSuperGroup.nameTr,
          icon: activeSuperGroup.icon,
        };
      }
      if (selectedDept !== 'all') {
        const group = DEPARTMENT_GROUPS.find(g => g.id === selectedDept) as any;
        if (group) {
          return {
            id: 0,
            nameAr: group.fullNameAr || group.nameAr,
            nameTr: group.fullNameTr || group.nameTr,
            icon: group.icon || 'fa-sitemap'
          };
        }
      }
      return {
        id: 0,
        nameAr: 'جميع المنتجات والخدمات',
        nameTr: 'Tüm Ürünler ve Hizmetler',
        icon: 'fa-th-large'
      };
    }
    return CATEGORIES.find(c => c.id === activeCat) || {
      id: 0,
      nameAr: 'جميع المنتجات والخدمات',
      nameTr: 'Tüm Ürünler ve Hizmetler',
      icon: 'fa-th-large'
    };
  }, [activeCat, activeSuperGroup, selectedDept, DEPARTMENT_GROUPS]);

  // Filter products for the active category/super-group/umbrella & debounced search query
  const activeCategoryProducts = useMemo(() => {
    let products: Product[] = [];
    if (activeCat > 0) {
      products = PRODUCTS_DB.filter(p => getProductAllCategoryIds(p).includes(activeCat));
      if (products.length === 0) {
        // Check if subCatName matches the active category's Arabic or Turkish name
        const catAr = activeCategoryObj.nameAr.toLowerCase();
        const catTr = activeCategoryObj.nameTr.toLowerCase();
        products = PRODUCTS_DB.filter(p => {
          const subText = (p.subCatName || '').toLowerCase();
          return subText && (subText.includes(catAr) || catAr.includes(subText) || subText.includes(catTr));
        });
      }
    } else if (activeSuperGroup) {
      products = PRODUCTS_DB.filter(p =>
        getProductAllCategoryIds(p).some(cid => activeSuperGroup.catIds.includes(cid))
      );
    } else if (selectedDept !== 'all') {
      const group = DEPARTMENT_GROUPS.find(g => g.id === selectedDept);
      if (group && group.catIds && group.catIds.length > 0) {
        products = PRODUCTS_DB.filter(p =>
          getProductAllCategoryIds(p).some(cid => group.catIds.includes(cid))
        );
      } else {
        products = PRODUCTS_DB;
      }
    } else {
      products = PRODUCTS_DB;
    }

    if (debouncedSearchQuery.trim()) {
      const q = debouncedSearchQuery.trim().toLowerCase();
      products = products.filter(p => 
        (p.nameAr + ' ' + p.nameTr + ' ' + (p.descAr || '') + ' ' + (p.keywords || '') + ' ' + (p.sku || '') + ' ' + (p.subCatName || '')).toLowerCase().includes(q)
      );
    }

    // Build official tree sequence map (Umbrella 1 -> 7, then exact category order within each umbrella)
    const catRankMap = new Map<number, number>();
    let rankCounter = 1;
    OFFICIAL_UMBRELLAS.forEach((umb) => {
      umb.catIds.forEach((cid) => {
        if (!catRankMap.has(cid)) {
          catRankMap.set(cid, rankCounter++);
        }
      });
    });

    // Respect the exact catalog sequence (sortOrder) defined in the master Excel/Google Sheet table.
    // When viewing "جميع المنتجات والخدمات" or a top-level Umbrella (activeCat === 0), sort by the official
    // tree category order first, then by sortOrder within each category so same-type products stay grouped together.
    return [...products].sort((a, b) => {
      if (activeCat > 0) {
        const aPrimary = Number(a.catId) === activeCat ? 0 : 1;
        const bPrimary = Number(b.catId) === activeCat ? 0 : 1;
        if (aPrimary !== bPrimary) return aPrimary - bPrimary;
      } else {
        const aCatRank = catRankMap.get(Number(a.catId)) ?? 9999;
        const bCatRank = catRankMap.get(Number(b.catId)) ?? 9999;
        if (aCatRank !== bCatRank) return aCatRank - bCatRank;
      }
      const ao = typeof a.sortOrder === 'number' && a.sortOrder > 0 ? a.sortOrder : 999999;
      const bo = typeof b.sortOrder === 'number' && b.sortOrder > 0 ? b.sortOrder : 999999;
      if (ao !== bo) return ao - bo;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });
  }, [activeCat, activeSuperGroup, activeCategoryObj, selectedDept, DEPARTMENT_GROUPS, debouncedSearchQuery, productsVersion]);

  // Nested Sub-Folder ("مجلد بقلب مجلد") or single standalone product filter state inside the active category
  const [activeSubFolderId, setActiveSubFolderId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return new URLSearchParams(window.location.search).get('folder') || null;
    }
    return null;
  });

  // Sync activeSubFolderId to URL query param (?folder=) so right-click "Open link in new tab" works for folders
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (activeSubFolderId) {
        url.searchParams.set('folder', activeSubFolderId);
      } else {
        url.searchParams.delete('folder');
      }
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    } catch (_) {}
  }, [activeSubFolderId]);

  // Reset sub-folder whenever active category or top department changes (unless directly navigating to a target sub-folder)
  const initialMountRef = React.useRef(true);
  const pendingSubFolderRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (initialMountRef.current) {
      initialMountRef.current = false;
      return;
    }
    if (pendingSubFolderRef.current !== null) {
      const targetFolder = pendingSubFolderRef.current;
      pendingSubFolderRef.current = null;
      setActiveSubFolderId(targetFolder);
      return;
    }
    setActiveSubFolderId(null);
  }, [activeCat, selectedDept]);

  // Precompute direct sub-folders for single-category umbrellas (e.g. Umbrella 8: Photography/Video/Albums -> Cat 24)
  // so the sidebar displays the 4 real sub-sections directly under the umbrella header instead of a duplicate identical folder row.
  const singleCatUmbrellaFoldersMap = useMemo(() => {
    const map = new Map<number, ProductSubFolder[]>();
    const pickFolderIcon = (title: string, fallbackIcon: string): string => {
      const t = title.toLowerCase();
      if (t.includes('فيديو') || t.includes('مونتاج') || t.includes('درون') || t.includes('فعاليات')) return 'fa-video';
      if (t.includes('طباعة الصور') || t.includes('ألبوم') || t.includes('براويز')) return 'fa-images';
      if (t.includes('معدات') || t.includes('كاميرا') || t.includes('ذواكر')) return 'fa-camera';
      if (t.includes('تجاري') || t.includes('منتجات') || t.includes('أشخاص')) return 'fa-camera-retro';
      return fallbackIcon || 'fa-folder-open';
    };

    for (const umb of OFFICIAL_UMBRELLAS) {
      if (umb.catIds.length !== 1) continue;
      const singleCatId = umb.catIds[0];
      const catProds = PRODUCTS_DB.filter((p) => getProductAllCategoryIds(p).includes(singleCatId));
      const { folders } = buildCategoryFoldersAndEntries(catProds, singleCatId, lang);
      if (folders.length > 0) {
        map.set(
          singleCatId,
          folders.map((f) => ({
            ...f,
            icon: pickFolderIcon(f.titleAr, f.icon),
          }))
        );
      }
    }
    return map;
  }, [productsVersion, lang]);

  // Build Product-Family Sub-Folders ("مجلد بقلب مجلد") + Standalone Direct Products for activeCat
  const { folders: categoryFolders, entries: categoryEntries } = useMemo(() => {
    if (debouncedSearchQuery.trim()) {
      return {
        folders: [],
        entries: activeCategoryProducts.map((product, idx) => ({
          kind: 'product' as const,
          product,
          sortOrder: idx,
        })),
      };
    }
    return buildCategoryFoldersAndEntries(activeCategoryProducts, activeCat, lang);
  }, [activeCategoryProducts, activeCat, lang, debouncedSearchQuery]);

  // Strictly separate Groups (المجموعات) from Standalone Products (المفرد)
  const folderEntries = useMemo(
    () =>
      categoryEntries.filter(
        (e): e is Extract<CategoryDisplayEntry, { kind: 'folder' }> => e.kind === 'folder'
      ),
    [categoryEntries]
  );

  const standaloneEntries = useMemo(
    () =>
      categoryEntries.filter(
        (e): e is Extract<CategoryDisplayEntry, { kind: 'product' }> => e.kind === 'product'
      ),
    [categoryEntries]
  );

  // Ordered direct product list:
  // - In "جميع المنتجات والخدمات" (activeCat === 0) or search, preserve exact official category tree + master Excel sortOrder.
  // - Inside a specific category, walk categoryEntries in their exact single-pass catalog order so products never scramble.
  const orderedCategoryProducts = useMemo(() => {
    if (activeCat === 0 || debouncedSearchQuery.trim() || folderEntries.length === 0) {
      return activeCategoryProducts;
    }
    const seen = new Set<string>();
    const list: Product[] = [];
    categoryEntries.forEach((entry) => {
      if (entry.kind === 'folder') {
        entry.folder.products.forEach((p) => {
          if (!seen.has(p.id)) {
            seen.add(p.id);
            list.push(p);
          }
        });
      } else if (!seen.has(entry.product.id)) {
        seen.add(entry.product.id);
        list.push(entry.product);
      }
    });
    return list;
  }, [activeCat, activeCategoryProducts, debouncedSearchQuery, folderEntries.length, categoryEntries]);

  // O(1) Favorites lookup set to avoid O(N*M) array scans across 600+ cards
  const favoritesSet = useMemo(
    () => new Set((favorites || []).map((f) => String(f))),
    [favorites]
  );

  // Progressive rendering window so switching categories or opening 660+ products never blocks the main thread
  const INITIAL_RENDER_BATCH = 36;
  const RENDER_BATCH_STEP = 48;
  const [visibleCount, setVisibleCount] = useState<number>(INITIAL_RENDER_BATCH);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setVisibleCount(INITIAL_RENDER_BATCH);
  }, [activeCat, activeSuperGroupId, selectedDept, debouncedSearchQuery, activeSubFolderId]);

  const visibleCategoryProducts = useMemo(
    () => orderedCategoryProducts.slice(0, visibleCount),
    [orderedCategoryProducts, visibleCount]
  );

  useEffect(() => {
    if (visibleCount >= orderedCategoryProducts.length) return;
    const sentinel = loadMoreSentinelRef.current;
    if (typeof IntersectionObserver !== 'undefined' && sentinel) {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting) {
            setVisibleCount((prev) => Math.min(orderedCategoryProducts.length, prev + RENDER_BATCH_STEP));
          }
        },
        { rootMargin: '600px 0px' }
      );
      observer.observe(sentinel);
      return () => observer.disconnect();
    }
    // Fallback idle expansion
    const timer = window.setTimeout(() => {
      setVisibleCount((prev) => Math.min(orderedCategoryProducts.length, prev + RENDER_BATCH_STEP));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [visibleCount, orderedCategoryProducts.length, isMobileViewport]);

  const activeSubFolder = useMemo(() => {
    if (!activeSubFolderId) return null;
    const foundFolder = categoryFolders.find((f) => f.id === activeSubFolderId);
    if (foundFolder) return foundFolder;

    if (activeSubFolderId.startsWith('single-prod-')) {
      const prodId = activeSubFolderId.replace('single-prod-', '');
      const prod = activeCategoryProducts.find((p) => String(p.id) === prodId);
      if (prod) {
        return {
          id: activeSubFolderId,
          titleAr: prod.nameAr,
          titleTr: prod.nameTr,
          subtitleAr: prod.descAr || '',
          subtitleTr: prod.descTr || '',
          icon: 'fa-box-open',
          products: [prod],
          minPrice: Number(prod.price) || 0,
          previewBadges: [],
          coverImage: prod.image || '',
        };
      }
    }
    return null;
  }, [categoryFolders, activeSubFolderId, activeCategoryProducts]);

  // Quick direct add handler for simple items
  const handleQuickAddToCart = (e: React.MouseEvent, product: Product) => {
    e.stopPropagation();
    const requiresSpecs = (product.variants && product.variants.length > 0) || product.pricingMode === 'area';
    if (requiresSpecs) {
      if (onOpenOptionModal) {
        onOpenOptionModal(product);
      } else {
        onOpenModal(product);
      }
    } else {
      if (addToCart && product?.id) {
        addToCart({
          id: (product.id || "") + "_" + Date.now(),
          productId: product.id || "",
          productName: getProductName(product, lang) || "Product",
          price: typeof product.price === 'number' ? product.price : 150,
          quantity: 1,
          image: product.image || ""
        });
      }
    }
  };

  return (
    <div className="w-full bg-slate-50 font-sans min-h-screen py-2 sm:py-3 md:py-6">
      {/* 🚀 Dynamic SEO Category Metadata */}
      <SEOHelmet
        lang={lang}
        title={lang === 'ar' ? `قسم ${activeCategoryObj.nameAr} - طباعة وإعلان` : lang === 'en' ? `${getCategoryName(activeCategoryObj, lang)} Category - Printing & Signage` : `${activeCategoryObj.nameTr} - Dijital Baskı ve Tabela`}
        description={lang === 'ar' 
          ? `استكشف منتجات ${activeCategoryObj.nameAr} بأعلى مواصفات الجودة وأحدث تقنيات الطباعة في تركيا مع شركة العلاء.` 
          : lang === 'en'
            ? `Explore ${getCategoryName(activeCategoryObj, lang)} products with the highest quality standards and direct prices.`
            : `${activeCategoryObj.nameTr} kategorisindeki en kaliteli ürünler ve uygun fiyatlı baskı çözümleri.`}
        keywords={getCategoryName(activeCategoryObj, lang)}
      />

      <div className="w-full max-w-[1680px] mx-auto px-3 sm:px-5 lg:px-8">
        <h1 className="sr-only">
          {activeCat === 0
            ? (isAr ? 'متجر علاء ريكلام للطباعة واللوحات الإعلانية' : lang === 'en' ? 'Alaa Reklam Print & Signage Store' : 'Alaa Reklam Baskı ve Tabela Mağazası')
            : getCategoryName(activeCategoryObj, lang)}
        </h1>

        {/* MAIN LAYOUT SPLIT (Desktop vs Mobile) */}
        <div className="flex flex-col md:flex-row items-start gap-4 md:gap-6 mt-1 sm:mt-2">
          
          {/* DESKTOP CATEGORIES SIDEBAR (7 Official Umbrellas & 41 Sub-Categories) */}
          <aside className={`hidden md:block transition-all duration-200 ease-out shrink-0 sticky top-24 z-10 ${
            isSidebarCollapsed ? 'w-20' : 'w-72 lg:w-80'
          }`}>
            <div className="bg-white border border-zinc-200/90 rounded-2xl p-3 flex flex-col max-h-[calc(100vh-120px)] overflow-hidden">
              
              {/* Clean Editorial Sidebar Header & Collapse Toggle */}
              <div className="flex items-center justify-between pb-3 mb-2 border-b border-zinc-100 px-1.5 pt-0.5">
                {!isSidebarCollapsed && (
                  <span className="text-xs font-bold text-zinc-900 tracking-tight">
                    {isAr ? 'أقسام المتجر' : lang === 'en' ? 'Store Categories' : 'Mağaza Kategorileri'}
                  </span>
                )}

                {/* Sidebar Collapse/Expand Toggle Button */}
                <button
                  type="button"
                  onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
                  className={`w-7 h-7 rounded-lg bg-zinc-100 hover:bg-orange-50 hover:text-orange-600 text-zinc-600 flex items-center justify-center text-[11px] transition-colors cursor-pointer ${isSidebarCollapsed ? 'mx-auto' : ''}`}
                  title={isSidebarCollapsed ? (isAr ? 'توسيع القائمة' : lang === 'en' ? 'Expand Menu' : 'Genişlet') : (isAr ? 'طي القائمة' : lang === 'en' ? 'Collapse Menu' : 'Daralt')}
                >
                  <i className={`fas ${
                    isSidebarCollapsed 
                      ? (isAr ? 'fa-chevron-left' : 'fa-chevron-right') 
                      : (isAr ? 'fa-chevron-right' : 'fa-chevron-left')
                  }`}></i>
                </button>
              </div>

              {/* Grouped Category Items List */}
              <div
                ref={desktopSidebarScrollRef}
                className="flex flex-col gap-2 overflow-y-auto custom-scrollbar flex-1 pe-1 py-1"
              >
                {/* "All Products" Top Link */}
                <a
                  href={getCategoryUrl(0, lang)}
                  onClick={(e) => {
                    if (isModifiedClick(e)) return;
                    e.preventDefault();
                    setSelectedDept('all');
                    setActiveCat(0);
                    setActiveSuperGroupId(null);
                    setActiveSubFolderId(null);
                    setSelectedCategory?.(0);
                    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
                  }}
                  className={`group w-full relative transition-all duration-200 flex items-center rounded-2xl cursor-pointer no-underline ${
                    isSidebarCollapsed ? 'justify-center p-2.5' : 'justify-start px-3 py-2.5'
                  } ${
                    activeCat === 0 && selectedDept === 'all' && !activeSuperGroupId
                      ? 'bg-orange-500 text-white font-black shadow-xs'
                      : 'bg-slate-50 text-slate-800 font-black hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs shrink-0 ${
                      activeCat === 0 && selectedDept === 'all' && !activeSuperGroupId
                        ? 'bg-white/20 text-white'
                        : 'bg-white text-orange-600 shadow-2xs'
                    }`}>
                      <i className="fas fa-th-large"></i>
                    </div>
                    {!isSidebarCollapsed && (
                      <span className="truncate text-xs font-black text-start">
                        {isAr ? 'جميع المنتجات والخدمات' : 'Tüm Ürünler ve Hizmetler'}
                      </span>
                    )}
                  </div>
                </a>

                {/* Render All Main Categories and their Sub-categories so the full store tree stays visible */}
                {OFFICIAL_UMBRELLAS.map(umb => {
                  const subCats = CATEGORIES.filter(c => umb.catIds.includes(c.id));
                  const singleCat = subCats.length === 1 ? subCats[0] : null;
                  const directSingleUmbrellaFolders = singleCat
                    ? (singleCatUmbrellaFoldersMap.get(singleCat.id) || [])
                    : [];
                  const isFlattenedSingleUmbrella = Boolean(
                    singleCat && directSingleUmbrellaFolders.length > 0
                  );
                  const isUmbrellaActive = isFlattenedSingleUmbrella
                    ? selectedDept === umb.id && (activeCat === 0 || activeCat === singleCat!.id) && !activeSubFolderId && !activeSuperGroupId
                    : selectedDept === umb.id && activeCat === 0 && !activeSuperGroupId;
                  const isUmbrellaSelected = selectedDept === umb.id;
                  const emittedSuperGroups = new Set<SuperGroupId>();
                  return (
                    <div
                      key={umb.id}
                      data-sidebar-umbrella={umb.id}
                      className={`space-y-1 transition-colors ${
                        isUmbrellaActive
                          ? 'bg-orange-50/45 border border-orange-200/80 rounded-2xl p-1.5'
                          : isUmbrellaSelected
                          ? 'border-t border-orange-200/70 pt-2 first:border-none first:pt-0'
                          : 'border-t border-slate-100 pt-2 first:border-none first:pt-0'
                      }`}
                    >
                      {/* Main Category Section Header */}
                      {!isSidebarCollapsed && (
                        <a
                          href={getCategoryUrl(isFlattenedSingleUmbrella ? singleCat!.id : -umb.umbrellaId, lang)}
                          onClick={(e) => {
                            if (isModifiedClick(e)) return;
                            e.preventDefault();
                            setSelectedDept(umb.id);
                            setActiveCat(isFlattenedSingleUmbrella ? singleCat!.id : 0);
                            setActiveSuperGroupId(null);
                            setActiveSubFolderId(null);
                            setSelectedCategory?.(isFlattenedSingleUmbrella ? singleCat!.id : -umb.umbrellaId);
                            window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
                          }}
                          className={`w-full text-start px-2.5 py-2 rounded-xl text-[11px] font-black transition flex items-center justify-between gap-2 cursor-pointer no-underline ${
                            isUmbrellaActive
                              ? 'bg-orange-600 text-white shadow-2xs'
                              : isUmbrellaSelected
                              ? 'bg-orange-100/90 text-orange-950 border border-orange-300/80'
                              : 'bg-orange-50/70 text-orange-950 hover:bg-orange-100/80 border border-orange-200/60'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <i className={`fas ${umb.icon} text-xs shrink-0 ${isUmbrellaActive ? 'text-white' : 'text-orange-600'}`}></i>
                            <span className="truncate">{isAr ? umb.nameAr : umb.nameTr}</span>
                          </span>
                          <i className={`fas fa-chevron-left rtl:rotate-0 ltr:rotate-180 text-[9px] shrink-0 ${
                            isUmbrellaActive ? 'text-white/90' : 'text-orange-500'
                          }`}></i>
                        </a>
                      )}

                      {/* Sub-Categories under this Umbrella (flattened directly to real sub-folders for single-category umbrellas like Umbrella 8) */}
                      <div className="space-y-0.5 ps-1">
                        {isFlattenedSingleUmbrella && singleCat ? (
                          directSingleUmbrellaFolders.map((folder) => {
                            const isSubActive = activeCat === singleCat.id && activeSubFolderId === folder.id;
                            return (
                              <a
                                key={folder.id}
                                data-sidebar-cat={singleCat.id}
                                href={getCategoryUrl(singleCat.id, lang, folder.id)}
                                onClick={(e) => {
                                  if (isModifiedClick(e)) return;
                                  e.preventDefault();
                                  const nextFolderId = isSubActive ? null : folder.id;
                                  if (activeCat !== singleCat.id || selectedDept !== umb.id) {
                                    pendingSubFolderRef.current = nextFolderId;
                                  }
                                  setSelectedDept(umb.id);
                                  setActiveSuperGroupId(null);
                                  setSelectedCategory?.(singleCat.id);
                                  setActiveCat(singleCat.id);
                                  setActiveSubFolderId(nextFolderId);
                                  window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
                                }}
                                className={`group w-full relative transition-all duration-200 flex items-center rounded-xl cursor-pointer no-underline ${
                                  isSidebarCollapsed
                                    ? 'justify-center p-2'
                                    : 'justify-between px-2.5 py-2 gap-1.5'
                                } ${
                                  isSubActive
                                    ? 'bg-orange-50 text-orange-950 font-black shadow-2xs border border-orange-200/80'
                                    : 'text-slate-700 font-bold hover:bg-slate-100/80 hover:text-slate-900'
                                }`}
                                title={isAr ? folder.titleAr : folder.titleTr}
                              >
                                {isSubActive && (
                                  <span className={`absolute top-1.5 bottom-1.5 w-1 bg-orange-500 rounded-full ${
                                    isAr ? 'end-0.5' : 'start-0.5'
                                  }`}></span>
                                )}
                                <div className="flex items-center gap-2 min-w-0">
                                  <div className={`w-6 h-6 rounded-lg flex items-center justify-center text-[11px] transition-all duration-200 shrink-0 ${
                                    isSubActive
                                      ? 'bg-orange-500 text-white shadow-2xs'
                                      : 'bg-slate-100 text-slate-500 group-hover:bg-slate-200 group-hover:text-slate-800'
                                  }`}>
                                    <i className={`fas ${folder.icon || 'fa-folder-open'}`}></i>
                                  </div>
                                  {!isSidebarCollapsed && (
                                    <span className="text-[11px] leading-snug font-bold text-start line-clamp-2">
                                      {isAr ? folder.titleAr : folder.titleTr}
                                    </span>
                                  )}
                                </div>
                                {!isSidebarCollapsed && (
                                  <span className={`text-[9.5px] px-1.5 py-0.5 rounded-md font-black shrink-0 ${
                                    isSubActive ? 'bg-orange-500 text-white' : 'bg-slate-100 text-slate-600'
                                  }`}>
                                    {folder.products.length}
                                  </span>
                                )}
                              </a>
                            );
                          })
                        ) : subCats.map(cat => {
                          const parentSuperGroup = SIDEBAR_SUPER_GROUPS.find(
                            (sg) => sg.umbrellaId === umb.id && sg.catIds.includes(cat.id)
                          );

                          if (parentSuperGroup) {
                            if (emittedSuperGroups.has(parentSuperGroup.id)) {
                              return null;
                            }
                            emittedSuperGroups.add(parentSuperGroup.id);
                            const childCats = subCats.filter((c) => parentSuperGroup.catIds.includes(c.id));
                            const isSuperActive = activeCat === 0 && activeSuperGroupId === parentSuperGroup.id;
                            const hasActiveChild = childCats.some((c) => c.id === activeCat);
                            const isSuperExpanded = isSuperActive || hasActiveChild;

                            return (
                              <div key={`sg-${parentSuperGroup.id}`} data-sidebar-supergroup={parentSuperGroup.id} className="space-y-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedDept(umb.id);
                                    setActiveCat(0);
                                    setActiveSuperGroupId(parentSuperGroup.id);
                                    setActiveSubFolderId(null);
                                    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
                                  }}
                                  className={`group w-full relative transition-all duration-200 flex items-center rounded-xl cursor-pointer ${
                                    isSidebarCollapsed
                                      ? 'justify-center p-2'
                                      : 'justify-between px-2.5 py-2'
                                  } ${
                                    isSuperActive
                                      ? 'bg-orange-50 text-orange-950 font-black shadow-2xs border border-orange-200/80'
                                      : hasActiveChild
                                      ? 'bg-orange-50/60 text-orange-900 font-black border border-orange-200/50'
                                      : 'text-slate-700 font-bold hover:bg-slate-100/80 hover:text-slate-900'
                                  }`}
                                  title={getSuperGroupLabel(parentSuperGroup, lang)}
                                >
                                  {isSuperActive && (
                                    <span className={`absolute top-1.5 bottom-1.5 w-1 bg-orange-500 rounded-full ${
                                      isAr ? 'end-0.5' : 'start-0.5'
                                    }`}></span>
                                  )}

                                  <div className="flex items-center gap-2 min-w-0">
                                    <div className={`w-6 h-6 rounded-lg flex items-center justify-center text-[11px] transition-all duration-200 shrink-0 ${
                                      isSuperActive || hasActiveChild
                                        ? 'bg-orange-500 text-white shadow-2xs'
                                        : 'bg-slate-100 text-slate-500 group-hover:bg-slate-200 group-hover:text-slate-800'
                                    }`}>
                                      <i className={`fas ${parentSuperGroup.icon}`}></i>
                                    </div>

                                    {!isSidebarCollapsed && (
                                      <span className="text-[11px] leading-snug font-bold text-start truncate">
                                        {getSuperGroupLabel(parentSuperGroup, lang)}
                                      </span>
                                    )}
                                  </div>

                                  {!isSidebarCollapsed && (
                                    <i className={`fas ${
                                      isSuperExpanded ? 'fa-chevron-down text-orange-500' : (isAr ? 'fa-chevron-left text-slate-400' : 'fa-chevron-right text-slate-400')
                                    } text-[9px] shrink-0 ms-1`}></i>
                                  )}
                                </button>

                                {/* Nested Flag / Stand Sub-Categories inside Unified Parent Folder */}
                                {isSuperExpanded && !isSidebarCollapsed && (
                                  <div className="ms-3 ps-2.5 border-s-2 border-orange-200/80 space-y-1 py-1">
                                    {childCats.map((child) => {
                                      const isChildActive = child.id === activeCat;
                                      const childCount = categoryProductCounts[child.id] || 0;
                                      return (
                                        <a
                                          key={child.id}
                                          data-sidebar-cat={child.id}
                                          href={getCategoryUrl(child.id, lang)}
                                          onClick={(e) => {
                                            if (isModifiedClick(e)) return;
                                            e.preventDefault();
                                            setSelectedDept(umb.id);
                                            setActiveSuperGroupId(null);
                                            setActiveSubFolderId(null);
                                            setSelectedCategory?.(child.id);
                                            setActiveCat(child.id);
                                            window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
                                          }}
                                          className={`w-full text-start px-2 py-1.5 rounded-lg text-[10.5px] transition flex items-center justify-between gap-1.5 cursor-pointer no-underline ${
                                            isChildActive
                                              ? 'bg-orange-500 text-white font-black shadow-2xs'
                                              : 'bg-orange-50/40 hover:bg-orange-100/60 text-slate-700 font-bold'
                                          }`}
                                          title={getCategoryName(child, lang)}
                                        >
                                          <span className="flex items-center gap-1.5 min-w-0">
                                            <i className={`fas ${child.icon || 'fa-folder'} text-[9.5px] shrink-0 ${isChildActive ? 'text-amber-200' : 'text-orange-500'}`}></i>
                                            <span className="truncate">{getCategoryName(child, lang)}</span>
                                          </span>
                                          {childCount > 0 && (
                                            <span className={`text-[9.5px] px-1.5 py-0.5 rounded-md font-black shrink-0 ${isChildActive ? 'bg-white/20 text-white' : 'bg-white text-orange-600'}`}>
                                              {childCount}
                                            </span>
                                          )}
                                        </a>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          }

                          const isActive = cat.id === activeCat;
                          return (
                            <div key={cat.id} data-sidebar-cat={cat.id} className="space-y-1">
                              <a
                                href={getCategoryUrl(cat.id, lang)}
                                onClick={(e) => {
                                  if (isModifiedClick(e)) return;
                                  e.preventDefault();
                                  setSelectedDept(umb.id);
                                  setActiveSuperGroupId(null);
                                  setSelectedCategory?.(cat.id);
                                  if (cat.id === activeCat) {
                                    setActiveSubFolderId(null);
                                  } else {
                                    setActiveCat(cat.id);
                                  }
                                  window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
                                }}
                                className={`group w-full relative transition-all duration-200 flex items-center rounded-xl cursor-pointer no-underline ${
                                  isSidebarCollapsed
                                    ? 'justify-center p-2'
                                    : 'justify-start px-2.5 py-2'
                                } ${
                                  isActive
                                    ? 'bg-orange-50 text-orange-950 font-black shadow-2xs border border-orange-200/80'
                                    : 'text-slate-700 font-bold hover:bg-slate-100/80 hover:text-slate-900'
                                }`}
                                title={getCategoryName(cat, lang)}
                              >
                                {isActive && (
                                  <span className={`absolute top-1.5 bottom-1.5 w-1 bg-orange-500 rounded-full ${
                                    isAr ? 'end-0.5' : 'start-0.5'
                                  }`}></span>
                                )}

                                <div className="flex items-center gap-2 min-w-0">
                                  <div className={`w-6 h-6 rounded-lg flex items-center justify-center text-[11px] transition-all duration-200 shrink-0 ${
                                    isActive
                                      ? 'bg-orange-500 text-white shadow-2xs'
                                      : 'bg-slate-100 text-slate-500 group-hover:bg-slate-200 group-hover:text-slate-800'
                                  }`}>
                                    <i className={`fas ${cat.icon || 'fa-folder'}`}></i>
                                  </div>

                                  {!isSidebarCollapsed && (
                                    <span className="text-[11px] leading-snug font-bold text-start line-clamp-2">
                                      {getCategoryName(cat, lang)}
                                    </span>
                                  )}
                                </div>
                              </a>

                              {/* Nested Groups (together) & Standalone Product Names (together) inside Active Category in Sidebar */}
                              {isActive && !isSidebarCollapsed && folderEntries.length > 0 && (
                                <div className="ms-3 ps-2.5 border-s-2 border-orange-200/80 space-y-1 py-1">
                                  {/* Groups together first */}
                                  {folderEntries.map((entry) => {
                                    const folder = entry.folder;
                                    const isSubActive = activeSubFolderId === folder.id;
                                    return (
                                      <a
                                        key={folder.id}
                                        href={getCategoryUrl(cat.id, lang, folder.id)}
                                        onClick={(e) => {
                                          if (isModifiedClick(e)) return;
                                          e.preventDefault();
                                          setActiveSubFolderId(isSubActive ? null : folder.id);
                                          window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
                                        }}
                                        className={`w-full text-start px-2 py-1.5 rounded-lg text-[10.5px] transition flex items-center justify-between gap-1.5 cursor-pointer no-underline ${
                                          isSubActive
                                            ? 'bg-orange-500 text-white font-black shadow-2xs'
                                            : 'bg-orange-50/40 hover:bg-orange-100/60 text-slate-700 font-bold'
                                        }`}
                                        title={isAr ? folder.titleAr : folder.titleTr}
                                      >
                                        <span className="flex items-center gap-1.5 min-w-0">
                                          <i className={`fas fa-layer-group text-[9.5px] shrink-0 ${isSubActive ? 'text-amber-200' : 'text-orange-500'}`}></i>
                                          <span className="truncate">{isAr ? folder.titleAr : folder.titleTr}</span>
                                        </span>
                                        <span className={`text-[9.5px] px-1.5 py-0.5 rounded-md font-black shrink-0 ${isSubActive ? 'bg-white/20 text-white' : 'bg-white text-orange-600'}`}>
                                          {folder.products.length}
                                        </span>
                                      </a>
                                    );
                                  })}

                                  {/* Subtle divider between Groups and Standalone Product Names */}
                                  {folderEntries.length > 0 && standaloneEntries.length > 0 && (
                                    <div className="border-t border-slate-200/80 my-1.5" />
                                  )}

                                  {/* Standalone products together by their actual catalog names */}
                                  {standaloneEntries.map((entry) => {
                                    const prod = entry.product;
                                    const singleId = `single-prod-${prod.id}`;
                                    const isSubActive = activeSubFolderId === singleId;
                                    const prodTitle = getProductName(prod, lang);
                                    return (
                                      <a
                                        key={singleId}
                                        href={getProductUrl(prod, lang)}
                                        onClick={(e) => {
                                          if (isModifiedClick(e)) return;
                                          e.preventDefault();
                                          setActiveSubFolderId(isSubActive ? null : singleId);
                                          window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
                                        }}
                                        className={`w-full text-start px-2 py-1.5 rounded-lg text-[10.5px] transition flex items-center justify-between gap-1.5 cursor-pointer no-underline ${
                                          isSubActive
                                            ? 'bg-orange-500 text-white font-black shadow-2xs'
                                            : 'bg-slate-50/90 hover:bg-orange-50/70 text-slate-700 font-bold'
                                        }`}
                                        title={prodTitle}
                                      >
                                        <span className="flex items-center gap-1.5 min-w-0">
                                          <i className={`fas fa-cube text-[9.5px] shrink-0 ${isSubActive ? 'text-amber-200' : 'text-slate-400'}`}></i>
                                          <span className="truncate">{prodTitle}</span>
                                        </span>
                                      </a>
                                    );
                                  })}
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
          </aside>

          {/* MOBILE CATEGORY EXPLORER LAYOUT (`md:hidden`) */}
          {isMobileViewport && (
            <div className="block md:hidden w-full bg-white border border-slate-200/90 rounded-2xl shadow-2xs overflow-hidden mb-16 relative">
              <div className="flex h-[calc(100vh-210px)] min-h-[480px] relative overflow-hidden">

                {/* VERTICAL SIDEBAR MENU WITH COLLAPSIBLE SLIDE & ICONS */}
                <div
                  ref={mobileSidebarScrollRef}
                  className={`bg-slate-50/95 border-e border-slate-200/80 overflow-y-auto custom-scrollbar shrink-0 py-1 transition-all duration-300 ease-in-out ${
                    isMobileSidebarOpen ? 'w-24 sm:w-28 opacity-100' : 'w-0 opacity-0 border-none overflow-hidden'
                  }`}
                >
                  {(() => {
                    const emittedMobileGroups = new Set<SuperGroupId>();
                    const mobileItems: Array<
                      | { kind: 'cat'; id: number; nameAr: string; nameTr: string; icon?: string }
                      | { kind: 'group'; group: SidebarSuperGroup }
                    > = [{ kind: 'cat', id: 0, nameAr: 'جميع المنتجات', nameTr: 'Tüm Ürünler', icon: 'fa-th-large' }];

                    filteredCategoriesForDept.forEach((cat) => {
                      const sg = SIDEBAR_SUPER_GROUPS.find((g) => g.catIds.includes(cat.id));
                      if (sg) {
                        if (!emittedMobileGroups.has(sg.id)) {
                          emittedMobileGroups.add(sg.id);
                          mobileItems.push({ kind: 'group', group: sg });
                        }
                      } else {
                        mobileItems.push({ kind: 'cat', id: cat.id, nameAr: cat.nameAr, nameTr: cat.nameTr, icon: cat.icon });
                      }
                    });

                    return mobileItems.map((item) => {
                      if (item.kind === 'group') {
                        const sg = item.group;
                        const isActive = activeSuperGroupId === sg.id || sg.catIds.includes(activeCat);
                        return (
                          <button
                            key={`mobile-sg-${sg.id}`}
                            type="button"
                            data-mobile-sidebar-cat={`group-${sg.id}`}
                            onClick={() => {
                              setSelectedDept(sg.umbrellaId);
                              setActiveCat(0);
                              setActiveSuperGroupId(sg.id);
                              setActiveSubFolderId(null);
                              setMobileViewMode('list');
                            }}
                            className={`w-full text-center px-1.5 py-3 transition-all relative flex flex-col items-center justify-center gap-1.5 cursor-pointer border-b border-slate-100/80 ${
                              isActive
                                ? 'bg-white text-orange-600 font-black shadow-2xs'
                                : 'text-slate-700 font-bold hover:bg-slate-100'
                            }`}
                          >
                            {isActive && (
                              <span className="absolute top-0 bottom-0 start-0 w-1 bg-orange-500 rounded-e-md"></span>
                            )}
                            <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs transition-all ${
                              isActive
                                ? 'bg-orange-500 text-white shadow-2xs scale-105'
                                : 'bg-slate-200/70 text-slate-600'
                            }`}>
                              <i className={`fas ${sg.icon} text-[11px]`}></i>
                            </div>
                            <span className="text-[10px] leading-snug line-clamp-2 text-center">
                              {getSuperGroupLabel(sg, lang)}
                            </span>
                          </button>
                        );
                      }

                      const cat = item;
                      const isActive = cat.id === activeCat && !activeSuperGroupId;
                      return (
                        <a
                          key={cat.id}
                          data-mobile-sidebar-cat={cat.id}
                          href={getCategoryUrl(cat.id, lang)}
                          onClick={(e) => {
                            if (isModifiedClick(e)) return;
                            e.preventDefault();
                            setActiveCat(cat.id);
                            setActiveSuperGroupId(null);
                            setActiveSubFolderId(null);
                            setMobileViewMode('list');
                          }}
                          className={`w-full text-center px-1.5 py-3 transition-all relative flex flex-col items-center justify-center gap-1.5 cursor-pointer border-b border-slate-100/80 no-underline ${
                            isActive
                              ? 'bg-white text-orange-600 font-black shadow-2xs'
                              : 'text-slate-700 font-bold hover:bg-slate-100'
                          }`}
                        >
                          {isActive && (
                            <span className="absolute top-0 bottom-0 start-0 w-1 bg-orange-500 rounded-e-md"></span>
                          )}
                          <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs transition-all ${
                            isActive
                              ? 'bg-orange-500 text-white shadow-2xs scale-105'
                              : 'bg-slate-200/70 text-slate-600'
                          }`}>
                            <i className={`fas ${cat.icon || 'fa-folder'} text-[11px]`}></i>
                          </div>
                          <span className="text-[10px] leading-snug line-clamp-2 text-center">
                            {getCategoryName(cat, lang)}
                          </span>
                        </a>
                      );
                    });
                  })()}
                </div>

                {/* COLLAPSE/EXPAND PULL HANDLE BAR */}
                <button
                  type="button"
                  onClick={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
                  className={`absolute top-1/2 -translate-y-1/2 z-30 transition-all duration-300 ease-in-out cursor-pointer group ${
                    isMobileSidebarOpen 
                      ? 'start-24 sm:start-28 -ms-2.5' 
                      : 'start-0'
                  }`}
                  title={lang === 'ar' ? (isMobileSidebarOpen ? 'إخفاء الأقسام' : 'إظهار الأقسام') : lang === 'en' ? (isMobileSidebarOpen ? 'Hide Categories' : 'Show Categories') : (isMobileSidebarOpen ? 'Kategorileri Gizle' : 'Kategorileri Göster')}
                >
                  {/* Sleek Pull Handle Tab */}
                  <div className="w-5 h-12 bg-white/95 backdrop-blur-xs border border-slate-300/90 text-slate-700 hover:text-orange-600 hover:bg-orange-50 shadow-md rounded-e-xl flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-all">
                    <span className="w-1 h-3 rounded-full bg-orange-500 group-hover:bg-orange-600 transition"></span>
                    <i className={`fas ${
                      isAr 
                        ? (isMobileSidebarOpen ? 'fa-chevron-right' : 'fa-chevron-left') 
                        : (isMobileSidebarOpen ? 'fa-chevron-left' : 'fa-chevron-right')
                    } text-[11px]`}></i>
                  </div>
                </button>

                {/* MAIN SUBCATEGORY / PRODUCTS CONTENT AREA (MOBILE) */}
                <div className="flex-1 bg-white p-2 sm:p-3 overflow-y-auto custom-scrollbar flex flex-col min-w-0 transition-all duration-300">
                  {(() => {
                    const mobileSuperGroup =
                      activeSuperGroup ||
                      SIDEBAR_SUPER_GROUPS.find((g) => g.catIds.includes(activeCat)) ||
                      null;
                    if (!mobileSuperGroup) return null;
                    const childCats = CATEGORIES.filter((c) => mobileSuperGroup.catIds.includes(c.id));
                    return (
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-2 border-b border-slate-100 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveCat(0);
                            setActiveSuperGroupId(mobileSuperGroup.id);
                            setActiveSubFolderId(null);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[10.5px] font-black whitespace-nowrap shrink-0 cursor-pointer transition ${
                            activeCat === 0 && activeSuperGroupId === mobileSuperGroup.id
                              ? 'bg-orange-500 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-orange-50'
                          }`}
                        >
                          {isAr ? `الكل (${getSuperGroupLabel(mobileSuperGroup, lang)})` : `Tümü (${getSuperGroupLabel(mobileSuperGroup, lang)})`}
                        </button>
                        {childCats.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setActiveSuperGroupId(null);
                              setActiveSubFolderId(null);
                              setActiveCat(c.id);
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold whitespace-nowrap shrink-0 cursor-pointer transition ${
                              activeCat === c.id
                                ? 'bg-orange-500 text-white font-black'
                                : 'bg-slate-100 text-slate-700 hover:bg-orange-50'
                            }`}
                          >
                            {getCategoryName(c, lang)}
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                  {activeCategoryProducts.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center my-6 w-full">
                      <i className="fas fa-boxes-packing text-3xl text-slate-300 mb-2 block"></i>
                      <p className="text-xs font-bold text-slate-600">
                        {lang === 'ar' ? 'لا توجد منتجات حالياً في هذا القسم.' : lang === 'en' ? 'No products found in this category.' : 'Bu kategoride henüz ürün bulunmamaktadır.'}
                      </p>
                    </div>
                  ) : activeSubFolder ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5 pb-6">
                      {activeSubFolder.products.map((product) => (
                        <ProductCard
                          key={product.id}
                          product={product}
                          lang={lang}
                          onOpenModal={onOpenModal}
                          onOpenOptionModal={onOpenOptionModal}
                          isFavorite={favoritesSet.has(String(product.id))}
                          toggleFavorite={toggleFavorite}
                          addToCart={addToCart}
                          currentUser={currentUser}
                        />
                      ))}
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5 pb-6">
                        {visibleCategoryProducts.map((product) => (
                          <ProductCard
                            key={product.id}
                            product={product}
                            lang={lang}
                            onOpenModal={onOpenModal}
                            onOpenOptionModal={onOpenOptionModal}
                            isFavorite={favoritesSet.has(String(product.id))}
                            toggleFavorite={toggleFavorite}
                            addToCart={addToCart}
                            currentUser={currentUser}
                          />
                        ))}
                      </div>
                      {visibleCount < orderedCategoryProducts.length && (
                        <div ref={loadMoreSentinelRef} className="h-8 w-full" aria-hidden="true" />
                      )}
                    </>
                  )}

                </div>

              </div>
            </div>
          )}

          {/* MAIN PRODUCTS GRID AREA (Desktop Only `hidden md:block`) */}
          {!isMobileViewport && (
            <section className="hidden md:block flex-1 w-full min-w-0" aria-label={getCategoryName(activeCategoryObj, lang)}>

              {/* WEB/DESKTOP RICH GRID */}
              {activeSubFolder ? (
                <div className={`grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 ${isSidebarCollapsed ? 'xl:grid-cols-5 2xl:grid-cols-6' : 'xl:grid-cols-4 2xl:grid-cols-5'} gap-4 md:gap-5 pb-16`}>
                  {activeSubFolder.products.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      lang={lang}
                      onOpenModal={onOpenModal}
                      onOpenOptionModal={onOpenOptionModal}
                      isFavorite={favoritesSet.has(String(product.id))}
                      toggleFavorite={toggleFavorite}
                      addToCart={addToCart}
                      currentUser={currentUser}
                    />
                  ))}
                </div>
              ) : (
                <>
                  <div className={`grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 ${isSidebarCollapsed ? 'xl:grid-cols-5 2xl:grid-cols-6' : 'xl:grid-cols-4 2xl:grid-cols-5'} gap-4 md:gap-5 pb-16`}>
                    {visibleCategoryProducts.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        lang={lang}
                        onOpenModal={onOpenModal}
                        onOpenOptionModal={onOpenOptionModal}
                        isFavorite={favoritesSet.has(String(product.id))}
                        toggleFavorite={toggleFavorite}
                        addToCart={addToCart}
                        currentUser={currentUser}
                      />
                    ))}
                  </div>
                  {visibleCount < orderedCategoryProducts.length && (
                    <div ref={loadMoreSentinelRef} className="h-12 w-full" aria-hidden="true" />
                  )}
                </>
              )}

              {/* Empty State */}
              {activeCategoryProducts.length === 0 && (
                <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center my-6">
                  <i className="fas fa-search text-3xl text-slate-300 mb-2 block"></i>
                  <p className="text-xs font-bold text-slate-600">
                    {lang === 'ar' ? 'لم يتم العثور على منتجات في هذا القسم.' : lang === 'en' ? 'No products found in this category.' : 'Bu kategoride ürün bulunamadı.'}
                  </p>
                </div>
              )}

            </section>
          )}

        </div>

      </div>
    </div>
  );
};

export default React.memo(ShopSection);
