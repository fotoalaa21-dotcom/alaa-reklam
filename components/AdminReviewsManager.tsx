import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Lang, Product } from '../types';
import { auth } from '../firebase';
import {
  StoredProductReview,
  listenToAllStoreReviews,
  saveReviewToFirestore
} from '../firebaseService';
import {
  deleteProductReviewFromFirestore,
  saveStoreReviewByAdmin
} from '../adminFirebaseService';
import { getStarterReviewsForAdminSeed } from '../ratings';

interface AdminReviewsManagerProps {
  lang: Lang;
  products: Product[];
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type FilterMode = 'all' | 'store' | 'products' | 'admin_reg';

export const AdminReviewsManager: React.FC<AdminReviewsManagerProps> = ({
  lang,
  products,
  showToast,
}) => {
  const isAr = lang === 'ar';
  const [reviews, setReviews] = useState<StoredProductReview[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & search
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [selectedProductFilter, setSelectedProductFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Form state (create or edit)
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [targetType, setTargetType] = useState<'store' | 'product'>('store');
  const [formProductId, setFormProductId] = useState<string>('');
  const [productSearch, setProductSearch] = useState('');
  const [formName, setFormName] = useState('');
  const [formRole, setFormRole] = useState('');
  const [formCity, setFormCity] = useState('');
  const [formServiceName, setFormServiceName] = useState('');
  const [formRating, setFormRating] = useState<number>(5);
  const [formDate, setFormDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [formComment, setFormComment] = useState('');
  const [saving, setSaving] = useState(false);

  // Inline confirmation states (no window.confirm)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmSeedOpen, setConfirmSeedOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [seedProgress, setSeedProgress] = useState<{ done: number; total: number } | null>(null);
  const [confirmClearSeededOpen, setConfirmClearSeededOpen] = useState(false);
  const [clearingSeeded, setClearingSeeded] = useState(false);

  const formRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLoading(true);
    const unsubscribe = listenToAllStoreReviews((items) => {
      setReviews(items);
      setLoading(false);
    }, 300);
    return () => unsubscribe();
  }, []);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) {
      map.set(String(p.id), p);
    }
    return map;
  }, [products]);

  const starterPreview = useMemo(
    () => getStarterReviewsForAdminSeed(products, lang),
    [products, lang]
  );

  const existingIdsSet = useMemo(() => new Set(reviews.map((r) => r.id)), [reviews]);

  const pendingStarterCount = useMemo(
    () => starterPreview.filter((item) => !existingIdsSet.has(item.id)).length,
    [starterPreview, existingIdsSet]
  );

  const adminSeededReviews = useMemo(
    () =>
      reviews.filter(
        (r) =>
          r.id.startsWith('admin_reg_') ||
          r.id.startsWith('partner-') ||
          r.id.startsWith('partner_rev_')
      ),
    [reviews]
  );

  const stats = useMemo(() => {
    const total = reviews.length;
    const storeCount = reviews.filter((r) => r.productId === 'STORE_GENERAL').length;
    const productCount = total - storeCount;
    const avg =
      total > 0
        ? (reviews.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / total).toFixed(1)
        : '0.0';
    return { total, storeCount, productCount, avg };
  }, [reviews]);

  const productsWithReviews = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of reviews) {
      if (r.productId && r.productId !== 'STORE_GENERAL') {
        counts.set(r.productId, (counts.get(r.productId) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([pid, count]) => {
        const prod = productMap.get(pid);
        return {
          id: pid,
          count,
          label: prod ? (isAr ? prod.nameAr : prod.nameTr) : `#${pid}`,
        };
      })
      .sort((a, b) => b.count - a.count);
  }, [reviews, productMap, isAr]);

  const filteredProductsForSelect = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 120);
    return products
      .filter(
        (p) =>
          (p.nameAr || '').toLowerCase().includes(q) ||
          (p.nameTr || '').toLowerCase().includes(q) ||
          String(p.id).toLowerCase().includes(q)
      )
      .slice(0, 120);
  }, [products, productSearch]);

  const filteredReviews = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reviews.filter((r) => {
      if (filterMode === 'store' && r.productId !== 'STORE_GENERAL') return false;
      if (filterMode === 'products' && r.productId === 'STORE_GENERAL') return false;
      if (
        filterMode === 'admin_reg' &&
        !(
          r.id.startsWith('admin_reg_') ||
          r.id.startsWith('partner-') ||
          r.id.startsWith('partner_rev_')
        )
      )
        return false;
      if (selectedProductFilter !== 'ALL' && r.productId !== selectedProductFilter) return false;
      if (!q) return true;
      const prod = productMap.get(r.productId);
      const prodName = prod ? `${prod.nameAr || ''} ${prod.nameTr || ''}` : '';
      return (
        (r.name || '').toLowerCase().includes(q) ||
        (r.comment || '').toLowerCase().includes(q) ||
        (r.role || '').toLowerCase().includes(q) ||
        (r.city || '').toLowerCase().includes(q) ||
        (r.serviceName || '').toLowerCase().includes(q) ||
        prodName.toLowerCase().includes(q)
      );
    });
  }, [reviews, filterMode, selectedProductFilter, searchQuery, productMap]);

  const resetForm = () => {
    setEditingId(null);
    setTargetType('store');
    setFormProductId(products[0]?.id ? String(products[0].id) : '');
    setProductSearch('');
    setFormName('');
    setFormRole('');
    setFormCity('');
    setFormServiceName('');
    setFormRating(5);
    setFormDate(new Date().toISOString().split('T')[0]);
    setFormComment('');
  };

  const openCreateForm = (defaultTarget: 'store' | 'product' = 'store') => {
    resetForm();
    setTargetType(defaultTarget);
    setIsFormOpen(true);
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const openEditForm = (rev: StoredProductReview) => {
    setEditingId(rev.id);
    const isStore = rev.productId === 'STORE_GENERAL';
    setTargetType(isStore ? 'store' : 'product');
    setFormProductId(isStore ? (products[0]?.id ? String(products[0].id) : '') : rev.productId);
    setProductSearch('');
    setFormName(rev.name || '');
    setFormRole(rev.role || '');
    setFormCity(rev.city || '');
    setFormServiceName(rev.serviceName || '');
    setFormRating(Math.min(5, Math.max(1, Math.round(Number(rev.rating) || 5))));
    setFormDate(rev.date || new Date().toISOString().split('T')[0]);
    setFormComment(rev.comment || '');
    setIsFormOpen(true);
    setTimeout(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const uid = auth.currentUser?.uid;
    if (!uid) {
      showToast?.(
        isAr ? 'يرجى التأكد من تسجيل دخول المدير أولاً.' : 'Lütfen önce yönetici girişi yapın.',
        'error'
      );
      return;
    }

    const trimmedName = formName.trim();
    const trimmedComment = formComment.trim();
    if (!trimmedName || trimmedComment.length < 5) {
      showToast?.(
        isAr
          ? 'يرجى إدخال اسم العميل ونص التقييم (5 أحرف على الأقل).'
          : 'Lütfen müşteri adı ve yorum metnini girin (en az 5 karakter).',
        'error'
      );
      return;
    }

    const resolvedProductId = targetType === 'store' ? 'STORE_GENERAL' : formProductId;
    if (!resolvedProductId) {
      showToast?.(
        isAr ? 'يرجى اختيار المنتج المرتبط بالتقييم.' : 'Lütfen ilgili ürünü seçin.',
        'error'
      );
      return;
    }

    setSaving(true);
    try {
      const selectedProd = targetType === 'product' ? productMap.get(resolvedProductId) : undefined;
      const reviewId =
        editingId || `admin_rev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      await saveStoreReviewByAdmin({
        id: reviewId,
        productId: resolvedProductId,
        userId: uid,
        name: trimmedName,
        rating: Math.min(5, Math.max(1, Math.round(formRating))),
        comment: trimmedComment.slice(0, 1500),
        date: formDate || new Date().toISOString().split('T')[0],
        role: formRole.trim() || undefined,
        city: formCity.trim() || undefined,
        serviceName:
          formServiceName.trim() ||
          (selectedProd ? (isAr ? selectedProd.nameAr : selectedProd.nameTr) : undefined),
      });

      showToast?.(
        editingId
          ? isAr
            ? 'تم تحديث التقييم في قاعدة البيانات بنجاح.'
            : 'Değerlendirme başarıyla güncellendi.'
          : isAr
            ? 'تم تسجيل التقييم في قاعدة بياناتك ونشره في المتجر بنجاح.'
            : 'Değerlendirme veritabanına kaydedildi ve mağazada yayınlandı.',
        'success'
      );
      resetForm();
      setIsFormOpen(false);
    } catch (err) {
      console.error('Error saving admin review:', err);
      showToast?.(
        isAr ? 'تعذر حفظ التقييم، يرجى المحاولة مرة أخرى.' : 'Değerlendirme kaydedilemedi.',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteReview = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteProductReviewFromFirestore(id);
      setConfirmDeleteId(null);
      showToast?.(
        isAr ? 'تم حذف التقييم نهائياً من قاعدة البيانات.' : 'Değerlendirme kalıcı olarak silindi.',
        'info'
      );
    } catch (err) {
      console.error('Error deleting review:', err);
      showToast?.(
        isAr ? 'تعذر حذف التقييم، تحقق من صلاحيات المدير.' : 'Değerlendirme silinemedi.',
        'error'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleRegisterStarterReviews = async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      showToast?.(
        isAr ? 'يرجى التأكد من تسجيل دخول المدير أولاً.' : 'Lütfen önce yönetici girişi yapın.',
        'error'
      );
      return;
    }

    const toInsert = starterPreview.filter((item) => !existingIdsSet.has(item.id));
    if (toInsert.length === 0) {
      setConfirmSeedOpen(false);
      showToast?.(
        isAr
          ? 'جميع التقييمات الافتتاحية مسجلة بالفعل في قاعدة بياناتك.'
          : 'Tüm başlangıç değerlendirmeleri zaten kayıtlı.',
        'info'
      );
      return;
    }

    setSeeding(true);
    setSeedProgress({ done: 0, total: toInsert.length });
    let successCount = 0;

    try {
      for (const item of toInsert) {
        await saveStoreReviewByAdmin({
          ...item,
          userId: uid,
        });
        successCount++;
        setSeedProgress({ done: successCount, total: toInsert.length });
      }
      setConfirmSeedOpen(false);
      showToast?.(
        isAr
          ? `تم تثبيت ${successCount} تقييماً في قاعدة بياناتك بنجاح! يمكنك تعديل أو حذف أي تقييم منها متى شئت.`
          : `${successCount} değerlendirme veritabanınıza başarıyla kaydedildi!`,
        'success'
      );
    } catch (err) {
      console.error('Error registering starter reviews:', err);
      showToast?.(
        isAr
          ? `تم حفظ ${successCount} تقييم ثم حدث خطأ جزئي، يمكنك المحاولة مجدداً لاستكمال الباقي.`
          : `${successCount} değerlendirme kaydedildi ancak kısmi hata oluştu.`,
        'error'
      );
    } finally {
      setSeeding(false);
      setSeedProgress(null);
    }
  };

  const handleClearSeededReviews = async () => {
    if (adminSeededReviews.length === 0) {
      setConfirmClearSeededOpen(false);
      return;
    }
    setClearingSeeded(true);
    try {
      let deletedCount = 0;
      for (const item of adminSeededReviews) {
        await deleteProductReviewFromFirestore(item.id);
        deletedCount++;
      }
      setConfirmClearSeededOpen(false);
      showToast?.(
        isAr
          ? `تم حذف ${deletedCount} من التقييمات المثبتة مسبقاً دون المساس بتقييمات العملاء الأخرى.`
          : `Önceden kayıtlı ${deletedCount} değerlendirme silindi.`,
        'info'
      );
    } catch (err) {
      console.error('Error clearing seeded reviews:', err);
      showToast?.(
        isAr ? 'حدث خطأ أثناء الحذف، يرجى المحاولة مجدداً.' : 'Silme işlemi sırasında hata oluştu.',
        'error'
      );
    } finally {
      setClearingSeeded(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 mb-1.5">
              <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-600 flex items-center justify-center">
                <i className="fas fa-star text-lg"></i>
              </div>
              <h2 className="text-xl font-black text-slate-900">
                {isAr ? 'إدارة تقييمات العملاء والمنتجات' : 'Müşteri & Ürün Değerlendirmeleri'}
              </h2>
            </div>
            <p className="text-sm text-slate-600 max-w-3xl leading-relaxed">
              {isAr
                ? 'جميع التقييمات المعروضة في الصفحة الرئيسية وصفحات المنتجات محفوظة مباشرة في قاعدة بياناتك (Firestore) وتخضع لتحكمك الكامل كمدير — يمكنك إضافة تقييم حقيقي لعميل، تعديله، أو حذفه في أي لحظة.'
                : 'Ana sayfada ve ürün sayfalarında görünen tüm yorumlar doğrudan Firestore veritabanınızda saklanır ve yönetici olarak tamamen sizin kontrolünüzdedir.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => openCreateForm('store')}
              className="px-4 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-extrabold transition shadow-xs flex items-center gap-2 cursor-pointer"
            >
              <i className="fas fa-plus"></i>
              <span>{isAr ? 'إضافة تقييم جديد' : 'Yeni Değerlendirme Ekle'}</span>
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-6 pt-5 border-t border-slate-100">
          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4">
            <div className="text-xs font-semibold text-slate-500 mb-1">
              {isAr ? 'إجمالي التقييمات المسجلة' : 'Toplam Kayıtlı Yorum'}
            </div>
            <div className="text-2xl font-black text-slate-900 tabular-nums">{stats.total}</div>
          </div>

          <div className="rounded-2xl bg-amber-50/70 border border-amber-200/70 p-4">
            <div className="text-xs font-semibold text-amber-800 mb-1">
              {isAr ? 'متوسط التقييم العام' : 'Genel Ortalama'}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-2xl font-black text-slate-900 tabular-nums">{stats.avg}</span>
              <i className="fas fa-star text-amber-500 text-sm"></i>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4">
            <div className="text-xs font-semibold text-slate-500 mb-1">
              {isAr ? 'تقييمات المتجر (الرئيسية)' : 'Mağaza Yorumları (Ana Sayfa)'}
            </div>
            <div className="text-2xl font-black text-slate-900 tabular-nums">{stats.storeCount}</div>
          </div>

          <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4">
            <div className="text-xs font-semibold text-slate-500 mb-1">
              {isAr ? 'تقييمات المنتجات المحددة' : 'Ürün Bazlı Yorumlar'}
            </div>
            <div className="text-2xl font-black text-slate-900 tabular-nums">{stats.productCount}</div>
          </div>
        </div>
      </div>

      {/* Admin One-Click Starter Reviews Registration Box */}
      <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-3xl p-5 sm:p-6 shadow-sm border border-slate-700/80">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-300">
              <i className="fas fa-database"></i>
              <span>
                {isAr
                  ? 'تثبيت التقييمات الافتتاحية في قاعدة بياناتك'
                  : 'Başlangıç Değerlendirmelerini Veritabanına Kaydet'}
              </span>
            </div>
            <h3 className="text-base sm:text-lg font-extrabold text-white">
              {isAr
                ? 'تجهيز تقييمات مناسبة لكل منتج والصفحة الرئيسية تحت إدارتك الكاملة'
                : 'Ürünlere ve Ana Sayfaya Uygun Değerlendirmeleri Tek Tıkla Kaydet'}
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              {isAr
                ? `يتم حفظ ${starterPreview.length} تقييماً (6 عامة للصفحة الرئيسية + تقييمات مطابقة لأهم المنتجات) كمستندات حقيقية في Firestore باسم إدارتك لتظهر فوراً في المتجر، مع إمكانية تعديل نص أو اسم أي تقييم منها أو حذفها بالكامل بضغطة زر.`
                : `${starterPreview.length} adet ürün ve mağaza değerlendirmesini doğrudan Firestore veritabanınıza gerçek kayıt olarak ekler; dilediğiniz zaman düzenleyebilir veya tek tıkla kaldırabilirsiniz.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {!confirmSeedOpen ? (
              <button
                type="button"
                disabled={seeding || pendingStarterCount === 0}
                onClick={() => setConfirmSeedOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 text-xs font-black transition flex items-center gap-2 cursor-pointer"
              >
                <i className="fas fa-cloud-upload-alt"></i>
                <span>
                  {pendingStarterCount === 0
                    ? isAr
                      ? 'تم تثبيت الحزمة الافتتاحية بالكامل'
                      : 'Tüm Başlangıç Yorumları Kayıtlı'
                    : isAr
                      ? `تثبيت ${pendingStarterCount} تقييم في قاعدة بياناتي`
                      : `${pendingStarterCount} Değerlendirmeyi Kaydet`}
                </span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 bg-slate-950/70 border border-amber-400/40 rounded-xl px-3 py-2">
                <span className="text-xs text-amber-200 font-bold">
                  {seeding && seedProgress
                    ? isAr
                      ? `جاري التسجيل (${seedProgress.done}/${seedProgress.total})...`
                      : `Kaydediliyor (${seedProgress.done}/${seedProgress.total})...`
                    : isAr
                      ? `تأكيد تسجيل ${pendingStarterCount} تقييم في Firestore؟`
                      : `${pendingStarterCount} yorum Firestore'a eklensin mi?`}
                </span>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleRegisterStarterReviews}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition cursor-pointer disabled:opacity-60"
                >
                  {seeding ? (
                    <i className="fas fa-spinner fa-spin"></i>
                  ) : isAr ? (
                    'نعم، ثبّت الآن'
                  ) : (
                    'Evet, Kaydet'
                  )}
                </button>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={() => setConfirmSeedOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold transition cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'İptal'}
                </button>
              </div>
            )}

            {adminSeededReviews.length > 0 && (
              !confirmClearSeededOpen ? (
                <button
                  type="button"
                  disabled={clearingSeeded}
                  onClick={() => setConfirmClearSeededOpen(true)}
                  className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-rose-600/90 text-slate-200 hover:text-white border border-white/15 text-xs font-bold transition flex items-center gap-2 cursor-pointer"
                >
                  <i className="fas fa-trash-alt"></i>
                  <span>
                    {isAr
                      ? `حذف المثبتة مسبقاً (${adminSeededReviews.length})`
                      : `Kayıtlı Başlangıçları Sil (${adminSeededReviews.length})`}
                  </span>
                </button>
              ) : (
                <div className="flex items-center gap-2 bg-rose-950/80 border border-rose-400/40 rounded-xl px-3 py-2">
                  <span className="text-xs text-rose-200 font-bold">
                    {isAr
                      ? `حذف ${adminSeededReviews.length} تقييم مثبت فقط؟`
                      : `${adminSeededReviews.length} başlangıç yorumu silinsin mi?`}
                  </span>
                  <button
                    type="button"
                    disabled={clearingSeeded}
                    onClick={handleClearSeededReviews}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-black transition cursor-pointer"
                  >
                    {clearingSeeded ? (
                      <i className="fas fa-spinner fa-spin"></i>
                    ) : isAr ? (
                      'تأكيد الحذف'
                    ) : (
                      'Sil'
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={clearingSeeded}
                    onClick={() => setConfirmClearSeededOpen(false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold transition cursor-pointer"
                  >
                    {isAr ? 'تراجع' : 'Vazgeç'}
                  </button>
                </div>
              )
            )}
          </div>
        </div>
      </div>

      {/* Add / Edit Review Form */}
      {isFormOpen && (
        <div
          ref={formRef}
          className="bg-white rounded-3xl border-2 border-orange-200 p-6 shadow-sm space-y-5"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              <i className={`fas ${editingId ? 'fa-pen-to-square text-orange-600' : 'fa-plus-circle text-orange-600'}`}></i>
              <span>
                {editingId
                  ? isAr
                    ? 'تعديل التقييم المسجل'
                    : 'Kayıtlı Değerlendirmeyi Düzenle'
                  : isAr
                    ? 'تسجيل تقييم عميل جديد في قاعدة البيانات'
                    : 'Veritabanına Yeni Müşteri Değerlendirmesi Ekle'}
              </span>
            </h3>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setIsFormOpen(false);
              }}
              className="w-8 h-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition cursor-pointer"
              aria-label={isAr ? 'إغلاق' : 'Kapat'}
            >
              <i className="fas fa-times text-xs"></i>
            </button>
          </div>

          <form onSubmit={handleSaveReview} className="space-y-4">
            {/* Target Selection */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setTargetType('store')}
                className={`p-3.5 rounded-2xl border text-start transition cursor-pointer ${
                  targetType === 'store'
                    ? 'border-orange-500 bg-orange-50/70 text-orange-950'
                    : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="font-extrabold text-sm flex items-center gap-2">
                  <i className="fas fa-store text-orange-600"></i>
                  <span>{isAr ? 'تقييم عام للمتجر (الصفحة الرئيسية)' : 'Genel Mağaza Yorumu (Ana Sayfa)'}</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {isAr ? 'يظهر في قسم آراء العملاء بالصفحة الرئيسية' : 'Ana sayfadaki müşteri yorumları bölümünde görünür'}
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTargetType('product');
                  if (!formProductId && products[0]?.id) {
                    setFormProductId(String(products[0].id));
                  }
                }}
                className={`p-3.5 rounded-2xl border text-start transition cursor-pointer ${
                  targetType === 'product'
                    ? 'border-orange-500 bg-orange-50/70 text-orange-950'
                    : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="font-extrabold text-sm flex items-center gap-2">
                  <i className="fas fa-box-open text-orange-600"></i>
                  <span>{isAr ? 'تقييم لمنتج محدد' : 'Belirli Bir Ürün İçin Değerlendirme'}</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {isAr ? 'يظهر على بطاقة المنتج وداخل صفحة المنتج' : 'Ürün kartında ve ürün detay sayfasında görünür'}
                </p>
              </button>
            </div>

            {targetType === 'product' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {isAr ? 'بحث سريع عن المنتج' : 'Hızlı Ürün Ara'}
                  </label>
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder={isAr ? 'اكتب اسم المنتج أو رقمه...' : 'Ürün adı veya kodu...'}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {isAr ? 'اختر المنتج *' : 'Ürün Seçin *'}
                  </label>
                  <select
                    value={formProductId}
                    onChange={(e) => setFormProductId(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-orange-500"
                  >
                    {filteredProductsForSelect.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {isAr ? p.nameAr : p.nameTr} (#{p.id})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {isAr ? 'اسم العميل *' : 'Müşteri Adı *'}
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder={isAr ? 'مثال: أحمد العلي' : 'Örn: Ahmet Yılmaz'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {isAr ? 'الصفة / النشاط التجاري' : 'Ünvan / İşletme'}
                </label>
                <input
                  type="text"
                  value={formRole}
                  onChange={(e) => setFormRole(e.target.value)}
                  placeholder={isAr ? 'مثال: صاحب مطعم / شركة عقارية' : 'Örn: Restoran Sahibi'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {isAr ? 'المدينة' : 'Şehir'}
                </label>
                <input
                  type="text"
                  value={formCity}
                  onChange={(e) => setFormCity(e.target.value)}
                  placeholder={isAr ? 'مثال: غازي عنتاب / إسطنبول' : 'Örn: Gaziantep / İstanbul'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {isAr ? 'تاريخ التقييم' : 'Tarih'}
                </label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-orange-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-end">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {isAr ? 'اسم الخدمة / المنتج الظاهر بالتقييم (اختياري)' : 'Hizmet / Ürün Etiketi (Opsiyonel)'}
                </label>
                <input
                  type="text"
                  value={formServiceName}
                  onChange={(e) => setFormServiceName(e.target.value)}
                  placeholder={
                    isAr
                      ? 'مثال: لوحات مضيئة وحروف بارزة'
                      : 'Örn: Işıklı Kutu Harf Tabela'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {isAr ? 'عدد النجوم *' : 'Yıldız Puanı *'}
                </label>
                <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setFormRating(star)}
                      className="p-1 text-xl transition hover:scale-110 cursor-pointer"
                      aria-label={`${star} / 5`}
                    >
                      <i
                        className={`${
                          star <= formRating ? 'fas text-amber-500' : 'far text-slate-300'
                        } fa-star`}
                      ></i>
                    </button>
                  ))}
                  <span className="ms-2 text-xs font-black text-slate-700 tabular-nums">
                    {formRating} / 5
                  </span>
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold text-slate-700">
                  {isAr ? 'نص التقييم / تجربة العميل *' : 'Müşteri Yorumu *'}
                </label>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {formComment.length} / 1500
                </span>
              </div>
              <textarea
                required
                rows={3}
                maxLength={1500}
                value={formComment}
                onChange={(e) => setFormComment(e.target.value)}
                placeholder={
                  isAr
                    ? 'اكتب تجربة العميل الحقيقية وجودة الطباعة أو اللوحة...'
                    : 'Müşterinin gerçek deneyimini ve baskı/tabela kalitesi yorumunu yazın...'
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-orange-500 resize-y"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setIsFormOpen(false);
                }}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'İptal'}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white text-xs font-black transition flex items-center gap-2 cursor-pointer"
              >
                {saving ? (
                  <i className="fas fa-spinner fa-spin"></i>
                ) : (
                  <i className="fas fa-check"></i>
                )}
                <span>
                  {editingId
                    ? isAr
                      ? 'حفظ التعديلات'
                      : 'Değişiklikleri Kaydet'
                    : isAr
                      ? 'حفظ ونشر التقييم'
                      : 'Kaydet ve Yayınla'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Filter Bar & Reviews Table/Grid */}
      <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Segment Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: 'all', label: isAr ? `الكل (${stats.total})` : `Tümü (${stats.total})` },
                {
                  key: 'store',
                  label: isAr
                    ? `الرئيسية (${stats.storeCount})`
                    : `Ana Sayfa (${stats.storeCount})`,
                },
                {
                  key: 'products',
                  label: isAr
                    ? `المنتجات (${stats.productCount})`
                    : `Ürünler (${stats.productCount})`,
                },
                {
                  key: 'admin_reg',
                  label: isAr
                    ? `المثبتة (${adminSeededReviews.length})`
                    : `Başlangıç (${adminSeededReviews.length})`,
                },
              ] as Array<{ key: FilterMode; label: string }>
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setFilterMode(tab.key);
                  if (tab.key === 'store') setSelectedProductFilter('ALL');
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  filterMode === tab.key
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search & Specific Product Filter */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            {productsWithReviews.length > 0 && (
              <select
                value={selectedProductFilter}
                onChange={(e) => setSelectedProductFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 focus:outline-none focus:border-orange-500 max-w-[230px]"
              >
                <option value="ALL">
                  {isAr ? 'كل المنتجات المقيمة' : 'Tüm Değerlendirilen Ürünler'}
                </option>
                {productsWithReviews.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.count})
                  </option>
                ))}
              </select>
            )}

            <div className="relative min-w-[220px]">
              <i className="fas fa-search absolute start-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAr ? 'بحث بالاسم أو التعليق أو المنتج...' : 'İsim, yorum veya ürün ara...'}
                className="w-full ps-9 pe-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:bg-white"
              />
            </div>
          </div>
        </div>

        {/* Reviews List */}
        {loading ? (
          <div className="py-12 text-center text-slate-500 text-sm">
            <i className="fas fa-spinner fa-spin text-orange-500 text-xl mb-2 block"></i>
            {isAr ? 'جاري تحميل التقييمات من قاعدة البيانات...' : 'Değerlendirmeler yükleniyor...'}
          </div>
        ) : filteredReviews.length === 0 ? (
          <div className="py-12 px-4 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70">
            <i className="far fa-star text-3xl text-slate-300 mb-3 block"></i>
            <p className="text-sm font-bold text-slate-700 mb-1">
              {reviews.length === 0
                ? isAr
                  ? 'لا توجد تقييمات مسجلة في قاعدة بياناتك بعد.'
                  : 'Veritabanınızda henüz kayıtlı değerlendirme yok.'
                : isAr
                  ? 'لا توجد نتائج مطابقة للبحث أو التصفية الحالية.'
                  : 'Arama kriterlerine uygun yorum bulunamadı.'}
            </p>
            {reviews.length === 0 && (
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {isAr
                  ? 'يمكنك إضافة تقييم عميل جديد يدوياً أو استخدام زر «تثبيت التقييمات الافتتاحية» أعلاه لحفظ تقييمات مناسبة لمنتجاتك مباشرة في Firestore.'
                  : 'Yukarıdan manuel olarak yeni yorum ekleyebilir veya başlangıç değerlendirmelerini tek tıkla kaydedebilirsiniz.'}
              </p>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {filteredReviews.map((rev) => {
              const isStore = rev.productId === 'STORE_GENERAL';
              const linkedProd = !isStore ? productMap.get(rev.productId) : undefined;
              const isAdminEntry =
                rev.id.startsWith('admin_reg_') ||
                rev.id.startsWith('admin_rev_') ||
                rev.id.startsWith('partner-') ||
                rev.id.startsWith('partner_rev_');

              return (
                <div
                  key={rev.id}
                  className="rounded-2xl border border-slate-200/90 bg-slate-50/40 hover:bg-white hover:border-slate-300 p-4 transition flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2.5">
                    {/* Top badges */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${
                            isStore
                              ? 'bg-orange-100 text-orange-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          <i className={`fas ${isStore ? 'fa-store' : 'fa-box-open'} text-[10px]`}></i>
                          <span className="max-w-[200px] truncate">
                            {isStore
                              ? isAr
                                ? 'الصفحة الرئيسية للمتجر'
                                : 'Ana Sayfa (Genel)'
                              : linkedProd
                                ? isAr
                                  ? linkedProd.nameAr
                                  : linkedProd.nameTr
                                : rev.serviceName || `#${rev.productId}`}
                          </span>
                        </span>

                        <span
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold ${
                            isAdminEntry
                              ? 'bg-slate-200/80 text-slate-700'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {isAdminEntry
                            ? isAr
                              ? 'مسجّل بإدارة المتجر'
                              : 'Yönetici Kaydı'
                            : isAr
                              ? 'تقييم عميل مباشر'
                              : 'Müşteri Gönderimi'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 text-amber-500 text-xs">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <i
                            key={s}
                            className={`${s <= (Number(rev.rating) || 0) ? 'fas' : 'far'} fa-star`}
                          ></i>
                        ))}
                        <span className="ms-1 text-[11px] font-mono text-slate-500">{rev.date}</span>
                      </div>
                    </div>

                    {/* Customer info */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-black text-slate-900">{rev.name}</span>
                      {rev.role && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-600 font-semibold">{rev.role}</span>
                        </>
                      )}
                      {rev.city && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-500">
                            <i className="fas fa-map-marker-alt me-1 text-[10px] text-slate-400"></i>
                            {rev.city}
                          </span>
                        </>
                      )}
                    </div>

                    {/* Comment */}
                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                      {rev.comment}
                    </p>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200/70">
                    <span className="text-[11px] text-slate-400 truncate">
                      {rev.serviceName && isStore ? rev.serviceName : ''}
                    </span>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditForm(rev)}
                        className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-orange-400 hover:text-orange-700 text-slate-700 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <i className="fas fa-pen text-[10px]"></i>
                        <span>{isAr ? 'تعديل' : 'Düzenle'}</span>
                      </button>

                      {confirmDeleteId === rev.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingId === rev.id}
                            onClick={() => handleDeleteReview(rev.id)}
                            className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold transition cursor-pointer"
                          >
                            {deletingId === rev.id ? (
                              <i className="fas fa-spinner fa-spin"></i>
                            ) : isAr ? (
                              'تأكيد'
                            ) : (
                              'Sil'
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === rev.id}
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold transition cursor-pointer"
                          >
                            {isAr ? 'إلغاء' : 'İptal'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(rev.id)}
                          className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 text-slate-600 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                        >
                          <i className="fas fa-trash text-[10px]"></i>
                          <span>{isAr ? 'حذف' : 'Sil'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminReviewsManager;
