import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import * as XLSX from 'xlsx';
import { Lang } from '../types';
import { CATEGORIES } from '../constants';
import { authFetch } from '../utils/authFetch';
import {
  PrintHouseConfig,
  CostColumnKey,
  COST_COLUMN_OPTIONS,
  MatchingMethodology,
  getCostColumnOption,
  sanitizeExternalPortalUrl,
} from '../utils/printHousesRegistry';

export interface OcrCatalogRowSummary {
  uid: string;
  sku: string;
  parentSku: string;
  productTypeLabel: string;
  subCatName: string;
  nameAr: string;
  nameTr: string;
  ebat: string;
  unitNote: string;
  material: string;
  price: string;
  costPriceTRY: string;
  costPriceUSD: string;
  costsByColumn: Record<string, string>;
}

export interface OcrExtractedItem {
  id: string;
  selected: boolean;
  sku: string;
  nameTr: string;
  nameAr: string;
  ebat: string;
  quantity: string;
  material: string;
  sides: string;
  price: number;
  currency: 'TRY' | 'USD';
  matchedUid: string; // '' = not in catalog
  matchConfidence: number;
  matchReason: string;
  suggestedSubCat: string;
  notes: string;
}

export interface EngineeredRowPayload {
  subCatName: string;
  nameAr: string;
  nameTr: string;
  sku: string;
  parentSku?: string;
  productTypeLabel: 'منتج' | 'أب' | 'متغير';
  ebat?: string;
  unitNote?: string;
  material?: string;
  price?: number;
  costPriceTRY?: number;
  costPriceUSD?: number;
  prepTime?: string;
  weightKg?: string;
  descAr?: string;
  seoTitle?: string;
  keywords?: string;
  seoMetaDesc?: string;
  supplier?: string;
  printType?: string;
  specifications?: string;
  fileInstructions?: string;
  shippingInfo?: string;
  marketingBadges?: string;
  isDuplicate?: boolean;
  duplicateWarning?: string;
}

export interface OcrPublishPayload {
  printHouseName: string;
  targetColumnKey: CostColumnKey;
  usdColumnKey?: CostColumnKey;
  mode: 'ocr' | 'fast_my_products' | 'fill_gaps';
  placement: 'smart_section' | 'end_of_sheet';
  specsPlacement: 'both' | 'material_only' | 'name_only';
  defaultCategory: string;
  updateEffectiveCostIfLower: boolean;
  updates: {
    uid: string;
    newPrice: number;
    currency: 'TRY' | 'USD';
    targetColumnKey: CostColumnKey;
    material?: string;
    ebat?: string;
    nameTr?: string;
    fillGapsOnly?: boolean;
  }[];
  newItems: {
    sku: string;
    nameAr: string;
    nameTr: string;
    ebat: string;
    quantity: string;
    material: string;
    price: number;
    currency: 'TRY' | 'USD';
    targetColumnKey: CostColumnKey;
    suggestedSubCat: string;
    notes: string;
  }[];
}

interface AttachedSourceFile {
  id: string;
  name: string;
  mimeType: string;
  previewUrl?: string;
  base64?: string;
  textContent?: string;
  sizeKb: number;
}

interface AdminInvoiceOcrModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Lang;
  printHouses: PrintHouseConfig[];
  initialPrintHouseId?: string;
  catalogRows: OcrCatalogRowSummary[];
  onPublishOcr: (payload: OcrPublishPayload) => void;
  onInsertEngineeredRows: (rows: EngineeredRowPayload[], placement: 'smart_section' | 'end_of_sheet') => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type ModalMode = 'ocr' | 'fast_my_products' | 'fill_gaps' | 'engineer';
type StatusFilter = 'all' | 'changed' | 'missing' | 'same';

const parseNum = (v: string | number | undefined | null): number | null => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(String(v).replace(/[^\d.,-]/g, '').replace(/,/g, '').trim());
  return Number.isNaN(n) ? null : n;
};

async function compressImageToBase64(file: File): Promise<{ base64: string; previewUrl: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة الصورة'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => resolve({ base64: dataUrl, previewUrl: dataUrl, mimeType: file.type || 'image/png' });
      img.onload = () => {
        const MAX_DIM = 1800;
        let { width, height } = img;
        if (width <= MAX_DIM && height <= MAX_DIM && file.size < 1_800_000) {
          resolve({ base64: dataUrl, previewUrl: dataUrl, mimeType: file.type || 'image/jpeg' });
          return;
        }
        const ratio = Math.min(MAX_DIM / width, MAX_DIM / height, 1);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ base64: dataUrl, previewUrl: dataUrl, mimeType: file.type || 'image/jpeg' });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const outUrl = canvas.toDataURL('image/jpeg', 0.86);
        resolve({ base64: outUrl, previewUrl: outUrl, mimeType: 'image/jpeg' });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
}

