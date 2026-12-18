import React, { useState, useEffect, useMemo } from 'react';
import { CuratedBundle, Product, Lang } from '../types';
import {
  listenToCuratedBundles,
  saveCuratedBundleToFirestore,
  deleteCuratedBundleFromFirestore,
  seedDefaultCuratedBundles,
  calculateBundlePricing,
} from '../utils/curatedBundles';
import { getProductDefaultImage } from '../utils/productImageHelper';
import { PRODUCTS_DB, CATEGORIES } from '../constants';
import { auth } from '../firebase';

interface AdminCuratedBundlesManagerProps {
  lang: Lang;
  products?: Product[];
  showToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}

interface AiBundleSuggestion extends CuratedBundle {
  reasonAr?: string;
  reasonTr?: string;
}

export const AdminCuratedBundlesManager: React.FC<AdminCuratedBundlesManagerProps> = ({
  lang,
  products = PRODUCTS_DB,
  showToast,
}) => {
  const isAr = lang === 'ar';
  const [bundles, setBundles] = useState<CuratedBundle[]>([]);
  const [editingBundle, setEditingBundle] = useState<CuratedBundle | null>(null);
  const [editingSuggestionId, setEditingSuggestionId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Smart AI Advisor states
  const [isAiGeneratingAll, setIsAiGeneratingAll] = useState(false);
  const [isAiSuggestingSingle, setIsAiSuggestingSingle] = useState(false);
  const [isPublishingAllSuggestions, setIsPublishingAllSuggestions] = useState(false);
  const [aiAdvisorSummary, setAiAdvisorSummary] = useState<string | null>(null);
  const [aiSuggestions, setAiSuggestions] = useState<AiBundleSuggestion[]>([]);
  const [aiSingleHint, setAiSingleHint] = useState('');

  // Inline confirmation states (no window.confirm)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // Search & category filter inside product picker
  const [productSearch, setProductSearch] = useState('');
  const [selectedCatId, setSelectedCatId] = useState<number | 'all'>('all');

  useEffect(() => {
    const unsub = listenToCuratedBundles((data) => {
      setBundles(data);
    });
    return () => unsub();
  }, []);

  const resolveProductThumb = (skuOrId: string, fallbackImg?: string): string => {
    const prod = products.find((p) => p.id === skuOrId || p.sku === skuOrId);
    if (prod) return getProductDefaultImage(prod);
    return fallbackImg || '';
  };

  const handleToggleActive = async (bundle: CuratedBundle) => {
    try {
      const updated = { ...bundle, isActive: !bundle.isActive };
      await saveCuratedBundleToFirestore(updated);
      showToast?.(
        isAr
          ? updated.isActive
            ? 'تم تفعيل الباقة بنجاح'
            : 'تم تعطيل الباقة'
          : updated.isActive
          ? 'Paket aktif edildi'
          : 'Paket pasif edildi',
        'success'
      );
    } catch (e: any) {
      showToast?.(e.message || 'Error updating bundle', 'error');
    }
  };

  const stripSuggestionFields = (b: CuratedBundle & { reasonAr?: string; reasonTr?: string }): CuratedBundle => {
    const { reasonAr: _ra, reasonTr: _rt, ...clean } = b;
    return clean;
  };

  const handleSaveBundle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBundle) return;
    if (!editingBundle.productSkus || editingBundle.productSkus.length === 0) {
      showToast?.(
        isAr ? 'يرجى اختيار منتج واحد على الأقل للباقة من القائمة أدناه' : 'Lütfen pakete en az 1 ürün seçin',
        'error'
      );
      return;
    }

    setIsSaving(true);
    try {
      const pulledImages = editingBundle.productSkus
        .map((sku) => {
          const p = products.find((item) => item.id === sku || item.sku === sku);
          return p ? getProductDefaultImage(p) : '';
        })
        .filter(Boolean);

      const previewImages =
        pulledImages.length > 0
          ? pulledImages.slice(0, 4)
          : (editingBundle.previewImages || []).slice(0, 4);

      const bundleToSave: CuratedBundle = {
        ...stripSuggestionFields(editingBundle),
        previewImages,
        productsCount: editingBundle.productSkus.length,
      };

      await saveCuratedBundleToFirestore(bundleToSave);
      if (editingSuggestionId) {
        setAiSuggestions((prev) => prev.filter((s) => s.id !== editingSuggestionId));
        setEditingSuggestionId(null);
      }
      showToast?.(isAr ? 'تم حفظ ونشر الباقة بنجاح' : 'Paket başarıyla kaydedildi', 'success');
      setEditingBundle(null);
    } catch (e: any) {
      showToast?.(e.message || 'Error saving bundle', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteBundle = async (id: string) => {
    try {
      await deleteCuratedBundleFromFirestore(id);
      setConfirmDeleteId(null);
      showToast?.(isAr ? 'تم حذف الباقة بنجاح' : 'Paket silindi', 'info');
    } catch (e: any) {
      showToast?.(e.message || 'Error deleting bundle', 'error');
    }
  };

  const handleResetDefaults = async () => {
    try {
      await seedDefaultCuratedBundles();
      setConfirmResetOpen(false);
      showToast?.(isAr ? 'تمت استعادة الباقات الأساسية بنجاح' : 'Varsayılan paketler yüklendi', 'success');
    } catch (e: any) {
      showToast?.(e.message || 'Error restoring bundles', 'error');
    }
  };

  const handleCreateNew = () => {
    const defaultProducts = products.filter((p) => Number(p.price) > 0 || (p.variants && p.variants.length > 0)).slice(0, 3);
    const defaultSkus = defaultProducts.map((p) => p.id);
    const defaultImages = defaultProducts.map((p) => getProductDefaultImage(p)).filter(Boolean);

    setEditingSuggestionId(null);
    setAiSingleHint('');
    setEditingBundle({
      id: `bundle-${Date.now()}`,
      titleAr: '',
      titleTr: '',
      descAr: '',
      descTr: '',
      badgeAr: 'باقة مميزة • خصم خاص',
      badgeTr: 'Özel Fırsat Paketi',
      itemsSummaryAr: '',
      itemsSummaryTr: '',
      discountPercent: 15,
      productsCount: defaultSkus.length,
      productSkus: defaultSkus,
      previewImages: defaultImages,
      isActive: true,
      order: bundles.length + 1,
    });
  };

  // ✨ Smart Advisor: Generate a full suite of real-catalog curated bundles
  const handleAiGenerateAllBundles = async () => {
    if (!products || products.length < 2) {
      showToast?.(
        isAr
          ? 'يجب وجود منتجين على الأقل في المتجر ليقوم المستشار الذكي بتكوين الباقات'
          : 'Akıllı öneri için mağazada en az 2 ürün olmalıdır',
        'error'
      );
      return;
    }

    setIsAiGeneratingAll(true);
    setAiAdvisorSummary(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/admin/ai-bundles-advisor', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          mode: 'generate_all',
          bundleCount: 6,
          lang,
          existingTitles: bundles.map((b) => (isAr ? b.titleAr : b.titleTr)).filter(Boolean),
          products: products.map((p) => ({
            id: p.id,
            sku: p.sku,
            nameAr: p.nameAr,
            nameTr: p.nameTr,
            catId: p.catId,
            subCatName: p.subCatName,
            price: p.price,
            costPriceTRY: p.costPriceTRY,
            image: p.image,
            variants: p.variants?.slice(0, 3).map((v) => ({ price: v.price })),
            marketingBadges: p.marketingBadges,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || (isAr ? 'تعذر توليد الباقات الذكية' : 'Akıllı paketler oluşturulamadı'));
      }

      const generated: AiBundleSuggestion[] = (Array.isArray(data.bundles) ? data.bundles : []).map(
        (b: AiBundleSuggestion, idx: number) => ({
          ...b,
          order: bundles.length + idx + 1,
          previewImages: (b.productSkus || [])
            .map((sku) => resolveProductThumb(sku))
            .filter(Boolean)
            .slice(0, 4),
        })
      );

      setAiSuggestions(generated);
      setAiAdvisorSummary(data.advisorSummary || null);
      showToast?.(
        isAr
          ? `اقترح المستشار الذكي ${generated.length} باقات حقيقية من منتجاتك — يمكنك مراجعتها وتعديلها أو نشرها فوراً`
          : `Akıllı danışman ${generated.length} gerçek paket önerdi`,
        'success'
      );
    } catch (e: any) {
      showToast?.(e.message || (isAr ? 'حدث خطأ أثناء تحليل الكتالوج' : 'Analiz hatası'), 'error');
    } finally {
      setIsAiGeneratingAll(false);
    }
  };

  // ✨ Smart Advisor inside Edit/Create Modal: Auto-pick best matching real products & copy for a single bundle
  const handleAiSuggestSingleBundle = async () => {
    if (!editingBundle || !products || products.length < 2) return;
    setIsAiSuggestingSingle(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const hint = aiSingleHint.trim() || editingBundle.titleAr.trim() || editingBundle.titleTr.trim();
      const res = await fetch('/api/admin/ai-bundles-advisor', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          mode: 'suggest_single',
          bundleHint: hint,
          lang,
          existingTitles: bundles
            .filter((b) => b.id !== editingBundle.id)
            .map((b) => (isAr ? b.titleAr : b.titleTr))
            .filter(Boolean),
          products: products.map((p) => ({
            id: p.id,
            sku: p.sku,
            nameAr: p.nameAr,
            nameTr: p.nameTr,
            catId: p.catId,
            subCatName: p.subCatName,
            price: p.price,
            costPriceTRY: p.costPriceTRY,
            image: p.image,
            variants: p.variants?.slice(0, 3).map((v) => ({ price: v.price })),
            marketingBadges: p.marketingBadges,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data?.success || !data?.bundle) {
        throw new Error(data?.error || (isAr ? 'تعذر اقتراح منتجات الباقة' : 'Paket önerisi alınamadı'));
      }

      const suggested: AiBundleSuggestion = data.bundle;
      const pulledImages = (suggested.productSkus || [])
        .map((sku) => resolveProductThumb(sku))
        .filter(Boolean)
        .slice(0, 4);

      setEditingBundle({
        ...editingBundle,
        titleAr: suggested.titleAr || editingBundle.titleAr,
        titleTr: suggested.titleTr || editingBundle.titleTr,
        descAr: suggested.descAr || editingBundle.descAr,
        descTr: suggested.descTr || editingBundle.descTr,
        badgeAr: suggested.badgeAr || editingBundle.badgeAr,
        badgeTr: suggested.badgeTr || editingBundle.badgeTr,
        itemsSummaryAr: suggested.itemsSummaryAr || editingBundle.itemsSummaryAr,
        itemsSummaryTr: suggested.itemsSummaryTr || editingBundle.itemsSummaryTr,
        discountPercent: suggested.discountPercent || editingBundle.discountPercent || 15,
        productSkus: suggested.productSkus,
        productsCount: suggested.productSkus.length,
        previewImages: pulledImages,
      });

      showToast?.(
        isAr
          ? `تم اختيار ${suggested.productSkus.length} منتجات متكاملة وتعبئة تفاصيل الباقة تلقائياً — عدّل ما تشاء ثم احفظ`
          : `${suggested.productSkus.length} uyumlu ürün otomatik seçildi`,
        'success'
      );
    } catch (e: any) {
      showToast?.(e.message || (isAr ? 'تعذر الاتصال بالمستشار الذكي' : 'Danışman hatası'), 'error');
    } finally {
      setIsAiSuggestingSingle(false);
    }
  };

  const handlePublishSingleSuggestion = async (suggestion: AiBundleSuggestion) => {
    try {
      const clean = stripSuggestionFields({
        ...suggestion,
        order: bundles.length + 1,
        previewImages: (suggestion.productSkus || [])
          .map((sku) => resolveProductThumb(sku))
          .filter(Boolean)
          .slice(0, 4),
      });
      await saveCuratedBundleToFirestore(clean);
      setAiSuggestions((prev) => prev.filter((s) => s.id !== suggestion.id));
      showToast?.(isAr ? `تم نشر «${suggestion.titleAr}» بنجاح` : `"${suggestion.titleTr}" yayınlandı`, 'success');
    } catch (e: any) {
      showToast?.(e.message || 'Error publishing bundle', 'error');
    }
  };

  const handlePublishAllSuggestions = async () => {
    if (aiSuggestions.length === 0) return;
    setIsPublishingAllSuggestions(true);
    try {
      let nextOrder = bundles.length + 1;
      for (const suggestion of aiSuggestions) {
        const clean = stripSuggestionFields({
          ...suggestion,
          order: nextOrder++,
          previewImages: (suggestion.productSkus || [])
            .map((sku) => resolveProductThumb(sku))
            .filter(Boolean)
            .slice(0, 4),
        });
        await saveCuratedBundleToFirestore(clean);
      }
      const count = aiSuggestions.length;
      setAiSuggestions([]);
      setAiAdvisorSummary(null);
      showToast?.(
        isAr ? `تم اعتماد ونشر ${count} باقات ذكية في المتجر بنجاح (يمكنك تعديل أي باقة لاحقاً)` : `${count} akıllı paket yayınlandı`,
        'success'
      );
    } catch (e: any) {
      showToast?.(e.message || 'Error publishing bundles', 'error');
    } finally {
      setIsPublishingAllSuggestions(false);
    }
  };

  // Filtered products inside visual selector
  const selectableProducts = useMemo(() => {
    return products.filter((p) => {
      const q = productSearch.toLowerCase().trim();
      const matchSearch =
        !q ||
        p.nameAr.toLowerCase().includes(q) ||
        p.nameTr.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        (p.sku && p.sku.toLowerCase().includes(q));

      const matchCat = selectedCatId === 'all' || p.catId === selectedCatId;
      return matchSearch && matchCat;
    });
  }, [products, productSearch, selectedCatId]);

  // Selected products for currently edited bundle
  const selectedProductsObjects = useMemo(() => {
    if (!editingBundle || !editingBundle.productSkus) return [];
    return editingBundle.productSkus
      .map((sku) => products.find((p) => p.id === sku || p.sku === sku))
      .filter((p): p is Product => Boolean(p));
  }, [editingBundle, products]);

  // Live pricing stats for currently edited bundle
  const editingPricing = useMemo(() => {
    if (!editingBundle) return null;
    return calculateBundlePricing(editingBundle, products);
  }, [editingBundle, products]);

  // Toggle a product SKU in the current bundle
  const handleToggleProductSku = (sku: string) => {
    if (!editingBundle) return;
    const currentSkus = editingBundle.productSkus || [];
    const exists = currentSkus.includes(sku);
    const nextSkus = exists ? currentSkus.filter((s) => s !== sku) : [...currentSkus, sku];

    const matchedProds = nextSkus
      .map((s) => products.find((p) => p.id === s || p.sku === s))
      .filter(Boolean) as Product[];

    const autoSummaryAr = matchedProds
      .slice(0, 4)
      .map((p) => p.nameAr.split(' ').slice(0, 2).join(' '))
      .join(' + ');
    const autoSummaryTr = matchedProds
      .slice(0, 4)
      .map((p) => p.nameTr.split(' ').slice(0, 2).join(' '))
      .join(' + ');
    const autoImages = matchedProds
      .slice(0, 4)
      .map((p) => getProductDefaultImage(p))
      .filter(Boolean);

    setEditingBundle({
      ...editingBundle,
      productSkus: nextSkus,
      productsCount: nextSkus.length,
      itemsSummaryAr: editingBundle.itemsSummaryAr || autoSummaryAr,
      itemsSummaryTr: editingBundle.itemsSummaryTr || autoSummaryTr,
      previewImages: autoImages,
    });
  };

  return (
    <div className="space-y-6 text-start">
      {/* Top Banner & Control Bar */}
      <div className="bg-gradient-to-r from-orange-600 to-amber-600 text-white rounded-3xl p-6 shadow-md flex items-center justify-between gap-4 flex-wrap">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="bg-white/20 px-2.5 py-0.5 rounded-full text-xs font-bold text-white">
              <i className="fas fa-layer-group"></i>
            </span>
            <h2 className="text-lg md:text-xl font-black">
              {isAr ? 'إدارة شريط المجموعات والباقات (مجموعات قد تعجبك)' : 'Özel Paketler ve Koleksiyonlar Yönetimi'}
            </h2>
          </div>
          <p className="text-xs text-orange-100 max-w-2xl leading-relaxed">
            {isAr
              ? 'التحكم الإداري البصري الكامل في بطاقات الحزم المجمعة المعروضة بالمتجر. استخدم المستشار الذكي لتكوين باقات حقيقية من منتجاتك تلقائياً، ثم عدّل أو انشر بلمسة واحدة.'
              : 'Ürün ve anasayfada yer alan paketleri görsel olarak yönetin veya Akıllı Danışman ile gerçek ürünlerinizden otomatik paketler oluşturun.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {/* ✨ Primary Smart Advisor Button */}
          <button
            type="button"
            onClick={handleAiGenerateAllBundles}
            disabled={isAiGeneratingAll}
            className="bg-slate-900 hover:bg-slate-800 disabled:opacity-70 text-white px-4 py-2.5 rounded-xl text-xs font-black transition shadow-lg border border-white/20 flex items-center gap-2 cursor-pointer"
          >
            <i className={`fas ${isAiGeneratingAll ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles text-amber-300'}`}></i>
            <span>
              {isAiGeneratingAll
                ? isAr
                  ? 'المستشار يحلل منتجاتك...'
                  : 'Danışman analiz ediyor...'
                : isAr
                ? 'المستشار الذكي: توليد الباقات تلقائياً'
                : 'Akıllı Danışman: Otomatik Paketler'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleCreateNew}
            className="bg-white hover:bg-slate-100 text-orange-700 px-4 py-2.5 rounded-xl text-xs font-black transition shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <i className="fas fa-plus"></i>
            <span>{isAr ? 'إضافة باقة جديدة' : 'Yeni Paket Ekle'}</span>
          </button>

          {confirmResetOpen ? (
            <div className="flex items-center gap-1.5 bg-white/15 border border-white/30 px-2.5 py-1.5 rounded-xl">
              <span className="text-[11px] font-bold">{isAr ? 'تأكيد الاستعادة؟' : 'Onayla?'}</span>
              <button
                type="button"
                onClick={handleResetDefaults}
                className="bg-white text-orange-700 px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer"
              >
                {isAr ? 'نعم' : 'Evet'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="bg-white/20 text-white px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'İptal'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="bg-white/10 hover:bg-white/20 text-white border border-white/30 px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
              title={isAr ? 'استعادة الباقات الافتراضية' : 'Varsayılanları Geri Yükle'}
            >
              <i className="fas fa-undo"></i>
              <span>{isAr ? 'استعادة الافتراضية' : 'Varsayılanlar'}</span>
            </button>
          )}
        </div>
      </div>

      {/* ✨ Smart Advisor Proposed Bundles Review Panel */}
      {aiSuggestions.length > 0 && (
        <div className="bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 text-white rounded-3xl p-5 sm:p-6 shadow-xl border border-indigo-500/30 space-y-5 animate-fade-in">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-4">
            <div className="space-y-1.5 max-w-3xl">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="bg-amber-400/20 text-amber-300 border border-amber-400/30 px-2.5 py-0.5 rounded-full text-[11px] font-black flex items-center gap-1.5">
                  <i className="fas fa-wand-magic-sparkles"></i>
                  <span>{isAr ? 'توصيات المستشار الذكي (من كتالوجك الحقيقي)' : 'Akıllı Danışman Önerileri'}</span>
                </span>
                <span className="text-xs font-mono text-indigo-200 font-bold">
                  {aiSuggestions.length} {isAr ? 'باقات مقترحة' : 'önerilen paket'}
                </span>
              </div>
              {aiAdvisorSummary && (
                <p className="text-xs text-slate-200 leading-relaxed">{aiAdvisorSummary}</p>
              )}
              <p className="text-[11px] text-slate-400">
                {isAr
                  ? 'يمكنك تعديل أي باقة مقترحة قبل النشر، أو اعتمادها جميعاً بضغطة واحدة ثم تعديلها في أي وقت.'
                  : 'Yayınlamadan önce herhangi bir paketi düzenleyebilir veya tek tıkla hepsini yayınlayabilirsiniz.'}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <button
                type="button"
                onClick={handlePublishAllSuggestions}
                disabled={isPublishingAllSuggestions}
                className="bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 px-4 py-2 rounded-xl text-xs font-black shadow-md flex items-center gap-2 cursor-pointer transition"
              >
                <i className={`fas ${isPublishingAllSuggestions ? 'fa-spinner fa-spin' : 'fa-check-double'}`}></i>
                <span>
                  {isPublishingAllSuggestions
                    ? isAr
                      ? 'جاري النشر...'
                      : 'Yayınlanıyor...'
                    : isAr
                    ? `اعتماد ونشر الكل (${aiSuggestions.length})`
                    : `Tümünü Yayınla (${aiSuggestions.length})`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAiSuggestions([]);
                  setAiAdvisorSummary(null);
                }}
                className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition"
              >
                {isAr ? 'إغلاق' : 'Kapat'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {aiSuggestions.map((sug) => {
              const pricing = calculateBundlePricing(sug, products);
              return (
                <div
                  key={sug.id}
                  className="bg-white text-slate-900 rounded-2xl p-4 border border-slate-200 shadow-sm flex flex-col justify-between gap-3"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="inline-block bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-black px-2 py-0.5 rounded-md mb-1">
                          {isAr ? sug.badgeAr : sug.badgeTr}
                        </span>
                        <h4 className="font-black text-sm text-slate-900">
                          {isAr ? sug.titleAr : sug.titleTr}
                        </h4>
                      </div>
                      <div dir="ltr" className="text-end shrink-0">
                        <span className="text-[10px] text-slate-400 line-through block font-mono">
                          {pricing.totalOriginalPrice} ₺
                        </span>
                        <span className="text-sm font-black text-emerald-600 font-mono">
                          {pricing.discountedPrice} ₺
                        </span>
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      {isAr ? sug.descAr : sug.descTr}
                    </p>

                    {(sug.reasonAr || sug.reasonTr) && (
                      <div className="bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-2 text-[11px] text-amber-900 flex items-start gap-2">
                        <i className="fas fa-lightbulb text-amber-500 mt-0.5 shrink-0"></i>
                        <span>{isAr ? sug.reasonAr : sug.reasonTr}</span>
                      </div>
                    )}

                    {/* Real Matched Products inside this suggestion */}
                    <div className="space-y-1.5">
                      {pricing.includedProducts.map((prod) => (
                        <div
                          key={prod.id}
                          className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 rounded-xl p-1.5"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              src={getProductDefaultImage(prod)}
                              alt={prod.nameAr}
                              className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0 bg-white"
                             loading="lazy" decoding="async" width={32} height={32}/>
                            <span className="text-[11px] font-bold text-slate-800 truncate">
                              {isAr ? prod.nameAr : prod.nameTr}
                            </span>
                          </div>
                          <span dir="ltr" className="text-[10px] font-mono font-black text-slate-600 shrink-0">
                            {Number(prod.price) || (prod.variants && prod.variants[0]?.price) || 0} ₺
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Proposal Actions */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handlePublishSingleSuggestion(sug)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition"
                      >
                        <i className="fas fa-check"></i>
                        <span>{isAr ? 'نشر فوري' : 'Yayınla'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSuggestionId(sug.id);
                          setEditingBundle(stripSuggestionFields(sug));
                        }}
                        className="bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 px-3 py-1.5 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer transition"
                      >
                        <i className="fas fa-pen"></i>
                        <span>{isAr ? 'تعديل قبل النشر' : 'Düzenle'}</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAiSuggestions((prev) => prev.filter((s) => s.id !== sug.id))}
                      className="text-xs font-bold text-slate-400 hover:text-rose-600 px-2 py-1 cursor-pointer transition"
                    >
                      {isAr ? 'تجاهل' : 'Yoksay'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Empty State Prompt if no bundles published yet */}
      {bundles.length === 0 && aiSuggestions.length === 0 && (
        <div className="bg-white border border-dashed border-slate-300 rounded-3xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-orange-50 text-orange-600 flex items-center justify-center mx-auto text-xl">
            <i className="fas fa-wand-magic-sparkles"></i>
          </div>
          <h3 className="text-base font-black text-slate-900">
            {isAr ? 'لا توجد باقات منشورة حالياً' : 'Henüz yayınlanmış paket yok'}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {isAr
              ? 'اضغط على زر «المستشار الذكي: توليد الباقات تلقائياً» بالأعلى ليقوم بتحليل منتجاتك الحقيقية وبناء باقات احترافية جاهزة للتعديل والنشر.'
              : 'Gerçek ürünlerinizden otomatik paketler oluşturmak için yukarıdaki Akıllı Danışman düğmesine tıklayın.'}
          </p>
        </div>
      )}

      {/* Bundles Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {bundles.map((bundle) => {
          const pricing = calculateBundlePricing(bundle, products);
          const thumbs =
            bundle.productSkus && bundle.productSkus.length > 0
              ? bundle.productSkus.slice(0, 4).map((sku, idx) => resolveProductThumb(sku, bundle.previewImages?.[idx]))
              : (bundle.previewImages || []).slice(0, 4);

          return (
            <div
              key={bundle.id}
              className={`bg-white rounded-2xl border transition-all duration-200 p-4 shadow-2xs flex flex-col justify-between ${
                bundle.isActive ? 'border-slate-200 hover:border-orange-300' : 'border-slate-200 opacity-60 bg-slate-50'
              }`}
            >
              <div>
                {/* Header: Title + Active Toggle */}
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <span className="text-[10px] font-mono text-slate-400 block font-bold">
                      {bundle.id}
                    </span>
                    <h4 className="font-black text-sm text-slate-900 mt-0.5">
                      {isAr ? bundle.titleAr : bundle.titleTr}
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleActive(bundle)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer flex items-center gap-1 shrink-0 ${
                      bundle.isActive
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-slate-100 text-slate-500 border-slate-300'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${bundle.isActive ? 'bg-emerald-500' : 'bg-slate-400'}`}></span>
                    <span>{bundle.isActive ? (isAr ? 'مفعلة' : 'Aktif') : isAr ? 'معطلة' : 'Pasif'}</span>
                  </button>
                </div>

                {/* 4-Thumbnails Preview Collage */}
                <div className="grid grid-cols-4 gap-1.5 my-3">
                  {thumbs.filter((img): img is string => typeof img === 'string' && img.trim().length > 0).map((img, idx) => (
                    <div key={idx} className="aspect-square rounded-lg overflow-hidden bg-slate-100 border border-slate-200">
                      <img src={img.trim()} alt="Thumbnail" className="w-full h-full object-cover"  loading="lazy" decoding="async" width={400} height={400}/>
                    </div>
                  ))}
                </div>

                {/* Summary & Badge */}
                <div className="space-y-1.5 text-xs text-slate-600">
                  <p className="line-clamp-2 text-[11px] leading-relaxed">
                    {isAr ? bundle.descAr : bundle.descTr}
                  </p>

                  {(bundle.itemsSummaryAr || bundle.itemsSummaryTr) && (
                    <span className="inline-block bg-slate-100 text-slate-700 text-[10px] font-bold px-2 py-0.5 rounded-md border border-slate-200">
                      {isAr ? bundle.itemsSummaryAr : bundle.itemsSummaryTr}
                    </span>
                  )}

                  {/* Real-time Pricing Info */}
                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-1.5">
                      <span className="bg-red-50 text-red-700 text-[10px] font-black px-2 py-0.5 rounded border border-red-200">
                        {isAr ? `خصم ${pricing.discountPercent}%` : `%${pricing.discountPercent} İndirim`}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {isAr ? `${pricing.includedProducts.length} منتجات مدمجة` : `${pricing.includedProducts.length} ürün`}
                      </span>
                    </div>

                    <div dir="ltr" className="text-end">
                      <span className="text-[10px] text-slate-400 line-through block font-mono">
                        {pricing.totalOriginalPrice} ₺
                      </span>
                      <span className="text-xs font-black text-emerald-600 font-mono">
                        {pricing.discountedPrice} ₺
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingSuggestionId(null);
                    setAiSingleHint('');
                    setEditingBundle(bundle);
                  }}
                  className="bg-slate-100 hover:bg-orange-50 text-slate-700 hover:text-orange-600 px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                >
                  <i className="fas fa-edit text-xs"></i>
                  <span>{isAr ? 'تعديل الباقة والمنتجات' : 'Düzenle'}</span>
                </button>

                {confirmDeleteId === bundle.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleDeleteBundle(bundle.id)}
                      className="bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 rounded-lg text-[11px] font-black cursor-pointer"
                    >
                      {isAr ? 'تأكيد الحذف' : 'Sil'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="bg-slate-100 text-slate-600 px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer"
                    >
                      {isAr ? 'إلغاء' : 'İptal'}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(bundle.id)}
                    className="text-slate-400 hover:text-red-600 p-1.5 transition text-xs cursor-pointer"
                    title={isAr ? 'حذف الباقة' : 'Sil'}
                  >
                    <i className="fas fa-trash-alt"></i>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Edit / Create Bundle Visual Modal */}
      {editingBundle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
          <form
            onSubmit={handleSaveBundle}
            className="bg-white rounded-3xl max-w-4xl w-full border border-slate-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col text-start animate-scale-in"
          >
            {/* Modal Header */}
            <div className="bg-slate-900 text-white p-4 sm:p-5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-orange-500/20 text-orange-400 flex items-center justify-center text-sm font-black">
                  <i className="fas fa-layer-group"></i>
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-white">
                    {isAr ? 'التحكم الإداري الكامل في الباقة والمجموعة' : 'Paket ve Ürün Koleksiyonu Yönetimi'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {isAr
                      ? 'دع المستشار الذكي يختار المنتجات والتفاصيل تلقائياً، أو حدّد المنتجات يدوياً من كتالوجك'
                      : 'Akıllı Danışmanın ürünleri otomatik seçmesini sağlayın veya kataloğunuzdan elle seçin'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingBundle(null);
                  setEditingSuggestionId(null);
                }}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Modal Scrollable Content */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-5 text-xs">
              {/* ✨ Smart Single-Bundle Auto-Fill Bar */}
              <div className="bg-gradient-to-r from-indigo-50 via-blue-50 to-amber-50 border border-indigo-200/80 rounded-2xl p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 text-xs">
                    <i className="fas fa-wand-magic-sparkles"></i>
                  </span>
                  <input
                    type="text"
                    value={aiSingleHint}
                    onChange={(e) => setAiSingleHint(e.target.value)}
                    placeholder={
                      isAr
                        ? 'اكتب فكرة الباقة (مثال: افتتاح مطعم، مكتب عقاري، معرض...) أو اتركه فارغاً للاقتراح التلقائي'
                        : 'Paket fikri yazın (örn: restoran açılışı, ofis...) veya otomatik seçim için boş bırakın'
                    }
                    className="flex-1 bg-white border border-indigo-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-indigo-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAiSuggestSingleBundle}
                  disabled={isAiSuggestingSingle}
                  className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white px-4 py-2 rounded-xl text-xs font-black flex items-center justify-center gap-2 shrink-0 cursor-pointer transition shadow-xs"
                >
                  <i className={`fas ${isAiSuggestingSingle ? 'fa-spinner fa-spin' : 'fa-sparkles'}`}></i>
                  <span>
                    {isAiSuggestingSingle
                      ? isAr
                        ? 'جاري اختيار المنتجات...'
                        : 'Ürünler seçiliyor...'
                      : isAr
                      ? 'جلب المنتجات والوصف ذكياً'
                      : 'Akıllı Ürün & Açıklama Getir'}
                  </span>
                </button>
              </div>

              {/* Basic Bundle Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isAr ? 'اسم الباقة (عربي): *' : 'Paket Adı (Arapça): *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={editingBundle.titleAr}
                    onChange={(e) => setEditingBundle({ ...editingBundle, titleAr: e.target.value })}
                    placeholder="مجموعة المتجر الكاملة • افتتاح الفرع"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isAr ? 'اسم الباقة (تركي): *' : 'Paket Adı (Türkçe): *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={editingBundle.titleTr}
                    onChange={(e) => setEditingBundle({ ...editingBundle, titleTr: e.target.value })}
                    placeholder="Tam Mağaza Açılış Paketi"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isAr ? 'الوصف المختصر (عربي):' : 'Kısa Açıklama (Arapça):'}
                  </label>
                  <textarea
                    rows={2}
                    value={editingBundle.descAr}
                    onChange={(e) => setEditingBundle({ ...editingBundle, descAr: e.target.value })}
                    placeholder="لوحة إعلانية خارجية + أكياس قماشية + كروت أعمال + فواتير رسمية..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isAr ? 'الوصف المختصر (تركي):' : 'Kısa Açıklama (Türkçe):'}
                  </label>
                  <textarea
                    rows={2}
                    value={editingBundle.descTr}
                    onChange={(e) => setEditingBundle({ ...editingBundle, descTr: e.target.value })}
                    placeholder="Dış mekan tabela + bez çanta + kartvizit + fatura..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              {/* Pricing & Badges Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-orange-50/50 p-3.5 rounded-2xl border border-orange-200/70">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isAr ? 'نسبة الخصم (%):' : 'İndirim Oranı (%):'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={80}
                    value={editingBundle.discountPercent ?? 15}
                    onChange={(e) => setEditingBundle({ ...editingBundle, discountPercent: parseInt(e.target.value, 10) || 0 })}
                    className="w-full bg-white border border-slate-200 rounded-xl p-2 font-bold outline-none focus:border-orange-500 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isAr ? 'سعر مخصص للباقة (TL اختياري):' : 'Sabit Paket Fiyatı (Opsiyonel):'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editingBundle.bundlePrice || ''}
                    onChange={(e) =>
                      setEditingBundle({
                        ...editingBundle,
                        bundlePrice: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                    placeholder="مثال: 3250"
                    className="w-full bg-white border border-slate-200 rounded-xl p-2 font-bold outline-none focus:border-orange-500 font-mono text-emerald-600"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isAr ? 'الشارة الترويجية (Badge):' : 'Etiket Metni:'}
                  </label>
                  <input
                    type="text"
                    value={editingBundle.badgeAr || ''}
                    onChange={(e) => setEditingBundle({ ...editingBundle, badgeAr: e.target.value })}
                    placeholder="الأكثر طلباً • وفر 15%"
                    className="w-full bg-white border border-slate-200 rounded-xl p-2 outline-none focus:border-orange-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {isAr ? 'ملخص العناصر (العنوان الفرعي):' : 'Özet Maddeler:'}
                  </label>
                  <input
                    type="text"
                    value={editingBundle.itemsSummaryAr || ''}
                    onChange={(e) => setEditingBundle({ ...editingBundle, itemsSummaryAr: e.target.value })}
                    placeholder="لوحة + أكياس + كروت + فواتير"
                    className="w-full bg-white border border-slate-200 rounded-xl p-2 outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              {/* Selected Products Tray (Real-time Live Tray) */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                    <h4 className="font-black text-slate-900 text-xs sm:text-sm">
                      {isAr ? 'المنتجات المختارة في هذه الباقة:' : 'Pakete Dahil Edilen Ürünler:'}
                    </h4>
                    <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-full">
                      {selectedProductsObjects.length} {isAr ? 'منتجات' : 'ürün'}
                    </span>
                  </div>

                  {editingPricing && (
                    <div className="flex items-center gap-3 text-xs">
                      <div className="text-end">
                        <span className="text-[10px] text-slate-400 block">{isAr ? 'المجموع الأصلي:' : 'Orijinal:'}</span>
                        <span dir="ltr" className="font-bold line-through text-slate-400 font-mono">
                          {editingPricing.totalOriginalPrice} ₺
                        </span>
                      </div>
                      <div className="text-end">
                        <span className="text-[10px] text-emerald-700 block font-bold">
                          {isAr ? 'سعر الباقة بعد الخصم:' : 'İndirimli Fiyat:'}
                        </span>
                        <span dir="ltr" className="font-black text-emerald-600 font-mono text-sm">
                          {editingPricing.discountedPrice} ₺
                        </span>
                      </div>
                      <div className="text-end bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200">
                        <span className="text-[10px] text-emerald-800 font-bold block">{isAr ? 'توفير العميل:' : 'Tasarruf:'}</span>
                        <span dir="ltr" className="font-black text-emerald-700 font-mono">+{editingPricing.savingsAmount} ₺</span>
                      </div>
                    </div>
                  )}
                </div>

                {selectedProductsObjects.length === 0 ? (
                  <div className="p-4 bg-white border border-dashed border-amber-300 rounded-xl text-center text-amber-700 font-medium">
                    {isAr
                      ? 'لم تختر أي منتج بعد. استخدم زر «جلب المنتجات والوصف ذكياً» أو اختر يدوياً من القائمة أدناه.'
                      : 'Henüz ürün seçilmedi. Akıllı seçim yapın veya aşağıdan seçin.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-48 overflow-y-auto pe-1">
                    {selectedProductsObjects.map((prod) => (
                      <div
                        key={prod.id}
                        className="flex items-center justify-between gap-2 p-2 bg-white rounded-xl border border-slate-200 shadow-2xs"
                      >
                        <div className="flex items-center gap-2 truncate min-w-0">
                          <img
                            src={getProductDefaultImage(prod)}
                            alt={prod.nameAr}
                            className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                           loading="lazy" decoding="async" width={40} height={40}/>
                          <div className="truncate">
                            <p className="font-bold text-[11px] text-slate-800 truncate">
                              {isAr ? prod.nameAr : prod.nameTr}
                            </p>
                            <span className="text-[10px] text-slate-400 font-mono">
                              <span dir="ltr" className="inline-block">
                                {Number(prod.price) || (prod.variants && prod.variants[0]?.price) || 0} ₺
                              </span>{' '}
                              • SKU: {prod.id}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleToggleProductSku(prod.id)}
                          className="w-6 h-6 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center text-xs transition cursor-pointer shrink-0"
                          title={isAr ? 'إزالة من الباقة' : 'Kaldır'}
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Visual Interactive Product Selector Grid */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-base text-orange-500 font-black">
                      <i className="fas fa-shopping-bag"></i>
                    </span>
                    <h4 className="font-black text-slate-900 text-xs sm:text-sm">
                      {isAr ? 'اختر المنتجات لإضافتها للباقة (انقر على أي منتج للتحديد):' : 'Pakete Ürün Ekle (Seçmek için tıklayın):'}
                    </h4>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    {/* Search */}
                    <div className="relative flex-1 sm:w-48">
                      <input
                        type="text"
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        placeholder={isAr ? 'بحث بالاسم أو الكود...' : 'Ara...'}
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs outline-none focus:bg-white focus:border-orange-500"
                      />
                      {productSearch && (
                        <button
                          type="button"
                          onClick={() => setProductSearch('')}
                          className="absolute end-2 top-1.5 text-slate-400 text-xs"
                        >
                          ✕
                        </button>
                      )}
                    </div>

                    {/* Category Filter */}
                    <select
                      value={selectedCatId}
                      onChange={(e) => setSelectedCatId(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                      className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold outline-none"
                    >
                      <option value="all">{isAr ? 'كافة التصنيفات' : 'Tüm Kategoriler'}</option>
                      {CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {isAr ? c.nameAr : c.nameTr}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Grid of All Store Products */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 max-h-72 overflow-y-auto p-1 border border-slate-200 rounded-2xl bg-slate-50/50">
                  {selectableProducts.map((p) => {
                    const isSelected = editingBundle.productSkus?.includes(p.id) || editingBundle.productSkus?.includes(p.sku || '');
                    const displayPrice = Number(p.price) || (p.variants && p.variants[0]?.price) || 0;

                    return (
                      <div
                        key={p.id}
                        onClick={() => handleToggleProductSku(p.id)}
                        className={`relative rounded-xl border p-2 flex flex-col justify-between transition-all cursor-pointer select-none group ${
                          isSelected
                            ? 'bg-orange-50/80 border-orange-500 shadow-sm ring-1 ring-orange-500'
                            : 'bg-white border-slate-200 hover:border-slate-300 hover:shadow-2xs'
                        }`}
                      >
                        {/* Checkbox badge */}
                        <div
                          className={`absolute top-2 end-2 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold z-10 transition ${
                            isSelected
                              ? 'bg-orange-500 text-white shadow-xs'
                              : 'bg-white/80 border border-slate-300 text-transparent group-hover:text-slate-300'
                          }`}
                        >
                          <i className="fas fa-check"></i>
                        </div>

                        {/* Thumbnail */}
                        <div className="aspect-square rounded-lg overflow-hidden bg-slate-100 border border-slate-100 mb-2">
                          <img
                            src={getProductDefaultImage(p)}
                            alt={p.nameAr}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            loading="lazy"
                           decoding="async" width={400} height={400}/>
                        </div>

                        {/* Info */}
                        <div className="space-y-0.5">
                          <p className="font-black text-[11px] text-slate-800 line-clamp-2 leading-snug">
                            {isAr ? p.nameAr : p.nameTr}
                          </p>
                          <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1">
                            <span className="font-mono text-slate-400 font-bold truncate max-w-[60px]">{p.id}</span>
                            <span dir="ltr" className="font-black text-emerald-600 font-mono">
                              {displayPrice} ₺
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setEditingBundle(null);
                  setEditingSuggestionId(null);
                }}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-200/80 transition cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'İptal'}
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white font-black text-xs px-6 py-2.5 rounded-xl shadow-md transition cursor-pointer flex items-center gap-2"
              >
                <i className={`fas ${isSaving ? 'fa-spinner fa-spin' : 'fa-check'}`}></i>
                <span>{isSaving ? (isAr ? 'جاري الحفظ...' : 'Kaydediliyor...') : isAr ? 'حفظ ونشر الباقة' : 'Paketi Kaydet'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
