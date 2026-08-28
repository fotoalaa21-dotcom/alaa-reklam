import React, { useState, useMemo, useEffect } from 'react';
import { Lang, Product, Order, User } from '../types';
import { CATEGORIES, PRODUCTS_DB } from '../constants';
import { 
  EXCEL_COLUMNS, 
  generateProductsCsv, 
  generateProductsXlsxBlob,
  generateOrdersXlsxBlob,
  generateUsersXlsxBlob,
  generateExpensesPurchasesXlsxBlob,
  generateMasterBusinessBackupXlsx,
  parseExcelFile,
  parseRawCsvText, 
  fetchGoogleSheetCsv,
  ProductExcelRow,
  DEFAULT_GOOGLE_SHEET_URL,
  DEFAULT_GOOGLE_SHEET_ID
} from '../utils/excelProductSync';
import { saveProductsBatchToFirestore } from '../firebaseService';

interface ExcelProductSyncModalProps {
  lang: Lang;
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  categories?: any[];
  orders?: Order[];
  users?: User[];
  expenses?: any[];
  onProductsUpdated?: () => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const ExcelProductSyncModal: React.FC<ExcelProductSyncModalProps> = ({
  lang,
  isOpen,
  onClose,
  products,
  categories,
  orders = [],
  users = [],
  expenses = [],
  onProductsUpdated,
  showToast,
}) => {
  // ALL HOOKS MUST BE DECLARED UNCONDITIONALLY AT TOP LEVEL
  const [activeTab, setActiveTab] = useState<'google_sheets' | 'import_file' | 'paste' | 'export'>('google_sheets');
  const [googleSheetUrl, setGoogleSheetUrl] = useState(() => {
    return localStorage.getItem('alaa_last_google_sheet_url') || DEFAULT_GOOGLE_SHEET_URL;
  });
  const [isFetchingSheet, setIsFetchingSheet] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [parsedRows, setParsedRows] = useState<ProductExcelRow[]>([]);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewSearch, setPreviewSearch] = useState('');
  const [saveProgress, setSaveProgress] = useState<{ current: number; total: number } | null>(null);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(() => {
    const saved = localStorage.getItem('alaa_auto_sync_sheets');
    return saved !== null ? saved === 'true' : true;
  });
  const [showShareGuide, setShowShareGuide] = useState(false);

  const safeToast = (msg: string, type?: 'success' | 'error' | 'info') => {
    if (typeof showToast === 'function') {
      showToast(msg, type);
    } else {
      console.log(`[Toast ${type || 'info'}]: ${msg}`);
    }
  };

  // Statistics calculation hook (unconditional)
  const previewStats = useMemo(() => {
    let newCount = 0;
    let updateCount = 0;
    let totalCostTRY = 0;
    let totalSellingTRY = 0;

    parsedRows.forEach((r) => {
      const exists = products.find(
        (p) =>
          p.id === r.sku ||
          p.sku === r.sku ||
          p.nameAr.toLowerCase() === r.nameAr.toLowerCase() ||
          p.nameTr.toLowerCase() === r.nameTr.toLowerCase()
      );
      if (exists) {
        updateCount++;
      } else {
        newCount++;
      }
      totalSellingTRY += r.price || 0;
      if (r.costPriceTRY) totalCostTRY += r.costPriceTRY;
    });

    return { newCount, updateCount, totalCostTRY, totalSellingTRY };
  }, [parsedRows, products]);

  // Filtered rows hook (unconditional)
  const filteredPreviewRows = useMemo(() => {
    if (!previewSearch.trim()) return parsedRows;
    const q = previewSearch.toLowerCase();
    return parsedRows.filter(
      r =>
        r.nameAr.toLowerCase().includes(q) ||
        r.nameTr.toLowerCase().includes(q) ||
        r.sku.toLowerCase().includes(q) ||
        (r.supplier && r.supplier.toLowerCase().includes(q)) ||
        (r.subCatName && r.subCatName.toLowerCase().includes(q))
    );
  }, [parsedRows, previewSearch]);

  // Save last used Sheet URL to LocalStorage
  useEffect(() => {
    if (googleSheetUrl.trim()) {
      localStorage.setItem('alaa_last_google_sheet_url', googleSheetUrl.trim());
    }
  }, [googleSheetUrl]);

  // If modal is not open, return null only AFTER all hooks are evaluated
  if (!isOpen) return null;

  // 1. Export as Real Products XLSX
  const handleExportXLSX = () => {
    try {
      const activeCats = categories || CATEGORIES;
      const blob = generateProductsXlsxBlob(products, activeCats);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `alaa_reklam_products_${new Date().toISOString().split('T')[0]}.xlsx`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      safeToast(
        lang === 'ar'
          ? '📊 تم تصدير ملف إكسل المنتجات والأسعار والتكاليف بنجاح!'
          : '📊 Ürün kataloğu Excel (.xlsx) olarak indirildi!',
        'success'
      );
    } catch (err: any) {
      console.error('Export XLSX error:', err);
      safeToast(lang === 'ar' ? '⚠️ حدث خطأ أثناء تصدير ملف الإكسل' : 'Excel indirme hatası', 'error');
    }
  };

  // 2. Export Orders as XLSX
  const handleExportOrdersXLSX = () => {
    try {
      const blob = generateOrdersXlsxBlob(orders, products);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `alaa_reklam_orders_${new Date().toISOString().split('T')[0]}.xlsx`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      safeToast(
        lang === 'ar'
          ? `🛒 تم تصدير سجل الطلبات والمبيعات إكسل بنجاح (${orders.length} طلب)!`
          : `🛒 Siparişler Excel (.xlsx) olarak indirildi (${orders.length} sipariş)!`,
        'success'
      );
    } catch (err: any) {
      console.error('Export Orders error:', err);
      safeToast(lang === 'ar' ? '⚠️ حدث خطأ أثناء تصدير الطلبات' : 'Sipariş indirme hatası', 'error');
    }
  };

