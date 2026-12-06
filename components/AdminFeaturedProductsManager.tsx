import React, { useState, useEffect, useMemo } from 'react';
import { 
  Lang, 
  Product, 
  SiteConfig, 
  RecommendationsControlConfig, 
  RecommendationWidgetConfig,
  SiteMostRequestedItem 
} from '../types';
import {
  getSiteConfigFromFirestore,
  DEFAULT_SITE_CONFIG,
  listenToProducts
} from '../firebaseService';
import {
  saveSiteConfigToFirestore
} from '../adminFirebaseService';
import { PRODUCTS_DB, CATEGORIES } from '../constants';
import { auth } from '../firebase';
import { getProductDefaultImage } from '../utils/productImageHelper';

interface AdminFeaturedProductsManagerProps {
  lang: Lang;
  products?: Product[];
}

export const AdminFeaturedProductsManager: React.FC<AdminFeaturedProductsManagerProps> = ({
  lang,
  products: passedProducts
}) => {
  const isAr = lang === 'ar';

  // Products List State
  const [storeProducts, setStoreProducts] = useState<Product[]>(() => {
    return Array.isArray(passedProducts) ? passedProducts : PRODUCTS_DB;
  });

  useEffect(() => {
    if (Array.isArray(passedProducts)) {
      setStoreProducts(passedProducts);
    }
  }, [passedProducts]);

  useEffect(() => {
    const unsub = listenToProducts((list) => {
      setStoreProducts(Array.isArray(list) ? list : []);
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  // Site Config State
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [isAiAdvising, setIsAiAdvising] = useState<'active' | 'all' | null>(null);
  const [aiAdvisorNote, setAiAdvisorNote] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Active Target Section Tab
  const [activeSectionKey, setActiveSectionKey] = useState<keyof RecommendationsControlConfig>('mostRequested');

  // Search & Filter for Catalog Picker
  const [catalogQuery, setCatalogQuery] = useState('');
  const [catalogCatFilter, setCatalogCatFilter] = useState<number | 'all'>('all');

  // Drag and Drop State
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Load configuration on mount
  useEffect(() => {
    let isMounted = true;
    getSiteConfigFromFirestore()
      .then((data) => {
        if (isMounted) {
          setSiteConfig(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error("Error loading site config in AdminFeaturedProductsManager:", err);
        if (isMounted) setLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  // Filter Catalog Products
  const filteredCatalog = useMemo(() => {
    return storeProducts.filter((p) => {
      const q = catalogQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        p.nameAr.toLowerCase().includes(q) ||
        (p.nameTr && p.nameTr.toLowerCase().includes(q)) ||
        (p.id && p.id.toLowerCase().includes(q)) ||
        (p.sku && p.sku.toLowerCase().includes(q));

      const matchesCat = catalogCatFilter === 'all' || p.catId === Number(catalogCatFilter);
      return matchesSearch && matchesCat;
    });
  }, [storeProducts, catalogQuery, catalogCatFilter]);

  // Sections Definitions
  const sectionsList: { key: keyof RecommendationsControlConfig; titleAr: string; titleTr: string; icon: string; color: string; descAr: string; descTr: string }[] = [
    {
      key: 'mostRequested',
      titleAr: 'الأكثر طلباً 🔥',
      titleTr: 'En Çok Talep Edilenler 🔥',
      icon: 'fa-fire',
      color: 'from-amber-500 to-orange-600',
      descAr: 'المنتجات والمطبوعات الأكثر مبيعاً ورواجاً في واجهة المتجر الرئيسية',
      descTr: 'Mağaza ana sayfasında en çok satan ve en popüler baskı ve reklam ürünleri'
    },
    {
      key: 'similarProducts',
      titleAr: 'منتجات مشابهة 📦',
      titleTr: 'Benzer Ürünler 📦',
      icon: 'fa-cubes',
      color: 'from-blue-500 to-indigo-600',
      descAr: 'مقترحات ذكية لمنتجات مرتبطة تظهر داخل صفحات تفاصيل المنتج',
      descTr: 'Ürün detay sayfalarında gösterilen akıllı ilişkili ürün önerileri'
    },
    {
      key: 'curatedBundles',
      titleAr: 'مجموعات قد تعجبك 🎁',
      titleTr: 'Sizin İçin Paket ve Setler 🎁',
      icon: 'fa-boxes-stacked',
      color: 'from-purple-500 to-pink-600',
      descAr: 'باقات متكاملة وتجهيزات هويات تجارية معروضة كأطقم موفرة',
      descTr: 'Avantajlı setler halinde sunulan kurumsal kimlik ve baskı paketleri'
    },
    {
      key: 'inspiredByInterests',
      titleAr: 'قطع من وحي اهتماماتك ✨',
      titleTr: 'İlginizi Çekebilecek Seçimler ✨',
      icon: 'fa-wand-magic-sparkles',
      color: 'from-indigo-500 to-cyan-600',
      descAr: 'منتجات مقترحة بناءً على سلوك التصفح وفئات الاهتمام',
      descTr: 'Gezinme davranışına ve ilgi alanlarına göre önerilen ürünler'
    },
    {
      key: 'shoppersAlsoViewed',
      titleAr: 'ما شاهده المتسوقون أيضاً 👀',
      titleTr: 'Diğer Müşterilerin İnceledikleri 👀',
      icon: 'fa-eye',
      color: 'from-emerald-500 to-teal-600',
      descAr: 'منتجات قام متسوقون آخرون بتصفحها وشرائها معاّ',
      descTr: 'Diğer müşterilerin birlikte incelediği ve satın aldığı ürünler'
    }
  ];

  const currentWidgetConfig: RecommendationWidgetConfig = siteConfig.recommendationsControl?.[activeSectionKey] || {
    id: activeSectionKey,
    enabled: true,
    titleAr: sectionsList.find(s => s.key === activeSectionKey)?.titleAr || '',
    titleTr: sectionsList.find(s => s.key === activeSectionKey)?.titleTr || '',
    maxDisplayCount: 8,
    selectionMode: 'custom_skus',
    customSkus: []
  };

  // Helper to save site config immediately to Firestore and dispatch local sync event
  const persistAndSyncConfig = async (newConfig: SiteConfig) => {
    setSaving(true);
    setSyncStatus(null);
    try {
      await saveSiteConfigToFirestore(newConfig);
      setSiteConfig(newConfig);
      // Dispatch global window event for instant live store update
      window.dispatchEvent(new CustomEvent('alaa-site-config-updated', { detail: newConfig }));
      setSyncStatus({
        type: 'success',
        message: isAr ? '✨ تم المزامنة الفورية وإعادة الترتيب بنجاح لموقع المتجر!' : '✨ Anında senkronizasyon tamamlandı!'
      });
      setTimeout(() => setSyncStatus(null), 4000);
    } catch (err: any) {
      console.error("Sync error in AdminFeaturedProductsManager:", err);
      setSyncStatus({
        type: 'error',
        message: isAr ? `❌ فشلت المزامنة: ${err?.message || 'خطأ غير معروف'}` : `❌ Hata: ${err?.message}`
      });
    } finally {
      setSaving(false);
    }
  };

  // Get current active section custom SKUs list (strictly deduplicated shortcut references to the primary catalog)
  const currentSkus: string[] = useMemo(() => {
    const customList = Array.isArray(currentWidgetConfig.customSkus) ? currentWidgetConfig.customSkus : [];
    if (customList.length > 0) {
      return Array.from(new Set(customList.filter(Boolean)));
    }
    if (activeSectionKey === 'mostRequested' && configHasMostRequestedItems(siteConfig)) {
      const items = siteConfig.mostRequested?.items || [];
      if (items.length > 0) {
        return Array.from(new Set(items.map((i: any) => i.id || i.sku).filter(Boolean)));
      }
    }
    return [];
  }, [siteConfig, activeSectionKey, currentWidgetConfig]);

  function configHasMostRequestedItems(cfg: SiteConfig): boolean {
    return Array.isArray(cfg.mostRequested?.items) && cfg.mostRequested.items.length > 0;
  }

  const buildMostRequestedItemsFromIds = (ids: string[]): SiteMostRequestedItem[] => {
    return ids
      .map((id) => storeProducts.find((p) => p.id === id || p.sku === id))
      .filter((p): p is Product => Boolean(p))
      .map((prod) => {
        const cat = CATEGORIES.find((c) => c.id === prod.catId);
        return {
          id: prod.id,
          titleAr: prod.nameAr,
          titleTr: prod.nameTr,
          categoryNameAr: cat?.nameAr || prod.subCatName || 'منتجات مميزة',
          categoryNameTr: cat?.nameTr || 'Öne Çıkanlar',
          imageUrl: prod.image,
          badgeAr: 'الأكثر مبيعاً 🔥',
          badgeTr: 'Çok Satan 🔥',
          price: prod.price ? `${prod.price} ₺` : '',
        };
      });
  };

  // 🤖 One-Click AI Merchandising Advisor (curates, ranks & immediately publishes to Firestore)
  const handleRunAiAdvisor = async (mode: 'active' | 'all') => {
    if (storeProducts.length === 0) {
      setSyncStatus({
        type: 'error',
        message: isAr
          ? 'لا توجد منتجات في المتجر حالياً — أضف منتجاتك أولاً ليقوم المستشار الذكي بترتيبها ورفعها بكبسة زر.'
          : 'Mağazada henüz ürün yok — önce ürün ekleyin, ardından Yapay Zeka Danışmanı tek tıkla sıralasın.',
      });
      return;
    }

    setIsAiAdvising(mode);
    setSyncStatus(null);
    setAiAdvisorNote(null);

    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/admin/ai-featured-advisor', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          products: storeProducts,
          activeSectionKey,
          maxDisplayCount: currentWidgetConfig.maxDisplayCount || 8,
          mode,
          lang,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || (isAr ? 'فشل تحليل المستشار الذكي' : 'Yapay zeka analizi başarısız'));
      }

      const baseRecControl: RecommendationsControlConfig = {
        ...(DEFAULT_SITE_CONFIG.recommendationsControl!),
        ...(siteConfig.recommendationsControl || {}),
      };

      let updatedConfig: SiteConfig;

      if (mode === 'all' && data.sections) {
        const sectionKeys: Array<keyof RecommendationsControlConfig> = [
          'mostRequested',
          'similarProducts',
          'curatedBundles',
          'inspiredByInterests',
          'shoppersAlsoViewed',
        ];
        const nextRecControl: RecommendationsControlConfig = { ...baseRecControl };
        for (const key of sectionKeys) {
          const pickedIds: string[] = Array.isArray(data.sections[key]) ? data.sections[key] : [];
          if (pickedIds.length > 0) {
            const secMeta = sectionsList.find((s) => s.key === key);
            const existingWidget = baseRecControl[key] || {
              id: key,
              enabled: true,
              titleAr: secMeta?.titleAr || '',
              titleTr: secMeta?.titleTr || '',
              maxDisplayCount: 8,
              selectionMode: 'custom_skus' as const,
              customSkus: [],
            };
            nextRecControl[key] = {
              ...existingWidget,
              enabled: true,
              selectionMode: 'custom_skus',
              customSkus: pickedIds,
            };
          }
        }

        const mostReqIds: string[] = Array.isArray(data.sections.mostRequested) ? data.sections.mostRequested : [];
        updatedConfig = {
          ...siteConfig,
          recommendationsControl: nextRecControl,
          ...(mostReqIds.length > 0
            ? {
                mostRequested: {
                  ...(siteConfig.mostRequested || {}),
                  items: buildMostRequestedItemsFromIds(mostReqIds),
                },
              }
            : {}),
        };
      } else {
        const pickedIds: string[] = Array.isArray(data.productIds) ? data.productIds : [];
        if (pickedIds.length === 0) {
          throw new Error(isAr ? 'لم يجد المستشار الذكي منتجات مطابقة للرفع.' : 'Eşleşen ürün bulunamadı.');
        }

        updatedConfig = {
          ...siteConfig,
          recommendationsControl: {
            ...baseRecControl,
            [activeSectionKey]: {
              ...currentWidgetConfig,
              enabled: true,
              selectionMode: 'custom_skus',
              customSkus: pickedIds,
            },
          },
          ...(activeSectionKey === 'mostRequested'
            ? {
                mostRequested: {
                  ...(siteConfig.mostRequested || {}),
                  items: buildMostRequestedItemsFromIds(pickedIds),
                },
              }
            : {}),
        };
      }

      if (data.strategySummary) {
        setAiAdvisorNote(data.strategySummary);
      }

      await persistAndSyncConfig(updatedConfig);
    } catch (err: any) {
      console.error('AI Featured Advisor error:', err);
      setSyncStatus({
        type: 'error',
        message: err?.message || (isAr ? 'حدث خطأ أثناء تشغيل المستشار الذكي' : 'Yapay zeka hatası oluştu'),
      });
    } finally {
      setIsAiAdvising(null);
    }
  };

  // Add Product SKU to Active Section
  const handleAddProductToSection = (prod: Product) => {
    const prodId = prod.id;
    if (currentSkus.includes(prodId)) {
      setSyncStatus({
        type: 'error',
        message: isAr ? 'هذا المنتج مضاف بالفعل في القائمة الحالية!' : 'Bu ürün zaten eklenmiş!'
      });
      return;
    }

    const updatedSkus = [...currentSkus, prodId];

    // If mostRequested section, sync both recommendationsControl and mostRequested.items
    const cat = CATEGORIES.find(c => c.id === prod.catId);
    const newMostReqItem: SiteMostRequestedItem = {
      id: prod.id,
      titleAr: prod.nameAr,
      titleTr: prod.nameTr,
      categoryNameAr: cat?.nameAr || prod.subCatName || 'منتجات مميزة',
      categoryNameTr: cat?.nameTr || 'Öne Çıkanlar',
      imageUrl: prod.image,
      badgeAr: 'الأكثر مبيعاً 🔥',
      badgeTr: 'Çok Satan 🔥',
      price: prod.price ? `${prod.price} ₺` : ''
    };

    const existingMostReqItems = siteConfig.mostRequested?.items || [];

    const updatedConfig: SiteConfig = {
      ...siteConfig,
      recommendationsControl: {
        ...(siteConfig.recommendationsControl || DEFAULT_SITE_CONFIG.recommendationsControl!),
        [activeSectionKey]: {
          ...currentWidgetConfig,
          customSkus: updatedSkus
        }
      },
      ...(activeSectionKey === 'mostRequested' ? {
        mostRequested: {
          ...(siteConfig.mostRequested || {}),
          items: [...existingMostReqItems, newMostReqItem]
        }
      } : {})
    };

    persistAndSyncConfig(updatedConfig);
  };

  // Remove Product SKU from Active Section
  const handleRemoveProductFromSection = (skuToRemove: string) => {
    const updatedSkus = currentSkus.filter(s => s !== skuToRemove);

    const updatedConfig: SiteConfig = {
      ...siteConfig,
      recommendationsControl: {
        ...(siteConfig.recommendationsControl || DEFAULT_SITE_CONFIG.recommendationsControl!),
        [activeSectionKey]: {
          ...currentWidgetConfig,
          customSkus: updatedSkus
        }
      },
      ...(activeSectionKey === 'mostRequested' ? {
        mostRequested: {
          ...(siteConfig.mostRequested || {}),
          items: (siteConfig.mostRequested?.items || []).filter((i: any) => (i.id || i.sku) !== skuToRemove)
        }
      } : {})
    };

    persistAndSyncConfig(updatedConfig);
  };

  // Reorder Item Up / Down
  const handleMoveItem = (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === currentSkus.length - 1) return;

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const reorderedSkus = [...currentSkus];
    const temp = reorderedSkus[index];
    reorderedSkus[index] = reorderedSkus[targetIndex];
    reorderedSkus[targetIndex] = temp;

    // Also reorder mostRequested.items if applicable
    let reorderedMostReqItems = [...(siteConfig.mostRequested?.items || [])];
    if (activeSectionKey === 'mostRequested' && reorderedMostReqItems.length === reorderedSkus.length) {
      const tempItem = reorderedMostReqItems[index];
      reorderedMostReqItems[index] = reorderedMostReqItems[targetIndex];
      reorderedMostReqItems[targetIndex] = tempItem;
    }

    const updatedConfig: SiteConfig = {
      ...siteConfig,
      recommendationsControl: {
        ...(siteConfig.recommendationsControl || DEFAULT_SITE_CONFIG.recommendationsControl!),
        [activeSectionKey]: {
          ...currentWidgetConfig,
          customSkus: reorderedSkus
        }
      },
      ...(activeSectionKey === 'mostRequested' ? {
        mostRequested: {
          ...(siteConfig.mostRequested || {}),
          items: reorderedMostReqItems
        }
      } : {})
    };

    persistAndSyncConfig(updatedConfig);
  };

  // HTML5 Drag and Drop Handlers
  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDrop = (e: React.DragEvent, dropTargetIndex: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === dropTargetIndex) {
      setDraggedIndex(null);
      setDragOverIndex(null);
      return;
    }

    const reorderedSkus = [...currentSkus];
    const [movedSku] = reorderedSkus.splice(draggedIndex, 1);
    reorderedSkus.splice(dropTargetIndex, 0, movedSku);

    let reorderedMostReqItems = [...(siteConfig.mostRequested?.items || [])];
    if (activeSectionKey === 'mostRequested' && reorderedMostReqItems.length === currentSkus.length) {
      const [movedItem] = reorderedMostReqItems.splice(draggedIndex, 1);
      reorderedMostReqItems.splice(dropTargetIndex, 0, movedItem);
    }

    setDraggedIndex(null);
    setDragOverIndex(null);

    const updatedConfig: SiteConfig = {
      ...siteConfig,
      recommendationsControl: {
        ...(siteConfig.recommendationsControl || DEFAULT_SITE_CONFIG.recommendationsControl!),
        [activeSectionKey]: {
          ...currentWidgetConfig,
          customSkus: reorderedSkus
        }
      },
      ...(activeSectionKey === 'mostRequested' ? {
        mostRequested: {
          ...(siteConfig.mostRequested || {}),
          items: reorderedMostReqItems
        }
      } : {})
    };

    persistAndSyncConfig(updatedConfig);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  // Toggle Active Section Status (Enabled / Disabled)
  const handleToggleSectionStatus = (enabled: boolean) => {
    const updatedConfig: SiteConfig = {
      ...siteConfig,
      recommendationsControl: {
        ...(siteConfig.recommendationsControl || DEFAULT_SITE_CONFIG.recommendationsControl!),
        [activeSectionKey]: {
          ...currentWidgetConfig,
          enabled
        }
      }
    };
    persistAndSyncConfig(updatedConfig);
  };

  if (loading) {
    return (
      <div className="p-16 text-center bg-white rounded-3xl border border-slate-200 shadow-xs animate-pulse space-y-4">
        <div className="w-12 h-12 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
        <h4 className="text-slate-800 text-sm font-black">
          {isAr ? 'جاري تحميل لوحة إدارة المنتجات المميزة وقوائم التوصيات...' : 'Öne çıkan ürünler yükleniyor...'}
        </h4>
      </div>
    );
  }

  const activeSectionInfo = sectionsList.find(s => s.key === activeSectionKey)!;

  return (
    <div className="space-y-6 font-sans text-start pb-20">
      
      {/* 🌟 MASTER HEADER BANNER */}
      <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 text-white rounded-3xl p-6 shadow-xl border border-slate-800 relative overflow-hidden flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
        <div className="space-y-1.5 z-10 max-w-2xl">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse"></span>
            <span className="text-xs font-black text-amber-400 tracking-wider uppercase">
              {isAr ? 'إدارة المنتجات المميزة والتوصيات الذكية' : 'Öne Çıkan Ürün Yönetimi'}
            </span>
          </div>
          <h2 className="text-xl md:text-2xl font-black text-white tracking-tight">
            {isAr ? 'تخصيص وترتيب المنتجات الأكثر طلباً والتوصيات بسحب وإفلات' : 'Öne Çıkan Ürünleri Seçin ve Sürükle-Bırak ile Sıralayın'}
          </h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            {isAr 
              ? 'اختر أي منتج من متجرك، وقم بتعيينه وتغيير ترتيبه بالكامل بالسحب والإفلات. يتم تطبيق التعديلات فورياً ومزامنتها لحظياً مع واجهة المتجر.'
              : 'Ürünleri seçin, sürükleyip bırakarak sıralayın ve anında mağazada canlı olarak yayınlayın.'}
          </p>
        </div>

        {/* 🤖 One-Click AI Merchandising Advisor Controls & Live Sync Indicator */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0 z-10 w-full md:w-auto">
          <button
            type="button"
            onClick={() => handleRunAiAdvisor('active')}
            disabled={saving || isAiAdvising !== null || storeProducts.length === 0}
            className="px-4 py-2.5 bg-gradient-to-r from-amber-400 via-orange-500 to-amber-500 hover:from-amber-300 hover:to-orange-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-black text-xs rounded-2xl transition flex items-center justify-center gap-2 shadow-lg shadow-amber-500/25 cursor-pointer"
            title={isAr ? 'يحلل مستشار الذكاء الاصطناعي منتجاتك ويرفع أفضلها لهذا القسم تلقائياً بكبسة زر' : 'Yapay zeka danışmanı bu bölüm için en iyi ürünleri tek tıkla seçip yayınlar'}
          >
            <i className={`fas ${isAiAdvising === 'active' ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-sm`}></i>
            <span>
              {isAiAdvising === 'active'
                ? (isAr ? 'جاري التحليل والرفع...' : 'Analiz Ediliyor...')
                : (isAr ? 'مستشار الذكاء: رفع هذا القسم بكبسة زر' : 'AI Danışman: Tek Tıkla Yayınla')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleRunAiAdvisor('all')}
            disabled={saving || isAiAdvising !== null || storeProducts.length === 0}
            className="px-3.5 py-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black text-xs rounded-2xl transition flex items-center justify-center gap-2 border border-indigo-400/40 shadow-md cursor-pointer"
            title={isAr ? 'توزيع ذكي وتلقائي للمنتجات على كافة الأقسام الـ 5 وحفظها فوراً' : 'Tüm 5 bölümü yapay zeka ile tek tıkla doldur ve yayınla'}
          >
            <i className={`fas ${isAiAdvising === 'all' ? 'fa-spinner fa-spin' : 'fa-robot'} text-sm text-indigo-200`}></i>
            <span>
              {isAiAdvising === 'all'
                ? (isAr ? 'جاري التوزيع...' : 'Dağıtılıyor...')
                : (isAr ? 'رفع كل الأقسام الـ 5 ذكياً' : 'Tüm 5 Bölümü AI ile Doldur')}
            </span>
          </button>

          <div className="bg-slate-900/90 border border-slate-700/80 px-3.5 py-2.5 rounded-2xl flex items-center justify-center gap-2 shadow-inner">
            <span className={`w-2.5 h-2.5 rounded-full ${saving || isAiAdvising ? 'bg-amber-400 animate-ping' : 'bg-emerald-400'}`}></span>
            <span className="text-[11px] font-bold text-slate-200 whitespace-nowrap">
              {saving ? (isAr ? 'جاري الحفظ...' : 'Kaydediliyor...') : (isAr ? 'مزامنة مباشرة ✓' : 'Canlı ✓')}
            </span>
          </div>
        </div>
      </div>

      {/* 🤖 AI Advisor Strategy Insight Card */}
      {aiAdvisorNote && (
        <div className="p-4 rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-white to-amber-50/70 flex items-start justify-between gap-3 shadow-xs animate-fade-in">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <i className="fas fa-robot text-sm"></i>
            </div>
            <div>
              <span className="text-[11px] font-black text-indigo-700 block">
                {isAr ? 'توصية مستشار الذكاء الاصطناعي (تم الرفع والحفظ تلقائياً ✓)' : 'Yapay Zeka Danışmanı Özeti (Otomatik Yayınlandı ✓)'}
              </span>
              <p className="text-xs text-slate-700 font-medium leading-relaxed mt-0.5">
                {aiAdvisorNote}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAiAdvisorNote(null)}
            className="text-slate-400 hover:text-slate-600 text-xs font-bold cursor-pointer p-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* Sync Status Banner */}
      {syncStatus && (
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 shadow-xs animate-fade-in ${
            syncStatus.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-950'
          }`}
        >
          <div className="flex items-center gap-3">
            <i className={`fas ${syncStatus.type === 'success' ? 'fa-check-circle text-emerald-600' : 'fa-exclamation-triangle text-rose-600'} text-xl`}></i>
            <span className="text-xs font-black">{syncStatus.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setSyncStatus(null)}
            className="text-slate-400 hover:text-slate-600 text-xs font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* 🧭 SECTION TABS SELECTOR */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-2.5 shadow-xs overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-2 min-w-max">
          {sectionsList.map((sec) => {
            const isSelected = activeSectionKey === sec.key;
            const count = (sec.key === 'mostRequested' && configHasMostRequestedItems(siteConfig))
              ? (siteConfig.mostRequested?.items || []).length
              : (siteConfig.recommendationsControl?.[sec.key]?.customSkus || []).length;

            return (
              <button
                key={sec.key}
                type="button"
                onClick={() => setActiveSectionKey(sec.key)}
                className={`px-4 py-2.5 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
                  isSelected
                    ? 'bg-slate-900 text-amber-400 shadow-md scale-[1.02]'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/80'
                }`}
              >
                <i className={`fas ${sec.icon} ${isSelected ? 'text-amber-400' : 'text-slate-500'}`}></i>
                <span>{isAr ? sec.titleAr : sec.titleTr}</span>
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-black ${
                  isSelected ? 'bg-amber-400 text-slate-950' : 'bg-slate-200 text-slate-700'
                }`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 🎛️ ACTIVE SECTION SETTINGS & CONTROLS HEADER */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${activeSectionInfo.color} text-white flex items-center justify-center text-lg font-black shadow-md shrink-0`}>
            <i className={`fas ${activeSectionInfo.icon}`}></i>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-black text-slate-900">{isAr ? activeSectionInfo.titleAr : activeSectionInfo.titleTr}</h3>
              <span className="text-[10px] text-slate-400 font-mono">({activeSectionKey})</span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 max-w-xl">
              {isAr ? activeSectionInfo.descAr : activeSectionInfo.descTr}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Enabled Toggle Switch */}
          <label className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 p-2.5 rounded-xl cursor-pointer">
            <input
              type="checkbox"
              checked={currentWidgetConfig.enabled ?? true}
              onChange={(e) => handleToggleSectionStatus(e.target.checked)}
              className="w-4 h-4 text-amber-500 rounded-sm"
            />
            <span className={`text-xs font-extrabold ${currentWidgetConfig.enabled ? 'text-emerald-700' : 'text-slate-400'}`}>
              {currentWidgetConfig.enabled ? (isAr ? 'عرض القسم بالموقع ✓' : 'Yayında ✓') : (isAr ? 'مخفي حالياً ✕' : 'Gizli ✕')}
            </span>
          </label>

          {/* Max Items Counter */}
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 p-2 rounded-xl">
            <span className="text-[11px] font-bold text-slate-500">{isAr ? 'عدد العرض:' : 'Limit:'}</span>
            <input
              type="number"
              min={1}
              max={24}
              value={currentWidgetConfig.maxDisplayCount || 8}
              onChange={(e) => {
                const val = parseInt(e.target.value) || 8;
                const updatedConfig: SiteConfig = {
                  ...siteConfig,
                  recommendationsControl: {
                    ...(siteConfig.recommendationsControl || DEFAULT_SITE_CONFIG.recommendationsControl!),
                    [activeSectionKey]: {
                      ...currentWidgetConfig,
                      maxDisplayCount: val
                    }
                  }
                };
                persistAndSyncConfig(updatedConfig);
              }}
              className="w-14 text-xs font-black text-center bg-white border border-slate-300 rounded-lg p-1 text-slate-900 font-mono"
            />
          </div>
        </div>
      </div>

      {/* 🧩 2-COLUMN DUAL PANEL WORKSPACE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* ========================================================
            LEFT PANEL: CATALOG PICKER (اختر منتجات المتجر)
           ======================================================== */}
        <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-3xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <i className="fas fa-search text-amber-500 text-sm"></i>
              <h4 className="text-xs font-black text-slate-900">
                {isAr ? 'كتالوج منتجات المتجر' : 'Mağaza Ürün Kataloğu'}
              </h4>
            </div>
            <span className="text-[11px] font-bold text-slate-400">
              ({filteredCatalog.length} {isAr ? 'منتج متاح' : 'ürün'})
            </span>
          </div>

          {/* Search & Filter Bar */}
          <div className="space-y-2">
            <input
              type="text"
              value={catalogQuery}
              onChange={(e) => setCatalogQuery(e.target.value)}
              placeholder={isAr ? '🔍 ابحث باسم المنتج، الكود، أو SKU...' : 'Ürün adı veya SKU ile ara...'}
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-medium text-slate-800 focus:bg-white focus:border-amber-500 outline-hidden"
            />

            <select
              value={catalogCatFilter}
              onChange={(e) => setCatalogCatFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2 font-bold text-slate-700 focus:border-amber-500 outline-hidden"
            >
              <option value="all">{isAr ? 'جميع الفئات والتصنيفات' : 'Tüm Kategoriler'}</option>
              {CATEGORIES.map(c => (
                <option key={c.id} value={c.id}>{isAr ? c.nameAr : c.nameTr}</option>
              ))}
            </select>
          </div>

          {/* Products List Scroll Box */}
          <div className="space-y-2.5 max-h-[560px] overflow-y-auto pe-1">
            {filteredCatalog.map((prod) => {
              const isAssigned = currentSkus.includes(prod.id);
              const displayProdTitle = isAr ? prod.nameAr : (prod.nameTr || prod.nameAr);

              return (
                <div
                  key={prod.id}
                  className={`p-3 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                    isAssigned
                      ? 'bg-amber-50/60 border-amber-300 opacity-90'
                      : 'bg-slate-50/80 hover:bg-white border-slate-200/80 hover:border-slate-300 hover:shadow-2xs'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={getProductDefaultImage(prod)}
                      alt={displayProdTitle}
                      className="w-12 h-12 rounded-xl object-cover border border-slate-200/90 shrink-0 bg-white"
                      loading="lazy"
                     decoding="async" width={48} height={48}/>
                    <div className="min-w-0 text-start">
                      <h5 className="text-xs font-black text-slate-900 truncate" title={displayProdTitle}>
                        {displayProdTitle}
                      </h5>
                      <div className="flex items-center gap-2 mt-0.5 text-[10px]">
                        <span className="font-mono text-slate-500 font-bold bg-white px-1.5 py-0.2 rounded-sm border border-slate-200">
                          {prod.id}
                        </span>
                        <span className="font-mono font-black text-amber-600">
                          {prod.price ? `${prod.price} ₺` : (isAr ? 'حسب الخيارات' : 'Seçime Göre')}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleAddProductToSection(prod)}
                    disabled={isAssigned || saving}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition flex items-center gap-1 shrink-0 cursor-pointer ${
                      isAssigned
                        ? 'bg-amber-200 text-amber-900 border border-amber-300 cursor-not-allowed'
                        : 'bg-slate-900 hover:bg-slate-800 text-amber-400 shadow-2xs'
                    }`}
                  >
                    {isAssigned ? (
                      <>
                        <i className="fas fa-check text-[10px]"></i>
                        <span>{isAr ? 'مضاف' : 'Eklendi'}</span>
                      </>
                    ) : (
                      <>
                        <i className="fas fa-plus text-[10px]"></i>
                        <span>{isAr ? 'إضافة' : 'Ekle'}</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* ========================================================
            RIGHT PANEL: DRAG AND DROP ASSIGNED LIST (الترتيب بالسحب)
           ======================================================== */}
        <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-3xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <i className="fas fa-grip-vertical text-amber-500 text-sm"></i>
              <h4 className="text-xs font-black text-slate-900">
                {isAr ? `قائمة (${activeSectionInfo.titleAr}) المعروضة حالياً (${currentSkus.length})` : `Aktif Gösterim Listesi (${currentSkus.length})`}
              </h4>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                🔗 {isAr ? 'اختصار مباشر للمنتج الأساسي (بدون تكرار)' : 'Ana Ürüne Doğrudan Kısayol'}
              </span>
              <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg">
                💡 {isAr ? 'اسحب الكروت لإعادة الترتيب' : 'Sürükleyip Bırakın'}
              </span>
            </div>
          </div>

          {currentSkus.length === 0 ? (
            <div className="p-12 text-center bg-slate-50 border border-dashed border-slate-300 rounded-3xl space-y-2">
              <i className="fas fa-hand-pointer text-3xl text-slate-300"></i>
              <p className="text-xs font-bold text-slate-600">
                {isAr ? 'لم تقم بإضافة أي منتجات لهذه القائمة بعد.' : 'Henüz bu bölüme ürün eklenmedi.'}
              </p>
              <p className="text-[11px] text-slate-400">
                {isAr ? 'اختر منتجات من كتالوج المتجر على اليسار لإضافتها فورياً هنا.' : 'Sol taraftaki katalogdan ürün seçip ekleyin.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[580px] overflow-y-auto pe-1">
              {currentSkus.map((sku, idx) => {
                const prod = storeProducts.find(p => p.id === sku || p.sku === sku);
                const isDragging = draggedIndex === idx;
                const isOver = dragOverIndex === idx;
                const displayAssignedTitle = prod ? (isAr ? prod.nameAr : (prod.nameTr || prod.nameAr)) : `${isAr ? 'منتج رمز:' : 'SKU:'} ${sku}`;

                return (
                  <div
                    key={sku || idx}
                    draggable
                    onDragStart={(e) => handleDragStart(e, idx)}
                    onDragOver={(e) => handleDragOver(e, idx)}
                    onDrop={(e) => handleDrop(e, idx)}
                    onDragEnd={handleDragEnd}
                    className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 cursor-grab active:cursor-grabbing ${
                      isDragging
                        ? 'opacity-40 bg-amber-100 border-amber-400 scale-95 shadow-inner'
                        : isOver
                        ? 'bg-amber-50 border-amber-500 scale-[1.01] shadow-md'
                        : 'bg-slate-50/90 hover:bg-white border-slate-200/90 hover:border-slate-300 shadow-2xs'
                    }`}
                  >
                    {/* Left Side: Drag Handle & Rank Badge & Product Details */}
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Drag Handle Icon */}
                      <div className="text-slate-400 hover:text-slate-700 cursor-grab px-1 text-sm shrink-0" title={isAr ? 'اسحب لإعادة الترتيب' : 'Sürükleyin'}>
                        <i className="fas fa-grip-vertical"></i>
                      </div>

                      {/* Rank Number */}
                      <span className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-800 font-mono font-black text-xs flex items-center justify-center shrink-0">
                        #{idx + 1}
                      </span>

                      {/* Product Thumbnail */}
                      {prod ? (
                        <img
                          src={getProductDefaultImage(prod)}
                          alt={displayAssignedTitle}
                          className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                          loading="lazy"
                         decoding="async" width={400} height={400}/>
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-slate-200 flex items-center justify-center text-slate-400 font-mono text-[10px] shrink-0">
                          {sku}
                        </div>
                      )}

                      {/* Title & SKU */}
                      <div className="min-w-0 text-start">
                        <h5 className="text-xs font-black text-slate-900 truncate max-w-[220px]" title={displayAssignedTitle}>
                          {displayAssignedTitle}
                        </h5>
                        <div className="flex items-center gap-2 mt-0.5 text-[10px] flex-wrap">
                          <span className="font-mono text-slate-500 bg-white border border-slate-200 px-1.5 py-0.2 rounded-sm font-bold">
                            {sku}
                          </span>
                          <span className="text-[9px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.2 rounded-sm">
                            🔗 {isAr ? 'اختصار للمنتج الأساسي' : 'Ana Ürün Kısayolu'}
                          </span>
                          {prod && (
                            <span className="font-mono font-black text-amber-600">
                              {prod.price ? `${prod.price} ₺` : (isAr ? 'حسب القياس' : 'Ölçüye Göre')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right Side: Reorder Arrows & Remove Button */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {/* Move Up */}
                      <button
                        type="button"
                        onClick={() => handleMoveItem(idx, 'up')}
                        disabled={idx === 0 || saving}
                        className="w-8 h-8 rounded-xl bg-white border border-slate-200/90 text-slate-700 hover:bg-slate-100 flex items-center justify-center text-xs transition disabled:opacity-30 cursor-pointer shadow-2xs"
                        title={isAr ? 'تحريك للأعلى' : 'Yukarı Taşın'}
                      >
                        ⬆️
                      </button>

                      {/* Move Down */}
                      <button
                        type="button"
                        onClick={() => handleMoveItem(idx, 'down')}
                        disabled={idx === currentSkus.length - 1 || saving}
                        className="w-8 h-8 rounded-xl bg-white border border-slate-200/90 text-slate-700 hover:bg-slate-100 flex items-center justify-center text-xs transition disabled:opacity-30 cursor-pointer shadow-2xs"
                        title={isAr ? 'تحريك للاسفل' : 'Aşağı Taşın'}
                      >
                        ⬇️
                      </button>

                      {/* Remove Button */}
                      <button
                        type="button"
                        onClick={() => handleRemoveProductFromSection(sku)}
                        disabled={saving}
                        className="w-8 h-8 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 flex items-center justify-center text-xs transition cursor-pointer"
                        title={isAr ? 'إزالة من القائمة' : 'Listeden Çıkar'}
                      >
                        <i className="fas fa-trash-alt"></i>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminFeaturedProductsManager;
