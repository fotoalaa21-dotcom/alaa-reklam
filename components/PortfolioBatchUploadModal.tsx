import React, { useState, useEffect, useRef } from 'react';
import { Lang, PortfolioItem } from '../types';
import { uploadToCloudinary } from '../utils/cloudinary';
import {
  DEFAULT_IMAGE_TRANSFORM,
  PortfolioImageTransform,
  PortfolioRotation,
  getEditorPreviewStyle,
  hasActiveImageTransform,
  normalizeRotation,
  renderTransformedImageToFile,
  suggestTitleFromFilename,
} from '../utils/portfolioImageTransform';
import { PortfolioImageEditorModal } from './PortfolioImageEditorModal';

type PortfolioCategory = PortfolioItem['category'];

interface BatchDraftItem {
  localId: string;
  file: File;
  previewUrl: string;
  titleAr: string;
  category: PortfolioCategory;
  featured: boolean;
  transform: PortfolioImageTransform;
  status: 'pending' | 'uploading' | 'done' | 'error';
}

interface PortfolioBatchUploadModalProps {
  isOpen: boolean;
  lang: Lang;
  existingCount: number;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
  onClose: () => void;
  onPublishBatch: (items: PortfolioItem[]) => Promise<void>;
}

const CATEGORY_OPTIONS: Array<{ id: PortfolioCategory; nameAr: string; nameTr: string }> = [
  { id: 'signage', nameAr: 'لوحات وأرمات', nameTr: 'Tabela & Kutu Harf' },
  { id: 'printing', nameAr: 'مطبوعات تجارية', nameTr: 'Kurumsal Baskı' },
  { id: 'vehicles', nameAr: 'تغليف سيارات', nameTr: 'Araç Giydirme' },
  { id: 'packaging', nameAr: 'علب وأكياس', nameTr: 'Ambalaj & Poşet' },
  { id: 'gifts', nameAr: 'هدايا ودروع', nameTr: 'Plaket & Promosyon' },
  { id: 'other', nameAr: 'معارض وإكسسوارات', nameTr: 'Fuar & Stant' },
];

