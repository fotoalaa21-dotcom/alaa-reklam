import React, { useState, useMemo, useEffect } from 'react';
import { Lang, Product, Order, User } from '../types';
import { CATEGORIES, PRODUCTS_DB } from '../constants';
import { 
  EXCEL_COLUMNS, 
  generateProductsCsv, 
  generateProductsTsv,
  generateProductsXlsxBlob,
  generateOrdersXlsxBlob,
  generateUsersXlsxBlob,
  generateExpensesPurchasesXlsxBlob,
  generateMasterBusinessBackupXlsx,
  generateMonthlyComprehensiveReportXlsx,
  generateEmptyProductTemplateXlsxBlob,
  parseExcelFile,
  parseRawCsvText, 
  fetchGoogleSheetCsv,
  validateProductExcelRows,
  processProductImport,
  ProductExcelRow,
  ProductValidationError,
  ProductImportDiff,
  SkippedExcelRow,
  ImportValidationSummary,
  analyzeUploadedCategoriesTree,
  splitEffectiveCategoryPath,
  inferCategoryIdFromSubCat
} from '../utils/excelProductSync';
import {
  saveProductsBatchToFirestore,
  pushCatalogSnapshotToServer
} from '../firebaseService';
import {
  sanitizeDemoUrl,
  getSubscriptionDurationDays,
  isFreeTrialVariant,
} from '../utils/digitalSubscription';
import {
  saveActivityLogToFirestore,
  purgeProductsAndSetupMasterTemplate,
  purgeAllProductsCompletely
} from '../adminFirebaseService';
import { auth } from '../firebase';
import { authFetch } from '../utils/authFetch';
import { detectNeedsLocalization, localizeAndProofreadBatch, LocalizableProductPayload } from '../utils/productLocalizationAI';
import { NO_IMAGE_PLACEHOLDER_SVG } from '../utils/productImageHelper';
import { normalizeCategoryAliasKey } from '../utils/categoryTreeSync';
import { runCategoryTreeAutoSyncAdvisor, CategoryTreeAutoSyncResult } from '../utils/aiCategoryTreeHelper';
import { OperationProgressBar, OperationProgressState } from './OperationProgressBar';

