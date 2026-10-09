import React, { useState, useMemo, useEffect } from 'react';
import { Product, Variant, Category, Lang, ActivityLog } from '../types';
import { CATEGORIES, PRODUCTS_DB } from '../constants';
import {
  saveProductToFirestore,
  deleteProductFromFirestore,
  saveActivityLogToFirestore
} from '../firebaseService';
import {
  generateProductsXlsxBlob,
  generateProductsCsv,
  syncAndApplyGoogleSheet,
  DEFAULT_GOOGLE_SHEET_ID,
  DEFAULT_GOOGLE_SHEET_URL
} from '../utils/excelProductSync';
import { uploadToCloudinary, getOptimizedImageUrl } from '../utils/cloudinary';
import { authFetch } from '../utils/authFetch';

interface AdminProductManagerProps {
  lang: Lang;
  products: Product[];
  setProducts: React.Dispatch<React.SetStateAction<Product[]>>;
  showToast: (message: string, type: 'success' | 'error' | 'info') => void;
  currentUser?: any;
  onOpenExcelSyncModal: () => void;
  subView?: 'catalog' | 'categories';
  setSubView?: (view: 'catalog' | 'categories') => void;
  openAddProductTrigger?: number;
}

export const AdminProductManager: React.FC<AdminProductManagerProps> = ({
  lang,
  products,
  setProducts,
  showToast,
  currentUser,
  onOpenExcelSyncModal,
  subView = 'catalog',
  setSubView,
  openAddProductTrigger
}) => {
  // Active View Mode synced with prop
  const [activeViewMode, setActiveViewMode] = useState<'catalog' | 'categories'>(subView || 'catalog');
  
  useEffect(() => {
    if (subView) {
      setActiveViewMode(subView);
    }
  }, [subView]);

  // Selected Category expanded in categories view
  const [expandedCatId, setExpandedCatId] = useState<number | null>(null);

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'single' | 'parent' | 'has_variants'>('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>('all');

  // Category Folders Collapsed / Expanded Map
  const [collapsedCategories, setCollapsedCategories] = useState<Record<number, boolean>>({});
  const [isAllCollapsed, setIsAllCollapsed] = useState(false);

  // Count products for each category
  const categoryCounts = useMemo(() => {
    const counts: Record<number, number> = {};
    products.forEach(p => {
      const catId = p.catId || 999;
      counts[catId] = (counts[catId] || 0) + 1;
    });
    return counts;
  }, [products]);

  // Sync state
  const [isSyncingSheets, setIsSyncingSheets] = useState(false);

  // In-Window Product Editor (Modal / Drawer)
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  // Form Fields
  const [formSku, setFormSku] = useState('');
  const [formParentSku, setFormParentSku] = useState('');
  const [formProductType, setFormProductType] = useState<'single' | 'parent' | 'variant' | 'منتج' | 'أب' | 'متغير'>('منتج');
  const [formSubCatName, setFormSubCatName] = useState('');
  const [formCatId, setFormCatId] = useState<number>(1);
  const [formNameAr, setFormNameAr] = useState('');
  const [formNameTr, setFormNameTr] = useState('');
  const [formDescAr, setFormDescAr] = useState('');
  const [formDescTr, setFormDescTr] = useState('');
  const [formImage, setFormImage] = useState('');
  const [formPricingMode, setFormPricingMode] = useState<'unit' | 'area'>('unit');
  const [formPrice, setFormPrice] = useState<number | string>(0);
  const [formCostPriceTRY, setFormCostPriceTRY] = useState<number | string>('');
  const [formCostPriceUSD, setFormCostPriceUSD] = useState<number | string>('');
  const [formSupplier1Name, setFormSupplier1Name] = useState('');
  const [formSupplier1CostTRY, setFormSupplier1CostTRY] = useState<number | string>('');
  const [formSupplier2Name, setFormSupplier2Name] = useState('');
  const [formSupplier2CostTRY, setFormSupplier2CostTRY] = useState<number | string>('');
  const [formSupplier3Name, setFormSupplier3Name] = useState('');
  const [formSupplier3CostTRY, setFormSupplier3CostTRY] = useState<number | string>('');
  const [formEbat, setFormEbat] = useState('');
  const [formUnitNote, setFormUnitNote] = useState('');
  const [formMaterial, setFormMaterial] = useState('');
  const [formPrepTime, setFormPrepTime] = useState('');
  const [formWeightKg, setFormWeightKg] = useState('');
  const [formSeoTitle, setFormSeoTitle] = useState('');
  const [formSupplier, setFormSupplier] = useState('');
  const [formInternalNotes, setFormInternalNotes] = useState('');
  const [formStock, setFormStock] = useState<number | string>(100);
  const [formKeywords, setFormKeywords] = useState('');
  const [formNote, setFormNote] = useState('');
  const [formVariants, setFormVariants] = useState<Variant[]>([]);

  // Trendyol / Marketing Badges States
  const [formFreeShipping, setFormFreeShipping] = useState(false);
  const [formHasCoupon, setFormHasCoupon] = useState(false);
  const [formIsAdvantageous, setFormIsAdvantageous] = useState(false);

  // Image Upload & AI States
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isGeneratingAiDescAr, setIsGeneratingAiDescAr] = useState(false);
  const [isGeneratingAiDescTr, setIsGeneratingAiDescTr] = useState(false);
  const [isGeneratingAiImage, setIsGeneratingAiImage] = useState(false);
  const [aiDraftImage, setAiDraftImage] = useState('');
  const [aiImageStatus, setAiImageStatus] = useState<'pending' | 'approved' | 'rejected' | undefined>(undefined);

  // Variant sub-form state
  const [editingVariantIndex, setEditingVariantIndex] = useState<number | null>(null);
  const [newVarNameAr, setNewVarNameAr] = useState('');
  const [newVarNameTr, setNewVarNameTr] = useState('');
  const [newVarSku, setNewVarSku] = useState('');
  const [newVarPrice, setNewVarPrice] = useState<number | string>(0);
  const [newVarCostTRY, setNewVarCostTRY] = useState<number | string>('');
  const [newVarEbat, setNewVarEbat] = useState('');
  const [newVarMaterial, setNewVarMaterial] = useState('');
  const [newVarStock, setNewVarStock] = useState<number | string>(100);
  const [newVarPricingMode, setNewVarPricingMode] = useState<'unit' | 'area'>('unit');
  const [showVariantForm, setShowVariantForm] = useState(false);

  // Expand / Collapse Category
  const toggleCategoryCollapse = (catId: number) => {
    setCollapsedCategories(prev => ({
      ...prev,
      [catId]: !prev[catId]
    }));
  };

  const toggleAllCategories = () => {
    const nextState = !isAllCollapsed;
    setIsAllCollapsed(nextState);
    const newCollapsedMap: Record<number, boolean> = {};
    CATEGORIES.forEach(c => {
      newCollapsedMap[c.id] = nextState;
    });
    setCollapsedCategories(newCollapsedMap);
  };

  // Deduplicated and accurately mapped products
  const safeUniqueProducts = useMemo(() => {
    const seen = new Set<string>();
    const list: Product[] = [];
    (products || []).forEach(p => {
      if (!p || !p.id) return;
      const key = p.id;
      if (!seen.has(key)) {
        seen.add(key);
        list.push(p);
      }
    });
    return list;
  }, [products]);

  // Filtered Products
  const filteredProducts = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    return safeUniqueProducts.filter(p => {
      // Category filter
      if (selectedCategoryFilter !== 'all' && String(p.catId) !== selectedCategoryFilter) {
        return false;
      }

      // Product Type filter
      if (typeFilter === 'parent' && p.productType !== 'parent' && p.productType !== 'أب') {
        return false;
      }
      if (typeFilter === 'has_variants' && (!p.variants || p.variants.length === 0)) {
        return false;
      }
      if (typeFilter === 'single' && (p.variants && p.variants.length > 0)) {
        return false;
      }

      // Stock filter
      const currentStock = p.stock ?? 100;
      if (stockFilter === 'out_of_stock' && currentStock > 0) return false;
      if (stockFilter === 'low_stock' && (currentStock > 10 || currentStock <= 0)) return false;
      if (stockFilter === 'in_stock' && currentStock <= 10) return false;

      // Text search
      if (!q) return true;

      const nameArMatch = (p.nameAr || '').toLowerCase().includes(q);
      const nameTrMatch = (p.nameTr || '').toLowerCase().includes(q);
      const skuMatch = (p.sku || p.id || '').toLowerCase().includes(q);
      const subCatMatch = (p.subCatName || '').toLowerCase().includes(q);
      const materialMatch = (p.material || '').toLowerCase().includes(q);
      const ebatMatch = (p.ebat || '').toLowerCase().includes(q);
      const keywordsMatch = Array.isArray(p.keywords)
        ? p.keywords.some(k => k.toLowerCase().includes(q))
        : typeof p.keywords === 'string' && p.keywords.toLowerCase().includes(q);

      return nameArMatch || nameTrMatch || skuMatch || subCatMatch || materialMatch || ebatMatch || keywordsMatch;
    });
  }, [safeUniqueProducts, searchQuery, selectedCategoryFilter, typeFilter, stockFilter]);

  // Group filtered products by Category Folder
  const categoryGroups = useMemo(() => {
    const groups: {
      category: Category;
      products: Product[];
      totalVariants: number;
    }[] = [];

    CATEGORIES.forEach(cat => {
      const catProds = filteredProducts.filter(p => p.catId === cat.id);
      if (catProds.length > 0 || (selectedCategoryFilter === String(cat.id) && searchQuery === '')) {
        const totalVariants = catProds.reduce((sum, p) => sum + (p.variants?.length || 0), 0);
        groups.push({
          category: cat,
          products: catProds,
          totalVariants
        });
      }
    });

    // Handle any products with unknown or unmapped categories
    const unmappedProds = filteredProducts.filter(p => !CATEGORIES.some(c => c.id === p.catId));
    if (unmappedProds.length > 0) {
      groups.push({
        category: { id: 999, nameAr: 'تصنيفات أخرى / عامة', nameTr: 'Diğer / Genel', icon: 'fa-box-open' },
        products: unmappedProds,
        totalVariants: unmappedProds.reduce((sum, p) => sum + (p.variants?.length || 0), 0)
      });
    }

    return groups;
  }, [filteredProducts, selectedCategoryFilter, searchQuery]);

  // Export to Desktop (Excel XLSX)
  const handleExportXlsx = () => {
    try {
      const blob = generateProductsXlsxBlob(safeUniqueProducts, CATEGORIES);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const dateStr = new Date().toISOString().split('T')[0];
      link.setAttribute('href', url);
      link.setAttribute('download', `alaa_reklam_products_master_${dateStr}.xlsx`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast(
        lang === 'ar'
          ? `📊 تم تصدير كتالوج المنتجات بالكامل (${safeUniqueProducts.length} منتج) إلى ملف Excel بنجاح!`
          : `📊 Tüm ürün kataloğu (${safeUniqueProducts.length} ürün) Excel olarak dışa aktarıldı!`,
        'success'
      );
    } catch (err: any) {
      console.error('Export Excel error:', err);
      showToast(lang === 'ar' ? '⚠️ حدث خطأ أثناء تصدير ملف الإكسل' : 'Excel indirme hatası', 'error');
    }
  };

  // Direct 1-Click Sync with Google Sheets Primary Source
  const handleSyncWithGoogleSheets = async () => {
    setIsSyncingSheets(true);
    try {
      showToast(
        lang === 'ar'
          ? '⏳ جاري المزامنة مع جدول Google Sheets الرئيسي (ID: 1bQvsUq_bCHiv1hv8Oks5DbTt13vjLkKVaIjJQ1Rkg0s)...'
          : '⏳ Google Sheets tablosundan ana ürün verileri eşitleniyor...',
        'info'
      );

      const result = await syncAndApplyGoogleSheet(DEFAULT_GOOGLE_SHEET_ID, PRODUCTS_DB, true);

      if (result.success) {
        setProducts([...PRODUCTS_DB]);
        const changedDetail = result.changedCount !== undefined
          ? (lang === 'ar' ? ` (${result.changedCount} منتج تم تحديثه في السحابة)` : ` (${result.changedCount} ürün veritabanında güncellendi)`)
          : '';
        showToast(
          lang === 'ar'
            ? `🎉 تمت المزامنة بنجاح! إجمالي المنتجات المعتمدة: ${result.count} منتج${changedDetail}.`
            : `🎉 Eşitleme başarılı! Toplam onaylı ürün: ${result.count}${changedDetail}.`,
          'success'
        );
      } else {
        showToast(
          lang === 'ar'
            ? `⚠️ تعذر إتمام المزامنة: ${result.errors.join(' - ')}`
            : `⚠️ Eşitleme hatası: ${result.errors.join(' - ')}`,
          'error'
        );
      }
    } catch (err: any) {
      console.error('Google Sheet sync error:', err);
      showToast(
        lang === 'ar' ? `⚠️ خطأ في المزامنة: ${err.message || ''}` : `⚠️ Hata: ${err.message || ''}`,
        'error'
      );
    } finally {
      setIsSyncingSheets(false);
    }
  };

  // Open Unified Product Editor
  const handleOpenEditor = (prod?: Product, defaultCatId?: number) => {
    if (prod) {
      setEditingProduct(prod);
      setFormSku(prod.sku || prod.id || '');
      setFormParentSku(prod.parentSku || '');
      setFormProductType(prod.productType || (prod.parentSku ? 'متغير' : (prod.variants && prod.variants.length > 0 ? 'أب' : 'منتج')));
      setFormSubCatName(prod.subCatName || '');
      setFormCatId(prod.catId || 1);
      setFormNameAr(prod.nameAr || '');
      setFormNameTr(prod.nameTr || '');
      setFormDescAr(prod.descAr || '');
      setFormDescTr(prod.descTr || '');
      setFormImage(prod.image || '');
      setFormPricingMode(prod.pricingMode || 'unit');
      setFormPrice(prod.price ?? 0);
      setFormCostPriceTRY(prod.costPriceTRY !== undefined ? prod.costPriceTRY : '');
      setFormCostPriceUSD(prod.costPriceUSD !== undefined ? prod.costPriceUSD : '');
      setFormSupplier1Name(prod.supplier1Name || '');
      setFormSupplier1CostTRY(prod.supplier1CostTRY !== undefined ? prod.supplier1CostTRY : '');
      setFormSupplier2Name(prod.supplier2Name || '');
      setFormSupplier2CostTRY(prod.supplier2CostTRY !== undefined ? prod.supplier2CostTRY : '');
      setFormSupplier3Name(prod.supplier3Name || '');
      setFormSupplier3CostTRY(prod.supplier3CostTRY !== undefined ? prod.supplier3CostTRY : '');
      setFormEbat(prod.ebat || '');
      setFormUnitNote(prod.unitNote || '');
      setFormMaterial(prod.material || '');
      setFormPrepTime(prod.prepTime || '');
      setFormWeightKg(prod.weightKg !== undefined ? String(prod.weightKg) : '');
      setFormSeoTitle(prod.seoTitle || '');
      setFormSupplier(prod.supplier || '');
      setFormInternalNotes(prod.internalNotes || '');
      setFormStock(prod.stock !== undefined ? prod.stock : 100);
      setFormKeywords(Array.isArray(prod.keywords) ? prod.keywords.join(', ') : (prod.keywords || ''));
      setFormNote(prod.note || '');
      setFormVariants(prod.variants ? [...prod.variants] : []);
      setFormFreeShipping(Boolean(prod.freeShipping));
      setFormHasCoupon(Boolean(prod.hasCoupon));
      setFormIsAdvantageous(Boolean(prod.isAdvantageous));
      setAiDraftImage(prod.aiDraftImage || '');
      setAiImageStatus(prod.aiImageStatus);
    } else {
      setEditingProduct(null);
      setFormSku(`SKU-${defaultCatId || 1}-${Date.now().toString().slice(-4)}`);
      setFormParentSku('');
      setFormProductType('منتج');
      setFormSubCatName('');
      setFormCatId(defaultCatId || 1);
      setFormNameAr('');
      setFormNameTr('');
      setFormDescAr('');
      setFormDescTr('');
      setFormImage('https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=600&auto=format&fit=crop');
      setFormPricingMode('unit');
      setFormPrice(100);
      setFormCostPriceTRY('');
      setFormCostPriceUSD('');
      setFormSupplier1Name('');
      setFormSupplier1CostTRY('');
      setFormSupplier2Name('');
      setFormSupplier2CostTRY('');
      setFormSupplier3Name('');
      setFormSupplier3CostTRY('');
      setFormEbat('');
      setFormUnitNote('Adet');
      setFormMaterial('');
      setFormPrepTime('1-2 يوم عمل');
      setFormWeightKg('');
      setFormSeoTitle('');
      setFormSupplier('');
      setFormInternalNotes('');
      setFormStock(100);
      setFormKeywords('');
      setFormNote('');
      setFormVariants([]);
      setFormFreeShipping(false);
      setFormHasCoupon(false);
      setFormIsAdvantageous(false);
      setAiDraftImage('');
      setAiImageStatus(undefined);
    }
    setShowVariantForm(false);
    setEditingVariantIndex(null);
    setIsEditorOpen(true);
  };

  useEffect(() => {
    if (openAddProductTrigger && openAddProductTrigger > 0) {
      handleOpenEditor();
    }
  }, [openAddProductTrigger]);

  // Upload Product Image to Cloudinary
  const handleUploadImageFile = async (file: File) => {
    if (!file) return;
    setIsUploadingImage(true);
    try {
      showToast(lang === 'ar' ? '⏳ جاري رفع وضغط صورة المنتج عبر Cloudinary...' : '⏳ Görsel yükleniyor...', 'info');
      const url = await uploadToCloudinary(file, {
        folder: 'products',
        filename: `prod_${Date.now()}_${file.name.replace(/\s+/g, '_')}`
      });
      setFormImage(url);
      showToast(lang === 'ar' ? '✅ تم رفع الصورة بنجاح!' : '✅ Görsel yüklendi!', 'success');
    } catch (err) {
      console.error('Upload product image error:', err);
      showToast(lang === 'ar' ? '❌ فشل رفع الصورة' : '❌ Görsel yüklenemedi', 'error');
    } finally {
      setIsUploadingImage(false);
    }
  };

  // AI Auto-translate & Description generator via Gemini API
  const handleGenerateAiDescription = async (targetLang: 'ar' | 'tr') => {
    const prodName = targetLang === 'ar' ? (formNameAr || formNameTr) : (formNameTr || formNameAr);
    if (!prodName || !prodName.trim()) {
      showToast(lang === 'ar' ? '⚠️ يرجى كتابة اسم المنتج أولاً.' : '⚠️ Lütfen ürün adını girin.', 'error');
      return;
    }

    if (targetLang === 'ar') setIsGeneratingAiDescAr(true);
    else setIsGeneratingAiDescTr(true);

    try {
      const selectedCat = CATEGORIES.find(c => c.id === Number(formCatId));
      const catLabel = selectedCat ? (lang === 'ar' ? selectedCat.nameAr : selectedCat.nameTr) : '';

      const res = await authFetch('/api/generate-product-description', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productName: prodName,
          category: catLabel,
          keywords: formKeywords,
          lang: targetLang
        })
      });

      const data = await res.json();
      if (!res.ok || !data.description) {
        throw new Error(data.error || 'فشل توليد الوصف');
      }

      if (targetLang === 'ar') {
        setFormDescAr(data.description);
      } else {
        setFormDescTr(data.description);
      }

      showToast(
        lang === 'ar' ? '✨ تم توليد الوصف الذكي بنجاح!' : '✨ AI açıklaması oluşturuldu!',
        'success'
      );
    } catch (err: any) {
      console.error('Error generating product description:', err);
      showToast(lang === 'ar' ? `❌ خطأ في التوليد: ${err.message}` : `❌ Hata: ${err.message}`, 'error');
    } finally {
      if (targetLang === 'ar') setIsGeneratingAiDescAr(false);
      else setIsGeneratingAiDescTr(false);
    }
  };

  // Save Product (Single unified window)
  const handleSaveProductForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formNameAr.trim() || !formNameTr.trim()) {
      showToast(lang === 'ar' ? '⚠️ يرجى إدخال اسم المنتج بالعربية والتركية' : '⚠️ Lütfen hem Arapça hem Türkçe ürün adı girin', 'error');
      return;
    }

    try {
      const isNew = !editingProduct;
      const finalSku = formSku.trim() || `SKU-${formCatId}-${Date.now().toString().slice(-4)}`;
      const prodId = isNew ? finalSku : editingProduct.id;

      // Effective lowest cost calculation
      const s1 = formSupplier1CostTRY !== '' && !isNaN(Number(formSupplier1CostTRY)) ? Number(formSupplier1CostTRY) : undefined;
      const s2 = formSupplier2CostTRY !== '' && !isNaN(Number(formSupplier2CostTRY)) ? Number(formSupplier2CostTRY) : undefined;
      const s3 = formSupplier3CostTRY !== '' && !isNaN(Number(formSupplier3CostTRY)) ? Number(formSupplier3CostTRY) : undefined;
      const supplierCosts = [s1, s2, s3].filter((c): c is number => c !== undefined && c > 0);
      const effectiveCostTRY = supplierCosts.length > 0
        ? Math.min(...supplierCosts)
        : (formCostPriceTRY !== '' && !isNaN(Number(formCostPriceTRY)) ? Number(formCostPriceTRY) : undefined);

      const productPayload: Product = {
        id: prodId,
        sku: finalSku,
        parentSku: formParentSku.trim() || undefined,
        productType: formProductType,
        subCatName: formSubCatName.trim() || undefined,
        catId: Number(formCatId),
        nameAr: formNameAr.trim(),
        nameTr: formNameTr.trim(),
        descAr: formDescAr.trim(),
        descTr: formDescTr.trim() || '',
        image: formImage.trim() || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=600&auto=format&fit=crop',
        aiDraftImage: aiDraftImage || undefined,
        aiImageStatus: aiImageStatus || undefined,
        pricingMode: formPricingMode,
        price: Number(formPrice) || 0,
        freeShipping: formFreeShipping,
        hasCoupon: formHasCoupon,
        isAdvantageous: formIsAdvantageous,
        supplier1Name: formSupplier1Name.trim() || undefined,
        supplier1CostTRY: s1,
        supplier2Name: formSupplier2Name.trim() || undefined,
        supplier2CostTRY: s2,
        supplier3Name: formSupplier3Name.trim() || undefined,
        supplier3CostTRY: s3,
        costPriceTRY: effectiveCostTRY,
        costPriceUSD: formCostPriceUSD !== '' && !isNaN(Number(formCostPriceUSD)) ? Number(formCostPriceUSD) : undefined,
        ebat: formEbat.trim() || undefined,
        unitNote: formUnitNote.trim() || undefined,
        material: formMaterial.trim() || undefined,
        prepTime: formPrepTime.trim() || undefined,
        weightKg: formWeightKg.trim() || undefined,
        seoTitle: formSeoTitle.trim() || undefined,
        supplier: formSupplier.trim() || undefined,
        internalNotes: formInternalNotes.trim() || undefined,
        stock: Number(formStock) || 0,
        note: formNote.trim() || undefined,
        keywords: formKeywords ? formKeywords.split(',').map(k => k.trim()).filter(Boolean) : [],
        variants: formVariants
      };

      await saveProductToFirestore(productPayload);

      // Mutate local array immediately for instantaneous feedback
      setProducts(prev => {
        const idx = prev.findIndex(p => p.id === prodId || p.sku === finalSku);
        if (idx !== -1) {
          const next = [...prev];
          next[idx] = productPayload;
          return next;
        }
        return [productPayload, ...prev];
      });

      // Save Activity Log
      try {
        const adminEmail = currentUser?.email || 'fotoalaa21@gmail.com';
        const logId = `log-prod-${prodId}-${Date.now()}`;
        const activityLog: ActivityLog = {
          id: logId,
          adminEmail,
          actionType: isNew ? 'product_create' : 'product_price_update',
          detailsAr: isNew ? `إضافة منتج جديد: "${productPayload.nameAr}" بسعر ${productPayload.price} TL` : `تعديل بيانات وسعر منتج: "${productPayload.nameAr}"`,
          detailsTr: isNew ? `Yeni ürün eklendi: "${productPayload.nameTr}"` : `Ürün güncellendi: "${productPayload.nameTr}"`,
          timestamp: new Date().toISOString(),
          targetId: prodId
        };
        await saveActivityLogToFirestore(activityLog);
      } catch (_) {}

      showToast(
        lang === 'ar'
          ? `🎉 تم حفظ المنتج "${productPayload.nameAr}" بنجاح!`
          : `🎉 "${productPayload.nameTr}" başarıyla kaydedildi!`,
        'success'
      );

      setIsEditorOpen(false);
    } catch (err: any) {
      console.error('Error saving product:', err);
      showToast(lang === 'ar' ? '⚠️ فشل في حفظ المنتج.' : '⚠️ Ürün kaydedilemedi.', 'error');
    }
  };

  // Delete Product
  const handleDeleteProduct = async (product: Product) => {
    const confirmMsg = lang === 'ar'
      ? `هل أنت متأكد من حذف المنتج "${product.nameAr}" (SKU: ${product.sku || product.id}) نهائياً من قاعدة البيانات؟`
      : `"${product.nameTr}" ürününü silmek istediğinize emin misiniz?`;

    if (!window.confirm(confirmMsg)) return;

    try {
      await deleteProductFromFirestore(product.id);

      setProducts(prev => prev.filter(p => p.id !== product.id));

      showToast(
        lang === 'ar' ? `🗑️ تم حذف المنتج "${product.nameAr}" بنجاح.` : `🗑️ "${product.nameTr}" silindi.`,
        'success'
      );
    } catch (err) {
      console.error('Delete product error:', err);
      showToast(lang === 'ar' ? '⚠️ فشل في حذف المنتج' : '⚠️ Silme başarısız', 'error');
    }
  };

  // Quick Duplicate Product
  const handleDuplicateProduct = async (product: Product) => {
    const newSku = `SKU-${product.catId}-${Date.now().toString().slice(-4)}`;
    const duplicated: Product = {
      ...product,
      id: newSku,
      sku: newSku,
      nameAr: `${product.nameAr} (نسخة)`,
      nameTr: `${product.nameTr} (Kopya)`,
      variants: product.variants ? product.variants.map((v, i) => ({ ...v, id: `${newSku}-v${i + 1}`, sku: `${newSku}-v${i + 1}` })) : []
    };

    try {
      await saveProductToFirestore(duplicated);
      setProducts(prev => [duplicated, ...prev]);
      showToast(
        lang === 'ar' ? `📋 تم تكرار المنتج "${product.nameAr}" بنجاح!` : `📋 Ürün kopyalandı!`,
        'success'
      );
    } catch (err) {
      showToast(lang === 'ar' ? '⚠️ فشل في تكرار المنتج' : '⚠️ Kopyalama başarısız', 'error');
    }
  };

  // Variant Management inside Unified Editor
  const handleSaveVariant = () => {
    if (!newVarNameAr.trim() || !newVarNameTr.trim()) {
      showToast(lang === 'ar' ? 'يرجى إدخال اسم المتغير بالعربية والتركية' : 'Varyant adını girin', 'error');
      return;
    }

    const varId = newVarSku.trim() || `var-${Date.now().toString().slice(-6)}`;
    const varObj: Variant = {
      id: varId,
      sku: newVarSku.trim() || varId,
      nameAr: newVarNameAr.trim(),
      nameTr: newVarNameTr.trim(),
      price: Number(newVarPrice) || 0,
      costPriceTRY: newVarCostTRY !== '' ? Number(newVarCostTRY) : undefined,
      ebat: newVarEbat.trim() || undefined,
      material: newVarMaterial.trim() || undefined,
      stock: Number(newVarStock) || 100,
      pricingMode: newVarPricingMode
    };

    if (editingVariantIndex !== null && editingVariantIndex >= 0) {
      const nextVars = [...formVariants];
      nextVars[editingVariantIndex] = varObj;
      setFormVariants(nextVars);
    } else {
      setFormVariants(prev => [...prev, varObj]);
    }

    // Reset variant form
    setEditingVariantIndex(null);
    setNewVarNameAr('');
    setNewVarNameTr('');
    setNewVarSku('');
    setNewVarPrice(0);
    setNewVarCostTRY('');
    setNewVarEbat('');
    setNewVarMaterial('');
    setNewVarStock(100);
    setShowVariantForm(false);
  };

  const handleEditVariant = (v: Variant, index: number) => {
    setEditingVariantIndex(index);
    setNewVarNameAr(v.nameAr || '');
    setNewVarNameTr(v.nameTr || '');
    setNewVarSku(v.sku || v.id || '');
    setNewVarPrice(v.price ?? 0);
    setNewVarCostTRY(v.costPriceTRY ?? '');
    setNewVarEbat(v.ebat || '');
    setNewVarMaterial(v.material || '');
    setNewVarStock(v.stock ?? 100);
    setNewVarPricingMode(v.pricingMode || 'unit');
    setShowVariantForm(true);
  };

  const handleDeleteVariant = (index: number) => {
    setFormVariants(prev => prev.filter((_, i) => i !== index));
  };

  // Dedicated Full Page Editor View when isEditorOpen is true
  if (isEditorOpen) {
    return (
      <div className="space-y-6 animate-fade-in max-w-7xl mx-auto pb-16 text-start">
        {/* Sticky Top Header Navigation */}
        <div className="bg-white/95 backdrop-blur-md p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-4 sticky top-4 z-40">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsEditorOpen(false)}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-black transition flex items-center gap-2 cursor-pointer border border-slate-200/80 shadow-2xs"
            >
              <i className="fas fa-arrow-right text-xs"></i>
              <span>{lang === 'ar' ? 'العودة لجدول المنتجات' : 'Ürün Listesine Dön'}</span>
            </button>
            <div className="h-6 w-px bg-slate-200 hidden sm:block"></div>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 text-lg shrink-0">
                <i className="fas fa-box-open"></i>
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-black text-slate-900 leading-tight">
                  {editingProduct
                    ? (lang === 'ar' ? `تعديل المنتج: ${editingProduct.nameAr}` : `Ürünü Düzenle: ${editingProduct.nameTr}`)
                    : (lang === 'ar' ? 'إضافة منتج جديد للكتالوج' : 'Yeni Ürün Ekle')}
                </h2>
                <p className="text-xs text-slate-500 font-medium">
                  {lang === 'ar'
                    ? 'صفحة كاملة ومستقلة لإدارة وتحديث بيانات المنتج، الأسعار، المواصفات والخيارات بدون نوافذ منبثقة'
                    : 'Ürün detaylarını tam sayfada yönetin'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsEditorOpen(false)}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-bold transition cursor-pointer"
            >
              {lang === 'ar' ? 'إلغاء' : 'İptal'}
            </button>
            <button
              type="button"
              onClick={() => {
                const formEl = document.getElementById('full-page-product-form') as HTMLFormElement;
                if (formEl) formEl.requestSubmit();
              }}
              className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black shadow-md shadow-emerald-600/20 transition cursor-pointer flex items-center gap-2"
            >
              <i className="fas fa-check text-xs"></i>
              <span>
                {editingProduct
                  ? (lang === 'ar' ? 'حفظ كافة التعديلات' : 'Değişiklikleri Kaydet')
                  : (lang === 'ar' ? 'إضافة المنتج للكتالوج' : 'Ürünü Ekle')}
              </span>
            </button>
          </div>
        </div>

        {/* Main Full Page Form Container */}
        <div className="bg-white rounded-3xl p-6 sm:p-10 border border-slate-200 shadow-sm space-y-8">
          <form id="full-page-product-form" onSubmit={handleSaveProductForm} className="space-y-8 text-xs">
            {/* Section 1: Basic Details */}
            <div className="space-y-4">
              <h4 className="font-black text-slate-900 text-sm flex items-center gap-2 border-b border-slate-100 pb-3">
                <i className="fas fa-info-circle text-emerald-600 text-base"></i>
                <span>{lang === 'ar' ? '1. البيانات الأساسية والهوية' : '1. Temel Bilgiler'}</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'اسم المنتج (العربي) *' : 'Ürün Adı (Arapça) *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formNameAr}
                    onChange={(e) => setFormNameAr(e.target.value)}
                    placeholder="مثال: كرت شخصي فاخر 350 غرام"
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'اسم المنتج (التركي) *' : 'Ürün Adı (Türkçe) *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={formNameTr}
                    onChange={(e) => setFormNameTr(e.target.value)}
                    placeholder="Örn: Lüks Kartvizit 350gr Mat Kuşe"
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'القسم الرئيسي (Folder)' : 'Ana Kategori'}
                  </label>
                  <select
                    value={formCatId}
                    onChange={(e) => setFormCatId(Number(e.target.value))}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  >
                    {CATEGORIES.map(c => (
                      <option key={c.id} value={c.id}>
                        {lang === 'ar' ? c.nameAr : c.nameTr}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'كود المنتج (SKU)' : 'Ürün Kodu (SKU)'}
                  </label>
                  <input
                    type="text"
                    value={formSku}
                    onChange={(e) => setFormSku(e.target.value)}
                    placeholder="SKU-..."
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-mono font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'القسم الفرعي (Sub-Category)' : 'Alt Kategori'}
                  </label>
                  <input
                    type="text"
                    value={formSubCatName}
                    onChange={(e) => setFormSubCatName(e.target.value)}
                    placeholder="مثال: كروت سلفان مطفي، أرمات مضيئة..."
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'نوع المنتج' : 'Ürün Tipi'}
                  </label>
                  <select
                    value={formProductType}
                    onChange={(e) => setFormProductType(e.target.value as any)}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  >
                    <option value="منتج">{lang === 'ar' ? 'منتج عادي مفرد' : 'Tekil Ürün'}</option>
                    <option value="أب">{lang === 'ar' ? 'منتج أب (يحتوي خيارات ومقاسات)' : 'Ana Ürün (Varyantlı)'}</option>
                    <option value="متغير">{lang === 'ar' ? 'متغير تابع لمنتج أب' : 'Alt Varyant'}</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Section 2: Pricing & Print Shop Production Status */}
            <div className="space-y-4">
              <h4 className="font-black text-slate-900 text-sm flex items-center gap-2 border-b border-slate-100 pb-3">
                <i className="fas fa-tag text-emerald-600 text-base"></i>
                <span>{lang === 'ar' ? '2. الأسعار والإنتاج (طباعة حسب الطلب)' : '2. Fiyatlandırma & Baskı Durumu'}</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'سعر البيع (₺TRY) *' : 'Satış Fiyatı (₺TRY) *'}
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-mono font-black text-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'طريقة التسعير' : 'Fiyatlandırma Modu'}
                  </label>
                  <select
                    value={formPricingMode}
                    onChange={(e) => setFormPricingMode(e.target.value as any)}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  >
                    <option value="unit">{lang === 'ar' ? 'بالقطعة / الباقة (Unit)' : 'Adet Başı'}</option>
                    <option value="area">{lang === 'ar' ? 'بالمتر المربع (m² Area)' : 'Metrekare (m²)'}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'سعر التكلفة الداخلي (₺TRY)' : 'Maliyet (₺TRY)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={formCostPriceTRY}
                    onChange={(e) => setFormCostPriceTRY(e.target.value)}
                    placeholder="اختياري"
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-mono text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                {/* Print Shop Availability Dropdown replacing traditional Stock */}
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5 flex items-center justify-between">
                    <span>{lang === 'ar' ? 'حالة التوفر والإنتاج' : 'Baskı & Tedarik Durumu'}</span>
                    <span className="text-[10px] text-emerald-600 font-bold bg-emerald-50 px-1.5 py-0.5 rounded">
                      {lang === 'ar' ? 'خدمة طباعة' : 'Baskı'}
                    </span>
                  </label>
                  <select
                    value={
                      Number(formStock) === 0 ? 'out_of_stock' : Number(formStock) < 9000 ? 'in_stock' : 'on_demand'
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'on_demand') setFormStock(9999);
                      else if (val === 'in_stock') setFormStock(100);
                      else if (val === 'out_of_stock') setFormStock(0);
                    }}
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold bg-emerald-50/60 text-emerald-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  >
                    <option value="on_demand">{lang === 'ar' ? '🖨️ طباعة وتصنيع حسب الطلب (غير محدود)' : '🖨️ İsteğe Bağlı Baskı (Sınırsız)'}</option>
                    <option value="in_stock">{lang === 'ar' ? '⚡ جاهز للتسليم الفوري' : '⚡ Hemen Teslime Hazır'}</option>
                    <option value="out_of_stock">{lang === 'ar' ? '⛔ متوقف موقتاً عن الطباعة' : '⛔ Geçici Olarak Durduruldu'}</option>
                  </select>
                </div>
              </div>

              {/* Supplier Comparison Mini Table */}
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
                <span className="font-bold text-slate-700 text-xs block">
                  {lang === 'ar' ? 'مقارنة أسعار الموردين والمطابع الخارجية (سري للمدير):' : 'Tedarikçi Fiyat Karşılaştırması:'}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <input
                      type="text"
                      placeholder="اسم المورد 1"
                      value={formSupplier1Name}
                      onChange={(e) => setFormSupplier1Name(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs mb-1.5 font-bold"
                    />
                    <input
                      type="number"
                      placeholder="السعر (₺TRY)"
                      value={formSupplier1CostTRY}
                      onChange={(e) => setFormSupplier1CostTRY(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs font-mono"
                    />
                  </div>

                  <div>
                    <input
                      type="text"
                      placeholder="اسم المورد 2"
                      value={formSupplier2Name}
                      onChange={(e) => setFormSupplier2Name(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs mb-1.5 font-bold"
                    />
                    <input
                      type="number"
                      placeholder="السعر (₺TRY)"
                      value={formSupplier2CostTRY}
                      onChange={(e) => setFormSupplier2CostTRY(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs font-mono"
                    />
                  </div>

                  <div>
                    <input
                      type="text"
                      placeholder="اسم المورد 3"
                      value={formSupplier3Name}
                      onChange={(e) => setFormSupplier3Name(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs mb-1.5 font-bold"
                    />
                    <input
                      type="number"
                      placeholder="السعر (₺TRY)"
                      value={formSupplier3CostTRY}
                      onChange={(e) => setFormSupplier3CostTRY(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-lg p-2.5 text-xs font-mono"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Section 3: Technical Specifications */}
            <div className="space-y-4">
              <h4 className="font-black text-slate-900 text-sm flex items-center gap-2 border-b border-slate-100 pb-3">
                <i className="fas fa-ruler-combined text-emerald-600 text-base"></i>
                <span>{lang === 'ar' ? '3. المواصفات الفنية والقياسات' : '3. Teknik Özellikler & Ölçüler'}</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'المقاس / الأبعاد (Ebat)' : 'Ölçü / Ebat'}
                  </label>
                  <input
                    type="text"
                    value={formEbat}
                    onChange={(e) => setFormEbat(e.target.value)}
                    placeholder="مثال: 8.5x5.5 سم أو 50x70 سم"
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'المادة والخامة (Material)' : 'Materyal & Malzeme'}
                  </label>
                  <input
                    type="text"
                    value={formMaterial}
                    onChange={(e) => setFormMaterial(e.target.value)}
                    placeholder="مثال: فينيل ألماني، ورق كوشيه 350غ"
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'وقت التجهيز والتنفيذ' : 'Hazırlık Süresi'}
                  </label>
                  <input
                    type="text"
                    value={formPrepTime}
                    onChange={(e) => setFormPrepTime(e.target.value)}
                    placeholder="مثال: 2-3 أيام عمل"
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'الوحدة / الملاحظة' : 'Birim Notu'}
                  </label>
                  <input
                    type="text"
                    value={formUnitNote}
                    onChange={(e) => setFormUnitNote(e.target.value)}
                    placeholder="مثال: 1000 كرت، قطعة، م²"
                    className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                  />
                </div>
              </div>
            </div>

            {/* Section 4: Options / Variants Manager */}
            <div className="space-y-4 bg-indigo-50/40 border border-indigo-100 rounded-3xl p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center text-base">
                    <i className="fas fa-layer-group"></i>
                  </div>
                  <div>
                    <h4 className="font-black text-indigo-950 text-sm">
                      {lang === 'ar' ? '4. خيارات ومقاسات المنتج (Product Variants & Options)' : '4. Ürün Varyantları'}
                    </h4>
                    <p className="text-xs text-indigo-600 font-medium">
                      {lang === 'ar'
                        ? `لديك (${formVariants.length}) خيار مضاف لهذا المنتج`
                        : `Bu ürüne ait (${formVariants.length}) varyant bulunmaktadır`}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setEditingVariantIndex(null);
                    setNewVarNameAr('');
                    setNewVarNameTr('');
                    setNewVarSku(`${formSku || 'VAR'}-${formVariants.length + 1}`);
                    setNewVarPrice(formPrice);
                    setNewVarCostTRY('');
                    setNewVarEbat(formEbat);
                    setNewVarMaterial(formMaterial);
                    setNewVarStock(9999);
                    setShowVariantForm(true);
                  }}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black transition flex items-center gap-2 cursor-pointer shadow-xs"
                >
                  <i className="fas fa-plus text-xs"></i>
                  <span>{lang === 'ar' ? 'إضافة مقاس / خيار جديد' : 'Yeni Varyant Ekle'}</span>
                </button>
              </div>

              {/* Variant List Table */}
              {formVariants.length > 0 ? (
                <div className="bg-white rounded-2xl border border-indigo-100 overflow-hidden shadow-2xs">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-indigo-50/80 border-b border-indigo-100 text-xs font-black text-indigo-950">
                        <th className="p-3 text-start">{lang === 'ar' ? 'اسم الخيار (عربي / تركي)' : 'Varyant Adı'}</th>
                        <th className="p-3 text-start">{lang === 'ar' ? 'كود SKU' : 'SKU'}</th>
                        <th className="p-3 text-start">{lang === 'ar' ? 'المقاس / الخامة' : 'Ölçü / Materyal'}</th>
                        <th className="p-3 text-start">{lang === 'ar' ? 'سعر البيع' : 'Satış Fiyatı'}</th>
                        <th className="p-3 text-start">{lang === 'ar' ? 'التكلفة' : 'Maliyet'}</th>
                        <th className="p-3 text-start">{lang === 'ar' ? 'حالة التوفر' : 'Durum'}</th>
                        <th className="p-3 text-end">{lang === 'ar' ? 'إجراء' : 'İşlem'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-indigo-50">
                      {formVariants.map((v, i) => (
                        <tr key={i} className="hover:bg-indigo-50/40 transition-colors">
                          <td className="p-3 font-bold text-slate-800">
                            <div>{v.nameAr}</div>
                            <div className="text-[11px] text-slate-400 font-normal">{v.nameTr}</div>
                          </td>
                          <td className="p-3 font-mono font-bold text-slate-600">{v.sku || v.id}</td>
                          <td className="p-3 text-slate-600">{v.ebat || v.material || '-'}</td>
                          <td className="p-3 font-mono font-black text-emerald-600">{v.price} ₺</td>
                          <td className="p-3 font-mono text-slate-500">{v.costPriceTRY ? `${v.costPriceTRY} ₺` : '-'}</td>
                          <td className="p-3 font-mono">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">
                              <i className="fas fa-print text-[10px]"></i>
                              {lang === 'ar' ? 'طباعة حسب الطلب' : 'İsteğe Bağlı'}
                            </span>
                          </td>
                          <td className="p-3 text-end">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleEditVariant(v, i)}
                                className="p-2 text-blue-600 hover:bg-blue-50 rounded-xl transition cursor-pointer"
                              >
                                <i className="fas fa-edit"></i>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteVariant(i)}
                                className="p-2 text-rose-600 hover:bg-rose-50 rounded-xl transition cursor-pointer"
                              >
                                <i className="fas fa-trash"></i>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-slate-500 text-xs italic text-center py-4 bg-white/70 rounded-2xl border border-dashed border-indigo-200">
                  {lang === 'ar'
                    ? 'لا توجد خيارات فرعية لهذا المنتج بعد. يمكنك إضافتها بسهولة عبر الزر أعلاه (مثال: مقاسات مختلفة، خامات، ألوان).'
                    : 'Bu ürüne ait varyant bulunmamaktadır.'}
                </p>
              )}

              {/* Sub-form for adding / editing a variant */}
              {showVariantForm && (
                <div className="bg-white p-5 rounded-2xl border border-indigo-200 space-y-4 mt-3 shadow-md animate-fade-in">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                    <span className="font-black text-slate-900 text-xs flex items-center gap-2">
                      <i className="fas fa-sliders text-indigo-600"></i>
                      {editingVariantIndex !== null ? (lang === 'ar' ? 'تعديل الخيار' : 'Varyantı Düzenle') : (lang === 'ar' ? 'إضافة خيار جديد' : 'Yeni Varyant')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowVariantForm(false)}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <i className="fas fa-times"></i>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-bold text-slate-700 text-xs mb-1">{lang === 'ar' ? 'اسم الخيار (عربي) *' : 'Varyant Adı (Ar)'}</label>
                      <input
                        type="text"
                        value={newVarNameAr}
                        onChange={(e) => setNewVarNameAr(e.target.value)}
                        placeholder="مثال: مقاس 35x50 سم"
                        className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 text-xs mb-1">{lang === 'ar' ? 'اسم الخيار (تركي) *' : 'Varyant Adı (Tr)'}</label>
                      <input
                        type="text"
                        value={newVarNameTr}
                        onChange={(e) => setNewVarNameTr(e.target.value)}
                        placeholder="Örn: 35x50 cm Ebat"
                        className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 text-xs mb-1">{lang === 'ar' ? 'كود SKU للمتغير' : 'Varyant SKU'}</label>
                      <input
                        type="text"
                        value={newVarSku}
                        onChange={(e) => setNewVarSku(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 text-xs mb-1">{lang === 'ar' ? 'سعر البيع (₺TRY)' : 'Fiyat'}</label>
                      <input
                        type="number"
                        value={newVarPrice}
                        onChange={(e) => setNewVarPrice(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-mono font-black text-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 text-xs mb-1">{lang === 'ar' ? 'التكلفة (₺TRY)' : 'Maliyet'}</label>
                      <input
                        type="number"
                        value={newVarCostTRY}
                        onChange={(e) => setNewVarCostTRY(e.target.value)}
                        placeholder="اختياري"
                        className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 text-xs mb-1">{lang === 'ar' ? 'المقاس / الأبعاد' : 'Ölçü'}</label>
                      <input
                        type="text"
                        value={newVarEbat}
                        onChange={(e) => setNewVarEbat(e.target.value)}
                        placeholder="مثال: 50x70 سم"
                        className="w-full border border-slate-200 rounded-xl p-2.5 text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setShowVariantForm(false)}
                      className="px-4 py-2 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold"
                    >
                      {lang === 'ar' ? 'إلغاء' : 'İptal'}
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveVariant}
                      className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                    >
                      {lang === 'ar' ? 'حفظ الخيار' : 'Varyantı Kaydet'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Section 5: Image & Cloudinary / AI */}
            <div className="space-y-4">
              <h4 className="font-black text-slate-900 text-sm flex items-center gap-2 border-b border-slate-100 pb-3">
                <i className="fas fa-image text-emerald-600 text-base"></i>
                <span>{lang === 'ar' ? '5. صورة المنتج (Cloudinary مباشر)' : '5. Ürün Görseli'}</span>
              </h4>

              <div className="space-y-3">
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={formImage}
                    onChange={(e) => setFormImage(e.target.value)}
                    placeholder="https://res.cloudinary.com/..."
                    className="flex-1 border border-slate-200 rounded-xl p-3 text-xs font-mono focus:border-emerald-500 focus:outline-hidden"
                  />
                  <label className="px-5 py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer shrink-0 transition shadow-xs">
                    <i className={`fas ${isUploadingImage ? 'fa-spinner fa-spin text-amber-400' : 'fa-cloud-arrow-up text-amber-400'}`}></i>
                    <span>{lang === 'ar' ? 'رفع صورة جديدة' : 'Görsel Yükle'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={isUploadingImage}
                      onChange={(e) => {
                        if (e.target.files?.[0]) handleUploadImageFile(e.target.files[0]);
                      }}
                    />
                  </label>
                </div>

                {formImage && (
                  <div className="flex items-center gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-200">
                    <img
                      src={getOptimizedImageUrl(formImage, { width: 140, height: 140, quality: 'auto' })}
                      alt="Preview"
                      className="w-20 h-20 object-cover rounded-xl border border-slate-300 shrink-0 shadow-2xs"
                    />
                    <div className="text-xs text-slate-500 overflow-hidden space-y-1">
                      <p className="font-bold text-slate-800">{lang === 'ar' ? 'معاينة الصورة المعتمدة:' : 'Onaylı Görsel Önizleme:'}</p>
                      <p className="truncate font-mono">{formImage}</p>
                      <span className="inline-block px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded-lg text-[10px] font-bold">
                        ⚡ Cloudinary WebP Auto-Compress
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Section 6: Descriptions & AI Translation */}
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
                  <i className="fas fa-pen-nib text-emerald-600 text-base"></i>
                  <span>{lang === 'ar' ? '6. الوصف والشرح التسويقي' : '6. Ürün Açıklaması'}</span>
                </h4>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleGenerateAiDescription('ar')}
                    disabled={isGeneratingAiDescAr}
                    className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <i className={`fas ${isGeneratingAiDescAr ? 'fa-spinner fa-spin' : 'fa-sparkles'}`}></i>
                    <span>{lang === 'ar' ? 'توليد عربي (AI)' : 'Arapça AI'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGenerateAiDescription('tr')}
                    disabled={isGeneratingAiDescTr}
                    className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <i className={`fas ${isGeneratingAiDescTr ? 'fa-spinner fa-spin' : 'fa-sparkles'}`}></i>
                    <span>{lang === 'ar' ? 'توليد تركي (AI)' : 'Türkçe AI'}</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">{lang === 'ar' ? 'الوصف (باللغة العربية)' : 'Açıklama (Arapça)'}</label>
                  <textarea
                    rows={5}
                    value={formDescAr}
                    onChange={(e) => setFormDescAr(e.target.value)}
                    placeholder="اكتب مواصفات المنتج ومميزاته بالتفصيل..."
                    className="w-full border border-slate-200 rounded-xl p-3 text-xs font-medium focus:border-emerald-500 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1.5">{lang === 'ar' ? 'الوصف (باللغة التركية)' : 'Açıklama (Türkçe)'}</label>
                  <textarea
                    rows={5}
                    value={formDescTr}
                    onChange={(e) => setFormDescTr(e.target.value)}
                    placeholder="Ürün özelliklerini detaylı yazın..."
                    className="w-full border border-slate-200 rounded-xl p-3 text-xs font-medium focus:border-emerald-500 focus:outline-hidden"
                  />
                </div>
              </div>
            </div>

            {/* Section 7: Trendyol Badges & Marketing */}
            <div className="space-y-4 bg-slate-50/80 border border-slate-200 rounded-3xl p-5 sm:p-6">
              <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
                <h4 className="font-black text-slate-900 text-sm flex items-center gap-2">
                  <i className="fas fa-tags text-orange-500 text-base"></i>
                  <span>{lang === 'ar' ? '7. شارات العرض والتسويق (Trendyol Badges)' : '7. Pazarlama & Rozet Ayarları'}</span>
                </h4>
                <span className="text-xs text-slate-400 font-medium">
                  {lang === 'ar' ? 'تظهر على صورة المنتج وفي شريط الشراء' : 'Ürün fotoğrafı ve satın alma barında görünür'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                {/* Badge 1: Kargo Bedava */}
                <div 
                  onClick={() => setFormFreeShipping(!formFreeShipping)}
                  className={`border-2 rounded-2xl p-4 cursor-pointer transition flex items-center justify-between ${
                    formFreeShipping ? 'bg-slate-900 border-slate-900 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-sm ${formFreeShipping ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600'}`}>
                      <i className="fas fa-box-open"></i>
                    </div>
                    <div>
                      <p className="font-black text-xs leading-tight">
                        {lang === 'ar' ? 'شحن مجاني' : 'Kargo Bedava'}
                      </p>
                      <p className={`text-[10px] ${formFreeShipping ? 'text-slate-300' : 'text-slate-400'}`}>
                        [ 📦 KARGO BEDAVA ]
                      </p>
                    </div>
                  </div>
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${formFreeShipping ? 'bg-emerald-500 text-white' : 'border border-slate-300'}`}>
                    {formFreeShipping && <i className="fas fa-check"></i>}
                  </div>
                </div>

                {/* Badge 2: Kuponlu Ürün */}
                <div 
                  onClick={() => setFormHasCoupon(!formHasCoupon)}
                  className={`border-2 rounded-2xl p-4 cursor-pointer transition flex items-center justify-between ${
                    formHasCoupon ? 'bg-rose-500 border-rose-500 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-sm ${formHasCoupon ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-600'}`}>
                      <i className="fas fa-ticket-alt"></i>
                    </div>
                    <div>
                      <p className="font-black text-xs leading-tight">
                        {lang === 'ar' ? 'منتج بكوبون' : 'Kuponlu Ürün'}
                      </p>
                      <p className={`text-[10px] ${formHasCoupon ? 'text-rose-100' : 'text-slate-400'}`}>
                        [ 🏷️ KUPONLU ÜRÜN ]
                      </p>
                    </div>
                  </div>
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${formHasCoupon ? 'bg-white text-rose-600 font-bold' : 'border border-slate-300'}`}>
                    {formHasCoupon && <i className="fas fa-check"></i>}
                  </div>
                </div>

                {/* Badge 3: Avantajlı Ürün */}
                <div 
                  onClick={() => setFormIsAdvantageous(!formIsAdvantageous)}
                  className={`border-2 rounded-2xl p-4 cursor-pointer transition flex items-center justify-between ${
                    formIsAdvantageous ? 'bg-purple-700 border-purple-700 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-sm ${formIsAdvantageous ? 'bg-purple-800 text-amber-300' : 'bg-purple-50 text-purple-600'}`}>
                      <i className="fas fa-star"></i>
                    </div>
                    <div>
                      <p className="font-black text-xs leading-tight">
                        {lang === 'ar' ? 'منتج مميز واقتصادي' : 'Avantajlı Ürün'}
                      </p>
                      <p className={`text-[10px] ${formIsAdvantageous ? 'text-purple-200' : 'text-slate-400'}`}>
                        [ ⭐⭐ AVANTAJLI ]
                      </p>
                    </div>
                  </div>
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${formIsAdvantageous ? 'bg-amber-400 text-purple-950 font-bold' : 'border border-slate-300'}`}>
                    {formIsAdvantageous && <i className="fas fa-check"></i>}
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Action Bar */}
            <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-6">
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="px-6 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-black transition cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء والعودة' : 'İptal'}
              </button>
              <button
                type="submit"
                className="px-8 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black shadow-md shadow-emerald-600/20 transition cursor-pointer flex items-center gap-2"
              >
                <i className="fas fa-check"></i>
                <span>{editingProduct ? (lang === 'ar' ? 'حفظ كافة التعديلات' : 'Değişiklikleri Kaydet') : (lang === 'ar' ? 'إضافة المنتج للكتالوج' : 'Ürünü Ekle')}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-start">
      {/* Top Banner & Stats Card */}
      <div className="bg-white border border-slate-200/90 rounded-3xl p-6 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-slate-100 pb-5">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 text-xl shadow-xs">
              <i className="fas fa-boxes-stacked"></i>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-black text-slate-900">
                  {lang === 'ar' ? 'إدارة المنتجات' : 'Ürün Yönetimi'}
                </h2>
                <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 text-[11px] font-black rounded-full">
                  {lang === 'ar' ? 'قائمة تفاعلية' : 'Tablo Görünümü'}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                {lang === 'ar'
                  ? `إجمالي المنتجات المعتمدة: ${safeUniqueProducts.length} منتج | مصدر البيانات: Google Sheets`
                  : `Toplam Onaylı Ürün: ${safeUniqueProducts.length} adet | Ana Kaynak: Google Sheets`}
              </p>
            </div>
          </div>

          {/* Action Buttons Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Export to Desktop (Excel XLSX) */}
            <button
              onClick={handleExportXlsx}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black transition flex items-center gap-2 cursor-pointer shadow-xs shadow-emerald-600/20"
              title={lang === 'ar' ? 'تصدير كافة المنتجات إلى سطح المكتب بصيغة Excel XLSX' : 'Masaüstüne Excel (.xlsx) Olarak İndir'}
            >
              <i className="fas fa-file-excel text-emerald-200 text-sm"></i>
              <span>{lang === 'ar' ? 'تصدير إلى سطح المكتب (Excel)' : 'Excel İndir (.xlsx)'}</span>
            </button>

            {/* Google Sheets Primary Source Sync */}
            <button
              onClick={handleSyncWithGoogleSheets}
              disabled={isSyncingSheets}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white rounded-xl text-xs font-black transition flex items-center gap-2 cursor-pointer shadow-xs"
              title={lang === 'ar' ? 'مزامنة مباشرة مع جدول Google Sheets الرئيسي المعتمد' : 'Google Sheets Ana Kaynak ile Eşitle'}
            >
              <i className={`fas fa-sync-alt ${isSyncingSheets ? 'fa-spin text-amber-400' : 'text-amber-400'}`}></i>
              <span>
                {isSyncingSheets
                  ? (lang === 'ar' ? 'جاري المزامنة...' : 'Eşitleniyor...')
                  : (lang === 'ar' ? 'مزامنة مع Google Sheets' : 'Google Sheets Eşitle')}
              </span>
            </button>

            {/* Advanced Excel Modal Button */}
            <button
              onClick={onOpenExcelSyncModal}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer border border-slate-200"
              title={lang === 'ar' ? 'لوحة المزامنة المتقدمة وإدارة الأعمدة' : 'Gelişmiş Excel Paneli'}
            >
              <i className="fas fa-gear text-slate-500"></i>
              <span>{lang === 'ar' ? 'خيارات متقدمة' : 'Gelişmiş'}</span>
            </button>

            {/* Add New Product Button */}
            <button
              onClick={() => handleOpenEditor()}
              className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl text-xs font-black transition flex items-center gap-2 shadow-sm shadow-emerald-600/20 cursor-pointer"
            >
              <i className="fas fa-plus text-xs"></i>
              <span>{lang === 'ar' ? 'إضافة منتج جديد' : 'Yeni Ürün Ekle'}</span>
            </button>
          </div>
        </div>

        {/* Quick KPI Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 bg-slate-50 border border-slate-100 rounded-2xl">
            <span className="text-[10px] text-slate-400 font-bold block">{lang === 'ar' ? 'إجمالي المنتجات' : 'Toplam Ürün'}</span>
            <span className="text-base font-black text-slate-800 font-mono">{safeUniqueProducts.length}</span>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-100 rounded-2xl">
            <span className="text-[10px] text-slate-400 font-bold block">{lang === 'ar' ? 'الأقسام والمجلدات' : 'Kategori Sayısı'}</span>
            <span className="text-base font-black text-slate-800 font-mono">{CATEGORIES.length}</span>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-100 rounded-2xl">
            <span className="text-[10px] text-slate-400 font-bold block">{lang === 'ar' ? 'الخيارات والمقاسات' : 'Toplam Varyant'}</span>
            <span className="text-base font-black text-indigo-600 font-mono">
              {safeUniqueProducts.reduce((sum, p) => sum + (p.variants?.length || 0), 0)}
            </span>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-100 rounded-2xl">
            <span className="text-[10px] text-slate-400 font-bold block">{lang === 'ar' ? 'المطابق للبحث الحالي' : 'Filtrelenen'}</span>
            <span className="text-base font-black text-emerald-600 font-mono">{filteredProducts.length}</span>
          </div>
        </div>

        {/* Navigation Tabs: Catalog vs Categories */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100">
          <div className="flex items-center gap-2 p-1 bg-slate-100/90 rounded-2xl border border-slate-200/70">
            <button
              type="button"
              onClick={() => {
                setActiveViewMode('catalog');
                if (setSubView) setSubView('catalog');
              }}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                activeViewMode === 'catalog'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200/60'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <i className="fas fa-book-open text-emerald-600"></i>
              <span>{lang === 'ar' ? 'جدول الكتالوج والأسعار' : 'Ürün Kataloğu'}</span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono ${activeViewMode === 'catalog' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                {safeUniqueProducts.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveViewMode('categories');
                if (setSubView) setSubView('categories');
              }}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                activeViewMode === 'categories'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200/60'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <i className="fas fa-tags text-emerald-600"></i>
              <span>{lang === 'ar' ? 'تصفح وإدارة التصنيفات والأقسام' : 'Kategoriler & Bölümler'}</span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono ${activeViewMode === 'categories' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                {CATEGORIES.length}
              </span>
            </button>
          </div>

          {selectedCategoryFilter !== 'all' && (
            <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl text-xs">
              <span className="text-emerald-800 font-bold">
                {lang === 'ar' ? 'القسم المفلتر حالياً:' : 'Filtrelenen:'} {CATEGORIES.find(c => String(c.id) === selectedCategoryFilter)?.nameAr || selectedCategoryFilter}
              </span>
              <button
                type="button"
                onClick={() => setSelectedCategoryFilter('all')}
                className="text-emerald-700 hover:text-emerald-900 font-black text-xs underline cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء التصفية' : 'Temizle'}
              </button>
            </div>
          )}
        </div>

        {/* Search, Filter & View Controls Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pt-2">
          {/* Search Input */}
          <div className="relative flex-1">
            <i className="fas fa-search absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={lang === 'ar' ? 'بحث فوري باسم المنتج، كود SKU، الخامة، أو الكلمات المفتاحية...' : 'Ürün adı, SKU veya materyal ile anında ara...'}
              className="w-full pl-9 pr-9 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 placeholder:text-slate-400 focus:outline-hidden focus:bg-white focus:border-emerald-500 transition shadow-2xs"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
              >
                <i className="fas fa-times"></i>
              </button>
            )}
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Category Filter */}
            <select
              value={selectedCategoryFilter}
              onChange={(e) => setSelectedCategoryFilter(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-hidden focus:border-emerald-500"
            >
              <option value="all">{lang === 'ar' ? '📁 كل الأقسام والمجلدات' : 'Tüm Kategoriler'}</option>
              {CATEGORIES.map(c => (
                <option key={c.id} value={String(c.id)}>
                  {lang === 'ar' ? c.nameAr : c.nameTr}
                </option>
              ))}
            </select>

            {/* Product Type Filter */}
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as any)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-hidden focus:border-emerald-500"
            >
              <option value="all">{lang === 'ar' ? '📦 كل الأنواع' : 'Tüm Tipler'}</option>
              <option value="has_variants">{lang === 'ar' ? '✨ منتجات بها خيارات/مقاسات' : 'Varyantlı Ürünler'}</option>
              <option value="parent">{lang === 'ar' ? '👑 منتج أب رئيسي' : 'Ana Ürün'}</option>
              <option value="single">{lang === 'ar' ? '🔹 منتج مفرد' : 'Tekil Ürün'}</option>
            </select>

            {/* Stock / Availability Filter */}
            <select
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value as any)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700 focus:outline-hidden focus:border-emerald-500"
            >
              <option value="all">{lang === 'ar' ? '📊 كل حالات التوفر والإنتاج' : 'Tüm Durumlar'}</option>
              <option value="in_stock">{lang === 'ar' ? '🖨️ طباعة حسب الطلب / متوفر' : 'Baskı / Stokta Var'}</option>
              <option value="low_stock">{lang === 'ar' ? '⚡ كمية محدودة' : 'Sınırlı Stok'}</option>
              <option value="out_of_stock">{lang === 'ar' ? '⛔ متوقف موقتاً عن الطباعة' : 'Durduruldu'}</option>
            </select>

            {/* Expand / Collapse All Folders */}
            <button
              onClick={toggleAllCategories}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer"
              title={isAllCollapsed ? (lang === 'ar' ? 'فتح جميع المجلدات' : 'Tümünü Aç') : (lang === 'ar' ? 'طي جميع المجلدات' : 'Tümünü Daralt')}
            >
              <i className={`fas ${isAllCollapsed ? 'fa-folder-open text-amber-500' : 'fa-folder text-slate-500'}`}></i>
              <span>{isAllCollapsed ? (lang === 'ar' ? 'فتح الكل' : 'Genişlet') : (lang === 'ar' ? 'طي الكل' : 'Daralt')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Categories Grid View or Collapsible Folders */}
      {(activeViewMode === 'categories' || subView === 'categories') ? (
        <div className="space-y-6 animate-fade-in">
          {/* Header Banner for Categories Hub */}
          <div className="bg-gradient-to-r from-emerald-900 to-teal-950 text-white rounded-3xl p-6 sm:p-7 border border-emerald-800/80 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-black">
                <i className="fas fa-tags"></i>
                <span>{lang === 'ar' ? 'دليل وأقسام متجر شركة علاء' : 'Kategori Kataloğu'}</span>
              </div>
              <h2 className="text-xl font-black text-white">
                {lang === 'ar' ? 'تصفح وإدارة كافة الأقسام والتصنيفات' : 'Tüm Kategorileri Yönet ve Filtrele'}
              </h2>
              <p className="text-xs text-emerald-200/80 max-w-xl">
                {lang === 'ar'
                  ? 'يمكنك استعراض منتجات كل قسم بشكل مباشر، تصفية المنتجات في الكتالوج، أو إضافة منتج جديد مباشرة داخل أي قسم.'
                  : 'Kategorilerdeki ürünleri doğrudan inceleyin veya belirli bir kategoriye yeni ürün ekleyin.'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveViewMode('catalog');
                  if (setSubView) setSubView('catalog');
                }}
                className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-black transition border border-white/20 flex items-center gap-2 cursor-pointer"
              >
                <i className="fas fa-book-open"></i>
                <span>{lang === 'ar' ? 'الذهاب للكتالوج الشامل' : 'Kataloğa Dön'}</span>
              </button>
            </div>
          </div>

          {/* Categories Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {CATEGORIES.map(category => {
              const prodCount = categoryCounts[category.id] || 0;
              const isExpanded = expandedCatId === category.id;
              const catProds = products.filter(p => p.catId === category.id);

              return (
                <div 
                  key={category.id}
                  className={`bg-white border rounded-3xl p-5 shadow-xs transition-all flex flex-col justify-between group space-y-4 text-start relative overflow-hidden ${
                    isExpanded ? 'border-emerald-500 ring-2 ring-emerald-500/20 shadow-md' : 'border-slate-200 hover:border-emerald-400'
                  }`}
                >
                  {/* Accent Background Decoration */}
                  <div className="absolute -right-6 -bottom-6 w-20 h-20 bg-emerald-50/40 rounded-full group-hover:scale-125 transition-transform pointer-events-none"></div>

                  <div className="flex items-start justify-between">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 text-lg shadow-xs group-hover:bg-emerald-600 group-hover:text-white transition-all">
                      <i className={`fas ${category.icon || 'fa-folder'}`}></i>
                    </div>
                    <span className="px-2.5 py-0.5 bg-slate-100 text-slate-700 text-[10px] font-black rounded-full font-mono">
                      ID: {category.id}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <h3 className="text-sm font-black text-slate-900 leading-snug group-hover:text-emerald-700 transition-colors">
                      {lang === 'ar' ? category.nameAr : category.nameTr}
                    </h3>
                    <p className="text-[11px] text-slate-500 font-bold">
                      {lang === 'ar' ? `${prodCount} منتج معتمد داخل القسم` : `${prodCount} Onaylı Ürün`}
                    </p>
                  </div>

                  {/* Quick Action Buttons */}
                  <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCategoryFilter(String(category.id));
                          setActiveViewMode('catalog');
                          if (setSubView) setSubView('catalog');
                        }}
                        className="flex-1 py-2 px-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-black text-[11px] rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
                        title={lang === 'ar' ? 'عرض في جدول الكتالوج' : 'Katalogda Gör'}
                      >
                        <i className="fas fa-list text-[10px]"></i>
                        <span>{lang === 'ar' ? 'عرض بالكتالوج' : 'Katalog'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setExpandedCatId(isExpanded ? null : category.id)}
                        className={`py-2 px-3 font-black text-[11px] rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer ${
                          isExpanded ? 'bg-slate-900 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        }`}
                        title={lang === 'ar' ? 'استعراض سريع للمنتجات' : 'Hızlı İncele'}
                      >
                        <i className={`fas ${isExpanded ? 'fa-chevron-up' : 'fa-eye'} text-[10px]`}></i>
                        <span>{isExpanded ? (lang === 'ar' ? 'إغلاق' : 'Kapat') : (lang === 'ar' ? 'معاينة' : 'İncele')}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenEditor(undefined, category.id)}
                      className="w-full py-1.5 text-center text-[10px] text-slate-500 hover:text-emerald-700 font-black hover:underline flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <i className="fas fa-plus text-[9px]"></i>
                      <span>{lang === 'ar' ? '+ إضافة منتج داخل هذا القسم' : '+ Bu Kategoriye Ürün Ekle'}</span>
                    </button>
                  </div>

                  {/* Inline Expanded Product Preview */}
                  {isExpanded && (
                    <div className="mt-2 pt-3 border-t border-slate-200 space-y-2 max-h-56 overflow-y-auto custom-scrollbar animate-fade-in bg-slate-50 p-2.5 rounded-2xl">
                      <div className="text-[10px] font-black text-slate-700 flex items-center justify-between">
                        <span>{lang === 'ar' ? 'منتجات هذا القسم:' : 'Kategori Ürünleri:'}</span>
                        <span className="font-mono text-emerald-700 font-bold">{catProds.length}</span>
                      </div>
                      {catProds.length === 0 ? (
                        <p className="text-[10px] text-slate-400 py-2 text-center">
                          {lang === 'ar' ? 'لا توجد منتجات مسجلة في هذا القسم حالياً' : 'Bu kategoride ürün yok'}
                        </p>
                      ) : (
                        catProds.map(p => (
                          <div 
                            key={p.id}
                            className="flex items-center justify-between gap-2 p-1.5 bg-white rounded-xl border border-slate-200/80 hover:border-emerald-300 transition"
                          >
                            <div className="flex items-center gap-2 overflow-hidden">
                              {p.image ? (
                                <img src={p.image} alt={p.nameAr} className="w-7 h-7 object-cover rounded-lg shrink-0 border border-slate-200" referrerPolicy="no-referrer" />
                              ) : (
                                <div className="w-7 h-7 bg-slate-100 rounded-lg flex items-center justify-center text-slate-400 text-xs shrink-0"><i className="fas fa-box"></i></div>
                              )}
                              <div className="overflow-hidden">
                                <p className="text-[11px] font-black text-slate-800 truncate">{lang === 'ar' ? p.nameAr : p.nameTr}</p>
                                <p className="text-[9px] text-slate-500 font-mono">{p.price} TL</p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleOpenEditor(p)}
                              className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[10px] font-bold shrink-0 cursor-pointer"
                            >
                              <i className="fas fa-edit"></i>
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
        {categoryGroups.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-3xl p-12 text-center space-y-3">
            <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mx-auto text-2xl">
              <i className="fas fa-search"></i>
            </div>
            <h3 className="text-base font-black text-slate-800">
              {lang === 'ar' ? 'لا توجد منتجات مطابقة لخيارات البحث' : 'Aramanızla eşleşen ürün bulunamadı'}
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {lang === 'ar'
                ? 'جرب البحث بكلمات أخرى أو قم بإلغاء التصفيات الحالية لعرض كافة المنتجات.'
                : 'Filtreleri sıfırlayarak tüm ürünleri görüntüleyebilirsiniz.'}
            </p>
            <button
              onClick={() => {
                setSearchQuery('');
                setSelectedCategoryFilter('all');
                setTypeFilter('all');
                setStockFilter('all');
              }}
              className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition"
            >
              {lang === 'ar' ? 'إعادة ضبط البحث' : 'Filtreleri Sıfırla'}
            </button>
          </div>
        ) : (
          categoryGroups.map(({ category, products: groupProds, totalVariants }) => {
            const isCollapsed = !!collapsedCategories[category.id];

            return (
              <div
                key={category.id}
                className="bg-white border border-slate-200/90 rounded-3xl shadow-xs overflow-hidden transition-all duration-200"
              >
                {/* Collapsible Folder Header */}
                <div
                  onClick={() => toggleCategoryCollapse(category.id)}
                  className="px-6 py-4 bg-slate-50/80 hover:bg-slate-100/80 border-b border-slate-200/70 flex items-center justify-between gap-4 cursor-pointer select-none transition"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-emerald-600 text-sm shadow-2xs">
                      <i className={`fas ${category.icon || 'fa-folder'}`}></i>
                    </div>
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h3 className="text-sm font-black text-slate-900">
                          {lang === 'ar' ? category.nameAr : category.nameTr}
                        </h3>
                        <span className="px-2 py-0.5 bg-slate-200/80 text-slate-700 text-[10px] font-black rounded-lg font-mono">
                          {groupProds.length} {lang === 'ar' ? 'منتج' : 'ürün'}
                        </span>
                        {totalVariants > 0 && (
                          <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-100 text-[10px] font-bold rounded-lg font-mono">
                            {totalVariants} {lang === 'ar' ? 'خيار/مقاس' : 'varyant'}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 font-mono">
                        Folder ID: {category.id} | {lang === 'ar' ? category.nameTr : category.nameAr}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => handleOpenEditor(undefined, category.id)}
                      className="px-3 py-1.5 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-bold transition flex items-center gap-1 shadow-2xs"
                      title={lang === 'ar' ? 'إضافة منتج داخل هذا القسم' : 'Bu kategoriye ürün ekle'}
                    >
                      <i className="fas fa-plus text-[10px]"></i>
                      <span className="hidden sm:inline">{lang === 'ar' ? 'إضافة هنا' : 'Ekle'}</span>
                    </button>

                    <button
                      onClick={() => toggleCategoryCollapse(category.id)}
                      className="w-8 h-8 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-500 flex items-center justify-center transition shadow-2xs"
                    >
                      <i className={`fas ${isCollapsed ? 'fa-chevron-down' : 'fa-chevron-up'} text-xs`}></i>
                    </button>
                  </div>
                </div>

                {/* Collapsible Content: Sleek Table */}
                {!isCollapsed && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-start">
                      <thead>
                        <tr className="bg-slate-50/50 border-b border-slate-200/60 text-[11px] font-black text-slate-500 uppercase tracking-wider">
                          <th className="px-4 py-3 text-start w-16">{lang === 'ar' ? 'الصورة' : 'Görsel'}</th>
                          <th className="px-4 py-3 text-start">{lang === 'ar' ? 'اسم المنتج & القسم الفرعي' : 'Ürün Adı & Alt Kategori'}</th>
                          <th className="px-4 py-3 text-start w-32">{lang === 'ar' ? 'كود SKU' : 'SKU'}</th>
                          <th className="px-4 py-3 text-start w-28">{lang === 'ar' ? 'سعر البيع (₺)' : 'Satış Fiyatı'}</th>
                          <th className="px-4 py-3 text-start w-28">{lang === 'ar' ? 'التكلفة (₺)' : 'Maliyet'}</th>
                          <th className="px-4 py-3 text-start w-32">{lang === 'ar' ? 'حالة التوفر والإنتاج' : 'Baskı & Durum'}</th>
                          <th className="px-4 py-3 text-start w-28">{lang === 'ar' ? 'الخيارات' : 'Varyantlar'}</th>
                          <th className="px-4 py-3 text-end w-36">{lang === 'ar' ? 'إجراءات' : 'İşlemler'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {groupProds.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="px-4 py-8 text-center text-slate-400 font-bold">
                              {lang === 'ar' ? 'لا توجد منتجات في هذا المجلد بعد' : 'Bu kategoride henüz ürün yok'}
                            </td>
                          </tr>
                        ) : (
                          groupProds.map((prod) => {
                            const variantsCount = prod.variants?.length || 0;
                            const hasVariants = variantsCount > 0;
                            const stockCount = prod.stock ?? 100;

                            return (
                              <tr
                                key={prod.id}
                                className="hover:bg-slate-50/80 transition-colors group"
                              >
                                {/* Thumbnail Image */}
                                <td className="px-4 py-3 align-middle">
                                  <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden relative group/img">
                                    <img
                                      src={getOptimizedImageUrl(prod.image, { width: 90, height: 90, quality: 'auto' })}
                                      alt={prod.nameAr}
                                      className="w-full h-full object-cover"
                                      loading="lazy"
                                    />
                                    {prod.aiImageStatus === 'approved' && (
                                      <span className="absolute bottom-0.5 right-0.5 bg-emerald-500 text-white text-[8px] px-1 rounded-sm font-bold">
                                        AI
                                      </span>
                                    )}
                                  </div>
                                </td>

                                {/* Product Name & Subcategory */}
                                <td className="px-4 py-3 align-middle">
                                  <div className="space-y-0.5">
                                    <div className="flex items-center gap-2">
                                      <span className="font-black text-slate-900 text-xs">
                                        {lang === 'ar' ? prod.nameAr : prod.nameTr}
                                      </span>
                                      {prod.productType === 'parent' && (
                                        <span className="px-1.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-200 text-[9px] font-bold rounded">
                                          {lang === 'ar' ? 'منتج أب' : 'Ana Ürün'}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-400 font-medium">
                                      {lang === 'ar' ? prod.nameTr : prod.nameAr}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                      {prod.subCatName && (
                                        <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                                          {prod.subCatName}
                                        </span>
                                      )}
                                      {prod.ebat && (
                                        <span className="text-[10px] text-slate-500 font-mono">
                                          📐 {prod.ebat}
                                        </span>
                                      )}
                                      {prod.material && (
                                        <span className="text-[10px] text-slate-500">
                                          🏷️ {prod.material}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </td>

                                {/* SKU / Code */}
                                <td className="px-4 py-3 align-middle">
                                  <span className="font-mono text-xs font-bold text-slate-600 bg-slate-100 px-2 py-1 rounded-md">
                                    {prod.sku || prod.id}
                                  </span>
                                  {prod.parentSku && (
                                    <p className="text-[10px] text-slate-400 font-mono mt-1">
                                      Parent: {prod.parentSku}
                                    </p>
                                  )}
                                </td>

                                {/* Selling Price */}
                                <td className="px-4 py-3 align-middle">
                                  <div className="font-mono font-black text-emerald-600 text-xs">
                                    {(Number(prod.price) || 0).toLocaleString()} ₺
                                  </div>
                                  <span className="text-[10px] text-slate-400">
                                    {prod.pricingMode === 'area' ? 'لكل م²' : (prod.unitNote || 'لكل قطعة')}
                                  </span>
                                </td>

                                {/* Wholesale / Cost Price */}
                                <td className="px-4 py-3 align-middle">
                                  {prod.costPriceTRY ? (
                                    <div>
                                      <span className="font-mono font-bold text-slate-700 text-xs">
                                        {prod.costPriceTRY.toLocaleString()} ₺
                                      </span>
                                      {prod.supplier1Name && (
                                        <p className="text-[10px] text-slate-400 truncate max-w-[100px]" title={prod.supplier1Name}>
                                          {prod.supplier1Name}
                                        </p>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-[10px] text-slate-400 font-medium">-</span>
                                  )}
                                </td>

                                {/* Stock Status */}
                                <td className="px-4 py-3 align-middle">
                                  <span
                                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold ${
                                      stockCount === 0
                                        ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                        : stockCount >= 9000
                                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                        : 'bg-blue-50 text-blue-800 border border-blue-200'
                                    }`}
                                  >
                                    <i className={`fas ${
                                      stockCount === 0 ? 'fa-ban text-rose-500' : stockCount >= 9000 ? 'fa-print text-emerald-600' : 'fa-check-circle text-blue-500'
                                    }`}></i>
                                    <span>
                                      {stockCount === 0
                                        ? (lang === 'ar' ? 'متوقف موقتاً' : 'Durduruldu')
                                        : stockCount >= 9000
                                        ? (lang === 'ar' ? 'طباعة حسب الطلب' : 'İsteğe Bağlı Baskı')
                                        : (lang === 'ar' ? `جاهز (${stockCount})` : `Stokta (${stockCount})`)}
                                    </span>
                                  </span>
                                </td>

                                {/* Variants / Options Count */}
                                <td className="px-4 py-3 align-middle">
                                  {hasVariants ? (
                                    <button
                                      onClick={() => handleOpenEditor(prod)}
                                      className="inline-flex items-center gap-1.5 px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-[10px] font-black transition cursor-pointer"
                                      title={lang === 'ar' ? 'عرض وتعديل الخيارات' : 'Varyantları Düzenle'}
                                    >
                                      <i className="fas fa-layer-group text-[10px]"></i>
                                      <span>{variantsCount} {lang === 'ar' ? 'خيارات' : 'seçenek'}</span>
                                    </button>
                                  ) : (
                                    <button
                                      onClick={() => handleOpenEditor(prod)}
                                      className="text-[10px] text-slate-400 hover:text-indigo-600 font-medium transition cursor-pointer"
                                    >
                                      + {lang === 'ar' ? 'إضافة خيارات' : 'Varyant Ekle'}
                                    </button>
                                  )}
                                </td>

                                {/* Action Buttons */}
                                <td className="px-4 py-3 align-middle text-end">
                                  <div className="flex items-center justify-end gap-1.5">
                                    {/* Edit Button */}
                                    <button
                                      onClick={() => handleOpenEditor(prod)}
                                      className="p-2 bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-600 rounded-xl text-xs transition cursor-pointer"
                                      title={lang === 'ar' ? 'تعديل كافة بيانات المنتج والخيارات' : 'Düzenle'}
                                    >
                                      <i className="fas fa-pen-to-square"></i>
                                    </button>

                                    {/* Duplicate Button */}
                                    <button
                                      onClick={() => handleDuplicateProduct(prod)}
                                      className="p-2 bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-600 rounded-xl text-xs transition cursor-pointer"
                                      title={lang === 'ar' ? 'تكرار المنتج' : 'Kopyala'}
                                    >
                                      <i className="fas fa-copy"></i>
                                    </button>

                                    {/* Delete Button */}
                                    <button
                                      onClick={() => handleDeleteProduct(prod)}
                                      className="p-2 bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 rounded-xl text-xs transition cursor-pointer"
                                      title={lang === 'ar' ? 'حذف المنتج' : 'Sil'}
                                    >
                                      <i className="fas fa-trash-can"></i>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })
        )}
        </div>
      )}

      {/* UNIFIED SINGLE-WINDOW PRODUCT & OPTIONS EDITOR MODAL (Disabled in favor of full page editor) */}
      {false && (
        <div className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 text-start">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-6 shadow-2xl border border-slate-100 space-y-6 my-auto animate-scale-up max-h-[92vh] overflow-y-auto custom-scrollbar">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 text-lg">
                  <i className="fas fa-box-open"></i>
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    {editingProduct
                      ? (lang === 'ar' ? `تعديل المنتج: ${editingProduct.nameAr}` : `Ürünü Düzenle: ${editingProduct.nameTr}`)
                      : (lang === 'ar' ? 'إضافة منتج جديد للكتالوج' : 'Yeni Ürün Ekle')}
                  </h3>
                  <p className="text-xs text-slate-400 font-medium">
                    {lang === 'ar'
                      ? 'نافذة شاملة لإدارة الأسعار، الخيارات والمقاسات، الموردين والصور في مكان واحد'
                      : 'Tüm ürün detayları ve varyantları tek pencereden yönetin'}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setIsEditorOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-400 hover:text-slate-600 flex items-center justify-center transition cursor-pointer"
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            </div>

            <form onSubmit={handleSaveProductForm} className="space-y-6 text-xs">
              {/* Section 1: Basic Details */}
              <div className="space-y-3">
                <h4 className="font-black text-slate-900 text-xs flex items-center gap-2 border-b border-slate-100 pb-2">
                  <i className="fas fa-info-circle text-emerald-600"></i>
                  <span>{lang === 'ar' ? '1. البيانات الأساسية والهوية' : '1. Temel Bilgiler'}</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'اسم المنتج (العربي) *' : 'Ürün Adı (Arapça) *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={formNameAr}
                      onChange={(e) => setFormNameAr(e.target.value)}
                      placeholder="مثال: كرت شخصي فاخر 350 غرام"
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold focus:border-emerald-500 focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'اسم المنتج (التركي) *' : 'Ürün Adı (Türkçe) *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={formNameTr}
                      onChange={(e) => setFormNameTr(e.target.value)}
                      placeholder="Örn: Lüks Kartvizit 350gr Mat Kuşe"
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold focus:border-emerald-500 focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'القسم الرئيسي (Folder)' : 'Ana Kategori'}
                    </label>
                    <select
                      value={formCatId}
                      onChange={(e) => setFormCatId(Number(e.target.value))}
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold bg-slate-50 focus:border-emerald-500 focus:outline-hidden"
                    >
                      {CATEGORIES.map(c => (
                        <option key={c.id} value={c.id}>
                          {lang === 'ar' ? c.nameAr : c.nameTr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'كود المنتج (SKU)' : 'Ürün Kodu (SKU)'}
                    </label>
                    <input
                      type="text"
                      value={formSku}
                      onChange={(e) => setFormSku(e.target.value)}
                      placeholder="SKU-..."
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-mono font-bold focus:border-emerald-500 focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'القسم الفرعي (Sub-Category)' : 'Alt Kategori'}
                    </label>
                    <input
                      type="text"
                      value={formSubCatName}
                      onChange={(e) => setFormSubCatName(e.target.value)}
                      placeholder="مثال: كروت سلفان مطفي، أرمات مضيئة..."
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold focus:border-emerald-500 focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'نوع المنتج' : 'Ürün Tipi'}
                    </label>
                    <select
                      value={formProductType}
                      onChange={(e) => setFormProductType(e.target.value as any)}
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold bg-slate-50 focus:border-emerald-500 focus:outline-hidden"
                    >
                      <option value="منتج">{lang === 'ar' ? 'منتج عادي مفرد' : 'Tekil Ürün'}</option>
                      <option value="أب">{lang === 'ar' ? 'منتج أب (يحتوي خيارات ومقاسات)' : 'Ana Ürün (Varyantlı)'}</option>
                      <option value="متغير">{lang === 'ar' ? 'متغير تابع لمنتج أب' : 'Alt Varyant'}</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Section 2: Pricing & Wholesale Cost */}
              <div className="space-y-3">
                <h4 className="font-black text-slate-900 text-xs flex items-center gap-2 border-b border-slate-100 pb-2">
                  <i className="fas fa-tag text-emerald-600"></i>
                  <span>{lang === 'ar' ? '2. الأسعار والتكلفة وهوامش الربح' : '2. Fiyatlandırma & Maliyet'}</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'سعر البيع (₺TRY) *' : 'Satış Fiyatı (₺TRY) *'}
                    </label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={formPrice}
                      onChange={(e) => setFormPrice(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-mono font-black text-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'طريقة التسعير' : 'Fiyatlandırma Modu'}
                    </label>
                    <select
                      value={formPricingMode}
                      onChange={(e) => setFormPricingMode(e.target.value as any)}
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                    >
                      <option value="unit">{lang === 'ar' ? 'بالقطعة / الباقة (Unit)' : 'Adet Başı'}</option>
                      <option value="area">{lang === 'ar' ? 'بالمتر المربع (m² Area)' : 'Metrekare (m²)'}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'سعر التكلفة الداخلي (₺TRY)' : 'Maliyet (₺TRY)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={formCostPriceTRY}
                      onChange={(e) => setFormCostPriceTRY(e.target.value)}
                      placeholder="اختياري"
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-mono text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'الكمية في المخزون' : 'Stok Miktarı'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={formStock}
                      onChange={(e) => setFormStock(e.target.value)}
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-mono font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                    />
                  </div>
                </div>

                {/* Supplier Comparison Mini Table */}
                <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 space-y-2">
                  <span className="font-bold text-slate-700 text-[11px] block">
                    {lang === 'ar' ? 'مقارنة أسعار الموردين والمطابع الخارجية (سري للمدير):' : 'Tedarikçi Fiyat Karşılaştırması:'}
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <input
                        type="text"
                        placeholder="اسم المورد 1"
                        value={formSupplier1Name}
                        onChange={(e) => setFormSupplier1Name(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-lg p-2 text-[11px] mb-1 font-bold"
                      />
                      <input
                        type="number"
                        placeholder="السعر (₺TRY)"
                        value={formSupplier1CostTRY}
                        onChange={(e) => setFormSupplier1CostTRY(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-lg p-2 text-[11px] font-mono"
                      />
                    </div>

                    <div>
                      <input
                        type="text"
                        placeholder="اسم المورد 2"
                        value={formSupplier2Name}
                        onChange={(e) => setFormSupplier2Name(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-lg p-2 text-[11px] mb-1 font-bold"
                      />
                      <input
                        type="number"
                        placeholder="السعر (₺TRY)"
                        value={formSupplier2CostTRY}
                        onChange={(e) => setFormSupplier2CostTRY(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-lg p-2 text-[11px] font-mono"
                      />
                    </div>

                    <div>
                      <input
                        type="text"
                        placeholder="اسم المورد 3"
                        value={formSupplier3Name}
                        onChange={(e) => setFormSupplier3Name(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-lg p-2 text-[11px] mb-1 font-bold"
                      />
                      <input
                        type="number"
                        placeholder="السعر (₺TRY)"
                        value={formSupplier3CostTRY}
                        onChange={(e) => setFormSupplier3CostTRY(e.target.value)}
                        className="w-full bg-white border border-slate-200 rounded-lg p-2 text-[11px] font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 3: Physical Specifications */}
              <div className="space-y-3">
                <h4 className="font-black text-slate-900 text-xs flex items-center gap-2 border-b border-slate-100 pb-2">
                  <i className="fas fa-ruler-combined text-emerald-600"></i>
                  <span>{lang === 'ar' ? '3. المواصفات الفنية والقياسات' : '3. Teknik Özellikler & Ölçüler'}</span>
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'المقاس / الأبعاد (Ebat)' : 'Ölçü / Ebat'}
                    </label>
                    <input
                      type="text"
                      value={formEbat}
                      onChange={(e) => setFormEbat(e.target.value)}
                      placeholder="مثال: 8.5x5.5 سم أو 50x70 سم"
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'المادة والخامة (Material)' : 'Materyal & Malzeme'}
                    </label>
                    <input
                      type="text"
                      value={formMaterial}
                      onChange={(e) => setFormMaterial(e.target.value)}
                      placeholder="مثال: فينيل ألماني، ورق كوشيه 350غ"
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'وقت التجهيز والتنفيذ' : 'Hazırlık Süresi'}
                    </label>
                    <input
                      type="text"
                      value={formPrepTime}
                      onChange={(e) => setFormPrepTime(e.target.value)}
                      placeholder="مثال: 2-3 أيام عمل"
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'الوحدة / الملاحظة' : 'Birim Notu'}
                    </label>
                    <input
                      type="text"
                      value={formUnitNote}
                      onChange={(e) => setFormUnitNote(e.target.value)}
                      placeholder="مثال: 1000 كرت، قطعة، م²"
                      className="w-full border border-slate-300 rounded-lg p-2.5 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition shadow-2xs"
                    />
                  </div>
                </div>
              </div>

              {/* Section 4: Options / Variants Manager (CRITICAL IN-WINDOW MANAGEMENT) */}
              <div className="space-y-3 bg-indigo-50/40 border border-indigo-100 rounded-2xl p-4">
                <div className="flex items-center justify-between border-b border-indigo-100 pb-3">
                  <div className="flex items-center gap-2">
                    <i className="fas fa-layer-group text-indigo-600"></i>
                    <div>
                      <h4 className="font-black text-indigo-950 text-xs">
                        {lang === 'ar' ? '4. خيارات ومقاسات المنتج (Product Variants & Options)' : '4. Ürün Varyantları'}
                      </h4>
                      <p className="text-[11px] text-indigo-600 font-medium">
                        {lang === 'ar'
                          ? `لديك (${formVariants.length}) خيار مضاف لهذا المنتج`
                          : `Bu ürüne ait (${formVariants.length}) varyant bulunmaktadır`}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingVariantIndex(null);
                      setNewVarNameAr('');
                      setNewVarNameTr('');
                      setNewVarSku(`${formSku || 'VAR'}-${formVariants.length + 1}`);
                      setNewVarPrice(formPrice);
                      setNewVarCostTRY('');
                      setNewVarEbat(formEbat);
                      setNewVarMaterial(formMaterial);
                      setNewVarStock(100);
                      setShowVariantForm(true);
                    }}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <i className="fas fa-plus text-[10px]"></i>
                    <span>{lang === 'ar' ? 'إضافة مقاس / خيار جديد' : 'Yeni Varyant Ekle'}</span>
                  </button>
                </div>

                {/* Variant List Table */}
                {formVariants.length > 0 ? (
                  <div className="bg-white rounded-xl border border-indigo-100 overflow-hidden">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-indigo-50/70 border-b border-indigo-100 text-[10px] font-black text-indigo-900">
                          <th className="p-2.5 text-start">{lang === 'ar' ? 'اسم الخيار (عربي / تركي)' : 'Varyant Adı'}</th>
                          <th className="p-2.5 text-start">{lang === 'ar' ? 'كود SKU' : 'SKU'}</th>
                          <th className="p-2.5 text-start">{lang === 'ar' ? 'المقاس / الخامة' : 'Ölçü / Materyal'}</th>
                          <th className="p-2.5 text-start">{lang === 'ar' ? 'سعر البيع' : 'Satış Fiyatı'}</th>
                          <th className="p-2.5 text-start">{lang === 'ar' ? 'التكلفة' : 'Maliyet'}</th>
                          <th className="p-2.5 text-start">{lang === 'ar' ? 'المخزون' : 'Stok'}</th>
                          <th className="p-2.5 text-end">{lang === 'ar' ? 'إجراء' : 'İşlem'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-indigo-50">
                        {formVariants.map((v, i) => (
                          <tr key={i} className="hover:bg-indigo-50/30">
                            <td className="p-2.5 font-bold text-slate-800">
                              <div>{v.nameAr}</div>
                              <div className="text-[10px] text-slate-400 font-normal">{v.nameTr}</div>
                            </td>
                            <td className="p-2.5 font-mono font-bold text-slate-600">{v.sku || v.id}</td>
                            <td className="p-2.5 text-slate-600">{v.ebat || v.material || '-'}</td>
                            <td className="p-2.5 font-mono font-black text-emerald-600">{v.price} ₺</td>
                            <td className="p-2.5 font-mono text-slate-500">{v.costPriceTRY ? `${v.costPriceTRY} ₺` : '-'}</td>
                            <td className="p-2.5 font-mono">{v.stock ?? 100}</td>
                            <td className="p-2.5 text-end">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleEditVariant(v, i)}
                                  className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg"
                                >
                                  <i className="fas fa-edit"></i>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteVariant(i)}
                                  className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                                >
                                  <i className="fas fa-trash"></i>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-slate-400 text-xs italic text-center py-2">
                    {lang === 'ar'
                      ? 'لا توجد خيارات فرعية لهذا المنتج بعد. يمكنك إضافتها بسهولة عبر الزر أعلاه (مثال: مقاسات مختلفة، خامات، ألوان).'
                      : 'Bu ürüne ait varyant bulunmamaktadır.'}
                  </p>
                )}

                {/* Sub-form for adding / editing a variant */}
                {showVariantForm && (
                  <div className="bg-white p-4 rounded-2xl border border-indigo-200 space-y-3 mt-3 shadow-sm animate-fade-in">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <span className="font-black text-slate-900 text-xs">
                        {editingVariantIndex !== null ? (lang === 'ar' ? 'تعديل الخيار' : 'Varyantı Düzenle') : (lang === 'ar' ? 'إضافة خيار جديد' : 'Yeni Varyant')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowVariantForm(false)}
                        className="text-slate-400 hover:text-slate-600"
                      >
                        <i className="fas fa-times"></i>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-700 text-[11px] mb-1">{lang === 'ar' ? 'اسم الخيار (عربي) *' : 'Varyant Adı (Ar)'}</label>
                        <input
                          type="text"
                          value={newVarNameAr}
                          onChange={(e) => setNewVarNameAr(e.target.value)}
                          placeholder="مثال: مقاس 35x50 سم"
                          className="w-full border border-slate-200 rounded-lg p-2 text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 text-[11px] mb-1">{lang === 'ar' ? 'اسم الخيار (تركي) *' : 'Varyant Adı (Tr)'}</label>
                        <input
                          type="text"
                          value={newVarNameTr}
                          onChange={(e) => setNewVarNameTr(e.target.value)}
                          placeholder="Örn: 35x50 cm Ebat"
                          className="w-full border border-slate-200 rounded-lg p-2 text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 text-[11px] mb-1">{lang === 'ar' ? 'كود SKU للمتغير' : 'Varyant SKU'}</label>
                        <input
                          type="text"
                          value={newVarSku}
                          onChange={(e) => setNewVarSku(e.target.value)}
                          className="w-full border border-slate-200 rounded-lg p-2 text-xs font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 text-[11px] mb-1">{lang === 'ar' ? 'سعر البيع (₺TRY)' : 'Fiyat'}</label>
                        <input
                          type="number"
                          value={newVarPrice}
                          onChange={(e) => setNewVarPrice(e.target.value)}
                          className="w-full border border-slate-200 rounded-lg p-2 text-xs font-mono font-black text-emerald-600"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 text-[11px] mb-1">{lang === 'ar' ? 'التكلفة (₺TRY)' : 'Maliyet'}</label>
                        <input
                          type="number"
                          value={newVarCostTRY}
                          onChange={(e) => setNewVarCostTRY(e.target.value)}
                          placeholder="اختياري"
                          className="w-full border border-slate-200 rounded-lg p-2 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 text-[11px] mb-1">{lang === 'ar' ? 'المقاس / الأبعاد' : 'Ölçü'}</label>
                        <input
                          type="text"
                          value={newVarEbat}
                          onChange={(e) => setNewVarEbat(e.target.value)}
                          placeholder="مثال: 50x70 سم"
                          className="w-full border border-slate-200 rounded-lg p-2 text-xs"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setShowVariantForm(false)}
                        className="px-3 py-1.5 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold"
                      >
                        {lang === 'ar' ? 'إلغاء' : 'İptal'}
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveVariant}
                        className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                      >
                        {lang === 'ar' ? 'حفظ الخيار' : 'Varyantı Kaydet'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Section 5: Image & Cloudinary / AI */}
              <div className="space-y-3">
                <h4 className="font-black text-slate-900 text-xs flex items-center gap-2 border-b border-slate-100 pb-2">
                  <i className="fas fa-image text-emerald-600"></i>
                  <span>{lang === 'ar' ? '5. صورة المنتج (Cloudinary مباشر)' : '5. Ürün Görseli'}</span>
                </h4>

                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={formImage}
                      onChange={(e) => setFormImage(e.target.value)}
                      placeholder="https://res.cloudinary.com/..."
                      className="flex-1 border border-slate-200 rounded-xl p-2.5 text-xs font-mono focus:border-emerald-500 focus:outline-hidden"
                    />
                    <label className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer shrink-0 transition shadow-xs">
                      <i className={`fas ${isUploadingImage ? 'fa-spinner fa-spin text-amber-400' : 'fa-cloud-arrow-up text-amber-400'}`}></i>
                      <span>{lang === 'ar' ? 'استبدال / رفع صورة' : 'Görsel Yükle'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={isUploadingImage}
                        onChange={(e) => {
                          if (e.target.files?.[0]) handleUploadImageFile(e.target.files[0]);
                        }}
                      />
                    </label>
                  </div>

                  {formImage && (
                    <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-2xl border border-slate-200">
                      <img
                        src={getOptimizedImageUrl(formImage, { width: 120, height: 120, quality: 'auto' })}
                        alt="Preview"
                        className="w-16 h-16 object-cover rounded-xl border border-slate-300 shrink-0"
                      />
                      <div className="text-[11px] text-slate-500 overflow-hidden space-y-1">
                        <p className="font-bold text-slate-800">{lang === 'ar' ? 'معاينة الصورة المعتمدة:' : 'Onaylı Görsel Önizleme:'}</p>
                        <p className="truncate font-mono">{formImage}</p>
                        <span className="inline-block px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded text-[10px] font-bold">
                          ⚡ Cloudinary WebP Auto-Compress
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Section 6: Descriptions & AI Translation */}
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h4 className="font-black text-slate-900 text-xs flex items-center gap-2">
                    <i className="fas fa-pen-nib text-emerald-600"></i>
                    <span>{lang === 'ar' ? '6. الوصف والشرح التسويقي' : '6. Ürün Açıklaması'}</span>
                  </h4>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleGenerateAiDescription('ar')}
                      disabled={isGeneratingAiDescAr}
                      className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-[10px] font-bold flex items-center gap-1 transition cursor-pointer"
                    >
                      <i className={`fas ${isGeneratingAiDescAr ? 'fa-spinner fa-spin' : 'fa-sparkles'}`}></i>
                      <span>{lang === 'ar' ? 'توليد عربي (AI)' : 'Arapça AI'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGenerateAiDescription('tr')}
                      disabled={isGeneratingAiDescTr}
                      className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-lg text-[10px] font-bold flex items-center gap-1 transition cursor-pointer"
                    >
                      <i className={`fas ${isGeneratingAiDescTr ? 'fa-spinner fa-spin' : 'fa-sparkles'}`}></i>
                      <span>{lang === 'ar' ? 'توليد تركي (AI)' : 'Türkçe AI'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">{lang === 'ar' ? 'الوصف (باللغة العربية)' : 'Açıklama (Arapça)'}</label>
                    <textarea
                      rows={4}
                      value={formDescAr}
                      onChange={(e) => setFormDescAr(e.target.value)}
                      placeholder="اكتب مواصفات المنتج ومميزاته بالتفصيل..."
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-medium focus:border-emerald-500 focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1">{lang === 'ar' ? 'الوصف (باللغة التركية)' : 'Açıklama (Türkçe)'}</label>
                    <textarea
                      rows={4}
                      value={formDescTr}
                      onChange={(e) => setFormDescTr(e.target.value)}
                      placeholder="Ürün özelliklerini detaylı yazın..."
                      className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-medium focus:border-emerald-500 focus:outline-hidden"
                    />
                  </div>
                </div>
              </div>

              {/* Section 7: Trendyol Badges & Shipping Management (شارات العرض والتسويق والشحن المجاني) */}
              <div className="space-y-3 bg-slate-50/80 border border-slate-200 rounded-2xl p-4">
                <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                  <h4 className="font-black text-slate-900 text-xs flex items-center gap-2">
                    <i className="fas fa-tags text-orange-500"></i>
                    <span>{lang === 'ar' ? '7. شارات العرض والتسويق (Trendyol Badges)' : '7. Pazarlama & Rozet Ayarları'}</span>
                  </h4>
                  <span className="text-[10px] text-slate-400 font-medium">
                    {lang === 'ar' ? 'تظهر على صورة المنتج وفي شريط الشراء' : 'Ürün fotoğrafı ve satın alma barında görünür'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  {/* Badge 1: Kargo Bedava */}
                  <div 
                    onClick={() => setFormFreeShipping(!formFreeShipping)}
                    className={`border-2 rounded-xl p-3 cursor-pointer transition flex items-center justify-between ${
                      formFreeShipping ? 'bg-slate-900 border-slate-900 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs ${formFreeShipping ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600'}`}>
                        <i className="fas fa-box-open"></i>
                      </div>
                      <div>
                        <p className="font-black text-xs leading-tight">
                          {lang === 'ar' ? 'شحن مجاني' : 'Kargo Bedava'}
                        </p>
                        <p className={`text-[10px] ${formFreeShipping ? 'text-slate-300' : 'text-slate-400'}`}>
                          [ 📦 KARGO BEDAVA ]
                        </p>
                      </div>
                    </div>
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${formFreeShipping ? 'bg-emerald-500 text-white' : 'border border-slate-300'}`}>
                      {formFreeShipping && <i className="fas fa-check"></i>}
                    </div>
                  </div>

                  {/* Badge 2: Kuponlu Ürün */}
                  <div 
                    onClick={() => setFormHasCoupon(!formHasCoupon)}
                    className={`border-2 rounded-xl p-3 cursor-pointer transition flex items-center justify-between ${
                      formHasCoupon ? 'bg-rose-500 border-rose-500 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs ${formHasCoupon ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-600'}`}>
                        <i className="fas fa-ticket-alt"></i>
                      </div>
                      <div>
                        <p className="font-black text-xs leading-tight">
                          {lang === 'ar' ? 'منتج بكوبون' : 'Kuponlu Ürün'}
                        </p>
                        <p className={`text-[10px] ${formHasCoupon ? 'text-rose-100' : 'text-slate-400'}`}>
                          [ 🏷️ KUPONLU ÜRÜN ]
                        </p>
                      </div>
                    </div>
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${formHasCoupon ? 'bg-white text-rose-600 font-bold' : 'border border-slate-300'}`}>
                      {formHasCoupon && <i className="fas fa-check"></i>}
                    </div>
                  </div>

                  {/* Badge 3: Avantajlı Ürün */}
                  <div 
                    onClick={() => setFormIsAdvantageous(!formIsAdvantageous)}
                    className={`border-2 rounded-xl p-3 cursor-pointer transition flex items-center justify-between ${
                      formIsAdvantageous ? 'bg-purple-700 border-purple-700 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs ${formIsAdvantageous ? 'bg-purple-800 text-amber-300' : 'bg-purple-50 text-purple-600'}`}>
                        <i className="fas fa-star"></i>
                      </div>
                      <div>
                        <p className="font-black text-xs leading-tight">
                          {lang === 'ar' ? 'منتج مميز واقتصادي' : 'Avantajlı Ürün'}
                        </p>
                        <p className={`text-[10px] ${formIsAdvantageous ? 'text-purple-200' : 'text-slate-400'}`}>
                          [ ⭐⭐ AVANTAJLI ]
                        </p>
                      </div>
                    </div>
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${formIsAdvantageous ? 'bg-amber-400 text-purple-950 font-bold' : 'border border-slate-300'}`}>
                      {formIsAdvantageous && <i className="fas fa-check"></i>}
                    </div>
                  </div>
                </div>
              </div>

              {/* Form Action Buttons */}
              <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setIsEditorOpen(false)}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-black transition cursor-pointer"
                >
                  {lang === 'ar' ? 'إلغاء' : 'İptal'}
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black shadow-sm shadow-emerald-600/20 transition cursor-pointer flex items-center gap-2"
                >
                  <i className="fas fa-check"></i>
                  <span>{editingProduct ? (lang === 'ar' ? 'حفظ كافة التعديلات' : 'Değişiklikleri Kaydet') : (lang === 'ar' ? 'إضافة المنتج للكتالوج' : 'Ürünü Ekle')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
