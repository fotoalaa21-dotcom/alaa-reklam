import React, { useState, useEffect, useMemo } from 'react';
import { CuratedBundle, Product, Lang } from '../types';
import { 
  listenToCuratedBundles, 
  saveCuratedBundleToFirestore, 
  deleteCuratedBundleFromFirestore, 
  seedDefaultCuratedBundles,
  calculateBundlePricing
} from '../utils/curatedBundles';
import { PRODUCTS_DB, CATEGORIES } from '../constants';

interface AdminCuratedBundlesManagerProps {
  lang: Lang;
  products?: Product[];
  showToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}

export const AdminCuratedBundlesManager: React.FC<AdminCuratedBundlesManagerProps> = ({
  lang,
  products = PRODUCTS_DB,
  showToast
}) => {
  const isAr = lang === 'ar';
  const [bundles, setBundles] = useState<CuratedBundle[]>([]);
  const [editingBundle, setEditingBundle] = useState<CuratedBundle | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Search & category filter inside product picker
  const [productSearch, setProductSearch] = useState('');
  const [selectedCatId, setSelectedCatId] = useState<number | 'all'>('all');

  useEffect(() => {
    const unsub = listenToCuratedBundles((data) => {
      setBundles(data);
    });
    return () => unsub();
  }, []);

  const handleToggleActive = async (bundle: CuratedBundle) => {
    try {
      const updated = { ...bundle, isActive: !bundle.isActive };
      await saveCuratedBundleToFirestore(updated);
      showToast?.(
        isAr 
          ? (updated.isActive ? 'تم تفعيل الباقة بنجاح' : 'تم تعطيل الباقة') 
          : (updated.isActive ? 'Paket aktif edildi' : 'Paket pasif edildi'),
        'success'
      );
    } catch (e: any) {
      showToast?.(e.message || 'Error updating bundle', 'error');
    }
  };

  const handleSaveBundle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBundle) return;
    if (!editingBundle.productSkus || editingBundle.productSkus.length === 0) {
      showToast?.(
        isAr ? '⚠️ يرجى اختيار منتج واحد على الأقل للباقة من القائمة أدناه' : '⚠️ Lütfen pakete en az 1 ürün seçin',
        'error'
      );
      return;
    }

    setIsSaving(true);
    try {
      // Auto-extract preview images from product SKUs
      const pulledImages = editingBundle.productSkus
        .map(sku => products.find(p => p.id === sku || p.sku === sku)?.image)
        .filter(Boolean) as string[];

      const previewImages = pulledImages.length > 0 
        ? pulledImages.slice(0, 4) 
        : (editingBundle.previewImages && editingBundle.previewImages.length > 0 
            ? editingBundle.previewImages.slice(0, 4) 
            : ['https://images.unsplash.com/photo-1612831455359-970e23a1e4e8?auto=format&fit=crop&w=500&q=80']);

      const bundleToSave: CuratedBundle = {
        ...editingBundle,
        previewImages,
        productsCount: editingBundle.productSkus.length
      };

      await saveCuratedBundleToFirestore(bundleToSave);
      showToast?.(isAr ? 'تم حفظ بيانات الباقة بنجاح' : 'Paket başarıyla kaydedildi', 'success');
      setEditingBundle(null);
    } catch (e: any) {
      showToast?.(e.message || 'Error saving bundle', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteBundle = async (id: string) => {
    if (!window.confirm(isAr ? 'هل أنت متأكد من حذف هذه الباقة؟' : 'Bu paketi silmek istediğinize emin misiniz?')) return;
    try {
      await deleteCuratedBundleFromFirestore(id);
      showToast?.(isAr ? 'تم حذف الباقة بنجاح' : 'Paket silindi', 'info');
    } catch (e: any) {
      showToast?.(e.message || 'Error deleting bundle', 'error');
    }
  };

  const handleResetDefaults = async () => {
    if (!window.confirm(isAr ? 'هل تريد استعادة باقات المتجر الافتراضية الأساسية؟' : 'Varsayılan paketleri geri yüklemek istiyor musunuz?')) return;
    try {
      await seedDefaultCuratedBundles();
      showToast?.(isAr ? 'تمت استعادة الباقات الأساسية بنجاح' : 'Varsayılan paketler yüklendi', 'success');
    } catch (e: any) {
      showToast?.(e.message || 'Error restoring bundles', 'error');
    }
  };

  const handleCreateNew = () => {
    const defaultSkus = products.slice(0, 4).map(p => p.id || p.sku || '');
    const defaultImages = products.slice(0, 4).map(p => p.image).filter(Boolean);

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
      order: bundles.length + 1
    });
  };

  // Filtered products inside visual selector
  const selectableProducts = useMemo(() => {
    return products.filter(p => {
      const q = productSearch.toLowerCase().trim();
      const matchSearch = !q || 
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
      .map(sku => products.find(p => p.id === sku || p.sku === sku))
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
    let nextSkus: string[];

    if (exists) {
      nextSkus = currentSkus.filter(s => s !== sku);
    } else {
      nextSkus = [...currentSkus, sku];
    }

    // Auto-compose summary if empty or user wants
    const matchedProds = nextSkus
      .map(s => products.find(p => p.id === s || p.sku === s))
      .filter(Boolean) as Product[];

    const autoSummaryAr = matchedProds.slice(0, 4).map(p => p.nameAr.split(' ')[0]).join(' + ');
    const autoSummaryTr = matchedProds.slice(0, 4).map(p => p.nameTr.split(' ')[0]).join(' + ');
    const autoImages = matchedProds.slice(0, 4).map(p => p.image).filter(Boolean);

    setEditingBundle({
      ...editingBundle,
      productSkus: nextSkus,
      productsCount: nextSkus.length,
      itemsSummaryAr: editingBundle.itemsSummaryAr || autoSummaryAr,
      itemsSummaryTr: editingBundle.itemsSummaryTr || autoSummaryTr,
      previewImages: autoImages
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
              ? 'التحكم الإداري البصري الكامل في بطاقات الحزم المجمعة المعروضة على صفحات المنتجات والمتجر. يمكنك تحديد المنتجات الحقيقية بدقة عبر الصور والأسعار ونسب الخصم.'
              : 'Ürün ve anasayfada yer alan paketleri buradan görsel olarak yönetebilir, dahil edilen gerçek ürünleri, indirim oranlarını ve fiyatları belirleyebilirsiniz.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="bg-white/10 hover:bg-white/20 text-white border border-white/30 px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
            title={isAr ? 'استعادة الباقات الافتراضية' : 'Varsayılanları Geri Yükle'}
          >
            <i className="fas fa-undo"></i>
            <span>{isAr ? 'استعادة الباقات الأصلية' : 'Varsayılanlar'}</span>
          </button>

          <button
            type="button"
            onClick={handleCreateNew}
            className="bg-white hover:bg-slate-100 text-orange-700 px-4 py-2 rounded-xl text-xs font-black transition shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <i className="fas fa-plus"></i>
            <span>{isAr ? 'إضافة باقة جديدة' : 'Yeni Paket Ekle'}</span>
          </button>
        </div>
      </div>

      {/* Bundles Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {bundles.map((bundle) => {
          const pricing = calculateBundlePricing(bundle, products);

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
                    <span>{bundle.isActive ? (isAr ? 'مفعلة' : 'Aktif') : (isAr ? 'معطلة' : 'Pasif')}</span>
                  </button>
                </div>

                {/* 4-Thumbnails Preview Collage */}
                <div className="grid grid-cols-4 gap-1.5 my-3">
                  {(bundle.previewImages || []).slice(0, 4).map((img, idx) => (
                    <div key={idx} className="aspect-square rounded-lg overflow-hidden bg-slate-100 border border-slate-200">
                      <img src={img} alt="Thumbnail" className="w-full h-full object-cover" />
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
                  onClick={() => setEditingBundle(bundle)}
                  className="bg-slate-100 hover:bg-orange-50 text-slate-700 hover:text-orange-600 px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                >
                  <i className="fas fa-edit text-xs"></i>
                  <span>{isAr ? 'تعديل الباقة والمنتجات' : 'Düzenle'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDeleteBundle(bundle.id)}
                  className="text-slate-400 hover:text-red-600 p-1.5 transition text-xs cursor-pointer"
                  title={isAr ? 'حذف الباقة' : 'Sil'}
                >
                  <i className="fas fa-trash-alt"></i>
                </button>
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
                    {isAr ? 'حدد المنتجات الحقيقية من متجرك التي تود جمعها في هذه الباقة' : 'Pakete dahil etmek istediğiniz ürünleri seçin'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingBundle(null)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Modal Scrollable Content */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-5 text-xs">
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
                    onChange={(e) => setEditingBundle({ ...editingBundle, bundlePrice: e.target.value ? Number(e.target.value) : undefined })}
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
                        <span dir="ltr" className="font-bold line-through text-slate-400 font-mono">{editingPricing.totalOriginalPrice} ₺</span>
                      </div>
                      <div className="text-end">
                        <span className="text-[10px] text-emerald-700 block font-bold">{isAr ? 'سعر الباقة بعد الخصم:' : 'İndirimli Fiyat:'}</span>
                        <span dir="ltr" className="font-black text-emerald-600 font-mono text-sm">{editingPricing.discountedPrice} ₺</span>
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
                    {isAr ? 'لم تختر أي منتج بعد. يرجى اختيار المنتجات من القائمة التفاعلية أدناه.' : 'Henüz ürün seçilmedi. Aşağıdan seçin.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-48 overflow-y-auto pr-1">
                    {selectedProductsObjects.map((prod) => (
                      <div
                        key={prod.id}
                        className="flex items-center justify-between gap-2 p-2 bg-white rounded-xl border border-slate-200 shadow-2xs"
                      >
                        <div className="flex items-center gap-2 truncate min-w-0">
                          <img
                            src={prod.image}
                            alt={prod.nameAr}
                            className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                          <div className="truncate">
                            <p className="font-bold text-[11px] text-slate-800 truncate">
                              {isAr ? prod.nameAr : prod.nameTr}
                            </p>
                            <span className="text-[10px] text-slate-400 font-mono">
                              <span dir="ltr" className="inline-block">{prod.price} ₺</span> • SKU: {prod.id}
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
                    <span className="text-base text-orange-500 font-black">🛍️</span>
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
                      {CATEGORIES.map(c => (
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
                        <div className={`absolute top-2 end-2 w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold z-10 transition ${
                          isSelected
                            ? 'bg-orange-500 text-white shadow-xs'
                            : 'bg-white/80 border border-slate-300 text-transparent group-hover:text-slate-300'
                        }`}>
                          <i className="fas fa-check"></i>
                        </div>

                        {/* Thumbnail */}
                        <div className="aspect-square rounded-lg overflow-hidden bg-slate-100 border border-slate-100 mb-2">
                          <img
                            src={p.image}
                            alt={p.nameAr}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            loading="lazy"
                          />
                        </div>

                        {/* Info */}
                        <div className="space-y-0.5">
                          <p className="font-black text-[11px] text-slate-800 line-clamp-2 leading-tight">
                            {isAr ? p.nameAr : p.nameTr}
                          </p>
                          <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1">
                            <span className="font-mono text-slate-400 font-bold truncate max-w-[60px]">{p.id}</span>
                            <span dir="ltr" className="font-black text-emerald-600 font-mono">{p.price} ₺</span>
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
                onClick={() => setEditingBundle(null)}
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
                <span>{isSaving ? (isAr ? 'جاري الحفظ...' : 'Kaydediliyor...') : (isAr ? 'حفظ ونشر الباقة' : 'Paketi Kaydet')}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