const sanitizeFirestoreId = (raw: string): string => {
  const cleaned = (raw || '')
    .trim()
    .replace(/#/g, 'HASH-')
    .replace(/[\/\s]+/g, '-')
    .replace(/[^a-zA-Z0-9\-_.ء-ي]/g, '')
    .replace(/-+/g, '-');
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
    const saved = localStorage.getItem('alaa_last_google_sheet_url') || '';
    if (saved.includes('1bQvsUq_bCHiv1hv8Oks5DbTt13vjLkKVaIjJQ1Rkg0s')) {
      try { localStorage.removeItem('alaa_last_google_sheet_url'); } catch (_) {}
      return '';
    }
    return saved;
  });
  const [isFetchingSheet, setIsFetchingSheet] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteParseError, setPasteParseError] = useState<string | null>(null);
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
    return saved !== null ? saved === 'true' : false;
  });
  const [showShareGuide, setShowShareGuide] = useState(false);
  const [showWebhookScript, setShowWebhookScript] = useState(false);
  const [showPullScript, setShowPullScript] = useState(false);
  const [isPurging, setIsPurging] = useState(false);
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const [isLocalizingAI, setIsLocalizingAI] = useState(false);
  const [aiLocalizeProgress, setAiLocalizeProgress] = useState<{ done: number; total: number } | null>(null);
  const [autoLocalizeBeforeSave, setAutoLocalizeBeforeSave] = useState(false);
  const [aiLocalizedCount, setAiLocalizedCount] = useState<number>(0);
  const [previewLimit, setPreviewLimit] = useState<number>(5000);
  const [parseMeta, setParseMeta] = useState<{ rawTotalRows: number; skippedRows: SkippedExcelRow[] } | null>(null);
  const [showSkippedDetails, setShowSkippedDetails] = useState(false);
  const [showAllTreeSections, setShowAllTreeSections] = useState(false);
  const [isSyncingTreeWithAI, setIsSyncingTreeWithAI] = useState(false);
  const [treeAdvisorReport, setTreeAdvisorReport] = useState<CategoryTreeAutoSyncResult | null>(null);
  const [treeSyncVersion, setTreeSyncVersion] = useState(0);
  const [operationProgress, setOperationProgress] = useState<OperationProgressState | null>(null);

  const categoryTreeAudit = useMemo(() => {
    if (!parsedRows || parsedRows.length === 0) return null;
    return analyzeUploadedCategoriesTree(parsedRows);
  }, [parsedRows, treeSyncVersion]);

  const handleAutoSyncMissingCategoriesWithAdvisor = async () => {
    if (!categoryTreeAudit || categoryTreeAudit.missingSections.length === 0 || isSyncingTreeWithAI) return;
    setIsSyncingTreeWithAI(true);
    setOperationProgress({
      status: 'running',
      title: lang === 'ar'
        ? `جاري تحليل وإضافة ${categoryTreeAudit.missingSections.length} قسم عبر المستشار الذكي...`
        : `${categoryTreeAudit.missingSections.length} eksik kategori Akıllı Danışman ile işleniyor...`,
      detail: lang === 'ar' ? 'يتم اختيار المظلة المناسبة وحفظ الأقسام الجديدة في قاعدة البيانات' : 'Uygun üst kategori seçiliyor ve kaydediliyor',
    });
    try {
      const sampleProductsBySection = new Map<string, string[]>();
      for (const row of parsedRows) {
        if (!row.subCatName) continue;
        const { sectionName } = splitEffectiveCategoryPath(row.subCatName);
        const key = normalizeCategoryAliasKey(sectionName);
        if (!key) continue;
        const list = sampleProductsBySection.get(key) || [];
        const cleanTitle = (row.nameAr || row.nameTr || '').replace(/^⬅️?\s*/g, '').trim();
        if (cleanTitle && list.length < 5 && !list.includes(cleanTitle)) {
          list.push(cleanTitle);
          sampleProductsBySection.set(key, list);
        }
      }

      const result = await runCategoryTreeAutoSyncAdvisor({
        missingSections: categoryTreeAudit.missingSections,
        sampleProductsBySection,
      });

      const updatedRows = parsedRows.map((row) => {
        if (!row.subCatName) return row;
        const { sectionName } = splitEffectiveCategoryPath(row.subCatName);
        const key = normalizeCategoryAliasKey(sectionName);
        const advisorCatId =
          result.sectionToCatIdMap.get(key) ||
          result.sectionToCatIdMap.get(sectionName) ||
          inferCategoryIdFromSubCat(row.subCatName);
        if (advisorCatId && advisorCatId !== row.catId) {
          return { ...row, catId: advisorCatId };
        }
        return row;
      });

      setParsedRows(updatedRows);
      setValidationSummary(validateProductExcelRows(updatedRows, products));
      setTreeSyncVersion((v) => v + 1);
      setTreeAdvisorReport(result);

      const doneMsgAr = `تم تحديث شجرة المتجر تلقائياً: إضافة ${result.createdCount} قسم جديد، تحديث ${result.renamedCount}، وربط ${result.mappedCount} قسم بنجاح ✓`;
      const doneMsgTr = `Mağaza ağacı güncellendi: ${result.createdCount} yeni, ${result.renamedCount} güncellenen, ${result.mappedCount} eşleştirilen kategori ✓`;
      setOperationProgress({
        status: 'success',
        title: lang === 'ar' ? doneMsgAr : doneMsgTr,
        detail: result.summaryAr,
        current: result.decisions.length,
        total: result.decisions.length || 1,
        percent: 100,
      });

      safeToast(lang === 'ar' ? `✨ ${doneMsgAr}` : `✨ ${doneMsgTr}`, 'success');
    } catch (err: any) {
      const msg =
        err?.message ||
        (lang === 'ar'
          ? 'تعذر تحديث شجرة الأقسام عبر المستشار الذكي حالياً.'
          : 'Akıllı danışman kategori ağacını güncelleyemedi.');
      setOperationProgress({
        status: 'error',
        title: lang === 'ar' ? 'تعذر تحديث شجرة الأقسام' : 'Kategori ağacı güncellenemedi',
        detail: msg,
      });
      safeToast(`⚠️ ${msg}`, 'error');
    } finally {
      setIsSyncingTreeWithAI(false);
    }
  };
  const [publishReport, setPublishReport] = useState<{
    totalProducts: number;
    totalVariants: number;
    totalRows: number;
    duplicatesHandled: { sku: string; assignedId: string; nameAr: string }[];
    byCategory: { catId: number; nameAr: string; nameTr: string; count: number; variantsCount: number }[];
    items: { order: number; sku: string; nameAr: string; nameTr: string; catNameAr: string; catNameTr: string; price?: number; variantsCount: number }[];
  } | null>(null);
  const [webhookStatus, setWebhookStatus] = useState<{
    checked: boolean;
    testing: boolean;
    configured: boolean;
    ok?: boolean;
    message?: string;
  }>({ checked: false, testing: false, configured: false });

  useEffect(() => {
    if (!isOpen && !isInline) return;
    let cancelled = false;
    authFetch('/api/sheets-webhook/test', { method: 'GET' })
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (!cancelled) {
          setWebhookStatus({
            checked: true,
            testing: false,
            configured: Boolean(data?.configured),
            ok: Boolean(data?.success),
            message: data?.message || data?.error || ''
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWebhookStatus(prev => ({ ...prev, checked: true, testing: false }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, isInline]);

  const handleTestSheetsWebhookConnection = async () => {
    setWebhookStatus(prev => ({ ...prev, testing: true }));
    try {
      const res = await authFetch('/api/sheets-webhook/test', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      setWebhookStatus({
        checked: true,
        testing: false,
        configured: Boolean(data?.configured),
        ok: Boolean(res.ok && data?.success),
        message: data?.message || data?.error || ''
      });
      if (res.ok && data?.success) {
        safeToast(
          data.configured
            ? '✅ الاتصال ناجح! مفتاح SHEETS_WEBHOOK_SECRET مضبوط ومفعل للمزامنة التلقائية.'
            : '✅ السيرفر يستجيب بنجاح (يرجى إضافة SHEETS_WEBHOOK_SECRET في خزنة المفاتيح لتفعيل المزامنة من Google Sheets).',
          data.configured ? 'success' : 'info'
        );
      } else {
        safeToast(data?.error || '⚠️ تعذر التحقق من اتصال Webhook', 'error');
      }
    } catch (err: any) {
      setWebhookStatus(prev => ({ ...prev, testing: false, ok: false }));
      safeToast(err?.message || '⚠️ خطأ في اختبار الاتصال', 'error');
    }
  };

  const LOCAL_BACKUP_KEY = 'alaa_products_backups_v1';

  const saveLocalProductsBackup = (currentProducts: Product[], reason: string) => {
    try {
      const snapshot = {
        id: `backup_${Date.now()}`,
        createdAt: new Date().toISOString(),
        reason,
        count: currentProducts.length,
        products: currentProducts
      };
      let existing: any[] = [];
      try {
        const raw = localStorage.getItem(LOCAL_BACKUP_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) existing = parsed;
        }
      } catch {
        existing = [];
      }
      const next = [snapshot, ...existing].slice(0, 3);
      try {
        localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify(next));
      } catch {
        // Fallback to keeping only the single latest snapshot if storage quota is tight
        try {
          localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify([snapshot]));
        } catch {}
      }
      return snapshot;
    } catch {
      return null;
    }
  };

  const getLatestLocalProductsBackup = (): { id: string; createdAt: string; reason: string; count: number; products: Product[] } | null => {
    try {
      const raw = localStorage.getItem(LOCAL_BACKUP_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0 && Array.isArray(parsed[0]?.products)) {
        return parsed[0];
      }
    } catch {}
    return null;
  };

  const handleRestoreLastBackup = async () => {
    const confirmMsg = lang === 'ar'
      ? '↩️ تراجع عن آخر مزامنة:\n\nهل تريد استعادة النسخة الاحتياطية الأخيرة للمنتجات؟'
      : '↩️ Son Eşitlemeyi Geri Al:\n\nSon ürün yedeğini geri yüklemek istediğinizden emin misiniz?';
    if (!window.confirm(confirmMsg)) return;

    setIsRestoringBackup(true);
    try {
      const localBackup = getLatestLocalProductsBackup();
      if (localBackup && localBackup.products.length > 0) {
        setOperationProgress({
          status: 'running',
          title: lang === 'ar' ? 'جاري استعادة النسخة الاحتياطية إلى قاعدة البيانات...' : 'Yedek veritabanına geri yükleniyor...',
          detail: lang === 'ar' ? `عدد المنتجات: ${localBackup.products.length}` : `${localBackup.products.length} ürün`,
          current: 0,
          total: localBackup.products.length,
          percent: 5,
        });
        await saveProductsBatchToFirestore(localBackup.products, (info) => {
          setOperationProgress({
            status: 'running',
            title: lang === 'ar'
              ? `جاري استعادة المنتجات (${info.current} من ${info.total})...`
              : `Ürünler geri yükleniyor (${info.current}/${info.total})...`,
            detail: lang === 'ar'
              ? `الدفعة ${info.batchIndex} من ${info.totalBatches}`
              : `Grup ${info.batchIndex}/${info.totalBatches}`,
            current: info.current,
            total: info.total,
            percent: info.percent,
          });
        });
        PRODUCTS_DB.length = 0;
        PRODUCTS_DB.push(...localBackup.products);
        try {
          localStorage.setItem('alaa_cached_products', JSON.stringify(PRODUCTS_DB));
          localStorage.setItem('alaa_last_sync_timestamp', String(Date.now()));
        } catch {}
        setOperationProgress({
          status: 'success',
          title: lang === 'ar'
            ? `تم التراجع بنجاح واستعادة ${localBackup.products.length} منتج من النسخة الاحتياطية ✓`
            : `${localBackup.products.length} ürün yedekten geri yüklendi ✓`,
          detail: localBackup.id,
          current: localBackup.products.length,
          total: localBackup.products.length,
          percent: 100,
        });
        safeToast(
          lang === 'ar'
            ? `↩️ تم التراجع بنجاح واستعادة ${localBackup.products.length} منتج من النسخة الاحتياطية (${localBackup.id})!`
            : `↩️ ${localBackup.products.length} ürün yedekten geri yüklendi!`,
          'success'
        );
        if (onProductsUpdated) onProductsUpdated();
        return;
      }

      const res = await authFetch('/api/products/restore-backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        safeToast(data?.error || (lang === 'ar' ? '⚠️ لا توجد نسخة احتياطية سابقة لاستعادتها' : 'Yedek bulunamadı'), 'error');
        return;
      }
      safeToast(
        lang === 'ar'
          ? `↩️ تم التراجع بنجاح واستعادة ${data.restoredCount} منتج من النسخة الاحتياطية (${data.backupId})!`
          : `↩️ ${data.restoredCount} ürün yedekten geri yüklendi!`,
        'success'
      );
      if (onProductsUpdated) onProductsUpdated();
    } catch (err: any) {
      safeToast(err?.message || '⚠️ فشل التراجع عن آخر مزامنة', 'error');
    } finally {
      setIsRestoringBackup(false);
    }
  };

  const handlePurgeStoreAndSetupMaster = async () => {
    const confirmMsg = lang === 'ar'
      ? '🚀 تنظيف المتجر وإعداد القالب الماستر القياسي:\n\nهل أنت متأكد من مسح جميع المنتجات الحالية والاحتفاظ بالمنتج القياسي المكتمل لاختبار الواجهة وسرعة المعاينة؟'
      : '🚀 Mağaza Temizliği ve Master Şablon:\n\nTüm ürünleri silip standart master şablonu yüklemek istediğinizden emin misiniz?';
    
    if (!window.confirm(confirmMsg)) return;

    try {
      setIsPurging(true);
      const count = await purgeProductsAndSetupMasterTemplate();
      safeToast(
        lang === 'ar'
          ? `🚀 تم تنظيف المتجر وتفعيل القالب القياسي الماستر بنجاح!`
          : `🚀 Mağaza temizlendi ve master şablon aktifleştirildi!`,
        'success'
      );
      if (onProductsUpdated) {
        onProductsUpdated();
      }
      onClose();
    } catch (err: any) {
      console.error('Error purging store:', err);
      safeToast(lang === 'ar' ? `⚠️ حدث خطأ أثناء تنظيف المتجر: ${err?.message || err}` : `Hata: ${err?.message || err}`, 'error');
    } finally {
      setIsPurging(false);
    }
  };

  const handlePurgeAllProductsCompletely = async () => {
    const confirmMsg = lang === 'ar'
      ? '🚨 مسح كل المنتجات بدون إضافة منتجات تجريبية:\n\nهل أنت متأكد تماماً من مسح جميع المنتجات والملفات المالية الفرعية والكاش نهائياً من قاعدة البيانات بدون إضافة أي منتجات تجريبية؟ لا يمكن التراجع عن هذا الإجراء!'
      : '🚨 Tüm Ürünleri Tamamen Sil:\n\nVeritabanındaki ve önbellekteki TÜM ürünleri hiçbir test ürünü eklemeden tamamen silmek istediğinizden emin misiniz? Bu işlem geri alınamaz!';
    
    if (!window.confirm(confirmMsg)) return;

    try {
      setIsPurging(true);
      const count = await purgeAllProductsCompletely();
      safeToast(
        lang === 'ar'
          ? `🗑️ تم مسح جميع المنتجات (${count} منتج) وتنظيف الكاش بالكامل. الكتالوج الآن فارغ ونظيف تماماً!`
          : `🗑️ Tüm ürünler (${count} ürün) silindi. Kataloğunuz artık tamamen boş!`,
        'success'
      );
      if (onProductsUpdated) {
        onProductsUpdated();
      }
      onClose();
    } catch (err: any) {
      console.error('Error purging all products completely:', err);
      safeToast(lang === 'ar' ? `⚠️ حدث خطأ أثناء مسح المنتجات: ${err?.message || err}` : `Hata: ${err?.message || err}`, 'error');
    } finally {
      setIsPurging(false);
    }
  };

  const handleDownloadEmptyTemplate = () => {
    try {
      const blob = generateEmptyProductTemplateXlsxBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `alaa_reklam_empty_template_${new Date().toISOString().split('T')[0]}.xlsx`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      safeToast(
        lang === 'ar'
          ? '📥 تم تحميل قالب إكسل الفارغ الشامل بكافة الأعمدة والمواصفات بنجاح!'
          : '📥 Boş Excel ürün şablonu indirildi!',
        'success'
      );
    } catch (err: any) {
      console.error('Download empty template error:', err);
      safeToast(lang === 'ar' ? '⚠️ حدث خطأ أثناء تحميل القالب' : 'Şablon indirme hatası', 'error');
    }
  };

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

  // 5. Export Master Business 5-in-1 Workbook (.xlsx)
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
          ? '🌟 تم تصدير ملف إكسل الأعمال الشامل (5 أوراق عمل كاملة في ملف واحد) بنجاح!'
          : '🌟 5 Sayfalı Kapsamlı İşletme Excel Dosyası indirildi!',
        'success'
      );
    } catch (err: any) {
      console.error('Export Master Workbook error:', err);
      safeToast(lang === 'ar' ? '⚠️ حدث خطأ أثناء تصدير الملف الشامل' : 'Kapsamlı dosya indirme hatası', 'error');
    }
  };

  // 5b. Export Monthly Comprehensive Report (.xlsx — ملخص، طلبات، عملاء، منتجات، مصروفات)
  const handleExportMonthlyReportXLSX = () => {
    try {
      const blob = generateMonthlyComprehensiveReportXlsx(products, orders, users, expenses, categories || CATEGORIES);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `alaa_reklam_monthly_report_${new Date().toISOString().slice(0, 7)}.xlsx`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      safeToast(
        lang === 'ar'
          ? '📅 تم تصدير التقرير الشهري الشامل (5 أوراق عمل: ملخص، طلبات، عملاء، منتجات، مصروفات) بنجاح!'
          : '📅 Aylık Kapsamlı Rapor (5 Sayfa) Excel olarak indirildi!',
        'success'
      );
    } catch (err: any) {
      console.error('Export Monthly Report error:', err);
      safeToast(lang === 'ar' ? '⚠️ حدث خطأ أثناء تصدير التقرير الشهري' : 'Aylık rapor indirme hatası', 'error');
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
    setTreeAdvisorReport(null);
    setOperationProgress({
      status: 'running',
      title: lang === 'ar' ? `جاري قراءة وتحليل ملف الإكسل (${file.name})...` : `Excel dosyası okunuyor (${file.name})...`,
      detail: lang === 'ar' ? 'يتم فحص الأعمدة والأسعار وتصنيف الأقسام تلقائياً' : 'Sütunlar, fiyatlar ve kategoriler analiz ediliyor',
      percent: 35,
    });

    try {
      const { rows, errors, skippedRows, rawTotalRows } = await parseExcelFile(file);
      if (errors.length > 0 && rows.length === 0) {
        setOperationProgress({
          status: 'error',
          title: lang === 'ar' ? 'تعذر قراءة الملف' : 'Dosya okunamadı',
          detail: errors[0],
        });
        safeToast(errors[0], 'error');
        return;
      }
      setParsedRows(rows);
      setParseMeta({ rawTotalRows, skippedRows });
      setShowSkippedDetails(false);
      const summary = validateProductExcelRows(rows, products);
      setValidationSummary(summary);
      setAdminApproved(false);

      if (rows.length > 0) {
        setOperationProgress({
          status: 'success',
          title: lang === 'ar'
            ? `تمت قراءة وتحليل ${rows.length} صف من (${file.name}) بنجاح ✓`
            : `${rows.length} ürün satırı okundu (${file.name}) ✓`,
          detail: lang === 'ar'
            ? `صالح للاعتماد: ${summary.validRowsCount} | أخطاء: ${summary.errorsCount} — راجع الجدول ثم اضغط اعتماد الحفظ`
            : `Geçerli: ${summary.validRowsCount} | Hata: ${summary.errorsCount}`,
          current: rows.length,
          total: rows.length,
          percent: 100,
        });
        safeToast(
          lang === 'ar'
            ? `🔍 تم استخراج ${rows.length} صف من (${file.name})! راجع بطاقات الإحصاء وقائمة الأخطاء أدناه.`
            : `🔍 ${rows.length} ürün satırı okundu (${file.name})!`,
          'success'
        );
      }
    } catch (err: any) {
      console.error('File parsing error:', err);
      setOperationProgress({
        status: 'error',
        title: lang === 'ar' ? 'فشل في قراءة ملف الإكسل' : 'Dosya okunamadı',
        detail: err?.message || '',
      });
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
    setTreeAdvisorReport(null);
    setOperationProgress({
      status: 'running',
      title: lang === 'ar' ? 'جاري سحب البيانات من Google Sheets وتحليلها...' : 'Google Sheets verileri çekiliyor...',
      detail: lang === 'ar' ? 'يتم الاتصال بالجدول ومطابقة الأعمدة والأسعار' : 'Tabloya bağlanılıyor ve sütunlar analiz ediliyor',
      percent: 40,
    });
    try {
      const { rows, errors, skippedRows, rawTotalRows } = await fetchGoogleSheetCsv(googleSheetUrl);
      if (errors.length > 0 && rows.length === 0) {
        setOperationProgress({
          status: 'error',
          title: lang === 'ar' ? 'تعذر سحب البيانات من Google Sheets' : 'Google Sheets okunamadı',
          detail: errors[0],
        });
        safeToast(errors[0], 'error');
        return;
      }
      setParsedRows(rows);
      setParseMeta(rawTotalRows ? { rawTotalRows, skippedRows: skippedRows || [] } : null);
      setShowSkippedDetails(false);
      setUploadedFileName('Google Sheets Live Data');
      const summary = validateProductExcelRows(rows, products);
      setValidationSummary(summary);
      setAdminApproved(false);

      setOperationProgress({
        status: 'success',
        title: lang === 'ar'
          ? `تم سحب وتحليل ${rows.length} منتج من Google Sheets بنجاح ✓`
          : `Google Sheets'ten ${rows.length} ürün çekildi ✓`,
        detail: lang === 'ar'
          ? `صالح للاعتماد: ${summary.validRowsCount} | أخطاء: ${summary.errorsCount}`
          : `Geçerli: ${summary.validRowsCount} | Hata: ${summary.errorsCount}`,
        current: rows.length,
        total: rows.length,
        percent: 100,
      });

      safeToast(
        lang === 'ar'
          ? `🔄 تمت قراءة وتحليل ${rows.length} منتج بنجاح من جدول جوجل! راجع ملخص التغييرات والأخطاء أدناه ثم وافق على الاعتماد.`
          : `🔄 Google Sheets'ten ${rows.length} ürün başarıyla çekildi ve doğrulandı!`,
        'success'
      );
    } catch (err: any) {
      console.error('Google sheet sync error:', err);
      setOperationProgress({
        status: 'error',
        title: lang === 'ar' ? 'حدث خطأ أثناء المزامنة مع Google Sheets' : 'Google senkronizasyon hatası',
        detail: err?.message || '',
      });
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
      const msg = lang === 'ar' ? '⚠️ يرجى لصق بيانات الجدول أولاً' : 'Lütfen tabloyu yapıştırın';
      setPasteParseError(msg);
      safeToast(msg, 'error');
      return;
    }

    setAuditLogInfo(null);
    setPasteParseError(null);
    const { rows, errors, skippedRows, rawTotalRows } = parseRawCsvText(pasteText);
    if (rows.length === 0) {
      const errMsg = errors[0] || (lang === 'ar'
        ? 'لم يتم العثور على صفوف منتجات صالحة. تأكد من النسخ مباشرة من خلايا Excel أو Google Sheets (من العمود A).'
        : 'Geçerli ürün satırı bulunamadı. Lütfen Excel veya Google Sheets hücrelerinden doğrudan kopyalayın.');
      setPasteParseError(errMsg);
      setParsedRows([]);
      setParseMeta(null);
      setValidationSummary(null);
      safeToast(errMsg, 'error');
      return;
    }
    setParsedRows(rows);
    setParseMeta({ rawTotalRows, skippedRows });
    setShowSkippedDetails(false);
    setUploadedFileName('Pasted Table Content');
    const summary = validateProductExcelRows(rows, products);
    setValidationSummary(summary);
    setAdminApproved(false);

    if (summary.errorsCount > 0 && summary.validRowsCount === 0) {
      safeToast(
        lang === 'ar'
          ? `⚠️ تم قراءة ${rows.length} صف، لكن توجد نواقص تمنع الاعتماد (راجع قسم الأخطاء أدناه).`
          : `⚠️ ${rows.length} satır okundu ancak hatalar mevcut.`,
        'error'
      );
    } else {
      safeToast(
        lang === 'ar'
          ? `📋 تم التعرف على ${rows.length} صف والتحقق من صحتها! راجع المعاينة أدناه.`
          : `📋 ${rows.length} satır ayrıştırıldı ve doğrulandı!`,
        'info'
      );
    }
  };

  const rowsNeedingLocalizationCount = useMemo(() => {
    if (!validationSummary?.validRowsToCommit) return 0;
    return validationSummary.validRowsToCommit.filter((r) => detectNeedsLocalization(r)).length;
  }, [validationSummary]);

  const applyLocalizedMapToRows = (
    rows: ProductExcelRow[],
    localizedMap: Map<string, LocalizableProductPayload>
  ): ProductExcelRow[] => {
    return rows.map((r, idx) => {
      const key = `${r.rowNumber ?? idx}:${(r.sku || '').trim()}`;
      const loc = localizedMap.get(key);
      if (!loc) return r;
      return {
        ...r,
        nameAr: loc.nameAr?.trim() || r.nameAr,
        nameTr: loc.nameTr?.trim() || r.nameTr,
        subCatName: loc.subCatName?.trim() || r.subCatName,
        descAr: loc.descAr?.trim() || r.descAr,
        descTr: loc.descTr?.trim() || r.descTr,
        expandedDescAr: loc.expandedDescAr?.trim() || r.expandedDescAr,
        expandedDescTr: loc.expandedDescTr?.trim() || r.expandedDescTr,
        material: loc.material?.trim() || r.material,
        specifications: loc.specifications?.trim() || r.specifications,
        fileInstructions: loc.fileInstructions?.trim() || r.fileInstructions,
        shippingInfo: loc.shippingInfo?.trim() || r.shippingInfo,
        prepTime: loc.prepTime?.trim() || r.prepTime,
        unitNote: loc.unitNote?.trim() || r.unitNote,
        seoTitle: loc.seoTitle?.trim() || r.seoTitle,
        seoMetaDesc: loc.seoMetaDesc?.trim() || r.seoMetaDesc,
      };
    });
  };

  const handleRunAiLocalizeExcel = async (mode: 'needed' | 'all') => {
    if (!validationSummary || validationSummary.validRowsToCommit.length === 0) return;
    const validSet = new Set(validationSummary.validRowsToCommit);
    const targetPayloads: LocalizableProductPayload[] = [];

    parsedRows.forEach((r, idx) => {
      if (!validSet.has(r)) return;
      if (mode === 'needed' && !detectNeedsLocalization(r)) return;
      targetPayloads.push({
        key: `${r.rowNumber ?? idx}:${(r.sku || '').trim()}`,
        nameAr: r.nameAr,
        nameTr: r.nameTr,
        subCatName: r.subCatName,
        descAr: r.descAr,
        descTr: r.descTr,
        expandedDescAr: r.expandedDescAr,
        expandedDescTr: r.expandedDescTr,
        material: r.material,
        specifications: r.specifications,
        fileInstructions: r.fileInstructions,
        shippingInfo: r.shippingInfo,
        prepTime: r.prepTime,
        unitNote: r.unitNote,
        seoTitle: r.seoTitle,
        seoMetaDesc: r.seoMetaDesc,
      });
    });

    if (targetPayloads.length === 0) {
      safeToast(
        lang === 'ar'
          ? '✅ جميع الصفوف الصالحة مترجمة ومضبوطة بالفعل بين العربية والتركية!'
          : '✅ Tüm geçerli satırlar zaten çevrilmiş durumda!',
        'info'
      );
      return;
    }

    setIsLocalizingAI(true);
    setAiLocalizeProgress({ done: 0, total: targetPayloads.length });
    setOperationProgress({
      status: 'running',
      title: lang === 'ar' ? 'جاري الترجمة والتدقيق الإملائي بالذكاء الاصطناعي...' : 'Yapay zeka ile çeviri ve kontrol yapılıyor...',
      detail: lang === 'ar' ? 'تتم معالجة الأسماء والأوصاف بين العربية والتركية' : 'Arapça ve Türkçe metinler işleniyor',
      current: 0,
      total: targetPayloads.length,
      percent: 5,
    });
    try {
      const localizedMap = await localizeAndProofreadBatch(targetPayloads, (done, total) => {
        setAiLocalizeProgress({ done, total });
        setOperationProgress({
          status: 'running',
          title: lang === 'ar'
            ? `جاري الترجمة والتدقيق (${done} من ${total})...`
            : `Çeviri ve kontrol (${done}/${total})...`,
          detail: lang === 'ar' ? 'لا تغلق النافذة — التقدم يتحدث تلقائياً' : 'İlerleme canlı olarak güncelleniyor',
          current: done,
          total,
          percent: total > 0 ? Math.round((done / total) * 100) : 0,
        });
      });
      const updatedRows = applyLocalizedMapToRows(parsedRows, localizedMap);
      setParsedRows(updatedRows);
      const nextSummary = validateProductExcelRows(updatedRows, products);
      setValidationSummary(nextSummary);
      setAiLocalizedCount(localizedMap.size);
      setOperationProgress({
        status: 'success',
        title: lang === 'ar'
          ? `تم ترجمة وتدقيق ${localizedMap.size} صف إملائياً بنجاح ✓`
          : `${localizedMap.size} satır başarıyla çevrildi ve düzeltildi ✓`,
        detail: lang === 'ar' ? 'أصبحت الصفوف جاهزة للاعتماد والحفظ في قاعدة البيانات' : 'Satırlar veritabanına kaydedilmeye hazır',
        current: localizedMap.size,
        total: targetPayloads.length,
        percent: 100,
      });
      safeToast(
        lang === 'ar'
          ? `✨ تم ترجمة وتدقيق ${localizedMap.size} صف إملائياً بين العربية والتركية بنجاح! يمكنك مراجعة الجدول الآن.`
          : `✨ ${localizedMap.size} satır başarıyla çevrildi ve düzeltildi!`,
        'success'
      );
    } catch (err: any) {
      setOperationProgress({
        status: 'error',
        title: lang === 'ar' ? 'تعذر إتمام الترجمة والتدقيق' : 'Çeviri hatası',
        detail: err?.message || '',
      });
      safeToast(
        lang === 'ar'
          ? `⚠️ تعذر إتمام الترجمة والتدقيق: ${err?.message || 'خطأ غير معروف'}`
          : `⚠️ Çeviri hatası: ${err?.message || 'Bilinmeyen hata'}`,
        'error'
      );
    } finally {
      setIsLocalizingAI(false);
      setAiLocalizeProgress(null);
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
    let rowsToCommit = validationSummary.validRowsToCommit;
    setSaveProgress({ current: 0, total: rowsToCommit.length });
    setOperationProgress({
      status: 'running',
      title: lang === 'ar'
        ? `جاري تجهيز وتدقيق ${rowsToCommit.length} صف للحفظ...`
        : `${rowsToCommit.length} satır kayıt için hazırlanıyor...`,
      detail: lang === 'ar' ? 'المرحلة 1/3: تجميع المنتجات الرئيسية وربط المتغيرات' : 'Aşama 1/3: Ürünler ve varyantlar düzenleniyor',
      current: 0,
      total: rowsToCommit.length,
      percent: 6,
    });

    try {
      // Automatically translate & proofread any row that still has Turkish-in-Arabic or missing Arabic/Turkish
      if (autoLocalizeBeforeSave) {
        const pendingPayloads: LocalizableProductPayload[] = [];
        rowsToCommit.forEach((r, idx) => {
          if (detectNeedsLocalization(r)) {
            pendingPayloads.push({
              key: `${r.rowNumber ?? idx}:${(r.sku || '').trim()}`,
              nameAr: r.nameAr,
              nameTr: r.nameTr,
              subCatName: r.subCatName,
              descAr: r.descAr,
              descTr: r.descTr,
              expandedDescAr: r.expandedDescAr,
              expandedDescTr: r.expandedDescTr,
              material: r.material,
              specifications: r.specifications,
              fileInstructions: r.fileInstructions,
              shippingInfo: r.shippingInfo,
              prepTime: r.prepTime,
              unitNote: r.unitNote,
              seoTitle: r.seoTitle,
              seoMetaDesc: r.seoMetaDesc,
            });
          }
        });

        if (pendingPayloads.length > 0) {
          setIsLocalizingAI(true);
          setAiLocalizeProgress({ done: 0, total: pendingPayloads.length });
          try {
            const localizedMap = await localizeAndProofreadBatch(pendingPayloads, (done, total) => {
              setAiLocalizeProgress({ done, total });
            });
            rowsToCommit = applyLocalizedMapToRows(rowsToCommit, localizedMap);
          } catch (aiErr: any) {
            console.warn('[ExcelSync] Optional pre-save AI localization skipped due to error:', aiErr?.message || aiErr);
            safeToast(
              lang === 'ar'
                ? '⚠️ تم تجاوز الترجمة التلقائية مؤقتاً ومتابعة نشر المنتجات مباشرة — يمكنك الترجمة لاحقاً من لوحة المنتجات.'
                : '⚠️ Otomatik çeviri atlandı, ürünler doğrudan kaydediliyor.',
              'info'
            );
          } finally {
            setIsLocalizingAI(false);
            setAiLocalizeProgress(null);
          }
        }
      }

      const defaultImg = '';
      const parentAndSingleMap = new Map<string, Product>();
      const parentBySkuLookup = new Map<string, Product>();
      const usedProdIdsInBatch = new Set<string>();
      const skuCountInBatch = new Map<string, number>();
      const duplicatesHandled: { sku: string; assignedId: string; nameAr: string }[] = [];
      const rawVariantsToAttach: any[] = [];

      const allocateUniqueProdId = (baseId: string, cleanSkuStr: string, nameArStr: string): string => {
        if (!usedProdIdsInBatch.has(baseId)) {
          usedProdIdsInBatch.add(baseId);
          return baseId;
        }
        let suffix = 2;
        while (usedProdIdsInBatch.has(`${baseId}-${suffix}`)) {
          suffix++;
        }
        const uniqueId = `${baseId}-${suffix}`;
        usedProdIdsInBatch.add(uniqueId);
        duplicatesHandled.push({ sku: cleanSkuStr || baseId, assignedId: uniqueId, nameAr: nameArStr || cleanSkuStr });
        return uniqueId;
      };

      for (let i = 0; i < rowsToCommit.length; i++) {
        const row = rowsToCommit[i];
        const cleanSku = (row.sku || '').trim();
        const skuUpper = cleanSku.toUpperCase();
        const prevOccurrences = skuUpper ? (skuCountInBatch.get(skuUpper) || 0) : 0;
        if (skuUpper) skuCountInBatch.set(skuUpper, prevOccurrences + 1);
        const isDuplicateInThisBatch = prevOccurrences > 0;

        const cleanParentSku = (row.parentSku && row.parentSku.trim() !== '' && row.parentSku.trim() !== '-')
          ? row.parentSku.trim()
          : undefined;
        const isParentRow = row.productType === 'parent' || skuUpper.endsWith('-SERIES');
        const isVariantRow = !isParentRow && (
          row.productType === 'variant' ||
          Boolean(cleanParentSku) ||
          (row.nameAr && (row.nameAr.trim().startsWith('⬅️') || row.nameAr.trim().startsWith('⬅')))
        );

        const safeFromCleanSku = cleanSku ? sanitizeFirestoreId(cleanSku) : '';
        const existing = !isDuplicateInThisBatch
          ? products.find(
              (p) =>
                (cleanSku && (p.id === cleanSku || p.sku === cleanSku || p.id === safeFromCleanSku))
            )
          : undefined;

        const baseProdId = sanitizeFirestoreId(existing?.id || cleanSku || `prod-${Date.now()}-${i}`);
        const rowSortOrder = row.rowNumber || (i + 1);

        const keywordsList = row.keywords
          ? row.keywords.split(',').map((k) => k.trim()).filter(Boolean)
          : existing?.keywords || [];

        const determinedPricingMode: 'unit' | 'area' = row.pricingMode || (
          (row.unitNote && (row.unitNote.includes('m²') || row.unitNote.includes('m2') || row.unitNote.includes('متر') || row.unitNote.toLowerCase().includes('area')))
            ? 'area'
            : (existing?.pricingMode || 'unit')
        );

        if (isVariantRow && cleanParentSku) {
          const variantId = isDuplicateInThisBatch
            ? `${cleanSku || baseProdId}__r${rowSortOrder}`
            : (cleanSku || baseProdId);
          if (isDuplicateInThisBatch) {
            duplicatesHandled.push({
              sku: cleanSku || baseProdId,
              assignedId: variantId,
              nameAr: (row.nameAr || '').replace(/^⬅️?\s*/g, '').trim()
            });
          }
          rawVariantsToAttach.push({
            id: variantId,
            sku: cleanSku || baseProdId,
            parentSku: cleanParentSku,
            sortOrder: rowSortOrder,
            nameAr: (row.nameAr || '').replace(/^⬅️?\s*/g, '').trim(),
            nameTr: (row.nameTr || '').replace(/^⬅️?\s*/g, '').trim(),
            price: row.price,
            supplier1Name: row.supplier1Name || existing?.supplier1Name,
            supplier1CostTRY: row.supplier1CostTRY !== undefined ? row.supplier1CostTRY : existing?.supplier1CostTRY,
            supplier2Name: row.supplier2Name || existing?.supplier2Name,
            supplier2CostTRY: row.supplier2CostTRY !== undefined ? row.supplier2CostTRY : existing?.supplier2CostTRY,
            supplier3Name: row.supplier3Name || existing?.supplier3Name,
            supplier3CostTRY: row.supplier3CostTRY !== undefined ? row.supplier3CostTRY : existing?.supplier3CostTRY,
            supplierTurmatsanCostTRY: row.supplierTurmatsanCostTRY !== undefined ? row.supplierTurmatsanCostTRY : existing?.supplierTurmatsanCostTRY,
            supplierToramanCostTRY: row.supplierToramanCostTRY !== undefined ? row.supplierToramanCostTRY : existing?.supplierToramanCostTRY,
            supplierSentezCostTRY: row.supplierSentezCostTRY !== undefined ? row.supplierSentezCostTRY : existing?.supplierSentezCostTRY,
            supplierVinilturkCostTRY: row.supplierVinilturkCostTRY !== undefined ? row.supplierVinilturkCostTRY : existing?.supplierVinilturkCostTRY,
            supplierVinilturkCostUSD: row.supplierVinilturkCostUSD !== undefined ? row.supplierVinilturkCostUSD : existing?.supplierVinilturkCostUSD,
            supplierPrestijCostTRY: row.supplierPrestijCostTRY !== undefined ? row.supplierPrestijCostTRY : existing?.supplierPrestijCostTRY,
            supplierPrestijCostUSD: row.supplierPrestijCostUSD !== undefined ? row.supplierPrestijCostUSD : existing?.supplierPrestijCostUSD,
            supplierTeknobaskiCostTRY: row.supplierTeknobaskiCostTRY !== undefined ? row.supplierTeknobaskiCostTRY : existing?.supplierTeknobaskiCostTRY,
            supplierTeknobaskiCostUSD: row.supplierTeknobaskiCostUSD !== undefined ? row.supplierTeknobaskiCostUSD : existing?.supplierTeknobaskiCostUSD,
            supplierRifCostTRY: row.supplierRifCostTRY !== undefined ? row.supplierRifCostTRY : existing?.supplierRifCostTRY,
            supplierRifCostUSD: row.supplierRifCostUSD !== undefined ? row.supplierRifCostUSD : existing?.supplierRifCostUSD,
            costPriceTRY: row.costPriceTRY !== undefined ? row.costPriceTRY : existing?.costPriceTRY,
            costPriceUSD: row.costPriceUSD !== undefined ? row.costPriceUSD : existing?.costPriceUSD,
            ebat: row.ebat || existing?.ebat,
            unitNote: row.unitNote || existing?.unitNote,
            material: row.material || existing?.material,
            prepTime: row.prepTime || existing?.prepTime,
            productionDuration: row.productionDuration || row.prepTime || existing?.productionDuration || existing?.prepTime,
            specifications: row.specifications || existing?.specifications,
            fileInstructions: row.fileInstructions || existing?.fileInstructions,
            shippingInfo: row.shippingInfo || existing?.shippingInfo,
            weightKg: row.weightKg || existing?.weightKg,
            seoTitle: row.seoTitle || existing?.seoTitle,
            seoMetaDesc: row.seoMetaDesc || existing?.seoMetaDesc,
            supplier: row.supplier || existing?.supplier,
            internalNotes: row.internalNotes || existing?.internalNotes,
            printType: row.printType || existing?.printType,
            expandedDescAr: row.expandedDescAr || existing?.expandedDescAr,
            expandedDescTr: row.expandedDescTr || existing?.expandedDescTr,
            devNotes: row.devNotes || existing?.devNotes,
            hasDesignTemplate: row.hasDesignTemplate !== undefined ? row.hasDesignTemplate : existing?.hasDesignTemplate,
            enableTemplateDownload: row.hasDesignTemplate !== undefined ? row.hasDesignTemplate : existing?.enableTemplateDownload,
            designTemplateUrl: row.designTemplateUrl || existing?.designTemplateUrl,
            image: row.image || existing?.image || defaultImg,
            pricingMode: determinedPricingMode,
            descAr: row.descAr || existing?.descAr || '',
            descTr: row.descTr || existing?.descTr || '',
            catId: row.catId || existing?.catId || 1
          });
        } else {
          const prodId = allocateUniqueProdId(baseProdId, cleanSku, row.nameAr);
          const prodToSave: Product = {
            id: prodId,
            sku: cleanSku || prodId,
            parentSku: cleanParentSku,
            productType: isParentRow ? 'parent' : 'single',
            subCatName: row.subCatName || existing?.subCatName,
            catId: row.catId || existing?.catId || 1,
            sortOrder: rowSortOrder,
            nameAr: row.nameAr,
            nameTr: row.nameTr,
            descAr: row.descAr || existing?.descAr || '',
            descTr: row.descTr || existing?.descTr || '',
            price: row.price,
            supplier1Name: row.supplier1Name || existing?.supplier1Name,
            supplier1CostTRY: row.supplier1CostTRY !== undefined ? row.supplier1CostTRY : existing?.supplier1CostTRY,
            supplier2Name: row.supplier2Name || existing?.supplier2Name,
            supplier2CostTRY: row.supplier2CostTRY !== undefined ? row.supplier2CostTRY : existing?.supplier2CostTRY,
            supplier3Name: row.supplier3Name || existing?.supplier3Name,
            supplier3CostTRY: row.supplier3CostTRY !== undefined ? row.supplier3CostTRY : existing?.supplier3CostTRY,
            supplierTurmatsanCostTRY: row.supplierTurmatsanCostTRY !== undefined ? row.supplierTurmatsanCostTRY : existing?.supplierTurmatsanCostTRY,
            supplierToramanCostTRY: row.supplierToramanCostTRY !== undefined ? row.supplierToramanCostTRY : existing?.supplierToramanCostTRY,
            supplierSentezCostTRY: row.supplierSentezCostTRY !== undefined ? row.supplierSentezCostTRY : existing?.supplierSentezCostTRY,
            supplierVinilturkCostTRY: row.supplierVinilturkCostTRY !== undefined ? row.supplierVinilturkCostTRY : existing?.supplierVinilturkCostTRY,
            supplierVinilturkCostUSD: row.supplierVinilturkCostUSD !== undefined ? row.supplierVinilturkCostUSD : existing?.supplierVinilturkCostUSD,
            supplierPrestijCostTRY: row.supplierPrestijCostTRY !== undefined ? row.supplierPrestijCostTRY : existing?.supplierPrestijCostTRY,
            supplierPrestijCostUSD: row.supplierPrestijCostUSD !== undefined ? row.supplierPrestijCostUSD : existing?.supplierPrestijCostUSD,
            supplierTeknobaskiCostTRY: row.supplierTeknobaskiCostTRY !== undefined ? row.supplierTeknobaskiCostTRY : existing?.supplierTeknobaskiCostTRY,
            supplierTeknobaskiCostUSD: row.supplierTeknobaskiCostUSD !== undefined ? row.supplierTeknobaskiCostUSD : existing?.supplierTeknobaskiCostUSD,
            supplierRifCostTRY: row.supplierRifCostTRY !== undefined ? row.supplierRifCostTRY : existing?.supplierRifCostTRY,
            supplierRifCostUSD: row.supplierRifCostUSD !== undefined ? row.supplierRifCostUSD : existing?.supplierRifCostUSD,
            costPriceTRY: row.costPriceTRY !== undefined ? row.costPriceTRY : existing?.costPriceTRY,
            costPriceUSD: row.costPriceUSD !== undefined ? row.costPriceUSD : existing?.costPriceUSD,
            ebat: row.ebat || existing?.ebat,
            unitNote: row.unitNote || existing?.unitNote,
            material: row.material || existing?.material,
            prepTime: row.prepTime || existing?.prepTime,
            productionDuration: row.productionDuration || row.prepTime || existing?.productionDuration || existing?.prepTime,
            specifications: row.specifications || existing?.specifications,
            fileInstructions: row.fileInstructions || existing?.fileInstructions,
            shippingInfo: row.shippingInfo || existing?.shippingInfo,
            weightKg: row.weightKg || existing?.weightKg,
            seoTitle: row.seoTitle || existing?.seoTitle,
            seoMetaDesc: row.seoMetaDesc || existing?.seoMetaDesc,
            supplier: row.supplier || existing?.supplier,
            internalNotes: row.internalNotes || existing?.internalNotes,
            printType: row.printType || existing?.printType,
            expandedDescAr: row.expandedDescAr || existing?.expandedDescAr,
            expandedDescTr: row.expandedDescTr || existing?.expandedDescTr,
            devNotes: row.devNotes || existing?.devNotes,
            marketingBadges: row.marketingBadges || existing?.marketingBadges,
            hasDesignTemplate: row.hasDesignTemplate !== undefined ? row.hasDesignTemplate : existing?.hasDesignTemplate,
            enableTemplateDownload: row.hasDesignTemplate !== undefined ? row.hasDesignTemplate : existing?.enableTemplateDownload,
            designTemplateUrl: row.designTemplateUrl || existing?.designTemplateUrl,
            demo_url: sanitizeDemoUrl(row.demo_url) || existing?.demo_url || existing?.demoUrl,
            image: row.image || existing?.image || defaultImg,
            pricingMode: determinedPricingMode,
            keywords: keywordsList as any,
            stock: row.stock !== undefined ? row.stock : (existing?.stock !== undefined ? existing.stock : 100),
            variants: existing?.variants ? [...existing.variants] : []
          };

          parentAndSingleMap.set(prodId, prodToSave);
          if (cleanSku && !parentBySkuLookup.has(cleanSku)) {
            parentBySkuLookup.set(cleanSku, prodToSave);
          }
          if (!parentBySkuLookup.has(prodId)) {
            parentBySkuLookup.set(prodId, prodToSave);
          }
        }
      }

      // Attach variants to their parent products (either in this import batch or existing in catalog)
      let attachedVariantsCount = 0;
      rawVariantsToAttach.forEach((v) => {
        let parent = parentBySkuLookup.get(v.parentSku) || parentAndSingleMap.get(sanitizeFirestoreId(v.parentSku));
        if (!parent) {
          const existingParent = products.find(p => p.sku === v.parentSku || p.id === v.parentSku);
          if (existingParent) {
            parent = { ...existingParent, variants: existingParent.variants ? [...existingParent.variants] : [] };
            parentAndSingleMap.set(parent.id, parent);
            parentBySkuLookup.set(v.parentSku, parent);
          }
        }
        if (parent) {
          if (!parent.variants) parent.variants = [];
          const varIdx = parent.variants.findIndex(x => x.id === v.id);
          const varObj = {
            id: v.id,
            sku: v.sku,
            nameAr: v.nameAr,
            nameTr: v.nameTr,
            price: v.price,
            pricingMode: v.pricingMode,
            ebat: v.ebat,
            unitNote: v.unitNote,
            material: v.material || parent.material,
            prepTime: v.prepTime || parent.prepTime,
            productionDuration: v.productionDuration || parent.productionDuration || parent.prepTime,
            specifications: v.specifications || parent.specifications,
            fileInstructions: v.fileInstructions || parent.fileInstructions,
            shippingInfo: v.shippingInfo || parent.shippingInfo,
            weightKg: v.weightKg || parent.weightKg,
            seoTitle: v.seoTitle || parent.seoTitle,
            seoMetaDesc: v.seoMetaDesc || parent.seoMetaDesc,
            supplier: v.supplier || parent.supplier,
            internalNotes: v.internalNotes || parent.internalNotes,
            printType: v.printType || parent.printType,
            expandedDescAr: v.expandedDescAr || parent.expandedDescAr,
            expandedDescTr: v.expandedDescTr || parent.expandedDescTr,
            devNotes: v.devNotes || parent.devNotes,
            hasDesignTemplate: v.hasDesignTemplate !== undefined ? v.hasDesignTemplate : parent.hasDesignTemplate,
            enableTemplateDownload: v.enableTemplateDownload !== undefined ? v.enableTemplateDownload : parent.enableTemplateDownload,
            designTemplateUrl: v.designTemplateUrl || parent.designTemplateUrl,
            subscriptionDays: getSubscriptionDurationDays(v, parent) || undefined,
            isFreeTrial: isFreeTrialVariant(v, parent) || undefined,
            supplierTurmatsanCostTRY: v.supplierTurmatsanCostTRY,
            supplierToramanCostTRY: v.supplierToramanCostTRY,
            supplierSentezCostTRY: v.supplierSentezCostTRY,
            supplierVinilturkCostTRY: v.supplierVinilturkCostTRY,
            supplierVinilturkCostUSD: v.supplierVinilturkCostUSD,
            supplierPrestijCostTRY: v.supplierPrestijCostTRY,
            supplierPrestijCostUSD: v.supplierPrestijCostUSD,
            supplierTeknobaskiCostTRY: v.supplierTeknobaskiCostTRY,
            supplierTeknobaskiCostUSD: v.supplierTeknobaskiCostUSD,
            supplierRifCostTRY: v.supplierRifCostTRY,
            supplierRifCostUSD: v.supplierRifCostUSD,
            costPriceTRY: v.costPriceTRY,
            costPriceUSD: v.costPriceUSD,
            image: v.image || parent.image,
            descAr: v.descAr || parent.descAr || '',
            descTr: v.descTr || parent.descTr || '',
            stock: 100
          };
          if (varIdx !== -1) {
            parent.variants[varIdx] = varObj;
          } else {
            parent.variants.push(varObj);
          }
          attachedVariantsCount++;
          if (v.price && v.price > 0) {
            if (!parent.price || parent.price <= 0 || v.price < parent.price) {
              parent.price = v.price;
            }
            if (!parent.minPrice || v.price < parent.minPrice) {
              parent.minPrice = v.price;
            }
          }
        } else {
          // Fallback if parent SKU does not exist: save as standalone product with unique ID
          const fallbackId = allocateUniqueProdId(sanitizeFirestoreId(v.sku || v.id), v.sku || v.id, v.nameAr);
          parentAndSingleMap.set(fallbackId, {
            id: fallbackId,
            sku: v.sku,
            parentSku: v.parentSku,
            productType: 'single',
            catId: v.catId,
            sortOrder: v.sortOrder,
            nameAr: v.nameAr,
            nameTr: v.nameTr,
            descAr: v.descAr,
            descTr: v.descTr,
            price: v.price,
            pricingMode: v.pricingMode,
            ebat: v.ebat,
            unitNote: v.unitNote,
            material: v.material,
            prepTime: v.prepTime,
            productionDuration: v.productionDuration,
            specifications: v.specifications,
            fileInstructions: v.fileInstructions,
            shippingInfo: v.shippingInfo,
            weightKg: v.weightKg,
            seoTitle: v.seoTitle,
            seoMetaDesc: v.seoMetaDesc,
            supplier: v.supplier,
            internalNotes: v.internalNotes,
            printType: v.printType,
            expandedDescAr: v.expandedDescAr,
            expandedDescTr: v.expandedDescTr,
            devNotes: v.devNotes,
            supplierTurmatsanCostTRY: v.supplierTurmatsanCostTRY,
            supplierToramanCostTRY: v.supplierToramanCostTRY,
            supplierSentezCostTRY: v.supplierSentezCostTRY,
            supplierVinilturkCostTRY: v.supplierVinilturkCostTRY,
            supplierVinilturkCostUSD: v.supplierVinilturkCostUSD,
            supplierPrestijCostTRY: v.supplierPrestijCostTRY,
            supplierPrestijCostUSD: v.supplierPrestijCostUSD,
            supplierTeknobaskiCostTRY: v.supplierTeknobaskiCostTRY,
            supplierTeknobaskiCostUSD: v.supplierTeknobaskiCostUSD,
            supplierRifCostTRY: v.supplierRifCostTRY,
            supplierRifCostUSD: v.supplierRifCostUSD,
            costPriceTRY: v.costPriceTRY,
            costPriceUSD: v.costPriceUSD,
            image: v.image,
            stock: 100,
            variants: []
          });
        }
      });

      const prodsToSave: Product[] = Array.from(parentAndSingleMap.values()).sort(
        (a, b) => (a.sortOrder ?? 999999) - (b.sortOrder ?? 999999)
      );

      // Save automatic pre-import backup snapshot locally (client-side; avoids Admin SDK permission errors on Starter Tier)
      saveLocalProductsBackup(products, `excel_import:${uploadedFileName || 'manual'}`);

      setSaveProgress({ current: 0, total: prodsToSave.length });
      setOperationProgress({
        status: 'running',
        title: lang === 'ar'
          ? `جاري حفظ ${prodsToSave.length} منتج (${rowsToCommit.length} صف) في قاعدة البيانات...`
          : `${prodsToSave.length} ürün (${rowsToCommit.length} satır) veritabanına kaydediliyor...`,
        detail: lang === 'ar'
          ? 'المرحلة 2/3: إرسال الدفعات إلى السحابة بشكل متتابع'
          : 'Aşama 2/3: Gruplar bulut veritabanına gönderiliyor',
        current: 0,
        total: prodsToSave.length,
        percent: 12,
      });

      // Save valid products to Firestore in responsive chunks with real-time progress
      await saveProductsBatchToFirestore(prodsToSave, (info) => {
        const mappedPercent = Math.min(95, 12 + Math.round(info.percent * 0.83));
        setSaveProgress({ current: info.current, total: info.total });
        setOperationProgress({
          status: 'running',
          title: lang === 'ar'
            ? `جاري الحفظ في قاعدة البيانات (${info.current} من ${info.total} منتج)...`
            : `Veritabanına kaydediliyor (${info.current}/${info.total} ürün)...`,
          detail: lang === 'ar'
            ? `الدفعة ${info.batchIndex} من ${info.totalBatches} • ${info.stage === 'financials' ? 'حفظ التكاليف وأسعار المطابع' : 'حفظ بيانات المنتجات والمتغيرات'}`
            : `Grup ${info.batchIndex}/${info.totalBatches} • ${info.stage === 'financials' ? 'Maliyetler kaydediliyor' : 'Ürün verileri kaydediliyor'}`,
          current: info.current,
          total: info.total,
          percent: mappedPercent,
        });
      });

      setOperationProgress({
        status: 'running',
        title: lang === 'ar' ? 'جاري تحديث الكتالوج وسجل التدقيق النهائي...' : 'Katalog ve denetim kaydı güncelleniyor...',
        detail: lang === 'ar' ? 'المرحلة 3/3: مزامنة المتجر والذاكرة المحلية' : 'Aşama 3/3: Mağaza ve önbellek eşitleniyor',
        current: prodsToSave.length,
        total: prodsToSave.length,
        percent: 97,
      });

      // Mutate PRODUCTS_DB in memory so all components reflect immediately in exact table order
      const map = new Map<string, Product>();
      products.forEach(p => map.set(p.id, p));
      prodsToSave.forEach(p => map.set(p.id, p));
      const merged = Array.from(map.values()).sort((a, b) => {
        const orderA = typeof a.sortOrder === 'number' ? a.sortOrder : 999999;
        const orderB = typeof b.sortOrder === 'number' ? b.sortOrder : 999999;
        if (orderA !== orderB) return orderA - orderB;
        return (a.catId || 0) - (b.catId || 0);
      });
      PRODUCTS_DB.length = 0;
      PRODUCTS_DB.push(...merged);

      // Save to local cache & push fresh catalog snapshot to server RAM+Disk immediately
      try {
        localStorage.setItem('alaa_cached_products', JSON.stringify(PRODUCTS_DB));
        localStorage.setItem('alaa_last_sync_timestamp', String(Date.now()));
      } catch (e) {}
      try {
        await pushCatalogSnapshotToServer(merged);
      } catch (snapErr) {
        console.warn('Could not push catalog snapshot to server after Excel import:', snapErr);
      }

      // Build category breakdown & ordered summary for the center-screen publish report modal
      const catBreakdownMap = new Map<number, { catId: number; nameAr: string; nameTr: string; count: number; variantsCount: number }>();
      const reportItems = prodsToSave.map((p, idx) => {
        const catObj = CATEGORIES.find((c) => c.id === p.catId);
        const catNameAr = catObj?.nameAr || `قسم #${p.catId}`;
        const catNameTr = catObj?.nameTr || `Kategori #${p.catId}`;
        const vCount = Array.isArray(p.variants) ? p.variants.length : 0;
        const existingCat = catBreakdownMap.get(p.catId);
        if (existingCat) {
          existingCat.count += 1;
          existingCat.variantsCount += vCount;
        } else {
          catBreakdownMap.set(p.catId, {
            catId: p.catId,
            nameAr: catNameAr,
            nameTr: catNameTr,
            count: 1,
            variantsCount: vCount
          });
        }
        return {
          order: idx + 1,
          sku: p.sku || p.id,
          nameAr: p.nameAr,
          nameTr: p.nameTr,
          catNameAr,
          catNameTr,
          price: p.price,
          variantsCount: vCount
        };
      });

      // Commit Audit Log to Firestore
      const currentUser = auth.currentUser;
      const logDetailsAr = `استيراد كتالوج منتجات من ملف إكسل (${uploadedFileName || 'ملف إكسل'}): تم اعتماد ونشر ${prodsToSave.length} منتج رئيسي (${attachedVariantsCount} متغير، بإجمالي ${rowsToCommit.length} صف) بنجاح. تم التعامل مع ${duplicatesHandled.length} كود مكرر بمعرفات مستقلة.`;
      const logDetailsTr = `Excel ürün kataloğu içe aktarımı (${uploadedFileName || 'Excel Dosyası'}): ${prodsToSave.length} ana ürün (${attachedVariantsCount} varyant, toplam ${rowsToCommit.length} satır) başarıyla yayınlandı.`;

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

      setOperationProgress({
        status: 'success',
        title: lang === 'ar'
          ? `تم حفظ ونشر ${prodsToSave.length} منتج رئيسي (${rowsToCommit.length} صف) في المتجر بنجاح ✓`
          : `${prodsToSave.length} ana ürün (${rowsToCommit.length} satır) başarıyla kaydedildi ✓`,
        detail: lang === 'ar'
          ? `شامل ${attachedVariantsCount} متغير وتوزيع على ${catBreakdownMap.size} قسم — جميع المنتجات أصبحت فعالة ومحدثة في المتجر`
          : `${attachedVariantsCount} varyant ve ${catBreakdownMap.size} kategoriye dağıtıldı`,
        current: prodsToSave.length,
        total: prodsToSave.length,
        percent: 100,
      });

      safeToast(
        lang === 'ar'
          ? `✅ تم نشر ${prodsToSave.length} منتج (${rowsToCommit.length} صف) بنجاح بنفس الترتيب!`
          : `✅ ${prodsToSave.length} ürün (${rowsToCommit.length} satır) başarıyla yayınlandı!`,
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
      setPublishReport({
        totalProducts: prodsToSave.length,
        totalVariants: attachedVariantsCount,
        totalRows: rowsToCommit.length,
        duplicatesHandled,
        byCategory: Array.from(catBreakdownMap.values()),
        items: reportItems
      });
    } catch (err: any) {
      console.error('Apply import error:', err);
      const errMsg = err?.message || (lang === 'ar' ? 'خطأ غير معروف' : 'Bilinmeyen hata');
      setOperationProgress({
        status: 'error',
        title: lang === 'ar' ? 'حدث خطأ أثناء حفظ المنتجات في قاعدة البيانات' : 'Ürünler kaydedilirken hata oluştu',
        detail: errMsg,
      });
      safeToast(lang === 'ar' ? `⚠️ حدث خطأ أثناء حفظ المنتجات: ${errMsg}` : `Kaydetme hatası: ${errMsg}`, 'error');
    } finally {
      setIsProcessing(false);
      setSaveProgress(null);
    }
  };

  const innerContent = (
    <div className={`bg-white rounded-3xl w-full border border-slate-200/80 overflow-hidden flex flex-col text-start ${isInline ? '' : 'max-w-5xl shadow-2xl my-auto max-h-[94vh]'}`}>
      
      {/* Modal Header */}
      <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 px-5 py-4 text-white flex flex-col xl:flex-row xl:items-center justify-between gap-3 shrink-0 border-b border-slate-800">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
            <i className="fas fa-file-excel text-lg"></i>
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-black text-white truncate">
              {lang === 'ar' ? 'مركز إدارة وتصدير إكسل الشامل للمؤسسة' : 'Kapsamlı Excel & Google Sheets Yönetim Merkezi'}
            </h3>
            <p className="text-[11px] text-slate-300 mt-0.5 truncate">
              {lang === 'ar'
                ? 'مزامنة Google Sheets، استيراد إكسل، وتصدير كافة بيانات المؤسسة'
                : 'Google Sheets senkronizasyonu, Excel içe/dışa aktarma ve işletme verileri'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-nowrap overflow-x-auto custom-scrollbar shrink-0">
          <button
            type="button"
            onClick={handleRestoreLastBackup}
            disabled={isRestoringBackup || isProcessing}
            className="bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg border border-indigo-400/30 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            title={lang === 'ar' ? 'التراجع عن آخر مزامنة واستعادة النسخة الاحتياطية السابقة' : 'Son Eşitlemeyi Geri Al'}
          >
            <i className={`fas ${isRestoringBackup ? 'fa-spinner fa-spin' : 'fa-undo'} text-[11px]`}></i>
            <span>{lang === 'ar' ? 'تراجع عن آخر مزامنة' : 'Son Eşitlemeyi Geri Al'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadEmptyTemplate}
            className="bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg border border-emerald-400/30 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            title={lang === 'ar' ? 'تحميل قالب إكسل فارغ بكافة الأعمدة الـ 39' : 'Boş Excel Şablonu İndir'}
          >
            <i className="fas fa-file-download text-[11px]"></i>
            <span>{lang === 'ar' ? 'قالب إكسل فارغ' : 'Boş Şablon'}</span>
          </button>

          <button
            type="button"
            onClick={handlePurgeAllProductsCompletely}
            disabled={isPurging}
            className="bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg border border-rose-500/40 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            title={lang === 'ar' ? 'مسح جميع المنتجات نهائياً من قاعدة البيانات' : 'Tüm Ürünleri Tamamen Sil'}
          >
            <i className={`fas ${isPurging ? 'fa-spinner fa-spin' : 'fa-trash-alt'} text-[11px]`}></i>
            <span>{lang === 'ar' ? 'مسح المنتجات بالكامل' : 'Tüm Ürünleri Sil'}</span>
          </button>

          <button
            type="button"
            onClick={handlePurgeStoreAndSetupMaster}
            disabled={isPurging}
            className="bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold px-3 py-1.5 rounded-lg border border-amber-400/30 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            title={lang === 'ar' ? 'مسح المنتجات وإضافة منتج تجريبي قياسي واحد للاختبار' : 'Veritabanını Temizle ve Master Şablon Kur'}
          >
            <i className={`fas ${isPurging ? 'fa-spinner fa-spin' : 'fa-magic'} text-[11px]`}></i>
            <span>{lang === 'ar' ? 'تنظيف وقالب ماستر' : 'Master Şablon'}</span>
          </button>

          {!isInline && (
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition text-white cursor-pointer shrink-0"
            >
              <i className="fas fa-times text-sm"></i>
            </button>
          )}
        </div>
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

          {/* LIVE OPERATION PROGRESS & COMPLETION BAR */}
          {operationProgress && (
            <OperationProgressBar
              state={operationProgress}
              lang={lang}
              onDismiss={() => setOperationProgress(null)}
            />
          )}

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
                    className="bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black px-5 py-3 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer shadow-md active:scale-98"
                  >
                    {isFetchingSheet ? (
                      <>
                        <i className="fas fa-spinner fa-spin"></i>
                        <span>{lang === 'ar' ? 'جاري السحب والتحقق...' : 'İşleniyor...'}</span>
                      </>
                    ) : (
                      <>
                        <i className="fas fa-sync-alt"></i>
                        <span>{lang === 'ar' ? 'سحب وتحليل البيانات من Google Sheets 🔍' : 'Google Sheets\'ten Verileri Çek 🔍'}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      if (!googleSheetUrl.trim()) {
                        safeToast(
                          lang === 'ar'
                            ? '⚠️ يرجى إدخال رابط جدول بيانات Google Sheets أولاً'
                            : 'Lütfen Google Sheets bağlantısını girin',
                          'error'
                        );
                        return;
                      }
                      const confirmMsg = lang === 'ar'
                        ? 'هل أنت متأكد من بدء المزامنة وتطبيق بيانات جدول Google Sheets على منتجات المتجر في Firestore؟'
                        : 'Google Sheets verilerini doğrudan Firestore veritabanına uygulamak istediğinizden emin misiniz?';
                      if (!window.confirm(confirmMsg)) return;

                      setIsFetchingSheet(true);
                      try {
                        const { rows, errors } = await fetchGoogleSheetCsv(googleSheetUrl.trim());
                        if (rows.length > 0) {
                          const summary = validateProductExcelRows(rows, products);
                          if (summary.validRowsToCommit.length > 0) {
                            setIsProcessing(true);
                            await processProductImport(summary.validRowsToCommit, products);
                            safeToast(
                              lang === 'ar'
                                ? `🎉 تمت المزامنة والحفظ المباشر بنجاح! تم تحديث ${summary.validRowsToCommit.length} منتج في Firestore.`
                                : `🎉 ${summary.validRowsToCommit.length} ürün Firestore veritabanına aktarıldı!`,
                              'success'
                            );
                            if (onProductsUpdated) onProductsUpdated();
                          } else {
                            safeToast(lang === 'ar' ? '⚠️ لا توجد صفوف صالحة للحفظ' : 'Geçerli satır yok', 'error');
                          }
                        } else {
                          safeToast(errors[0] || 'فشل جلب البيانات', 'error');
                        }
                      } catch (err: any) {
                        safeToast(err.message || 'خطأ في المزامنة المباشرة', 'error');
                      } finally {
                        setIsFetchingSheet(false);
                        setIsProcessing(false);
                      }
                    }}
                    disabled={isFetchingSheet || isProcessing}
                    className="bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-black px-5 py-3 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer shadow-md active:scale-98"
                  >
                    <i className="fas fa-bolt text-amber-400"></i>
                    <span>{lang === 'ar' ? 'مزامنة فورية وحفظ مباشر إلى Firestore ⚡' : 'Anında Firestore Eşitle ⚡'}</span>
                  </button>
                </div>

                <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-emerald-200/60">
                  <div className="flex items-center gap-2">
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

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleTestSheetsWebhookConnection}
                      disabled={webhookStatus.testing}
                      className="text-xs text-emerald-800 hover:text-emerald-950 font-black bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 px-3 py-1.5 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <i className={`fas ${webhookStatus.testing ? 'fa-spinner fa-spin' : 'fa-plug'} text-emerald-700`}></i>
                      <span>{lang === 'ar' ? '🔌 اختبار الاتصال' : '🔌 Bağlantıyı Test Et'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowWebhookScript(!showWebhookScript)}
                      className="text-xs text-orange-700 hover:text-zinc-900 font-bold bg-orange-50 border border-orange-200 px-3 py-1.5 rounded-xl transition flex items-center gap-1.5 cursor-pointer w-fit"
                    >
                      <i className="fas fa-code text-orange-600"></i>
                      <span>{lang === 'ar' ? '📡 1. كود مزامنة المنتجات إلى الموقع (syncToSite)' : '📡 1. Ürünleri Siteye Gönder (syncToSite)'}</span>
                      <i className={`fas fa-chevron-${showWebhookScript ? 'up' : 'down'} text-[10px]`}></i>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowPullScript(!showPullScript)}
                      className="text-xs text-emerald-800 hover:text-zinc-900 font-bold bg-white border border-emerald-300 px-3 py-1.5 rounded-xl transition flex items-center gap-1.5 cursor-pointer w-fit"
                    >
                      <i className="fas fa-chart-pie text-emerald-600"></i>
                      <span>{lang === 'ar' ? '📊 2. كود سحب التقارير الحية إلى الشيت (pullFromSite)' : '📊 2. Canlı Raporları Çek (pullFromSite)'}</span>
                      <i className={`fas fa-chevron-${showPullScript ? 'up' : 'down'} text-[10px]`}></i>
                    </button>
                  </div>
                </div>

                {/* Webhook Secret Status Banner */}
                {webhookStatus.checked && (
                  <div className={`rounded-xl px-4 py-2.5 text-xs font-bold flex items-center justify-between gap-2 border ${
                    webhookStatus.configured
                      ? 'bg-emerald-100/80 border-emerald-300 text-emerald-900'
                      : 'bg-amber-50 border-amber-300 text-amber-900'
                  }`}>
                    <div className="flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${webhookStatus.configured ? 'bg-emerald-600' : 'bg-amber-500 animate-pulse'}`}></span>
                      <span>
                        {webhookStatus.configured
                          ? (lang === 'ar' ? 'حالة مفتاح SHEETS_WEBHOOK_SECRET: مضبوط ومفعل على السيرفر ✅' : 'SHEETS_WEBHOOK_SECRET: Sunucuda aktif ✅')
                          : (lang === 'ar' ? 'حالة مفتاح SHEETS_WEBHOOK_SECRET: غير مضبوط بعد — أضفه في إعدادات النظام (خزنة المفاتيح API Vault) لتفعيل المزامنة التلقائية.' : 'SHEETS_WEBHOOK_SECRET henüz ayarlanmadı.')}
                      </span>
                    </div>
                    {webhookStatus.message && (
                      <span className="text-[11px] opacity-80 hidden md:inline">{webhookStatus.message}</span>
                    )}
                  </div>
                )}

                {/* 1. Google Apps Script Webhook Accordion (Products -> Site) */}
                {showWebhookScript && (
                  <div className="bg-zinc-900 text-white border border-zinc-700 rounded-2xl p-4 text-xs space-y-3 animate-fadeIn">
                    <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                      <span className="font-black text-amber-400 flex items-center gap-2">
                        <i className="fas fa-plug text-xs"></i>
                        <span>{lang === 'ar' ? 'كود إرسال التغييرات من Google Sheets إلى الموقع (مع المصادقة السرية x-sheets-secret)' : 'Google Sheets -> Site Anlık Senkronizasyon Kodu'}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const appScriptCode = `// ===== إعداد مرّة واحدة فقط =====
// افتح: Extensions -> Apps Script -> Project Settings -> Script Properties
// أضف خاصية باسم: SHEETS_SECRET وقيمتها نفس القيمة المضبوطة في السيرفر (SHEETS_WEBHOOK_SECRET)
// أو شغّل الدالة setSecret() مرّة واحدة بعد وضع القيمة أدناه ثم احذف السطر:

function setSecret() {
  PropertiesService.getScriptProperties().setProperty('SHEETS_SECRET', 'PUT_YOUR_SECRET_HERE');
}

function syncToSite() {
  var secret = PropertiesService.getScriptProperties().getProperty('SHEETS_SECRET');
  if (!secret) throw new Error('SHEETS_SECRET is not set in Script Properties');

  var webhookUrl = "${window.location.origin}/api/google-sheets-webhook";
  var sheetUrl = SpreadsheetApp.getActiveSpreadsheet().getUrl();

  var response = UrlFetchApp.fetch(webhookUrl, {
    method: "post",
    contentType: "application/json",
    headers: { "x-sheets-secret": secret },
    payload: JSON.stringify({
      event: "sheet_sync",
      sheetUrl: sheetUrl,
      timestamp: new Date().toISOString()
    }),
    muteHttpExceptions: true
  });

  Logger.log("Status: " + response.getResponseCode() + " Body: " + response.getContentText());
}

// اربط syncToSite بمشغّل زمني (Triggers -> Add Trigger -> Time-driven -> Every 5 minutes)
// أو من قائمة مخصّصة داخل الشيت لتشغيلها يدوياً عند الانتهاء من التعديل:
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Alaa Reklam')
    .addItem('مزامنة مع الموقع الآن', 'syncToSite')
    .addToUi();
}`;
                          navigator.clipboard.writeText(appScriptCode);
                          safeToast(lang === 'ar' ? '📋 تم نسخ كود المزامنة الآمنة (syncToSite) إلى الحافظة!' : '📋 Kopyalandı!', 'success');
                        }}
                        className="px-3 py-1 bg-amber-500 hover:bg-amber-600 text-zinc-950 font-black rounded-lg text-[11px] transition flex items-center gap-1 cursor-pointer"
                      >
                        <i className="fas fa-copy"></i>
                        <span>{lang === 'ar' ? 'نسخ الكود البرمجي' : 'Kodu Kopyala'}</span>
                      </button>
                    </div>

                    <div className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-3 space-y-1.5 text-[11px] text-zinc-200">
                      <div className="font-black text-amber-300 mb-1">خطوات الإعداد المبسّطة (4 خطوات فقط):</div>
                      <div>1️⃣ اضبط قيمة <code className="text-emerald-400">SHEETS_WEBHOOK_SECRET</code> في خزنة المفاتيح (API Vault) داخل إعدادات النظام.</div>
                      <div>2️⃣ في ملف Google Sheets افتح <strong>Extensions → Apps Script</strong> والصق الكود أدناه.</div>
                      <div>3️⃣ ضع نفس كلمة السر في <code className="text-emerald-400">setSecret()</code> وشغّلها مرة واحدة فقط لحفظها في <code className="text-emerald-400">Script Properties</code>.</div>
                      <div>4️⃣ شغّل المزامنة من قائمة <strong>Alaa Reklam → مزامنة مع الموقع الآن</strong> داخل الشيت أو أضف مشغّلاً زمنياً (Every 5 minutes).</div>
                    </div>

                    <pre className="bg-zinc-950 p-3 rounded-xl border border-zinc-800 text-[11px] font-mono text-emerald-400 overflow-x-auto dir-ltr text-left">
                      {`function setSecret() {
  PropertiesService.getScriptProperties().setProperty('SHEETS_SECRET', 'PUT_YOUR_SECRET_HERE');
}

function syncToSite() {
  var secret = PropertiesService.getScriptProperties().getProperty('SHEETS_SECRET');
  if (!secret) throw new Error('SHEETS_SECRET is not set in Script Properties');
  var webhookUrl = "${window.location.origin}/api/google-sheets-webhook";
  var sheetUrl = SpreadsheetApp.getActiveSpreadsheet().getUrl();
  var response = UrlFetchApp.fetch(webhookUrl, {
    method: "post",
    contentType: "application/json",
    headers: { "x-sheets-secret": secret },
    payload: JSON.stringify({ event: "sheet_sync", sheetUrl: sheetUrl, timestamp: new Date().toISOString() }),
    muteHttpExceptions: true
  });
  Logger.log("Status: " + response.getResponseCode() + " Body: " + response.getContentText());
}`}
                    </pre>
                  </div>
                )}

                {/* 2. Google Apps Script Live Reports Pull Accordion (Site -> Sheets) */}
                {showPullScript && (
                  <div className="bg-zinc-900 text-white border border-zinc-700 rounded-2xl p-4 text-xs space-y-3 animate-fadeIn">
                    <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                      <span className="font-black text-emerald-400 flex items-center gap-2">
                        <i className="fas fa-chart-line text-xs"></i>
                        <span>{lang === 'ar' ? 'سحب التقارير الحية تلقائياً إلى Google Sheets (الطلبات، العملاء، المنتجات_تقرير، المصروفات، الملخص)' : 'Canlı Raporları Google Sheets\'e Çek (pullFromSite)'}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const pullScriptCode = `var BASE_URL = "${window.location.origin}";

function pullFromSite() {
  var secret = PropertiesService.getScriptProperties().getProperty('SHEETS_SECRET');
  if (!secret) throw new Error('SHEETS_SECRET is not set');

  var endpoints = [
    { type: 'orders',    sheetName: 'الطلبات' },
    { type: 'customers', sheetName: 'العملاء' },
    { type: 'products',  sheetName: 'المنتجات_تقرير' },
    { type: 'purchases', sheetName: 'المصروفات' },
    { type: 'summary',   sheetName: 'الملخص' }
  ];

  var ss = SpreadsheetApp.getActiveSpreadsheet();

  endpoints.forEach(function(ep) {
    var res = UrlFetchApp.fetch(BASE_URL + '/api/sheets-export/' + ep.type, {
      method: 'get',
      headers: { 'x-sheets-secret': secret },
      muteHttpExceptions: true
    });
    if (res.getResponseCode() !== 200) {
      Logger.log('Failed ' + ep.type + ': ' + res.getContentText());
      return;
    }
    var data = JSON.parse(res.getContentText()); // { headers: [...], rows: [[...], ...] }
    var sheet = ss.getSheetByName(ep.sheetName) || ss.insertSheet(ep.sheetName);
    sheet.clearContents();
    if (data.headers && data.headers.length) {
      sheet.getRange(1, 1, 1, data.headers.length).setValues([data.headers]).setFontWeight('bold');
    }
    if (data.rows && data.rows.length) {
      sheet.getRange(2, 1, data.rows.length, data.headers.length).setValues(data.rows);
    }
  });
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Alaa Reklam')
    .addItem('مزامنة المنتجات إلى الموقع', 'syncToSite')
    .addItem('تحديث التقارير من الموقع الآن', 'pullFromSite')
    .addToUi();
}`;
                          navigator.clipboard.writeText(pullScriptCode);
                          safeToast(lang === 'ar' ? '📋 تم نسخ كود سحب التقارير الحية (pullFromSite) إلى الحافظة!' : '📋 Kopyalandı!', 'success');
                        }}
                        className="px-3 py-1 bg-emerald-500 hover:bg-emerald-600 text-zinc-950 font-black rounded-lg text-[11px] transition flex items-center gap-1 cursor-pointer"
                      >
                        <i className="fas fa-copy"></i>
                        <span>{lang === 'ar' ? 'نسخ كود التقارير' : 'Kodu Kopyala'}</span>
                      </button>
                    </div>

                    <p className="text-[11px] text-zinc-300 leading-relaxed">
                      {lang === 'ar'
                        ? 'يقوم هذا السكربت بسحب أحدث البيانات الحية من الموقع وكتابتها في 5 أوراق عمل منفصلة (الطلبات، العملاء، المنتجات_تقرير، المصروفات، الملخص) دون المساس بشيت "المنتجات" الأصلي الذي تعدّل فيه أسعارك!'
                        : 'Bu kod sitedeki canlı sipariş, müşteri, gider ve özet verilerini ayrı sekmelere çeker.'}
                    </p>

                    <pre className="bg-zinc-950 p-3 rounded-xl border border-zinc-800 text-[11px] font-mono text-emerald-400 overflow-x-auto dir-ltr text-left">
                      {`var BASE_URL = "${window.location.origin}";
function pullFromSite() {
  var secret = PropertiesService.getScriptProperties().getProperty('SHEETS_SECRET');
  var endpoints = [
    { type: 'orders',    sheetName: 'الطلبات' },
    { type: 'customers', sheetName: 'العملاء' },
    { type: 'products',  sheetName: 'المنتجات_تقرير' },
    { type: 'purchases', sheetName: 'المصروفات' },
    { type: 'summary',   sheetName: 'الملخص' }
  ];
  // يحدّث الأوراق الخمس تلقائياً عبر /api/sheets-export/:type
}`}
                    </pre>
                  </div>
                )}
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
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-xs font-black text-slate-700 block">
                  {lang === 'ar'
                    ? '📌 انسخ الصفوف من جدول جوجل شيتس (Google Sheets) أو Excel والصقها هنا مباشرة:'
                    : '📌 Google Sheets veya Excel tablosundaki satırları kopyalayıp buraya yapıştırın:'}
                </label>
                <span className="text-[11px] font-bold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg">
                  {lang === 'ar' ? 'يدعم اللصق مع صف العناوين أو بدونه (من العمود A)' : 'Başlıklı veya başlıksız yapıştırmayı destekler (A sütunundan)'}
                </span>
              </div>
              <textarea
                value={pasteText}
                onChange={(e) => {
                  setPasteText(e.target.value);
                  if (pasteParseError) setPasteParseError(null);
                }}
                placeholder={
                  lang === 'ar'
                    ? "القسم الفرعي\tاسم المنتج (العربي)\tاسم المنتج (التركي)\tكود المنتج (SKU)\tكود المنتج الأب...\nتصميم هوية\tتصميم الشعار\tLogo Tasarımı\tLogo\t-\tمنتج\t..."
                    : "Tablodaki satırları buraya yapıştırın..."
                }
                rows={6}
                className="w-full text-xs font-mono bg-slate-50 border border-slate-200 rounded-2xl p-4 focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:bg-white"
              />
              {pasteParseError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-2.5 text-xs font-bold flex items-center gap-2">
                  <i className="fas fa-exclamation-circle text-rose-600 shrink-0"></i>
                  <span>{pasteParseError}</span>
                </div>
              )}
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
              <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-slate-950 text-white rounded-3xl p-6 border border-emerald-500/30 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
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
                <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
                  <button
                    onClick={handleExportMonthlyReportXLSX}
                    className="bg-orange-500 hover:bg-orange-600 text-white font-black text-xs px-5 py-3.5 rounded-2xl transition shadow-lg flex items-center gap-2 shrink-0 cursor-pointer"
                  >
                    <i className="fas fa-calendar-check text-base"></i>
                    <span>{lang === 'ar' ? 'تقرير شهري شامل (XLSX) 📅' : 'Aylık Kapsamlı Rapor (XLSX) 📅'}</span>
                  </button>
                  <button
                    onClick={handleExportMasterBusinessXLSX}
                    className="bg-amber-400 hover:bg-amber-300 text-zinc-950 font-black text-xs px-5 py-3.5 rounded-2xl transition shadow-lg flex items-center gap-2 shrink-0 cursor-pointer"
                  >
                    <i className="fas fa-file-excel text-lg text-emerald-900"></i>
                    <span>{lang === 'ar' ? 'ملف الأعمال والموردين (5 في 1) 🌟' : '5-in-1 Master Excel İndir 🌟'}</span>
                  </button>
                </div>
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
                      {lang === 'ar' ? 'كتالوج المنتجات والأسعار الشامل (39 عمود بدون إزاحة)' : 'Ürün Kataloğu ve Fiyatlar (39 Kolon)'}
                    </h5>
                    <p className="text-xs text-slate-500 mt-1">
                      {lang === 'ar' ? 'شامل كافة الحقول العامة والداخلية، التكاليف، الموردين السبعة (₺/$)، المواصفات والـ SEO' : 'Maliyetler, 7 tedarikçi fiyatı, SEO ve tüm detaylar dahil'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      onClick={handleExportXLSX}
                      className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <i className="fas fa-file-excel"></i>
                      <span>{lang === 'ar' ? 'Excel .xlsx' : 'Excel İndir'}</span>
                    </button>
                    <button
                      onClick={() => {
                        const tsv = generateProductsTsv(products);
                        navigator.clipboard.writeText(tsv).then(() => {
                          safeToast(lang === 'ar' ? '📋 تم نسخ جدول المنتجات بصيغة TSV (39 عمود مفصول بـ Tab جاهز للصق في Excel بدون إزاحة)!' : '📋 TSV panoya kopyalandı!', 'success');
                        });
                      }}
                      className="bg-orange-50 hover:bg-orange-100 text-orange-700 text-xs font-bold py-2.5 px-3 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer border border-orange-200"
                    >
                      <i className="fas fa-copy"></i>
                      <span>{lang === 'ar' ? 'نسخ TSV للإكسل' : 'TSV Kopyala'}</span>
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

              {/* 🌳 CATEGORY TREE AUDIT: DETECT MISSING CATEGORIES FROM UPLOADED FILE */}
              {categoryTreeAudit && categoryTreeAudit.totalSections > 0 && (
                <div
                  className={`rounded-2xl p-4 space-y-3 border ${
                    categoryTreeAudit.missingSections.length > 0
                      ? 'bg-orange-50/90 border-orange-300'
                      : 'bg-emerald-50/75 border-emerald-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                          categoryTreeAudit.missingSections.length > 0
                            ? 'bg-orange-600 text-white'
                            : 'bg-emerald-600 text-white'
                        }`}
                      >
                        <i className={`fas ${categoryTreeAudit.missingSections.length > 0 ? 'fa-folder-plus' : 'fa-sitemap'} text-xs`}></i>
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-black text-slate-900 flex flex-wrap items-center gap-2">
                          <span>
                            {categoryTreeAudit.missingSections.length > 0
                              ? (lang === 'ar'
                                  ? `تنبيه شجرة الأقسام: يوجد ${categoryTreeAudit.missingSections.length} قسم ناقص في الشجرة من ملفك`
                                  : `Kategori Ağacı Uyarısı: Dosyanızda ${categoryTreeAudit.missingSections.length} eksik kategori tespit edildi`)
                              : (lang === 'ar'
                                  ? `فحص شجرة الأقسام: جميع الأقسام في ملفك (${categoryTreeAudit.totalSections}) مطابقة وموجودة في الشجرة ✓`
                                  : `Kategori Ağacı Kontrolü: Tüm ${categoryTreeAudit.totalSections} bölüm mağaza ağacıyla eşleşti ✓`)}
                          </span>
                          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-white/85 border border-slate-200 text-slate-700">
                            {lang === 'ar'
                              ? `مطابق: ${categoryTreeAudit.matchedSections.length + categoryTreeAudit.aliasSections.length} | ناقص: ${categoryTreeAudit.missingSections.length}`
                              : `Eşleşen: ${categoryTreeAudit.matchedSections.length + categoryTreeAudit.aliasSections.length} | Eksik: ${categoryTreeAudit.missingSections.length}`}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 font-medium mt-0.5 leading-relaxed">
                          {categoryTreeAudit.missingSections.length > 0
                            ? (lang === 'ar'
                                ? 'الأقسام التالية جديدة أو معدّلة في ملفك وليست مسجلة كأقسام مستقلة بعد — اضغط زر المستشار الذكي ليضيفها ويحدّث شجرة المتجر ويربط منتجاتك بها فوراً وتلقائياً.'
                                : 'Aşağıdaki bölümler yeni veya güncellenmiş — Akıllı Danışman tek tıkla bunları mağaza ağacına ekleyip ürünlerinizi bağlar.')
                            : (lang === 'ar'
                                ? 'كل قسم في ملف الإكسل تم ربطه بالقسم الصحيح داخل شجرة المتجر. يمكنك عرض التوزيع الكامل للتأكد.'
                                : 'Excel dosyasındaki tüm bölümler doğru mağaza kategorilerine bağlandı.')}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {categoryTreeAudit.missingSections.length > 0 && (
                        <button
                          type="button"
                          onClick={handleAutoSyncMissingCategoriesWithAdvisor}
                          disabled={isSyncingTreeWithAI}
                          className="px-3.5 py-1.5 rounded-xl bg-gradient-to-l from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 disabled:opacity-60 text-white text-[11px] font-black transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <i className={`fas ${isSyncingTreeWithAI ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-[11px]`}></i>
                          <span>
                            {isSyncingTreeWithAI
                              ? (lang === 'ar' ? 'جاري التحديث والإضافة تلقائياً...' : 'Ağaç Güncelleniyor...')
                              : (lang === 'ar' ? 'المستشار الذكي: إضافة وتحديث الشجرة فوراً' : 'Akıllı Danışman: Ağaca Hemen Ekle')}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowAllTreeSections((prev) => !prev)}
                        className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <i className={`fas ${showAllTreeSections ? 'fa-chevron-up' : 'fa-chevron-down'} text-[10px]`}></i>
                        <span>
                          {showAllTreeSections
                            ? (lang === 'ar' ? 'إخفاء توزيع الشجرة' : 'Dağılımı Gizle')
                            : (lang === 'ar' ? `عرض توزيع كل الأقسام (${categoryTreeAudit.totalSections})` : `Tüm Dağılım (${categoryTreeAudit.totalSections})`)}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Smart Advisor Applied Decisions Report */}
                  {treeAdvisorReport && treeAdvisorReport.decisions.length > 0 && (
                    <div className="bg-white/95 border border-emerald-200 rounded-xl p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-black text-emerald-900">
                          <i className="fas fa-sparkles text-emerald-600"></i>
                          <span>{treeAdvisorReport.summaryAr}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setTreeAdvisorReport(null)}
                          className="text-slate-400 hover:text-slate-700 text-xs px-1 cursor-pointer"
                        >
                          <i className="fas fa-times"></i>
                        </button>
                      </div>
                      <div className="space-y-1 max-h-40 overflow-y-auto custom-scrollbar">
                        {treeAdvisorReport.decisions.map((dec, i) => (
                          <div
                            key={`dec-${i}-${dec.sectionName}`}
                            className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50/60 border border-emerald-100 rounded-lg px-2.5 py-1.5 text-[11px]"
                          >
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-black shrink-0 ${
                                  dec.action === 'create_new'
                                    ? 'bg-emerald-600 text-white'
                                    : dec.action === 'rename_existing'
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-sky-600 text-white'
                                }`}
                              >
                                {dec.action === 'create_new'
                                  ? (lang === 'ar' ? 'قسم جديد أُضيف للشجرة' : 'Yeni Eklendi')
                                  : dec.action === 'rename_existing'
                                  ? (lang === 'ar' ? 'تحديث اسم قسم' : 'Güncellendi')
                                  : (lang === 'ar' ? 'ربط ذكي محفوظ' : 'Akıllı Eşleşme')}
                              </span>
                              <span className="font-black text-slate-900">{dec.nameAr}</span>
                              {dec.reasonAr && (
                                <span className="text-[10px] text-slate-600">— {dec.reasonAr}</span>
                              )}
                            </div>
                            <span className="text-[10px] font-mono font-bold text-emerald-800 bg-white border border-emerald-200 px-2 py-0.5 rounded-md shrink-0">
                              #{dec.resolvedCatId} • مظلة {dec.umbrellaId}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Missing Sections Cards */}
                  {categoryTreeAudit.missingSections.length > 0 && (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar pe-1">
                      {categoryTreeAudit.missingSections.map((sec, idx) => (
                        <div
                          key={`missing-${idx}-${sec.sectionName}`}
                          className="bg-white border border-orange-200 rounded-xl px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-2 py-0.5 rounded-md bg-orange-100 text-orange-800 text-[10px] font-black">
                                {lang === 'ar' ? 'قسم ناقص' : 'Eksik'}
                              </span>
                              <span className="font-black text-slate-900">{sec.sectionName}</span>
                              <span className="text-[10px] font-mono font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md">
                                {sec.rowsCount} {lang === 'ar' ? 'صنف' : 'kalem'}
                              </span>
                            </div>
                            {sec.subPaths.length > 0 && (
                              <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                                {lang === 'ar' ? 'الفرعيات في الملف: ' : 'Alt bölümler: '}
                                {sec.subPaths.slice(0, 4).join(' • ')}
                                {sec.subPaths.length > 4 ? ` (+${sec.subPaths.length - 4})` : ''}
                              </div>
                            )}
                          </div>
                          <div className="text-[11px] font-bold text-slate-600 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-lg shrink-0">
                            {lang === 'ar' ? 'توجيه مؤقت ← ' : 'Geçici → '}
                            <span className="text-orange-700 font-black">
                              {lang === 'ar' ? sec.assignedCatNameAr : sec.assignedCatNameTr}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Collapsible Full Tree Distribution */}
                  {showAllTreeSections && (
                    <div className="pt-2 border-t border-slate-200/70 space-y-1.5 max-h-56 overflow-y-auto custom-scrollbar pe-1">
                      {categoryTreeAudit.allSections.map((sec, idx) => (
                        <div
                          key={`all-sec-${idx}-${sec.sectionName}`}
                          className="bg-white/90 border border-slate-200/80 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-black shrink-0 ${
                                sec.status === 'exact'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : sec.status === 'mapped_alias'
                                  ? 'bg-sky-100 text-sky-800'
                                  : 'bg-orange-100 text-orange-800'
                              }`}
                            >
                              {sec.status === 'exact'
                                ? (lang === 'ar' ? 'مطابق ✓' : 'Eşleşti ✓')
                                : sec.status === 'mapped_alias'
                                ? (lang === 'ar' ? 'مربوط تلقائياً' : 'Eşleştirildi')
                                : (lang === 'ar' ? 'ناقص من الشجرة' : 'Eksik')}
                            </span>
                            <span className="font-bold text-slate-800 truncate">{sec.sectionName}</span>
                            <span className="font-mono text-[10px] text-slate-500">({sec.rowsCount})</span>
                          </div>
                          <span className="text-[11px] font-bold text-slate-600 shrink-0">
                            ← <span className="text-slate-900">{lang === 'ar' ? sec.assignedCatNameAr : sec.assignedCatNameTr}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* 🟡 NON-BLOCKING DUPLICATE SKU NOTICE (ALLOWED & AUTO-HANDLED) */}
              {validationSummary.duplicateSkusCount > 0 && validationSummary.duplicateSkuWarnings && validationSummary.duplicateSkuWarnings.length > 0 && (
                <div className="bg-amber-50/90 border border-amber-300 rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2 text-amber-900 font-black text-xs">
                      <i className="fas fa-clone text-amber-600 text-sm"></i>
                      <span>
                        {lang === 'ar'
                          ? `ملاحظة: يوجد ${validationSummary.duplicateSkusCount} كود مكرر — مسموح بالنشر وسيتم حفظها جميعاً بمعرفات مستقلة تلقائياً (بدون إيقاف أو حذف)`
                          : `Bilgi: ${validationSummary.duplicateSkusCount} mükerrer SKU tespit edildi — yayınlanmaya izin verildi, benzersiz ID ile kaydedilecek`}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold bg-amber-200 text-amber-900 px-3 py-1 rounded-full">
                      {lang === 'ar' ? '✅ مشمول في النشر' : '✅ Yayına Dahil'}
                    </span>
                  </div>
                  <div className="max-h-32 overflow-y-auto custom-scrollbar space-y-1.5 pe-1">
                    {validationSummary.duplicateSkuWarnings.map((warn, idx) => (
                      <div key={idx} className="bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded-md text-[11px]">
                            {warn.sku}
                          </span>
                          <span className="font-bold text-slate-700">
                            {lang === 'ar' ? warn.messageAr : warn.messageTr}
                          </span>
                        </div>
                        <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md font-mono text-[10px] shrink-0">
                          {lang === 'ar' ? `الصف ${warn.rowNumber}` : `Satır ${warn.rowNumber}`}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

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
                      ? 'تم استبعاد الصفوف المعيبة التالية (نقص اسم أو كود أو سعر غير صالح) حفاظاً على سلامة المتجر:'
                      : 'Eksik ad, SKU veya geçersiz fiyat içeren aşağıdaki satırlar hariç tutuldu:'}
                  </p>

                  <div className="max-h-48 overflow-y-auto custom-scrollbar space-y-2 pe-1">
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

              {/* ✨ AI TRANSLATOR & PROOFREADER PANEL (ARABIC ⇄ TURKISH) */}
              <div className="bg-gradient-to-l from-indigo-50 via-purple-50 to-orange-50/70 border border-indigo-200/80 rounded-2xl p-4 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                      <i className={`fas ${isLocalizingAI ? 'fa-spinner fa-spin' : 'fa-language'} text-lg`}></i>
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-xs sm:text-sm font-black text-slate-900">
                          {lang === 'ar'
                            ? 'المترجم والمصحح الإملائي بالذكاء الاصطناعي (عربي ⇄ تركي)'
                            : 'Yapay Zeka Çevirmen ve İmla Düzeltici (AR ⇄ TR)'}
                        </h4>
                        {rowsNeedingLocalizationCount > 0 ? (
                          <span className="text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded-md">
                            {lang === 'ar'
                              ? `${rowsNeedingLocalizationCount} صف بحاجة لتعريب/ترجمة`
                              : `${rowsNeedingLocalizationCount} satır çeviri bekliyor`}
                          </span>
                        ) : (
                          <span className="text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-md">
                            {lang === 'ar' ? '✓ جاهز بالعربية والتركية' : '✓ AR & TR Hazır'}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                        {lang === 'ar'
                          ? 'ارفع ملفك التركي أو المختلط بحرية: الذكاء يحوّل كل ما يظهر في الواجهة العربية إلى عربية فصيحة مصحّحة إملائياً، ويضبط التركية للغات الأخرى، مع إبقاء خامة المطبعة (المادة) كما هي.'
                          : 'Karışık Türkçe/Arapça dosyanızı yükleyin: Yapay zeka Arapça vitrin için kusursuz Arapça, diğer diller için profesyonel Türkçe hazırlar ve malzeme bilgisini korur.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {rowsNeedingLocalizationCount > 0 && (
                      <button
                        type="button"
                        onClick={() => handleRunAiLocalizeExcel('needed')}
                        disabled={isLocalizingAI || isProcessing}
                        className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-black rounded-xl transition flex items-center gap-1.5 shadow-sm cursor-pointer"
                      >
                        <i className={`fas ${isLocalizingAI ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`}></i>
                        <span>
                          {isLocalizingAI && aiLocalizeProgress
                            ? (lang === 'ar'
                                ? `جاري الترجمة (${aiLocalizeProgress.done}/${aiLocalizeProgress.total})...`
                                : `Çevriliyor (${aiLocalizeProgress.done}/${aiLocalizeProgress.total})...`)
                            : (lang === 'ar'
                                ? `ترجمة الصفوف المحتاجة (${rowsNeedingLocalizationCount})`
                                : `Eksikleri Çevir (${rowsNeedingLocalizationCount})`)}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleRunAiLocalizeExcel('all')}
                      disabled={isLocalizingAI || isProcessing || validationSummary.validRowsCount === 0}
                      className="px-3.5 py-2 bg-white hover:bg-indigo-50 disabled:opacity-50 text-indigo-700 border border-indigo-300 text-xs font-black rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <i className={`fas ${isLocalizingAI ? 'fa-spinner fa-spin' : 'fa-spell-check'}`}></i>
                      <span>
                        {lang === 'ar'
                          ? `تدقيق إملائي وترجمة الكل (${validationSummary.validRowsCount})`
                          : `Tümünü Düzelt & Çevir (${validationSummary.validRowsCount})`}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-indigo-200/60">
                  <label className="inline-flex items-center gap-2 text-[11px] font-bold text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoLocalizeBeforeSave}
                      onChange={(e) => setAutoLocalizeBeforeSave(e.target.checked)}
                      className="w-4 h-4 rounded accent-indigo-600 cursor-pointer"
                    />
                    <span>
                      {lang === 'ar'
                        ? 'اختياري: ترجمة وتصحيح تلقائي قبل الحفظ (غير مفعّل افتراضياً — ارفع المنتجات مباشرة وترجم لاحقاً بعد النشر)'
                        : 'İsteğe bağlı: Kaydetmeden önce otomatik çevir ve düzelt (varsayılan kapalı)'}
                    </span>
                  </label>
                  {aiLocalizedCount > 0 && (
                    <span className="text-[11px] font-black text-emerald-700">
                      {lang === 'ar'
                        ? `✓ تم تدقيق وترجمة ${aiLocalizedCount} صف في المعاينة`
                        : `✓ ${aiLocalizedCount} satır çevrildi`}
                    </span>
                  )}
                </div>
              </div>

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

              {/* 📊 DETECTED COLUMNS COVERAGE INDICATOR */}
              {parsedRows.length > 0 && (() => {
                const colChecks: { labelAr: string; labelTr: string; count: number }[] = [
                  { labelAr: 'القسم الفرعي', labelTr: 'Alt Kategori', count: parsedRows.filter(r => Boolean(r.subCatName)).length },
                  { labelAr: 'الاسم عربي/تركي', labelTr: 'Ad AR/TR', count: parsedRows.filter(r => Boolean(r.nameAr || r.nameTr)).length },
                  { labelAr: 'الكود SKU', labelTr: 'SKU', count: parsedRows.filter(r => Boolean(r.sku)).length },
                  { labelAr: 'كود الأب / النوع', labelTr: 'Parent / Tip', count: parsedRows.filter(r => Boolean(r.parentSku || r.productType)).length },
                  { labelAr: 'المقاس والوحدة والمادة', labelTr: 'Ebat/Birim/Malzeme', count: parsedRows.filter(r => Boolean(r.ebat || r.unitNote || r.material)).length },
                  { labelAr: 'السعر', labelTr: 'Fiyat', count: parsedRows.filter(r => r.price !== undefined && r.price > 0).length },
                  { labelAr: 'التكاليف والمطابع', labelTr: 'Maliyetler', count: parsedRows.filter(r => Boolean(r.costPriceTRY || r.costPriceUSD || r.supplierTurmatsanCostTRY || r.supplierSentezCostTRY || r.supplierToramanCostTRY || r.supplierVinilturkCostTRY || r.supplierVinilturkCostUSD || r.supplierTeknobaskiCostTRY || r.supplierTeknobaskiCostUSD || r.supplierPrestijCostTRY || r.supplierPrestijCostUSD || r.supplierRifCostTRY || r.supplierRifCostUSD)).length },
                  { labelAr: 'التحضير والوزن', labelTr: 'Süre / Ağırlık', count: parsedRows.filter(r => Boolean(r.prepTime || r.weightKg)).length },
                  { labelAr: 'الوصف و SEO', labelTr: 'Açıklama & SEO', count: parsedRows.filter(r => Boolean(r.descAr || r.seoTitle || r.keywords || r.seoMetaDesc)).length },
                  { labelAr: 'المورد وملاحظات داخلية', labelTr: 'Tedarikçi / Not', count: parsedRows.filter(r => Boolean(r.supplier || r.internalNotes || r.printType)).length },
                  { labelAr: 'المواصفات والملفات والشحن', labelTr: 'Teknik / Dosya / Kargo', count: parsedRows.filter(r => Boolean(r.expandedDescAr || r.specifications || r.fileInstructions || r.shippingInfo)).length },
                  { labelAr: 'البرمجة وشارات التسويق', labelTr: 'Dev / Rozetler', count: parsedRows.filter(r => Boolean(r.devNotes || r.marketingBadges)).length },
                ];
                const activeGroups = colChecks.filter(c => c.count > 0);
                return (
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2">
                    <div className="flex items-center justify-between flex-wrap gap-2 text-[11px] font-black text-slate-800">
                      <span className="flex items-center gap-1.5">
                        <i className="fas fa-columns text-emerald-600"></i>
                        {lang === 'ar'
                          ? `تأكيد قراءة الأعمدة (يدعم كامل الـ 39 عموداً — تم رصد بيانات في ${activeGroups.length} مجموعات أعمدة):`
                          : `Sütun Doğrulaması (39 sütun desteklenir — ${activeGroups.length} grupta veri okundu):`}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {colChecks.map((c, idx) => (
                        <span
                          key={idx}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border font-mono ${
                            c.count > 0
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-white border-slate-200 text-slate-400'
                          }`}
                        >
                          {lang === 'ar' ? c.labelAr : c.labelTr}: {c.count}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* 🔍 RAW ROW COUNT & SKIPPED ROWS TRANSPARENCY BAR */}
              {parseMeta && parseMeta.skippedRows.length > 0 && (
                <div className="bg-blue-50/80 border border-blue-200 rounded-2xl p-3 space-y-2">
                  <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
                    <div className="flex items-center gap-2 font-bold text-blue-900">
                      <i className="fas fa-info-circle text-blue-600"></i>
                      <span>
                        {lang === 'ar'
                          ? `إجمالي صفوف الجدول المنسوخ/المرفوع: ${parseMeta.rawTotalRows} صف ← تم قراءة ${parsedRows.length} منتج + تخطي ${parseMeta.skippedRows.length} صف غير منتج (عناوين / فارغ / فواصل)`
                          : `Toplam ${parseMeta.rawTotalRows} satır ← ${parsedRows.length} ürün okundu + ${parseMeta.skippedRows.length} ürün dışı satır atlandı`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSkippedDetails(prev => !prev)}
                      className="text-[11px] font-black text-blue-700 hover:text-blue-900 underline cursor-pointer shrink-0"
                    >
                      {showSkippedDetails
                        ? (lang === 'ar' ? 'إخفاء التفاصيل' : 'Gizle')
                        : (lang === 'ar' ? `عرض أرقام الصفوف المتخطاة (${parseMeta.skippedRows.length})` : `Atlanan Satırları Göster (${parseMeta.skippedRows.length})`)}
                    </button>
                  </div>
                  {showSkippedDetails && (
                    <div className="max-h-40 overflow-y-auto custom-scrollbar space-y-1 pt-1 border-t border-blue-200/70">
                      {parseMeta.skippedRows.map((sk, idx) => (
                        <div key={idx} className="bg-white border border-blue-100 rounded-lg px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono font-black bg-blue-100 text-blue-900 px-1.5 py-0.5 rounded shrink-0">
                              {lang === 'ar' ? `صف ${sk.rowNumber}` : `Satır ${sk.rowNumber}`}
                            </span>
                            <span className="font-bold text-slate-700 shrink-0">
                              {lang === 'ar' ? sk.reasonAr : sk.reasonTr}
                            </span>
                            <span className="text-slate-500 truncate">{sk.preview}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* CHANGES PREVIEW TABLE */}
              <div className="flex items-center justify-between text-[11px] text-slate-600 font-bold px-1">
                <span>
                  {lang === 'ar'
                    ? `يتم عرض ${Math.min(filteredDiffs.length, previewLimit)} من أصل ${filteredDiffs.length} صف (بنفس الترتيب الأصلي)`
                    : `${filteredDiffs.length} satırdan ${Math.min(filteredDiffs.length, previewLimit)} tanesi gösteriliyor`}
                </span>
                {filteredDiffs.length > previewLimit && (
                  <button
                    type="button"
                    onClick={() => setPreviewLimit(filteredDiffs.length)}
                    className="text-emerald-700 hover:text-emerald-800 underline font-black cursor-pointer"
                  >
                    {lang === 'ar' ? `عرض جميع الصفوف (${filteredDiffs.length})` : `Tümünü Göster (${filteredDiffs.length})`}
                  </button>
                )}
              </div>
              <div className="overflow-x-auto max-h-96 custom-scrollbar border border-slate-200 rounded-2xl">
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
                    {filteredDiffs.slice(0, previewLimit).map((diff, idx) => {
                      const isError = diff.type === 'error';
                      return (
                        <tr key={idx} className={isError ? 'bg-rose-50/40 hover:bg-rose-50/70' : (diff.isDuplicateSku ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-slate-50')}>
                          <td className="py-2 px-3 text-slate-400 font-mono">{diff.rowNumber}</td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <div className="flex items-center gap-1 flex-wrap">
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
                              {diff.isDuplicateSku && !isError && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-100 text-amber-900">
                                  {lang === 'ar' ? 'مكرر (مسموح)' : 'Mükerrer (İzinli)'}
                                </span>
                              )}
                              {isError && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-rose-200 text-rose-900">
                                  {lang === 'ar' ? '🛑 موقوف (خطأ)' : '🛑 Durduruldu'}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 px-3 font-mono font-bold text-slate-800">{diff.sku}</td>
                          <td className="py-2 px-3 font-bold text-slate-800">{diff.nameAr}</td>
                          <td className="py-2 px-3 text-slate-600">{diff.nameTr}</td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            {diff.priceChanged ? (
                              <div className="flex items-center gap-1.5 font-mono text-xs">
                                <span dir="ltr" className="line-through text-rose-500 text-[11px]">{diff.oldPrice} ₺</span>
                                <i className="fas fa-arrow-left rtl:rotate-0 rotate-180 text-blue-500 text-[10px]"></i>
                                <span dir="ltr" className="font-black text-emerald-700">{diff.newPrice} ₺</span>
                              </div>
                            ) : (
                              <span dir="ltr" className="font-mono font-bold text-emerald-700">{diff.row.price} ₺</span>
                            )}
                          </td>
                          <td className="py-2 px-3">
                            {diff.row.image ? (
                              <img
                                src={diff.row.image}
                                alt="thumb"
                                className="w-8 h-8 rounded-lg object-cover border border-slate-200"
                                loading="lazy"
                                decoding="async"
                                width={32}
                                height={32}
                                onError={(e) => {
                                  (e.target as any).src = NO_IMAGE_PLACEHOLDER_SVG;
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
                            ) : diff.isDuplicateSku ? (
                              <span className="text-amber-700 font-bold block text-[11px]">
                                {lang === 'ar' ? diff.duplicateNoteAr : diff.duplicateNoteTr}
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

              {/* LIVE PROGRESS BAR RIGHT ABOVE CONFIRM & COMMIT ACTION BAR */}
              {operationProgress && (
                <OperationProgressBar
                  state={operationProgress}
                  lang={lang}
                  onDismiss={() => setOperationProgress(null)}
                />
              )}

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
                            ? (lang === 'ar'
                                ? `جاري الحفظ (${saveProgress.current}/${saveProgress.total} — ${saveProgress.total > 0 ? Math.round((saveProgress.current / saveProgress.total) * 100) : 0}%)...`
                                : `Kaydediliyor (${saveProgress.current}/${saveProgress.total})...`)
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

  const publishReportOverlay = publishReport ? (
    <div className="fixed inset-0 z-[1000000] bg-zinc-950/75 backdrop-blur-sm flex items-center justify-center p-4 font-sans">
      <div className="bg-white rounded-3xl w-full max-w-3xl max-h-[88vh] shadow-2xl border border-zinc-200 overflow-hidden flex flex-col text-start">
        <div className="bg-zinc-900 px-6 py-5 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-400 shrink-0">
              <i className="fas fa-check-circle text-2xl"></i>
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-white">
                {lang === 'ar'
                  ? `تم نشر ${publishReport.totalProducts} منتج بنجاح (${publishReport.totalRows} صف)`
                  : `${publishReport.totalProducts} ürün başarıyla yayınlandı (${publishReport.totalRows} satır)`}
              </h3>
              <p className="text-xs text-zinc-300 mt-0.5">
                {lang === 'ar'
                  ? `تم الحفظ في قاعدة البيانات بنفس الترتيب الأصلي${publishReport.totalVariants > 0 ? ` — شامل ${publishReport.totalVariants} متغير` : ''}`
                  : `Orijinal sırayla veritabanına kaydedildi${publishReport.totalVariants > 0 ? ` — ${publishReport.totalVariants} varyant dahil` : ''}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setPublishReport(null);
              if (!isInline) onClose();
            }}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        <div className="p-5 overflow-y-auto custom-scrollbar space-y-5 flex-1">
          {/* Category Breakdown */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-black text-zinc-800 flex items-center gap-2">
              <i className="fas fa-folder-open text-emerald-600"></i>
              <span>{lang === 'ar' ? 'توزيع المنتجات المنشورة حسب الأقسام:' : 'Kategorilere Göre Dağılım:'}</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {publishReport.byCategory.map((cat) => (
                <div
                  key={cat.catId}
                  className="bg-emerald-50/70 border border-emerald-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-black text-zinc-900 truncate">
                      {lang === 'ar' ? cat.nameAr : cat.nameTr}
                    </div>
                    <div className="text-[11px] text-zinc-500 font-mono">
                      {lang === 'ar' ? `رقم القسم: ${cat.catId}` : `Kategori #${cat.catId}`}
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <span className="inline-block bg-emerald-600 text-white text-xs font-black px-2.5 py-1 rounded-xl font-mono">
                      {cat.count} {lang === 'ar' ? 'منتج' : 'ürün'}
                    </span>
                    {cat.variantsCount > 0 && (
                      <div className="text-[10px] text-emerald-800 font-bold mt-0.5 font-mono">
                        + {cat.variantsCount} {lang === 'ar' ? 'متغير' : 'varyant'}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {publishReport.duplicatesHandled.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-xs text-amber-900 space-y-1">
              <div className="font-black">
                {lang === 'ar'
                  ? `تم حفظ ${publishReport.duplicatesHandled.length} كود مكرر بمعرفات مستقلة تلقائياً بدون أي حذف:`
                  : `${publishReport.duplicatesHandled.length} mükerrer kod benzersiz ID ile güvenle kaydedildi:`}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {publishReport.duplicatesHandled.map((d, i) => (
                  <span key={i} className="bg-white border border-amber-200 px-2 py-0.5 rounded-lg font-mono text-[11px]">
                    {d.sku} → {d.assignedId}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Ordered Published Products List */}
          <div className="space-y-2">
            <h4 className="text-xs font-black text-zinc-800 flex items-center gap-2">
              <i className="fas fa-list-ol text-zinc-600"></i>
              <span>
                {lang === 'ar'
                  ? `قائمة المنتجات المنشورة (${publishReport.items.length} منتج بنفس الترتيب):`
                  : `Yayınlanan Ürünler (${publishReport.items.length}):`}
              </span>
            </h4>
            <div className="border border-zinc-200 rounded-2xl overflow-hidden max-h-64 overflow-y-auto custom-scrollbar">
              <table className="w-full text-xs text-start">
                <thead className="bg-zinc-100 text-zinc-700 sticky top-0 font-bold border-b border-zinc-200">
                  <tr>
                    <th className="py-2 px-3">#</th>
                    <th className="py-2 px-3">SKU</th>
                    <th className="py-2 px-3">{lang === 'ar' ? 'اسم المنتج' : 'Ürün Adı'}</th>
                    <th className="py-2 px-3">{lang === 'ar' ? 'القسم' : 'Kategori'}</th>
                    <th className="py-2 px-3">{lang === 'ar' ? 'السعر' : 'Fiyat'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {publishReport.items.map((item) => (
                    <tr key={`${item.order}-${item.sku}`} className="hover:bg-zinc-50">
                      <td className="py-2 px-3 font-mono text-zinc-400">{item.order}</td>
                      <td className="py-2 px-3 font-mono font-bold text-zinc-800 whitespace-nowrap">{item.sku}</td>
                      <td className="py-2 px-3 font-bold text-zinc-900">
                        {lang === 'ar' ? item.nameAr : item.nameTr}
                        {item.variantsCount > 0 && (
                          <span className="ms-1.5 text-[10px] bg-zinc-100 text-zinc-600 px-1.5 py-0.5 rounded font-mono">
                            +{item.variantsCount}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-zinc-600 text-[11px]">
                        {lang === 'ar' ? item.catNameAr : item.catNameTr}
                      </td>
                      <td className="py-2 px-3 font-mono font-bold text-emerald-700 whitespace-nowrap" dir="ltr">
                        {item.price !== undefined ? `${item.price} TL` : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="bg-zinc-50 px-6 py-4 border-t border-zinc-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={() => {
              setPublishReport(null);
              if (!isInline) onClose();
            }}
            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black px-8 py-3 rounded-2xl transition cursor-pointer shadow-md"
          >
            {lang === 'ar' ? 'تم، إغلاق التقرير' : 'Tamam, Kapat'}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (isInline) {
    return (
      <>
        {innerContent}
        {publishReportOverlay}
      </>
    );
  }

  return (
    <>
      <div className="fixed inset-0 z-[999999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto font-sans">
        {innerContent}
      </div>
      {publishReportOverlay}
    </>
  );
};
