import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Lang, Product } from '../types';
import {
  getProductDefaultImage,
  isPlaceholderImage,
  NO_IMAGE_PLACEHOLDER_SVG,
  resolveCloudinaryCatalogUrl,
} from '../utils/productImageHelper';
import { sanitizeSpreadsheetCell } from '../utils/accountantExport';
import { triggerActionPopup } from '../utils/actionPopup';

export type ImageIssueReason = 'missing' | 'broken_primary' | 'broken_gallery';

export interface BrokenImageIssue {
  id: string;
  product: Product;
  sku: string;
  name: string;
  reason: ImageIssueReason;
  url: string;
}

export interface AdminBrokenImagesModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  lang: Lang;
  onEditProduct?: (product: Product) => void;
}

const PROBE_CONCURRENCY = 8;
const PROBE_TIMEOUT_MS = 8000;

function probeImageUrl(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (!url || typeof window === 'undefined') {
      resolve(false);
      return;
    }
    let settled = false;
    const img = new Image();
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        img.onload = null;
        img.onerror = null;
        img.src = '';
        resolve(false);
      }
    }, PROBE_TIMEOUT_MS);

    img.onload = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(img.naturalWidth > 0);
      }
    };

    img.onerror = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(false);
      }
    };

    img.src = url;
  });
}

