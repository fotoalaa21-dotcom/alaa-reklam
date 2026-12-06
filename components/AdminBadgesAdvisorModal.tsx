import React, { useMemo, useState } from 'react';
import { Lang, Product } from '../types';
import { auth } from '../firebase';
import { saveProductsBatchToFirestore } from '../firebaseService';
import { ProductPromoBadgesStack } from './ProductPromoBadge';
import { getProductDefaultImage } from '../utils/productImageHelper';
import { OperationProgressBar, OperationProgressState } from './OperationProgressBar';

export interface BadgeAdvisorSuggestion {
  productId: string;
  marketingBadges: string;
  bestSeller: boolean;
  fastDelivery: boolean;
  isAdvantageous: boolean;
  hasCoupon: boolean;
  localProduction: boolean;
  showDiscountPrice: boolean;
  oldPrice?: number;
  reason: string;
  selected: boolean;
}

interface AdminBadgesAdvisorModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Lang;
  products: Product[];
  onProductsUpdated: (updatedProducts: Product[]) => void;
}

export const AdminBadgesAdvisorModal: React.FC<AdminBadgesAdvisorModalProps> = ({
  isOpen,
  onClose,
  lang,
  products,
  onProductsUpdated,
}) => {
  const isAr = lang === 'ar';
  const [strategy, setStrategy] = useState<'smart_selective' | 'missing_only'>('smart_selective');
  const [campaignHint, setCampaignHint] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [advisorSummary, setAdvisorSummary] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<BadgeAdvisorSuggestion[]>([]);
  const [opProgress, setOpProgress] = useState<OperationProgressState | null>(null);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) {
      if (p.id) map.set(p.id, p);
    }
    return map;
  }, [products]);

  const selectedCount = useMemo(
    () => suggestions.filter((s) => s.selected).length,
    [suggestions]
  );

  if (!isOpen) return null;

  const handleRunAdvisor = async () => {
    if (products.length === 0) {
      setErrorMsg(isAr ? 'لا توجد منتجات في الكتالوج حالياً.' : 'Katalogda henüz ürün yok.');
      return;
    }

    setIsAnalyzing(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setAdvisorSummary(null);

    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/admin/ai-badges-advisor', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          products,
          strategy,
          campaignHint: campaignHint.trim(),
          lang,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(
          data?.error ||
            (isAr ? 'تعذر تشغيل مستشار الشارات حالياً.' : 'Rozet danışmanı şu an çalıştırılamadı.')
        );
      }

      const list: BadgeAdvisorSuggestion[] = Array.isArray(data.suggestions)
        ? data.suggestions.map((item: any) => ({
            productId: String(item.productId || ''),
            marketingBadges: String(item.marketingBadges || '').trim(),
            bestSeller: Boolean(item.bestSeller),
            fastDelivery: Boolean(item.fastDelivery),
            isAdvantageous: Boolean(item.isAdvantageous),
            hasCoupon: Boolean(item.hasCoupon),
            localProduction: Boolean(item.localProduction),
            showDiscountPrice: Boolean(item.showDiscountPrice),
            oldPrice: typeof item.oldPrice === 'number' && item.oldPrice > 0 ? Math.round(item.oldPrice) : undefined,
            reason: String(item.reason || '').trim(),
            selected: true,
          }))
        : [];

      if (list.length === 0) {
        setErrorMsg(
          isAr
            ? 'لم يقترح المستشار تعديلات إضافية — معظم منتجاتك تحمل شارات مناسبة بالفعل.'
            : 'Ek rozet önerisi bulunamadı — ürünleriniz zaten uygun rozetlere sahip.'
        );
      }

      setSuggestions(list);
      if (data.strategySummary) {
        setAdvisorSummary(String(data.strategySummary));
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          (isAr ? 'حدث خطأ أثناء الاتصال بالمستشار الذكي.' : 'Yapay zeka bağlantısında hata oluştu.')
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const updateSuggestion = (productId: string, patch: Partial<BadgeAdvisorSuggestion>) => {
    setSuggestions((prev) =>
      prev.map((item) => (item.productId === productId ? { ...item, ...patch } : item))
    );
  };

  const toggleAllSelected = (checked: boolean) => {
    setSuggestions((prev) => prev.map((item) => ({ ...item, selected: checked })));
  };

  const handleApplySelected = async () => {
    const chosen = suggestions.filter((s) => s.selected);
    if (chosen.length === 0) return;

    setIsApplying(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const updatesById = new Map<string, BadgeAdvisorSuggestion>();
      for (const s of chosen) {
        updatesById.set(s.productId, s);
      }

      const modifiedProducts: Product[] = [];
      const nextAllProducts: Product[] = products.map((p) => {
        const s = updatesById.get(p.id);
        if (!s) return p;

        // Strictly preserve product.freeShipping untouched — admin controls free shipping manually!
        const firstVarPrice = Array.isArray(p.variants)
          ? Number(p.variants.find((v) => Number(v?.price) > 0)?.price) || 0
          : 0;
        const effectivePrice = firstVarPrice > 0 ? firstVarPrice : Number(p.price) || 0;
        const computedOldPrice = s.showDiscountPrice
          ? (s.oldPrice && s.oldPrice > effectivePrice
              ? Math.round(s.oldPrice)
              : effectivePrice > 0
              ? Math.round(effectivePrice * 1.18)
              : undefined)
          : undefined;

        const updated: Product = {
          ...p,
          marketingBadges: s.marketingBadges.trim() || undefined,
          bestSeller: s.bestSeller,
          fastDelivery: s.fastDelivery,
          isAdvantageous: s.isAdvantageous,
          hasCoupon: s.hasCoupon,
          localProduction: s.localProduction,
          showDiscountPrice: s.showDiscountPrice,
          oldPrice: computedOldPrice,
        };
        modifiedProducts.push(updated);
        return updated;
      });

      if (modifiedProducts.length === 0) {
        setIsApplying(false);
        return;
      }

      setOpProgress({
        status: 'running',
        title: isAr
          ? `جاري حفظ ومزامنة الشارات على ${modifiedProducts.length} منتج...`
          : `${modifiedProducts.length} ürüne rozetler kaydediliyor...`,
        detail: isAr ? 'يتم التحديث الفوري لبطاقات المتجر وصفحات المنتجات' : 'Mağaza kartları ve ürün sayfaları güncelleniyor',
        current: 0,
        total: modifiedProducts.length,
        percent: 10,
      });

      await saveProductsBatchToFirestore(modifiedProducts, (info) => {
        setOpProgress({
          status: 'running',
          title: isAr
            ? `جاري حفظ الشارات الترويجية (${info.current} من ${info.total} منتج)...`
            : `Rozetler kaydediliyor (${info.current}/${info.total})...`,
          detail: isAr
            ? `الدفعة ${info.batchIndex} من ${info.totalBatches}`
            : `Grup ${info.batchIndex}/${info.totalBatches}`,
          current: info.current,
          total: info.total,
          percent: info.percent,
        });
      });
      onProductsUpdated(nextAllProducts);

      const doneText = isAr
        ? `تم اعتماد وحفظ الشارات الترويجية على ${modifiedProducts.length} منتج بنجاح ✓`
        : `${modifiedProducts.length} ürüne promosyon rozetleri kaydedildi ✓`;
      setOpProgress({
        status: 'success',
        title: doneText,
        detail: isAr
          ? 'تمت المزامنة تلقائياً في بطاقات المتجر وداخل صور صفحات المنتجات'
          : 'Mağaza kartları ve ürün görsellerinde senkronize edildi',
        current: modifiedProducts.length,
        total: modifiedProducts.length,
        percent: 100,
      });
      setSuccessMsg(doneText);
    } catch (err: any) {
      const errText =
        err?.message ||
        (isAr ? 'تعذر حفظ الشارات في قاعدة البيانات.' : 'Rozetler veritabanına kaydedilemedi.');
      setOpProgress({
        status: 'error',
        title: isAr ? 'تعذر حفظ الشارات الترويجية' : 'Rozetler kaydedilemedi',
        detail: errText,
      });
      setErrorMsg(errText);
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      dir={isAr ? 'rtl' : 'ltr'}
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl bg-white rounded-3xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-l from-slate-950 via-slate-900 to-zinc-900 text-white px-5 py-4 flex items-center justify-between gap-4 border-b border-slate-800">
          <div className="space-y-1 text-start">
            <div className="flex items-center gap-2 text-amber-400 text-[11px] font-black">
              <i className="fas fa-wand-magic-sparkles"></i>
              <span>{isAr ? 'المستشار الذكي للشارات الترويجية' : 'Akıllı Promosyon Rozeti Danışmanı'}</span>
            </div>
            <h3 className="text-base sm:text-lg font-black text-white leading-snug">
              {isAr
                ? 'اقتراح وتوزيع الشارات الترويجية بذكاء مع مزامنة موحّدة'
                : 'Yapay Zeka ile Promosyon Rozetlerini Akıllı Dağıtın'}
            </h3>
            <p className="text-[11px] text-slate-300">
              {isAr
                ? 'تُحفظ الشارات مباشرة على نفس المنتج لتظهر تلقائياً في بطاقة المتجر وداخل صورة صفحة المنتج دون أي تكرار — مع إبقاء «شحن مجاني» بيدك يدوياً.'
                : 'Rozetler doğrudan ürüne kaydedilir; kartlarda ve ürün görselinde otomatik senkronize edilir.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer shrink-0"
            aria-label="Close"
          >
            <i className="fas fa-times text-sm"></i>
          </button>
        </div>

        {/* Controls Bar */}
        <div className="bg-slate-50 border-b border-slate-200 px-5 py-3.5 space-y-3 text-start">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            {/* Strategy Segmented Switch */}
            <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => setStrategy('smart_selective')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer whitespace-nowrap ${
                  strategy === 'smart_selective'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isAr ? 'توزيع ذكي متوازن (موصى به)' : 'Dengeli Akıllı Dağıtım'}
              </button>
              <button
                type="button"
                onClick={() => setStrategy('missing_only')}
                className={`px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer whitespace-nowrap ${
                  strategy === 'missing_only'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isAr ? 'المنتجات بدون شارات فقط' : 'Sadece Rozetsiz Ürünler'}
              </button>
            </div>

            {/* Optional Campaign Hint Input */}
            <input
              type="text"
              value={campaignHint}
              onChange={(e) => setCampaignHint(e.target.value)}
              placeholder={
                isAr
                  ? 'توجيه اختياري للمستشار (مثال: ركز على الآرمات الفاخرة ومطبوعات المطاعم)...'
                  : 'İsteğe bağlı yönlendirme (örn. lüks tabelalara odaklan)...'
              }
              className="flex-1 h-9 px-3 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 placeholder:text-slate-400 focus:outline-hidden focus:border-orange-500"
            />

            {/* Run Advisor Button */}
            <button
              type="button"
              onClick={handleRunAdvisor}
              disabled={isAnalyzing || isApplying}
              className="h-9 px-4 rounded-xl bg-gradient-to-l from-orange-600 to-amber-500 hover:from-orange-500 hover:to-amber-400 disabled:opacity-50 text-white font-black text-xs flex items-center justify-center gap-2 shadow-sm cursor-pointer whitespace-nowrap transition"
            >
              <i className={`fas ${isAnalyzing ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`}></i>
              <span>
                {isAnalyzing
                  ? isAr
                    ? 'جاري تحليل الكتالوج...'
                    : 'Katalog analiz ediliyor...'
                  : isAr
                  ? 'تحليل واقتراح الشارات'
                  : 'Rozetleri Analiz Et'}
              </span>
            </button>
          </div>

          {advisorSummary && (
            <div className="bg-amber-50 border border-amber-200/80 rounded-xl px-3.5 py-2 text-xs font-bold text-amber-950 flex items-start gap-2">
              <i className="fas fa-lightbulb text-amber-600 mt-0.5 shrink-0"></i>
              <span>{advisorSummary}</span>
            </div>
          )}

          {errorMsg && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2 text-xs font-bold text-rose-800 flex items-center gap-2">
              <i className="fas fa-exclamation-circle text-rose-600 shrink-0"></i>
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2 text-xs font-bold text-emerald-900 flex items-center gap-2">
              <i className="fas fa-check-circle text-emerald-600 shrink-0"></i>
              <span>{successMsg}</span>
            </div>
          )}
        </div>

        {/* Body / Suggestions Review List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-white">
          {suggestions.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-3 max-w-lg mx-auto">
              <div className="w-14 h-14 rounded-2xl bg-orange-50 border border-orange-100 text-orange-600 flex items-center justify-center mx-auto text-xl">
                <i className="fas fa-award"></i>
              </div>
              <h4 className="text-sm font-black text-slate-900">
                {isAr
                  ? 'جاهز لتحليل منتجاتك واقتراح شارات ترويجية احترافية'
                  : 'Ürünlerinizi analiz edip profesyonel rozetler önermeye hazır'}
              </h4>
              <p className="text-xs text-slate-500 leading-relaxed">
                {isAr
                  ? 'اضغط على «تحليل واقتراح الشارات» ليقوم المستشار بفحص منتجاتك واقتراح شارات مميزة مثل (تريند إنستغرام #1، جودة ملكية VIP، الأكثر طلباً، تسليم سريع، إنتاج ورشتنا) — يمكنك مراجعة وتعديل أي شارة قبل الحفظ.'
                  : 'Yapay zeka danışmanı kataloğunuzu inceleyip her ürüne uygun ticari rozetler önerir. Kaydetmeden önce düzenleyebilirsiniz.'}
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                <label className="inline-flex items-center gap-2 text-xs font-black text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedCount === suggestions.length && suggestions.length > 0}
                    onChange={(e) => toggleAllSelected(e.target.checked)}
                    className="accent-orange-600 w-4 h-4 cursor-pointer"
                  />
                  <span>
                    {isAr
                      ? `تحديد الكل (${selectedCount} من ${suggestions.length} منتج مقترح)`
                      : `Tümünü Seç (${selectedCount}/${suggestions.length})`}
                  </span>
                </label>
                <span className="text-[11px] font-bold text-slate-400">
                  {isAr ? 'معاينة حية لشكل الشارات قبل الحفظ' : 'Kaydetmeden önce canlı önizleme'}
                </span>
              </div>

              <div className="space-y-3">
                {suggestions.map((item) => {
                  const prod = productMap.get(item.productId);
                  if (!prod) return null;

                  const previewProduct: Product = {
                    ...prod,
                    marketingBadges: item.marketingBadges || undefined,
                    bestSeller: item.bestSeller,
                    fastDelivery: item.fastDelivery,
                    isAdvantageous: item.isAdvantageous,
                    hasCoupon: item.hasCoupon,
                    localProduction: item.localProduction,
                  };

                  return (
                    <div
                      key={item.productId}
                      className={`rounded-2xl border p-3.5 transition ${
                        item.selected
                          ? 'border-orange-200 bg-orange-50/25'
                          : 'border-slate-200 bg-slate-50/50 opacity-65'
                      }`}
                    >
                      <div className="flex flex-col md:flex-row items-start gap-3.5">
                        {/* Checkbox + Thumbnail */}
                        <div className="flex items-center gap-3 shrink-0">
                          <input
                            type="checkbox"
                            checked={item.selected}
                            onChange={(e) =>
                              updateSuggestion(item.productId, { selected: e.target.checked })
                            }
                            className="accent-orange-600 w-4 h-4 cursor-pointer"
                          />
                          <div className="w-16 h-16 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden relative shrink-0">
                            <img
                              src={getProductDefaultImage(prod)}
                              alt={prod.nameAr}
                              className="w-full h-full object-contain"
                              referrerPolicy="no-referrer"
                             loading="lazy" decoding="async" width={400} height={400}/>
                          </div>
                        </div>

                        {/* Product Info + Editable Controls */}
                        <div className="flex-1 min-w-0 space-y-2.5 w-full text-start">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h5 className="text-xs sm:text-sm font-black text-slate-900 truncate">
                                {isAr ? prod.nameAr : prod.nameTr}
                              </h5>
                              {item.reason && (
                                <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                                  {item.reason}
                                </p>
                              )}
                            </div>

                            {/* Live Visual Preview of Exact Storefront Badges + Selective Old/New Price */}
                            <div className="shrink-0 flex flex-col items-end gap-1">
                              <ProductPromoBadgesStack
                                product={previewProduct}
                                lang={lang}
                                size="md"
                                maxBadges={3}
                              />
                              {(() => {
                                const firstVar = Array.isArray(prod.variants)
                                  ? Number(prod.variants.find((v) => Number(v?.price) > 0)?.price) || 0
                                  : 0;
                                const effPrice = firstVar > 0 ? firstVar : Number(prod.price) || 0;
                                if (effPrice <= 0) return null;
                                const previewOld = item.showDiscountPrice
                                  ? (item.oldPrice && item.oldPrice > effPrice
                                      ? item.oldPrice
                                      : Math.round(effPrice * 1.18))
                                  : null;
                                return (
                                  <div dir="ltr" className="inline-flex items-baseline gap-1.5 text-[11px] font-mono">
                                    <span className="font-extrabold text-orange-600">{effPrice.toLocaleString('tr-TR')} TL</span>
                                    {previewOld && (
                                      <span className="text-[10px] text-slate-400 line-through">{previewOld.toLocaleString('tr-TR')} TL</span>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>

                          {/* Editable Marketing Badge Text + Toggle Flags */}
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <input
                              type="text"
                              value={item.marketingBadges}
                              onChange={(e) =>
                                updateSuggestion(item.productId, {
                                  marketingBadges: e.target.value,
                                })
                              }
                              placeholder={
                                isAr ? 'نص الشارة الترويجية الخاصة...' : 'Özel promosyon rozeti...'
                              }
                              className="sm:w-64 h-8 px-2.5 bg-white border border-slate-200 focus:border-orange-500 rounded-lg text-xs font-bold text-slate-800 focus:outline-hidden"
                            />

                            <div className="flex flex-wrap items-center gap-1.5">
                              {(
                                [
                                  { key: 'bestSeller', ar: 'الأكثر طلباً', tr: 'Çok Satan' },
                                  { key: 'fastDelivery', ar: 'تسليم سريع', tr: 'Hızlı Teslimat' },
                                  { key: 'isAdvantageous', ar: 'سعر مميز', tr: 'Avantajlı' },
                                  { key: 'hasCoupon', ar: 'فرصة كوبون', tr: 'Kuponlu' },
                                  { key: 'localProduction', ar: 'إنتاج ورشتنا', tr: 'Yerli Üretim' },
                                  { key: 'showDiscountPrice', ar: 'سعر قديم وجديد', tr: 'Eski/Yeni Fiyat' },
                                ] as const
                              ).map((flag) => {
                                const active = Boolean(item[flag.key]);
                                return (
                                  <button
                                    key={flag.key}
                                    type="button"
                                    onClick={() =>
                                      updateSuggestion(item.productId, { [flag.key]: !active })
                                    }
                                    className={`px-2 py-1 rounded-lg text-[10px] font-black border transition cursor-pointer ${
                                      active
                                        ? flag.key === 'showDiscountPrice'
                                          ? 'bg-orange-600 text-white border-orange-600'
                                          : 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'
                                    }`}
                                  >
                                    {isAr ? flag.ar : flag.tr}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Live Progress Bar for Applying Badges */}
        {opProgress && (
          <div className="px-5 py-2.5 bg-white border-t border-slate-200">
            <OperationProgressBar
              state={opProgress}
              lang={lang}
              compact
              onDismiss={() => setOpProgress(null)}
            />
          </div>
        )}

        {/* Footer Actions */}
        <div className="bg-slate-50 border-t border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] font-bold text-slate-500">
            {isAr
              ? 'خيار «شحن مجاني» محمي ولا يتم تفعيله تلقائياً — يمكنك تفعيله يدوياً لأي منتج.'
              : 'Ücretsiz Kargo seçeneği otomatik açılmaz — her zaman manuel kontrolünüzdedir.'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-black cursor-pointer transition"
            >
              {isAr ? 'إغلاق' : 'Kapat'}
            </button>
            <button
              type="button"
              onClick={handleApplySelected}
              disabled={selectedCount === 0 || isApplying}
              className="h-9 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-black flex items-center gap-2 shadow-sm cursor-pointer transition"
            >
              <i className={`fas ${isApplying ? 'fa-spinner fa-spin' : 'fa-check'}`}></i>
              <span>
                {isApplying
                  ? isAr
                    ? 'جاري الحفظ والمزامنة...'
                    : 'Kaydediliyor...'
                  : isAr
                  ? `اعتماد وتطبيق على (${selectedCount}) منتج`
                  : `${selectedCount} Ürüne Uygula`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminBadgesAdvisorModal;
