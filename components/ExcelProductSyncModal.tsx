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
  validateProductExcelRows,
  ProductExcelRow,
  ProductValidationError,
  ProductImportDiff,
  ImportValidationSummary,
  DEFAULT_GOOGLE_SHEET_URL,
  DEFAULT_GOOGLE_SHEET_ID
} from '../utils/excelProductSync';
import { saveProductsBatchToFirestore, saveActivityLogToFirestore } from '../firebaseService';
import { auth } from '../firebase';

const sanitizeFirestoreId = (raw: string): string => {
  const cleaned = (raw || '').trim().replace(/[\/\s]+/g, '-').replace(/[^a-zA-Z0-9\-_.ء-ي]/g, '');
  return cleaned.length > 0 ? cleaned : `prod-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
};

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
  isInline?: boolean;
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
  isInline = false,
}) => {
  // ALL HOOKS MUST BE DECLARED UNCONDITIONALLY AT TOP LEVEL
  const [activeTab, setActiveTab] = useState<'google_sheets' | 'import_file' | 'paste' | 'export'>('google_sheets');
  const [googleSheetUrl, setGoogleSheetUrl] = useState(() => {
    return localStorage.getItem('alaa_last_google_sheet_url') || DEFAULT_GOOGLE_SHEET_URL;
  });
  const [isFetchingSheet, setIsFetchingSheet] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [parsedRows, setParsedRows] = useState<ProductExcelRow[]>([]);
  const [validationSummary, setValidationSummary] = useState<ImportValidationSummary | null>(null);
  const [adminApproved, setAdminApproved] = useState(false);
  const [activeDiffFilter, setActiveDiffFilter] = useState<'all' | 'new' | 'prices' | 'images' | 'errors'>('all');
  const [auditLogInfo, setAuditLogInfo] = useState<string | null>(null);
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

  // Filtered diffs hook for Changes Preview
  const filteredDiffs = useMemo(() => {
    if (!validationSummary) return [];
    let list = validationSummary.diffs;

    if (activeDiffFilter === 'new') {
      list = list.filter(d => d.type === 'new');
    } else if (activeDiffFilter === 'prices') {
      list = list.filter(d => d.priceChanged);
    } else if (activeDiffFilter === 'images') {
      list = list.filter(d => d.imageChanged);
    } else if (activeDiffFilter === 'errors') {
      list = list.filter(d => d.type === 'error' || d.type === 'duplicate_sku');
    }

    if (previewSearch.trim()) {
      const q = previewSearch.toLowerCase();
      list = list.filter(d =>
        (d.nameAr && d.nameAr.toLowerCase().includes(q)) ||
        (d.nameTr && d.nameTr.toLowerCase().includes(q)) ||
        (d.sku && d.sku.toLowerCase().includes(q))
      );
    }
    return list;
  }, [validationSummary, activeDiffFilter, previewSearch]);

  // Save last used Sheet URL to LocalStorage
  useEffect(() => {
    if (googleSheetUrl.trim()) {
      localStorage.setItem('alaa_last_google_sheet_url', googleSheetUrl.trim());
    }
  }, [googleSheetUrl]);

  // If modal is not open, return null only AFTER all hooks are evaluated
  if (!isOpen && !isInline) return null;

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
    setAuditLogInfo(null);

    try {
      const { rows, errors } = await parseExcelFile(file);
      if (errors.length > 0 && rows.length === 0) {
        safeToast(errors[0], 'error');
        return;
      }
      setParsedRows(rows);
      const summary = validateProductExcelRows(rows, products);
      setValidationSummary(summary);
      setAdminApproved(false);

      if (rows.length > 0) {
        safeToast(
          lang === 'ar'
            ? `🔍 تم استخراج ${rows.length} صف من (${file.name})! راجع بطاقات الإحصاء وقائمة الأخطاء أدناه.`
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

  // 8. Google Sheets Direct URL Sync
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
    setAuditLogInfo(null);
    try {
      const { rows, errors } = await fetchGoogleSheetCsv(googleSheetUrl);
      if (errors.length > 0 && rows.length === 0) {
        safeToast(errors[0], 'error');
        return;
      }
      setParsedRows(rows);
      setUploadedFileName('Google Sheets Live Data');
      const summary = validateProductExcelRows(rows, products);
      setValidationSummary(summary);
      setAdminApproved(false);

      safeToast(
        lang === 'ar'
          ? `🔄 تمت قراءة وتحليل ${rows.length} منتج بنجاح من جدول جوجل! راجع ملخص التغييرات والأخطاء أدناه ثم وافق على الاعتماد.`
          : `🔄 Google Sheets'ten ${rows.length} ürün başarıyla çekildi ve doğrulandı!`,
        'success'
      );
    } catch (err: any) {
      console.error('Google sheet sync error:', err);
      safeToast(lang === 'ar' ? '⚠️ حدث خطأ أثناء المزامنة مع جوجل' : 'Google senkronizasyon hatası', 'error');
    } finally {
      setIsFetchingSheet(false);
    }
  };

  // 8.1 Google Sheets Action -> strictly routes to validate & preview flow
  const handleSyncAndApplyGoogleSheet = async () => {
    await handleSyncGoogleSheet();
  };

  // 9. Process Text from Paste
  const handleProcessPasteText = () => {
    if (!pasteText.trim()) {
      safeToast(lang === 'ar' ? '⚠️ يرجى لصق بيانات الجدول أولاً' : 'Lütfen tabloyu yapıştırın', 'error');
      return;
    }

    setAuditLogInfo(null);
    const { rows, errors } = parseRawCsvText(pasteText);
    if (errors.length > 0 && rows.length === 0) {
      safeToast(errors[0], 'error');
      return;
    }
    setParsedRows(rows);
    setUploadedFileName('Pasted Table Content');
    const summary = validateProductExcelRows(rows, products);
    setValidationSummary(summary);
    setAdminApproved(false);

    if (rows.length > 0) {
      safeToast(
        lang === 'ar'
          ? `📋 تم التعرف على ${rows.length} صف والتحقق من صحتها! راجع المعاينة أدناه.`
          : `📋 ${rows.length} satır ayrıştırıldı ve doğrulandı!`,
        'info'
      );
    }
  };

  // Execute bulk save to Firestore, In-Memory PRODUCTS_DB & Local Storage with Audit Log
  const handleApplyImport = async () => {
    if (!validationSummary || validationSummary.validRowsToCommit.length === 0) {
      safeToast(
        lang === 'ar'
          ? '⚠️ لا توجد منتجات صالحة للاستيراد (تم إيقاف كافة الصفوف المعيبة)'
          : 'İçe aktarılacak geçerli ürün bulunamadı',
        'error'
      );
      return;
    }

    if (!adminApproved) {
      safeToast(
        lang === 'ar'
          ? '⚠️ يرجى تفعيل مربع الموافقة والإقرار قبل اعتماد الحفظ النهائي في قاعدة البيانات'
          : 'Lütfen onay kutusunu işaretleyin',
        'error'
      );
      return;
    }

    setIsProcessing(true);
    const rowsToCommit = validationSummary.validRowsToCommit;
    setSaveProgress({ current: 0, total: rowsToCommit.length });

    try {
      const defaultImg = 'https://images.unsplash.com/photo-1572021335469-31706a17aaef?w=600&q=80';
      const prodsToSave: Product[] = [];

      for (let i = 0; i < rowsToCommit.length; i++) {
        const row = rowsToCommit[i];

        const existing = products.find(
          (p) =>
            p.id === row.sku ||
            p.sku === row.sku ||
            (row.nameAr && p.nameAr.toLowerCase() === row.nameAr.toLowerCase()) ||
            (row.nameTr && p.nameTr.toLowerCase() === row.nameTr.toLowerCase())
        );

        const prodId = sanitizeFirestoreId(existing?.id || row.sku || `prod-${Date.now()}-${i}`);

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
          supplier1Name: row.supplier1Name || existing?.supplier1Name,
          supplier1CostTRY: row.supplier1CostTRY !== undefined ? row.supplier1CostTRY : existing?.supplier1CostTRY,
          supplier2Name: row.supplier2Name || existing?.supplier2Name,
          supplier2CostTRY: row.supplier2CostTRY !== undefined ? row.supplier2CostTRY : existing?.supplier2CostTRY,
          supplier3Name: row.supplier3Name || existing?.supplier3Name,
          supplier3CostTRY: row.supplier3CostTRY !== undefined ? row.supplier3CostTRY : existing?.supplier3CostTRY,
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
          stock: row.stock !== undefined ? row.stock : (existing?.stock !== undefined ? existing.stock : 100),
          variants: existing?.variants || []
        };

        prodsToSave.push(prodToSave);
      }

      // Save valid products to Firestore in batches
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

      // Commit Audit Log to Firestore
      const currentUser = auth.currentUser;
      const logDetailsAr = `استيراد كتالوج منتجات من ملف إكسل (${uploadedFileName || 'ملف إكسل'}): تم اعتماد وحفظ ${validationSummary.validRowsCount} منتج بنجاح (جديد: ${validationSummary.newProductsCount}، تحديث أسعار: ${validationSummary.updatedPricesCount}، تحديث صور: ${validationSummary.updatedImagesCount}). تم إيقاف واستبعاد ${validationSummary.errorsCount} خطأ و ${validationSummary.duplicateSkusCount} كود مكرر.`;
      const logDetailsTr = `Excel ürün kataloğu içe aktarımı (${uploadedFileName || 'Excel Dosyası'}): ${validationSummary.validRowsCount} ürün onaylandı ve kaydedildi (Yeni: ${validationSummary.newProductsCount}, Fiyat Güncellemesi: ${validationSummary.updatedPricesCount}, Resim Güncellemesi: ${validationSummary.updatedImagesCount}). ${validationSummary.errorsCount} hata ve ${validationSummary.duplicateSkusCount} mükerrer kod hariç tutuldu.`;

      await saveActivityLogToFirestore({
        id: `audit_import_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        adminEmail: currentUser?.email || 'admin@alaareklam.com',
        userName: currentUser?.displayName || 'مدير النظام (Admin)',
        actionType: 'excel_product_import',
        targetId: 'catalog_products',
        detailsAr: logDetailsAr,
        detailsTr: logDetailsTr,
        timestamp: new Date().toISOString()
      }).catch(err => console.warn('Audit log write error:', err));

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
          ? `✅ تم بنجاح اعتماد واستيراد ${prodsToSave.length} منتج وتسجيل العملية في سجل التدقيق والمراقبة (Audit Log)!`
          : `✅ ${prodsToSave.length} ürün başarıyla kaydedildi ve denetim kaydına (Audit Log) işlendi!`,
        'success'
      );

      setAuditLogInfo(lang === 'ar' ? logDetailsAr : logDetailsTr);

      if (onProductsUpdated) {
        onProductsUpdated();
      }

      setParsedRows([]);
      setValidationSummary(null);
      setPasteText('');
      setUploadedFileName(null);
      setAdminApproved(false);
      onClose();
    } catch (err: any) {
      console.error('Apply import error:', err);
      const errMsg = err?.message || (lang === 'ar' ? 'خطأ غير معروف' : 'Bilinmeyen hata');
      safeToast(lang === 'ar' ? `⚠️ حدث خطأ أثناء حفظ المنتجات: ${errMsg}` : `Kaydetme hatası: ${errMsg}`, 'error');
    } finally {
      setIsProcessing(false);
      setSaveProgress(null);
    }
  };

  const innerContent = (
    <div className={`bg-white rounded-3xl w-full border border-slate-200/80 overflow-hidden flex flex-col text-start ${isInline ? '' : 'max-w-5xl shadow-2xl my-auto max-h-[94vh]'}`}>
      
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
        {!isInline && (
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition text-white cursor-pointer"
          >
            <i className="fas fa-times text-base"></i>
          </button>
        )}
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
                  <button
                    type="button"
                    onClick={handleSyncGoogleSheet}
                    disabled={isFetchingSheet || isProcessing}
                    className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black px-6 py-3 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer shadow-md active:scale-98"
                  >
                    {isFetchingSheet ? (
                      <>
                        <i className="fas fa-spinner fa-spin"></i>
                        <span>{lang === 'ar' ? 'جاري السحب والتحقق...' : 'İşleniyor...'}</span>
                      </>
                    ) : (
                      <>
                        <i className="fas fa-sync-alt"></i>
                        <span>{lang === 'ar' ? 'سحب وتحليل البيانات من Google Sheets والتحقق من الأخطاء 🔍' : 'Google Sheets\'ten Verileri Çek ve Doğrula 🔍'}</span>
                      </>
                    )}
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
                      {lang === 'ar' ? 'ملف إكسل الأعمال الشامل 5 في 1 (Master Business XLSX)' : '5-in-1 Kapsamlı İşletme ve Tedarikçi Excel Dosyası'}
                    </h4>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
                    {lang === 'ar'
                      ? 'تحميل مصنف إكسل متكامل وفائق الدقة يحتوي على 5 أوراق عمل شاملة: (1- المنتجات والأسعار والتكاليف التفصيلية، 2- دليل الموردين ومقارنة أسعار التكلفة وهوامش الربح، 3- الطلبات والمبيعات، 4- العملاء والمشترين، 5- المشتريات والمصروفات).'
                      : 'Tüm verileri (ürünler, siparişler, müşteriler, harcamalar) tek bir 4 sayfalı Excel (.xlsx) dosyasında indirin.'}
                  </p>
                </div>
                <button
                  onClick={handleExportMasterBusinessXLSX}
                  className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs px-6 py-3.5 rounded-2xl transition shadow-lg flex items-center gap-2 shrink-0 cursor-pointer"
                >
                  <i className="fas fa-file-excel text-lg text-emerald-900"></i>
                  <span>{lang === 'ar' ? 'تحميل ملف الأعمال الشامل والموردين (5 في 1) 🌟' : '5-in-1 Master Excel İndir 🌟'}</span>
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
          {validationSummary && (
            <div className="border border-slate-200 rounded-3xl p-5 bg-white space-y-5 shadow-sm text-start">
              
              {/* Flow Progress Stepper Banner */}
              <div className="bg-slate-900 text-white p-4 rounded-2xl shadow-inner">
                <div className="flex items-center justify-between gap-2 overflow-x-auto text-[11px] font-bold">
                  <div className="flex items-center gap-1.5 text-emerald-400 shrink-0">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-[10px]">1</span>
                    <span>{lang === 'ar' ? 'رفع / جلب' : 'Yükle'}</span>
                    <i className="fas fa-check text-[10px]"></i>
                  </div>
                  <i className="fas fa-arrow-left rtl:rotate-0 rotate-180 text-slate-600 text-xs shrink-0"></i>
                  <div className="flex items-center gap-1.5 text-emerald-400 shrink-0">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-[10px]">2</span>
                    <span>{lang === 'ar' ? 'معالجة' : 'Ayrıştır'}</span>
                    <i className="fas fa-check text-[10px]"></i>
                  </div>
                  <i className="fas fa-arrow-left rtl:rotate-0 rotate-180 text-slate-600 text-xs shrink-0"></i>
                  <div className="flex items-center gap-1.5 text-emerald-400 shrink-0">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-[10px]">3</span>
                    <span>{lang === 'ar' ? 'تحقق (10 شروط)' : 'Doğrula'}</span>
                    <i className="fas fa-check text-[10px]"></i>
                  </div>
                  <i className="fas fa-arrow-left rtl:rotate-0 rotate-180 text-slate-600 text-xs shrink-0"></i>
                  <div className="flex items-center gap-1.5 text-amber-300 shrink-0">
                    <span className="w-5 h-5 rounded-full bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-[10px]">4</span>
                    <span>{lang === 'ar' ? 'معاينة التغييرات' : 'Önizleme'}</span>
                    <i className="fas fa-eye text-[10px]"></i>
                  </div>
                  <i className="fas fa-arrow-left rtl:rotate-0 rotate-180 text-slate-600 text-xs shrink-0"></i>
                  <div className="flex items-center gap-1.5 text-blue-300 shrink-0">
                    <span className="w-5 h-5 rounded-full bg-blue-500/20 border border-blue-500/40 flex items-center justify-center text-[10px]">5</span>
                    <span>{lang === 'ar' ? 'موافقة المشرف' : 'Onay'}</span>
                    <i className="fas fa-user-shield text-[10px]"></i>
                  </div>
                  <i className="fas fa-arrow-left rtl:rotate-0 rotate-180 text-slate-600 text-xs shrink-0"></i>
                  <div className="flex items-center gap-1.5 text-purple-300 shrink-0">
                    <span className="w-5 h-5 rounded-full bg-purple-500/20 border border-purple-500/40 flex items-center justify-center text-[10px]">6</span>
                    <span>{lang === 'ar' ? 'حفظ وسجل تدقيق' : 'Kayıt & Audit'}</span>
                    <i className="fas fa-database text-[10px]"></i>
                  </div>
                </div>
              </div>

              {/* 🔴 8. The 5 CRITICAL KPI METRIC CARDS */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {/* 1. New Products */}
                <div className="bg-emerald-50 border border-emerald-200/90 rounded-2xl p-3.5 flex flex-col justify-between shadow-xs">
                  <div className="flex items-center justify-between text-emerald-800">
                    <span className="text-[11px] font-black">{lang === 'ar' ? 'منتجات جديدة' : 'Yeni Ürünler'}</span>
                    <i className="fas fa-plus-circle text-emerald-600 text-sm"></i>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-2xl font-black font-mono text-emerald-700">{validationSummary.newProductsCount}</span>
                    <span className="text-[10px] text-emerald-600 font-bold">New Products</span>
                  </div>
                </div>

                {/* 2. Updated Prices */}
                <div className="bg-blue-50 border border-blue-200/90 rounded-2xl p-3.5 flex flex-col justify-between shadow-xs">
                  <div className="flex items-center justify-between text-blue-800">
                    <span className="text-[11px] font-black">{lang === 'ar' ? 'تحديث الأسعار' : 'Fiyat Güncellemesi'}</span>
                    <i className="fas fa-tag text-blue-600 text-sm"></i>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-2xl font-black font-mono text-blue-700">{validationSummary.updatedPricesCount}</span>
                    <span className="text-[10px] text-blue-600 font-bold">Updated Prices</span>
                  </div>
                </div>

                {/* 3. Updated Images */}
                <div className="bg-purple-50 border border-purple-200/90 rounded-2xl p-3.5 flex flex-col justify-between shadow-xs">
                  <div className="flex items-center justify-between text-purple-800">
                    <span className="text-[11px] font-black">{lang === 'ar' ? 'تحديث الصور' : 'Resim Güncellemesi'}</span>
                    <i className="fas fa-images text-purple-600 text-sm"></i>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-2xl font-black font-mono text-purple-700">{validationSummary.updatedImagesCount}</span>
                    <span className="text-[10px] text-purple-600 font-bold">Updated Images</span>
                  </div>
                </div>

                {/* 4. Errors */}
                <div className="bg-rose-50 border border-rose-200/90 rounded-2xl p-3.5 flex flex-col justify-between shadow-xs">
                  <div className="flex items-center justify-between text-rose-800">
                    <span className="text-[11px] font-black">{lang === 'ar' ? 'أخطاء تم إيقافها' : 'Hatalı Satırlar'}</span>
                    <i className="fas fa-exclamation-triangle text-rose-600 text-sm"></i>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-2xl font-black font-mono text-rose-700">{validationSummary.errorsCount}</span>
                    <span className="text-[10px] text-rose-600 font-bold">Errors</span>
                  </div>
                </div>

                {/* 5. Duplicate SKUs */}
                <div className="bg-amber-50 border border-amber-200/90 rounded-2xl p-3.5 flex flex-col justify-between shadow-xs">
                  <div className="flex items-center justify-between text-amber-800">
                    <span className="text-[11px] font-black">{lang === 'ar' ? 'أكواد مكررة' : 'Mükerrer SKU'}</span>
                    <i className="fas fa-clone text-amber-600 text-sm"></i>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-2xl font-black font-mono text-amber-700">{validationSummary.duplicateSkusCount}</span>
                    <span className="text-[10px] text-amber-600 font-bold">Duplicate SKUs</span>
                  </div>
                </div>
              </div>

              {/* 🔴 7. PROMINENT ERRORS SECTION */}
              {validationSummary.errorsCount > 0 && (
                <div className="bg-rose-50/90 border-2 border-rose-300 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2 text-rose-900 font-black text-xs">
                      <i className="fas fa-ban text-rose-600 text-base"></i>
                      <span>
                        {lang === 'ar'
                          ? `⚠️ تنبيه هام: تم اكتشاف ${validationSummary.errorsCount} خطأ في البيانات — تم إيقاف استيراد هذه الصفوف تلقائياً!`
                          : `⚠️ Dikkat: ${validationSummary.errorsCount} veri hatası tespit edildi — Bu satırların içe aktarımı durduruldu!`}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold bg-rose-200 text-rose-900 px-3 py-1 rounded-full">
                      {lang === 'ar' ? '🛑 لن يتم حفظها في قاعدة البيانات' : '🛑 Veritabanına aktarılmayacak'}
                    </span>
                  </div>

                  <p className="text-[11px] text-rose-700 leading-relaxed">
                    {lang === 'ar'
                      ? 'تم فحص جميع شروط التحقق الصارمة (SKU فريد، السعر أكبر من صفر، العملة صحيحة، التصنيف موجود، الصورة صحيحة، والمخزون صحيح). تم استبعاد الصفوف المعيبة التالية تلقائياً حفاظاً على سلامة المتجر:'
                      : 'Tüm doğrulama kuralları kontrol edildi. Aşağıdaki hatalı satırlar içe aktarmadan çıkarıldı:'}
                  </p>

                  <div className="max-h-48 overflow-y-auto custom-scrollbar space-y-2 pr-1">
                    {validationSummary.errors.map((err, idx) => (
                      <div
                        key={idx}
                        className="bg-white border border-rose-200 rounded-xl p-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-xs"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold bg-rose-100 text-rose-800 px-2 py-0.5 rounded-md text-[11px]">
                            {err.sku}
                          </span>
                          <span className="font-bold text-slate-800">
                            {lang === 'ar' ? err.messageAr : err.messageTr}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-[10px]">
                          <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md font-mono">
                            {lang === 'ar' ? `الصف ${err.rowNumber}` : `Satır ${err.rowNumber}`}
                          </span>
                          <span className="bg-rose-100 text-rose-700 font-bold px-2 py-0.5 rounded-md">
                            {lang === 'ar' ? 'موقوف من الاستيراد 🚫' : 'Durduruldu 🚫'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* SHOW CHANGES PREVIEW: FILTER TABS & SEARCH */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-slate-100">
                <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar">
                  <button
                    type="button"
                    onClick={() => setActiveDiffFilter('all')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer shrink-0 ${
                      activeDiffFilter === 'all'
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {lang === 'ar' ? `كافة الصفوف (${validationSummary.diffs.length})` : `Tüm Satırlar (${validationSummary.diffs.length})`}
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveDiffFilter('new')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer shrink-0 ${
                      activeDiffFilter === 'new'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    }`}
                  >
                    {lang === 'ar' ? `منتجات جديدة (${validationSummary.newProductsCount})` : `Yeni (${validationSummary.newProductsCount})`}
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveDiffFilter('prices')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer shrink-0 ${
                      activeDiffFilter === 'prices'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-blue-50 text-blue-800 hover:bg-blue-100'
                    }`}
                  >
                    {lang === 'ar' ? `تحديثات الأسعار (${validationSummary.updatedPricesCount})` : `Fiyat (${validationSummary.updatedPricesCount})`}
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveDiffFilter('images')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer shrink-0 ${
                      activeDiffFilter === 'images'
                        ? 'bg-purple-600 text-white shadow-xs'
                        : 'bg-purple-50 text-purple-800 hover:bg-purple-100'
                    }`}
                  >
                    {lang === 'ar' ? `تحديثات الصور (${validationSummary.updatedImagesCount})` : `Resim (${validationSummary.updatedImagesCount})`}
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveDiffFilter('errors')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer shrink-0 ${
                      activeDiffFilter === 'errors'
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'bg-rose-50 text-rose-800 hover:bg-rose-100'
                    }`}
                  >
                    {lang === 'ar' ? `صفوف موقوفة (${validationSummary.errorsCount})` : `Hatalı/Durdurulan (${validationSummary.errorsCount})`}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={previewSearch}
                    onChange={(e) => setPreviewSearch(e.target.value)}
                    placeholder={lang === 'ar' ? 'بحث بالاسم أو SKU...' : 'Ara...'}
                    className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 w-full sm:w-48 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setParsedRows([]);
                      setValidationSummary(null);
                      setUploadedFileName(null);
                      setPasteText('');
                      setAdminApproved(false);
                    }}
                    className="text-xs text-rose-600 hover:text-rose-700 font-bold px-3 py-1.5 rounded-xl border border-rose-200 hover:bg-rose-50 transition cursor-pointer shrink-0"
                  >
                    {lang === 'ar' ? 'إلغاء وتفريغ' : 'Temizle'}
                  </button>
                </div>
              </div>

              {/* CHANGES PREVIEW TABLE */}
              <div className="overflow-x-auto max-h-72 custom-scrollbar border border-slate-200 rounded-2xl">
                <table className="w-full text-xs text-start">
                  <thead className="bg-slate-100 text-slate-700 sticky top-0 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-3">{lang === 'ar' ? 'الحالة والمطابقة' : 'Durum'}</th>
                      <th className="py-2.5 px-3">SKU</th>
                      <th className="py-2.5 px-3">{lang === 'ar' ? 'الاسم (عربي)' : 'Ürün Adı (AR)'}</th>
                      <th className="py-2.5 px-3">{lang === 'ar' ? 'الاسم (تركي)' : 'Ürün Adı (TR)'}</th>
                      <th className="py-2.5 px-3">{lang === 'ar' ? 'السعر والمقارنة' : 'Fiyat / Değişim'}</th>
                      <th className="py-2.5 px-3">{lang === 'ar' ? 'الصورة' : 'Resim'}</th>
                      <th className="py-2.5 px-3">{lang === 'ar' ? 'الملاحظات والأخطاء' : 'Not / Hata'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDiffs.slice(0, 100).map((diff, idx) => {
                      const isError = diff.type === 'error' || diff.type === 'duplicate_sku';
                      return (
                        <tr key={idx} className={isError ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-slate-50'}>
                          <td className="py-2 px-3 text-slate-400 font-mono">{diff.rowNumber}</td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            {diff.type === 'new' && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-emerald-100 text-emerald-800">
                                {lang === 'ar' ? '+ جديد' : '+ Yeni'}
                              </span>
                            )}
                            {diff.type === 'update' && diff.priceChanged && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-blue-100 text-blue-800">
                                {lang === 'ar' ? '🔄 تحديث سعر' : '🔄 Fiyat Güncelle'}
                              </span>
                            )}
                            {diff.type === 'update' && !diff.priceChanged && diff.imageChanged && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-purple-100 text-purple-800">
                                {lang === 'ar' ? '🖼️ تحديث صورة' : '🖼️ Resim Güncelle'}
                              </span>
                            )}
                            {diff.type === 'update' && !diff.priceChanged && !diff.imageChanged && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-slate-100 text-slate-700">
                                {lang === 'ar' ? 'تطابق' : 'Eşleşti'}
                              </span>
                            )}
                            {isError && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-rose-200 text-rose-900">
                                {lang === 'ar' ? '🛑 موقوف (خطأ)' : '🛑 Durduruldu'}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-slate-800">{diff.sku}</td>
                          <td className="py-2 px-3 font-bold text-slate-800">{diff.nameAr}</td>
                          <td className="py-2 px-3 text-slate-600">{diff.nameTr}</td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            {diff.priceChanged ? (
                              <div className="flex items-center gap-1.5 font-mono text-xs">
                                <span className="line-through text-rose-500 text-[11px]">{diff.oldPrice} ₺</span>
                                <i className="fas fa-arrow-left rtl:rotate-0 rotate-180 text-blue-500 text-[10px]"></i>
                                <span className="font-black text-emerald-700">{diff.newPrice} ₺</span>
                              </div>
                            ) : (
                              <span className="font-mono font-bold text-emerald-700">{diff.row.price} ₺</span>
                            )}
                          </td>
                          <td className="py-2 px-3">
                            {diff.row.image ? (
                              <img
                                src={diff.row.image}
                                alt="thumb"
                                className="w-8 h-8 rounded-lg object-cover border border-slate-200"
                                onError={(e) => {
                                  (e.target as any).src = 'https://images.unsplash.com/photo-1572021335469-31706a17aaef?w=100&q=80';
                                }}
                              />
                            ) : (
                              <span className="text-slate-400 text-[10px]">-</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-xs">
                            {isError && diff.errors && diff.errors.length > 0 ? (
                              <span className="text-rose-600 font-bold block text-[11px]">
                                {lang === 'ar' ? diff.errors[0].messageAr : diff.errors[0].messageTr}
                              </span>
                            ) : (
                              <span className="text-slate-500 text-[11px]">{diff.row.subCatName || '-'}</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* 🔴 8. ADMIN APPROVES & CONFIRMATION BOX */}
              <div className="bg-slate-50 border-2 border-slate-300 rounded-2xl p-4 space-y-3">
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    id="admin-import-approval-checkbox"
                    checked={adminApproved}
                    onChange={(e) => setAdminApproved(e.target.checked)}
                    className="w-5 h-5 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer accent-emerald-600 shrink-0 mt-0.5"
                  />
                  <label
                    htmlFor="admin-import-approval-checkbox"
                    className="text-xs font-black text-slate-800 cursor-pointer select-none leading-relaxed"
                  >
                    {lang === 'ar'
                      ? `أؤكد أنا المشرف مراجعة كافة التغييرات أعلاه (${validationSummary.validRowsCount} منتج صالح) والموافقة على اعتمادها واستبعاد ${validationSummary.errorsCount} صف به أخطاء نهائياً قبل الكتابة في قاعدة البيانات.`
                      : `Tüm değişiklikleri (${validationSummary.validRowsCount} geçerli ürün) incelediğimi ve ${validationSummary.errorsCount} hatalı satırın hariç tutulmasını onaylıyorum.`}
                  </label>
                </div>

                <div className="text-[11px] text-slate-500 flex items-center gap-1.5 border-t border-slate-200 pt-2">
                  <i className="fas fa-shield-alt text-emerald-600"></i>
                  <span>
                    {lang === 'ar'
                      ? 'الحماية الإدارية الصارمة: لن يتم حفظ أي منتج قبل الضغط على زر Confirm أدناه. سيتم توثيق كل خطوة في سجل تدقيق العمليات (Audit Log).'
                      : 'Veriler Confirm butonuna basılmadan kaydedilmez. Tüm işlem denetim kaydına (Audit Log) işlenir.'}
                  </span>
                </div>
              </div>

              {/* ACTION BAR: CONFIRM & COMMIT */}
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-slate-100">
                <div className="text-xs text-slate-700 font-bold">
                  {lang === 'ar'
                    ? `إجمالي الأصناف المعتمدة للحفظ: ${validationSummary.validRowsCount} صنف (تم استبعاد ${validationSummary.errorsCount} خطأ)`
                    : `Kaydedilecek geçerli ürün: ${validationSummary.validRowsCount} (${validationSummary.errorsCount} hata hariç)`}
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={handleApplyImport}
                    disabled={!adminApproved || isProcessing || validationSummary.validRowsCount === 0}
                    className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-black px-8 py-3.5 rounded-2xl transition duration-200 flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 cursor-pointer"
                  >
                    {isProcessing ? (
                      <>
                        <i className="fas fa-spinner fa-spin"></i>
                        <span>
                          {saveProgress
                            ? (lang === 'ar' ? `جاري الحفظ والتدقيق (${saveProgress.current}/${saveProgress.total})...` : `Kaydediliyor (${saveProgress.current}/${saveProgress.total})...`)
                            : (lang === 'ar' ? 'جاري المعالجة...' : 'İşleniyor...')}
                        </span>
                      </>
                    ) : (
                      <>
                        <i className="fas fa-check-circle text-base"></i>
                        <span>
                          {lang === 'ar'
                            ? `تأكيد واعتماد الاستيراد إلى قاعدة البيانات (Confirm & Commit) (${validationSummary.validRowsCount} منتج) 🚀`
                            : `Onayla ve Veritabanına Yaz (${validationSummary.validRowsCount} ürün) 🚀`}
                        </span>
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
          {!isInline && (
            <button
              onClick={onClose}
              className="bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold px-5 py-2.5 rounded-xl transition cursor-pointer"
            >
              {lang === 'ar' ? 'إغلاق النافذة' : 'Kapat'}
            </button>
          )}
        </div>

      </div>
  );

  if (isInline) {
    return innerContent;
  }

  return (
    <div className="fixed inset-0 z-[999999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto font-sans">
      {innerContent}
    </div>
  );
};