export const PortfolioBatchUploadModal: React.FC<PortfolioBatchUploadModalProps> = ({
  isOpen,
  lang,
  existingCount,
  showToast,
  onClose,
  onPublishBatch,
}) => {
  const isAr = lang === 'ar';
  const [drafts, setDrafts] = useState<BatchDraftItem[]>([]);
  const [defaultCategory, setDefaultCategory] = useState<PortfolioCategory>('signage');
  const [defaultFeatured, setDefaultFeatured] = useState<boolean>(true);
  const [clientName, setClientName] = useState<string>('');
  const [isPublishing, setIsPublishing] = useState<boolean>(false);
  const [isDragZoneActive, setIsDragZoneActive] = useState<boolean>(false);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const draftsRef = useRef<BatchDraftItem[]>([]);

  useEffect(() => {
    draftsRef.current = drafts;
  }, [drafts]);

  // Clean up object URLs on unmount / close
  useEffect(() => {
    if (!isOpen) {
      draftsRef.current.forEach((d) => URL.revokeObjectURL(d.previewUrl));
      setDrafts([]);
      setEditingDraftId(null);
      setClientName('');
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      draftsRef.current.forEach((d) => URL.revokeObjectURL(d.previewUrl));
    };
  }, []);

  if (!isOpen) return null;

  const appendFiles = (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
      showToast(isAr ? 'اختر ملفات صور صالحة' : 'Lütfen geçerli görsel dosyaları seçin', 'info');
      return;
    }

    setDrafts((prev) => {
      const startIndex = prev.length;
      const newItems: BatchDraftItem[] = files.map((file, idx) => ({
        localId: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${idx}`,
        file,
        previewUrl: URL.createObjectURL(file),
        titleAr: suggestTitleFromFilename(file.name, startIndex + idx),
        category: defaultCategory,
        featured: defaultFeatured,
        transform: { ...DEFAULT_IMAGE_TRANSFORM },
        status: 'pending',
      }));
      return [...prev, ...newItems];
    });
  };

  const handleMoveDraft = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= drafts.length || fromIdx === toIdx) return;
    setDrafts((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  };

  const handleRemoveDraft = (localId: string) => {
    setDrafts((prev) => {
      const target = prev.find((d) => d.localId === localId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((d) => d.localId !== localId);
    });
  };

  const handleQuickRotate = (localId: string, delta: 90 | -90) => {
    setDrafts((prev) =>
      prev.map((d) =>
        d.localId === localId
          ? {
              ...d,
              transform: {
                ...d.transform,
                rotation: normalizeRotation(d.transform.rotation + delta) as PortfolioRotation,
              },
            }
          : d
      )
    );
  };

  const handleQuickFlip = (localId: string, axis: 'x' | 'y') => {
    setDrafts((prev) =>
      prev.map((d) =>
        d.localId === localId
          ? {
              ...d,
              transform: {
                ...d.transform,
                flipX: axis === 'x' ? !d.transform.flipX : d.transform.flipX,
                flipY: axis === 'y' ? !d.transform.flipY : d.transform.flipY,
              },
            }
          : d
      )
    );
  };

  const handleApplyCategoryToAll = (cat: PortfolioCategory) => {
    setDefaultCategory(cat);
    setDrafts((prev) => prev.map((d) => ({ ...d, category: cat })));
  };

  const handlePublishAll = async () => {
    if (drafts.length === 0 || isPublishing) return;
    setIsPublishing(true);

    const uploadedItems: PortfolioItem[] = [];
    const today = new Date().toISOString().split('T')[0];

    try {
      for (let i = 0; i < drafts.length; i++) {
        const draft = drafts[i];
        setDrafts((prev) =>
          prev.map((d) => (d.localId === draft.localId ? { ...d, status: 'uploading' } : d))
        );

        try {
          const fileToUpload = hasActiveImageTransform(draft.transform)
            ? await renderTransformedImageToFile(
                draft.file,
                draft.transform,
                `portfolio_${Date.now()}_${i}`
              )
            : draft.file;

          const url = await uploadToCloudinary(fileToUpload, {
            folder: 'alaa_portfolio',
            filename: `portfolio_${Date.now()}_${i}`,
          });

          const cleanTitle = draft.titleAr.trim() || `${isAr ? 'عمل منفذ' : 'Proje'} #${i + 1}`;
          uploadedItems.push({
            id: `port-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
            titleAr: cleanTitle,
            titleTr: cleanTitle,
            descAr: '',
            descTr: '',
            imageUrl: url,
            category: draft.category,
            tags: [],
            clientName: clientName.trim(),
            featured: draft.featured,
            createdAt: today,
            sortOrder: existingCount + i,
          });

          setDrafts((prev) =>
            prev.map((d) => (d.localId === draft.localId ? { ...d, status: 'done' } : d))
          );
        } catch (err) {
          console.error('Batch item upload failed:', err);
          setDrafts((prev) =>
            prev.map((d) => (d.localId === draft.localId ? { ...d, status: 'error' } : d))
          );
        }
      }

      if (uploadedItems.length > 0) {
        await onPublishBatch(uploadedItems);
        showToast(
          isAr
            ? `تم رفع ونشر ${uploadedItems.length} صورة بالترتيب المحدد بنجاح`
            : `${uploadedItems.length} görsel seçilen sırayla yayınlandı`,
          'success'
        );
        if (uploadedItems.length === drafts.length) {
          onClose();
        }
      } else {
        showToast(isAr ? 'فشل رفع الصور، يرجى المحاولة مجدداً' : 'Görseller yüklenemedi', 'error');
      }
    } finally {
      setIsPublishing(false);
    }
  };

  const editingDraft = drafts.find((d) => d.localId === editingDraftId) || null;

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={() => !isPublishing && onClose()}
    >
      <div
        className="bg-white rounded-3xl max-w-5xl w-full border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh] text-start animate-scale-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 text-amber-600 flex items-center justify-center text-base shrink-0">
              <i className="fas fa-images"></i>
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">
                {isAr ? 'رفع عدة صور وتعديلها وترتيبها دفعة واحدة' : 'Toplu Görsel Yükleme, Düzenleme & Sıralama'}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {isAr
                  ? 'ارفع صور أعمالك، دوّرها أو اقلبها ورتّبها كما تريد قبل النشر في خطوة واحدة'
                  : 'Görselleri yükleyin, döndürün/çevirin ve tek adımda sırasıyla yayınlayın'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isPublishing}
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-200/70 hover:bg-slate-300 text-slate-600 flex items-center justify-center text-xs cursor-pointer disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-5 overflow-y-auto flex-1">
          {/* Shared Defaults Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5">
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-700 block">
                {isAr ? 'التصنيف الافتراضي للكل' : 'Toplu Kategori'}
              </label>
              <div className="relative">
                <select
                  value={defaultCategory}
                  onChange={(e) => handleApplyCategoryToAll(e.target.value as PortfolioCategory)}
                  className="w-full text-xs bg-white border border-slate-200 rounded-xl py-2 ps-3 pe-8 font-bold text-slate-800 focus:outline-hidden focus:border-amber-500 cursor-pointer"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {isAr ? opt.nameAr : opt.nameTr}
                    </option>
                  ))}
                </select>
                <i className="fas fa-chevron-down text-[10px] text-slate-400 absolute end-3 top-1/2 -translate-y-1/2 pointer-events-none"></i>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-700 block">
                {isAr ? 'اسم العميل (اختياري للكل)' : 'Müşteri Adı (Opsiyonel)'}
              </label>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder={isAr ? 'مثال: مطعم السلطان' : 'Örn: Sultan Restoran'}
                className="w-full text-xs bg-white border border-slate-200 rounded-xl py-2 px-3 font-medium text-slate-800 focus:outline-hidden focus:border-amber-500"
              />
            </div>

            <div className="flex items-end">
              <label className="w-full flex items-center gap-2.5 px-3 py-2 bg-amber-50/70 border border-amber-200 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={defaultFeatured}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setDefaultFeatured(checked);
                    setDrafts((prev) => prev.map((d) => ({ ...d, featured: checked })));
                  }}
                  className="w-4 h-4 accent-amber-500"
                />
                <span className="text-xs font-bold text-slate-800">
                  {isAr ? 'تمييز الكل بالرئيسية' : 'Hepsini öne çıkar'}
                </span>
              </label>
            </div>
          </div>

          {/* Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragZoneActive(true);
            }}
            onDragLeave={() => setIsDragZoneActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragZoneActive(false);
              if (e.dataTransfer.files?.length) {
                appendFiles(e.dataTransfer.files);
              }
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-6 text-center transition cursor-pointer ${
              isDragZoneActive
                ? 'border-amber-500 bg-amber-50'
                : 'border-slate-300 hover:border-amber-400 bg-slate-50/60 hover:bg-amber-50/30'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  appendFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
            <div className="flex flex-col items-center gap-2">
              <div className="w-11 h-11 rounded-2xl bg-slate-900 text-amber-400 flex items-center justify-center text-lg shadow-sm">
                <i className="fas fa-cloud-arrow-up"></i>
              </div>
              <p className="text-xs sm:text-sm font-black text-slate-800">
                {isAr
                  ? 'اضغط لاختيار عدة صور أو اسحبها وأفلتها هنا'
                  : 'Birden fazla görsel seçmek için tıklayın veya sürükleyip bırakın'}
              </p>
              <p className="text-[11px] text-slate-500">
                {isAr
                  ? 'يمكنك بعد الإضافة تدوير وقلب كل صورة وترتيبها بالسحب أو بالأسهم قبل النشر'
                  : 'Ekledikten sonra her görseli döndürüp çevirebilir ve sıralayabilirsiniz'}
              </p>
            </div>
          </div>

          {/* Drafts Grid */}
          {drafts.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-slate-800">
                  {isAr
                    ? `الصور الجاهزة للنشر (${drafts.length}) — اسحب الكرت أو استخدم الأسهم للترتيب`
                    : `Yayınlanmaya hazır görseller (${drafts.length})`}
                </span>
                <button
                  type="button"
                  disabled={isPublishing}
                  onClick={() => {
                    drafts.forEach((d) => URL.revokeObjectURL(d.previewUrl));
                    setDrafts([]);
                  }}
                  className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer disabled:opacity-50"
                >
                  {isAr ? 'مسح الكل' : 'Tümünü temizle'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {drafts.map((draft, idx) => (
                  <div
                    key={draft.localId}
                    draggable={!isPublishing}
                    onDragStart={() => setDraggedIdx(idx)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (draggedIdx !== null && draggedIdx !== idx) {
                        setDragOverIdx(idx);
                      }
                    }}
                    onDragLeave={() => setDragOverIdx((prev) => (prev === idx ? null : prev))}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (draggedIdx !== null && draggedIdx !== idx) {
                        handleMoveDraft(draggedIdx, idx);
                      }
                      setDraggedIdx(null);
                      setDragOverIdx(null);
                    }}
                    onDragEnd={() => {
                      setDraggedIdx(null);
                      setDragOverIdx(null);
                    }}
                    className={`rounded-2xl border bg-white overflow-hidden transition shadow-2xs ${
                      dragOverIdx === idx
                        ? 'border-amber-500 ring-2 ring-amber-400/50 scale-[1.01]'
                        : 'border-slate-200'
                    }`}
                  >
                    {/* Preview */}
                    <div className="relative aspect-[4/3] bg-slate-900/5 overflow-hidden">
                      <img
                        src={draft.previewUrl}
                        alt={draft.titleAr}
                        className="w-full h-full object-cover transition-transform duration-200"
                        style={getEditorPreviewStyle(draft.transform)}
                      />

                      {/* Order Number Badge */}
                      <span className="absolute top-2 start-2 px-2 py-0.5 rounded-lg bg-slate-900/85 text-amber-400 text-[11px] font-black font-mono">
                        #{idx + 1}
                      </span>

                      {/* Remove Button */}
                      <button
                        type="button"
                        disabled={isPublishing}
                        onClick={() => handleRemoveDraft(draft.localId)}
                        className="absolute top-2 end-2 w-6 h-6 rounded-full bg-slate-900/80 hover:bg-rose-600 text-white text-[10px] flex items-center justify-center cursor-pointer disabled:opacity-50"
                        title={isAr ? 'حذف' : 'Kaldır'}
                      >
                        ✕
                      </button>

                      {/* Status Overlay */}
                      {draft.status === 'uploading' && (
                        <div className="absolute inset-0 bg-slate-950/60 flex items-center justify-center text-white text-xs font-bold gap-2">
                          <i className="fas fa-spinner fa-spin text-amber-400"></i>
                          <span>{isAr ? 'جاري الرفع...' : 'Yükleniyor...'}</span>
                        </div>
                      )}
                      {draft.status === 'done' && (
                        <div className="absolute inset-0 bg-emerald-900/65 flex items-center justify-center text-white text-xs font-black gap-1.5">
                          <i className="fas fa-check-circle text-emerald-300"></i>
                          <span>{isAr ? 'تم النشر' : 'Yayınlandı'}</span>
                        </div>
                      )}
                      {draft.status === 'error' && (
                        <div className="absolute inset-0 bg-rose-900/70 flex items-center justify-center text-white text-xs font-bold gap-1.5">
                          <i className="fas fa-triangle-exclamation"></i>
                          <span>{isAr ? 'فشل الرفع' : 'Hata'}</span>
                        </div>
                      )}
                    </div>

                    {/* Quick Edit & Reorder Toolbar */}
                    <div className="px-2.5 py-2 bg-slate-50 border-y border-slate-100 flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isPublishing}
                          onClick={() => handleQuickRotate(draft.localId, -90)}
                          className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:border-amber-400 text-slate-700 text-[11px] flex items-center justify-center cursor-pointer disabled:opacity-40"
                          title={isAr ? 'تدوير يسار' : 'Sola Döndür'}
                        >
                          <i className="fas fa-rotate-left"></i>
                        </button>
                        <button
                          type="button"
                          disabled={isPublishing}
                          onClick={() => handleQuickRotate(draft.localId, 90)}
                          className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:border-amber-400 text-slate-700 text-[11px] flex items-center justify-center cursor-pointer disabled:opacity-40"
                          title={isAr ? 'تدوير يمين' : 'Sağa Döndür'}
                        >
                          <i className="fas fa-rotate-right"></i>
                        </button>
                        <button
                          type="button"
                          disabled={isPublishing}
                          onClick={() => handleQuickFlip(draft.localId, 'x')}
                          className={`w-7 h-7 rounded-lg border text-[11px] flex items-center justify-center cursor-pointer disabled:opacity-40 ${
                            draft.transform.flipX
                              ? 'bg-amber-500 text-slate-950 border-amber-500'
                              : 'bg-white border-slate-200 hover:border-amber-400 text-slate-700'
                          }`}
                          title={isAr ? 'قلب أفقي' : 'Yatay Çevir'}
                        >
                          <i className="fas fa-arrows-left-right"></i>
                        </button>
                        <button
                          type="button"
                          disabled={isPublishing}
                          onClick={() => setEditingDraftId(draft.localId)}
                          className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:border-amber-400 text-amber-600 text-[11px] flex items-center justify-center cursor-pointer disabled:opacity-40"
                          title={isAr ? 'محرر القص والإضاءة' : 'Kırp ve Düzenle'}
                        >
                          <i className="fas fa-crop-simple"></i>
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isPublishing || idx === 0}
                          onClick={() => handleMoveDraft(idx, idx - 1)}
                          className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:border-slate-400 text-slate-700 text-[10px] flex items-center justify-center cursor-pointer disabled:opacity-30"
                          title={isAr ? 'تقديم' : 'Öne Al'}
                        >
                          <i className={`fas ${isAr ? 'fa-chevron-right' : 'fa-chevron-left'}`}></i>
                        </button>
                        <button
                          type="button"
                          disabled={isPublishing || idx === drafts.length - 1}
                          onClick={() => handleMoveDraft(idx, idx + 1)}
                          className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:border-slate-400 text-slate-700 text-[10px] flex items-center justify-center cursor-pointer disabled:opacity-30"
                          title={isAr ? 'تأخير' : 'Geriye Al'}
                        >
                          <i className={`fas ${isAr ? 'fa-chevron-left' : 'fa-chevron-right'}`}></i>
                        </button>
                      </div>
                    </div>

                    {/* Title input */}
                    <div className="p-2.5">
                      <input
                        type="text"
                        disabled={isPublishing}
                        value={draft.titleAr}
                        onChange={(e) =>
                          setDrafts((prev) =>
                            prev.map((d) =>
                              d.localId === draft.localId ? { ...d, titleAr: e.target.value } : d
                            )
                          )
                        }
                        placeholder={isAr ? 'عنوان مختصر للعمل...' : 'Kısa başlık...'}
                        className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-medium text-slate-800 focus:outline-hidden focus:border-amber-500"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] font-bold text-slate-500">
            {drafts.length > 0
              ? isAr
                ? `${drafts.length} صورة جاهزة للنشر بنفس الترتيب الظاهر أعلاه`
                : `${drafts.length} görsel yukarıdaki sırayla yüklenecek`
              : isAr
              ? 'اختر صورة واحدة أو أكثر للبدء'
              : 'Başlamak için bir veya daha fazla görsel seçin'}
          </span>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={isPublishing}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition cursor-pointer disabled:opacity-50"
            >
              {isAr ? 'إغلاق' : 'Kapat'}
            </button>

            <button
              type="button"
              disabled={drafts.length === 0 || isPublishing}
              onClick={handlePublishAll}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-50"
            >
              {isPublishing ? (
                <>
                  <i className="fas fa-spinner fa-spin"></i>
                  <span>{isAr ? 'جاري رفع ونشر الصور...' : 'Yükleniyor...'}</span>
                </>
              ) : (
                <>
                  <i className="fas fa-upload"></i>
                  <span>
                    {isAr
                      ? `نشر الكل بالترتيب (${drafts.length})`
                      : `Tümünü Sırayla Yayınla (${drafts.length})`}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Nested Quick Image Editor for any draft photo */}
      {editingDraft && (
        <PortfolioImageEditorModal
          isOpen={true}
          lang={lang}
          imageSource={editingDraft.file}
          title={editingDraft.titleAr}
          initialTransform={editingDraft.transform}
          onClose={() => setEditingDraftId(null)}
          onApply={(result) => {
            setDrafts((prev) =>
              prev.map((d) => {
                if (d.localId !== editingDraft.localId) return d;
                if (result.file) {
                  URL.revokeObjectURL(d.previewUrl);
                  return {
                    ...d,
                    file: result.file,
                    previewUrl: URL.createObjectURL(result.file),
                    transform: { ...DEFAULT_IMAGE_TRANSFORM },
                  };
                }
                return { ...d, transform: result.transform };
              })
            );
            setEditingDraftId(null);
          }}
        />
      )}
    </div>
  );
};
