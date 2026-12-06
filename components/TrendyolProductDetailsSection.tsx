import React, { useState } from 'react';
import { Product, Lang, User, CartItem } from '../types';
import { TrendyolProductCarousel } from './TrendyolProductCarousel';
import { CuratedBundlesSection } from './CuratedBundlesSection';
import { PRODUCTS_DB } from '../constants';
import { formatUnitsLtr } from '../translations';
import { getLocalizedProductDescriptions } from '../utils/productSpecs';
import { submitReviewReport, ReviewReportReason } from '../firebaseService';

interface TrendyolProductDetailsSectionProps {
  product: Product;
  selectedVariant?: any;
  lang: Lang;
  productExtraDetails: any;
  productConceptBreakdown: any;
  technicalSpecifications: string[];
  fileInstructions?: string[];
  displayMaterial?: string;
  displayEbat?: string;
  displayProductionDuration?: string;
  resolvedDesc?: string;
  ratingData: any;
  userRating: number;
  setUserRating: (val: number) => void;
  userComment: string;
  setUserComment: (val: string) => void;
  userName: string;
  setUserName: (val: string) => void;
  currentUser?: User | null;
  ratingSuccess: boolean;
  handleSubmitReview: (e: React.FormEvent) => void;
  onOpenAskManager: () => void;
  onOpenSafetyModal: () => void;
  onOpenFeedbackModal: () => void;
  similarProducts: Product[];
  inspiredProducts: Product[];
  shoppersAlsoViewedProducts: Product[];
  onOpenProductModal: (p: Product) => void;
  addToCart?: (item: CartItem) => void;
  toggleFavorite?: (id: string) => void;
  favorites?: string[];
  onCouponClaimed?: (msg: string) => void;
  isAdminUser?: boolean;
  isAdminEditMode?: boolean;
  updateLiveField?: (field: keyof Product, val: any) => void;
  onAiEnhanceField?: (fieldKey: string, currentVal?: string) => void;
  aiLoadingField?: string | null;
  openReviewFormSignal?: number;
}

