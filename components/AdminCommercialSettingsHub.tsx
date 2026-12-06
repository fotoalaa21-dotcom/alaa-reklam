import React, { useState, useEffect } from 'react';
import { Lang, Coupon, User, Product } from '../types';
import { 
  CommercialSettings, 
  DEFAULT_COMMERCIAL_SETTINGS, 
  fetchCommercialSettingsFromFirestore, 
  fetchCommercialPrivateFromFirestore,
  saveCommercialSettingsToFirestore, 
  calculateCommercialShipping, 
  calculateBusinessDeliveryDate
} from '../utils/commercialLogic';
import {
  getCouponsFromFirestore
} from '../firebaseService';
import {
  saveCouponToFirestore,
  deleteCouponFromFirestore
} from '../adminFirebaseService';
import { DEFAULT_COUPONS } from '../src/data/defaultCoupons';
import { PRODUCTS_DB } from '../constants';
import { getProductDefaultImage } from '../utils/productImageHelper';

interface AdminCommercialSettingsHubProps {
  lang: Lang;
  currentUser?: User | null;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
  mode?: 'pricing' | 'coupons';
  products?: Product[];
}

export const AdminCommercialSettingsHub: React.FC<AdminCommercialSettingsHubProps> = ({
  lang,
  currentUser,
  showToast,
  mode = 'pricing',
  products = PRODUCTS_DB,
}) => {
  const isAr = lang === 'ar';
  const tr = (ar: string, trText: string) => isAr ? ar : trText;

  // Active section inside Pricing Hub ('commercial' | 'simulator')
  const [hubSection, setHubSection] = useState<'commercial' | 'simulator'>('commercial');

  // Commercial Settings State
  const [settings, setSettings] = useState<CommercialSettings>(DEFAULT_COMMERCIAL_SETTINGS);
  const [lastUpdatedBy, setLastUpdatedBy] = useState<string | undefined>(undefined);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState('');

  // Coupon Manager States
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loadingCoupons, setLoadingCoupons] = useState(true);
  const [couponSearch, setCouponSearch] = useState('');
  const [isCouponModalOpen, setIsCouponModalOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState<Coupon | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // New/Edit Coupon Form state
  const [couponCode, setCouponCode] = useState('');
  const [couponDiscountType, setCouponDiscountType] = useState<'percent' | 'fixed'>('percent');
  const [couponDiscountValue, setCouponDiscountValue] = useState<number>(15);
  const [couponMinOrder, setCouponMinOrder] = useState<number>(0);
  const [couponExpiryDate, setCouponExpiryDate] = useState<string>('');
  const [couponTitleAr, setCouponTitleAr] = useState('');
  const [couponTitleTr, setCouponTitleTr] = useState('');
  const [couponScope, setCouponScope] = useState<'general' | 'product_group'>('general');
  const [couponSelectedProducts, setCouponSelectedProducts] = useState<string[]>([]);
  const [couponIsActive, setCouponIsActive] = useState(true);

  // Simulation Playground State
  const [simCartAmount, setSimCartAmount] = useState<number>(450);
  const [simDestinationCountry, setSimDestinationCountry] = useState<string>('TR');
  const [simDestinationCity, setSimDestinationCity] = useState<string>('Mersin');
  const [simIncludeDesign, setSimIncludeDesign] = useState<boolean>(true);
  const [simProdDuration, setSimProdDuration] = useState<string>('48 ساعة');

  // Load Commercial Settings from Firestore (public fields) & audit metadata (staff-only private doc)
  useEffect(() => {
    if (mode !== 'pricing') return;
    Promise.all([
      fetchCommercialSettingsFromFirestore(),
      fetchCommercialPrivateFromFirestore()
    ]).then(([res, priv]) => {
      setSettings(res);
      setLastUpdatedBy(priv?.updatedBy);
      setLoadingSettings(false);
    });
  }, [mode]);

  // Load Coupons from Firestore only (0 fake fallbacks)
  const refreshCoupons = async () => {
    setLoadingCoupons(true);
    try {
      const fromFs = await getCouponsFromFirestore();
      setCoupons(Array.isArray(fromFs) ? fromFs : []);
    } catch (err) {
      console.warn("Could not load coupons from Firestore:", err);
      setCoupons([]);
    } finally {
      setLoadingCoupons(false);
    }
  };

  useEffect(() => {
    if (mode === 'coupons') {
      refreshCoupons();
    }
  }, [mode]);

  // Handle Save Commercial Settings
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSettings(true);
    setSaveSuccessMessage('');

    try {
      const actor = currentUser?.name || currentUser?.email || 'Admin';
      const updated = await saveCommercialSettingsToFirestore({
        ...settings,
        updatedBy: actor
      });
      setSettings(updated);
      setLastUpdatedBy(actor);
      const msg = isAr 
        ? '✓ تم حفظ ونشر إعدادات الأسعار والشحن والضرائب بنجاح في كافة أقسام المتجر والسلة!' 
        : '✓ Ticari fiyat ve kargo ayarları başarıyla kaydedildi ve mağazaya uygulandı!';
      setSaveSuccessMessage(msg);
      if (showToast) showToast(msg, 'success');
      setTimeout(() => setSaveSuccessMessage(''), 5000);
    } catch (err: any) {
      const errMsg = isAr ? '❌ فشل حفظ الإعدادات في Firestore' : '❌ Ayarlar kaydedilemedi';
      if (showToast) showToast(errMsg, 'error');
    } finally {
      setIsSavingSettings(false);
    }
  };

  // Open Create Coupon Modal
  const handleOpenCreateCoupon = () => {
    setEditingCoupon(null);
    setCouponCode('');
    setCouponDiscountType('percent');
    setCouponDiscountValue(15);
    setCouponMinOrder(0);
    setCouponExpiryDate('');
    setCouponTitleAr('');
    setCouponTitleTr('');
    setCouponScope('general');
    setCouponSelectedProducts([]);
    setCouponIsActive(true);
    setIsCouponModalOpen(true);
  };

  // Open Edit Coupon Modal
  const handleOpenEditCoupon = (c: Coupon) => {
    setEditingCoupon(c);
    setCouponCode(c.code);
    setCouponDiscountType(c.discountType || (c.discountPercent ? 'percent' : 'fixed'));
    setCouponDiscountValue(c.discountType === 'fixed' ? (c.discountAmount || 0) : (c.discountPercent || c.discountAmount || 0));
    setCouponMinOrder(c.minOrderAmount || 0);
    setCouponExpiryDate(c.expiryDate ? c.expiryDate.split('T')[0] : '');
    setCouponTitleAr(c.titleAr || '');
    setCouponTitleTr(c.titleTr || '');
    setCouponScope(c.scope || 'general');
    setCouponSelectedProducts(c.applicableProductIds || []);
    setCouponIsActive(c.isActive ?? true);
    setIsCouponModalOpen(true);
  };

  // Save Coupon (Create or Edit)
  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = couponCode.trim().toUpperCase().replace(/\s+/g, '');
    if (!cleanCode) return;

    const couponObj: Coupon = {
      id: editingCoupon ? editingCoupon.id : `COUPON-${cleanCode}`,
      code: cleanCode,
      discountType: couponDiscountType,
      discountPercent: couponDiscountType === 'percent' ? Number(couponDiscountValue) || 0 : undefined,
      discountAmount: couponDiscountType === 'fixed' ? Number(couponDiscountValue) || 0 : Number(couponDiscountValue) || 0,
      minOrderAmount: Number(couponMinOrder) || 0,
      expiryDate: couponExpiryDate || undefined,
      titleAr: couponTitleAr.trim() || `كوبون خصم ${cleanCode}`,
      titleTr: couponTitleTr.trim() || `${cleanCode} İndirim Kuponu`,
      descriptionAr: isAr ? `خصم بقيمة ${couponDiscountValue}${couponDiscountType === 'percent' ? '%' : ' TL'}` : undefined,
      descriptionTr: !isAr ? `${couponDiscountValue}${couponDiscountType === 'percent' ? '%' : ' TL'} İndirim` : undefined,
      scope: couponScope,
      applicableProductIds: couponScope === 'product_group' ? couponSelectedProducts : [],
      isActive: couponIsActive,
      createdDate: editingCoupon?.createdDate || new Date().toISOString(),
    };

    try {
      await saveCouponToFirestore(couponObj);
      await refreshCoupons();
      setIsCouponModalOpen(false);
      const msg = isAr ? `✓ تم حفظ الكوبون ${cleanCode} بنجاح!` : `✓ ${cleanCode} kuponu başarıyla kaydedildi!`;
      if (showToast) showToast(msg, 'success');
    } catch (err) {
      console.error("Error saving coupon:", err);
      setCoupons(prev => {
        const idx = prev.findIndex(c => c.id === couponObj.id || c.code === couponObj.code);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = couponObj;
          return next;
        }
        return [couponObj, ...prev];
      });
      setIsCouponModalOpen(false);
      if (showToast) showToast(isAr ? 'تم تحديث الكوبون محلياً' : 'Kupon güncellendi', 'info');
    }
  };

  // Toggle Coupon Active Status
  const handleToggleCouponStatus = async (c: Coupon) => {
    const updated = { ...c, isActive: !c.isActive };
    try {
      await saveCouponToFirestore(updated);
      setCoupons(prev => prev.map(item => item.id === c.id ? updated : item));
      if (showToast) showToast(isAr ? '✓ تم تحديث حالة الكوبون بنجاح' : '✓ Kupon durumu güncellendi', 'success');
    } catch {
      setCoupons(prev => prev.map(item => item.id === c.id ? updated : item));
    }
  };

  // Delete Coupon
  const handleDeleteCoupon = async (id: string) => {
    try {
      await deleteCouponFromFirestore(id);
      setCoupons(prev => prev.filter(c => c.id !== id));
      setDeleteConfirmId(null);
      if (showToast) showToast(isAr ? '🗑️ تم حذف الكوبون بنجاح' : '🗑️ Kupon silindi', 'success');
    } catch {
      setCoupons(prev => prev.filter(c => c.id !== id));
      setDeleteConfirmId(null);
    }
  };

  // Filtered coupons
  const filteredCoupons = coupons.filter(c => 
    c.code.toLowerCase().includes(couponSearch.toLowerCase()) ||
    (c.titleAr && c.titleAr.toLowerCase().includes(couponSearch.toLowerCase())) ||
    (c.titleTr && c.titleTr.toLowerCase().includes(couponSearch.toLowerCase()))
  );

  // Live simulation outputs
  const simShipping = calculateCommercialShipping(simCartAmount, settings);
  const simDesignFee = simIncludeDesign ? (settings.customDesignFee || 0) : 0;
  const simTotal = simCartAmount + simShipping.shippingFee + simDesignFee;
  const simDelivery = calculateBusinessDeliveryDate(simProdDuration, simDestinationCity, simDestinationCountry);

  // ============================================================================
  // MODE 1: DEDICATED COUPONS & PROMO CODES HUB (خيار مستقل في القائمة الجانبية)
  // ============================================================================
  if (mode === 'coupons') {
    const activeCouponsCount = coupons.filter(c => c.isActive && (!c.expiryDate || new Date(c.expiryDate).getTime() >= Date.now())).length;

    return (
      <div className="space-y-6 text-start font-sans animate-fade-in">
        {/* Top Header Banner for Coupons Hub */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white rounded-3xl p-6 sm:p-7 shadow-xl relative overflow-hidden border border-zinc-800">
          <div className="absolute top-0 right-0 w-72 h-72 bg-orange-500/10 rounded-full blur-3xl pointer-events-none"></div>
          <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-orange-500/15 border border-orange-500/30 text-orange-400 text-xs font-black">
                <i className="fas fa-ticket-alt text-[11px]"></i>
                <span>{tr('قسم العروض الترويجية وأكواد الحسم المستقل', 'Bağımsız İndirim Kuponları ve Kampanya Merkezi')}</span>
              </div>
              <h1 className="text-xl md:text-2xl font-black text-white flex items-center gap-2.5">
                <i className="fas fa-tags text-brand"></i>
                <span>{tr('إدارة الكوبونات وأكواد الخصم', 'İndirim Kuponları ve Kod Yönetimi')}</span>
              </h1>
              <p className="text-xs text-zinc-300 font-medium max-w-2xl leading-relaxed">
                {tr(
                  'تحكم كامل في أكواد الخصم العامة أو المخصصة لمنتجات محددة، مع متابعة الصلاحية والحد الأدنى للطلب وتفعيل أو إيقاف أي كود بضغطة واحدة.',
                  'Genel veya seçili ürünlere özel indirim kuponlarını oluşturun, minimum sepet tutarlarını ve geçerlilik sürelerini anında yönetin.'
                )}
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0 w-full md:w-auto justify-between md:justify-end">
              <div className="bg-zinc-800/90 border border-zinc-700 rounded-2xl px-4 py-2.5 text-center">
                <span className="block text-[10px] text-zinc-400 font-bold">{tr('الكوبونات النشطة', 'Aktif Kuponlar')}</span>
                <span className="font-mono text-base font-black text-brand">{activeCouponsCount} / {coupons.length}</span>
              </div>

              <button
                type="button"
                onClick={handleOpenCreateCoupon}
                className="px-5 py-3 bg-brand hover:bg-orange-600 text-white text-xs font-black rounded-2xl transition shadow-lg shadow-orange-500/20 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
              >
                <i className="fas fa-plus"></i>
                <span>{tr('إنشاء كود خصم جديد', 'Yeni Kupon Oluştur')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Search & Refresh Bar */}
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <i className="fas fa-search absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
            <input
              type="text"
              value={couponSearch}
              onChange={(e) => setCouponSearch(e.target.value)}
              placeholder={tr('ابحث عن كود الكوبون أو وصف العرض...', 'Kupon kodu veya kampanya başlığı ara...')}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl ps-9 pe-4 py-2.5 text-xs font-bold text-slate-800 outline-none focus:bg-white focus:border-brand transition"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={refreshCoupons}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black rounded-xl transition cursor-pointer flex items-center gap-2"
              title={tr('تحديث القائمة من السحابة', 'Buluttan Yenile')}
            >
              <i className={`fas fa-sync-alt ${loadingCoupons ? 'fa-spin text-brand' : ''}`}></i>
              <span>{tr('تحديث', 'Yenile')}</span>
            </button>
          </div>
        </div>

        {/* Coupons Grid with Proper p-5 Padding & Clean Hierarchy */}
        {loadingCoupons ? (
          <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 space-y-3">
            <i className="fas fa-spinner fa-spin text-2xl text-brand"></i>
            <p className="text-xs text-slate-500 font-bold">{tr('جاري تحميل الكوبونات من السحابة...', 'Kuponlar yükleniyor...')}</p>
          </div>
        ) : filteredCoupons.length === 0 ? (
          <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 space-y-3">
            <div className="w-16 h-16 rounded-2xl bg-orange-50 text-brand flex items-center justify-center text-2xl mx-auto">
              <i className="fas fa-ticket-alt"></i>
            </div>
            <p className="text-sm font-black text-slate-800">{tr('لم يتم العثور على أي كوبونات مطابقة', 'Eşleşen kupon bulunamadı')}</p>
            <button
              type="button"
              onClick={handleOpenCreateCoupon}
              className="px-5 py-2.5 bg-brand text-white text-xs font-black rounded-xl hover:bg-orange-600 transition cursor-pointer"
            >
              {tr('إنشاء أول كود خصم الآن', 'İlk Kuponu Ekle')}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {filteredCoupons.map((c) => {
              const isPercent = c.discountType === 'percent' || Boolean(c.discountPercent && !c.discountType);
              const val = isPercent ? (c.discountPercent || c.discountAmount || 0) : (c.discountAmount || 0);
              const isExpired = Boolean(c.expiryDate && new Date(c.expiryDate).getTime() < Date.now());
              const isEffectiveActive = c.isActive !== false && !isExpired;

              return (
                <div
                  key={c.id || c.code}
                  className={`bg-white rounded-2xl border p-5 transition-all duration-200 flex flex-col justify-between gap-4 relative overflow-hidden ${
                    !isEffectiveActive
                      ? 'border-slate-200 opacity-70 bg-slate-50/60'
                      : 'border-slate-200/90 hover:border-brand shadow-xs hover:shadow-md'
                  }`}
                >
                  {/* Top Accent Strip */}
                  <div className={`absolute top-0 inset-x-0 h-1 ${isEffectiveActive ? 'bg-brand' : 'bg-slate-300'}`} />

                  {/* Card Header: Code + Status on Start, Discount Amount on End */}
                  <div className="flex items-start justify-between gap-3 pt-1">
                    <div className="space-y-1.5">
                      <div className="inline-flex items-center gap-2">
                        <span className="font-mono font-black text-sm tracking-wider text-slate-900 bg-slate-100 px-3 py-1.5 rounded-xl border border-slate-200">
                          {c.code}
                        </span>
                        <span className={`text-[11px] font-extrabold px-2.5 py-1 rounded-lg ${
                          isEffectiveActive
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}>
                          {isExpired
                            ? tr('منتهي الصلاحية', 'Süresi Dolmuş')
                            : c.isActive !== false
                              ? tr('نشط ✓', 'Aktif ✓')
                              : tr('معطل', 'Pasif')}
                        </span>
                      </div>

                      <div className="text-[11px] text-slate-400 font-bold">
                        {c.scope === 'product_group'
                          ? tr(`مخصص لـ ${c.applicableProductIds?.length || 0} منتجات`, `${c.applicableProductIds?.length || 0} Ürüne Özel`)
                          : tr('سارٍ على جميع منتجات المتجر', 'Tüm Mağazada Geçerli')}
                      </div>
                    </div>

                    <div className="text-end shrink-0 bg-orange-50/80 border border-orange-200/70 rounded-xl px-3 py-2">
                      <span className="text-lg font-black text-brand-strong font-mono block leading-none" dir="ltr">
                        {isPercent ? `${val}%` : `${val} TL`}
                      </span>
                      <span className="text-[10px] text-slate-500 block font-bold mt-1">
                        {isPercent ? tr('خصم نسبة', 'Yüzde İndirim') : tr('خصم نقدي', 'Sabit İndirim')}
                      </span>
                    </div>
                  </div>

                  {/* Card Body: Title & Conditions */}
                  <div className="space-y-2 border-t border-slate-100 pt-3.5 text-xs">
                    <p className="font-black text-slate-800 text-sm leading-snug line-clamp-2">
                      {isAr ? (c.titleAr || c.code).replace(/(\d+)\s*(TL|₺|€|\$)/g, '$1 $2') : c.titleTr || c.code}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-bold pt-1">
                      <span>
                        {c.minOrderAmount && c.minOrderAmount > 0
                          ? tr(`الحد الأدنى للطلب: ${c.minOrderAmount} TL`, `Min. Sipariş: ${c.minOrderAmount} TL`)
                          : tr('بدون حد أدنى للطلب', 'Alt Limitsiz')}
                      </span>
                      {c.expiryDate && (
                        <span className="font-mono text-slate-400" dir="ltr">
                          {tr(`حتى: ${new Date(c.expiryDate).toLocaleDateString('en-US')}`, `Bitiş: ${new Date(c.expiryDate).toLocaleDateString('en-US')}`)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Footer Actions */}
                  <div className="flex items-center justify-between border-t border-slate-100 pt-3.5 gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleCouponStatus(c)}
                      className={`text-xs font-black px-3.5 py-2 rounded-xl transition cursor-pointer ${
                        c.isActive !== false
                          ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80'
                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80'
                      }`}
                    >
                      {c.isActive !== false ? tr('تعطيل الكود', 'Durdur') : tr('تفعيل الكود', 'Aktif Et')}
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenEditCoupon(c)}
                        className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-orange-50 text-slate-600 hover:text-brand flex items-center justify-center text-xs transition cursor-pointer"
                        title={tr('تعديل الكوبون', 'Kuponu Düzenle')}
                      >
                        <i className="fas fa-edit"></i>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(c.id)}
                        className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 flex items-center justify-center text-xs transition cursor-pointer"
                        title={tr('حذف الكوبون', 'Kuponu Sil')}
                      >
                        <i className="fas fa-trash-alt"></i>
                      </button>
                    </div>
                  </div>

                  {/* Delete Confirmation Overlay */}
                  {deleteConfirmId === c.id && (
                    <div className="absolute inset-0 bg-slate-900/95 backdrop-blur-xs p-5 flex flex-col items-center justify-center text-center text-white space-y-3 animate-fade-in z-20">
                      <p className="text-xs font-black">{tr(`هل تريد حذف الكوبون ${c.code} نهائياً؟`, `${c.code} kuponunu silmek istiyor musunuz?`)}</p>
                      <div className="flex items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteCoupon(c.id)}
                          className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-black rounded-xl transition cursor-pointer"
                        >
                          {tr('نعم، احذف', 'Evet, Sil')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmId(null)}
                          className="px-4 py-2 bg-zinc-700 hover:bg-zinc-600 text-white text-xs font-bold rounded-xl transition cursor-pointer"
                        >
                          {tr('إلغاء', 'İptal')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Modal: Create / Edit Coupon */}
        {isCouponModalOpen && (
          <div className="fixed inset-0 z-[999999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
            <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 text-start relative overflow-hidden space-y-4 max-h-[90vh] overflow-y-auto custom-scrollbar">
              
              <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-orange-50 text-brand flex items-center justify-center text-lg font-black border border-orange-100">
                    <i className="fas fa-ticket-alt"></i>
                  </div>
                  <div>
                    <h3 className="font-black text-sm text-slate-900">
                      {editingCoupon ? tr('تعديل كود الخصم', 'Kuponu Düzenle') : tr('إنشاء كود خصم جديد', 'Yeni Kupon Oluştur')}
                    </h3>
                    <p className="text-[10px] text-slate-400 font-bold">
                      {tr('يتم حفظ الكود مباشرة في قاعدة البيانات السحابية لتطبيقه فوراً للعملاء', 'Doğrudan bulut veritabanına kaydedilir ve anında aktif olur')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCouponModalOpen(false)}
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center text-xs transition cursor-pointer"
                >
                  <i className="fas fa-times"></i>
                </button>
              </div>

              <form onSubmit={handleSaveCoupon} className="space-y-3.5 text-xs font-bold text-slate-700">
                <div>
                  <label className="block mb-1 font-black">{tr('كود الكوبون (رمز الخصم بالإنجليزية):', 'Kupon Kodu:')}</label>
                  <input
                    type="text"
                    required
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                    placeholder="ALAA20, WELCOME50, VIP15"
                    className="w-full bg-slate-50 border border-slate-200 focus:border-brand focus:bg-white rounded-xl p-3 font-mono font-black text-slate-900 outline-none uppercase"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block mb-1 font-black">{tr('نوع الخصم:', 'İndirim Tipi:')}</label>
                    <select
                      value={couponDiscountType}
                      onChange={(e) => setCouponDiscountType(e.target.value as any)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 outline-none cursor-pointer"
                    >
                      <option value="percent">{tr('نسبة مئوية (%)', 'Yüzde (%)')}</option>
                      <option value="fixed">{tr('مبلغ ثابت (TL)', 'Sabit Tutar (TL)')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block mb-1 font-black">
                      {couponDiscountType === 'percent' ? tr('قيمة الخصم (%):', 'İndirim Oranı (%):') : tr('قيمة الخصم (TL):', 'İndirim Tutarı (TL):')}
                    </label>
                    <input
                      type="number"
                      required
                      min="1"
                      value={couponDiscountValue}
                      onChange={(e) => setCouponDiscountValue(Number(e.target.value) || 0)}
                      className="w-full bg-slate-50 border border-slate-200 focus:border-brand rounded-xl p-3 font-mono font-black text-slate-900 outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block mb-1 font-black">{tr('الحد الأدنى للطلب (TL):', 'Min. Sipariş Tutarı (TL):')}</label>
                    <input
                      type="number"
                      min="0"
                      value={couponMinOrder}
                      onChange={(e) => setCouponMinOrder(Number(e.target.value) || 0)}
                      placeholder="0 = بدون حد"
                      className="w-full bg-slate-50 border border-slate-200 focus:border-brand rounded-xl p-3 font-mono text-slate-900 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block mb-1 font-black">{tr('تاريخ الانتهاء:', 'Bitiş Tarihi:')}</label>
                    <input
                      type="date"
                      value={couponExpiryDate}
                      onChange={(e) => setCouponExpiryDate(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 focus:border-brand rounded-xl p-3 text-slate-900 outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block mb-1 font-black">{tr('عنوان العرض (عربي):', 'Kupon Başlığı (Arapça):')}</label>
                    <input
                      type="text"
                      value={couponTitleAr}
                      onChange={(e) => setCouponTitleAr(e.target.value)}
                      placeholder="خصم ترحيبي 15% على كافة المنتجات"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block mb-1 font-black">{tr('عنوان العرض (تركي):', 'Kupon Başlığı (Türkçe):')}</label>
                    <input
                      type="text"
                      value={couponTitleTr}
                      onChange={(e) => setCouponTitleTr(e.target.value)}
                      placeholder="Tüm ürünlerde %15 hoş geldin indirimi"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block mb-1 font-black">{tr('نطاق تطبيق الكوبون:', 'Kupon Kapsamı:')}</label>
                  <select
                    value={couponScope}
                    onChange={(e) => setCouponScope(e.target.value as 'general' | 'product_group')}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none cursor-pointer"
                  >
                    <option value="general">{tr('عام (يسري على جميع منتجات المتجر)', 'Genel (Tüm Mağazada Geçerli)')}</option>
                    <option value="product_group">{tr('مخصص لمنتجات محددة فقط', 'Sadece Seçili Ürünlerde Geçerli')}</option>
                  </select>
                </div>

                {couponScope === 'product_group' && (
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-black text-slate-700">
                      {tr('حدد المنتجات المشمولة بالخصم:', 'İndirimin Geçerli Olacağı Ürünleri Seçin:')}
                    </label>
                    <div className="border border-slate-200 rounded-xl p-2.5 max-h-40 overflow-y-auto space-y-1.5 bg-slate-50 custom-scrollbar">
                      {products.map((prod) => {
                        const checked = couponSelectedProducts.includes(prod.id);
                        return (
                          <label key={prod.id} className="flex items-center gap-2.5 p-1.5 hover:bg-white rounded-lg cursor-pointer text-[11px] font-bold text-slate-700">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                setCouponSelectedProducts(prev =>
                                  checked ? prev.filter(id => id !== prod.id) : [...prev, prod.id]
                                );
                              }}
                              className="w-4 h-4 rounded accent-brand cursor-pointer"
                            />
                            <img src={getProductDefaultImage(prod)} alt="" className="w-6 h-6 rounded object-cover border border-slate-200 shrink-0"  loading="lazy" decoding="async" width={24} height={24}/>
                            <span className="truncate">{isAr ? prod.nameAr : prod.nameTr}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="coupon_active_check"
                    checked={couponIsActive}
                    onChange={(e) => setCouponIsActive(e.target.checked)}
                    className="w-4 h-4 rounded accent-brand cursor-pointer"
                  />
                  <label htmlFor="coupon_active_check" className="cursor-pointer select-none font-bold text-xs">
                    {tr('تفعيل هذا الكود فوراً ليصبح متاحاً للعملاء', 'Kuponu hemen aktif et')}
                  </label>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsCouponModalOpen(false)}
                    className="px-4 py-2.5 bg-slate-100 text-slate-700 text-xs font-black rounded-xl hover:bg-slate-200 transition cursor-pointer"
                  >
                    {tr('إلغاء', 'Vazgeç')}
                  </button>
                  <button
                    type="submit"
                    className="px-6 py-2.5 bg-brand hover:bg-orange-600 text-white text-xs font-black rounded-xl transition shadow-md cursor-pointer active:scale-95"
                  >
                    {editingCoupon ? tr('حفظ التعديلات ✓', 'Güncelle ✓') : tr('إنشاء الكوبون ✓', 'Kupon Oluştur ✓')}
                  </button>
                </div>
              </form>

            </div>
          </div>
        )}
      </div>
    );
  }

  // ============================================================================
  // MODE 2: MASTER COMMERCIAL PRICING, SHIPPING & TAX HUB (بدون الكوبونات)
  // ============================================================================
  return (
    <div className="space-y-6 text-start font-sans animate-fade-in">
      
      {/* 🏛️ Top Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white rounded-3xl p-6 sm:p-7 shadow-xl relative overflow-hidden border border-zinc-800">
        <div className="absolute top-0 right-0 w-80 h-80 bg-orange-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-orange-500/15 border border-orange-500/30 text-orange-400 text-xs font-black mb-2.5">
              <i className="fas fa-crown text-[10px]"></i>
              <span>{tr('مركز التحكم التجاري الماستر (Master Pricing Hub)', 'Merkezi Ticari Fiyat & Kargo Yönetimi')}</span>
            </div>
            <h1 className="text-xl md:text-2xl font-black text-white flex items-center gap-2.5">
              <i className="fas fa-sliders-h text-brand"></i>
              <span>{tr('إدارة الأسعار، الشحن، والضرائب', 'Fiyat, Kargo ve KDV Yönetimi')}</span>
            </h1>
            <p className="text-xs text-zinc-300 font-medium mt-1 max-w-2xl leading-relaxed">
              {tr(
                'أنت المتحكم الوحيد في قواعد التسعير، رسوم التصميم، وحدود الشحن المجاني والضرائب. يتم تحديث كافة صفحات المتجر والسلة فورياً.',
                'Tüm fiyatlandırma, özel tasarım ücreti, vergi oranları ve ücretsiz kargo sınırları bu panelden yönetilir ve mağazaya anında yansır.'
              )}
            </p>
          </div>

          {/* Quick Segmented Navigation (Pricing & Simulator only) */}
          <div className="bg-zinc-800/90 p-1.5 rounded-2xl border border-zinc-700 flex items-center gap-1.5 shrink-0 w-full md:w-auto">
            <button
              type="button"
              onClick={() => setHubSection('commercial')}
              className={`flex-1 md:flex-initial px-4 py-2.5 rounded-xl text-xs font-black transition cursor-pointer flex items-center justify-center gap-2 ${
                hubSection === 'commercial'
                  ? 'bg-brand text-white shadow-md'
                  : 'text-zinc-300 hover:text-white hover:bg-zinc-700/60'
              }`}
            >
              <i className="fas fa-receipt text-xs"></i>
              <span>{tr('الأسعار والشحن والضرائب', 'Fiyat, Kargo & KDV')}</span>
            </button>

            <button
              type="button"
              onClick={() => setHubSection('simulator')}
              className={`flex-1 md:flex-initial px-4 py-2.5 rounded-xl text-xs font-black transition cursor-pointer flex items-center justify-center gap-2 ${
                hubSection === 'simulator'
                  ? 'bg-brand text-white shadow-md'
                  : 'text-zinc-300 hover:text-white hover:bg-zinc-700/60'
              }`}
            >
              <i className="fas fa-calculator text-xs"></i>
              <span>{tr('المحاكي المباشر', 'Canlı Simülatör')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* SECTION 1: MASTER COMMERCIAL SETTINGS FORM */}
      {hubSection === 'commercial' && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          
          {saveSuccessMessage && (
            <div className="bg-emerald-500/10 border border-emerald-500 text-emerald-700 p-4 rounded-2xl flex items-center gap-3 text-xs font-black animate-scale-in">
              <i className="fas fa-check-circle text-base"></i>
              <span>{saveSuccessMessage}</span>
            </div>
          )}

          {loadingSettings ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 space-y-3">
              <i className="fas fa-spinner fa-spin text-2xl text-brand"></i>
              <p className="text-xs text-slate-500 font-bold">{tr('جاري تحميل القواعد التجارية من السحابة...', 'Ticari ayarlar yükleniyor...')}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

              {/* 1. KDV (TAX PERCENTAGE) CARD */}
              <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs space-y-4 relative overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-orange-50 text-brand flex items-center justify-center text-lg font-black border border-orange-100">
                      %
                    </div>
                    <div>
                      <h3 className="font-black text-sm text-slate-900">
                        {tr('نسبة الضريبة أو الخدمة الإضافية (%)', 'KDV / Ek Hizmet Oranı (%)')}
                      </h3>
                      <p className="text-[11px] text-slate-400 font-medium">
                        {tr('تحدد أي نسبة ضريبية تطبق عند الطلب (افتراضياً 0%)', 'Siparişlerde uygulanan vergi oranı (Varsayılan %0)')}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-sm font-black text-brand-strong bg-orange-50 px-2.5 py-1 rounded-xl border border-orange-200" dir="ltr">
                    {settings.kdvTaxPercent}%
                  </span>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-black text-slate-700">
                    {tr('نسبة الضريبة المئوية (%):', 'Vergi Yüzdesi (%):')}
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="1"
                      value={settings.kdvTaxPercent}
                      onChange={(e) => setSettings({ ...settings, kdvTaxPercent: Number(e.target.value) || 0 })}
                      placeholder="0"
                      className="w-full bg-slate-50 border border-slate-200 focus:border-brand rounded-xl p-3 text-sm font-mono font-bold text-slate-900 outline-none transition"
                    />
                    <span className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">
                      %
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium leading-relaxed">
                    {tr(
                      'إذا تم ضبط النسبة إلى 0، ستصبح الأسعار شاملة/معفية من الضريبة الإضافية في السلة وإتمام الطلب.',
                      '0 olarak ayarlanırsa mağazada ve ödeme aşamasında ek KDV yansıtılmaz.'
                    )}
                  </p>
                </div>
              </div>

              {/* 2. CUSTOM DESIGN SERVICE FEE */}
              <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs space-y-4 relative overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center text-lg font-black border border-amber-100">
                      <i className="fas fa-palette"></i>
                    </div>
                    <div>
                      <h3 className="font-black text-sm text-slate-900">
                        {tr('سعر خدمة التصميم المخصص (Design Fee)', 'Özel Tasarım Hizmet Bedeli')}
                      </h3>
                      <p className="text-[11px] text-slate-400 font-medium">
                        {tr('الرسم المضاف عند اختيار "طلب تصميم احترافي"', 'Müşteri profesyonel tasarım istediğinde eklenen ücret')}
                      </p>
                    </div>
                  </div>
                  <span dir="ltr" className={`font-mono text-xs font-black px-2.5 py-1 rounded-xl border ${
                    Number(settings.customDesignFee) === 0
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}>
                    {Number(settings.customDesignFee) === 0 ? tr('مجاناً 🎁', 'ÜCRETSİZ 🎁') : `+${settings.customDesignFee} TL`}
                  </span>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-black text-slate-700">
                    {tr('سعر خدمة التصميم (TL):', 'Tasarım Ücreti (TL):')}
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      step="5"
                      value={settings.customDesignFee}
                      onChange={(e) => setSettings({ ...settings, customDesignFee: Number(e.target.value) || 0 })}
                      placeholder="150"
                      className="w-full bg-slate-50 border border-slate-200 focus:border-brand rounded-xl p-3 text-sm font-mono font-bold text-slate-900 outline-none transition"
                    />
                    <span className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">
                      TL
                    </span>
                  </div>

                  {Number(settings.customDesignFee) === 0 ? (
                    <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 p-3 rounded-xl flex items-center gap-2 text-xs font-black">
                      <i className="fas fa-gift text-emerald-600"></i>
                      <span>
                        {tr(
                          'بما أن السعر 0، ستظهر خدمة التصميم مجاناً (FREE) تلقائياً على صفحة المنتج.',
                          'Değer 0 olduğu için tasarım hizmeti müşterilere ÜCRETSİZ olarak gösterilecek.'
                        )}
                      </span>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500 font-medium">
                      {tr(
                        `سيتم إضافة ${settings.customDesignFee} TL تلقائياً إلى سعر المنتج عند اختيار "طلب تصميم احترافي".`,
                        `Müşteri özel tasarım talep ettiğinde ürün toplamına ${settings.customDesignFee} TL eklenecektir.`
                      )}
                    </p>
                  )}
                </div>
              </div>

              {/* 3. FREE SHIPPING THRESHOLD */}
              <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-lg font-black border border-emerald-100">
                      <i className="fas fa-truck-fast"></i>
                    </div>
                    <div>
                      <h3 className="font-black text-sm text-slate-900">
                        {tr('حد الشحن المجاني (Free Shipping Limit)', 'Ücretsiz Kargo Sepet Limiti')}
                      </h3>
                      <p className="text-[11px] text-slate-400 font-medium">
                        {tr('الحد الأدنى لقيمة الطلب ليصبح الشحن مجانياً (0 TL)', 'Bu tutar ve üzeri siparişlerde kargo bedava olur')}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-black text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-xl border border-emerald-200" dir="ltr">
                    {settings.freeShippingThreshold} TL+
                  </span>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-black text-slate-700">
                    {tr('حد الشحن المجاني (TL):', 'Ücretsiz Kargo Sınırı (TL):')}
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      step="50"
                      value={settings.freeShippingThreshold}
                      onChange={(e) => setSettings({ ...settings, freeShippingThreshold: Number(e.target.value) || 0 })}
                      placeholder="500"
                      className="w-full bg-slate-50 border border-slate-200 focus:border-emerald-600 rounded-xl p-3 text-sm font-mono font-bold text-slate-900 outline-none transition"
                    />
                    <span className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">
                      TL
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium">
                    {tr(
                      'الطلبات التي تساوي أو تتجاوز هذا الحد ستحصل على شحن مجاني 0 TL مع شريط تشجيعي بالسلة.',
                      'Bu tutara ulaşan siparişlerde kargo 0 TL olarak hesaplanır ve sepet sayfasında bildirim gösterilir.'
                    )}
                  </p>
                </div>
              </div>

              {/* 4. FIXED SHIPPING FEE (FOR ORDERS BELOW THRESHOLD) */}
              <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-orange-50 text-brand flex items-center justify-center text-lg font-black border border-orange-100">
                      <i className="fas fa-box"></i>
                    </div>
                    <div>
                      <h3 className="font-black text-sm text-slate-900">
                        {tr('رسوم الشحن الثابتة (Fixed Shipping Fee)', 'Sabit Kargo Ücreti')}
                      </h3>
                      <p className="text-[11px] text-slate-400 font-medium">
                        {tr('تكلفة الشحن للطلبات الأقل من حد الشحن المجاني', 'Ücretsiz kargo limitinin altındaki siparişlerin kargo ücreti')}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-black text-brand-strong bg-orange-50 px-2.5 py-1 rounded-xl border border-orange-200" dir="ltr">
                    {settings.fixedShippingFee} TL
                  </span>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-black text-slate-700">
                    {tr('رسوم الشحن الثابتة (TL):', 'Sabit Kargo Ücreti (TL):')}
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      step="5"
                      value={settings.fixedShippingFee}
                      onChange={(e) => setSettings({ ...settings, fixedShippingFee: Number(e.target.value) || 0 })}
                      placeholder="50"
                      className="w-full bg-slate-50 border border-slate-200 focus:border-brand rounded-xl p-3 text-sm font-mono font-bold text-slate-900 outline-none transition"
                    />
                    <span className="absolute end-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">
                      TL
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium">
                    {tr(
                      'تُضاف هذه القيمة تلقائياً إلى السلة وإتمام الطلب لأي مشتريات تحت حد الشحن المجاني.',
                      'Yukarıdaki limitin altında kalan siparişlere bu kargo tutarı uygulanır.'
                    )}
                  </p>
                </div>
              </div>

            </div>
          )}

          {/* Bottom Action Bar */}
          <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs text-slate-500 font-bold">
              <i className="fas fa-info-circle text-brand"></i>
              <span>
                {settings.updatedAt 
                  ? tr(`آخر تحديث بواسطة: ${lastUpdatedBy || 'المدير'} في ${new Date(settings.updatedAt).toLocaleString('en-US')}`, `Son güncelleme: ${new Date(settings.updatedAt).toLocaleString('en-US')}`) 
                  : tr('القواعد متزامنة سحابياً مع المتجر', 'Kurallar mağaza ile senkronize')}
              </span>
            </div>

            <div className="flex items-center gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setSettings(DEFAULT_COMMERCIAL_SETTINGS)}
                className="px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black rounded-xl transition cursor-pointer"
              >
                {tr('استعادة الافتراضي', 'Varsayılanlara Dön')}
              </button>

              <button
                type="submit"
                disabled={isSavingSettings}
                className="flex-1 sm:flex-initial px-7 py-3 bg-brand hover:bg-orange-600 active:scale-98 text-white text-xs font-black rounded-xl transition shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isSavingSettings ? (
                  <>
                    <i className="fas fa-spinner fa-spin"></i>
                    <span>{tr('جاري الحفظ والتطبيق...', 'Kaydediliyor...')}</span>
                  </>
                ) : (
                  <>
                    <i className="fas fa-save"></i>
                    <span>{tr('حفظ وتطبيق القواعد التجارية فوراً ✓', 'Değişiklikleri Canlı Kaydet ✓')}</span>
                  </>
                )}
              </button>
            </div>
          </div>

        </form>
      )}

      {/* SECTION 2: LIVE SIMULATION PLAYGROUND */}
      {hubSection === 'simulator' && (
        <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-xs space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              <i className="fas fa-flask text-brand"></i>
              <span>{tr('المحاكي المباشر لاختبار القواعد التجارية ومواعيد التسليم', 'Canlı Ticari Hesaplama & Tatil Simülatörü')}</span>
            </h3>
            <p className="text-xs text-slate-500 font-medium mt-1">
              {tr(
                'اختبر كيف يتصرف النظام عند إدخال مبالغ سلة مختلفة واختيار دول مختلفة (تخطي الجمعة للدول العربية، وتخطي الأحد لتركيا والدول الأخرى).',
                'Farklı sepet tutarları ve ülkeler seçerek kargo, KDV ve tatil günlerine göre teslimat hesaplamasını test edin.'
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Input Controls */}
            <div className="space-y-4 bg-slate-50/70 p-5 rounded-2xl border border-slate-200/70">
              <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider">{tr('مدخلات الاختبار:', 'Test Girişleri:')}</h4>
              
              <div>
                <label className="block text-xs font-black text-slate-700 mb-1">{tr('قيمة السلة الإجمالية (TL):', 'Sepet Tutarı (TL):')}</label>
                <input
                  type="number"
                  min="10"
                  step="50"
                  value={simCartAmount}
                  onChange={(e) => setSimCartAmount(Number(e.target.value) || 0)}
                  className="w-full bg-white border border-slate-200 rounded-xl p-2.5 font-mono font-bold text-sm outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-black text-slate-700 mb-1">{tr('دولة الوجهة:', 'Hedef Ülke:')}</label>
                  <select
                    value={simDestinationCountry}
                    onChange={(e) => setSimDestinationCountry(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs font-bold outline-none cursor-pointer"
                  >
                    <option value="TR">🇹🇷 {tr('تركيا (Turkey)', 'Türkiye')}</option>
                    <option value="SA">🇸🇦 {tr('المملكة العربية السعودية (KSA)', 'Suudi Arabistan')}</option>
                    <option value="AE">🇦🇪 {tr('الإمارات العربية المتحدة (UAE)', 'BAE')}</option>
                    <option value="QA">🇶🇦 {tr('قطر (Qatar)', 'Katar')}</option>
                    <option value="KW">🇰🇼 {tr('الكويت (Kuwait)', 'Kuveyt')}</option>
                    <option value="EG">🇪🇬 {tr('مصر (Egypt)', 'Mısır')}</option>
                    <option value="DE">🇩🇪 {tr('ألمانيا (Germany)', 'Almanya')}</option>
                    <option value="GB">🇬🇧 {tr('بريطانيا (UK)', 'İngiltere')}</option>
                    <option value="US">🇺🇸 {tr('أمريكا (USA)', 'ABD')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-black text-slate-700 mb-1">{tr('المدينة / المنطقة:', 'Şehir:')}</label>
                  <input
                    type="text"
                    value={simDestinationCity}
                    onChange={(e) => setSimDestinationCity(e.target.value)}
                    placeholder="Mersin / Riyadh / Berlin"
                    className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs font-bold outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700 mb-1">{tr('مدة الإنتاج:', 'Üretim Süresi:')}</label>
                <select
                  value={simProdDuration}
                  onChange={(e) => setSimProdDuration(e.target.value)}
                  className="w-full bg-white border border-slate-200 rounded-xl p-2.5 text-xs font-bold outline-none cursor-pointer"
                >
                  <option value="24 ساعة">24 ساعة (1 يوم عمل)</option>
                  <option value="48 ساعة">48 ساعة (2 يوم عمل)</option>
                  <option value="3-4 أيام">3-4 أيام عمل (3 أيام عمل)</option>
                  <option value="5 أيام">5 أيام عمل</option>
                </select>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="sim_design_check"
                  checked={simIncludeDesign}
                  onChange={(e) => setSimIncludeDesign(e.target.checked)}
                  className="w-4 h-4 rounded accent-brand cursor-pointer"
                />
                <label htmlFor="sim_design_check" className="cursor-pointer select-none font-bold text-xs text-slate-800">
                  {tr('تفعيل خيار "طلب تصميم احترافي"', 'Özel Tasarım İste seçeneğini aktif et')}
                </label>
              </div>
            </div>

            {/* Simulation Results Display */}
            <div className="space-y-4 bg-gradient-to-br from-slate-900 to-slate-800 text-white p-5 rounded-2xl shadow-lg relative overflow-hidden">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <span className="text-xs font-black text-brand uppercase tracking-wider">{tr('النتائج المحسوبة حياً:', 'Canlı Hesaplama Sonuçları:')}</span>
                <span className="text-[10px] font-black px-2.5 py-1 rounded-lg bg-white/10 text-zinc-200 border border-white/15">
                  {simDelivery.isArabCountry ? tr('دولة عربية (تخطي الجمعة)', 'Arap Ülkesi (Cuma Tatil)') : tr('تركيا / دولي (تخطي الأحد)', 'Türkiye / Uluslararası (Pazar Tatil)')}
                </span>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between items-center text-zinc-300">
                  <span>{tr('سعر المواد الأصلي:', 'Ürün Tutarı:')}</span>
                  <span dir="ltr" className="font-mono font-bold text-white">{simCartAmount} TL</span>
                </div>

                <div className="flex justify-between items-center text-zinc-300">
                  <span>{tr('خدمة التصميم الاحترافي:', 'Tasarım Bedeli:')}</span>
                  <span dir="ltr" className={`font-mono font-bold ${simDesignFee === 0 ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {simDesignFee === 0 ? tr('مجاناً 0 TL', '0 TL (ÜCRETSİZ)') : `+${simDesignFee} TL`}
                  </span>
                </div>

                <div className="flex justify-between items-center text-zinc-300">
                  <span>{tr('رسوم الشحن المحسوبة:', 'Hesaplanan Kargo:')}</span>
                  <span dir="ltr" className={`font-mono font-black ${simShipping.isFreeShipping ? 'text-emerald-400' : 'text-white'}`}>
                    {simShipping.isFreeShipping ? tr('شحن مجاني (0 TL)', '0 TL (BEDAVA)') : `${simShipping.shippingFee} TL`}
                  </span>
                </div>

                <div className="border-t border-white/20 pt-2.5 flex justify-between items-center text-sm font-black text-white">
                  <span>{tr('المجموع الإجمالي للعميل:', 'Müşterinin Ödeyeceği Tutar:')}</span>
                  <span dir="ltr" className="text-xl font-mono text-brand">{simTotal} TL</span>
                </div>
              </div>

              {/* Delivery Date Intelligence Box */}
              <div className="bg-white/10 rounded-xl p-3.5 space-y-1.5 border border-white/10 text-xs mt-3">
                <div className="flex items-center gap-1.5 text-orange-300 font-black">
                  <i className="fas fa-calendar-check text-xs"></i>
                  <span>{tr('تاريخ التسليم المقدر الذكي:', 'Akıllı Tahmini Teslimat:')}</span>
                </div>
                <p className="text-base font-black font-mono text-emerald-300">
                  {isAr ? simDelivery.formattedDateAr : simDelivery.formattedDateTr}
                </p>
                <p className="text-[10px] text-zinc-300 leading-relaxed">
                  {tr(
                    `مدة الإنتاج: ${simDelivery.productionDays} أيام عمل + مدة الشحن: ${simDelivery.transitDays} أيام (${simDelivery.transitDays === 1 ? 'محلي' : 'دولي'}). تم تخطي يوم ${simDelivery.skippedDayNameAr} تلقائياً.`,
                    `Üretim: ${simDelivery.productionDays} gün + Kargo: ${simDelivery.transitDays} gün. ${simDelivery.skippedDayNameTr} tatili atlandı.`
                  )}
                </p>
              </div>

            </div>

          </div>
        </div>
      )}

    </div>
  );
};

export default AdminCommercialSettingsHub;
