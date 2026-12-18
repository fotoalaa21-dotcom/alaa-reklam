import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Lang, Product, Variant } from '../types';
import { CATEGORIES, PRODUCTS_DB } from '../constants';
import { saveProductToFirestore } from '../firebaseService';
import { authFetch } from '../utils/authFetch';
import { uploadToCloudinary } from '../utils/cloudinary';
import { formatNumberLatin } from '../utils/localeFormat';
import {
  Sparkles,
  Send,
  Search,
  X,
  CheckCircle2,
  PlusCircle,
  Edit3,
  Paperclip,
  Loader2,
  RotateCcw,
  Package,
  AlertCircle,
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Layers,
} from 'lucide-react';

export interface AdminCatalogPromptStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Lang;
  products: Product[];
  initialProductId?: string | null;
  onProductsUpdated: (updatedProducts: Product[]) => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

interface ProposedVariant {
  id?: string;
  sku?: string;
  nameAr?: string;
  nameTr?: string;
  pricingMode?: 'unit' | 'area';
  price?: number;
  costPriceTRY?: number;
  ebat?: string;
  material?: string;
  descAr?: string;
  descTr?: string;
}

interface ProposedProductFields {
  sku?: string;
  nameAr?: string;
  nameTr?: string;
  nameEn?: string;
  catId?: number;
  subCatName?: string;
  pricingMode?: 'unit' | 'area';
  price?: number;
  costPriceTRY?: number;
  descAr?: string;
  descTr?: string;
  descEn?: string;
  expandedDescAr?: string;
  expandedDescTr?: string;
  material?: string;
  prepTime?: string;
  ebat?: string;
  note?: string;
  marketingBadges?: string;
  bestSeller?: boolean;
  keywords?: string;
  specifications?: string[];
  fileInstructions?: string[];
  shippingInfo?: string[];
  variantsMode?: 'merge' | 'replace';
  variants?: ProposedVariant[];
}

interface ProposedAction {
  actionType: 'update_product' | 'create_product' | string;
  targetProductId?: string;
  summaryAr: string;
  summaryTr?: string;
  fields: ProposedProductFields;
}

interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  base64: string;
  previewUrl?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  attachments?: { name: string; previewUrl?: string }[];
  quickReplies?: string[];
  proposedActions?: ProposedAction[];
  error?: boolean;
}

const FIELD_LABELS_AR: Record<string, string> = {
  sku: 'كود المنتج (SKU)',
  nameAr: 'الاسم بالعربية',
  nameTr: 'الاسم بالتركية',
  catId: 'القسم',
  subCatName: 'القسم الفرعي',
  pricingMode: 'طريقة التسعير',
  price: 'السعر (TL)',
  costPriceTRY: 'التكلفة (TL)',
  descAr: 'الوصف المختصر (عربي)',
  descTr: 'الوصف المختصر (تركي)',
  expandedDescAr: 'الوصف التفصيلي (عربي)',
  expandedDescTr: 'الوصف التفصيلي (تركي)',
  material: 'الخامة / المادة',
  prepTime: 'مدة التجهيز',
  ebat: 'المقاس',
  note: 'ملاحظة',
  marketingBadges: 'الشارة التسويقية',
  bestSeller: 'الأكثر مبيعاً',
  keywords: 'كلمات مفتاحية',
  specifications: 'المواصفات الفنية',
  fileInstructions: 'تعليمات الملفات',
  shippingInfo: 'معلومات الشحن',
};