export const TrendyolProductDetailsSection: React.FC<TrendyolProductDetailsSectionProps> = ({
  product,
  selectedVariant,
  lang,
  productExtraDetails,
  productConceptBreakdown,
  technicalSpecifications,
  fileInstructions,
  displayMaterial,
  displayEbat,
  displayProductionDuration,
  resolvedDesc,
  ratingData,
  userRating,
  setUserRating,
  userComment,
  setUserComment,
  userName,
  setUserName,
  currentUser,
  ratingSuccess,
  handleSubmitReview,
  onOpenAskManager,
  onOpenSafetyModal,
  onOpenFeedbackModal,
  similarProducts,
  inspiredProducts,
  shoppersAlsoViewedProducts,
  onOpenProductModal,
  addToCart,
  toggleFavorite,
  favorites = [],
  onCouponClaimed,
  isAdminUser,
  isAdminEditMode,
  updateLiveField,
  onAiEnhanceField,
  aiLoadingField,
  openReviewFormSignal,
}) => {
  const isAr = lang === 'ar';
  const [isReviewFormOpen, setIsReviewFormOpen] = useState(false);

  React.useEffect(() => {
    if (openReviewFormSignal && openReviewFormSignal > 0) {
      setIsReviewFormOpen(true);
    }
  }, [openReviewFormSignal]);
  const [reportingReviewKey, setReportingReviewKey] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState<ReviewReportReason>('offensive');
  const [reportDetails, setReportDetails] = useState('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);
  const [reportedReviewKeys, setReportedReviewKeys] = useState<string[]>([]);
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);
  const [blockedReviewers, setBlockedReviewers] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('alaa_blocked_reviewers');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const handleBlockReviewer = (reviewerKey: string) => {
    const clean = reviewerKey.trim().toLowerCase();
    if (!clean) return;
    setBlockedReviewers((prev) => {
      if (prev.includes(clean)) return prev;
      const next = [...prev, clean];
      try { localStorage.setItem('alaa_blocked_reviewers', JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const handleClearBlockedReviewers = () => {
    setBlockedReviewers([]);
    try { localStorage.removeItem('alaa_blocked_reviewers'); } catch {}
  };

  const handleSendReviewReport = async (rev: any, key: string) => {
    setIsSubmittingReport(true);
    setReportFeedback(null);
    try {
      await submitReviewReport({
        reviewId: String(rev.id || `${product.id}_${key}`),
        productId: product.id,
        reviewerName: rev.name || '',
        reviewSnippet: rev.comment || '',
        reason: reportReason,
        details: reportDetails,
      });
      setReportedReviewKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
      setReportingReviewKey(null);
      setReportDetails('');
      setReportFeedback(
        isAr
          ? 'تم استلام بلاغك بنجاح، وسيقوم فريق الإشراف بمراجعته.'
          : 'Bildiriminiz alındı. Moderasyon ekibimiz en kısa sürede inceleyecektir.'
      );
    } catch (err: any) {
      setReportFeedback(
        err?.message === 'RATE_LIMITED'
          ? (isAr ? 'تم إرسال عدة بلاغات مؤخراً. يرجى المحاولة لاحقاً.' : 'Çok fazla bildirim gönderildi. Lütfen daha sonra tekrar deneyin.')
          : (isAr ? 'تعذّر إرسال البلاغ حالياً. حاول مرة أخرى.' : 'Bildirim şu anda gönderilemedi. Lütfen tekrar deneyin.')
      );
    } finally {
      setIsSubmittingReport(false);
    }
  };
  const isDigital = product.catId === 999;
  const hasArabicRegex = /[\u0600-\u06FF]/;

  const localizedDescs = getLocalizedProductDescriptions(product, selectedVariant, lang);

  const rawSpecs = Array.isArray(product.specifications)
    ? product.specifications.join('\n')
    : (product.specifications || '');
  const parsedSpecs = rawSpecs
    .split(/\r?\n|•/)
    .map((s) => formatUnitsLtr(s.replace(/^[-*▪▫•\s]+/, '').trim()))
    .filter((s) => Boolean(s) && (isAr || !hasArabicRegex.test(s)));
  const specItems = (parsedSpecs.length > 0 ? parsedSpecs : (technicalSpecifications || [])).map(formatUnitsLtr);

  const rawFileInst = Array.isArray(product.fileInstructions)
    ? product.fileInstructions.join('\n')
    : (product.fileInstructions || '');
  const parsedFileInst = rawFileInst
    .split(/\r?\n|•/)
    .map((s) => formatUnitsLtr(s.replace(/^[-*▪▫•\s]+/, '').trim()))
    .filter((s) => Boolean(s) && (isAr || !hasArabicRegex.test(s)));
  const fileInstItems = (parsedFileInst.length > 0 ? parsedFileInst : (fileInstructions || [])).map(formatUnitsLtr);

  const rawShippingStr = (Array.isArray(product.shippingInfo) ? product.shippingInfo.join('\n') : (product.shippingInfo || '')).trim();
  const validRawShipping = rawShippingStr && (isAr || !hasArabicRegex.test(rawShippingStr)) ? rawShippingStr : '';

  const shippingText = formatUnitsLtr(
    validRawShipping || (
      isAr
        ? `يتم الإنتاج والتجهيز خلال ${displayProductionDuration || '2 إلى 3 أيام عمل'} بعد اعتماد التصميم، مع تغليف محكم في كراتين متينة لضمان وصول المطبوعات بأمان.`
        : `Tasarım onayından sonra ${displayProductionDuration || '2 - 3 İş Günü'} içinde yüksek kalite kontrol standartlarıyla üretilir; darbe ve nem korumalı özel kolilerde tüm Türkiye'ye (Aras, MNG, Yurtiçi Kargo) takip kodlu olarak gönderilir.`
    )
  );

  return (
    <div className="space-y-5 mt-8">

      {/* 🌟 1. وصف المنتج (Product Written Description) */}
      <div id="product-description-section" className="scroll-mt-36 bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-6 shadow-xs text-start space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2 flex-wrap gap-2">
          <h3 className="text-base sm:text-lg font-black text-slate-900">
            {isAr ? 'وصف المنتج' : 'Ürün Açıklaması'}
          </h3>

          {/* AI Auto-Generate/Refine Description Button (Matches Active Site Language) */}
          {isAdminUser && isAdminEditMode && onAiEnhanceField && (
            <div className="flex items-center gap-2 flex-wrap">
              {isAr ? (
                <button
                  type="button"
                  onClick={() => onAiEnhanceField('expandedDescAr', product.expandedDescAr || product.descAr)}
                  disabled={aiLoadingField === 'expandedDescAr'}
                  className="px-3 py-1.5 bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-700 hover:to-indigo-700 text-white font-black text-xs rounded-xl flex items-center gap-1.5 shadow-2xs transition cursor-pointer disabled:opacity-50"
                >
                  {aiLoadingField === 'expandedDescAr' ? (
                    <>
                      <i className="fas fa-spinner fa-spin text-xs"></i>
                      <span>جاري التوليد بالذكاء الاصطناعي...</span>
                    </>
                  ) : (
                    <>
                      <i className="fas fa-wand-magic-sparkles text-amber-300 text-xs"></i>
                      <span>✨ AI توليد/تحسين الوصف</span>
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onAiEnhanceField('expandedDescTr', product.expandedDescTr || product.descTr)}
                  disabled={aiLoadingField === 'expandedDescTr'}
                  className="px-3 py-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black text-xs rounded-xl flex items-center gap-1.5 shadow-2xs transition cursor-pointer disabled:opacity-50"
                >
                  {aiLoadingField === 'expandedDescTr' ? (
                    <>
                      <i className="fas fa-spinner fa-spin text-xs"></i>
                      <span>Türkçe Üretiliyor...</span>
                    </>
                  ) : (
                    <>
                      <i className="fas fa-language text-emerald-200 text-xs"></i>
                      <span>✨ AI Türkçe Açıklama</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </div>

        {/* 👑 Admin Inline Product Description Live Editor (Single Box for Active Language) */}
        {isAdminUser && isAdminEditMode && updateLiveField && (
          <div className="bg-indigo-50/90 border-2 border-indigo-200 rounded-2xl p-4 space-y-3 animate-fade-in">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-indigo-950 flex items-center gap-1.5">
                <i className="fas fa-pen-fancy text-indigo-600 text-xs"></i>
                <span>{isAr ? 'تعديل مباشر لوصف المنتج:' : 'Ürün Açıklaması Canlı Düzenleme:'}</span>
              </span>
            </div>
            {isAr ? (
              <div>
                <textarea
                  rows={4}
                  value={product.expandedDescAr || product.descAr || ''}
                  onChange={(e) => {
                    updateLiveField('expandedDescAr', e.target.value);
                    updateLiveField('descAr', e.target.value);
                  }}
                  placeholder="اكتب الوصف التفصيلي للمنتج..."
                  className="w-full bg-white border border-slate-300 rounded-xl p-3 text-xs text-slate-900 leading-relaxed font-medium"
                />
              </div>
            ) : (
              <div>
                <textarea
                  rows={4}
                  value={product.expandedDescTr || product.descTr || ''}
                  onChange={(e) => {
                    updateLiveField('expandedDescTr', e.target.value);
                    updateLiveField('descTr', e.target.value);
                  }}
                  placeholder="Türkçe detaylı ürün açıklaması..."
                  className="w-full bg-white border border-slate-300 rounded-xl p-3 text-xs text-slate-900 leading-relaxed font-medium"
                />
              </div>
            )}
          </div>
        )}

        {/* Clean Product Written Description Container */}
        <div className="border border-slate-200 rounded-2xl p-4 sm:p-5 bg-slate-50/50 space-y-3 leading-relaxed text-xs sm:text-sm text-slate-700 font-medium">
          <p className="font-black text-slate-900 text-sm whitespace-pre-line">
            {localizedDescs.shortDesc || resolvedDesc || (isAr ? product.nameAr : product.nameTr)}
          </p>

          {localizedDescs.expandedDesc && (
            <p className="text-slate-600 whitespace-pre-line leading-relaxed">
              {localizedDescs.expandedDesc}
            </p>
          )}
        </div>
      </div>

      {/* 👑 Admin Inline Technical Specifications Editor */}
      {isAdminUser && isAdminEditMode && updateLiveField && (
        <div className="bg-amber-50/90 border-2 border-amber-200 rounded-2xl p-4 space-y-3 animate-fade-in text-start">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-xs font-black text-amber-950 flex items-center gap-1.5">
              <i className="fas fa-pen text-amber-600 text-xs"></i>
              <span>{isAr ? 'تعديل المواصفات الفنية وتجهيز الملفات والشحن:' : 'Teknik Özellikler Canlı Düzenleme:'}</span>
            </span>
            <div className="flex items-center gap-2">
              {onAiEnhanceField && (
                <button
                  type="button"
                  onClick={() => onAiEnhanceField('allTechnicalSpecs', rawSpecs)}
                  disabled={aiLoadingField === 'allTechnicalSpecs'}
                  className="px-3 py-1.5 bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 text-white font-black text-xs rounded-xl flex items-center gap-1.5 shadow-xs hover:shadow-md transition cursor-pointer disabled:opacity-50"
                >
                  {aiLoadingField === 'allTechnicalSpecs' ? (
                    <>
                      <i className="fas fa-spinner fa-spin text-xs"></i>
                      <span>{isAr ? 'جاري توليد كافة المواصفات...' : 'Teknik Özellikler Üretiliyor...'}</span>
                    </>
                  ) : (
                    <>
                      <i className="fas fa-wand-magic-sparkles text-amber-300 text-xs"></i>
                      <span>{isAr ? '✨ AI توليد كافة المواصفات الفنية' : '✨ AI Tüm Teknik Özellikleri Üret'}</span>
                    </>
                  )}
                </button>
              )}
              <span className="text-[10px] text-slate-500 font-mono font-bold">
                SKU: {selectedVariant?.sku || product.sku || '-'}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[10px] font-bold text-slate-700 mb-1">{isAr ? 'المواصفات الفنية الخاصة بالمنتج:' : 'Teknik Özellikler:'}</label>
              <textarea
                rows={3}
                value={product.specifications || ''}
                onChange={(e) => updateLiveField('specifications', e.target.value)}
                placeholder={isAr ? '• كل ميزة في سطر...' : 'Teknik özellikler...'}
                className="w-full bg-white border border-slate-300 rounded-xl p-2 text-xs text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-700 mb-1">{isAr ? 'دليل وقواعد تجهيز الملفات للطباعة:' : 'Baskı Dosyası Talimatları:'}</label>
              <textarea
                rows={3}
                value={product.fileInstructions || ''}
                onChange={(e) => updateLiveField('fileInstructions', e.target.value)}
                placeholder={isAr ? '• نظام ألوان CMYK...' : 'Dosya talimatları...'}
                className="w-full bg-white border border-slate-300 rounded-xl p-2 text-xs text-slate-800"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-700 mb-1">{isAr ? 'معلومات الإنتاج والشحن:' : 'Üretim ve Kargo Bilgileri:'}</label>
              <textarea
                rows={3}
                value={product.shippingInfo || ''}
                onChange={(e) => updateLiveField('shippingInfo', e.target.value)}
                placeholder={isAr ? 'يتم الإنتاج والتجهيز خلال...' : 'Üretim ve kargo...'}
                className="w-full bg-white border border-slate-300 rounded-xl p-2 text-xs text-slate-800"
              />
            </div>
          </div>
        </div>
      )}

      {/* 🌟 2. المواصفات الفنية الخاصة بالمنتج: */}
      {(!isDigital || product.specifications) && specItems.length > 0 && (
        <div id="product-details-section" className="scroll-mt-36 bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-6 shadow-xs text-start space-y-3">
          <h3 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-2.5">
            <span>📋</span>
            <span>{isAr ? 'المواصفات الفنية الخاصة بالمنتج:' : 'Ürüne Özel Teknik Özellikler:'}</span>
          </h3>
          <div className="bg-slate-50/70 border border-slate-200/60 rounded-xl p-4">
            <ul className="space-y-2.5 text-xs sm:text-sm text-slate-700 font-medium leading-relaxed">
              {specItems.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0 mt-2"></span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* 🌟 3. دليل وقواعد تجهيز الملفات للطباعة */}
      {(!isDigital || product.fileInstructions) && fileInstItems.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-6 shadow-xs text-start space-y-3">
          <h3 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-2.5">
            <span>💡</span>
            <span>{isAr ? 'دليل وقواعد تجهيز الملفات للطباعة' : 'Baskı Dosyası Hazırlık Rehberi ve Kuralları'}</span>
          </h3>
          <div className="bg-slate-50/70 border border-slate-200/60 rounded-xl p-4">
            <ul className="space-y-2.5 text-xs sm:text-sm text-slate-600 font-medium leading-relaxed">
              {fileInstItems.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-700 shrink-0 mt-2"></span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* 🌟 4. معلومات الإنتاج والشحن: */}
      {(!isDigital || product.shippingInfo) && shippingText && (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-6 shadow-xs text-start space-y-3">
          <h3 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-2.5">
            <span>🚚</span>
            <span>{isAr ? 'معلومات الإنتاج والشحن:' : 'Üretim ve Kargo Bilgileri:'}</span>
          </h3>
          <div className="bg-slate-50/70 border border-slate-200/60 rounded-xl p-4 text-xs sm:text-sm text-slate-600 font-medium leading-relaxed whitespace-pre-line">
            {shippingText}
          </div>
        </div>
      )}

      {/* 🌟 5. أسئلة وأجوبة عن المنتج (Q&A) */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-6 shadow-xs text-start space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
            <span>{isAr ? 'أسئلة وأجوبة عن المنتج' : 'Ürün Soru ve Cevapları'}</span>
          </h3>
          <button
            type="button"
            onClick={onOpenAskManager}
            className="text-xs font-bold text-blue-600 hover:text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-xl border border-blue-200 transition cursor-pointer"
          >
            <i className="fas fa-question-circle me-1"></i>
            <span>{isAr ? 'اسأل البائع' : 'Satıcıya Soru Sor'}</span>
          </button>
        </div>

        {/* Question & Answer Card */}
        <div className="space-y-3">
          <div className="bg-slate-50/80 border border-slate-200/80 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-extrabold text-slate-800">
                {formatUnitsLtr(
                  isAr 
                    ? `استفسار عن مقاسات وخامات المنتج: ${product.nameAr} - آلية التطبيق والتثبيت؟` 
                    : `${product.nameTr} Ebat ve Montaj Sorusu`
                )}
              </span>
            </div>

            {/* Seller Answer Box with Verified Badge */}
            <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-black text-slate-900">
                <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-[10px]">
                  ✓
                </span>
                <span>{isAr ? 'إجابة من فريق علاء ريكلام Alâ Reklam:' : 'Satıcı Yanıtı (Alâ Reklam):'}</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed font-medium">
                {isAr 
                  ? 'يجب أن ترسل لنا نموذج المنتج أو صورة مماثلة وصورة وقياسات المكان الذي سيتم تطبيق المنتج عليه وإذا كان هناك ملف العمل الرسومي وسيقوم فريقنا بمطابقتها قبل التصنيع.' 
                  : 'Lütfen ürün modelini, uygulanacak alanın ölçülerini ve varsa vektörel logonuzu bize iletiniz; üretim öncesi onayınıza sunulacaktır.'}
              </p>
            </div>
          </div>
        </div>

        {/* Action Button: عرض جميع الأسئلة > */}
        <div className="text-center pt-1">
          <button
            type="button"
            onClick={onOpenAskManager}
            className="text-xs font-bold text-slate-600 hover:text-orange-600 flex items-center justify-center gap-1.5 mx-auto transition cursor-pointer"
          >
            <span>{isAr ? 'عرض جميع الأسئلة' : 'Tüm Soruları Gör'}</span>
            <i className={`fas fa-chevron-${isAr ? 'left' : 'right'} text-[10px]`}></i>
          </button>
        </div>
      </div>

      {/* 🌟 6. تعليقات المنتج (Product Reviews) */}
      <div id="product-reviews-section" className="scroll-mt-36 bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-6 shadow-xs text-start space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <h3 className="text-base sm:text-lg font-black text-slate-900">
              {isAr ? 'تعليقات المنتج' : 'Ürün Değerlendirmeleri'}
            </h3>
            <span className="text-xs text-slate-400 font-bold font-mono">({ratingData?.count || 0})</span>
          </div>
          <button
            type="button"
            onClick={() => setIsReviewFormOpen(!isReviewFormOpen)}
            className="text-xs font-bold text-orange-600 hover:text-orange-700 bg-orange-50 hover:bg-orange-100 px-3 py-1.5 rounded-xl border border-orange-200 transition cursor-pointer"
          >
            <i className="fas fa-edit me-1"></i>
            <span>{isAr ? 'أضف تقييمك للمنتج' : 'Yorum Yap'}</span>
          </button>
        </div>

        {reportFeedback && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2">
            <span>{reportFeedback}</span>
            <button
              type="button"
              onClick={() => setReportFeedback(null)}
              className="text-emerald-600 hover:text-emerald-900 cursor-pointer"
              aria-label={isAr ? 'إغلاق' : 'Kapat'}
            >
              <i className="fas fa-times text-xs"></i>
            </button>
          </div>
        )}

        {blockedReviewers.length > 0 && (
          <div className="bg-slate-50 border border-slate-200 text-slate-600 text-[11px] font-semibold px-3 py-2 rounded-xl flex items-center justify-between gap-2">
            <span>
              {isAr
                ? `تم إخفاء تعليقات (${blockedReviewers.length}) مستخدم محجوب لديك.`
                : `Engellediğiniz (${blockedReviewers.length}) kullanıcının yorumları gizlendi.`}
            </span>
            <button
              type="button"
              onClick={handleClearBlockedReviewers}
              className="text-orange-600 hover:text-orange-700 font-bold underline cursor-pointer shrink-0"
            >
              {isAr ? 'إظهار الكل' : 'Tümünü Göster'}
            </button>
          </div>
        )}

        {/* Empty state when no reviews */}
        {(!ratingData?.reviews || ratingData.reviews.length === 0) ? (
          <div className="py-6 text-center space-y-1.5 bg-slate-50/70 rounded-xl border border-slate-100">
            <p className="text-xs sm:text-sm font-black text-slate-700 flex items-center justify-center gap-1.5">
              <span className="text-amber-400 text-base">⭐</span>
              <span>{isAr ? 'لا توجد أي تعليقات حتى الآن.' : 'Henüz hiç yorum yapılmamış.'}</span>
            </p>
            <p className="text-[11px] text-slate-400 font-medium">
              {isAr ? 'كن أول من يقيّم هذا المنتج ويشارك تجربته الموثوقة مع المشترين!' : 'Bu ürünü ilk değerlendiren siz olun!'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {ratingData.reviews
              .filter((rev: any) => {
                const authorKey = String(rev.userId || rev.name || '').trim().toLowerCase();
                return !authorKey || !blockedReviewers.includes(authorKey);
              })
              .map((rev: any, index: number) => {
                const reviewKey = String(rev.id || index);
                const authorKey = String(rev.userId || rev.name || '').trim().toLowerCase();
                const isAlreadyReported = reportedReviewKeys.includes(reviewKey);
                const isReportingThis = reportingReviewKey === reviewKey;

                return (
                  <div key={reviewKey} className="bg-slate-50 border border-slate-100 rounded-xl p-3.5 space-y-2 text-start">
                    <div className="flex justify-between items-center gap-2 flex-wrap">
                      <span className="font-extrabold text-slate-800 text-xs flex items-center gap-1">
                        <i className="far fa-user text-[10px] text-slate-400"></i>
                        {rev.name}
                      </span>
                      <div className="flex items-center gap-2.5">
                        <div className="flex text-amber-400 text-[10px] gap-0.5">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <i key={s} className={`${rev.rating >= s ? 'fas' : 'far'} fa-star`}></i>
                          ))}
                        </div>
                        <div className="flex items-center gap-1.5 border-s border-slate-200 ps-2">
                          <button
                            type="button"
                            disabled={isAlreadyReported}
                            onClick={() => {
                              setReportingReviewKey(isReportingThis ? null : reviewKey);
                              setReportReason('offensive');
                              setReportDetails('');
                            }}
                            className="text-[10px] font-bold text-slate-400 hover:text-rose-600 disabled:text-emerald-600 transition cursor-pointer inline-flex items-center gap-1"
                            title={isAr ? 'إبلاغ عن تعليق مخالف' : 'Uygunsuz yorumu bildir'}
                          >
                            <i className={`fas ${isAlreadyReported ? 'fa-check' : 'fa-flag'} text-[9px]`}></i>
                            <span>
                              {isAlreadyReported
                                ? (isAr ? 'تم الإبلاغ' : 'Bildirildi')
                                : (isAr ? 'إبلاغ' : 'Bildir')}
                            </span>
                          </button>
                          {authorKey && (
                            <button
                              type="button"
                              onClick={() => handleBlockReviewer(authorKey)}
                              className="text-[10px] font-bold text-slate-400 hover:text-slate-700 transition cursor-pointer inline-flex items-center gap-1"
                              title={isAr ? 'إخفاء تعليقات هذا المستخدم' : 'Bu kullanıcının yorumlarını gizle'}
                            >
                              <i className="fas fa-eye-slash text-[9px]"></i>
                              <span>{isAr ? 'حجب' : 'Gizle'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    {rev.comment && <p className="text-xs text-slate-600 leading-relaxed">{rev.comment}</p>}
                    {rev.image?.trim() && (
                      <div className="mt-2">
                        <img 
                          src={rev.image.trim()} 
                          alt="Customer review photo" 
                          className="w-16 h-16 rounded-lg object-cover border border-slate-200" 
                          loading="lazy" 
                          referrerPolicy="no-referrer"
                         decoding="async" width={64} height={64}/>
                      </div>
                    )}

                    {/* Inline Report Reason Form */}
                    {isReportingThis && (
                      <div className="mt-2 pt-2.5 border-t border-slate-200/80 space-y-2 animate-fade-in">
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              { id: 'offensive', ar: 'محتوى مسيء', tr: 'Hakaret / Küfür' },
                              { id: 'spam', ar: 'إعلان أو سبام', tr: 'Spam / Reklam' },
                              { id: 'misleading', ar: 'معلومات مضللة', tr: 'Yanıltıcı Bilgi' },
                              { id: 'inappropriate', ar: 'محتوى غير لائق', tr: 'Uygunsuz İçerik' },
                              { id: 'other', ar: 'سبب آخر', tr: 'Diğer' },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setReportReason(opt.id)}
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer ${
                                reportReason === opt.id
                                  ? 'bg-rose-600 text-white border-rose-600'
                                  : 'bg-white text-slate-600 border-slate-200 hover:border-rose-300'
                              }`}
                            >
                              {isAr ? opt.ar : opt.tr}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          maxLength={300}
                          value={reportDetails}
                          onChange={(e) => setReportDetails(e.target.value)}
                          placeholder={isAr ? 'ملاحظة إضافية (اختياري)...' : 'Ek açıklama (isteğe bağlı)...'}
                          className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] outline-none focus:border-rose-400"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setReportingReviewKey(null)}
                            className="px-2.5 py-1 rounded-lg bg-slate-200/70 text-slate-600 text-[10px] font-bold cursor-pointer"
                          >
                            {isAr ? 'إلغاء' : 'İptal'}
                          </button>
                          <button
                            type="button"
                            disabled={isSubmittingReport}
                            onClick={() => handleSendReviewReport(rev, reviewKey)}
                            className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-[10px] font-black cursor-pointer"
                          >
                            {isSubmittingReport
                              ? (isAr ? 'جارٍ الإرسال...' : 'Gönderiliyor...')
                              : (isAr ? 'إرسال البلاغ' : 'Bildirimi Gönder')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        )}

        {/* Collapsible Review Submission Form */}
        {isReviewFormOpen && (
          <form onSubmit={handleSubmitReview} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3 mt-3 animate-fade-in text-start">
            <h4 className="font-extrabold text-slate-800 text-xs">
              {isAr ? '✍️ اكتب تقييمك وتجربتك مع المنتج:' : '✍️ Ürünü Değerlendirin:'}
            </h4>

            {ratingSuccess && (
              <div className="bg-emerald-50 border border-emerald-200 p-2.5 rounded-xl text-emerald-800 text-xs font-bold">
                🎉 {isAr ? 'شكراً لك! تم حفظ التقييم بنجاح.' : 'Değerlendirmeniz kaydedildi!'}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-600 font-bold mb-1 text-[11px]">
                  {isAr ? 'الاسم:' : 'Adınız:'}
                </label>
                <input
                  type="text"
                  required
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  placeholder={isAr ? 'مثال: علاء الديري' : 'Örn: Alaa'}
                  className="w-full bg-white text-xs rounded-xl border border-slate-200 p-2 outline-none focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-bold mb-1 text-[11px]">
                  {isAr ? 'التقييم بالنجوم:' : 'Puanınız:'}
                </label>
                <div className="flex items-center gap-1.5 pt-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setUserRating(star)}
                      className="text-base cursor-pointer hover:scale-110 transition"
                    >
                      <i className={`${userRating >= star ? 'fas' : 'far'} fa-star text-amber-400`}></i>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-slate-600 font-bold mb-1 text-[11px]">
                {isAr ? 'التعليق والملاحظات:' : 'Yorumunuz:'}
              </label>
              <textarea
                rows={2}
                value={userComment}
                onChange={(e) => setUserComment(e.target.value)}
                placeholder={isAr ? 'رأيك في دقة الخامات والطباعة وسرعة التوصيل...' : 'Ürün kalitesi ve teslimat hakkında görüşleriniz...'}
                className="w-full bg-white text-xs rounded-xl border border-slate-200 p-2 outline-none focus:border-orange-500 resize-none"
              />
            </div>

            <button
              type="submit"
              className="bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-xs px-4 py-2 rounded-xl transition cursor-pointer shadow-xs"
            >
              {isAr ? 'إرسال التقييم' : 'Değerlendirmeyi Gönder'}
            </button>
          </form>
        )}
      </div>

      {/* 🌟 7. المنتجات الأكثر طلباً والمقترحة والمجموعات (Carousels & Curated Bundles) */}
      <div id="section-similar" className="scroll-mt-36">
        <TrendyolProductCarousel
          title={isAr ? 'المنتجات الأكثر طلباً ومنتجات مشابهة' : 'En Çok Tercih Edilen ve Benzer Ürünler'}
          products={similarProducts}
          lang={lang}
          onOpenProductModal={onOpenProductModal}
          addToCart={addToCart}
          toggleFavorite={toggleFavorite}
          favorites={favorites}
        />
      </div>

      <TrendyolProductCarousel
        title={isAr ? 'قطع من وحي اهتماماتك' : 'İlginizi Çekebilecek Ürünler'}
        products={inspiredProducts}
        lang={lang}
        onOpenProductModal={onOpenProductModal}
        addToCart={addToCart}
        toggleFavorite={toggleFavorite}
        favorites={favorites}
      />

      <div id="section-shoppers-viewed" className="scroll-mt-36">
        <TrendyolProductCarousel
          title={isAr ? 'ما شاهده المتسوقون أيضاً' : 'Müşterilerin Baktığı Diğer Ürünler'}
          products={shoppersAlsoViewedProducts}
          lang={lang}
          onOpenProductModal={onOpenProductModal}
          addToCart={addToCart}
          toggleFavorite={toggleFavorite}
          favorites={favorites}
        />
      </div>

      <CuratedBundlesSection
        lang={lang}
        allProducts={PRODUCTS_DB}
        addToCart={addToCart}
        onOpenProductModal={onOpenProductModal}
        className="mt-6"
      />

      {/* 🌟 8. آخر شيء من تحت: ⭐ شارك ملاحظاتك */}
      <div className="text-center pt-4 pb-2">
        <button
          type="button"
          onClick={onOpenFeedbackModal}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-full border border-slate-300 hover:border-orange-500 bg-white hover:bg-orange-50/50 text-slate-800 hover:text-orange-600 text-xs sm:text-sm font-black shadow-xs transition cursor-pointer"
        >
          <span>⭐</span>
          <span>{isAr ? 'شارك ملاحظاتك' : 'Geri Bildirim Paylaş'}</span>
        </button>
      </div>
    </div>
  );
};