  // 3. Export Users as XLSX
  const handleExportUsersXLSX = () => {
    try {
      const blob = generateUsersXlsxBlob(users, orders);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `alaa_reklam_customers_${new Date().toISOString().split('T')[0]}.xlsx`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      safeToast(
        lang === 'ar'
          ? `👥 تم تصدير دليل العملاء والمستخدمين إكسل بنجاح (${users.length} عميل)!`
          : `👥 Müşteri listesi Excel (.xlsx) olarak indirildi (${users.length} müşteri)!`,
        'success'
      );
    } catch (err: any) {
      console.error('Export Users error:', err);
      safeToast(lang === 'ar' ? '⚠️ حدث خطأ أثناء تصدير العملاء' : 'Müşteri indirme hatası', 'error');
    }
  };

  // 4. Export Expenses as XLSX
  const handleExportExpensesXLSX = () => {
    try {
      const blob = generateExpensesPurchasesXlsxBlob(expenses, orders, products);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `alaa_reklam_expenses_purchases_${new Date().toISOString().split('T')[0]}.xlsx`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      safeToast(
        lang === 'ar'
          ? '📊 تم تصدير سجل المشتريات والمصروفات والتوريد إكسل بنجاح!'
          : '📊 Harcamalar ve alımlar Excel (.xlsx) olarak indirildi!',
        'success'
      );
    } catch (err: any) {
      console.error('Export Expenses error:', err);
      safeToast(lang === 'ar' ? '⚠️ حدث خطأ أثناء تصدير المشتريات' : 'Gider indirme hatası', 'error');
    }
  };

  // 5. Export Master Business 4-in-1 Workbook (.xlsx)
  const handleExportMasterBusinessXLSX = () => {
    try {
      const blob = generateMasterBusinessBackupXlsx(products, orders, users, expenses, categories || CATEGORIES);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `alaa_reklam_MASTER_BUSINESS_${new Date().toISOString().split('T')[0]}.xlsx`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      safeToast(
        lang === 'ar'
          ? '🌟 تم تصدير ملف إكسل الأعمال الشامل (4 أوراق عمل كاملة في ملف واحد) بنجاح!'
          : '🌟 4 Sayfalı Kapsamlı İşletme Excel Dosyası indirildi!',
        'success'
      );
    } catch (err: any) {
      console.error('Export Master Workbook error:', err);
      safeToast(lang === 'ar' ? '⚠️ حدث خطأ أثناء تصدير الملف الشامل' : 'Kapsamlı dosya indirme hatası', 'error');
    }
  };

  // 6. Export as CSV UTF-8
  const handleExportCSV = () => {
    try {
      const activeCats = categories || CATEGORIES;
      const csvData = generateProductsCsv(products, activeCats);
      const blob = new Blob([csvData], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `alaa_reklam_products_catalog_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      safeToast(
        lang === 'ar'
          ? '📄 تم تصدير ملف CSV (20 عمود) متوافق مع Excel بنجاح!'
          : '📄 20 sütunlu CSV dosyası başarıyla indirildi!',
        'success'
      );
    } catch (err: any) {
      console.error('Export CSV error:', err);
      safeToast(lang === 'ar' ? '⚠️ حدث خطأ أثناء تصدير الملف' : 'Hata oluştu', 'error');
    }
  };

  // 7. File Upload (.xlsx, .xls, .csv, .tsv, .txt)
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadedFileName(file.name);
    setIsProcessing(true);

    try {
      const { rows, errors } = await parseExcelFile(file);
      if (errors.length > 0 && rows.length === 0) {
        safeToast(errors[0], 'error');
        return;
      }
      setParsedRows(rows);
      if (rows.length > 0) {
        safeToast(
          lang === 'ar'
            ? `🔍 تم استخراج ${rows.length} منتج بنجاح من ملف (${file.name})! راجع المعاينة أدناه ثم احفظ.`
            : `🔍 ${rows.length} ürün satırı okundu (${file.name})!`,
          'success'
        );
      }
    } catch (err: any) {
      console.error('File parsing error:', err);
      safeToast(lang === 'ar' ? '⚠️ فشل في قراءة ملف الإكسل' : 'Dosya okunamadı', 'error');
    } finally {
      setIsProcessing(false);
      e.target.value = '';
    }
  };

  // 8. Google Sheets Direct URL Sync (Preview only)
  const handleSyncGoogleSheet = async () => {
    if (!googleSheetUrl.trim()) {
      safeToast(
        lang === 'ar'
          ? '⚠️ يرجى إدخال رابط جدول بيانات Google Sheets أولاً'
          : 'Lütfen Google Sheets bağlantısını girin',
        'error'
      );
      return;
    }

    try {
      localStorage.setItem('alaa_last_google_sheet_url', googleSheetUrl.trim());
    } catch (e) {}

    setIsFetchingSheet(true);
    try {
      const { rows, errors } = await fetchGoogleSheetCsv(googleSheetUrl);
      if (errors.length > 0 && rows.length === 0) {
        safeToast(errors[0], 'error');
        return;
      }
      setParsedRows(rows);
      setUploadedFileName('Google Sheets Live Data');
      safeToast(
        lang === 'ar'
          ? `🔄 تمت قراءة ${rows.length} منتج بنجاح من جدول جوجل! راجع المعاينة أدناه ثم اضغط "تثبيت وتحديث المتجر الآن".`
          : `🔄 Google Sheets'ten ${rows.length} ürün başarıyla çekildi!`,
        'success'
      );
    } catch (err: any) {
      console.error('Google sheet sync error:', err);
      safeToast(lang === 'ar' ? '⚠️ حدث خطأ أثناء المزامنة مع جوجل' : 'Google senkronizasyon hatası', 'error');
    } finally {
      setIsFetchingSheet(false);
    }
  };