export const AdminCatalogPromptStudioModal: React.FC<AdminCatalogPromptStudioModalProps> = ({
  isOpen,
  onClose,
  lang,
  products,
  initialProductId = null,
  onProductsUpdated,
  showToast,
}) => {
  const isAr = lang === 'ar';
  const [selectedProductId, setSelectedProductId] = useState<string | null>(initialProductId || null);
  const [productSearch, setProductSearch] = useState('');
  const [mobilePickerOpen, setMobilePickerOpen] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [lastUploadedImageDataUrl, setLastUploadedImageDataUrl] = useState<string>('');
  const [isSending, setIsSending] = useState(false);

  // Track which action cards have been applied (keyed by `${msgId}_${actionIdx}`)
  const [appliedActionKeys, setAppliedActionKeys] = useState<Record<string, boolean>>({});
  const [applyingActionKey, setApplyingActionKey] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync initialProductId when modal opens
  useEffect(() => {
    if (isOpen && initialProductId) {
      setSelectedProductId(initialProductId);
    }
  }, [isOpen, initialProductId]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    }
  }, [messages, isSending, isOpen]);

  const selectedProduct = useMemo(
    () => (selectedProductId ? products.find((p) => p.id === selectedProductId) || null : null),
    [products, selectedProductId]
  );

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products.slice(0, 80);
    return products
      .filter((p) => {
        const hay = `${p.id} ${p.sku || ''} ${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 80);
  }, [products, productSearch]);

  const getCategoryLabel = (catId?: number) => {
    if (!catId) return '-';
    const cat = CATEGORIES.find((c) => c.id === catId);
    return cat ? (isAr ? cat.nameAr : cat.nameTr) : `#${catId}`;
  };

  if (!isOpen) return null;

  const starterPrompts = selectedProduct
    ? isAr
      ? [
          'راجع هاد المنتج بالكامل واقترحلي تحسين الاسم والوصف والمواصفات بالعربي والتركي',
          'اقترحلي خيارات/متغيرات ومقاسات منطقية ترفع مبيعات هاد المنتج',
          'هل التسعير الأنسب له بالقطعة أم بالمتر المربع؟ وكيف نوضح للزبون التفاصيل؟',
          'اكتبلي شارة تسويقية وكلمات مفتاحية قوية لهاد المنتج',
        ]
      : [
          'Bu ürünü baştan sona incele; Türkçe/Arapça başlık, açıklama ve teknik özellikleri geliştir',
          'Bu ürün için satış artıracak mantıklı ölçü ve varyant seçenekleri öner',
          'Birim fiyat mı m² fiyatlandırma mı daha uygun? Müşteriye nasıl anlatmalıyız?',
        ]
    : isAr
    ? [
        '📸 أرفقت صورة منتج — اكتشف ما هو، وهل هو موجود مسبقاً بالكتالوج وأين مكانه، وجهّز كامل بياناته بالعربي والتركي والإنجليزي',
        'أريد إضافة منتج جديد: آرمات خارجية كاملة مع أرضية كومبوزيت وحروف بارزة مضيئة، خلينا نتشاور بخياراته',
        'اشرحلي كيف أنظم منتجات الحروف البارزة مقابل الآرمات الكاملة حتى ما يتخربط الزبون',
      ]
    : [
        '📸 Ürün görseli yükledim — ne olduğunu, katalogda yerini ve tüm TR/AR/EN bilgilerini hazırla',
        'Yeni ürün eklemek istiyorum: Kompozit zeminli ışıklı kutu harf tabela, seçenekleri birlikte planlayalım',
        'Kutu harf ve komple tabela ürünlerini müşterinin kafası karışmadan nasıl ayırmalıyız?',
      ];

  const handleAttachFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (files.length === 0) return;

    const slots = 3 - pendingAttachments.length;
    if (slots <= 0) return;

    const nextItems: ChatAttachment[] = [];
    for (const file of files.slice(0, slots)) {
      if (file.size > 7 * 1024 * 1024) {
        showToast?.(isAr ? `حجم الملف ${file.name} أكبر من 7MB` : `${file.name} 7MB sınırını aşıyor`, 'error');
        continue;
      }
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
      });
      if (!dataUrl) continue;
      nextItems.push({
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        mimeType: file.type || 'image/jpeg',
        base64: dataUrl,
        previewUrl: file.type.startsWith('image/') ? dataUrl : undefined,
      });
    }
    if (nextItems.length > 0) {
      setPendingAttachments((prev) => [...prev, ...nextItems]);
    }
  };

  const handleSendMessage = async (overrideText?: string) => {
    const trimmed = (overrideText !== undefined ? overrideText : inputText).trim();
    if (!trimmed && pendingAttachments.length === 0) return;
    if (isSending) return;

    const userMessage: ChatMessage = {
      id: `msg_u_${Date.now()}`,
      role: 'user',
      text: trimmed || (isAr ? 'مرفق صورة/ملف للنقاش حول المنتج' : 'Ürün hakkında ekli görsel/dosya'),
      attachments: pendingAttachments.map((a) => ({ name: a.name, previewUrl: a.previewUrl })),
    };

    const nextHistory = [...messages, userMessage];
    setMessages(nextHistory);
    setInputText('');
    const attachmentsToSend = pendingAttachments.map((a) => ({
      mimeType: a.mimeType,
      base64: a.base64,
    }));
    const firstImageAttachment = pendingAttachments.find((a) => a.mimeType.startsWith('image/') && a.base64);
    if (firstImageAttachment?.base64) {
      setLastUploadedImageDataUrl(firstImageAttachment.base64);
    }
    setPendingAttachments([]);
    setIsSending(true);

    try {
      // Compact product payload so Gemini has full context without bloat
      const productPayload = selectedProduct
        ? {
            id: selectedProduct.id,
            sku: selectedProduct.sku || selectedProduct.id,
            nameAr: selectedProduct.nameAr,
            nameTr: selectedProduct.nameTr,
            catId: selectedProduct.catId,
            subCatName: selectedProduct.subCatName || '',
            pricingMode: selectedProduct.pricingMode,
            price: selectedProduct.price || 0,
            costPriceTRY: selectedProduct.costPriceTRY || 0,
            descAr: selectedProduct.descAr || '',
            descTr: selectedProduct.descTr || '',
            expandedDescAr: selectedProduct.expandedDescAr || '',
            expandedDescTr: selectedProduct.expandedDescTr || '',
            material: selectedProduct.material || '',
            prepTime: selectedProduct.prepTime || '',
            ebat: selectedProduct.ebat || '',
            note: selectedProduct.note || '',
            marketingBadges: selectedProduct.marketingBadges || '',
            bestSeller: Boolean(selectedProduct.bestSeller),
            keywords: selectedProduct.keywords || '',
            specifications: selectedProduct.specifications || [],
            fileInstructions: selectedProduct.fileInstructions || [],
            shippingInfo: selectedProduct.shippingInfo || [],
            variants: (selectedProduct.variants || []).map((v) => ({
              id: v.id,
              sku: v.sku || '',
              nameAr: v.nameAr,
              nameTr: v.nameTr,
              pricingMode: v.pricingMode,
              price: v.price || 0,
              costPriceTRY: v.costPriceTRY || 0,
              ebat: v.ebat || '',
              material: v.material || '',
              descAr: v.descAr || '',
              descTr: v.descTr || '',
            })),
          }
        : null;

      // Related products in same category (or full lightweight catalog directory when detecting from image / new product)
      const relatedPool = selectedProduct
        ? products.filter((p) => p.catId === selectedProduct.catId && p.id !== selectedProduct.id).slice(0, 20)
        : products.slice(0, 500);
      const relatedSummary = relatedPool.map((p) =>
        selectedProduct
          ? {
              id: p.id,
              sku: p.sku || p.id,
              nameAr: p.nameAr,
              nameTr: p.nameTr,
              catId: p.catId,
              subCatName: p.subCatName || '',
              pricingMode: p.pricingMode,
              price: p.price || p.variants?.[0]?.price || 0,
            }
          : {
              sku: p.sku || p.id,
              nameAr: p.nameAr,
              nameTr: p.nameTr,
              catId: p.catId,
              subCatName: p.subCatName || '',
            }
      );

      const res = await authFetch('/api/ai/catalog-consultant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lang,
          selectedProduct: productPayload,
          categories: CATEGORIES.map((c) => ({ id: c.id, nameAr: c.nameAr, nameTr: c.nameTr })),
          catalogSummary: relatedSummary,
          attachments: attachmentsToSend,
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.error || (isAr ? 'تعذر الحصول على رد من المستشار الذكي.' : 'AI danışmanından yanıt alınamadı.'));
      }

      const assistantMsg: ChatMessage = {
        id: `msg_a_${Date.now()}`,
        role: 'assistant',
        text: data.reply || '',
        quickReplies: Array.isArray(data.quickReplies) ? data.quickReplies : [],
        proposedActions: Array.isArray(data.proposedActions) ? data.proposedActions : [],
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg_err_${Date.now()}`,
          role: 'assistant',
          text: err?.message || (isAr ? 'حدث خطأ أثناء الاتصال بالمستشار الذكي.' : 'Bağlantı hatası oluştu.'),
          error: true,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleApplyAction = async (actionKey: string, action: ProposedAction) => {
    if (applyingActionKey) return;
    setApplyingActionKey(actionKey);

    try {
      const f = action.fields || {};

      if (action.actionType === 'create_product') {
        const cleanSku = (f.sku || `PRD-${Date.now().toString().slice(-6)}`).trim();
        const validCatId =
          f.catId && CATEGORIES.some((c) => c.id === Number(f.catId))
            ? Number(f.catId)
            : selectedProduct?.catId || 2;
        const pricingMode: 'unit' | 'area' = f.pricingMode === 'area' ? 'area' : 'unit';

        const createdVariants: Variant[] = Array.isArray(f.variants)
          ? f.variants.map((v, idx) => ({
              id: v.id || `${cleanSku}_v${idx + 1}`,
              sku: v.sku || `${cleanSku}-V${idx + 1}`,
              nameAr: v.nameAr || `خيار ${idx + 1}`,
              nameTr: v.nameTr || v.nameAr || `Seçenek ${idx + 1}`,
              pricingMode: v.pricingMode === 'area' ? 'area' : pricingMode,
              price: typeof v.price === 'number' ? v.price : Number(f.price || 0),
              ...(typeof v.costPriceTRY === 'number' ? { costPriceTRY: v.costPriceTRY } : {}),
              ...(v.ebat ? { ebat: v.ebat } : {}),
              ...(v.material ? { material: v.material } : {}),
              ...(v.descAr ? { descAr: v.descAr } : {}),
              ...(v.descTr ? { descTr: v.descTr } : {}),
            }))
          : [];

        let uploadedImageUrl = '';
        if (lastUploadedImageDataUrl) {
          try {
            uploadedImageUrl = await uploadToCloudinary(lastUploadedImageDataUrl, {
              folder: 'catalog/products',
              filename: `${cleanSku.toLowerCase()}.webp`,
              tags: ['alaa_reklam', 'ai_catalog_studio'],
            });
          } catch (_) {
            uploadedImageUrl = '';
          }
        }

        const newProduct: Product = {
          id: cleanSku,
          sku: cleanSku,
          catId: validCatId,
          subCatName: f.subCatName || getCategoryLabel(validCatId),
          nameAr: f.nameAr || 'منتج جديد',
          nameTr: f.nameTr || f.nameAr || 'Yeni Ürün',
          ...(f.nameEn ? { nameEn: f.nameEn } : {}),
          descAr: f.descAr || '',
          descTr: f.descTr || '',
          ...(f.descEn ? { descEn: f.descEn } : {}),
          expandedDescAr: f.expandedDescAr || '',
          expandedDescTr: f.expandedDescTr || '',
          image: uploadedImageUrl,
          ...(uploadedImageUrl ? { images: [uploadedImageUrl] } : {}),
          pricingMode,
          price: typeof f.price === 'number' ? f.price : createdVariants[0]?.price || 0,
          ...(typeof f.costPriceTRY === 'number' ? { costPriceTRY: f.costPriceTRY } : {}),
          ...(f.material ? { material: f.material } : {}),
          ...(f.prepTime ? { prepTime: f.prepTime } : {}),
          ...(f.ebat ? { ebat: f.ebat } : {}),
          ...(f.note ? { note: f.note } : {}),
          ...(f.marketingBadges ? { marketingBadges: f.marketingBadges } : {}),
          ...(typeof f.bestSeller === 'boolean' ? { bestSeller: f.bestSeller } : {}),
          ...(f.keywords ? { keywords: f.keywords } : {}),
          ...(Array.isArray(f.specifications) && f.specifications.length > 0 ? { specifications: f.specifications } : {}),
          ...(Array.isArray(f.fileInstructions) && f.fileInstructions.length > 0 ? { fileInstructions: f.fileInstructions } : {}),
          ...(Array.isArray(f.shippingInfo) && f.shippingInfo.length > 0 ? { shippingInfo: f.shippingInfo } : {}),
          ...(createdVariants.length > 0 ? { variants: createdVariants } : {}),
        };

        await saveProductToFirestore(newProduct);
        const nextProducts = [newProduct, ...products.filter((p) => p.id !== newProduct.id)];
        // Also update runtime PRODUCTS_DB so storefront sees it immediately
        const existingIdx = PRODUCTS_DB.findIndex((p) => p.id === newProduct.id);
        if (existingIdx >= 0) PRODUCTS_DB[existingIdx] = newProduct;
        else PRODUCTS_DB.unshift(newProduct);

        onProductsUpdated(nextProducts);
        setSelectedProductId(newProduct.id);
        setAppliedActionKeys((prev) => ({ ...prev, [actionKey]: true }));
        showToast?.(
          isAr ? `تم إنشاء وحفظ المنتج «${newProduct.nameAr}» في الكتالوج بنجاح ✓` : `«${newProduct.nameTr}» başarıyla eklendi ✓`,
          'success'
        );
      } else {
        // update_product
        const targetId = action.targetProductId || selectedProductId;
        const target = products.find((p) => p.id === targetId || p.sku === targetId);
        if (!target) {
          throw new Error(isAr ? 'لم يتم العثور على المنتج المستهدف. يرجى تحديده من القائمة الجانبية أولاً.' : 'Hedef ürün bulunamadı.');
        }

        const updated: Product = { ...target };

        if (f.nameAr !== undefined && f.nameAr !== '') updated.nameAr = f.nameAr;
        if (f.nameTr !== undefined && f.nameTr !== '') updated.nameTr = f.nameTr;
        if (f.nameEn !== undefined && f.nameEn !== '') updated.nameEn = f.nameEn;
        if (f.catId !== undefined && CATEGORIES.some((c) => c.id === Number(f.catId))) {
          updated.catId = Number(f.catId);
        }
        if (f.subCatName !== undefined && f.subCatName !== '') updated.subCatName = f.subCatName;
        if (f.pricingMode === 'unit' || f.pricingMode === 'area') updated.pricingMode = f.pricingMode;
        if (typeof f.price === 'number' && !isNaN(f.price)) updated.price = f.price;
        if (typeof f.costPriceTRY === 'number' && !isNaN(f.costPriceTRY)) updated.costPriceTRY = f.costPriceTRY;
        if (f.descAr !== undefined) updated.descAr = f.descAr;
        if (f.descTr !== undefined) updated.descTr = f.descTr;
        if (f.descEn !== undefined) updated.descEn = f.descEn;
        if (f.expandedDescAr !== undefined) updated.expandedDescAr = f.expandedDescAr;
        if (f.expandedDescTr !== undefined) updated.expandedDescTr = f.expandedDescTr;
        if (f.material !== undefined) updated.material = f.material;
        if (f.prepTime !== undefined) updated.prepTime = f.prepTime;
        if (f.ebat !== undefined) updated.ebat = f.ebat;
        if (f.note !== undefined) updated.note = f.note;
        if (f.marketingBadges !== undefined) updated.marketingBadges = f.marketingBadges;
        if (typeof f.bestSeller === 'boolean') updated.bestSeller = f.bestSeller;
        if (f.keywords !== undefined) updated.keywords = f.keywords;
        if (Array.isArray(f.specifications) && f.specifications.length > 0) updated.specifications = f.specifications;
        if (Array.isArray(f.fileInstructions) && f.fileInstructions.length > 0) updated.fileInstructions = f.fileInstructions;
        if (Array.isArray(f.shippingInfo) && f.shippingInfo.length > 0) updated.shippingInfo = f.shippingInfo;

        if (Array.isArray(f.variants) && f.variants.length > 0) {
          const baseMode: 'unit' | 'area' = updated.pricingMode === 'area' ? 'area' : 'unit';
          const mappedIncoming: Variant[] = f.variants.map((v, idx) => ({
            id: v.id || `${target.id}_ai_v${Date.now().toString().slice(-4)}_${idx}`,
            sku: v.sku || `${target.sku || target.id}-V${idx + 1}`,
            nameAr: v.nameAr || `خيار ${idx + 1}`,
            nameTr: v.nameTr || v.nameAr || `Seçenek ${idx + 1}`,
            pricingMode: v.pricingMode === 'area' ? 'area' : v.pricingMode === 'unit' ? 'unit' : baseMode,
            price: typeof v.price === 'number' ? v.price : Number(updated.price || 0),
            ...(typeof v.costPriceTRY === 'number' ? { costPriceTRY: v.costPriceTRY } : {}),
            ...(v.ebat ? { ebat: v.ebat } : {}),
            ...(v.material ? { material: v.material } : {}),
            ...(v.descAr ? { descAr: v.descAr } : {}),
            ...(v.descTr ? { descTr: v.descTr } : {}),
          }));

          if (f.variantsMode === 'replace') {
            updated.variants = mappedIncoming;
          } else {
            const existingVars = Array.isArray(target.variants) ? [...target.variants] : [];
            for (const inc of mappedIncoming) {
              const matchIdx = existingVars.findIndex(
                (ev) =>
                  (inc.id && ev.id === inc.id) ||
                  (inc.nameAr && ev.nameAr?.trim().toLowerCase() === inc.nameAr.trim().toLowerCase())
              );
              if (matchIdx >= 0) {
                existingVars[matchIdx] = { ...existingVars[matchIdx], ...inc };
              } else {
                existingVars.push(inc);
              }
            }
            updated.variants = existingVars;
          }
        }

        await saveProductToFirestore(updated);
        const nextProducts = products.map((p) => (p.id === target.id ? updated : p));
        const dbIdx = PRODUCTS_DB.findIndex((p) => p.id === target.id);
        if (dbIdx >= 0) PRODUCTS_DB[dbIdx] = updated;

        onProductsUpdated(nextProducts);
        setAppliedActionKeys((prev) => ({ ...prev, [actionKey]: true }));
        showToast?.(
          isAr ? `تم حفظ تعديلات «${updated.nameAr}» مباشرة في المتجر ✓` : `«${updated.nameTr}» güncellendi ve kaydedildi ✓`,
          'success'
        );
      }
    } catch (err: any) {
      showToast?.(err?.message || (isAr ? 'فشل حفظ التعديل في قاعدة البيانات.' : 'Kaydetme başarısız oldu.'), 'error');
    } finally {
      setApplyingActionKey(null);
    }
  };

  const renderActionDiffEntries = (action: ProposedAction) => {
    const f = action.fields || {};
    const target = action.actionType === 'update_product'
      ? products.find((p) => p.id === (action.targetProductId || selectedProductId))
      : null;

    const entries: Array<{ key: string; label: string; before?: string; after: string }> = [];

    const pushField = (key: keyof ProposedProductFields, formatter?: (val: any) => string) => {
      const val = f[key];
      if (val === undefined || val === null || val === '') return;
      if (Array.isArray(val) && val.length === 0) return;

      const formatVal = (v: any) => {
        if (formatter) return formatter(v);
        if (Array.isArray(v)) return v.join(' • ');
        if (typeof v === 'boolean') return v ? (isAr ? 'نعم' : 'Evet') : (isAr ? 'لا' : 'Hayır');
        return String(v);
      };

      const beforeRaw = target ? (target as any)[key] : undefined;
      entries.push({
        key: String(key),
        label: FIELD_LABELS_AR[String(key)] || String(key),
        before: beforeRaw !== undefined && beforeRaw !== '' && (!Array.isArray(beforeRaw) || beforeRaw.length > 0)
          ? formatVal(beforeRaw)
          : undefined,
        after: formatVal(val),
      });
    };

    if (action.actionType === 'create_product') pushField('sku');
    pushField('nameAr');
    pushField('nameTr');
    pushField('catId', (v) => getCategoryLabel(Number(v)));
    pushField('subCatName');
    pushField('pricingMode', (v) => (v === 'area' ? (isAr ? 'بالمتر المربع (m²)' : 'Metrekare (m²)') : (isAr ? 'بالقطعة / المجموعة' : 'Adet / Paket')));
    pushField('price', (v) => `${formatNumberLatin(Number(v))} TL`);
    pushField('costPriceTRY', (v) => `${formatNumberLatin(Number(v))} TL`);
    pushField('material');
    pushField('prepTime');
    pushField('ebat');
    pushField('marketingBadges');
    pushField('bestSeller');
    pushField('descAr');
    pushField('descTr');
    pushField('expandedDescAr');
    pushField('keywords');
    pushField('specifications');
    pushField('fileInstructions');
    pushField('shippingInfo');

    return entries;
  };

  return (
    <div
      className="fixed inset-0 z-[9998] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full max-w-6xl h-[92vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 flex items-center justify-center shrink-0 shadow-md">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0 text-start">
              <h2 className="text-sm sm:text-base font-black tracking-tight truncate">
                {isAr ? 'مصلّح ومستشار الكتالوج بالبرومبت' : 'AI Katalog Danışmanı & Düzenleyici'}
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                {isAr
                  ? 'تشاور حول أي منتج، اقترح وعدّل وأضف خيارات ومنتجات جديدة بحفظ مباشر في المتجر'
                  : 'Ürünler hakkında danışın, öneri alın ve tek tıkla mağazaya kaydedin'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setAppliedActionKeys({});
                }}
                title={isAr ? 'محادثة جديدة' : 'Yeni Sohbet'}
                className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isAr ? 'محادثة جديدة' : 'Temizle'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : 'Kapat'}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-rose-600 text-white flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile Selected Product Toggle Bar */}
        <div className="lg:hidden px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 text-start flex items-center gap-2">
            <Package className="w-4 h-4 text-orange-600 shrink-0" />
            <span className="text-xs font-bold text-slate-800 truncate">
              {selectedProduct
                ? `${selectedProduct.nameAr} (${selectedProduct.sku || selectedProduct.id})`
                : isAr
                ? 'وضع عام / إضافة منتج جديد'
                : 'Genel Mod / Yeni Ürün'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobilePickerOpen((v) => !v)}
            className="text-xs font-bold text-orange-600 bg-orange-50 border border-orange-200 px-2.5 py-1 rounded-lg flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <span>{isAr ? 'تغيير المنتج' : 'Ürün Seç'}</span>
            {mobilePickerOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Main 2-Column Workspace */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Side Panel: Product Picker & Live Product Context */}
          <aside
            className={`${
              mobilePickerOpen ? 'flex max-h-[45vh]' : 'hidden'
            } lg:flex lg:max-h-none lg:w-80 xl:w-96 border-b lg:border-b-0 lg:border-e border-slate-200 bg-slate-50/70 flex-col shrink-0 overflow-hidden`}
          >
            <div className="p-3 border-b border-slate-200/80 space-y-2.5 bg-white">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder={isAr ? 'ابحث باسم المنتج أو كود SKU...' : 'Ürün adı veya SKU ara...'}
                  className="w-full ps-8 pe-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 focus:bg-white focus:border-orange-500 outline-none transition"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedProductId(null);
                  setMobilePickerOpen(false);
                }}
                className={`w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-2 border transition cursor-pointer ${
                  !selectedProductId
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/50'
                }`}
              >
                <PlusCircle className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {isAr ? 'استشارة عامة / إضافة منتج جديد' : 'Genel Danışma / Yeni Ürün Ekle'}
                </span>
              </button>
            </div>

            {/* Active Product Quick Snapshot */}
            {selectedProduct && (
              <div className="p-3 bg-orange-50/70 border-b border-orange-200/70 text-start space-y-1.5 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wide text-orange-700">
                    {isAr ? 'المنتج قيد النقاش حالياً' : 'Seçili Ürün'}
                  </span>
                  <span className="font-mono text-[10px] font-bold bg-white border border-orange-200 text-slate-700 px-1.5 py-0.5 rounded">
                    {selectedProduct.sku || selectedProduct.id}
                  </span>
                </div>
                <p className="text-xs font-extrabold text-slate-900 leading-snug line-clamp-2">
                  {selectedProduct.nameAr}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold text-slate-600 pt-0.5">
                  <span className="bg-white px-2 py-0.5 rounded border border-slate-200">
                    {getCategoryLabel(selectedProduct.catId)}
                  </span>
                  <span className="bg-white px-2 py-0.5 rounded border border-slate-200">
                    {selectedProduct.pricingMode === 'area' ? (isAr ? 'متر مربع (m²)' : 'm²') : (isAr ? 'قطعة' : 'Adet')}
                  </span>
                  <span className="bg-white px-2 py-0.5 rounded border border-slate-200 font-mono text-orange-700">
                    {formatNumberLatin(selectedProduct.price || selectedProduct.variants?.[0]?.price || 0)} TL
                  </span>
                  {(selectedProduct.variants?.length || 0) > 0 && (
                    <span className="bg-white px-2 py-0.5 rounded border border-slate-200 inline-flex items-center gap-1">
                      <Layers className="w-3 h-3 text-indigo-600" />
                      {selectedProduct.variants?.length}
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Scrollable Product List */}
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {filteredProducts.map((p) => {
                const isSelected = p.id === selectedProductId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedProductId(p.id);
                      setMobilePickerOpen(false);
                    }}
                    className={`w-full p-2.5 rounded-xl text-start transition border cursor-pointer ${
                      isSelected
                        ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                        : 'bg-white hover:bg-orange-50/60 text-slate-800 border-slate-200/70 hover:border-orange-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span
                        className={`font-mono text-[10px] font-bold truncate ${
                          isSelected ? 'text-orange-100' : 'text-slate-400'
                        }`}
                      >
                        {p.sku || p.id}
                      </span>
                      <span
                        className={`font-mono text-[10px] font-extrabold shrink-0 ${
                          isSelected ? 'text-white' : 'text-orange-600'
                        }`}
                      >
                        {formatNumberLatin(p.price || p.variants?.[0]?.price || 0)} TL
                      </span>
                    </div>
                    <p className="text-xs font-bold leading-snug line-clamp-2">
                      {isAr ? p.nameAr : p.nameTr || p.nameAr}
                    </p>
                  </button>
                );
              })}
              {filteredProducts.length === 0 && (
                <p className="text-center text-xs text-slate-400 py-8">
                  {isAr ? 'لا توجد منتجات مطابقة للبحث' : 'Eşleşen ürün bulunamadı'}
                </p>
              )}
            </div>
          </aside>

          {/* Main Interactive Consultation Chat Area */}
          <div className="flex-1 min-w-0 flex flex-col bg-white overflow-hidden">
            {/* Messages Scroll Stream */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
              {messages.length === 0 ? (
                <div className="max-w-2xl mx-auto py-4 sm:py-8 text-center space-y-5">
                  <div className="w-14 h-14 rounded-2xl bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center mx-auto">
                    <Sparkles className="w-7 h-7" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-base sm:text-lg font-black text-slate-900">
                      {selectedProduct
                        ? isAr
                          ? `جاهز للتشاور وتعديل: ${selectedProduct.nameAr}`
                          : `Hazır: ${selectedProduct.nameTr}`
                        : isAr
                        ? 'أهلاً بك في مصلّح ومستشار الكتالوج بالبرومبت'
                        : 'AI Katalog Danışmanına Hoş Geldiniz'}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                      {isAr
                        ? 'احكِ معي بشكل طبيعي واشرحلي تفاصيل المنتج أو أرفق صورته، وسأعطيك اقتراحي المهني وأجهزلك التعديل أو الإضافة ببطاقة معاينة جاهزة للحفظ المباشر في المتجر بضغطة زر.'
                        : 'Ürünü doğal bir şekilde anlatın veya fotoğrafını ekleyin; profesyonel öneriler ve tek tıkla kaydedilebilir düzenlemeler hazırlayayım.'}
                    </p>
                  </div>

                  {/* Contextual Starter Prompt Chips */}
                  <div className="grid sm:grid-cols-2 gap-2.5 text-start">
                    {starterPrompts.map((promptText, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSendMessage(promptText)}
                        className="p-3 rounded-xl bg-slate-50 hover:bg-orange-50 border border-slate-200 hover:border-orange-300 text-xs font-bold text-slate-700 hover:text-orange-800 transition cursor-pointer leading-relaxed"
                      >
                        {promptText}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-4 py-3 text-xs sm:text-sm leading-relaxed text-start ${
                        msg.role === 'user'
                          ? 'bg-slate-900 text-white rounded-ee-sm'
                          : msg.error
                          ? 'bg-rose-50 text-rose-800 border border-rose-200 rounded-es-sm'
                          : 'bg-slate-50 text-slate-800 border border-slate-200/90 rounded-es-sm'
                      }`}
                    >
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-2 mb-2">
                          {msg.attachments.map((att, i) =>
                            att.previewUrl ? (
                              <img
                                key={i}
                                src={att.previewUrl}
                                alt={att.name}
                                className="w-16 h-16 rounded-lg object-cover border border-white/20"
                               loading="lazy" decoding="async" width={64} height={64}/>
                            ) : (
                              <span
                                key={i}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/15 text-[11px] font-bold"
                              >
                                <Paperclip className="w-3 h-3" />
                                {att.name}
                              </span>
                            )
                          )}
                        </div>
                      )}
                      <div className="whitespace-pre-wrap">{msg.text}</div>
                    </div>

                    {/* Actionable Proposed Product Edits / Creations */}
                    {msg.proposedActions && msg.proposedActions.length > 0 && (
                      <div className="w-full max-w-[96%] sm:max-w-[88%] mt-3 space-y-3">
                        {msg.proposedActions.map((action, aIdx) => {
                          const actionKey = `${msg.id}_${aIdx}`;
                          const isApplied = Boolean(appliedActionKeys[actionKey]);
                          const isApplying = applyingActionKey === actionKey;
                          const isCreate = action.actionType === 'create_product';
                          const diffEntries = renderActionDiffEntries(action);
                          const variantsList = Array.isArray(action.fields?.variants) ? action.fields.variants : [];

                          return (
                            <div
                              key={actionKey}
                              className={`rounded-2xl border p-4 text-start transition shadow-2xs ${
                                isApplied
                                  ? 'bg-emerald-50/70 border-emerald-300'
                                  : isCreate
                                  ? 'bg-white border-emerald-200'
                                  : 'bg-white border-orange-200'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black shrink-0 ${
                                      isCreate
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : 'bg-orange-100 text-orange-800'
                                    }`}
                                  >
                                    {isCreate ? <PlusCircle className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                                    <span>
                                      {isCreate
                                        ? isAr
                                          ? 'إضافة منتج جديد'
                                          : 'Yeni Ürün Ekle'
                                        : isAr
                                        ? 'تعديل منتج حالي'
                                        : 'Ürün Güncelleme'}
                                    </span>
                                  </span>
                                  <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">
                                    {isAr ? action.summaryAr : action.summaryTr || action.summaryAr}
                                  </h4>
                                </div>

                                <button
                                  type="button"
                                  disabled={isApplied || isApplying}
                                  onClick={() => handleApplyAction(actionKey, action)}
                                  className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition shrink-0 cursor-pointer ${
                                    isApplied
                                      ? 'bg-emerald-600 text-white cursor-default'
                                      : isCreate
                                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs'
                                      : 'bg-orange-600 hover:bg-orange-700 text-white shadow-xs'
                                  }`}
                                >
                                  {isApplying ? (
                                    <>
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      <span>{isAr ? 'جارٍ الحفظ...' : 'Kaydediliyor...'}</span>
                                    </>
                                  ) : isApplied ? (
                                    <>
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>{isAr ? 'تم التطبيق والحفظ ✓' : 'Kaydedildi ✓'}</span>
                                    </>
                                  ) : (
                                    <>
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>{isAr ? 'اعتماد وتطبيق في المتجر' : 'Onayla ve Mağazaya Kaydet'}</span>
                                    </>
                                  )}
                                </button>
                              </div>

                              {/* Diff Table */}
                              {diffEntries.length > 0 && (
                                <div className="space-y-1.5 text-xs">
                                  {diffEntries.map((entry) => (
                                    <div
                                      key={entry.key}
                                      className="grid sm:grid-cols-[150px_1fr] gap-1 sm:gap-3 py-1.5 px-2.5 rounded-lg bg-slate-50/90 border border-slate-100"
                                    >
                                      <span className="font-extrabold text-slate-600">{entry.label}</span>
                                      <div className="space-y-0.5 min-w-0">
                                        {entry.before && entry.before !== entry.after && (
                                          <p className="text-[11px] text-slate-400 line-through break-words">
                                            {entry.before}
                                          </p>
                                        )}
                                        <p className="font-semibold text-slate-900 break-words flex items-start gap-1">
                                          {entry.before && entry.before !== entry.after && (
                                            <ArrowLeftRight className="w-3 h-3 text-orange-500 shrink-0 mt-0.5" />
                                          )}
                                          <span>{entry.after}</span>
                                        </p>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {/* Variants Preview */}
                              {variantsList.length > 0 && (
                                <div className="mt-3 pt-3 border-t border-slate-100">
                                  <p className="text-[11px] font-black text-indigo-700 mb-2 flex items-center gap-1.5">
                                    <Layers className="w-3.5 h-3.5" />
                                    <span>
                                      {isAr
                                        ? `الخيارات / المتغيرات المقترحة (${variantsList.length}) — ${
                                            action.fields.variantsMode === 'replace' ? 'استبدال القائمة' : 'دمج مع الحالية'
                                          }`
                                        : `Önerilen Varyantlar (${variantsList.length})`}
                                    </span>
                                  </p>
                                  <div className="grid sm:grid-cols-2 gap-2">
                                    {variantsList.map((v, vIdx) => (
                                      <div
                                        key={vIdx}
                                        className="p-2.5 rounded-xl bg-indigo-50/50 border border-indigo-200/70 text-xs"
                                      >
                                        <div className="flex items-center justify-between gap-2 mb-0.5">
                                          <span className="font-bold text-slate-900 truncate">{v.nameAr}</span>
                                          {typeof v.price === 'number' && (
                                            <span className="font-mono font-black text-orange-600 shrink-0">
                                              {formatNumberLatin(v.price)} TL
                                            </span>
                                          )}
                                        </div>
                                        {v.nameTr && <p className="text-[11px] text-slate-500 truncate">{v.nameTr}</p>}
                                        {(v.ebat || v.material) && (
                                          <p className="text-[10px] text-slate-500 mt-1">
                                            {[v.ebat, v.material].filter(Boolean).join(' · ')}
                                          </p>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Follow-up Quick Reply Chips */}
                    {msg.role === 'assistant' && msg.quickReplies && msg.quickReplies.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2.5 max-w-[92%]">
                        {msg.quickReplies.map((qr, qIdx) => (
                          <button
                            key={qIdx}
                            type="button"
                            disabled={isSending}
                            onClick={() => handleSendMessage(qr)}
                            className="px-3 py-1.5 rounded-xl bg-orange-50/80 hover:bg-orange-100 border border-orange-200/80 text-orange-800 text-[11px] font-bold transition cursor-pointer disabled:opacity-50"
                          >
                            {qr}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              )}

              {isSending && (
                <div className="flex items-start">
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-xs font-bold text-slate-600 flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
                    <span>{isAr ? 'المستشار يراجع المنتج ويجهز اقتراحاته...' : 'Danışman önerileri hazırlıyor...'}</span>
                  </div>
                </div>
              )}

              <div ref={chatEndRef} />
            </div>

            {/* Bottom Prompt Input Bar */}
            <div className="p-3 sm:p-4 border-t border-slate-200 bg-slate-50/80 shrink-0 space-y-2">
              {pendingAttachments.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {pendingAttachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl p-1.5 pe-2.5 text-xs"
                    >
                      {att.previewUrl ? (
                        <img src={att.previewUrl} alt={att.name} className="w-8 h-8 rounded-lg object-cover"  loading="lazy" decoding="async" width={32} height={32}/>
                      ) : (
                        <Paperclip className="w-4 h-4 text-orange-600 ms-1" />
                      )}
                      <span className="max-w-[140px] truncate font-bold text-slate-700">{att.name}</span>
                      <button
                        type="button"
                        onClick={() => setPendingAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-end gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,.pdf"
                  onChange={handleAttachFiles}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title={isAr ? 'إرفاق صورة منتج أو لائحة أسعار' : 'Görsel veya PDF Ekle'}
                  className="w-10 h-10 rounded-xl bg-white hover:bg-orange-50 border border-slate-200 hover:border-orange-300 text-slate-600 hover:text-orange-600 flex items-center justify-center shrink-0 transition cursor-pointer"
                >
                  <Paperclip className="w-4 h-4" />
                </button>

                <textarea
                  rows={2}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  placeholder={
                    selectedProduct
                      ? isAr
                        ? `احكِ معي عن «${selectedProduct.nameAr}» — اشرحلي تعديلك أو اسألني رأيي...`
                        : `«${selectedProduct.nameTr}» hakkında ne düzenlemek istersiniz?`
                      : isAr
                      ? 'اكتب فكرة منتج جديد أو سؤال عن الكتالوج والأسعار والخيارات...'
                      : 'Yeni ürün fikrinizi veya katalog sorunuzu yazın...'
                  }
                  className="flex-1 bg-white border border-slate-200 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 outline-none resize-none transition"
                />

                <button
                  type="button"
                  disabled={isSending || (!inputText.trim() && pendingAttachments.length === 0)}
                  onClick={() => handleSendMessage()}
                  className="h-10 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-black text-xs flex items-center gap-1.5 shrink-0 transition cursor-pointer shadow-xs"
                >
                  {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span className="hidden sm:inline">{isAr ? 'إرسال' : 'Gönder'}</span>
                </button>
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-400 px-1">
                <span className="inline-flex items-center gap-1">
                  <AlertCircle className="w-3 h-3 text-slate-400" />
                  <span>
                    {isAr
                      ? 'لا يُعدَّل أي منتج تلقائياً إلا بعد مراجعتك والضغط على «اعتماد وتطبيق في المتجر».'
                      : 'Siz «Onayla ve Kaydet» demeden hiçbir ürün otomatik değiştirilmez.'}
                  </span>
                </span>
                <span className="hidden sm:inline font-mono">Enter ↵</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