export const AdminBrokenImagesModal: React.FC<AdminBrokenImagesModalProps> = ({
  isOpen,
  onClose,
  products,
  lang,
  onEditProduct,
}) => {
  const isAr = lang === 'ar';
  const [isScanning, setIsScanning] = useState(false);
  const [hasScanned, setHasScanned] = useState(false);
  const [scannedCount, setScannedCount] = useState(0);
  const [totalToScan, setTotalToScan] = useState(0);
  const [issues, setIssues] = useState<BrokenImageIssue[]>([]);
  const [filterReason, setFilterReason] = useState<'all' | 'broken' | 'missing'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  const scanRunIdRef = useRef(0);

  const stopScan = useCallback(() => {
    scanRunIdRef.current += 1;
    setIsScanning(false);
  }, []);

  const runScan = useCallback(async () => {
    const currentRunId = ++scanRunIdRef.current;
    setIsScanning(true);
    setHasScanned(false);
    setIssues([]);
    setScannedCount(0);
    setTotalToScan(products.length);

    if (products.length === 0) {
      setIsScanning(false);
      setHasScanned(true);
      return;
    }

    // Cache probed URLs across products so shared URLs are only requested once
    const urlProbeCache = new Map<string, Promise<boolean>>();
    const checkUrlCached = (url: string): Promise<boolean> => {
      const existing = urlProbeCache.get(url);
      if (existing) return existing;
      const promise = probeImageUrl(url);
      urlProbeCache.set(url, promise);
      return promise;
    };

    const foundIssues: BrokenImageIssue[] = [];
    let completed = 0;
    let nextIndex = 0;

    const worker = async () => {
      while (nextIndex < products.length) {
        if (scanRunIdRef.current !== currentRunId) return;
        const idx = nextIndex++;
        const product = products[idx];
        const sku = String(product.sku || product.id || '-');
        const name = (isAr ? product.nameAr || product.nameTr : product.nameTr || product.nameAr) || sku;

        const effectivePrimary = getProductDefaultImage(product);

        if (
          !effectivePrimary ||
          effectivePrimary === NO_IMAGE_PLACEHOLDER_SVG ||
          isPlaceholderImage(effectivePrimary)
        ) {
          foundIssues.push({
            id: `${product.id || idx}-missing`,
            product,
            sku,
            name,
            reason: 'missing',
            url: product.image || '',
          });
        } else {
          const okPrimary = await checkUrlCached(effectivePrimary);
          if (scanRunIdRef.current !== currentRunId) return;
          if (!okPrimary) {
            foundIssues.push({
              id: `${product.id || idx}-primary`,
              product,
              sku,
              name,
              reason: 'broken_primary',
              url: effectivePrimary,
            });
          } else if (Array.isArray(product.images) && product.images.length > 0) {
            // Also verify non-placeholder extra gallery images
            const checkedGal = new Set<string>([effectivePrimary]);
            for (const rawGal of product.images) {
              if (scanRunIdRef.current !== currentRunId) return;
              if (!rawGal || isPlaceholderImage(rawGal)) continue;
              const resolvedGal = resolveCloudinaryCatalogUrl(rawGal) || rawGal;
              if (!resolvedGal || checkedGal.has(resolvedGal)) continue;
              checkedGal.add(resolvedGal);
              const okGal = await checkUrlCached(resolvedGal);
              if (scanRunIdRef.current !== currentRunId) return;
              if (!okGal) {
                foundIssues.push({
                  id: `${product.id || idx}-gal-${checkedGal.size}`,
                  product,
                  sku,
                  name,
                  reason: 'broken_gallery',
                  url: resolvedGal,
                });
                break; // One gallery alert per product keeps the list clean
              }
            }
          }
        }

        completed += 1;
        if (scanRunIdRef.current === currentRunId) {
          if (completed % 5 === 0 || completed === products.length) {
            setScannedCount(completed);
            setIssues([...foundIssues]);
          }
        }
      }
    };

    const workers = Array.from(
      { length: Math.min(PROBE_CONCURRENCY, products.length) },
      () => worker()
    );
    await Promise.all(workers);

    if (scanRunIdRef.current === currentRunId) {
      setScannedCount(products.length);
      setIssues([...foundIssues]);
      setIsScanning(false);
      setHasScanned(true);
    }
  }, [products, isAr]);

  // Auto-start scan when user explicitly opens the modal; cancel on close/unmount
  useEffect(() => {
    if (isOpen) {
      runScan();
    } else {
      stopScan();
    }
    return () => {
      scanRunIdRef.current += 1;
    };
  }, [isOpen, runScan, stopScan]);

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopScan();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, stopScan]);

  const counts = useMemo(() => {
    const missing = issues.filter((i) => i.reason === 'missing').length;
    const broken = issues.filter((i) => i.reason !== 'missing').length;
    const healthy = Math.max(0, scannedCount - missing - broken);
    return { missing, broken, healthy };
  }, [issues, scannedCount]);

  const filteredIssues = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return issues.filter((item) => {
      if (filterReason === 'missing' && item.reason !== 'missing') return false;
      if (filterReason === 'broken' && item.reason === 'missing') return false;
      if (!q) return true;
      return (
        item.sku.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q)
      );
    });
  }, [issues, filterReason, searchTerm]);

  const progressPct = totalToScan > 0 ? Math.round((scannedCount / totalToScan) * 100) : 0;

  const handleCopyUrl = async (url: string) => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      setTimeout(() => setCopiedUrl((prev) => (prev === url ? null : prev)), 1500);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleExportIssuesCsv = () => {
    if (issues.length === 0) return;
    const headers = isAr
      ? ['كود SKU', 'اسم المنتج', 'الحالة', 'الرابط']
      : ['SKU', 'Ürün Adı', 'Durum', 'URL'];

    const escapeCell = (val: string) => {
      const safe = String(sanitizeSpreadsheetCell(val));
      return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };

    const reasonLabel = (r: ImageIssueReason) => {
      if (r === 'missing') return isAr ? 'بدون صورة' : 'Görsel Yok';
      if (r === 'broken_gallery') return isAr ? 'رابط معرض معطل' : 'Galeri Linki Bozuk';
      return isAr ? 'رابط صورة رئيسية معطل' : 'Ana Görsel Linki Bozuk';
    };

    const lines = [
      headers.map(escapeCell).join(','),
      ...issues.map((i) =>
        [i.sku, i.name, reasonLabel(i.reason), i.url || '-'].map(escapeCell).join(',')
      ),
    ];

    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `alaa-reklam-broken-images-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    triggerActionPopup({
      category: 'upload',
      title: isAr ? 'تم تصدير تقرير الصور' : 'Görsel Raporu İndirildi',
      message: isAr
        ? `تم تصدير ${issues.length} عنصر يحتاج مراجعة بصيغة CSV.`
        : `${issues.length} ürün CSV olarak dışa aktarıldı.`,
      autoDismissMs: 2600,
    });
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[150] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          stopScan();
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-label={isAr ? 'فحص الصور والروابط المعطلة' : 'Bozuk Görsel Tarayıcı'}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[88dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center text-base shrink-0 border border-rose-100">
              <i className="fas fa-triangle-exclamation"></i>
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-black text-slate-900 truncate">
                {isAr ? 'فحص الصور المفقودة والروابط المعطلة' : 'Eksik ve Bozuk Görsel Tarayıcı'}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {isAr
                  ? 'فحص فوري عند الطلب على المنتجات المحمّلة (صفر قراءات إضافية لقاعدة البيانات)'
                  : 'Yüklü ürünler üzerinde anlık tarama (ek Firestore okuması yok)'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isScanning ? (
              <button
                type="button"
                onClick={stopScan}
                className="h-9 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
              >
                <i className="fas fa-stop text-[10px]"></i>
                <span>{isAr ? 'إيقاف' : 'Durdur'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={runScan}
                className="h-9 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
              >
                <i className="fas fa-rotate-right text-[10px]"></i>
                <span>{isAr ? 'إعادة الفحص' : 'Tekrar Tara'}</span>
              </button>
            )}

            {issues.length > 0 && !isScanning && (
              <button
                type="button"
                onClick={handleExportIssuesCsv}
                className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
              >
                <i className="fas fa-file-csv text-xs"></i>
                <span className="hidden sm:inline">{isAr ? 'تصدير CSV' : 'CSV İndir'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                stopScan();
                onClose();
              }}
              aria-label={isAr ? 'إغلاق' : 'Kapat'}
              className="w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer transition"
            >
              <i className="fas fa-times"></i>
            </button>
          </div>
        </div>

        {/* Progress & Summary Stats */}
        <div className="px-5 py-4 border-b border-slate-100 space-y-3 bg-white">
          {/* Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-slate-600 flex items-center gap-2">
                {isScanning && <i className="fas fa-spinner fa-spin text-orange-600"></i>}
                <span>
                  {isScanning
                    ? isAr
                      ? 'جارٍ فحص صور المنتجات...'
                      : 'Ürün görselleri taranıyor...'
                    : hasScanned
                      ? isAr
                        ? 'اكتمل الفحص'
                        : 'Tarama tamamlandı'
                      : isAr
                        ? 'تم إيقاف الفحص'
                        : 'Tarama durduruldu'}
                </span>
              </span>
              <span dir="ltr" className="font-mono text-slate-800">
                {scannedCount} / {totalToScan} ({progressPct}%)
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  isScanning ? 'bg-orange-500' : issues.length === 0 ? 'bg-emerald-500' : 'bg-rose-500'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Stat Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5">
              <div className="text-[11px] font-bold text-slate-500">
                {isAr ? 'تم فحصها' : 'Taranan'}
              </div>
              <div dir="ltr" className="text-lg font-black text-slate-900 font-mono text-start">
                {scannedCount}
              </div>
            </div>
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-2.5">
              <div className="text-[11px] font-bold text-emerald-700">
                {isAr ? 'صور سليمة' : 'Sağlam'}
              </div>
              <div dir="ltr" className="text-lg font-black text-emerald-700 font-mono text-start">
                {counts.healthy}
              </div>
            </div>
            <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-2.5">
              <div className="text-[11px] font-bold text-amber-800">
                {isAr ? 'بلا صورة' : 'Görselsiz'}
              </div>
              <div dir="ltr" className="text-lg font-black text-amber-700 font-mono text-start">
                {counts.missing}
              </div>
            </div>
            <div className="rounded-xl bg-rose-50/70 border border-rose-200/80 p-2.5">
              <div className="text-[11px] font-bold text-rose-700">
                {isAr ? 'روابط معطلة' : 'Bozuk Link'}
              </div>
              <div dir="ltr" className="text-lg font-black text-rose-700 font-mono text-start">
                {counts.broken}
              </div>
            </div>
          </div>

          {/* Filter Tabs + Search */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => setFilterReason('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  filterReason === 'all'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isAr ? `الكل (${issues.length})` : `Tümü (${issues.length})`}
              </button>
              <button
                type="button"
                onClick={() => setFilterReason('broken')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  filterReason === 'broken'
                    ? 'bg-white text-rose-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isAr ? `معطلة (${counts.broken})` : `Bozuk (${counts.broken})`}
              </button>
              <button
                type="button"
                onClick={() => setFilterReason('missing')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  filterReason === 'missing'
                    ? 'bg-white text-amber-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isAr ? `بلا صورة (${counts.missing})` : `Eksik (${counts.missing})`}
              </button>
            </div>

            <div className="relative flex-1 min-w-0">
              <i
                className="fas fa-search absolute start-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none"
                aria-hidden="true"
              ></i>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={isAr ? 'بحث بالاسم أو SKU أو الرابط...' : 'Ad, SKU veya URL ile filtrele...'}
                className="w-full h-9 ps-8 pe-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 focus:outline-none focus:border-orange-500 focus:bg-white"
              />
            </div>
          </div>
        </div>

        {/* Results List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5 bg-slate-50/40">
          {filteredIssues.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <div
                className={`w-12 h-12 mx-auto rounded-2xl flex items-center justify-center text-xl ${
                  isScanning
                    ? 'bg-orange-50 text-orange-500'
                    : issues.length === 0
                      ? 'bg-emerald-50 text-emerald-600'
                      : 'bg-slate-100 text-slate-400'
                }`}
              >
                <i
                  className={`fas ${
                    isScanning
                      ? 'fa-magnifying-glass'
                      : issues.length === 0
                        ? 'fa-circle-check'
                        : 'fa-filter'
                  }`}
                ></i>
              </div>
              <p className="text-sm font-black text-slate-800">
                {isScanning
                  ? isAr
                    ? 'لم يتم العثور على صور معطلة حتى الآن...'
                    : 'Şu ana kadar bozuk görsel bulunmadı...'
                  : issues.length === 0
                    ? isAr
                      ? 'ممتاز! جميع صور المنتجات تعمل بشكل سليم.'
                      : 'Harika! Tüm ürün görselleri sorunsuz çalışıyor.'
                    : isAr
                      ? 'لا توجد نتائج مطابقة للبحث أو التصفية الحالية.'
                      : 'Mevcut filtre ile eşleşen sonuç yok.'}
              </p>
            </div>
          ) : (
            filteredIssues.map((issue) => (
              <div
                key={issue.id}
                className="bg-white border border-slate-200/90 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-slate-300 transition"
              >
                <div className="min-w-0 space-y-1 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                        issue.reason === 'missing'
                          ? 'bg-amber-100 text-amber-800'
                          : issue.reason === 'broken_gallery'
                            ? 'bg-purple-100 text-purple-800'
                            : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {issue.reason === 'missing'
                        ? isAr
                          ? 'بلا صورة'
                          : 'Görsel Yok'
                        : issue.reason === 'broken_gallery'
                          ? isAr
                            ? 'معرض صور معطل'
                            : 'Galeri Bozuk'
                          : isAr
                            ? 'رابط معطل'
                            : 'Link Bozuk'}
                    </span>
                    <bdi dir="ltr" className="text-[11px] font-mono font-bold text-slate-500">
                      {issue.sku}
                    </bdi>
                    <span className="text-xs font-black text-slate-900 truncate">{issue.name}</span>
                  </div>

                  {issue.url ? (
                    <div className="flex items-center gap-2 text-[11px] text-slate-500">
                      <bdi
                        dir="ltr"
                        className="font-mono truncate max-w-full bg-slate-50 px-2 py-0.5 rounded border border-slate-100"
                        title={issue.url}
                      >
                        {issue.url}
                      </bdi>
                      <button
                        type="button"
                        onClick={() => handleCopyUrl(issue.url)}
                        className="text-slate-400 hover:text-slate-700 shrink-0 cursor-pointer"
                        title={isAr ? 'نسخ الرابط' : 'URL Kopyala'}
                      >
                        <i
                          className={`fas ${
                            copiedUrl === issue.url ? 'fa-check text-emerald-600' : 'fa-copy'
                          }`}
                        ></i>
                      </button>
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-400">
                      {isAr ? 'لا يوجد رابط صورة مسجّل لهذا المنتج' : 'Bu ürün için kayıtlı görsel yok'}
                    </div>
                  )}
                </div>

                {onEditProduct && (
                  <button
                    type="button"
                    onClick={() => {
                      stopScan();
                      onClose();
                      onEditProduct(issue.product);
                    }}
                    className="h-9 px-3.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition"
                  >
                    <i className="fas fa-pen-to-square text-[11px]"></i>
                    <span>{isAr ? 'تعديل المنتج' : 'Ürünü Düzenle'}</span>
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminBrokenImagesModal;