const AdminInvoiceOcrModal: React.FC<AdminInvoiceOcrModalProps> = ({
  isOpen,
  onClose,
  lang,
  printHouses,
  initialPrintHouseId,
  catalogRows,
  onPublishOcr,
  onInsertEngineeredRows,
  showToast,
}) => {
  const isAr = lang === 'ar';
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<ModalMode>('ocr');
  const [selectedHouseId, setSelectedHouseId] = useState<string>(initialPrintHouseId || printHouses[0]?.id || '');
  const [targetColumn, setTargetColumn] = useState<CostColumnKey>(printHouses[0]?.costColumnKey || 'supplierTurmatsanCostTRY');
  const [methodology, setMethodology] = useState<MatchingMethodology>(printHouses[0]?.methodology || 'paper_print');
  const [defaultCategory, setDefaultCategory] = useState<string>('');
  const [placement, setPlacement] = useState<'smart_section' | 'end_of_sheet'>('smart_section');
  const [specsPlacement, setSpecsPlacement] = useState<'both' | 'material_only' | 'name_only'>('both');
  const [scope, setScope] = useState<'all' | 'my_products_only'>('all');
  const [updateEffectiveCostIfLower, setUpdateEffectiveCostIfLower] = useState<boolean>(true);

  const [attachedFiles, setAttachedFiles] = useState<AttachedSourceFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [summaryNote, setSummaryNote] = useState('');
  const [extractedItems, setExtractedItems] = useState<OcrExtractedItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Product Engineer State
  const [engUrl, setEngUrl] = useState('');
  const [engRawText, setEngRawText] = useState('');
  const [engMode, setEngMode] = useState<'ai' | 'tsv_clean'>('ai');
  const [engineeredRows, setEngineeredRows] = useState<EngineeredRowPayload[]>([]);

  // Sync initial print house when opened from Print Houses Modal
  useEffect(() => {
    if (!isOpen) return;
    const house = printHouses.find((h) => h.id === (initialPrintHouseId || selectedHouseId)) || printHouses[0];
    if (house) {
      setSelectedHouseId(house.id);
      setTargetColumn(house.costColumnKey);
      setMethodology(house.methodology);
    }
  }, [isOpen, initialPrintHouseId, printHouses]);

  const activeHouse = useMemo(
    () => printHouses.find((h) => h.id === selectedHouseId) || printHouses[0],
    [printHouses, selectedHouseId]
  );

  const handleSelectHouse = (houseId: string) => {
    setSelectedHouseId(houseId);
    const found = printHouses.find((h) => h.id === houseId);
    if (found) {
      setTargetColumn(found.costColumnKey);
      setMethodology(found.methodology);
    }
  };

  const ingestFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const filesArr = Array.from(fileList);
      if (filesArr.length === 0) return;

      const added: AttachedSourceFile[] = [];
      for (const f of filesArr) {
        if (attachedFiles.length + added.length >= 12) {
          showToast(isAr ? 'الحد الأقصى 12 ملف/صورة في الدفعة الواحدة' : 'Maksimum 12 dosya', 'info');
          break;
        }
        const lowerName = f.name.toLowerCase();
        const isImage = f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(lowerName);
        const isPdf = f.type === 'application/pdf' || lowerName.endsWith('.pdf');
        const isSheet = /\.(xlsx|xls|csv|tsv)$/i.test(lowerName);

        try {
          if (isImage) {
            const { base64, previewUrl, mimeType } = await compressImageToBase64(f);
            added.push({
              id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: f.name || `صورة-${added.length + 1}.jpg`,
              mimeType,
              previewUrl,
              base64,
              sizeKb: Math.round((base64.length * 0.75) / 1024),
            });
          } else if (isPdf) {
            const base64 = await fileToBase64(f);
            added.push({
              id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: f.name,
              mimeType: 'application/pdf',
              base64,
              sizeKb: Math.round(f.size / 1024),
            });
          } else if (isSheet) {
            const buf = await f.arrayBuffer();
            const wb = XLSX.read(buf, { type: 'array' });
            const lines: string[] = [];
            for (const sheetName of wb.SheetNames.slice(0, 3)) {
              const csv = XLSX.utils.sheet_to_csv(wb.Sheets[sheetName], { FS: '\t' });
              lines.push(`[ورقة: ${sheetName}]\n${csv}`);
            }
            added.push({
              id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: f.name,
              mimeType: 'text/plain',
              textContent: lines.join('\n\n'),
              sizeKb: Math.round(f.size / 1024),
            });
          } else {
            showToast(isAr ? `صيغة غير مدعومة: ${f.name}` : `Desteklenmeyen dosya: ${f.name}`, 'error');
          }
        } catch {
          showToast(isAr ? `تعذر قراءة الملف: ${f.name}` : `Okunamadı: ${f.name}`, 'error');
        }
      }

      if (added.length > 0) {
        setAttachedFiles((prev) => [...prev, ...added]);
      }
    },
    [attachedFiles.length, isAr, showToast]
  );

  // Global Ctrl+V clipboard image paste while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.kind === 'file') {
          const f = it.getAsFile();
          if (f) pastedFiles.push(f);
        }
      }
      if (pastedFiles.length > 0) {
        e.preventDefault();
        ingestFiles(pastedFiles);
        showToast(
          isAr ? `📋 تم لصق ${pastedFiles.length} صورة جاهزة للتحليل!` : `📋 ${pastedFiles.length} görsel yapıştırıldı`,
          'success'
        );
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [isOpen, ingestFiles, isAr, showToast]);

  const catalogByUid = useMemo(() => {
    const map = new Map<string, OcrCatalogRowSummary>();
    for (const r of catalogRows) map.set(r.uid, r);
    return map;
  }, [catalogRows]);

  const resolveColumnForItem = useCallback(
    (currency: 'TRY' | 'USD'): CostColumnKey => {
      if (currency === 'USD') {
        if (activeHouse?.usdColumnKey) return activeHouse.usdColumnKey;
        const targetOpt = getCostColumnOption(targetColumn);
        if (targetOpt.currency === 'USD') return targetColumn;
        // Pair TRY supplier column to its USD counterpart if available
        const tryToUsdMap: Partial<Record<CostColumnKey, CostColumnKey>> = {
          supplierVinilturkCostTRY: 'supplierVinilturkCostUSD',
          supplierPrestijCostTRY: 'supplierPrestijCostUSD',
          supplierTeknobaskiCostTRY: 'supplierTeknobaskiCostUSD',
          supplierRifCostTRY: 'supplierRifCostUSD',
          costPriceTRY: 'costPriceUSD',
        };
        return tryToUsdMap[targetColumn] || 'costPriceUSD';
      }
      return targetColumn;
    },
    [activeHouse, targetColumn]
  );

  const classifyItem = useCallback(
    (item: OcrExtractedItem): {
      status: 'same' | 'changed' | 'missing';
      matchedRow?: OcrCatalogRowSummary;
      oldPrice: number | null;
      deltaPct: number | null;
      colKey: CostColumnKey;
    } => {
      const colKey = resolveColumnForItem(item.currency);
      const matchedRow = item.matchedUid ? catalogByUid.get(item.matchedUid) : undefined;
      if (!matchedRow) {
        return { status: 'missing', oldPrice: null, deltaPct: null, colKey };
      }
      const oldRaw = matchedRow.costsByColumn[colKey];
      const oldPrice = parseNum(oldRaw);
      if (oldPrice !== null && Math.abs(oldPrice - item.price) < 0.01) {
        return { status: 'same', matchedRow, oldPrice, deltaPct: 0, colKey };
      }
      const deltaPct =
        oldPrice !== null && oldPrice > 0 ? Math.round(((item.price - oldPrice) / oldPrice) * 100) : null;
      return { status: 'changed', matchedRow, oldPrice, deltaPct, colKey };
    },
    [catalogByUid, resolveColumnForItem]
  );

  const enrichedItems = useMemo(
    () => extractedItems.map((item) => ({ item, meta: classifyItem(item) })),
    [extractedItems, classifyItem]
  );

  const stats = useMemo(() => {
    let changed = 0;
    let missing = 0;
    let same = 0;
    let selectedCount = 0;
    for (const { item, meta } of enrichedItems) {
      if (meta.status === 'changed') changed++;
      else if (meta.status === 'missing') missing++;
      else same++;
      if (item.selected) selectedCount++;
    }
    return { total: enrichedItems.length, changed, missing, same, selectedCount };
  }, [enrichedItems]);

  const filteredEnriched = useMemo(() => {
    if (statusFilter === 'all') return enrichedItems;
    return enrichedItems.filter((x) => x.meta.status === statusFilter);
  }, [enrichedItems, statusFilter]);

  const handleRunOcrExtraction = async () => {
    if (attachedFiles.length === 0) {
      showToast(isAr ? 'يرجى رفع أو لصق صورة قائمة أسعار أولاً (Ctrl+V)' : 'Lütfen önce görsel ekleyin', 'info');
      return;
    }
    setIsAnalyzing(true);
    setSummaryNote('');
    try {
      const effectiveScope = mode === 'fast_my_products' ? 'my_products_only' : scope;
      const catalogSummary = catalogRows.map((r) => ({
        uid: r.uid,
        sku: r.sku,
        parentSku: r.parentSku,
        nameAr: r.nameAr,
        nameTr: r.nameTr,
        ebat: r.ebat,
        material: r.material,
        unitNote: r.unitNote,
        subCatName: r.subCatName,
        currentTargetCost: parseNum(r.costsByColumn[targetColumn]),
        currentCostTRY: parseNum(r.costPriceTRY),
        currentCostUSD: parseNum(r.costPriceUSD),
      }));

      const res = await authFetch('/api/ai/ocr-price-extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          files: attachedFiles.map((f) => ({
            name: f.name,
            mimeType: f.mimeType,
            base64: f.base64,
            textContent: f.textContent,
          })),
          supplierName: activeHouse?.name || 'مطبعة',
          targetColumn,
          methodology,
          scope: effectiveScope,
          mode: mode === 'engineer' ? 'ocr' : mode,
          specsPlacement,
          defaultCategory,
          catalogSummary,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'فشل قراءة الصور من الخادم');
      }

      const rawItems = Array.isArray(data.items) ? data.items : [];
      const mapped: OcrExtractedItem[] = rawItems.map((it: any, idx: number) => {
        const matchedUid = it.matchedUid && catalogByUid.has(String(it.matchedUid)) ? String(it.matchedUid) : '';
        const currency: 'TRY' | 'USD' = String(it.currency || 'TRY').toUpperCase() === 'USD' ? 'USD' : 'TRY';
        const priceNum = Number(it.price) || 0;
        const rowObj = matchedUid ? catalogByUid.get(matchedUid) : undefined;
        const colKey = resolveColumnForItem(currency);
        const oldVal = rowObj ? parseNum(rowObj.costsByColumn[colKey]) : null;
        const isSame = Boolean(rowObj && oldVal !== null && Math.abs(oldVal - priceNum) < 0.01);

        return {
          id: `ocr-${Date.now()}-${idx}`,
          selected: !isSame && priceNum > 0, // Auto-select changed & missing items; keep unchanged unchecked
          sku: String(it.sku || '').trim(),
          nameTr: String(it.nameTr || '').trim(),
          nameAr: String(it.nameAr || it.nameTr || '').trim(),
          ebat: String(it.ebat || '').trim(),
          quantity: String(it.quantity || '').trim(),
          material: String(it.material || '').trim(),
          sides: String(it.sides || '').trim(),
          price: priceNum,
          currency,
          matchedUid,
          matchConfidence: Number(it.matchConfidence) || 0,
          matchReason: String(it.matchReason || '').trim(),
          suggestedSubCat: String(it.suggestedSubCat || defaultCategory || '').trim(),
          notes: String(it.notes || '').trim(),
        };
      });

      setExtractedItems(mapped);
      setSummaryNote(String(data.summaryNote || ''));
      setStatusFilter('all');

      showToast(
        isAr
          ? `✅ تم استخراج ${mapped.length} بند بنجاح ومقارنتها بكتالوجك!`
          : `✅ ${mapped.length} kalem çıkarıldı ve karşılaştırıldı!`,
        'success'
      );
    } catch (err: any) {
      showToast(
        isAr ? `⚠️ ${err?.message || 'تعذر قراءة الصور'}` : `⚠️ ${err?.message || 'Hata'}`,
        'error'
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handlePublishSelected = (onlyMissing = false) => {
    const sourceList = onlyMissing
      ? enrichedItems.filter((x) => x.meta.status === 'missing' && x.item.selected)
      : enrichedItems.filter((x) => x.item.selected);

    if (sourceList.length === 0) {
      showToast(
        isAr
          ? onlyMissing
            ? 'لا توجد بنود غير موجودة محددة للإضافة.'
            : 'يرجى تحديد بند واحد على الأقل قبل النشر.'
          : 'En az bir öğe seçin.',
        'info'
      );
      return;
    }

    const updates: OcrPublishPayload['updates'] = [];
    const newItems: OcrPublishPayload['newItems'] = [];

    for (const { item, meta } of sourceList) {
      if (meta.matchedRow && !onlyMissing) {
        updates.push({
          uid: meta.matchedRow.uid,
          newPrice: item.price,
          currency: item.currency,
          targetColumnKey: meta.colKey,
          material: item.material || undefined,
          ebat: item.ebat || undefined,
          nameTr: item.nameTr || undefined,
          fillGapsOnly: mode === 'fill_gaps',
        });
      } else if (!meta.matchedRow) {
        newItems.push({
          sku: item.sku,
          nameAr: item.nameAr || item.nameTr,
          nameTr: item.nameTr || item.nameAr,
          ebat: item.ebat,
          quantity: item.quantity,
          material: item.material,
          price: item.price,
          currency: item.currency,
          targetColumnKey: meta.colKey,
          suggestedSubCat: item.suggestedSubCat || defaultCategory,
          notes: item.notes,
        });
      }
    }

    onPublishOcr({
      printHouseName: activeHouse?.name || 'مطبعة',
      targetColumnKey: targetColumn,
      usdColumnKey: activeHouse?.usdColumnKey,
      mode: mode === 'engineer' ? 'ocr' : mode,
      placement,
      specsPlacement,
      defaultCategory,
      updateEffectiveCostIfLower,
      updates,
      newItems,
    });
    onClose();
  };

  const handleRunEngineer = async () => {
    if (engMode === 'tsv_clean') {
      const lines = engRawText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) {
        showToast(isAr ? 'الصق أسطر TSV أو نص إكسل أولاً' : 'Önce TSV yapıştırın', 'info');
        return;
      }
      const existingSkuSet = new Set(catalogRows.map((r) => r.sku.trim().toUpperCase()).filter(Boolean));
      const parsed: EngineeredRowPayload[] = lines.map((line, i) => {
        const cols = line.split('\t').map((c) => c.trim());
        const sku = cols[3] || `NEW-${Date.now().toString().slice(-4)}-${i + 1}`;
        const isDup = existingSkuSet.has(sku.toUpperCase());
        return {
          subCatName: cols[0] || defaultCategory || 'مطبوعات تجارية',
          nameAr: cols[1] || cols[0] || `منتج جديد ${i + 1}`,
          nameTr: cols[2] || cols[1] || '',
          sku,
          parentSku: cols[4] || '',
          productTypeLabel: cols[5] === 'أب' ? 'أب' : cols[5] === 'متغير' ? 'متغير' : 'منتج',
          ebat: cols[6] || '',
          unitNote: cols[7] || '1 Adet',
          material: cols[8] || '',
          price: parseNum(cols[9]) ?? 0,
          costPriceTRY: parseNum(cols[10]) ?? 0,
          costPriceUSD: parseNum(cols[11]) ?? 0,
          prepTime: cols[23] || '2-3 أيام عمل',
          isDuplicate: isDup,
          duplicateWarning: isDup ? `الكود ${sku} موجود مسبقاً في الكتالوج` : '',
        };
      });
      setEngineeredRows(parsed);
      showToast(isAr ? `✅ تم تنظيف ${parsed.length} صف TSV بنجاح` : `✅ ${parsed.length} satır temizlendi`, 'success');
      return;
    }

    if (!engUrl.trim() && !engRawText.trim() && attachedFiles.length === 0) {
      showToast(isAr ? 'أدخل رابطاً أو نصاً أو أرفق صورة للمنتج' : 'Link, metin veya görsel ekleyin', 'info');
      return;
    }

    setIsAnalyzing(true);
    try {
      const existingSkus = catalogRows.map((r) => r.sku).filter(Boolean);
      const existingSeries = catalogRows
        .filter((r) => r.productTypeLabel === 'أب' || r.sku.toUpperCase().endsWith('-SERIES'))
        .map((r) => `${r.sku} (${r.nameAr})`);

      const res = await authFetch('/api/ai/engineer-product', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: engUrl.trim(),
          rawText: engRawText.trim(),
          files: attachedFiles.map((f) => ({
            name: f.name,
            mimeType: f.mimeType,
            base64: f.base64,
          })),
          existingSkus,
          existingSeries,
          defaultCategory,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'فشل هندسة المنتج');
      }
      setEngineeredRows(Array.isArray(data.rows) ? data.rows : []);
      showToast(
        isAr ? `🏗️ تم توليد ${(data.rows || []).length} صف جاهز للإدراج في الإكسل!` : '🏗️ Ürün satırları oluşturuldu!',
        'success'
      );
    } catch (err: any) {
      showToast(isAr ? `⚠️ ${err?.message || 'تعذر التحليل'}` : `⚠️ ${err?.message}`, 'error');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleCopyEngineeredTsv = async () => {
    if (engineeredRows.length === 0) return;
    const tsv = engineeredRows
      .map((r) =>
        [
          r.subCatName || '',
          r.nameAr || '',
          r.nameTr || '',
          r.sku || '',
          r.parentSku || '',
          r.productTypeLabel || 'منتج',
          r.ebat || '',
          r.unitNote || '',
          r.material || '',
          r.price ?? 0,
          r.costPriceTRY ?? 0,
          r.costPriceUSD ?? 0,
          0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
          r.prepTime || '2-3 أيام عمل',
          r.weightKg || '',
          r.descAr || '',
          r.seoTitle || '',
          r.keywords || '',
          r.seoMetaDesc || '',
          '',
          r.supplier || activeHouse?.name || '',
          '',
          r.printType || '',
          '',
          r.specifications || '',
          r.fileInstructions || '',
          r.shippingInfo || '',
          '',
          r.marketingBadges || '',
        ].join('\t')
      )
      .join('\n');
    try {
      await navigator.clipboard.writeText(tsv);
      showToast(isAr ? '📋 تم نسخ سطر 39 عموداً (TSV) للحافظة' : '📋 TSV kopyalandı', 'success');
    } catch {
      showToast(isAr ? 'تعذر النسخ للحافظة' : 'Kopyalanamadı', 'error');
    }
  };

  if (!isOpen) return null;

  const activePortalUrl = sanitizeExternalPortalUrl(activeHouse?.websiteUrl);

  return (
    <div
      className="fixed inset-0 z-[10050] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-fade-in"
      onClick={onClose}
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div
        className="bg-white w-full max-w-[1440px] h-[92vh] rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header matching Screenshot_99 */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-start">
            <h2 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 border border-blue-200 flex items-center justify-center text-sm shrink-0">
                <i className="fas fa-scanner-image fa-camera-retro"></i>
              </span>
              <span>
                {isAr
                  ? 'مهندس المنتجات الذكي ومطابقة الفواتير (39 عموداً)'
                  : 'Akıllı Ürün Mühendisi & Fatura Fiyat Eşleştirme (39 Sütun)'}
              </span>
            </h2>
            <p className="text-[11px] text-slate-500 font-medium mt-0.5">
              {isAr
                ? 'ارفع أو الصق صور لوائح أسعار المطابع (Ctrl+V) لمقارنتها فوراً بتكلفتك واكتشاف الأسعار المعدلة وغير الموجودة'
                : 'Matbaa fiyat listesi görsellerini yükleyin veya yapıştırın (Ctrl+V), maliyetlerle anında karşılaştırın'}
            </p>
          </div>

          {/* 4 Mode Tabs + Close Button */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setMode('ocr');
                setScope('all');
              }}
              className={`h-8 px-3 rounded-xl text-[11px] font-black border flex items-center gap-1.5 cursor-pointer transition ${
                mode === 'ocr'
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-white text-blue-700 border-blue-200 hover:bg-blue-50'
              }`}
            >
              <i className="fas fa-camera text-[10px]"></i>
              <span>{isAr ? 'نشر (OCR)' : 'OCR Eşleştir'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode('fast_my_products');
                setScope('my_products_only');
              }}
              className={`h-8 px-3 rounded-xl text-[11px] font-black border flex items-center gap-1.5 cursor-pointer transition ${
                mode === 'fast_my_products'
                  ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                  : 'bg-amber-50/60 text-amber-800 border-amber-300 hover:bg-amber-100'
              }`}
            >
              <i className="fas fa-bullseye text-[10px]"></i>
              <span>{isAr ? 'فحص أسعار منتجاتي فقط (سريع)' : 'Sadece Ürünlerim (Hızlı)'}</span>
            </button>

            <button
              type="button"
              onClick={() => setMode('fill_gaps')}
              className={`h-8 px-3 rounded-xl text-[11px] font-black border flex items-center gap-1.5 cursor-pointer transition ${
                mode === 'fill_gaps'
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                  : 'bg-emerald-50/60 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
              }`}
            >
              <i className="fas fa-puzzle-piece text-[10px]"></i>
              <span>{isAr ? 'تعبئة الفراغات من الصور' : 'Boşlukları Doldur'}</span>
            </button>

            <button
              type="button"
              onClick={() => setMode('engineer')}
              className={`h-8 px-3 rounded-xl text-[11px] font-black border flex items-center gap-1.5 cursor-pointer transition ${
                mode === 'engineer'
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                  : 'bg-indigo-50/60 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
              }`}
            >
              <i className="fas fa-wand-magic-sparkles text-[10px]"></i>
              <span>{isAr ? 'مهندس منتج (39 عمود)' : 'Ürün Mühendisi'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer transition ms-1"
              aria-label={isAr ? 'إغلاق' : 'Kapat'}
            >
              <i className="fas fa-times text-xs"></i>
            </button>
          </div>
        </div>

        {/* Main Body */}
        {mode === 'engineer' ? (
          /* ================= WORKSPACE 2: PRODUCT ENGINEER ================= */
          <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-0">
            <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-e border-slate-200 bg-slate-50/70 p-4 overflow-y-auto custom-scrollbar space-y-3.5">
              <div className="flex items-center gap-2 bg-white p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setEngMode('ai')}
                  className={`flex-1 py-2 rounded-lg text-xs font-black cursor-pointer transition ${
                    engMode === 'ai' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {isAr ? '🤖 تحليل ذكي (AI ← 39 عمود)' : 'AI Analizi'}
                </button>
                <button
                  type="button"
                  onClick={() => setEngMode('tsv_clean')}
                  className={`flex-1 py-2 rounded-lg text-xs font-black cursor-pointer transition ${
                    engMode === 'tsv_clean' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {isAr ? '⚡ تنظيف TSV فوري' : 'Hızlı TSV'}
                </button>
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700 mb-1">
                  {isAr ? 'رابط منتج / مورد (اختياري)' : 'Ürün / Tedarikçi Linki (İsteğe bağlı)'}
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={engUrl}
                  onChange={(e) => setEngUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono text-left focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-black text-slate-700 mb-1">
                  {isAr ? 'نص خام أو أسطر Excel / TSV' : 'Ham Metin veya Excel / TSV'}
                </label>
                <textarea
                  rows={5}
                  value={engRawText}
                  onChange={(e) => setEngRawText(e.target.value)}
                  placeholder={
                    isAr
                      ? 'الصق تفاصيل المنتج أو أسطر من إكسل هنا...'
                      : 'Ürün detaylarını veya Excel satırlarını yapıştırın...'
                  }
                  className="w-full p-3 rounded-xl border border-slate-200 bg-white text-xs font-medium focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Compact Image DropZone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (e.dataTransfer.files) ingestFiles(e.dataTransfer.files);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-3 text-center cursor-pointer transition ${
                  isDragging ? 'border-indigo-500 bg-indigo-50' : 'border-slate-300 bg-white hover:border-indigo-400'
                }`}
              >
                <i className="fas fa-images text-indigo-500 text-lg mb-1"></i>
                <div className="text-xs font-black text-slate-700">
                  {isAr ? 'أرفق صوراً / PDF أو الصق مباشرة بـ Ctrl+V' : 'Görsel/PDF ekleyin veya Ctrl+V yapın'}
                </div>
                {attachedFiles.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5 justify-center">
                    {attachedFiles.map((f) => (
                      <span
                        key={f.id}
                        className="inline-flex items-center gap-1 bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-lg px-2 py-0.5 text-[10px] font-bold"
                      >
                        <span className="truncate max-w-[120px]">{f.name}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setAttachedFiles((prev) => prev.filter((x) => x.id !== f.id));
                          }}
                          className="text-rose-600 hover:text-rose-800 cursor-pointer"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleRunEngineer}
                disabled={isAnalyzing}
                className="w-full h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer shadow-sm transition"
              >
                <i className={`fas ${isAnalyzing ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`}></i>
                <span>
                  {isAnalyzing
                    ? isAr ? 'جاري الهندسة وفحص التكرار...' : 'İşleniyor...'
                    : isAr ? 'توليد صفوف 39 عموداً' : '39 Sütunlu Satır Oluştur'}
                </span>
              </button>
            </div>

            <div className="lg:col-span-7 p-4 overflow-y-auto custom-scrollbar flex flex-col bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-black text-slate-900">
                    {isAr ? 'الصفوف المولّدة (جاهزة للإكسل)' : 'Oluşturulan Satırlar'}
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 font-mono text-xs font-black">
                    {engineeredRows.length}
                  </span>
                </div>
                {engineeredRows.length > 0 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyEngineeredTsv}
                      className="h-8 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black cursor-pointer"
                    >
                      <i className="fas fa-copy me-1"></i>
                      {isAr ? 'نسخ TSV' : 'TSV Kopyala'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onInsertEngineeredRows(engineeredRows, placement);
                        onClose();
                      }}
                      className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer shadow-xs"
                    >
                      <i className="fas fa-check-circle me-1"></i>
                      {isAr ? 'إدراج في الإكسل ونشر' : 'Tabloya Ekle ve Yayınla'}
                    </button>
                  </div>
                )}
              </div>

              {engineeredRows.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-slate-400 text-xs font-bold gap-2">
                  <i className="fas fa-layer-group text-3xl text-slate-200"></i>
                  <span>{isAr ? 'أدخل بيانات المنتج واضغط «توليد صفوف 39 عموداً» للمعاينة والإدراج المباشر.' : 'Veri girip oluşturun.'}</span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {engineeredRows.map((row, idx) => (
                    <div
                      key={idx}
                      className={`rounded-xl border p-3.5 text-start ${
                        row.isDuplicate ? 'bg-amber-50/70 border-amber-300' : 'bg-slate-50/70 border-slate-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-black">
                            {row.productTypeLabel}
                          </span>
                          <span className="font-mono text-xs font-black text-indigo-700">{row.sku}</span>
                          {row.parentSku && (
                            <span className="font-mono text-[10px] text-slate-500">← {row.parentSku}</span>
                          )}
                        </div>
                        <span className="text-[11px] font-bold text-slate-600 bg-white px-2 py-0.5 rounded-md border border-slate-200">
                          {row.subCatName}
                        </span>
                      </div>

                      <div className="text-xs font-black text-slate-900">{row.nameAr}</div>
                      <div className="text-[11px] text-slate-500 font-medium">{row.nameTr}</div>

                      <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                        {row.ebat && <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono">{row.ebat}</span>}
                        {row.material && <span className="px-2 py-0.5 rounded bg-white border border-slate-200">{row.material}</span>}
                        <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono font-black">
                          {isAr ? 'البيع:' : 'Satış:'} {row.price ?? 0} ₺
                        </span>
                        {(row.costPriceTRY ?? 0) > 0 && (
                          <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800 font-mono font-black">
                            {isAr ? 'التكلفة:' : 'Maliyet:'} {row.costPriceTRY} ₺
                          </span>
                        )}
                        {(row.costPriceUSD ?? 0) > 0 && (
                          <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800 font-mono font-black">
                            {row.costPriceUSD} $
                          </span>
                        )}
                      </div>

                      {row.isDuplicate && (
                        <div className="mt-2 text-[11px] font-black text-amber-800 bg-amber-100/80 px-2.5 py-1 rounded-lg">
                          ⚠️ {row.duplicateWarning || (isAr ? 'تحذير: يوجد منتج مشابه في الكتالوج!' : 'Benzer SKU mevcut!')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* ================= WORKSPACE 1: INVOICE OCR PRICE MATCHER ================= */
          <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-0">
            {/* Sidebar Controls (matching Screenshot_99) */}
            <div className="lg:col-span-4 xl:col-span-3 border-b lg:border-b-0 lg:border-e border-slate-200 bg-slate-50/70 p-3.5 overflow-y-auto custom-scrollbar space-y-3">
              {/* 1. Target Print House */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-black text-slate-700">
                    {isAr ? 'المطبعة المستهدفة' : 'Hedef Matbaa'}
                  </label>
                  {activePortalUrl && (
                    <a
                      href={activePortalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] font-black text-blue-600 hover:underline flex items-center gap-1"
                    >
                      <i className="fas fa-arrow-up-right-from-square text-[9px]"></i>
                      <span>{isAr ? 'فتح الموقع' : 'Siteyi Aç'}</span>
                    </a>
                  )}
                </div>
                <select
                  value={selectedHouseId}
                  onChange={(e) => handleSelectHouse(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-black text-slate-800 focus:outline-none focus:border-blue-500"
                >
                  {printHouses.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. Target Cost Column */}
              <div>
                <label className="block text-[11px] font-black text-slate-700 mb-1">
                  {isAr ? 'عمود السعر المراد تحديثه في إكسل' : 'Güncellenecek Maliyet Sütunu'}
                </label>
                <select
                  value={targetColumn}
                  onChange={(e) => setTargetColumn(e.target.value as CostColumnKey)}
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:outline-none focus:border-blue-500"
                >
                  {COST_COLUMN_OPTIONS.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {isAr ? opt.labelAr : opt.labelTr}
                    </option>
                  ))}
                </select>
              </div>

              {/* 3. Matching Methodology Box */}
              <div className="bg-white border border-blue-200/80 rounded-xl p-2.5 space-y-2">
                <div className="text-[11px] font-black text-slate-800">
                  {isAr ? '🎯 نوع القائمة ومنهجية المطابقة' : '🎯 Eşleştirme Yöntemi'}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMethodology('paper_print')}
                    className={`py-2 px-2 rounded-lg text-[11px] font-black border cursor-pointer transition flex items-center justify-center gap-1 ${
                      methodology === 'paper_print'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50'
                    }`}
                  >
                    <i className="fas fa-file-lines text-[10px]"></i>
                    <span>{isAr ? 'مطبوعات ورقية' : 'Kağıt Baskı'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMethodology('turkish_sku_usd_try')}
                    className={`py-2 px-2 rounded-lg text-[11px] font-black border cursor-pointer transition flex items-center justify-center gap-1 ${
                      methodology === 'turkish_sku_usd_try'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50'
                    }`}
                  >
                    <i className="fas fa-tags text-[10px]"></i>
                    <span>{isAr ? 'الاسم التركي (USD+TRY)' : 'TR & SKU ($+₺)'}</span>
                  </button>
                </div>
                <p className="text-[10px] text-slate-500 leading-relaxed">
                  {methodology === 'paper_print'
                    ? isAr
                      ? '✓ يطابق بالمقاس والكمية والورق والأوجه والألوان وكود المطبعة (Turmatsan / SENTEZ / Toraman).'
                      : 'Ebat, adet, kağıt ve yön bilgisine göre eşleştirir.'
                    : isAr
                    ? '✓ يطابق بالاسم التركي والكود والخامة ويفرّق تلقائياً بين الدولار ($) والليرة (₺) بدون تحويل.'
                    : 'Türkçe ad, SKU ve USD/TRY ayrımı ile eşleştirir.'}
                </p>
              </div>

              {/* 4. Default Category & Placement */}
              <div className="grid grid-cols-1 gap-2.5">
                <div>
                  <label className="block text-[11px] font-black text-slate-700 mb-1">
                    {isAr ? 'الفئة الافتراضية للمنتجات غير الموجودة' : 'Yeni Ürünler İçin Varsayılan Kategori'}
                  </label>
                  <select
                    value={defaultCategory}
                    onChange={(e) => setDefaultCategory(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-200 bg-white text-[11px] font-bold text-slate-700 focus:outline-none focus:border-blue-500"
                  >
                    <option value="">
                      {isAr ? '-- تصنيف ذكي تلقائي حسب الشجرة المعتمدة --' : '-- Otomatik Akıllı Kategori --'}
                    </option>
                    {CATEGORIES.map((c) => (
                      <option key={c.id} value={c.nameAr}>
                        {isAr ? c.nameAr : c.nameTr}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-black text-slate-600 mb-1">
                      {isAr ? 'مكان الإضافة' : 'Ekleme Yeri'}
                    </label>
                    <select
                      value={placement}
                      onChange={(e) => setPlacement(e.target.value as any)}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-[10px] font-bold text-slate-700"
                    >
                      <option value="smart_section">{isAr ? 'داخل القسم تلقائياً' : 'Kategorisine Ekle'}</option>
                      <option value="end_of_sheet">{isAr ? 'نهاية الجدول' : 'Tablo Sonu'}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black text-slate-600 mb-1">
                      {isAr ? 'مكان المواصفات' : 'Özellik Yeri'}
                    </label>
                    <select
                      value={specsPlacement}
                      onChange={(e) => setSpecsPlacement(e.target.value as any)}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-[10px] font-bold text-slate-700"
                    >
                      <option value="both">{isAr ? 'الخامة + الاسم' : 'Materyal + Ad'}</option>
                      <option value="material_only">{isAr ? 'حقل الخامة فقط' : 'Sadece Materyal'}</option>
                      <option value="name_only">{isAr ? 'الاسم فقط' : 'Sadece Ad'}</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* 5. Multi-Image DropZone + Ctrl+V */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (e.dataTransfer.files) ingestFiles(e.dataTransfer.files);
                }}
                className={`border-2 border-dashed rounded-xl p-3 transition ${
                  isDragging
                    ? 'border-blue-500 bg-blue-50'
                    : 'border-slate-300 bg-white hover:border-blue-400'
                }`}
              >
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="text-center cursor-pointer py-1"
                >
                  <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 mx-auto mb-1.5 flex items-center justify-center text-base">
                    <i className="fas fa-cloud-arrow-up"></i>
                  </div>
                  <div className="text-xs font-black text-slate-800">
                    {isAr ? 'اسحب صور الأسعار هنا أو انقر للرفع' : 'Görselleri sürükleyin veya seçin'}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {isAr ? 'PNG / JPG / PDF / Excel • يدعم اللصق المباشر Ctrl+V' : 'PNG, JPG, PDF, Excel • Ctrl+V destekli'}
                  </div>
                </div>

                {attachedFiles.length > 0 && (
                  <div className="mt-2.5 pt-2.5 border-t border-slate-100 space-y-2">
                    <div className="flex items-center justify-between text-[10px] font-black text-slate-600">
                      <span>{isAr ? `الملفات المرفقة (${attachedFiles.length})` : `Dosyalar (${attachedFiles.length})`}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="text-blue-600 hover:underline cursor-pointer"
                        >
                          {isAr ? '+ المزيد' : '+ Ekle'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setAttachedFiles([])}
                          className="text-rose-600 hover:underline cursor-pointer"
                        >
                          {isAr ? 'مسح الكل' : 'Temizle'}
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {attachedFiles.map((f) => (
                        <div
                          key={f.id}
                          className="relative group rounded-lg border border-slate-200 bg-slate-50 overflow-hidden aspect-square flex flex-col items-center justify-center p-1"
                        >
                          {f.previewUrl ? (
                            <img
                              src={f.previewUrl}
                              alt={f.name}
                              className="w-full h-full object-cover rounded"
                             loading="lazy" decoding="async" width={400} height={400}/>
                          ) : (
                            <div className="text-center px-1">
                              <i className="fas fa-file-lines text-blue-600 text-lg mb-1"></i>
                              <div className="text-[9px] font-bold text-slate-700 truncate max-w-[65px]">{f.name}</div>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => setAttachedFiles((prev) => prev.filter((x) => x.id !== f.id))}
                            className="absolute top-1 end-1 w-5 h-5 rounded-full bg-slate-900/80 text-white text-[10px] flex items-center justify-center opacity-90 hover:bg-rose-600 cursor-pointer"
                            title={isAr ? 'إزالة' : 'Kaldır'}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* 6. Scope Selector */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setScope('all')}
                  className={`h-8 rounded-lg text-[10px] font-black border cursor-pointer transition ${
                    scope === 'all'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {isAr ? '📋 فحص شامل (الكل)' : '📋 Tümünü Tara'}
                </button>
                <button
                  type="button"
                  onClick={() => setScope('my_products_only')}
                  className={`h-8 rounded-lg text-[10px] font-black border cursor-pointer transition ${
                    scope === 'my_products_only'
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {isAr ? '🎯 منتجاتي فقط (سريع)' : '🎯 Sadece Ürünlerim'}
                </button>
              </div>

              {/* Safe cost toggle */}
              <label className="flex items-start gap-2 text-[10px] font-bold text-slate-600 bg-white p-2 rounded-xl border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={updateEffectiveCostIfLower}
                  onChange={(e) => setUpdateEffectiveCostIfLower(e.target.checked)}
                  className="mt-0.5 accent-blue-600"
                />
                <span>
                  {isAr
                    ? 'تحديث عمود التكلفة الفعالة تلقائياً إن كان السعر الجديد أقل (بدون لمس سعر البيع للزبون)'
                    : 'Daha düşükse genel maliyeti de güncelle (satış fiyatına dokunmaz)'}
                </span>
              </label>

              {/* 7. Action Buttons */}
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={handleRunOcrExtraction}
                  disabled={isAnalyzing || attachedFiles.length === 0}
                  className="w-full h-10 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white text-xs font-black flex items-center justify-center gap-2 shadow-sm cursor-pointer transition"
                >
                  <i className={`fas ${isAnalyzing ? 'fa-spinner fa-spin' : 'fa-bolt'}`}></i>
                  <span>
                    {isAnalyzing
                      ? isAr ? 'جاري قراءة الصور والمطابقة...' : 'Analiz Ediliyor...'
                      : isAr ? 'بدء الاستخراج والمطابقة الآلية' : 'Otomatik Çıkar & Eşleştir'}
                  </span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handlePublishSelected(true)}
                    disabled={stats.missing === 0}
                    className="h-9 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-40 text-white text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer transition"
                  >
                    <i className="fas fa-plus-circle text-[10px]"></i>
                    <span>{isAr ? `غير الموجود (${stats.missing})` : `Yeni (${stats.missing})`}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePublishSelected(false)}
                    disabled={stats.selectedCount === 0}
                    className="h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer transition"
                  >
                    <i className="fas fa-check-double text-[10px]"></i>
                    <span>{isAr ? `نشر (${stats.selectedCount})` : `Yayınla (${stats.selectedCount})`}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Main Wide Column: Extracted & Matched Results */}
            <div className="lg:col-span-8 xl:col-span-9 flex flex-col min-h-0 bg-white">
              {/* Results Header & Status Filter Bar */}
              <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white shrink-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs sm:text-sm font-black text-slate-900">
                    {isAr ? 'العناصر المستخرجة والمطابقة' : 'Çıkarılan ve Eşleştirilen Kalemler'}
                  </h3>
                  <span className="px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-mono text-[11px] font-black">
                    {stats.total} {isAr ? 'عنصر' : 'öğe'}
                  </span>
                </div>

                {stats.total > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all' as StatusFilter, label: isAr ? `الكل (${stats.total})` : `Tümü (${stats.total})`, activeCls: 'bg-slate-900 text-white border-slate-900', idleCls: 'bg-slate-50 text-slate-700 border-slate-200' },
                        { id: 'changed' as StatusFilter, label: isAr ? `🟠 تعديل سعر (${stats.changed})` : `🟠 Değişen (${stats.changed})`, activeCls: 'bg-amber-600 text-white border-amber-600', idleCls: 'bg-amber-50 text-amber-800 border-amber-200' },
                        { id: 'missing' as StatusFilter, label: isAr ? `🔵 غير موجود (${stats.missing})` : `🔵 Yeni (${stats.missing})`, activeCls: 'bg-blue-600 text-white border-blue-600', idleCls: 'bg-blue-50 text-blue-800 border-blue-200' },
                        { id: 'same' as StatusFilter, label: isAr ? `🟢 مطابق كما هو (${stats.same})` : `🟢 Aynı (${stats.same})`, activeCls: 'bg-emerald-600 text-white border-emerald-600', idleCls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setStatusFilter(tab.id)}
                        className={`h-7 px-2.5 rounded-lg border text-[11px] font-black cursor-pointer transition ${
                          statusFilter === tab.id ? tab.activeCls : tab.idleCls
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {summaryNote && (
                <div className="px-4 py-2 bg-blue-50/70 border-b border-blue-100 text-[11px] font-bold text-blue-900 flex items-center gap-2 shrink-0">
                  <i className="fas fa-circle-info text-blue-600"></i>
                  <span>{summaryNote}</span>
                </div>
              )}

              {/* Quick Bulk Selection Strip */}
              {stats.total > 0 && (
                <div className="px-4 py-1.5 bg-slate-50 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] shrink-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExtractedItems((prev) =>
                          prev.map((it) => ({ ...it, selected: classifyItem(it).status === 'changed' }))
                        )
                      }
                      className="text-amber-700 hover:underline font-black cursor-pointer"
                    >
                      {isAr ? 'تحديد المعدّل فقط' : 'Sadece Değişenleri Seç'}
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() =>
                        setExtractedItems((prev) =>
                          prev.map((it) => ({ ...it, selected: classifyItem(it).status === 'missing' }))
                        )
                      }
                      className="text-blue-700 hover:underline font-black cursor-pointer"
                    >
                      {isAr ? 'تحديد غير الموجود فقط' : 'Sadece Yenileri Seç'}
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setExtractedItems((prev) => prev.map((it) => ({ ...it, selected: true })))}
                      className="text-slate-700 hover:underline font-bold cursor-pointer"
                    >
                      {isAr ? 'تحديد الكل' : 'Tümünü Seç'}
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setExtractedItems((prev) => prev.map((it) => ({ ...it, selected: false })))}
                      className="text-slate-500 hover:underline font-bold cursor-pointer"
                    >
                      {isAr ? 'إلغاء التحديد' : 'Seçimi Temizle'}
                    </button>
                  </div>
                  <span className="font-mono font-bold text-slate-500">
                    {isAr ? `محدد للنشر: ${stats.selectedCount}` : `Seçili: ${stats.selectedCount}`}
                  </span>
                </div>
              )}

              {/* Results List */}
              <div className="flex-1 overflow-y-auto p-3.5 custom-scrollbar space-y-2.5">
                {isAnalyzing ? (
                  <div className="h-full flex flex-col items-center justify-center gap-3 text-slate-600">
                    <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center text-xl border border-blue-200">
                      <i className="fas fa-spinner fa-spin"></i>
                    </div>
                    <div className="text-sm font-black text-slate-800">
                      {isAr ? 'جاري قراءة صور المطبعة ومقارنة كل بند مع جدول الإكسل...' : 'Görseller okunuyor ve katalogla karşılaştırılıyor...'}
                    </div>
                    <p className="text-xs text-slate-400">
                      {isAr ? 'يتم تطبيق قواعد منع الخلط بين التقنيات والأوجه والسماكات تلقائياً' : 'Hassas eşleştirme kuralları uygulanıyor'}
                    </p>
                  </div>
                ) : filteredEnriched.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-slate-400 gap-2 text-center px-4">
                    <i className="fas fa-file-invoice-dollar text-4xl text-slate-200"></i>
                    <p className="text-sm font-bold text-slate-500">
                      {stats.total === 0
                        ? isAr
                          ? 'قم برفع أو لصق صورة القائمة (Ctrl+V) ثم اضغط على «بدء الاستخراج والمطابقة الآلية».'
                          : 'Fiyat listesi görseli yükleyip analizi başlatın.'
                        : isAr
                        ? 'لا توجد عناصر في هذا التصفية.'
                        : 'Bu filtrede öğe yok.'}
                    </p>
                  </div>
                ) : (
                  filteredEnriched.map(({ item, meta }) => {
                    const currencySymbol = item.currency === 'USD' ? '$' : '₺';
                    const cardTone =
                      meta.status === 'changed'
                        ? 'border-amber-300 bg-amber-50/35'
                        : meta.status === 'missing'
                        ? 'border-blue-300 bg-blue-50/30'
                        : 'border-emerald-200 bg-emerald-50/25';

                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl border p-3 transition ${cardTone} ${item.selected ? 'ring-1 ring-blue-400/70' : 'opacity-80'}`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          {/* Left: Checkbox + Status + Names */}
                          <div className="flex items-start gap-2.5 flex-1 min-w-[240px] text-start">
                            <input
                              type="checkbox"
                              checked={item.selected}
                              onChange={(e) =>
                                setExtractedItems((prev) =>
                                  prev.map((x) => (x.id === item.id ? { ...x, selected: e.target.checked } : x))
                                )
                              }
                              className="mt-1 w-4 h-4 accent-blue-600 cursor-pointer shrink-0"
                            />

                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {meta.status === 'changed' && (
                                  <span className="px-2 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-black">
                                    {meta.oldPrice === null
                                      ? isAr ? '🟠 سعر جديد لخانة فارغة' : '🟠 Yeni Fiyat'
                                      : isAr
                                      ? `🟠 تعديل سعر ${meta.deltaPct !== null ? `(${meta.deltaPct > 0 ? '+' : ''}${meta.deltaPct}%)` : ''}`
                                      : `🟠 Değişti (${meta.deltaPct ?? ''}%)`}
                                  </span>
                                )}
                                {meta.status === 'missing' && (
                                  <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white text-[10px] font-black">
                                    {isAr ? '🔵 غير موجود في الكتالوج' : '🔵 Katalogda Yok'}
                                  </span>
                                )}
                                {meta.status === 'same' && (
                                  <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-black">
                                    {isAr ? '🟢 مطابق كما هو' : '🟢 Aynı Fiyat'}
                                  </span>
                                )}

                                {item.sku && (
                                  <span className="font-mono text-[10px] font-black px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                                    {item.sku}
                                  </span>
                                )}
                                {item.ebat && (
                                  <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                                    {item.ebat}
                                  </span>
                                )}
                                {item.quantity && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                                    {item.quantity}
                                  </span>
                                )}
                                {item.sides && (
                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                    {item.sides}
                                  </span>
                                )}
                              </div>

                              <div className="text-xs font-black text-slate-900">{item.nameAr}</div>
                              {item.nameTr && item.nameTr !== item.nameAr && (
                                <div className="text-[11px] font-medium text-slate-500">{item.nameTr}</div>
                              )}
                              {item.material && (
                                <div className="text-[10px] text-slate-600 font-bold">
                                  <i className="fas fa-layer-group text-slate-400 me-1"></i>
                                  {item.material}
                                </div>
                              )}
                              {(item.matchReason || item.notes) && (
                                <div className="text-[10px] text-slate-500">
                                  {item.matchReason} {item.notes ? `• ${item.notes}` : ''}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Right: Price Comparison + Match Selector */}
                          <div className="flex flex-col items-end gap-2 shrink-0 min-w-[230px]">
                            <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5">
                              {meta.matchedRow && (
                                <div className="text-center px-1.5 border-e border-slate-200">
                                  <div className="text-[9px] font-bold text-slate-400">
                                    {isAr ? 'الحالي في الإكسل' : 'Mevcut'}
                                  </div>
                                  <div className="font-mono text-xs font-black text-slate-600" dir="ltr">
                                    {meta.oldPrice !== null ? `${meta.oldPrice} ${currencySymbol}` : '—'}
                                  </div>
                                </div>
                              )}

                              <div className="text-center">
                                <div className="text-[9px] font-bold text-blue-600">
                                  {isAr ? 'السعر من الصورة' : 'Yeni Fiyat'} ({getCostColumnOption(meta.colKey).shortCode})
                                </div>
                                <div className="flex items-center gap-1 mt-0.5" dir="ltr">
                                  <input
                                    type="number"
                                    step="any"
                                    value={item.price}
                                    onChange={(e) => {
                                      const val = Number(e.target.value);
                                      setExtractedItems((prev) =>
                                        prev.map((x) => (x.id === item.id ? { ...x, price: Number.isNaN(val) ? 0 : val } : x))
                                      );
                                    }}
                                    className="w-20 h-7 px-2 rounded-lg border border-blue-300 bg-blue-50/40 font-mono text-xs font-black text-slate-900 text-center focus:outline-none focus:border-blue-600"
                                  />
                                  <select
                                    value={item.currency}
                                    onChange={(e) =>
                                      setExtractedItems((prev) =>
                                        prev.map((x) =>
                                          x.id === item.id ? { ...x, currency: e.target.value as 'TRY' | 'USD' } : x
                                        )
                                      )
                                    }
                                    className="h-7 px-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-black"
                                  >
                                    <option value="TRY">₺</option>
                                    <option value="USD">$</option>
                                  </select>
                                </div>
                              </div>
                            </div>

                            {/* Match Override Selector */}
                            <select
                              value={item.matchedUid}
                              onChange={(e) => {
                                const nextUid = e.target.value;
                                setExtractedItems((prev) =>
                                  prev.map((x) => (x.id === item.id ? { ...x, matchedUid: nextUid, selected: true } : x))
                                );
                              }}
                              className="w-full max-w-[260px] h-7 px-2 rounded-lg border border-slate-200 bg-white text-[10px] font-bold text-slate-700 truncate"
                            >
                              <option value="">
                                {isAr ? '➕ غير موجود (إضافة كمنتج جديد)' : '➕ Yeni Ürün Olarak Ekle'}
                              </option>
                              {catalogRows.map((cr) => (
                                <option key={cr.uid} value={cr.uid}>
                                  [{cr.sku}] {cr.nameAr.slice(0, 42)} {cr.ebat ? `(${cr.ebat})` : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* Hidden shared file input */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.xlsx,.xls,.csv,.tsv"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) {
              ingestFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
      </div>
    </div>
  );
};

export default AdminInvoiceOcrModal;
