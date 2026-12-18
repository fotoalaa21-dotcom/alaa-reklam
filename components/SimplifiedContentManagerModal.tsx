import React, { useState, useRef } from 'react';
import { Product, User, Lang } from '../types';
import { CATEGORIES } from '../constants';
import {
  saveProductToFirestore
} from '../firebaseService';
import {
  saveActivityLogToFirestore,
  uploadBase64ToStorage
} from '../adminFirebaseService';

interface SimplifiedContentManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Lang;
  currentUser: User | null;
  onSuccess?: (newProduct: Product) => void;
}

export const SimplifiedContentManagerModal: React.FC<SimplifiedContentManagerModalProps> = ({
  isOpen,
  onClose,
  lang,
  currentUser,
  onSuccess
}) => {
  const isAr = lang === 'ar';

  // Form State - Streamlined 5 Fields
  const [nameAr, setNameAr] = useState('');
  const [nameTr, setNameTr] = useState('');
  const [costPriceTRY, setCostPriceTRY] = useState<string>('');
  const [sellingPrice, setSellingPrice] = useState<string>('');
  const [hierarchyPath, setHierarchyPath] = useState('');
  const [imagePreview, setImagePreview] = useState<string>('');

  // Status & Loader States
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [successBadgeMsg, setSuccessBadgeMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  // Calculate Profit & Profit Margin Live
  const numCost = parseFloat(costPriceTRY) || 0;
  const numSell = parseFloat(sellingPrice) || 0;
  const netProfit = numSell > 0 ? numSell - numCost : 0;
  const profitMarginPercent = numSell > 0 ? Math.round((netProfit / numSell) * 100) : 0;

  // Handle Image Selection and Conversion
  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg(isAr ? '⚠️ حجم الصورة كبير جداً (الأقصى 10 ميغابايت)' : '⚠️ Görsel boyutu çok büyük (Max 10MB)');
      return;
    }

    setErrorMsg('');
    const reader = new FileReader();
    reader.onload = (event) => {
      setImagePreview(event.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  // Helper: Auto-Parse Hierarchical Path (الأب > الابن)
  const parseHierarchyPath = (pathStr: string): { catId: number; subCatName: string } => {
    const trimmed = pathStr.trim();
    if (!trimmed) {
      return { catId: 13, subCatName: '' };
    }

    const parts = trimmed.split('>').map(p => p.trim()).filter(Boolean);
    const rootName = parts[0] || '';

    // Match root parent against CATEGORIES list
    const foundCat = CATEGORIES.find(c => 
      c.nameAr.toLowerCase() === rootName.toLowerCase() ||
      c.nameTr.toLowerCase() === rootName.toLowerCase() ||
      rootName.toLowerCase().includes(c.nameAr.toLowerCase()) ||
      c.nameAr.toLowerCase().includes(rootName.toLowerCase())
    );

    const catId = foundCat ? foundCat.id : 13; // Default 13 (المطبوعات الورقية)
    const subCatName = parts.length > 0 ? parts.join(' > ') : trimmed;

    return { catId, subCatName };
  };

  // Handle Quick Parent Category Selection Chip
  const handleSelectParentChip = (categoryName: string) => {
    if (!hierarchyPath) {
      setHierarchyPath(`${categoryName} > `);
    } else if (!hierarchyPath.includes('>')) {
      setHierarchyPath(`${categoryName} > ${hierarchyPath}`);
    } else {
      const parts = hierarchyPath.split('>').map(p => p.trim());
      parts[0] = categoryName;
      setHierarchyPath(parts.join(' > '));
    }
  };

  // Submit Handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessBadgeMsg('');

    if (!nameAr.trim()) {
      setErrorMsg(isAr ? '⚠️ يرجى إدخال اسم المنتج (بالعربية).' : '⚠️ Lütfen ürün adını girin.');
      return;
    }

    if (!sellingPrice || numSell <= 0) {
      setErrorMsg(isAr ? '⚠️ يرجى تحديد سعر المبيع.' : '⚠️ Lütfen satış fiyatını girin.');
      return;
    }

    setIsSubmitting(true);

    try {
      let finalImageUrl = imagePreview || 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_tabela_signage.jpg';

      // Upload base64 image if user uploaded a file
      if (imagePreview.startsWith('data:image')) {
        setIsUploadingImage(true);
        try {
          const timestamp = Date.now();
          const cleanFileName = `content_mgr_${timestamp}.jpg`;
          finalImageUrl = await uploadBase64ToStorage(imagePreview, 'product_ai_drafts', cleanFileName);
        } catch (uploadErr) {
          console.warn('Image upload fallback to preview:', uploadErr);
        } finally {
          setIsUploadingImage(false);
        }
      }

      // Parse Category and SubCategory hierarchy
      const { catId, subCatName } = parseHierarchyPath(hierarchyPath);

      // Generate Unique Product SKU/ID
      const timestamp = Date.now();
      const generatedId = `CM-PROD-${timestamp}`;

      // Construct Minimal Pristine Product Document
      const newProduct: Product = {
        id: generatedId,
        sku: generatedId,
        productType: 'single',
        catId: catId,
        subCatName: subCatName || undefined,
        nameAr: nameAr.trim(),
        nameTr: nameTr.trim() || nameAr.trim(), // Auto-fallback to Arabic if Turkish left empty
        descAr: `منتج جديد تم إضافته عبر واجهة إدخال مدير المحتوى: ${nameAr.trim()}`,
        descTr: `İçerik Yöneticisi tarafından eklendi: ${nameTr.trim() || nameAr.trim()}`,
        image: finalImageUrl,
        pricingMode: 'unit',
        price: numSell,
        costPriceTRY: numCost > 0 ? numCost : undefined,
        availabilityStatus: 'available',
        // 🤖 Mark for future AI Analysis pipeline
        aiDraftImage: finalImageUrl,
        aiImageStatus: 'pending'
      };

      // Save to Firestore
      await saveProductToFirestore(newProduct);

      // Save Audit Activity Log
      try {
        const userEmail = currentUser?.email || 'content_manager@alaareklam.com';
        await saveActivityLogToFirestore({
          id: `log-${timestamp}`,
          type: 'product_edit',
          adminEmail: userEmail,
          userName: currentUser?.name || 'مدير المحتوى',
          timestamp: new Date().toISOString(),
          detailsAr: `📝 [واجهة مدير المحتوى المبسطة] تم إدخال المنتج الجديد "${nameAr.trim()}" بسعر مبيع ${numSell} TL وتكلفة ${numCost} TL`,
          detailsTr: `[İçerik Yöneticisi Hızlı Giriş] Yeni ürün eklendi: "${nameAr.trim()}"`
        });
      } catch (logErr) {
        console.warn('Activity log write error:', logErr);
      }

      // Success Feedback
      setSuccessBadgeMsg(
        isAr 
          ? `✅ تم حفظ المنتج "${nameAr.trim()}" بنجاح وجاهز الآن لتحليل AI!` 
          : `✅ "${nameAr.trim()}" başarıyla kaydedildi!`
      );

      if (onSuccess) {
        onSuccess(newProduct);
      }

      // Reset form fields for rapid next product entry
      setNameAr('');
      setNameTr('');
      setCostPriceTRY('');
      setSellingPrice('');
      setHierarchyPath('');
      setImagePreview('');
      if (fileInputRef.current) fileInputRef.current.value = '';

    } catch (err: any) {
      console.error('Error saving simplified product:', err);
      setErrorMsg(isAr ? `❌ حدث خطأ أثناء الحفظ: ${err.message || 'حاول مجدداً'}` : '❌ Kayıt sırasında hata oluştu.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/80 backdrop-blur-md animate-fade-in font-sans">
      <div className="bg-white border border-slate-200 rounded-3xl shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col max-h-[92vh]">
        
        {/* Header Strip */}
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-4 sm:p-5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300 text-lg shrink-0">
              <i className="fas fa-magic"></i>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black text-white leading-snug">
                  {isAr ? '📝 واجهة إدخال مدير المحتوى المبسطة' : '📝 İçerik Yöneticisi Hızlı Ürün Girişi'}
                </h3>
                <span className="bg-indigo-500/30 text-indigo-200 border border-indigo-400/40 text-[10px] font-black px-2 py-0.5 rounded-full uppercase">
                  ⚡ 5 حقول سريعة
                </span>
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {isAr 
                  ? 'إدخال سريع ومبسط للمنتجات الجديدة مع تجهيز الصورة للتحليل التلقائي بالذكاء الاصطناعي (AI)'
                  : 'Hızlı ürün girişi ve yapay zeka analiz hazırlığı'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Content Body Form */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 overflow-y-auto space-y-5 text-start flex-1 scrollbar-thin">

          {/* Success Banner Notification */}
          {successBadgeMsg && (
            <div className="bg-emerald-50 border border-emerald-300 text-emerald-800 p-3.5 rounded-2xl text-xs font-black flex items-center justify-between animate-fade-in">
              <span className="flex items-center gap-2">
                <i className="fas fa-check-circle text-emerald-600 text-base"></i>
                <span>{successBadgeMsg}</span>
              </span>
              <span className="text-[10px] bg-emerald-200/80 text-emerald-900 px-2 py-0.5 rounded-lg font-mono font-bold">
                🤖 AI Ready
              </span>
            </div>
          )}

          {/* Error Banner Notification */}
          {errorMsg && (
            <div className="bg-rose-50 border border-rose-300 text-rose-700 p-3.5 rounded-2xl text-xs font-bold flex items-center gap-2 animate-fade-in">
              <i className="fas fa-exclamation-circle text-base text-rose-600 shrink-0"></i>
              <span>{errorMsg}</span>
            </div>
          )}

          {/* FIELD 1: PRODUCT NAME */}
          <div className="space-y-3 bg-slate-50/80 p-4 rounded-2xl border border-slate-200/80">
            <div className="flex items-center justify-between">
              <label className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                <i className="fas fa-heading text-indigo-600"></i>
                <span>1. {isAr ? 'اسم المنتج:' : 'Ürün Adı:'}</span>
                <span className="text-rose-500">*</span>
              </label>
              <span className="text-[10px] text-slate-400 font-bold">{isAr ? 'مطلوب أساسي' : 'Zorunlu'}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">
                  {isAr ? 'اسم المنتج بالعربية (العنوان المعتمد):' : 'Arapça Ürün Adı:'}
                </label>
                <input
                  type="text"
                  value={nameAr}
                  onChange={(e) => setNameAr(e.target.value)}
                  placeholder={isAr ? 'مثال: كرت فيزيت فاخر سلفان مطفي 350غ' : 'Arapça isim'}
                  className="w-full bg-white border border-slate-300 focus:border-indigo-600 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 outline-none transition shadow-2xs"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">
                  {isAr ? 'اسم المنتج بالتركية (اختياري - يترجم تلقائياً):' : 'Türkçe Ürün Adı:'}
                </label>
                <input
                  type="text"
                  value={nameTr}
                  onChange={(e) => setNameTr(e.target.value)}
                  placeholder={isAr ? 'مثال: Mat Kuşe Lüks Kartvizit' : 'Türkçe isim'}
                  className="w-full bg-white border border-slate-300 focus:border-indigo-600 rounded-xl px-3 py-2.5 text-xs font-bold text-slate-800 outline-none transition shadow-2xs"
                />
              </div>
            </div>
          </div>

          {/* FIELD 2 & FIELD 3: WHOLESALE COST vs SELLING PRICE */}
          <div className="space-y-3 bg-slate-50/80 p-4 rounded-2xl border border-slate-200/80">
            <div className="flex items-center justify-between">
              <label className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                <i className="fas fa-[# font-bold] text-emerald-600"></i>
                <span>2 & 3. {isAr ? 'سعر الجملة (التكلفة) وسعر المبيع:' : 'Maliyet ve Satış Fiyatı:'}</span>
                <span className="text-rose-500">*</span>
              </label>
              
              {/* Dynamic Live Profit Indicator */}
              {numSell > 0 && (
                <div className="flex items-center gap-2 bg-emerald-100/90 text-emerald-900 border border-emerald-300 px-2.5 py-1 rounded-xl text-[11px] font-black">
                  <span>{isAr ? 'هامش الربح المتوقع:' : 'Tahmini Kar:'}</span>
                  <span className="font-mono text-emerald-950 font-extrabold">{netProfit > 0 ? `+${netProfit} TL` : `${netProfit} TL`}</span>
                  <span className="text-[10px] bg-emerald-700 text-white px-1.5 py-0.5 rounded font-mono">
                    {profitMarginPercent}%
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                  {isAr ? 'سعر الجملة / التكلفة (₺):' : 'Toptan / Maliyet Fiyatı (₺):'}
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={costPriceTRY}
                  onChange={(e) => setCostPriceTRY(e.target.value)}
                  placeholder="150"
                  className="w-full bg-white border border-slate-300 focus:border-indigo-600 rounded-xl px-3 py-2.5 text-xs font-mono font-black text-slate-700 outline-none transition shadow-2xs"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  {isAr ? '🔒 سري ومحمي في النظام' : 'Gizli maliyet'}
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-black text-emerald-800 mb-1">
                  {isAr ? 'سعر المبيع للزبون (₺):' : 'Satış Fiyatı (₺):'}
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  placeholder="250"
                  className="w-full bg-white border-2 border-emerald-500 focus:border-emerald-600 rounded-xl px-3 py-2.5 text-xs font-mono font-black text-emerald-700 outline-none transition shadow-2xs"
                  required
                />
                <span className="text-[10px] text-emerald-600 font-bold mt-1 block">
                  {isAr ? 'السعر الظاهر للعملاء' : 'Müşteri fiyatı'}
                </span>
              </div>
            </div>
          </div>

          {/* FIELD 4: HIERARCHICAL CATEGORY PATH (الأب > الابن) */}
          <div className="space-y-3 bg-slate-50/80 p-4 rounded-2xl border border-slate-200/80">
            <div className="flex items-center justify-between">
              <label className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                <i className="fas fa-sitemap text-amber-600"></i>
                <span>4. {isAr ? 'التصنيف الهرمي (الأب > الابن):' : 'Hiyerarşik Kategori (Ana > Alt):'}</span>
              </label>
              <span className="text-[10px] font-mono text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md font-bold">
                الأب &gt; الابن
              </span>
            </div>

            {/* Path Textarea / Input */}
            <input
              type="text"
              value={hierarchyPath}
              onChange={(e) => setHierarchyPath(e.target.value)}
              placeholder={isAr ? 'مثال: مطبوعات ورقية > كروت فيزيت > كروت فاخرة' : 'Örn: Matbaa > Kartvizit > Lüks'}
              className="w-full bg-white border border-slate-300 focus:border-indigo-600 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-800 outline-none transition shadow-2xs"
            />

            <p className="text-[10px] text-slate-500 leading-relaxed">
              {isAr 
                ? '💡 اكتب اسم المظلة الكبرى متبوعاً بإشارة (>) ثم القسم الفرعي، أو انقر على الأقسام الرئيسية السريعة أدناه لتعبئة الأب تلقائياً:' 
                : 'Ana kategori adını yazıp (>) işareti ile alt kategoriyi ekleyin.'}
            </p>

            {/* Quick Root Umbrella Selector Chips (7 Official Umbrellas) */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {[
                'اللوحات الإعلانية والطباعة الكبرى',
                'ستاندات العرض والرايات الإعلانية',
                'المطبوعات الورقية والشركات',
                'التغليف والعلب وحلول المطاعم',
                'الهدايا الدعائية والملابس والحراري',
                'منتجات الليزر والمناسبات والإيبوكسي',
                'الوكالة الرقمية والإنتاج والتطبيق'
              ].map((catName, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectParentChip(catName)}
                  className="px-2.5 py-1 rounded-xl bg-white hover:bg-orange-50 text-slate-700 hover:text-orange-700 border border-slate-200 hover:border-orange-300 text-[10px] font-bold transition cursor-pointer shadow-2xs active:scale-95"
                >
                  + {catName}
                </button>
              ))}
            </div>
          </div>

          {/* FIELD 5: PRODUCT IMAGE UPLOAD FOR AI ANALYSIS */}
          <div className="space-y-3 bg-indigo-50/40 p-4 rounded-2xl border border-indigo-200/60">
            <div className="flex items-center justify-between">
              <label className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                <i className="fas fa-robot text-indigo-600"></i>
                <span>5. {isAr ? 'صورة المنتج لتحليل الذكاء الاصطناعي (AI):' : 'Yapay Zeka Analiz Görseli:'}</span>
              </label>
              <span className="text-[10px] bg-indigo-100 text-indigo-800 font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                <i className="fas fa-sparkles text-[9px] text-indigo-600"></i>
                <span>{isAr ? 'تحليل AI تلقائي' : 'AI Analysis Ready'}</span>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
              {/* Drag & Drop Upload Zone Button */}
              <div 
                onClick={() => fileInputRef.current?.click()}
                className="sm:col-span-2 border-2 border-dashed border-indigo-300 hover:border-indigo-500 rounded-2xl p-4 text-center cursor-pointer transition bg-white hover:bg-indigo-50/50 flex flex-col items-center justify-center gap-2 group"
              >
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  className="hidden" 
                  onChange={handleImageChange} 
                  accept="image/*" 
                />
                
                <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white flex items-center justify-center text-lg transition duration-300">
                  <i className="fas fa-cloud-upload-alt"></i>
                </div>

                <div>
                  <span className="block text-xs font-black text-slate-800 group-hover:text-indigo-700">
                    {isAr ? 'اضغط لاختيار صورة المنتج من جهازك' : 'Görsel Yüklemek İçin Tıklayın'}
                  </span>
                  <span className="block text-[10px] text-slate-400 mt-0.5">
                    {isAr ? 'سيقوم الذكاء الاصطناعي (AI) بقراءتها واستخراج المواصفات لاحقاً' : 'Yapay zeka görseli otomatik analiz edecektir'}
                  </span>
                </div>
              </div>

              {/* Image Preview Card */}
              <div className="flex flex-col items-center justify-center">
                {imagePreview ? (
                  <div className="relative w-full h-28 rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 group shadow-md">
                    <img 
                      src={imagePreview} 
                      alt="AI Draft Preview" 
                      className="w-full h-full object-cover"
                     loading="lazy" decoding="async" width={400} height={400}/>
                    <div className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setImagePreview('');
                        }}
                        className="bg-rose-600 text-white text-[10px] font-bold px-2 py-1 rounded-lg"
                      >
                        {isAr ? 'إزالة' : 'Kaldır'}
                      </button>
                    </div>
                    <span className="absolute bottom-1 right-1 bg-indigo-900/90 text-indigo-200 text-[9px] font-bold px-1.5 py-0.5 rounded backdrop-blur-md">
                      🤖 AI Draft
                    </span>
                  </div>
                ) : (
                  <div className="w-full h-28 rounded-2xl border border-slate-200 bg-slate-100 flex flex-col items-center justify-center p-2 text-center text-slate-400">
                    <i className="fas fa-image text-2xl mb-1 text-slate-300"></i>
                    <span className="text-[10px] font-bold">{isAr ? 'معاينة الصورة' : 'Görsel Önizleme'}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Footer Submit Strip */}
          <div className="pt-2 flex items-center justify-between border-t border-slate-200 gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
            >
              {isAr ? 'إغلاق' : 'Kapat'}
            </button>

            <button
              type="submit"
              disabled={isSubmitting || isUploadingImage}
              className="px-6 py-3 rounded-2xl bg-gradient-to-r from-indigo-600 via-indigo-700 to-indigo-800 hover:from-indigo-700 hover:to-indigo-900 text-white text-xs font-black shadow-lg shadow-indigo-600/30 transition cursor-pointer flex items-center gap-2 disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <i className="fas fa-spinner fa-spin text-sm"></i>
                  <span>{isAr ? 'جاري الحفظ والتجهيز...' : 'Kaydediliyor...'}</span>
                </>
              ) : (
                <>
                  <i className="fas fa-paper-plane text-sm"></i>
                  <span>{isAr ? 'حفظ المنتج وإعداده لتحليل الذكاء الاصطناعي (AI) 🚀' : 'Ürünü Kaydet ve YZ Analizine Hazırla 🚀'}</span>
                </>
              )}
            </button>
          </div>

        </form>
      </div>
    </div>
  );
};

export default SimplifiedContentManagerModal;
