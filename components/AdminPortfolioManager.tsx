import React, { useState, useEffect } from 'react';
import { Lang, PortfolioItem } from '../types';
import { requestConfirm } from '../utils/actionPopup';
import {
  listenToPortfolio,
  DEFAULT_PORTFOLIO_ITEMS,
  sortPortfolioItems
} from '../firebaseService';
import {
  savePortfolioItemToFirestore,
  deletePortfolioItemFromFirestore,
  savePortfolioOrderToFirestore
} from '../adminFirebaseService';
import { uploadToCloudinary } from '../utils/cloudinary';
import { authFetch } from '../utils/authFetch';
import { getSafeImageSrc } from '../utils/productImageHelper';
import {
  DEFAULT_IMAGE_TRANSFORM,
  getPortfolioImageTransformStyle
} from '../utils/portfolioImageTransform';
import {
  PortfolioImageEditorModal,
  PortfolioImageEditorResult
} from './PortfolioImageEditorModal';
import { PortfolioBatchUploadModal } from './PortfolioBatchUploadModal';

interface AdminPortfolioManagerProps {
  lang: Lang;
  showToast: (msg: string, type?: 'success' | 'info' | 'error') => void;
  setPage?: (page: string) => void;
}

export const AdminPortfolioManager: React.FC<AdminPortfolioManagerProps> = ({
  lang,
  showToast,
  setPage
}) => {
  const isAr = lang === 'ar';

  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [filterFeaturedOnly, setFilterFeaturedOnly] = useState<boolean>(false);

  // Modal & Form states
  const [showModal, setShowModal] = useState<boolean>(false);
  const [editingItem, setEditingItem] = useState<PortfolioItem | null>(null);
  const [previewModalItem, setPreviewModalItem] = useState<PortfolioItem | null>(null);

  const [titleAr, setTitleAr] = useState<string>('');
  const [titleTr, setTitleTr] = useState<string>('');
  const [descAr, setDescAr] = useState<string>('');
  const [descTr, setDescTr] = useState<string>('');
  const [imageUrl, setImageUrl] = useState<string>('');
  const [category, setCategory] = useState<'signage' | 'printing' | 'vehicles' | 'gifts' | 'packaging' | 'other'>('signage');
  const [tagsStr, setTagsStr] = useState<string>('');
  const [clientName, setClientName] = useState<string>('');
  const [featured, setFeatured] = useState<boolean>(false);

  // Uploading state
  const [isUploadingImage, setIsUploadingImage] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // AI Portfolio Writer State
  const [aiBrief, setAiBrief] = useState<string>('');
  const [aiImageBase64, setAiImageBase64] = useState<string>('');
  const [aiImageMimeType, setAiImageMimeType] = useState<string>('');
  const [isGeneratingAI, setIsGeneratingAI] = useState<boolean>(false);
  const [aiGeneratedOnce, setAiGeneratedOnce] = useState<boolean>(false);

  // Reorder & Drag-and-Drop State
  const [isOrderDirty, setIsOrderDirty] = useState<boolean>(false);
  const [isSavingOrder, setIsSavingOrder] = useState<boolean>(false);
  const [savedOrderSnapshot, setSavedOrderSnapshot] = useState<PortfolioItem[]>([]);
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  const [dragOverCardId, setDragOverCardId] = useState<string | null>(null);

  // Quick Image Editor & Batch Upload Modals
  const [quickEditCardItem, setQuickEditCardItem] = useState<PortfolioItem | null>(null);
  const [isSavingQuickEdit, setIsSavingQuickEdit] = useState<boolean>(false);
  const [showModalImageEditor, setShowModalImageEditor] = useState<boolean>(false);
  const [modalImageRotation, setModalImageRotation] = useState<0 | 90 | 180 | 270>(0);
  const [modalImageFlipX, setModalImageFlipX] = useState<boolean>(false);
  const [modalImageFlipY, setModalImageFlipY] = useState<boolean>(false);
  const [showBatchModal, setShowBatchModal] = useState<boolean>(false);

  // Track dirty flag in a ref so real-time listener doesn't wipe an in-progress reorder draft
  const isOrderDirtyRef = React.useRef(false);
  useEffect(() => {
    isOrderDirtyRef.current = isOrderDirty;
  }, [isOrderDirty]);

  // Real-time listener
  useEffect(() => {
    const unsubscribe = listenToPortfolio((liveItems) => {
      const sorted = sortPortfolioItems(liveItems || []);
      setSavedOrderSnapshot(sorted);
      if (!isOrderDirtyRef.current) {
        setItems(sorted);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const categories = [
    { id: 'all', nameAr: 'جميع الأعمال', nameTr: 'Tüm Çalışmalar', icon: 'fa-layer-group' },
    { id: 'signage', nameAr: 'لوحات وأرمات', nameTr: 'Tabela & Kutu Harf', icon: 'fa-store' },
    { id: 'printing', nameAr: 'مطبوعات تجارية', nameTr: 'Kurumsal Baskı', icon: 'fa-print' },
    { id: 'vehicles', nameAr: 'تغليف سيارات', nameTr: 'Araç Giydirme', icon: 'fa-truck' },
    { id: 'packaging', nameAr: 'علب وأكياس', nameTr: 'Ambalaj & Poşet', icon: 'fa-box-open' },
    { id: 'gifts', nameAr: 'هدايا ودروع', nameTr: 'Plaket & Promosyon', icon: 'fa-award' },
    { id: 'other', nameAr: 'معارض وإكسسوارات', nameTr: 'Fuar & Stant', icon: 'fa-flag' },
  ];

  const filteredItems = items.filter((item) => {
    const matchesCategory = selectedCategory === 'all' || item.category === selectedCategory;
    const matchesFeatured = !filterFeaturedOnly || !!item.featured;
    const q = searchQuery.toLowerCase().trim();
    if (!q) return matchesCategory && matchesFeatured;

    const title = ((item.titleAr || '') + ' ' + (item.titleTr || '')).toLowerCase();
    const desc = ((item.descAr || '') + ' ' + (item.descTr || '')).toLowerCase();
    const client = (item.clientName || '').toLowerCase();
    const tags = (item.tags ? item.tags.join(' ') : '').toLowerCase();

    const matchesSearch = title.includes(q) || desc.includes(q) || client.includes(q) || tags.includes(q);
    return matchesCategory && matchesFeatured && matchesSearch;
  });

  const handleOpenAddModal = () => {
    setEditingItem(null);
    setTitleAr('');
    setTitleTr('');
    setDescAr('');
    setDescTr('');
    setImageUrl('');
    setCategory('signage');
    setTagsStr('');
    setClientName('');
    setFeatured(false);
    setAiBrief('');
    setAiImageBase64('');
    setAiImageMimeType('');
    setAiGeneratedOnce(false);
    setModalImageRotation(0);
    setModalImageFlipX(false);
    setModalImageFlipY(false);
    setShowModal(true);
  };

  const handleOpenEditModal = (item: PortfolioItem) => {
    setEditingItem(item);
    setTitleAr(item.titleAr || '');
    setTitleTr(item.titleTr || '');
    setDescAr(item.descAr || '');
    setDescTr(item.descTr || '');
    setImageUrl(item.imageUrl || '');
    setCategory(item.category || 'signage');
    setTagsStr(item.tags ? item.tags.join(', ') : '');
    setClientName(item.clientName || '');
    setFeatured(!!item.featured);
    setAiBrief('');
    setAiImageBase64('');
    setAiImageMimeType('');
    setAiGeneratedOnce(false);
    setModalImageRotation(item.imageRotation || 0);
    setModalImageFlipX(Boolean(item.imageFlipX));
    setModalImageFlipY(Boolean(item.imageFlipY));
    setShowModal(true);
  };

  const compressImageForAI = (file: File): Promise<{ base64: string; mimeType: string }> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 768;
          let width = img.width;
          let height = img.height;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas context unavailable'));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
          resolve({ base64: dataUrl, mimeType: 'image/jpeg' });
        };
        img.onerror = () => reject(new Error('Image decode failed'));
        img.src = String(reader.result || '');
      };
      reader.onerror = () => reject(new Error('File read failed'));
      reader.readAsDataURL(file);
    });
  };

  const handleImageFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Prepare lightweight base64 snapshot for Gemini Vision in parallel
    compressImageForAI(file)
      .then(({ base64, mimeType }) => {
        setAiImageBase64(base64);
        setAiImageMimeType(mimeType);
      })
      .catch(() => {});

    try {
      setIsUploadingImage(true);
      const uploadedUrl = await uploadToCloudinary(file, {
        folder: 'alaa_portfolio',
        filename: `portfolio_${Date.now()}`
      });
      if (uploadedUrl) {
        setImageUrl(uploadedUrl);
        showToast(isAr ? 'تم رفع صورة العمل بنجاح!' : 'Görsel başarıyla yüklendi!', 'success');
      }
    } catch (err) {
      console.error('Image upload failed:', err);
      showToast(isAr ? 'فشل رفع الصورة، يرجى المحاولة مرة أخرى' : 'Görsel yüklenemedi', 'error');
    } finally {
      setIsUploadingImage(false);
    }
  };

  const handleGenerateAIPortfolioCopy = async () => {
    const noteToUse = aiBrief.trim() || titleAr.trim() || descAr.trim();
    if (!noteToUse && !aiImageBase64 && !imageUrl.trim()) {
      showToast(
        isAr
          ? 'اكتب باختصار شو عملت بالمشروع أو ارفع صورة العمل أولاً ليجهز لك الذكاء الاصطناعي الوصف'
          : 'Lütfen ne yaptığınızı kısaca yazın veya önce bir görsel yükleyin',
        'info'
      );
      return;
    }

    setIsGeneratingAI(true);
    try {
      const resp = await authFetch('/api/ai/generate-portfolio-copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userNote: noteToUse,
          imageBase64: aiImageBase64 || undefined,
          imageMimeType: aiImageMimeType || undefined,
          imageUrl: imageUrl.trim() || undefined,
          clientName: clientName.trim() || undefined,
          category
        })
      });

      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error || 'AI generation failed');
      }

      if (data.titleAr) setTitleAr(data.titleAr);
      if (data.titleTr) setTitleTr(data.titleTr);
      if (data.descAr) setDescAr(data.descAr);
      if (data.descTr) setDescTr(data.descTr);
      if (data.category) setCategory(data.category);
      if (Array.isArray(data.tags) && data.tags.length > 0) {
        setTagsStr(data.tags.join(', '));
      }

      setAiGeneratedOnce(true);
      showToast(
        isAr
          ? 'تم تجهيز العنوان والوصف بالعربية والتركية والوسوم بالذكاء الاصطناعي بنجاح!'
          : 'Başlık, açıklamalar ve etiketler yapay zeka ile oluşturuldu!',
        'success'
      );
    } catch (err: any) {
      console.error('AI portfolio copy error:', err);
      showToast(
        err?.message || (isAr ? 'تعذر توليد الوصف بالذكاء الاصطناعي حالياً' : 'Yapay zeka açıklaması oluşturulamadı'),
        'error'
      );
    } finally {
      setIsGeneratingAI(false);
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleAr.trim() || !imageUrl.trim()) {
      showToast(isAr ? 'يرجى إدخال عنوان العمل ورابط الصورة على الأقل' : 'Lütfen başlık ve görsel URL girin', 'error');
      return;
    }

    setIsSaving(true);
    const tags = tagsStr.split(',').map(t => t.trim()).filter(Boolean);

    const itemToSave: PortfolioItem = {
      id: editingItem ? editingItem.id : `port-${Date.now()}`,
      titleAr: titleAr.trim(),
      titleTr: titleTr.trim() || titleAr.trim(),
      descAr: descAr.trim(),
      descTr: descTr.trim() || descAr.trim(),
      imageUrl: imageUrl.trim(),
      category,
      tags,
      clientName: clientName.trim(),
      featured,
      createdAt: editingItem?.createdAt || new Date().toISOString().split('T')[0],
      sortOrder: typeof editingItem?.sortOrder === 'number' ? editingItem.sortOrder : items.length,
      imageRotation: modalImageRotation,
      imageFlipX: modalImageFlipX,
      imageFlipY: modalImageFlipY
    };

    try {
      await savePortfolioItemToFirestore(itemToSave);
      showToast(
        isAr ? (editingItem ? 'تم تحديث بيانات العمل بنجاح 🎉' : 'تمت إضافة العمل إلى المعرض بنجاح 🎉') : 'Proje başarıyla kaydedildi 🎉',
        'success'
      );
      setShowModal(false);
    } catch (err) {
      console.error('Failed to save portfolio item:', err);
      showToast(isAr ? 'حدث خطأ أثناء حفظ العمل' : 'Kaydetme hatası oluştu', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteItem = async (item: PortfolioItem) => {
    const confirmMsg = isAr 
      ? `هل أنت متأكد من حذف العمل "${item.titleAr}" من معرض الأعمال نهائياً؟` 
      : `"${item.titleTr || item.titleAr}" projesini silmek istediğinize emin misiniz?`;
    
    if (!(await requestConfirm(confirmMsg))) return;

    try {
      await deletePortfolioItemFromFirestore(item.id);
      showToast(isAr ? 'تم حذف العمل من المعرض بنجاح' : 'Proje başarıyla silindi', 'success');
      if (previewModalItem?.id === item.id) {
        setPreviewModalItem(null);
      }
    } catch (err) {
      console.error('Failed to delete portfolio item:', err);
      showToast(isAr ? 'حدث خطأ أثناء حذف العمل' : 'Silme hatası oluştu', 'error');
    }
  };

  const handleToggleFeatured = async (item: PortfolioItem) => {
    try {
      const updated: PortfolioItem = {
        ...item,
        featured: !item.featured
      };
      await savePortfolioItemToFirestore(updated);
      showToast(
        isAr 
          ? (updated.featured ? 'تم تمييز العمل لعرضه في الصفحة الرئيسية ⭐' : 'تم إلغاء التمييز عن العمل') 
          : (updated.featured ? 'Proje öne çıkarıldı ⭐' : 'Öne çıkarma kaldırıldı'),
        'info'
      );
    } catch (err) {
      console.error('Failed to toggle featured:', err);
      showToast(isAr ? 'فشل تعديل حالة التمييز' : 'İşlem başarısız', 'error');
    }
  };

  const handleSeedDefaults = async () => {
    if (!(await requestConfirm(isAr ? 'هل تريد استيراد الأعمال الافتراضية النموذجية إلى المعرض الآن؟' : 'Varsayılan portföy projeleri yüklensin mi?', { destructive: false }))) return;
    try {
      setLoading(true);
      for (const defItem of DEFAULT_PORTFOLIO_ITEMS) {
        await savePortfolioItemToFirestore(defItem);
      }
      showToast(isAr ? 'تم استيراد كافة الأعمال النموذجية بنجاح!' : 'Varsayılan projeler yüklendi!', 'success');
    } catch (err) {
      console.error('Failed to seed portfolio defaults:', err);
      showToast(isAr ? 'فشل استيراد الأعمال الافتراضية' : 'Yükleme başarısız', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Reorder helpers (optimistic local draft, single atomic batch commit on Save)
  const canReorder = selectedCategory === 'all' && !searchQuery.trim() && !filterFeaturedOnly;

  const moveItemByIndex = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= items.length || fromIdx === toIdx) return;
    setItems((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
    setIsOrderDirty(true);
  };

  const moveItemById = (dragId: string, targetId: string) => {
    if (!dragId || !targetId || dragId === targetId) return;
    const fromIdx = items.findIndex((it) => it.id === dragId);
    const toIdx = items.findIndex((it) => it.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    moveItemByIndex(fromIdx, toIdx);
  };

  const handleSaveOrder = async () => {
    if (!isOrderDirty || isSavingOrder) return;
    setIsSavingOrder(true);
    try {
      await savePortfolioOrderToFirestore(items);
      const normalized = items.map((it, idx) => ({ ...it, sortOrder: idx }));
      setItems(normalized);
      setSavedOrderSnapshot(normalized);
      setIsOrderDirty(false);
      showToast(
        isAr ? 'تم حفظ الترتيب الجديد وتحديث معرض الأعمال على الموقع!' : 'Yeni sıralama kaydedildi!',
        'success'
      );
    } catch (err) {
      console.error('Failed to save portfolio order:', err);
      showToast(isAr ? 'تعذر حفظ الترتيب، يرجى المحاولة مرة أخرى' : 'Sıralama kaydedilemedi', 'error');
    } finally {
      setIsSavingOrder(false);
    }
  };

  const handleCancelOrder = () => {
    setItems(savedOrderSnapshot);
    setIsOrderDirty(false);
  };

  // Save edited image from card-level Quick Image Editor
  const handleQuickEditCardApply = async (result: PortfolioImageEditorResult) => {
    if (!quickEditCardItem) return;
    setIsSavingQuickEdit(true);
    try {
      if (result.file) {
        const uploadedUrl = await uploadToCloudinary(result.file, {
          folder: 'alaa_portfolio',
          filename: `portfolio_edit_${quickEditCardItem.id}_${Date.now()}`
        });
        const updatedItem: PortfolioItem = {
          ...quickEditCardItem,
          imageUrl: uploadedUrl,
          imageRotation: 0,
          imageFlipX: false,
          imageFlipY: false
        };
        await savePortfolioItemToFirestore(updatedItem);
        setItems((prev) => prev.map((it) => (it.id === updatedItem.id ? updatedItem : it)));
        showToast(isAr ? 'تم حفظ الصورة المعدّلة بنجاح!' : 'Görsel başarıyla güncellendi!', 'success');
      } else {
        const updatedItem: PortfolioItem = {
          ...quickEditCardItem,
          imageRotation: result.transform.rotation,
          imageFlipX: result.transform.flipX,
          imageFlipY: result.transform.flipY
        };
        await savePortfolioItemToFirestore(updatedItem);
        setItems((prev) => prev.map((it) => (it.id === updatedItem.id ? updatedItem : it)));
        showToast(
          isAr ? 'تم تطبيق التدوير والقلب وحفظه على العرض' : 'Döndürme/çevirme uygulandı',
          'success'
        );
      }
      setQuickEditCardItem(null);
    } catch (err) {
      console.error('Quick image edit failed:', err);
      showToast(isAr ? 'تعذر حفظ الصورة المعدّلة' : 'Görsel kaydedilemedi', 'error');
    } finally {
      setIsSavingQuickEdit(false);
    }
  };

  // Save edited image inside Add/Edit modal
  const handleModalImageEditorApply = async (result: PortfolioImageEditorResult) => {
    if (result.file) {
      setIsUploadingImage(true);
      try {
        const uploadedUrl = await uploadToCloudinary(result.file, {
          folder: 'alaa_portfolio',
          filename: `portfolio_edit_${Date.now()}`
        });
        setImageUrl(uploadedUrl);
        setModalImageRotation(0);
        setModalImageFlipX(false);
        setModalImageFlipY(false);
        showToast(isAr ? 'تم تحديث الصورة بالتعديل الجديد!' : 'Görsel güncellendi!', 'success');
        setShowModalImageEditor(false);
      } catch (err) {
        console.error('Modal edited image upload failed:', err);
        showToast(isAr ? 'فشل رفع الصورة المعدّلة' : 'Görsel yüklenemedi', 'error');
      } finally {
        setIsUploadingImage(false);
      }
    } else {
      setModalImageRotation(result.transform.rotation);
      setModalImageFlipX(result.transform.flipX);
      setModalImageFlipY(result.transform.flipY);
      showToast(isAr ? 'تم حفظ زاوية التدوير والقلب للصورة' : 'Yönlendirme ayarları uygulandı', 'info');
      setShowModalImageEditor(false);
    }
  };

  // Batch upload publisher
  const handlePublishBatchItems = async (newItems: PortfolioItem[]) => {
    for (const item of newItems) {
      await savePortfolioItemToFirestore(item);
    }
    setItems((prev) => sortPortfolioItems([...prev, ...newItems]));
  };

  const totalFeatured = items.filter(i => i.featured).length;

  return (
    <div className="space-y-6 font-sans text-start">
      {/* Top Banner & Quick Stats */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 rounded-3xl p-6 md:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none"></div>

        <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs font-black">
              <i className="fas fa-images"></i>
              <span>{isAr ? 'معرض الأعمال والمشاريع المنجزة' : 'Tamamlanan Projeler & Portföy'}</span>
            </div>
            <h2 className="text-xl md:text-2xl font-black text-white">
              {isAr ? 'إدارة معرض الأعمال وشركاء النجاح' : 'Portföy ve Referans Yönetimi'}
            </h2>
            <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
              {isAr 
                ? 'أضف نماذج حقيقية من اللوحات، المطبوعات، تغليف السيارات، والعلب لإظهار جودة أعمال شركة علاء للزبائن الجدد وجذب المزيد من الطلبات.' 
                : 'Müşterilere güven vermek ve yeni siparişler çekmek için tabela, araç kaplama ve baskı projelerinizi yönetin.'}
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {items.length === 0 && !loading && (
              <button
                type="button"
                onClick={handleSeedDefaults}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-xs font-bold transition flex items-center gap-2 shadow-sm cursor-pointer"
              >
                <i className="fas fa-magic text-amber-400"></i>
                <span>{isAr ? 'استيراد أعمال نموذجية' : 'Örnek Projeleri Yükle'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowBatchModal(true)}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-600 text-xs font-bold transition flex items-center gap-2 shadow-sm cursor-pointer"
            >
              <i className="fas fa-layer-group"></i>
              <span>{isAr ? 'رفع عدة صور وترتيبها دفعة واحدة' : 'Toplu Yükle & Sırala'}</span>
            </button>

            <button
              type="button"
              onClick={handleOpenAddModal}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 text-xs font-black transition flex items-center gap-2 shadow-lg shadow-amber-500/20 cursor-pointer"
            >
              <i className="fas fa-plus"></i>
              <span>{isAr ? 'إضافة عمل جديد للمعرض' : 'Yeni Proje Ekle'}</span>
            </button>
          </div>
        </div>

        {/* Quick Numerical Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t border-slate-700/60">
          <div className="bg-slate-800/60 backdrop-blur-xs border border-slate-700/50 rounded-2xl p-3.5">
            <span className="text-[10px] text-slate-400 font-bold block mb-0.5">{isAr ? 'إجمالي الأعمال' : 'Toplam Proje'}</span>
            <span className="text-lg md:text-xl font-black text-amber-400 font-mono">{items.length}</span>
          </div>

          <div className="bg-slate-800/60 backdrop-blur-xs border border-slate-700/50 rounded-2xl p-3.5">
            <span className="text-[10px] text-slate-400 font-bold block mb-0.5">{isAr ? 'مميز بالرئيسية ⭐' : 'Öne Çıkanlar'}</span>
            <span className="text-lg md:text-xl font-black text-emerald-400 font-mono">{totalFeatured}</span>
          </div>

          <div className="bg-slate-800/60 backdrop-blur-xs border border-slate-700/50 rounded-2xl p-3.5">
            <span className="text-[10px] text-slate-400 font-bold block mb-0.5">{isAr ? 'اللوحات والأرمات' : 'Tabelalar'}</span>
            <span className="text-lg md:text-xl font-black text-blue-400 font-mono">
              {items.filter(i => i.category === 'signage').length}
            </span>
          </div>

          <div className="bg-slate-800/60 backdrop-blur-xs border border-slate-700/50 rounded-2xl p-3.5">
            <span className="text-[10px] text-slate-400 font-bold block mb-0.5">{isAr ? 'المطبوعات والتغليف' : 'Baskı & Ambalaj'}</span>
            <span className="text-lg md:text-xl font-black text-purple-400 font-mono">
              {items.filter(i => ['printing', 'packaging', 'vehicles'].includes(i.category)).length}
            </span>
          </div>
        </div>
      </div>

      {/* Filter and Search Controls */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 md:p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          {/* Live Search */}
          <div className="relative flex-1">
            <i className="fas fa-search absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs rtl:right-3.5 rtl:left-auto ltr:left-3.5 ltr:right-auto"></i>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isAr ? 'بحث بالعنوان، اسم العميل، التصنيف، أو الكلمات المفتاحية...' : 'Başlık, müşteri veya etiket ile ara...'}
              className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-9 text-slate-800 focus:outline-hidden focus:border-amber-500 font-medium"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs rtl:left-3 rtl:right-auto ltr:right-3 ltr:left-auto"
              >
                ✕
              </button>
            )}
          </div>

          {/* Featured Filter Toggle */}
          <button
            type="button"
            onClick={() => setFilterFeaturedOnly(!filterFeaturedOnly)}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 border cursor-pointer ${
              filterFeaturedOnly
                ? 'bg-amber-500 text-slate-950 border-amber-500 font-black shadow-xs'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <i className="fas fa-star text-xs"></i>
            <span>{isAr ? 'الأعمال المميزة فقط' : 'Sadece Öne Çıkanlar'}</span>
          </button>
        </div>

        {/* Category Chips & Reorder Hint */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar text-xs font-bold">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3.5 py-1.5 rounded-xl whitespace-nowrap transition flex items-center gap-1.5 cursor-pointer ${
                  selectedCategory === cat.id
                    ? 'bg-slate-900 text-amber-400 font-black shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <i className={`fas ${cat.icon} text-[11px]`}></i>
                <span>{isAr ? cat.nameAr : cat.nameTr}</span>
              </button>
            ))}
          </div>

          <span className="text-[11px] font-bold text-slate-500 shrink-0 flex items-center gap-1.5">
            <i className="fas fa-grip-vertical text-amber-500"></i>
            {canReorder
              ? isAr
                ? 'اسحب الكروت أو استخدم الأسهم لترتيب المعرض'
                : 'Sıralamak için kartları sürükleyin veya okları kullanın'
              : isAr
              ? 'اختر «جميع الأعمال» بدون بحث لتفعيل إعادة الترتيب'
              : 'Sıralamak için filtreleri temizleyin'}
          </span>
        </div>
      </div>

      {/* Main Grid or Loading / Empty States */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-3xl p-16 text-center shadow-xs space-y-4 animate-pulse">
          <div className="w-12 h-12 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="text-xs font-black text-slate-700">{isAr ? 'جاري تحميل معرض الأعمال من السحابة...' : 'Portföy verileri yükleniyor...'}</p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-3xl p-12 text-center shadow-xs space-y-4">
          <div className="w-16 h-16 rounded-full bg-amber-50 text-amber-500 flex items-center justify-center mx-auto text-2xl">
            <i className="fas fa-images"></i>
          </div>
          <div className="space-y-1">
            <h4 className="text-base font-black text-slate-800">
              {isAr ? 'لا توجد أعمال تطابق خيارات البحث الحالية' : 'Aramanızla eşleşen proje bulunamadı'}
            </h4>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {isAr 
                ? 'جرّب تغيير فئة التصنيف أو مسح نص البحث، أو أضف عملاً جديداً إلى المعرض.' 
                : 'Lütfen arama terimini veya kategori filtresini değiştirin.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-2">
            {items.length === 0 && (
              <button
                type="button"
                onClick={handleSeedDefaults}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
              >
                {isAr ? 'استيراد نماذج جاهزة' : 'Örnekleri Yükle'}
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenAddModal}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition"
            >
              {isAr ? 'إضافة أول عمل الآن' : 'İlk Projeyi Ekle'}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filteredItems.map((item, idx) => {
            const catObj = categories.find(c => c.id === item.category);
            const isDropTarget = dragOverCardId === item.id && draggedCardId !== item.id;
            return (
              <div
                key={item.id}
                draggable={canReorder}
                onDragStart={() => {
                  if (!canReorder) return;
                  setDraggedCardId(item.id);
                }}
                onDragOver={(e) => {
                  if (!canReorder || !draggedCardId || draggedCardId === item.id) return;
                  e.preventDefault();
                  setDragOverCardId(item.id);
                }}
                onDragLeave={() => {
                  setDragOverCardId((prev) => (prev === item.id ? null : prev));
                }}
                onDrop={(e) => {
                  if (!canReorder || !draggedCardId) return;
                  e.preventDefault();
                  moveItemById(draggedCardId, item.id);
                  setDraggedCardId(null);
                  setDragOverCardId(null);
                }}
                onDragEnd={() => {
                  setDraggedCardId(null);
                  setDragOverCardId(null);
                }}
                className={`bg-white border rounded-2xl overflow-hidden shadow-xs hover:shadow-md transition-all duration-200 group flex flex-col justify-between ${
                  isDropTarget
                    ? 'border-amber-500 ring-2 ring-amber-400/60 scale-[1.01]'
                    : draggedCardId === item.id
                    ? 'opacity-60 border-amber-400'
                    : 'border-slate-200/90'
                }`}
              >
                <div>
                  {/* Image Container with Featured Badge & Quick View */}
                  <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
                    <img
                      src={getSafeImageSrc(item.imageUrl)}
                      alt={item.titleAr}
                      style={getPortfolioImageTransformStyle(item)}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                      decoding="async"
                      width={400}
                      height={400}
                    />

                    {/* Gradient shade */}
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent opacity-60 group-hover:opacity-80 transition-opacity"></div>

                    {/* Order & Category pills */}
                    <div className="absolute top-3 start-3 flex items-center gap-1.5">
                      {canReorder && (
                        <span
                          className="px-2 py-1 rounded-full bg-slate-950/90 text-amber-400 text-[10px] font-black font-mono flex items-center gap-1 cursor-grab active:cursor-grabbing border border-amber-400/30"
                          title={isAr ? 'اسحب لتغيير الترتيب' : 'Sıralamak için sürükleyin'}
                        >
                          <i className="fas fa-grip-vertical text-[9px]"></i>
                          <span>#{idx + 1}</span>
                        </span>
                      )}
                      <span className="px-2.5 py-1 rounded-full bg-slate-900/80 backdrop-blur-md text-white text-[10px] font-bold border border-white/10 flex items-center gap-1.5 shadow-sm">
                        <i className={`fas ${catObj?.icon || 'fa-tag'} text-amber-400 text-[11px]`}></i>
                        <span>{isAr ? catObj?.nameAr : catObj?.nameTr}</span>
                      </span>
                    </div>

                    {/* Featured Star toggle */}
                    <div className="absolute top-3 end-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleToggleFeatured(item);
                        }}
                        className={`w-8 h-8 rounded-full flex items-center justify-center transition shadow-md cursor-pointer ${
                          item.featured
                            ? 'bg-amber-500 text-slate-950 scale-105'
                            : 'bg-slate-900/70 backdrop-blur-md text-slate-400 hover:text-amber-400'
                        }`}
                        title={isAr ? (item.featured ? 'مميز بالصفحة الرئيسية' : 'تمييز العمل بالرئيسية') : 'Öne Çıkar'}
                      >
                        <i className="fas fa-star text-xs"></i>
                      </button>
                    </div>

                    {/* Client Name pill */}
                    {item.clientName && (
                      <div className="absolute bottom-3 start-3 max-w-[80%]">
                        <span className="px-2.5 py-1 rounded-lg bg-slate-950/80 backdrop-blur-md text-amber-300 text-[10px] font-black truncate block">
                          <i className="fas fa-user-tie text-[11px] me-1"></i>
                          {item.clientName}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Body Content */}
                  <div className="p-4 space-y-2 text-start">
                    <h3 className="text-xs md:text-sm font-black text-slate-900 line-clamp-1 group-hover:text-amber-600 transition">
                      {isAr ? item.titleAr : (item.titleTr || item.titleAr)}
                    </h3>

                    <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                      {isAr ? (item.descAr || '—') : (item.descTr || item.descAr || '—')}
                    </p>

                    {/* Tags */}
                    {item.tags && item.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {item.tags.slice(0, 3).map((tag, tagIdx) => (
                          <span key={tagIdx} className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-medium">
                            #{tag}
                          </span>
                        ))}
                        {item.tags.length > 3 && (
                          <span className="text-[11px] text-slate-400 font-bold">+{item.tags.length - 3}</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Actions Footer */}
                <div className="p-2.5 border-t border-slate-100 bg-slate-50/50 space-y-2">
                  {/* Reorder & Quick Image Edit Row */}
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => setQuickEditCardItem(item)}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200/80 text-amber-800 text-[11px] font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                      title={isAr ? 'تدوير وقلب وقص الصورة مباشرة' : 'Görseli döndür / çevir / kırp'}
                    >
                      <i className="fas fa-crop-simple text-[11px]"></i>
                      <span>{isAr ? 'قلب / تدوير' : 'Görsel'}</span>
                    </button>

                    {canReorder && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveItemByIndex(idx, idx - 1)}
                          className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:border-amber-400 text-slate-700 text-[10px] flex items-center justify-center cursor-pointer disabled:opacity-30"
                          title={isAr ? 'تقديم للخلف/للأول' : 'Öne Taşı'}
                        >
                          <i className={`fas ${isAr ? 'fa-chevron-right' : 'fa-chevron-left'}`}></i>
                        </button>
                        <button
                          type="button"
                          disabled={idx === filteredItems.length - 1}
                          onClick={() => moveItemByIndex(idx, idx + 1)}
                          className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:border-amber-400 text-slate-700 text-[10px] flex items-center justify-center cursor-pointer disabled:opacity-30"
                          title={isAr ? 'تأخير للأمام/للأخير' : 'Geriye Taşı'}
                        >
                          <i className={`fas ${isAr ? 'fa-chevron-left' : 'fa-chevron-right'}`}></i>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Preview / Edit / Delete Row */}
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewModalItem(item)}
                      className="px-2.5 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                      title={isAr ? 'معاينة بالحجم الكامل' : 'Önizleme'}
                    >
                      <i className="fas fa-eye text-slate-400"></i>
                      <span className="text-[11px]">{isAr ? 'معاينة' : 'Önizle'}</span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(item)}
                        className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-amber-400 hover:text-amber-600 text-slate-700 text-xs font-bold transition flex items-center gap-1 shadow-2xs cursor-pointer"
                      >
                        <i className="fas fa-edit text-xs"></i>
                        <span>{isAr ? 'تعديل' : 'Düzenle'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 hover:text-rose-700 text-xs transition cursor-pointer"
                        title={isAr ? 'حذف العمل' : 'Sil'}
                      >
                        <i className="fas fa-trash-alt"></i>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ========================================================
          MODAL: ADD / EDIT PORTFOLIO ITEM
         ======================================================== */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 md:p-8 shadow-2xl border border-slate-200 space-y-6 my-8 animate-scale-up text-start">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold text-base">
                  <i className={`fas ${editingItem ? 'fa-edit' : 'fa-plus'}`}></i>
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    {editingItem 
                      ? (isAr ? 'تعديل بيانات العمل في المعرض' : 'Proje Bilgilerini Düzenle') 
                      : (isAr ? 'إضافة عمل جديد لمعرض الأعمال' : 'Yeni Portföy Projesi Ekle')}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {isAr ? 'املأ الحقول بالعربية والتركية مع رفع صورة واضحة للعمل' : 'Arapça ve Türkçe açıklamalar ile görsel ekleyin'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center text-xs"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="space-y-4">
              {/* 🤖 AI Portfolio Writer Assistant */}
              <div className="bg-gradient-to-br from-orange-50 via-amber-50/70 to-white border border-orange-200 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-orange-600 text-white flex items-center justify-center text-xs shadow-xs shrink-0">
                      <i className="fas fa-wand-magic-sparkles"></i>
                    </div>
                    <div>
                      <h4 className="text-xs font-black text-slate-900">
                        {isAr ? 'مساعد الذكاء الاصطناعي لكتابة وصف العمل' : 'Yapay Zeka Portföy Açıklama Asistanı'}
                      </h4>
                      <p className="text-[11px] text-slate-500 font-medium">
                        {isAr
                          ? 'اكتب باختصار شو عملت بالمشروع (وإذا رفعت الصورة بيحلّلها مع كلامك) وبيجهّزلك العنوان والوصف بالعربي والتركي والوسوم فوراً'
                          : 'Ne yaptığınızı kısaca yazın (veya görsel yükleyin); yapay zeka Arapça ve Türkçe başlık, açıklama ve etiketleri hazırlasın'}
                      </p>
                    </div>
                  </div>
                  {(aiImageBase64 || imageUrl) && (
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                      <i className="fas fa-eye me-1 rtl:ml-1 rtl:mr-0"></i>
                      {isAr ? 'سيتم تحليل الصورة أيضاً' : 'Görsel de analiz edilecek'}
                    </span>
                  )}
                </div>

                <textarea
                  rows={2}
                  value={aiBrief}
                  onChange={(e) => setAiBrief(e.target.value)}
                  placeholder={
                    isAr
                      ? 'اكتب هنا شو عامل بالصورة... مثال: عملنا أرمة حروف بارزة كروم ذهبي مع إضاءة ليد مخفية لمطعم السلطان في مرسين'
                      : 'Örn: Mersin Sultan Restoran için arkadan LED ışıklı altın krom 3D kutu harf tabela yaptık...'
                  }
                  className="w-full text-xs bg-white border border-orange-200/90 rounded-xl p-3 font-medium text-slate-800 placeholder-slate-400 focus:outline-hidden focus:border-orange-500 resize-none"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] text-slate-500 font-medium">
                    {isAr
                      ? 'تلميح: ارفع الصورة من الأسفل أولاً أو اكتب سطر واحد واضغط التوليد'
                      : 'İpucu: Önce görseli yükleyebilir veya kısa bir not yazıp oluşturabilirsiniz'}
                  </span>
                  <button
                    type="button"
                    onClick={handleGenerateAIPortfolioCopy}
                    disabled={isGeneratingAI}
                    className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black transition flex items-center gap-2 shadow-sm disabled:opacity-60 cursor-pointer"
                  >
                    {isGeneratingAI ? (
                      <>
                        <i className="fas fa-spinner fa-spin"></i>
                        <span>{isAr ? 'جاري صياغة الوصف...' : 'Oluşturuluyor...'}</span>
                      </>
                    ) : (
                      <>
                        <i className="fas fa-wand-magic-sparkles"></i>
                        <span>
                          {aiGeneratedOnce
                            ? (isAr ? 'إعادة صياغة الوصف بالذكاء' : 'Yeniden Oluştur')
                            : (isAr ? 'تجهيز العنوان والوصف بالذكاء الاصطناعي' : 'Yapay Zeka ile Hazırla')}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Titles in Arabic & Turkish */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 block">
                    {isAr ? 'عنوان العمل (بالعربية) *' : 'Proje Başlığı (Arapça) *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={titleAr}
                    onChange={(e) => setTitleAr(e.target.value)}
                    placeholder="مثال: لوحة أكريليك بارزة ومضيئة لمول المدينة"
                    className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 font-medium text-slate-800 focus:outline-hidden focus:border-amber-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 block">
                    {isAr ? 'عنوان العمل (بالتركية)' : 'Proje Başlığı (Türkçe)'}
                  </label>
                  <input
                    type="text"
                    value={titleTr}
                    onChange={(e) => setTitleTr(e.target.value)}
                    placeholder="Örn: Işıklı Pleksi Kutu Harf Tabela"
                    className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 font-medium text-slate-800 focus:outline-hidden focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Category and Client Name */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 block">
                    {isAr ? 'تصنيف العمل *' : 'Kategori *'}
                  </label>
                  <div className="relative">
                    <select
                      value={category}
                      onChange={(e: any) => setCategory(e.target.value)}
                      className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl py-3 ps-3 pe-9 font-medium text-slate-800 focus:outline-hidden focus:border-amber-500 cursor-pointer"
                    >
                      <option value="signage">{isAr ? 'لوحات وأرمات (Signage)' : 'Tabela & Kutu Harf'}</option>
                      <option value="printing">{isAr ? 'مطبوعات تجارية (Commercial Printing)' : 'Kurumsal Baskı'}</option>
                      <option value="vehicles">{isAr ? 'تغليف سيارات (Vehicle Wrapping)' : 'Araç Giydirme'}</option>
                      <option value="packaging">{isAr ? 'علب وأكياس وتغليف (Packaging)' : 'Ambalaj & Kutu'}</option>
                      <option value="gifts">{isAr ? 'هدايا ودروع تذكارية (Gifts & Awards)' : 'Plaket & Promosyon'}</option>
                      <option value="other">{isAr ? 'معارض وإكسسوارات أخرى (Exhibitions & Other)' : 'Fuar & Diğer'}</option>
                    </select>
                    <i className="fas fa-chevron-down text-[10px] text-slate-400 absolute end-3.5 top-1/2 -translate-y-1/2 pointer-events-none"></i>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 block">
                    {isAr ? 'اسم العميل / الشركة' : 'Müşteri / Marka Adı'}
                  </label>
                  <input
                    type="text"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="مثال: مطاعم السلطان / Al-Sultan Restaurant"
                    className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 font-medium text-slate-800 focus:outline-hidden focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Descriptions in Arabic & Turkish */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 block">
                    {isAr ? 'الوصف والتفاصيل (بالعربية)' : 'Açıklama (Arapça)'}
                  </label>
                  <textarea
                    rows={3}
                    value={descAr}
                    onChange={(e) => setDescAr(e.target.value)}
                    placeholder="اكتب تفاصيل المواد المستخدمة، المقاسات، أو طريقة التنفيذ..."
                    className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 font-medium text-slate-800 focus:outline-hidden focus:border-amber-500"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 block">
                    {isAr ? 'الوصف والتفاصيل (بالتركية)' : 'Açıklama (Türkçe)'}
                  </label>
                  <textarea
                    rows={3}
                    value={descTr}
                    onChange={(e) => setDescTr(e.target.value)}
                    placeholder="Malzeme kalitesi ve uygulama detayları..."
                    className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 font-medium text-slate-800 focus:outline-hidden focus:border-amber-500"
                  />
                </div>
              </div>

              {/* Image Upload & Direct URL */}
              <div className="space-y-2 bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-slate-800">
                    {isAr ? 'صورة العمل (رابط مباشر أو رفع من الجهاز) *' : 'Proje Görseli *'}
                  </label>
                  {isUploadingImage && (
                    <span className="text-[11px] font-bold text-amber-600 flex items-center gap-1">
                      <i className="fas fa-spinner fa-spin"></i>
                      <span>{isAr ? 'جاري رفع الصورة للسحابة...' : 'Yükleniyor...'}</span>
                    </span>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-3">
                  <div className="flex-1 w-full">
                    <input
                      type="url"
                      required
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="https://res.cloudinary.com/... أو رابط الصورة المباشر"
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-mono text-slate-700"
                    />
                  </div>

                  <label className="w-full sm:w-auto px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shrink-0">
                    <i className="fas fa-upload"></i>
                    <span>{isAr ? 'رفع ملف من الجهاز' : 'Dosya Yükle'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageFileUpload}
                      className="hidden"
                      disabled={isUploadingImage}
                    />
                  </label>
                </div>

                {/* Instant Image Preview with Quick Edit Button */}
                {imageUrl?.trim() && (
                  <div className="mt-2 space-y-2">
                    <div className="relative rounded-xl overflow-hidden border border-slate-200 aspect-[16/9] max-h-48 bg-slate-900/5">
                      <img
                        src={imageUrl.trim()}
                        alt="Preview"
                        style={getPortfolioImageTransformStyle({
                          imageRotation: modalImageRotation,
                          imageFlipX: modalImageFlipX,
                          imageFlipY: modalImageFlipY
                        })}
                        className="w-full h-full object-cover transition-transform duration-200"
                        loading="lazy"
                        decoding="async"
                        width={400}
                        height={400}
                      />
                      <button
                        type="button"
                        onClick={() => setImageUrl('')}
                        className="absolute top-2 end-2 bg-slate-900/80 text-white w-6 h-6 rounded-full text-xs flex items-center justify-center hover:bg-rose-600 cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={isUploadingImage}
                      onClick={() => setShowModalImageEditor(true)}
                      className="w-full py-2 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <i className="fas fa-crop-simple"></i>
                      <span>{isAr ? 'تعديل الصورة (تدوير / قلب / قص / إضاءة)' : 'Görseli Düzenle (Döndür / Çevir / Kırp)'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Tags & Featured Checkbox */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700 block">
                    {isAr ? 'الكلمات المفتاحية (مفصولة بفاصلة)' : 'Etiketler (virgülle ayırın)'}
                  </label>
                  <input
                    type="text"
                    value={tagsStr}
                    onChange={(e) => setTagsStr(e.target.value)}
                    placeholder="لوحات, أكريليك, ستانلس, إضاءة LED"
                    className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-3 font-medium text-slate-800"
                  />
                </div>

                <div className="pt-4">
                  <label className="flex items-center gap-3 p-3 bg-amber-50/60 border border-amber-200/80 rounded-2xl cursor-pointer hover:bg-amber-50 transition">
                    <input
                      type="checkbox"
                      checked={featured}
                      onChange={(e) => setFeatured(e.target.checked)}
                      className="w-4 h-4 text-amber-500 rounded-md focus:ring-amber-400"
                    />
                    <div>
                      <span className="text-xs font-black text-slate-800 block">
                        {isAr ? '⭐ عرض العمل في شريط الصفحة الرئيسية المميز' : '⭐ Ana Sayfada Öne Çıkar'}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {isAr ? 'سيظهر هذا العمل في واجهة الموقع كأحد أبرز المشاريع المنجزة' : 'Ana sayfa vitrininde gösterilir'}
                      </span>
                    </div>
                  </label>
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-bold transition"
                >
                  {isAr ? 'إلغاء' : 'İptal'}
                </button>

                <button
                  type="submit"
                  disabled={isSaving || isUploadingImage}
                  className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition flex items-center gap-2 shadow-md disabled:opacity-50 cursor-pointer"
                >
                  {isSaving ? (
                    <>
                      <i className="fas fa-spinner fa-spin"></i>
                      <span>{isAr ? 'جاري الحفظ...' : 'Kaydediliyor...'}</span>
                    </>
                  ) : (
                    <>
                      <i className="fas fa-save"></i>
                      <span>{editingItem ? (isAr ? 'حفظ التعديلات' : 'Güncelle') : (isAr ? 'نشر العمل في المعرض' : 'Projeyi Ekle')}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================
          MODAL: FULLSCREEN PROJECT PREVIEW
         ======================================================== */}
      {previewModalItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-slate-900 text-white rounded-3xl max-w-3xl w-full overflow-hidden shadow-2xl border border-slate-700/80 animate-scale-up text-start flex flex-col max-h-[90vh]">
            <div className="relative aspect-video bg-black overflow-hidden shrink-0">
              <img
                src={getSafeImageSrc(previewModalItem.imageUrl)}
                alt={previewModalItem.titleAr}
                style={getPortfolioImageTransformStyle(previewModalItem)}
                className="w-full h-full object-contain"
                loading="lazy"
                decoding="async"
                width={400}
                height={400}
              />
              <button
                type="button"
                onClick={() => setPreviewModalItem(null)}
                className="absolute top-4 right-4 bg-slate-900/80 text-white w-8 h-8 rounded-full text-xs flex items-center justify-center hover:bg-rose-600"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-lg font-black text-white">
                    {isAr ? previewModalItem.titleAr : (previewModalItem.titleTr || previewModalItem.titleAr)}
                  </h3>
                  {previewModalItem.clientName && (
                    <p className="text-xs text-amber-400 font-bold mt-1">
                      <i className="fas fa-user-tie me-1 rtl:ml-1 rtl:mr-0"></i>
                      {previewModalItem.clientName}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const item = previewModalItem;
                      setPreviewModalItem(null);
                      handleOpenEditModal(item);
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400"
                  >
                    <i className="fas fa-edit me-1 rtl:ml-1 rtl:mr-0"></i>
                    {isAr ? 'تعديل' : 'Düzenle'}
                  </button>
                </div>
              </div>

              <p className="text-xs text-slate-300 leading-relaxed">
                {isAr ? (previewModalItem.descAr || '—') : (previewModalItem.descTr || previewModalItem.descAr || '—')}
              </p>

              {previewModalItem.tags && previewModalItem.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {previewModalItem.tags.map((t, idx) => (
                    <span key={idx} className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-[10px] font-medium border border-slate-700">
                      #{t}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* ========================================================
          STICKY SAVE BAR FOR UNSAVED REORDER CHANGES
         ======================================================== */}
      {isOrderDirty && (
        <div className="fixed bottom-5 inset-x-4 z-40 flex justify-center pointer-events-none">
          <div className="pointer-events-auto bg-slate-900/95 backdrop-blur-md text-white border border-amber-500/50 rounded-2xl px-4 sm:px-5 py-3 shadow-2xl flex flex-wrap items-center justify-between gap-3 max-w-xl w-full">
            <div className="flex items-center gap-2.5 text-xs font-bold">
              <i className="fas fa-arrow-up-down text-amber-400"></i>
              <span>
                {isAr
                  ? 'تم تغيير ترتيب الأعمال — احفظ لتطبيق الترتيب على الموقع'
                  : 'Sıralama değişti — siteye uygulamak için kaydedin'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSavingOrder}
                onClick={handleCancelOrder}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition cursor-pointer disabled:opacity-50"
              >
                {isAr ? 'إلغاء' : 'İptal'}
              </button>
              <button
                type="button"
                disabled={isSavingOrder}
                onClick={handleSaveOrder}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-50"
              >
                {isSavingOrder ? (
                  <>
                    <i className="fas fa-spinner fa-spin"></i>
                    <span>{isAr ? 'جاري الحفظ...' : 'Kaydediliyor...'}</span>
                  </>
                ) : (
                  <>
                    <i className="fas fa-save"></i>
                    <span>{isAr ? 'حفظ الترتيب' : 'Sırayı Kaydet'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Image Editor for an existing portfolio card */}
      {quickEditCardItem && (
        <PortfolioImageEditorModal
          isOpen={true}
          lang={lang}
          imageSource={getSafeImageSrc(quickEditCardItem.imageUrl)}
          title={isAr ? quickEditCardItem.titleAr : quickEditCardItem.titleTr || quickEditCardItem.titleAr}
          initialTransform={{
            ...DEFAULT_IMAGE_TRANSFORM,
            rotation: quickEditCardItem.imageRotation || 0,
            flipX: Boolean(quickEditCardItem.imageFlipX),
            flipY: Boolean(quickEditCardItem.imageFlipY)
          }}
          isSaving={isSavingQuickEdit}
          onClose={() => !isSavingQuickEdit && setQuickEditCardItem(null)}
          onApply={handleQuickEditCardApply}
        />
      )}

      {/* Quick Image Editor inside Add/Edit Modal */}
      {showModalImageEditor && imageUrl?.trim() && (
        <PortfolioImageEditorModal
          isOpen={true}
          lang={lang}
          imageSource={imageUrl.trim()}
          title={titleAr || (isAr ? 'صورة العمل' : 'Proje Görseli')}
          initialTransform={{
            ...DEFAULT_IMAGE_TRANSFORM,
            rotation: modalImageRotation,
            flipX: modalImageFlipX,
            flipY: modalImageFlipY
          }}
          isSaving={isUploadingImage}
          onClose={() => !isUploadingImage && setShowModalImageEditor(false)}
          onApply={handleModalImageEditorApply}
        />
      )}

      {/* Batch Upload, Rotate/Flip & Reorder Modal */}
      <PortfolioBatchUploadModal
        isOpen={showBatchModal}
        lang={lang}
        existingCount={items.length}
        showToast={showToast}
        onClose={() => setShowBatchModal(false)}
        onPublishBatch={handlePublishBatchItems}
      />
    </div>
  );
};