  // 8.1 Google Sheets Direct Instant Sync & Save (One-click)
  const handleSyncAndApplyGoogleSheet = async () => {
    if (!googleSheetUrl.trim()) {
      safeToast(
        lang === 'ar'
          ? '⚠️ يرجى إدخال رابط جدول بيانات Google Sheets أولاً'
          : 'Lütfen Google Sheets bağlantısını girin',
        'error'
      );
      return;
    }

    try {
      localStorage.setItem('alaa_last_google_sheet_url', googleSheetUrl.trim());
    } catch (e) {}

    setIsFetchingSheet(true);
    try {
      const { rows, errors } = await fetchGoogleSheetCsv(googleSheetUrl);
      if (errors.length > 0 && rows.length === 0) {
        safeToast(errors[0], 'error');
        setIsFetchingSheet(false);
        return;
      }

      setParsedRows(rows);
      setUploadedFileName('Google Sheets Live Data');

      if (rows.length === 0) {
        safeToast(lang === 'ar' ? '⚠️ لم يتم العثور على أي منتجات في هذا الجدول' : 'Tabloda ürün bulunamadı', 'error');
        setIsFetchingSheet(false);
        return;
      }

      // Automatically execute save
      setIsProcessing(true);
      setSaveProgress({ current: 0, total: rows.length });

      const defaultImg = 'https://images.unsplash.com/photo-1572021335469-31706a17aaef?w=600&q=80';
      const prodsToSave: Product[] = [];

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const existing = products.find(
          (p) =>
            p.id === row.sku ||
            p.sku === row.sku ||
            p.nameAr.toLowerCase() === row.nameAr.toLowerCase() ||
            p.nameTr.toLowerCase() === row.nameTr.toLowerCase()
        );

        const prodId = existing?.id || row.sku || `prod-${Date.now()}-${i}`;
        const keywordsList = row.keywords
          ? row.keywords.split(',').map((k) => k.trim()).filter(Boolean)
          : existing?.keywords || [];

        const prodToSave: Product = {
          id: prodId,
          sku: row.sku,
          parentSku: row.parentSku,
          productType: row.productType,
          subCatName: row.subCatName || existing?.subCatName,
          catId: row.catId || existing?.catId || 1,
          nameAr: row.nameAr,
          nameTr: row.nameTr,
          descAr: row.descAr || existing?.descAr || '',
          descTr: existing?.descTr || '',
          price: row.price,
          costPriceTRY: row.costPriceTRY,
          costPriceUSD: row.costPriceUSD,
          ebat: row.ebat || existing?.ebat,
          unitNote: row.unitNote || existing?.unitNote,
          material: row.material || existing?.material,
          prepTime: row.prepTime || existing?.prepTime,
          weightKg: row.weightKg || existing?.weightKg,
          seoTitle: row.seoTitle || existing?.seoTitle,
          supplier: row.supplier || existing?.supplier,
          internalNotes: row.internalNotes || existing?.internalNotes,
          image: row.image || existing?.image || defaultImg,
          pricingMode: row.unitNote?.includes('m²') ? 'area' : (existing?.pricingMode || 'unit'),
          keywords: keywordsList as any,
          stock: existing?.stock !== undefined ? existing.stock : 100,
          variants: existing?.variants || []
        };

        prodsToSave.push(prodToSave);
      }

      // Save to Firestore
      await saveProductsBatchToFirestore(prodsToSave);

      // Mutate in-memory DB
      const map = new Map<string, Product>();
      products.forEach(p => map.set(p.id, p));
      prodsToSave.forEach(p => map.set(p.id, p));
      const merged = Array.from(map.values()).sort((a, b) => (a.catId || 0) - (b.catId || 0));
      PRODUCTS_DB.length = 0;
      PRODUCTS_DB.push(...merged);

      try {
        localStorage.setItem('alaa_cached_products', JSON.stringify(PRODUCTS_DB));
        localStorage.setItem('alaa_last_sync_timestamp', String(Date.now()));
      } catch (e) {}

      window.dispatchEvent(
        new CustomEvent('alaa-products-synced', {
          detail: { count: prodsToSave.length, timestamp: Date.now() }
        })
      );

      safeToast(
        lang === 'ar'
          ? `🎉 تم سحب وتثبيت ${prodsToSave.length} منتج وسعر بنجاح فوراً في المتجر وقاعدة البيانات!`
          : `🎉 ${prodsToSave.length} ürün Google Sheets'ten çekilip başarıyla kaydedildi!`,
        'success'
      );

      if (onProductsUpdated) {
        onProductsUpdated();
      }

      setParsedRows([]);
      onClose();
    } catch (err: any) {
      console.error('Sync & apply error:', err);
      safeToast(lang === 'ar' ? '⚠️ فشل سحب وحفظ المنتجات من جدول جوجل' : 'Google Sheets kaydetme hatası', 'error');
    } finally {
      setIsFetchingSheet(false);
      setIsProcessing(false);
      setSaveProgress(null);
    }
  };

  // 9. Process Text from Paste
  const handleProcessPasteText = () => {
    if (!pasteText.trim()) {
      safeToast(lang === 'ar' ? '⚠️ يرجى لصق بيانات الجدول أولاً' : 'Lütfen tabloyu yapıştırın', 'error');
      return;
    }

    const { rows, errors } = parseRawCsvText(pasteText);
    if (errors.length > 0 && rows.length === 0) {
      safeToast(errors[0], 'error');
      return;
    }
    setParsedRows(rows);
    setUploadedFileName('Pasted Table Content');
    if (rows.length > 0) {
      safeToast(
        lang === 'ar'
          ? `📋 تم التعرف على ${rows.length} صف من النص الملتصق!`
          : `📋 ${rows.length} satır ayrıştırıldı!`,
        'info'
      );
    }
  };

  // Execute bulk save to Firestore, In-Memory PRODUCTS_DB & Local Storage
  const handleApplyImport = async () => {
    if (parsedRows.length === 0) {
      safeToast(lang === 'ar' ? '⚠️ لا توجد بيانات للاستيراد' : 'Veri yok', 'error');
      return;
    }

    setIsProcessing(true);
    setSaveProgress({ current: 0, total: parsedRows.length });

    try {
      const defaultImg = 'https://images.unsplash.com/photo-1572021335469-31706a17aaef?w=600&q=80';
      const prodsToSave: Product[] = [];

      for (let i = 0; i < parsedRows.length; i++) {
        const row = parsedRows[i];

        const existing = products.find(
          (p) =>
            p.id === row.sku ||
            p.sku === row.sku ||
            p.nameAr.toLowerCase() === row.nameAr.toLowerCase() ||
            p.nameTr.toLowerCase() === row.nameTr.toLowerCase()
        );

        const prodId = existing?.id || row.sku || `prod-${Date.now()}-${i}`;

        const keywordsList = row.keywords
          ? row.keywords.split(',').map((k) => k.trim()).filter(Boolean)
          : existing?.keywords || [];

        const prodToSave: Product = {
          id: prodId,
          sku: row.sku,
          parentSku: row.parentSku,
          productType: row.productType,
          subCatName: row.subCatName || existing?.subCatName,
          catId: row.catId || existing?.catId || 1,
          nameAr: row.nameAr,
          nameTr: row.nameTr,
          descAr: row.descAr || existing?.descAr || '',
          descTr: existing?.descTr || '',
          price: row.price,
          costPriceTRY: row.costPriceTRY,
          costPriceUSD: row.costPriceUSD,
          ebat: row.ebat || existing?.ebat,
          unitNote: row.unitNote || existing?.unitNote,
          material: row.material || existing?.material,
          prepTime: row.prepTime || existing?.prepTime,
          weightKg: row.weightKg || existing?.weightKg,
          seoTitle: row.seoTitle || existing?.seoTitle,
          supplier: row.supplier || existing?.supplier,
          internalNotes: row.internalNotes || existing?.internalNotes,
          image: row.image || existing?.image || defaultImg,
          pricingMode: row.unitNote?.includes('m²') ? 'area' : (existing?.pricingMode || 'unit'),
          keywords: keywordsList as any,
          stock: existing?.stock !== undefined ? existing.stock : 100,
          variants: existing?.variants || []
        };

        prodsToSave.push(prodToSave);
      }

      // Save to Firestore in batches
      await saveProductsBatchToFirestore(prodsToSave);

      // Mutate PRODUCTS_DB in memory so all components reflect immediately
      const map = new Map<string, Product>();
      products.forEach(p => map.set(p.id, p));
      prodsToSave.forEach(p => map.set(p.id, p));
      const merged = Array.from(map.values()).sort((a, b) => (a.catId || 0) - (b.catId || 0));
      PRODUCTS_DB.length = 0;
      PRODUCTS_DB.push(...merged);

      // Save to local cache
      try {
        localStorage.setItem('alaa_cached_products', JSON.stringify(PRODUCTS_DB));
        localStorage.setItem('alaa_last_sync_timestamp', String(Date.now()));
      } catch (e) {}

      // Fire global dispatch event
      window.dispatchEvent(
        new CustomEvent('alaa-products-synced', {
          detail: {
            count: prodsToSave.length,
            timestamp: Date.now()
          }
        })
      );

      safeToast(
        lang === 'ar'
          ? `✅ تم تحديث وتثبيت ${prodsToSave.length} منتج وسعر بنجاح فوراً في المتجر وقاعدة البيانات!`
          : `✅ ${prodsToSave.length} ürün başarıyla güncellendi ve kaydedildi!`,
        'success'
      );

      if (onProductsUpdated) {
        onProductsUpdated();
      }

      setParsedRows([]);
      setPasteText('');
      setUploadedFileName(null);
      onClose();
    } catch (err: any) {
      console.error('Apply import error:', err);
      safeToast(lang === 'ar' ? '⚠️ حدث خطأ أثناء حفظ المنتجات' : 'Kaydetme hatası', 'error');
    } finally {
      setIsProcessing(false);
      setSaveProgress(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[999999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto font-sans">
      <div className="bg-white rounded-3xl w-full max-w-5xl shadow-2xl border border-slate-200/80 my-auto overflow-hidden flex flex-col max-h-[94vh] text-start">
        
        {/* Modal Header */}
        <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-blue-950 px-6 py-5 text-white flex justify-between items-center shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <i className="fas fa-file-excel text-xl"></i>
            </div>
            <div>
              <h3 className="text-base font-black text-white flex items-center gap-2">
                {lang === 'ar' ? 'مركز إدارة وتصدير إكسل الشامل للمؤسسة 📊' : 'Kapsamlı Excel & Google Sheets Yönetim Merkezi 📊'}
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                {lang === 'ar'
                  ? 'مزامنة Google Sheets، استيراد إكسل، وتصدير كافة بيانات المؤسسة (المنتجات، الطلبات، العملاء، والمشتريات)'
                  : 'Google Sheets senkronizasyonu, Excel içe/dışa aktarma ve tüm işletme verileri'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition text-white cursor-pointer"
          >
            <i className="fas fa-times text-base"></i>
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="bg-slate-50 border-b border-slate-200 px-6 py-3 flex gap-2 overflow-x-auto shrink-0 custom-scrollbar">
          <button
            onClick={() => setActiveTab('google_sheets')}
            className={`px-4 py-2.5 rounded-xl text-xs font-black transition flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'google_sheets'
                ? 'bg-emerald-700 text-white shadow-md'
                : 'text-slate-700 hover:bg-slate-200/70'
            }`}
          >
            <i className="fab fa-google-drive text-amber-300"></i>
            <span>{lang === 'ar' ? '1. مزامنة Google Sheets المباشرة 🔄' : '1. Google Sheets Canlı Eşitle'}</span>
          </button>

          <button
            onClick={() => setActiveTab('import_file')}
            className={`px-4 py-2.5 rounded-xl text-xs font-black transition flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'import_file'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'text-slate-700 hover:bg-slate-200/70'
            }`}
          >
            <i className="fas fa-file-upload"></i>
            <span>{lang === 'ar' ? '2. رفع ملف إكسل (.xlsx, .csv)' : '2. Excel / CSV Yükle'}</span>
          </button>

          <button
            onClick={() => setActiveTab('paste')}
            className={`px-4 py-2.5 rounded-xl text-xs font-black transition flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'paste'
                ? 'bg-blue-600 text-white shadow-md'
                : 'text-slate-700 hover:bg-slate-200/70'
            }`}
          >
            <i className="fas fa-paste"></i>
            <span>{lang === 'ar' ? '3. نسخ ولصق الجدول' : '3. Tablodan Yapıştır'}</span>
          </button>

          <button
            onClick={() => setActiveTab('export')}
            className={`px-4 py-2.5 rounded-xl text-xs font-black transition flex items-center gap-2 cursor-pointer shrink-0 ${
              activeTab === 'export'
                ? 'bg-slate-900 text-white shadow-md'
                : 'text-slate-700 hover:bg-slate-200/70'
            }`}
          >
            <i className="fas fa-download text-emerald-400"></i>
            <span>{lang === 'ar' ? '4. تصدير كافة بيانات المؤسسة إكسل 📥' : '4. Tüm Verileri Excel İndir 📥'}</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">

          {/* TAB 1: GOOGLE SHEETS LIVE SYNC */}
          {activeTab === 'google_sheets' && (
            <div className="space-y-4 text-start">
              <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-emerald-950 font-black text-xs">
                    <i className="fab fa-google-drive text-emerald-600 text-base"></i>
                    <span>{lang === 'ar' ? 'مزامنة مباشرة وفورية مع جدول بيانات Google Sheets:' : 'Google E-Tablo Canlı Eşitleme:'}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowShareGuide(!showShareGuide)}
                    className="text-xs text-emerald-700 hover:text-emerald-900 font-bold underline flex items-center gap-1 cursor-pointer"
                  >
                    <i className={`fas fa-chevron-${showShareGuide ? 'up' : 'down'}`}></i>
                    <span>{lang === 'ar' ? '📖 دليل مشاركة الرابط (3 خطوات)' : '📖 Paylaşım Kılavuzu (3 Adım)'}</span>
                  </button>
                </div>

                {/* Collapsible Step-by-Step Guide */}
                {showShareGuide && (
                  <div className="bg-white border border-emerald-300 rounded-xl p-4 text-xs space-y-2.5 animate-fadeIn">
                    <div className="font-bold text-slate-800 flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[10px]">1</span>
                      <span>{lang === 'ar' ? 'افتح جدول Google Sheets واضغط زر "مشاركة" (Share) بالأعلى' : 'Google E-Tablonuzu açın ve üstteki "Paylaş" (Share) butonuna basın'}</span>
                    </div>
                    <div className="font-bold text-slate-800 flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[10px]">2</span>
                      <span>{lang === 'ar' ? 'تحت "الوصول العام" (General access)، غيّر الخيار إلى "أي شخص لديه الرابط" (Anyone with the link)' : '"Genel erişim" altında seçeneği "Bağlantıya sahip olan herkes" yapın'}</span>
                    </div>
                    <div className="font-bold text-slate-800 flex items-center gap-2">
                      <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[10px]">3</span>
                      <span>{lang === 'ar' ? 'اضغط "نسخ الرابط" (Copy link) ثم الصقه في الحقل أدناه واضغط الزر الأخضر' : '"Bağlantıyı kopyala" deyip aşağıdaki kutuya yapıştırın ve yeşil butona basın'}</span>
                    </div>
                    <div className="pt-1 text-[11px] text-slate-500 border-t border-slate-100 flex items-center gap-1.5">
                      <i className="fas fa-info-circle text-amber-500"></i>
                      <span>{lang === 'ar' ? 'أو يمكنك استخدام تبويب "3. نسخ ولصق الجدول مباشرة" للصق الأعمدة والصفوف مباشرة دون روابط.' : 'Veya bağlantı olmadan doğrudan tabloyu yapıştırmak için "3. Kopyala ve Yapıştır" sekmesini kullanabilirsiniz.'}</span>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-black text-slate-700 block">
                    {lang === 'ar' ? 'رابط جدول Google Sheets (أو رابط نشر الويب):' : 'Google Sheets Bağlantı Linki:'}
                  </label>
                  <input
                    type="url"
                    value={googleSheetUrl}
                    onChange={(e) => {
                      setGoogleSheetUrl(e.target.value);
                      try {
                        localStorage.setItem('alaa_last_google_sheet_url', e.target.value.trim());
                      } catch (err) {}
                    }}
                    placeholder="https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit?usp=sharing"
                    className="w-full text-xs font-mono bg-white border border-emerald-300 rounded-xl px-4 py-3 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {/* Primary One-Click Instant Action */}
                  <button
                    type="button"
                    onClick={handleSyncAndApplyGoogleSheet}
                    disabled={isFetchingSheet || isProcessing}
                    className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black px-6 py-3 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer shadow-md active:scale-98"
                  >
                    {isFetchingSheet || isProcessing ? (
                      <>
                        <i className="fas fa-spinner fa-spin"></i>
                        <span>{lang === 'ar' ? 'جاري السحب والتحديث...' : 'İşleniyor...'}</span>
                      </>
                    ) : (
                      <>
                        <i className="fas fa-bolt text-yellow-300"></i>
                        <span>{lang === 'ar' ? 'سحب وتثبيت فوري في المتجر بضغطة واحدة ⚡' : 'Tek Tıkla Doğrudan Çek ve Güncelle ⚡'}</span>
                      </>
                    )}
                  </button>

                  {/* Secondary Preview-First Action */}
                  <button
                    type="button"
                    onClick={handleSyncGoogleSheet}
                    disabled={isFetchingSheet || isProcessing}
                    className="bg-white hover:bg-slate-100 border border-emerald-300 text-emerald-800 text-xs font-bold px-4 py-3 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <i className="fas fa-search"></i>
                    <span>{lang === 'ar' ? 'سحب ومعاينة البيانات أولاً 🔍' : 'Önce Çek ve Önizle 🔍'}</span>
                  </button>
                </div>

                <div className="pt-2 flex items-center gap-2 border-t border-emerald-200/60">
                  <input
                    type="checkbox"
                    id="auto-sync-sheets-check"
                    checked={autoSyncEnabled}
                    onChange={(e) => {
                      setAutoSyncEnabled(e.target.checked);
                      localStorage.setItem('alaa_auto_sync_sheets', String(e.target.checked));
                      safeToast(
                        e.target.checked
                          ? (lang === 'ar' ? 'تم تفعيل التحديث التلقائي الدوري للمنتجات والأسعار من Google Sheets!' : 'Otomatik güncelleme etkinleştirildi!')
                          : (lang === 'ar' ? 'تم إيقاف التحديث التلقائي' : 'Otomatik güncelleme kapatıldı'),
                        'info'
                      );
                    }}
                    className="w-4 h-4 text-emerald-600 rounded cursor-pointer accent-emerald-600"
                  />
                  <label htmlFor="auto-sync-sheets-check" className="text-xs font-bold text-slate-700 cursor-pointer select-none">
                    {lang === 'ar' ? 'تفعيل المزامنة التلقائية الدورية للمنتجات والأسعار في الخلفية' : 'Arka planda ürünleri ve fiyatları otomatik güncelle'}
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: FILE IMPORT (.xlsx, .xls, .csv, .tsv) */}
          {activeTab === 'import_file' && (
            <div className="space-y-4">
              <div className="border-2 border-dashed border-slate-300 hover:border-emerald-500 rounded-3xl p-8 text-center transition bg-slate-50/60 hover:bg-emerald-50/20">
                <input
                  type="file"
                  id="excel-file-uploader-input"
                  accept=".xlsx,.xls,.csv,.tsv,.txt"
                  onChange={handleFileUpload}
                  className="hidden"
                />
                <label
                  htmlFor="excel-file-uploader-input"
                  className="flex flex-col items-center justify-center gap-3 cursor-pointer"
                >
                  <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center text-3xl shadow-inner">
                    <i className="fas fa-file-excel"></i>
                  </div>
                  <div>
                    <span className="text-sm font-black text-slate-800 block">
                      {lang === 'ar' ? 'انقر هنا لاختيار ملف الإكسل (Excel .xlsx أو CSV)' : 'Excel (.xlsx / .xls) veya CSV dosyasını seçin'}
                    </span>
                    <span className="text-xs text-slate-500 mt-1 block">
                      {lang === 'ar'
                        ? 'يدعم ملفات مايكروسوفت إكسل (.xlsx و .xls) وملفات CSV / TSV بترميز UTF-8'
                        : 'Microsoft Excel (.xlsx/.xls) ve CSV dosyalarını tam destekler'}
                    </span>
                  </div>
                  <span className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black shadow-sm mt-2">
                    {lang === 'ar' ? 'تصفح الملفات من جهازك 📁' : 'Dosya Seç 📁'}
                  </span>
                </label>
              </div>

              {uploadedFileName && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 flex items-center justify-between">
                  <div className="flex items-center gap-2.5 text-xs font-bold text-emerald-900">
                    <i className="fas fa-check-circle text-emerald-600 text-base"></i>
                    <span>{lang === 'ar' ? `تم تحميل الملف:` : `Yüklenen dosya:`} <strong className="font-mono">{uploadedFileName}</strong></span>
                  </div>
                  <span className="text-xs font-black text-emerald-800 bg-emerald-200/70 px-3 py-1 rounded-lg">
                    {parsedRows.length} {lang === 'ar' ? 'صنف' : 'ürün'}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: DIRECT PASTE */}
          {activeTab === 'paste' && (
            <div className="space-y-3 text-start">
              <label className="text-xs font-black text-slate-700 block">
                {lang === 'ar'
                  ? '📌 انسخ الصفوف من جدول جوجل شيتس (Google Sheets) أو Excel والصقها هنا مباشرة:'
                  : '📌 Google Sheets veya Excel tablosundaki satırları kopyalayıp buraya yapıştırın:'}
              </label>
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={
                  lang === 'ar'
                    ? "القسم الفرعي\tاسم المنتج (العربي)\tاسم المنتج (التركي)\tكود المنتج (SKU)\tكود المنتج الأب...\nتصميم هوية\tتصميم الشعار\tLogo Tasarımı\tLogo\t-\tمنتج\t..."
                    : "Tablodaki satırları buraya yapıştırın..."
                }
                rows={6}
                className="w-full text-xs font-mono bg-slate-50 border border-slate-200 rounded-2xl p-4 focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white"
              />
              <button
                onClick={handleProcessPasteText}
                disabled={!pasteText.trim()}
                className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-black px-5 py-2.5 rounded-xl transition flex items-center gap-2 cursor-pointer shadow-xs"
              >
                <i className="fas fa-bolt"></i>
                <span>{lang === 'ar' ? 'معالجة وتحليل الجدول الملتصق' : 'Yapıştırılan Tabloyu Ayrıştır'}</span>
              </button>
            </div>
          )}

          {/* TAB 4: UNIVERSAL BUSINESS EXPORT HUB */}
          {activeTab === 'export' && (
            <div className="space-y-5">
              {/* Master 4-in-1 Workbook Banner */}
              <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-blue-950 text-white rounded-3xl p-6 border border-emerald-500/30 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="space-y-1.5 text-start">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black uppercase">
                      ⭐ {lang === 'ar' ? 'النسخة الاحتياطية الشاملة' : 'Master Backup'}
                    </span>
                    <h4 className="text-base font-black text-emerald-300">
                      {lang === 'ar' ? 'ملف إكسل الأعمال الشامل 4 في 1 (Master Business XLSX)' : '4-in-1 Kapsamlı İşletme Excel Dosyası'}
                    </h4>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
                    {lang === 'ar'
                      ? 'تحميل مصنف إكسل متكامل يحتوي على 4 أوراق عمل منفصلة: (1- المنتجات والأسعار والتكاليف، 2- الطلبات والمبيعات، 3- العملاء والمستخدمين، 4- المشتريات والمصروفات).'
                      : 'Tüm verileri (ürünler, siparişler, müşteriler, harcamalar) tek bir 4 sayfalı Excel (.xlsx) dosyasında indirin.'}
                  </p>
                </div>
                <button
                  onClick={handleExportMasterBusinessXLSX}
                  className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs px-6 py-3.5 rounded-2xl transition shadow-lg flex items-center gap-2 shrink-0 cursor-pointer"
                >
                  <i className="fas fa-file-excel text-lg text-emerald-900"></i>
                  <span>{lang === 'ar' ? 'تحميل ملف الأعمال الشامل (4 في 1) 🌟' : '4-in-1 Master Excel İndir 🌟'}</span>
                </button>
              </div>

              {/* Individual Export Cards Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* 1. Products Export */}
                <div className="bg-white border border-slate-200 hover:border-emerald-500 rounded-2xl p-5 shadow-xs transition space-y-3 text-start">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-lg">
                      <i className="fas fa-boxes"></i>
                    </div>
                    <span className="text-xs font-mono font-bold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg">
                      {products.length} {lang === 'ar' ? 'منتج' : 'ürün'}
                    </span>
                  </div>
                  <div>
                    <h5 className="text-sm font-black text-slate-900">
                      {lang === 'ar' ? 'كتالوج المنتجات والأسعار (20 عمود)' : 'Ürün Kataloğu ve Fiyatlar'}
                    </h5>
                    <p className="text-xs text-slate-500 mt-1">
                      {lang === 'ar' ? 'شامل الأسعار والتكاليف والقياسات والموردين' : 'Maliyetler, ölçüler ve tedarikçiler dahil'}
                    </p>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={handleExportXLSX}
                      className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <i className="fas fa-file-excel"></i>
                      <span>{lang === 'ar' ? 'Excel .xlsx' : 'Excel İndir'}</span>
                    </button>
                    <button
                      onClick={handleExportCSV}
                      className="bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer border border-slate-200"
                    >
                      <i className="fas fa-file-csv"></i>
                      <span>CSV</span>
                    </button>
                  </div>
                </div>

                {/* 2. Orders Export */}
                <div className="bg-white border border-slate-200 hover:border-blue-500 rounded-2xl p-5 shadow-xs transition space-y-3 text-start">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-lg">
                      <i className="fas fa-shopping-cart"></i>
                    </div>
                    <span className="text-xs font-mono font-bold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg">
                      {orders.length} {lang === 'ar' ? 'طلب' : 'sipariş'}
                    </span>
                  </div>
                  <div>
                    <h5 className="text-sm font-black text-slate-900">
                      {lang === 'ar' ? 'سجل الطلبات والمبيعات والأرباح' : 'Sipariş ve Satış Geçmişi'}
                    </h5>
                    <p className="text-xs text-slate-500 mt-1">
                      {lang === 'ar' ? 'تفاصيل كل طلب، العميل، العنوان، الدفع، والأرباح' : 'Müşteri bilgileri, adres, ödeme durumu ve kazançlar'}
                    </p>
                  </div>
                  <button
                    onClick={handleExportOrdersXLSX}
                    className="w-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs pt-1"
                  >
                    <i className="fas fa-file-excel"></i>
                    <span>{lang === 'ar' ? 'تحميل سجل الطلبات (Excel)' : 'Siparişleri İndir (Excel)'}</span>
                  </button>
                </div>

                {/* 3. Customers Export */}
                <div className="bg-white border border-slate-200 hover:border-purple-500 rounded-2xl p-5 shadow-xs transition space-y-3 text-start">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center text-lg">
                      <i className="fas fa-users"></i>
                    </div>
                    <span className="text-xs font-mono font-bold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg">
                      {users.length} {lang === 'ar' ? 'عميل' : 'müşteri'}
                    </span>
                  </div>
                  <div>
                    <h5 className="text-sm font-black text-slate-900">
                      {lang === 'ar' ? 'قاعدة بيانات العملاء والمشترين' : 'Müşteri Veritabanı'}
                    </h5>
                    <p className="text-xs text-slate-500 mt-1">
                      {lang === 'ar' ? 'أسماء العملاء، الهواتف، العناوين، وإجمالي مشترياتهم' : 'İletişim bilgileri, adresler ve toplam harcama'}
                    </p>
                  </div>
                  <button
                    onClick={handleExportUsersXLSX}
                    className="w-full bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs pt-1"
                  >
                    <i className="fas fa-file-excel"></i>
                    <span>{lang === 'ar' ? 'تحميل دليل العملاء (Excel)' : 'Müşterileri İndir (Excel)'}</span>
                  </button>
                </div>

                {/* 4. Purchases & Expenses Export */}
                <div className="bg-white border border-slate-200 hover:border-amber-500 rounded-2xl p-5 shadow-xs transition space-y-3 text-start">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center text-lg">
                      <i className="fas fa-receipt"></i>
                    </div>
                    <span className="text-xs font-mono font-bold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg">
                      {expenses.length || products.filter(p => p.supplier).length} {lang === 'ar' ? 'سجل' : 'kayıt'}
                    </span>
                  </div>
                  <div>
                    <h5 className="text-sm font-black text-slate-900">
                      {lang === 'ar' ? 'المشتريات والمصروفات والتوريد' : 'Alımlar, Harcamalar ve Tedarik'}
                    </h5>
                    <p className="text-xs text-slate-500 mt-1">
                      {lang === 'ar' ? 'تكاليف الخامات والمطبوعات والمصروفات التشغيلية' : 'Hammadde maliyetleri ve işletme giderleri'}
                    </p>
                  </div>
                  <button
                    onClick={handleExportExpensesXLSX}
                    className="w-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs pt-1"
                  >
                    <i className="fas fa-file-excel"></i>
                    <span>{lang === 'ar' ? 'تحميل سجل المشتريات (Excel)' : 'Giderleri İndir (Excel)'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* PARSED DATA PREVIEW & CONFIRMATION SECTION */}
          {parsedRows.length > 0 && (
            <div className="border border-slate-200 rounded-3xl p-5 bg-white space-y-4 shadow-sm text-start">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h4 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <i className="fas fa-check-circle text-emerald-600"></i>
                    {lang === 'ar' ? `معاينة البيانات المستخرجة (${parsedRows.length} صنف)` : `Kaydetme Öncesi Önizleme (${parsedRows.length} ürün)`}
                  </h4>
                  <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                    <span className="text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full">
                      {lang === 'ar' ? `+ ${previewStats.newCount} منتجات جديدة` : `+ ${previewStats.newCount} yeni ürün`}
                    </span>
                    <span className="text-[11px] font-bold bg-blue-100 text-blue-800 px-2.5 py-0.5 rounded-full">
                      {lang === 'ar' ? `🔄 ${previewStats.updateCount} منتجات سيتم تحديثها` : `🔄 ${previewStats.updateCount} güncellenecek`}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3 flex-wrap">
                  <input
                    type="text"
                    value={previewSearch}
                    onChange={(e) => setPreviewSearch(e.target.value)}
                    placeholder={lang === 'ar' ? 'بحث في الجدول...' : 'Tabloda ara...'}
                    className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    onClick={() => {
                      setParsedRows([]);
                      setUploadedFileName(null);
                      setPasteText('');
                    }}
                    className="text-xs text-rose-600 hover:text-rose-700 font-bold px-3 py-2 rounded-xl border border-rose-200 hover:bg-rose-50 transition cursor-pointer"
                  >
                    {lang === 'ar' ? 'إلغاء وتفريغ' : 'Temizle'}
                  </button>
                </div>
              </div>

              {/* Table Preview */}
              <div className="overflow-x-auto max-h-72 custom-scrollbar border border-slate-200 rounded-2xl">
                <table className="w-full text-xs text-start">
                  <thead className="bg-slate-100 text-slate-700 sticky top-0 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-3">{lang === 'ar' ? 'القسم' : 'Kategori'}</th>
                      <th className="py-2.5 px-3">{lang === 'ar' ? 'الاسم (عربي)' : 'Ürün Adı (AR)'}</th>
                      <th className="py-2.5 px-3">{lang === 'ar' ? 'الاسم (تركي)' : 'Ürün Adı (TR)'}</th>
                      <th className="py-2.5 px-3">SKU</th>
                      <th className="py-2.5 px-3">{lang === 'ar' ? 'المقاس' : 'Ebat'}</th>
                      <th className="py-2.5 px-3">{lang === 'ar' ? 'سعر المبيع (₺)' : 'Satış (₺)'}</th>
                      <th className="py-2.5 px-3">{lang === 'ar' ? 'التكلفة (₺)' : 'Maliyet (₺)'}</th>
                      <th className="py-2.5 px-3">{lang === 'ar' ? 'المورد' : 'Tedarikçi'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredPreviewRows.slice(0, 50).map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="py-2 px-3 text-slate-400 font-mono">{idx + 1}</td>
                        <td className="py-2 px-3 text-slate-600">{row.subCatName || '-'}</td>
                        <td className="py-2 px-3 font-bold text-slate-800">{row.nameAr}</td>
                        <td className="py-2 px-3 text-slate-600">{row.nameTr}</td>
                        <td className="py-2 px-3 font-mono text-emerald-700 font-bold">{row.sku}</td>
                        <td className="py-2 px-3 text-slate-600">{row.ebat || '-'}</td>
                        <td className="py-2 px-3 font-bold text-emerald-700 font-mono">{row.price} ₺</td>
                        <td className="py-2 px-3 font-mono text-slate-500">{row.costPriceTRY ? `${row.costPriceTRY} ₺` : '-'}</td>
                        <td className="py-2 px-3 text-slate-600">{row.supplier || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Action Bar */}
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-slate-100">
                <div className="text-xs text-slate-600">
                  {lang === 'ar'
                    ? `إجمالي الأصناف الجاهزة للحفظ: ${parsedRows.length} صنف`
                    : `Kaydedilmeye hazır toplam ürün: ${parsedRows.length}`}
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    onClick={handleApplyImport}
                    disabled={isProcessing}
                    className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black px-8 py-3.5 rounded-2xl transition duration-200 flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 cursor-pointer"
                  >
                    {isProcessing ? (
                      <>
                        <i className="fas fa-spinner fa-spin"></i>
                        <span>
                          {saveProgress
                            ? (lang === 'ar' ? `جاري الحفظ (${saveProgress.current}/${saveProgress.total})...` : `Kaydediliyor (${saveProgress.current}/${saveProgress.total})...`)
                            : (lang === 'ar' ? 'جاري المعالجة...' : 'İşleniyor...')}
                        </span>
                      </>
                    ) : (
                      <>
                        <i className="fas fa-check-circle text-base"></i>
                        <span>{lang === 'ar' ? `تثبيت وتحديث المتجر الآن (${parsedRows.length} منتج) 🚀` : `Veritabanını Güncelle (${parsedRows.length} ürün) 🚀`}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

        </div>

        {/* Modal Footer */}
        <div className="bg-slate-50 px-6 py-4 border-t border-slate-200 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <i className="fas fa-shield-alt text-emerald-600"></i>
            <span>{lang === 'ar' ? 'تحديث فوري ومباشر في السحابة وقاعدة البيانات' : 'Bulut veritabanında anında ve doğrudan güncelleme'}</span>
          </div>
          <button
            onClick={onClose}
            className="bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold px-5 py-2.5 rounded-xl transition cursor-pointer"
          >
            {lang === 'ar' ? 'إغلاق النافذة' : 'Kapat'}
          </button>
        </div>

      </div>
    </div>
  );
};
