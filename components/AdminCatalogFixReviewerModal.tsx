import React, { useMemo, useState } from 'react';
import { Category, Lang, Product } from '../types';
import {
  buildFullCatalogAuditSummary,
  buildUnitConsistencyItems,
  FullCatalogAuditSummary,
  LongNameAuditItem,
  Sample5AuditItem,
  SemanticAccuracyAuditItem,
  SpacingAuditItem,
  UnitConsistencyAuditItem,
  UnitFormatStyle,
  USER_CONFIRMED_GLOSSARY_TERMS,
  VariantTranslationAuditItem,
} from '../utils/catalogFixSuggestions';
import { triggerActionPopup } from '../utils/actionPopup';
import { formatUnitsLtr, stripBidiMarks } from '../translations';
import { localizeAndProofreadBatch, LocalizableProductPayload } from '../utils/productLocalizationAI';
import { CATEGORIES } from '../constants';
import {
  getAllCuratedSubFolders,
  getProductSubFolderTitleAr,
} from '../utils/productFolderGrouping';
import {
  applyDynamicCategoriesToRuntime,
  CategoryOverrideEntry,
  loadLocalCategoryOverrides,
  loadLocalCustomCategories,
} from '../utils/categoryTreeSync';
import {
  saveCategoryOverridesToFirestore,
} from '../adminFirebaseService';

const FOLDER_SIDEBAR_MAX_CHARS = 33;

interface FolderAuditItem {
  key: string;
  id: string;
  isCurated: boolean;
  catIds: number[];
  catLabelsAr: string[];
  icon: string;
  currentTitleAr: string;
  currentTitleTr: string;
  rawTitles: string[];
  productCount: number;
  folderProducts: Product[];
  charLength: number;
  isLong: boolean;
}

export interface CatalogFixApplyPayload {
  spacingFixes?: Array<{
    productId: string;
    field: 'nameAr' | 'nameTr' | 'marketingBadges';
    after: string;
  }>;
  unitFixes?: Array<{
    productId: string;
    field: 'nameAr' | 'unitNote' | 'nameEn';
    after: string;
  }>;
  variantTranslations?: Array<{
    productId: string;
    variantId: string;
    variantSku: string;
    afterNameAr: string;
    afterNameEn: string;
  }>;
  sample5Enrichments?: Array<{
    productId: string;
    sku: string;
    nameEn?: string;
    descTr?: string;
    expandedDescTr?: string;
    descEn?: string;
    expandedDescEn?: string;
  }>;
  longNameUpdates?: Array<{
    productId: string;
    afterNameAr: string;
  }>;
}

export interface ReviewDecisionRecord {
  id: string;
  itemId: string;
  decision: 'approved' | 'rejected';
  categoryLabelAr: string;
  sku: string;
  productNameAr: string;
  fieldLabelAr: string;
  before: string;
  after: string;
  decidedAt: string;
}

const DECISIONS_STORAGE_KEY = 'alaa_catalog_reviewer_decisions_v1';

const loadSavedDecisions = (): ReviewDecisionRecord[] => {
  try {
    const raw = localStorage.getItem(DECISIONS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveDecisionsToStorage = (records: ReviewDecisionRecord[]) => {
  try {
    localStorage.setItem(DECISIONS_STORAGE_KEY, JSON.stringify(records.slice(0, 400)));
  } catch {}
};

interface AdminCatalogFixReviewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Lang;
  products: Product[];
  precomputedAudit?: FullCatalogAuditSummary;
  initialTab?: ReviewerTabKey;
  onApplyFixesToSheet: (payload: CatalogFixApplyPayload, summaryLabelAr: string) => void;
  onJumpToProductRow: (productId: string, colKey?: string) => void;
}

export type ReviewerTabKey =
  | 'guided'
  | 'semantic'
  | 'spacing'
  | 'variants'
  | 'units'
  | 'sample5'
  | 'missing'
  | 'long_names'
  | 'zero_price'
  | 'decisions';

interface UnifiedGuidedItem {
  id: string;
  kind: 'spacing' | 'semantic' | 'variant' | 'unit' | 'sample5' | 'long_name';
  categoryLabelAr: string;
  productId: string;
  sku: string;
  productNameAr: string;
  fieldLabelAr: string;
  whereAr: string;
  issueAr: string;
  before: string;
  after: string;
  extraEn?: string;
  referenceTr?: string;
  editable?: boolean;
  whyAr: string;
  colKey?: string;
  sameTermCount?: number;
  applyAllSameTerm?: (customAfter?: string, customEn?: string) => void;
  apply: (customAfter?: string, customEn?: string) => void;
}

interface PendingBatchConfirmation {
  titleAr: string;
  itemCount: number;
  productCount: number;
  breakdownLines: string[];
  payload: CatalogFixApplyPayload;
  recordsToLog: Array<Omit<ReviewDecisionRecord, 'id' | 'decidedAt'>>;
}

/**
 * Visually highlights double spaces, stray emojis, and redundant parentheses in "Before" text
 * so the store owner immediately sees the exact typo being fixed.
 */
export const renderHighlightedDiffBefore = (text: string, field?: string): React.ReactNode => {
  if (!text) return <span className="text-slate-400 italic">(فارغ)</span>;
  const parts = text.split(/(\s{2,}|[📁📂📌📎]|مع \(كبس غوفره\)|\(\s*serisi\s*\)|\bserisi\b|سلسلة)/gi);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (/^\s{2,}$/.test(part)) {
      return (
        <span
          key={idx}
          title="مسافة مزدوجة زائدة"
          className="inline-flex items-center px-1 mx-0.5 rounded bg-rose-200 text-rose-900 font-mono text-[10px] font-black border border-rose-300"
        >
          ␣×{part.length}
        </span>
      );
    }
    if (/^(\(\s*serisi\s*\)|serisi|سلسلة)$/i.test(part)) {
      return (
        <span
          key={idx}
          title="كلمة حشو سيتم حذفها نهائياً"
          className="inline-flex items-center px-1 mx-0.5 rounded bg-rose-200 text-rose-900 line-through font-black border border-rose-300"
        >
          {part}
        </span>
      );
    }
    if (field === 'marketingBadges' && /^[📁📂📌📎]$/.test(part)) {
      return (
        <span
          key={idx}
          title="رمز زائد سيتم حذفه"
          className="inline-flex items-center px-1 mx-0.5 rounded bg-rose-200 text-rose-900 line-through font-bold border border-rose-300"
        >
          {part}
        </span>
      );
    }
    if (part === 'مع (كبس غوفره)') {
      return (
        <span
          key={idx}
          title="أقواس زائدة سيتم تنظيفها"
          className="px-1 rounded bg-rose-200 text-rose-950 font-black border border-rose-300"
        >
          {part}
        </span>
      );
    }
    return <React.Fragment key={idx}>{formatUnitsLtr(part)}</React.Fragment>;
  });
};

const LATIN_UNIT_TOKEN_RE =
  /(\d+(?:[.,]\d+)?(?:\s*(?:mm|cm))?(?:\s*[xX×*\-–]\s*\d+(?:[.,]\d+)?)+(?:\s*\/\s*\d+(?:[.,]\d+)?(?:\s*[xX×*\-–]\s*\d+(?:[.,]\d+)?)+)*(?:\s*(?:cm|mm|DPI|dpi|gr|gsm|kg|px|pt|ml|lt|m2|m²|m)(?![a-zA-Z]))?|\d+(?:[.,]\d+)?\s*(?:cm|mm|DPI|dpi|gr|gsm|kg|px|pt|ml|lt|m2|m²)(?![a-zA-Z]))/g;

const HAS_LATIN_UNIT_RE =
  /\d+(?:[.,]\d+)?\s*(?:cm|mm|DPI|dpi|gr|gsm|kg|px|pt|ml|lt|m2|m²)(?![a-zA-Z])|\d+(?:[.,]\d+)?\s*[xX×]\s*\d+(?:[.,]\d+)?/;

/**
 * Renders Arabic text with every number/dimension + Latin unit wrapped in an explicit HTML5 <bdi dir="ltr">
 * so "سماكة 3 mm" ALWAYS reads visually as "سماكة" then "3 mm" (never flipped to "mm 3").
 */
const renderWithLtrUnits = (text: string): React.ReactNode => {
  const clean = stripBidiMarks(text || '');
  if (!clean) return clean;
  const parts = clean.split(LATIN_UNIT_TOKEN_RE);
  if (parts.length <= 1) return clean;
  return parts.map((part, idx) => {
    if (!part) return null;
    if (idx % 2 === 1) {
      return (
        <bdi key={idx} dir="ltr" className="inline-block font-extrabold">
          {part}
        </bdi>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
};

export const AdminCatalogFixReviewerModal: React.FC<AdminCatalogFixReviewerModalProps> = React.memo(({
  isOpen,
  onClose,
  lang,
  products,
  precomputedAudit,
  initialTab = 'guided',
  onApplyFixesToSheet,
  onJumpToProductRow,
}) => {
  const isAr = lang === 'ar';
  const [activeTab, setActiveTab] = useState<ReviewerTabKey>(initialTab);
  const [guidedIndex, setGuidedIndex] = useState<number>(0);
  const [variantSearch, setVariantSearch] = useState('');
  const [variantViewMode, setVariantViewMode] = useState<'grouped' | 'by_parent' | 'detailed'>('by_parent');
  const [unitSearch, setUnitSearch] = useState('');
  const [longNameSearch, setLongNameSearch] = useState('');
  const [showAllFolders, setShowAllFolders] = useState(false);
  const [folderDraftsAr, setFolderDraftsAr] = useState<Record<string, string>>({});
  const [expandedFolderKeys, setExpandedFolderKeys] = useState<Set<string>>(() => new Set());
  const [savingFolderKey, setSavingFolderKey] = useState<string | null>(null);
  const [folderAuditVersion, setFolderAuditVersion] = useState(0);
  const [selectedSpacingIds, setSelectedSpacingIds] = useState<Set<string>>(new Set());
  const [selectedUnitIds, setSelectedUnitIds] = useState<Set<string>>(new Set());
  const [selectedVariantIds, setSelectedVariantIds] = useState<Set<string>>(new Set());
  const [selectedSampleSkus, setSelectedSampleSkus] = useState<Set<string>>(new Set());
  const [decisionLog, setDecisionLog] = useState<ReviewDecisionRecord[]>(() => loadSavedDecisions());
  const [pendingBatchConfirm, setPendingBatchConfirm] = useState<PendingBatchConfirmation | null>(null);
  const [customDraftsAr, setCustomDraftsAr] = useState<Record<string, string>>({});
  const [customDraftsEn, setCustomDraftsEn] = useState<Record<string, string>>({});
  const [semanticSearch, setSemanticSearch] = useState('');
  const [unitStyle, setUnitStyle] = useState<UnitFormatStyle>('english');
  const [isAutoTranslatingAll, setIsAutoTranslatingAll] = useState(false);
  const [autoTranslateProgress, setAutoTranslateProgress] = useState<{ done: number; total: number } | null>(null);
  const [autoTranslateError, setAutoTranslateError] = useState<string | null>(null);
  const [autoTranslateSuccessMsg, setAutoTranslateSuccessMsg] = useState<string | null>(null);

  const missingEnTrProducts = useMemo(() => {
    const hasArabic = (val?: string) => /[\u0600-\u06FF]/.test(val || '');
    return products.filter((p) => {
      const nameEnMissing = !(p.nameEn || '').trim() || hasArabic(p.nameEn);
      const descTrMissing = !(p.descTr || '').trim() || hasArabic(p.descTr);
      const expandedTrMissing = !(p.expandedDescTr || '').trim() || hasArabic(p.expandedDescTr);
      const descEnMissing = !(p.descEn || '').trim() || hasArabic(p.descEn);
      const expandedEnMissing = !(p.expandedDescEn || '').trim() || hasArabic(p.expandedDescEn);
      return nameEnMissing || descTrMissing || expandedTrMissing || descEnMissing || expandedEnMissing;
    });
  }, [products]);

  // Reuse precomputedAudit passed from AdminProductsExcelSheet so buildFullCatalogAuditSummary runs ONCE instead of twice!
  const audit = useMemo(
    () => precomputedAudit ?? buildFullCatalogAuditSummary(products, unitStyle),
    [precomputedAudit, products, unitStyle]
  );

  // Dynamically recompute unit items when the user toggles between English (23x32x6 cm) and Arabic (23×32×6 سم) styles
  const activeUnitItems = useMemo(
    () => (unitStyle === 'english' && precomputedAudit ? precomputedAudit.unitItems : buildUnitConsistencyItems(products, unitStyle)),
    [precomputedAudit, products, unitStyle]
  );

  // Fast lookup for Parent Product structure so user never gets lost when reviewing parent products & their variants
  const productByIdMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const rejectedItemIds = useMemo(() => {
    const set = new Set<string>();
    for (const rec of decisionLog) {
      if (rec.decision === 'rejected') set.add(rec.itemId);
    }
    return set;
  }, [decisionLog]);

  // All Parent Products grouped with their current variants + any pending glossary suggestions (for 'by_parent' view)
  const parentProductsWithVariants = useMemo(() => {
    const q = variantSearch.trim().toLowerCase();
    const pendingByProdId = new Map<string, VariantTranslationAuditItem[]>();
    for (const v of audit.variantItems) {
      if (rejectedItemIds.has(v.id)) continue;
      const list = pendingByProdId.get(v.productId) || [];
      list.push(v);
      pendingByProdId.set(v.productId, list);
    }

    return products
      .filter((p) => Array.isArray(p.variants) && p.variants.length > 0)
      .map((p) => {
        const auditVars = pendingByProdId.get(p.id) || [];
        const auditByVarId = new Map(auditVars.map((av) => [av.variantId, av]));
        const pendingVars = auditVars.filter((av) => !av.alreadyApplied);
        return {
          product: p,
          sku: String(p.sku || p.id || ''),
          variants: p.variants || [],
          auditByVarId,
          pendingVars,
        };
      })
      .filter((entry) => {
        if (!q) return true;
        if (
          entry.sku.toLowerCase().includes(q) ||
          (entry.product.nameAr || '').toLowerCase().includes(q) ||
          (entry.product.nameTr || '').toLowerCase().includes(q)
        ) {
          return true;
        }
        return entry.variants.some(
          (v) =>
            (v.nameAr || '').toLowerCase().includes(q) ||
            (v.nameTr || '').toLowerCase().includes(q) ||
            (v.nameEn || '').toLowerCase().includes(q) ||
            (v.sku || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.pendingVars.length - a.pendingVars.length);
  }, [products, audit.variantItems, rejectedItemIds, variantSearch]);

  const recordDecisions = (entries: Array<Omit<ReviewDecisionRecord, 'id' | 'decidedAt'>>) => {
    const nowLabel = new Date().toLocaleTimeString(isAr ? 'ar-EG' : 'tr-TR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    setDecisionLog((prev) => {
      const nextEntries: ReviewDecisionRecord[] = entries.map((e, idx) => ({
        ...e,
        id: `dec-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        decidedAt: nowLabel,
      }));
      // Remove previous record for the same itemId so latest decision wins
      const incomingIds = new Set(entries.map((e) => e.itemId));
      const merged = [...nextEntries, ...prev.filter((p) => !incomingIds.has(p.itemId))];
      saveDecisionsToStorage(merged);
      return merged;
    });
    if (entries.length > 0 && entries.every((e) => e.decision === 'rejected')) {
      triggerActionPopup({
        id: Date.now(),
        category: 'info',
        title: isAr ? 'تم رفض الاقتراح وحفظه في سجل القرارات' : 'Öneri reddedildi',
        message: isAr
          ? `تم الإبقاء على القيمة الأصلية دون تعديل (${entries[0].sku}) — يمكنك التراجع في أي وقت من تبويب «سجل القرارات».`
          : `${entries[0].sku} için mevcut değer korundu.`,
        autoDismissMs: 2400,
      });
    }
  };

  const handleRestoreRejectedItem = (itemId: string) => {
    setDecisionLog((prev) => {
      const next = prev.filter((r) => !(r.itemId === itemId && r.decision === 'rejected'));
      saveDecisionsToStorage(next);
      return next;
    });
    triggerActionPopup({
      id: Date.now(),
      category: 'info',
      title: isAr ? 'تمت الإعادة إلى قائمة المراجعة' : 'İnceleme listesine geri alındı',
      message: isAr
        ? 'عاد الاقتراح الآن إلى قائمة المراجعة ويمكنك الموافقة عليه أو رفضه مجدداً.'
        : 'Öneri tekrar inceleme listesine eklendi.',
      autoDismissMs: 2200,
    });
  };

  const handleClearDecisionLog = () => {
    setDecisionLog([]);
    saveDecisionsToStorage([]);
  };

  // Active (non-rejected) lists
  const visibleSpacingItems = useMemo(
    () => audit.spacingItems.filter((i) => !rejectedItemIds.has(i.id)),
    [audit.spacingItems, rejectedItemIds]
  );

  const visibleUnitItems = useMemo(
    () => activeUnitItems.filter((i) => !rejectedItemIds.has(i.id)),
    [activeUnitItems, rejectedItemIds]
  );

  const visibleVariantItems = useMemo(
    () => audit.variantItems.filter((v) => !rejectedItemIds.has(v.id)),
    [audit.variantItems, rejectedItemIds]
  );

  const pendingVisibleVariantsCount = useMemo(
    () => visibleVariantItems.filter((v) => !v.alreadyApplied).length,
    [visibleVariantItems]
  );

  const visibleSample5Items = useMemo(
    () => audit.sample5Items.filter((s) => !rejectedItemIds.has(`sample5-${s.sku}`)),
    [audit.sample5Items, rejectedItemIds]
  );

  const visibleLongNameItems = useMemo(
    () => audit.longNameItems.filter((l) => !rejectedItemIds.has(`long-${l.productId}`)),
    [audit.longNameItems, rejectedItemIds]
  );

  const visibleSemanticItems = useMemo(
    () => (audit.semanticItems || []).filter((s) => !rejectedItemIds.has(s.id)),
    [audit.semanticItems, rejectedItemIds]
  );

  const filteredSemanticItems = useMemo(() => {
    const q = semanticSearch.trim().toLowerCase();
    if (!q) return visibleSemanticItems;
    return visibleSemanticItems.filter(
      (s) =>
        s.sku.toLowerCase().includes(q) ||
        s.beforeNameAr.toLowerCase().includes(q) ||
        s.referenceNameTr.toLowerCase().includes(q) ||
        s.badgeLabelAr.toLowerCase().includes(q)
    );
  }, [visibleSemanticItems, semanticSearch]);

  // Keep default selections aligned with visible pending items
  React.useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setGuidedIndex(0);
    setSelectedSpacingIds(new Set(visibleSpacingItems.map((i) => i.id)));
    setSelectedUnitIds(new Set());
    setSelectedVariantIds(new Set(visibleVariantItems.filter((v) => !v.alreadyApplied).map((v) => v.id)));
    setSelectedSampleSkus(
      new Set(
        visibleSample5Items
          .filter((s) => s.fields.some((f) => !f.alreadyMatches))
          .map((s) => s.sku)
      )
    );
  }, [isOpen, initialTab]);

  // Unified Step-by-Step Guided Queue (one clear item at a time with Previous/Next)
  const guidedItems = useMemo<UnifiedGuidedItem[]>(() => {
    const list: UnifiedGuidedItem[] = [];

    for (const sem of visibleSemanticItems) {
      list.push({
        id: sem.id,
        kind: 'semantic',
        categoryLabelAr: 'فحص المعنى والمعلومات',
        productId: sem.productId,
        sku: sem.sku,
        productNameAr: sem.beforeNameAr,
        fieldLabelAr: sem.badgeLabelAr,
        whereAr: 'عنوان المنتج الرئيسي في المتجر (البطاقة + صفحة المنتج + البحث)',
        issueAr: sem.issueAr,
        before: sem.beforeNameAr,
        after: sem.proposedNameAr,
        referenceTr: sem.referenceNameTr || undefined,
        editable: true,
        whyAr: sem.whyAr,
        colKey: 'nameAr',
        apply: (customAfter) => {
          const finalAfter = (customAfter ?? sem.proposedNameAr).trim();
          if (!finalAfter || finalAfter === sem.beforeNameAr) return;
          onApplyFixesToSheet(
            { longNameUpdates: [{ productId: sem.productId, afterNameAr: finalAfter }] },
            `تصحيح دقة اسم المنتج (${sem.sku})`
          );
          recordDecisions([
            {
              itemId: sem.id,
              decision: 'approved',
              categoryLabelAr: 'فحص المعنى والمعلومات',
              sku: sem.sku,
              productNameAr: sem.beforeNameAr,
              fieldLabelAr: sem.badgeLabelAr,
              before: sem.beforeNameAr,
              after: finalAfter,
            },
          ]);
        },
      });
    }

    for (const item of visibleSpacingItems) {
      list.push({
        id: item.id,
        kind: 'spacing',
        categoryLabelAr: 'أخطاء المسافات والرموز',
        productId: item.productId,
        sku: item.sku,
        productNameAr: item.productLabel,
        fieldLabelAr: item.fieldLabelAr,
        whereAr:
          item.field === 'marketingBadges'
            ? 'الشارة التسويقية الظاهرة فوق بطاقة المنتج في المتجر'
            : 'عنوان المنتج الرئيسي (يظهر في بطاقة المتجر + صفحة المنتج + نتائج جوجل)',
        issueAr: item.reasonAr,
        before: item.before,
        after: item.after,
        editable: true,
        whyAr: item.whyAr,
        colKey: item.field,
        apply: (customAfter) => {
          const finalAfter = (customAfter ?? item.after).trim();
          if (!finalAfter) return;
          onApplyFixesToSheet(
            { spacingFixes: [{ productId: item.productId, field: item.field, after: finalAfter }] },
            `تنظيف ${item.fieldLabelAr} للمنتج (${item.sku})`
          );
          recordDecisions([
            {
              itemId: item.id,
              decision: 'approved',
              categoryLabelAr: 'أخطاء المسافات والرموز',
              sku: item.sku,
              productNameAr: item.productLabel,
              fieldLabelAr: item.fieldLabelAr,
              before: item.before,
              after: finalAfter,
            },
          ]);
        },
      });
    }

    // Pre-group pending variants by their exact Turkish source label so repeated terms offer 1-click "Apply to All (N)"
    const pendingVariantsByTerm = new Map<string, VariantTranslationAuditItem[]>();
    for (const v of visibleVariantItems) {
      if (v.alreadyApplied) continue;
      const arr = pendingVariantsByTerm.get(v.beforeNameAr) || [];
      arr.push(v);
      pendingVariantsByTerm.set(v.beforeNameAr, arr);
    }

    for (const v of visibleVariantItems) {
      if (v.alreadyApplied) continue;
      const sameTermList = pendingVariantsByTerm.get(v.beforeNameAr) || [v];
      const isConcise = v.kind === 'concise_option';
      list.push({
        id: v.id,
        kind: 'variant',
        categoryLabelAr: isConcise ? 'تنظيف واختصار خيارات الأب' : 'المتغيرات (عربي + إنجليزي)',
        productId: v.productId,
        sku: `${v.parentSku} / ${v.variantSku}`,
        productNameAr: v.parentNameAr,
        fieldLabelAr: isConcise ? 'نص زر الخيار للزبون' : 'اسم المتغير (عربي + إنجليزي)',
        whereAr: 'أزرار الخيارات داخل صفحة منتج الأب (التي يختار منها الزبون الكمية أو المقاس قبل الإضافة للسلة) — لا يغيّر السعر أو الصورة',
        issueAr: isConcise
          ? `نص هذا الخيار طويل (${v.beforeNameAr.length} حرفاً) ويكرر اسم منتج الأب أو يحتوي وحدات غير موحّدة — اختصاره إلى (${v.afterNameAr.length} حرفاً) يجعله أسهل للقراءة على الجوال.`
          : `المتغير مكتوب حالياً بالتركية «${v.beforeNameAr}» ولا يحتوي على اسم عربي أو إنجليزي`,
        before: v.beforeNameAr,
        after: v.afterNameAr,
        extraEn: v.afterNameEn,
        referenceTr: v.variantNameTr || v.beforeNameAr,
        editable: true,
        whyAr: v.whyAr,
        colKey: 'nameAr',
        sameTermCount: sameTermList.length,
        applyAllSameTerm:
          sameTermList.length > 1
            ? (customAfter, customEn) => {
                const finalAr = stripBidiMarks((customAfter ?? v.afterNameAr).trim()) || stripBidiMarks(v.afterNameAr);
                const finalEn = stripBidiMarks((customEn ?? v.afterNameEn).trim()) || stripBidiMarks(v.afterNameEn);
                onApplyFixesToSheet(
                  {
                    variantTranslations: sameTermList.map((item) => ({
                      productId: item.productId,
                      variantId: item.variantId,
                      variantSku: item.variantSku,
                      afterNameAr: finalAr,
                      afterNameEn: finalEn,
                    })),
                  },
                  `تطبيق «${v.beforeNameAr}» ← «${finalAr}» على كل المنتجات (${sameTermList.length} متغير)`
                );
                recordDecisions(
                  sameTermList.map((item) => ({
                    itemId: item.id,
                    decision: 'approved',
                    categoryLabelAr: 'المتغيرات (عربي + إنجليزي)',
                    sku: item.variantSku,
                    productNameAr: item.parentNameAr,
                    fieldLabelAr: 'اسم المتغير',
                    before: item.beforeNameAr,
                    after: `${finalAr} | ${finalEn}`,
                  }))
                );
              }
            : undefined,
        apply: (customAfter, customEn) => {
          const finalAr = stripBidiMarks((customAfter ?? v.afterNameAr).trim()) || stripBidiMarks(v.afterNameAr);
          const finalEn = stripBidiMarks((customEn ?? v.afterNameEn).trim()) || stripBidiMarks(v.afterNameEn);
          onApplyFixesToSheet(
            {
              variantTranslations: [
                {
                  productId: v.productId,
                  variantId: v.variantId,
                  variantSku: v.variantSku,
                  afterNameAr: finalAr,
                  afterNameEn: finalEn,
                },
              ],
            },
            `تعريب المتغير «${v.beforeNameAr}» ← «${finalAr}»`
          );
          recordDecisions([
            {
              itemId: v.id,
              decision: 'approved',
              categoryLabelAr: 'المتغيرات (عربي + إنجليزي)',
              sku: v.variantSku,
              productNameAr: v.parentNameAr,
              fieldLabelAr: 'اسم المتغير',
              before: v.beforeNameAr,
              after: `${finalAr} | ${finalEn}`,
            },
          ]);
        },
      });
    }

    for (const s of visibleSample5Items) {
      const pendingFields = s.fields.filter((f) => !f.alreadyMatches && f.field !== 'nameEn');
      if (pendingFields.length === 0) continue;
      const allFieldsEmpty = pendingFields.every((f) => !f.before);
      list.push({
        id: `sample5-${s.sku}`,
        kind: 'sample5',
        categoryLabelAr: 'الترجمة التركية الجاهزة',
        productId: s.productId,
        sku: s.sku,
        productNameAr: s.nameAr,
        fieldLabelAr: pendingFields.map((f) => f.labelAr).join(' + '),
        whereAr: 'صفحة هذا المنتج عند تصفح الزبون للمتجر باللغة التركية (الوصف القصير والموسّع)',
        issueAr: allFieldsEmpty
          ? `حقول الوصف التركي فارغة (${pendingFields.length} حقل جاهز للمراجعة)`
          : `صياغة مقترحة لتحسين الوصف التركي (${pendingFields.length} حقل جاهز للمراجعة)`,
        before: pendingFields.map((f) => `${f.labelAr}: ${f.before || '(فارغ)'}`).join('\n'),
        after: pendingFields.map((f) => `${f.labelAr}: ${f.after}`).join('\n'),
        editable: false,
        whyAr: s.whyAr,
        colKey: 'nameTr',
        apply: () => {
          const patch: { productId: string; sku: string; nameEn?: string; descTr?: string; expandedDescTr?: string } = {
            productId: s.productId,
            sku: s.sku,
          };
          for (const f of pendingFields) patch[f.field] = f.after;
          onApplyFixesToSheet({ sample5Enrichments: [patch] }, `تطبيق الوصف التركي للمنتج (${s.sku})`);
          recordDecisions([
            {
              itemId: `sample5-${s.sku}`,
              decision: 'approved',
              categoryLabelAr: 'الترجمة التركية الجاهزة',
              sku: s.sku,
              productNameAr: s.nameAr,
              fieldLabelAr: pendingFields.map((f) => f.labelAr).join(' + '),
              before: pendingFields.map((f) => f.before || '(فارغ)').join(' | '),
              after: pendingFields.map((f) => f.after).join(' | '),
            },
          ]);
        },
      });
    }

    // Keep optional unit notation tweaks strictly in the dedicated "وحدات القياس" tab
    // so Step-by-Step Guided Review stays focused on real errors, semantic accuracy, untranslated variants, and curated translations.

    for (const l of visibleLongNameItems) {
      if (!l.hasShorterProposal) continue;
      list.push({
        id: `long-${l.productId}`,
        kind: 'long_name',
        categoryLabelAr: 'الأسماء الطويلة',
        productId: l.productId,
        sku: l.sku,
        productNameAr: l.beforeNameAr,
        fieldLabelAr: 'الاسم العربي',
        whereAr: 'اسم المنتج الرئيسي (على بطاقة المتجر + صفحة المنتج) — ليظهر بوضوح كامل بدون انقطاع على شاشة الجوال',
        issueAr: `الاسم طويل (${l.charLength} حرفاً — أكثر من 75 حرفاً)`,
        before: l.beforeNameAr,
        after: l.proposedNameAr,
        editable: true,
        whyAr: l.whyAr,
        colKey: 'nameAr',
        apply: (customAfter) => {
          const finalAfter = (customAfter ?? l.proposedNameAr).trim() || l.proposedNameAr;
          onApplyFixesToSheet(
            { longNameUpdates: [{ productId: l.productId, afterNameAr: finalAfter }] },
            `اختصار اسم المنتج (${l.sku})`
          );
          recordDecisions([
            {
              itemId: `long-${l.productId}`,
              decision: 'approved',
              categoryLabelAr: 'الأسماء الطويلة',
              sku: l.sku,
              productNameAr: l.beforeNameAr,
              fieldLabelAr: 'الاسم العربي',
              before: l.beforeNameAr,
              after: finalAfter,
            },
          ]);
        },
      });
    }

    return list;
  }, [visibleSemanticItems, visibleSpacingItems, visibleVariantItems, visibleSample5Items, visibleLongNameItems]);

  const safeGuidedIndex = guidedItems.length === 0 ? 0 : Math.min(guidedIndex, guidedItems.length - 1);
  const currentGuidedItem = guidedItems[safeGuidedIndex] || null;

  const filteredVariants = useMemo(() => {
    const q = variantSearch.trim().toLowerCase();
    if (!q) return visibleVariantItems;
    return visibleVariantItems.filter(
      (v) =>
        v.parentNameAr.toLowerCase().includes(q) ||
        v.parentSku.toLowerCase().includes(q) ||
        v.beforeNameAr.toLowerCase().includes(q) ||
        v.afterNameAr.toLowerCase().includes(q) ||
        v.afterNameEn.toLowerCase().includes(q)
    );
  }, [visibleVariantItems, variantSearch]);

  const filteredUnits = useMemo(() => {
    const q = unitSearch.trim().toLowerCase();
    if (!q) return visibleUnitItems;
    return visibleUnitItems.filter(
      (u) =>
        u.productLabel.toLowerCase().includes(q) ||
        u.sku.toLowerCase().includes(q) ||
        u.before.toLowerCase().includes(q) ||
        u.after.toLowerCase().includes(q)
    );
  }, [visibleUnitItems, unitSearch]);

  const filteredLongNames = useMemo(() => {
    const q = longNameSearch.trim().toLowerCase();
    if (!q) return visibleLongNameItems;
    return visibleLongNameItems.filter(
      (i) =>
        i.beforeNameAr.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        i.catNameAr.toLowerCase().includes(q)
    );
  }, [visibleLongNameItems, longNameSearch]);

  const allFolderAuditItems = useMemo<FolderAuditItem[]>(() => {
    // Depend on folderAuditVersion so live renames refresh immediately from runtime overrides
    void folderAuditVersion;
    const catNameMap = new Map<number, string>();
    for (const c of CATEGORIES) {
      catNameMap.set(Number(c.id), c.nameAr || c.nameTr || `#${c.id}`);
    }

    const curatedFolders = getAllCuratedSubFolders();
    const curatedProductsMap = new Map<string, Product[]>();
    const customFoldersMap = new Map<
      string,
      {
        catId: number;
        titleAr: string;
        titleTr: string;
        rawTitles: Set<string>;
        folderProducts: Product[];
      }
    >();

    const localOverrides = loadLocalCategoryOverrides();

    for (const p of products) {
      const catId = Number(p.catId) || 0;
      const effectiveTitle = getProductSubFolderTitleAr(p);
      if (!effectiveTitle) continue;

      const matchedCurated = curatedFolders.find(
        (cf) => cf.catIds.includes(catId) && cf.titleAr === effectiveTitle
      );
      if (matchedCurated) {
        const list = curatedProductsMap.get(matchedCurated.id) || [];
        list.push(p);
        curatedProductsMap.set(matchedCurated.id, list);
        continue;
      }

      const key = `custom::${catId}::${effectiveTitle}`;
      let entry = customFoldersMap.get(key);
      if (!entry) {
        entry = {
          catId,
          titleAr: effectiveTitle,
          titleTr: effectiveTitle,
          rawTitles: new Set<string>(),
          folderProducts: [],
        };
        customFoldersMap.set(key, entry);
      }
      entry.folderProducts.push(p);

      const rawSubCat = String(p.subCatName || '').trim();
      if (rawSubCat.includes('>')) {
        const primarySeg = rawSubCat.split(/\s*[,،]\s*/)[0] || '';
        const parts = primarySeg.split('>').map((s) => s.trim()).filter(Boolean);
        if (parts.length >= 2) {
          const leaf = parts[parts.length - 1];
          if (leaf) {
            entry.rawTitles.add(leaf);
            const ovr = localOverrides[catId]?.folderOverrides?.[`custom::${leaf}`];
            if (ovr?.titleTr && ovr.titleTr.trim()) {
              entry.titleTr = ovr.titleTr.trim();
            }
          }
        }
      }
    }

    const items: FolderAuditItem[] = [];

    for (const cf of curatedFolders) {
      const titleAr = (cf.titleAr || '').trim();
      const matchedList = curatedProductsMap.get(cf.id) || [];
      items.push({
        key: `curated::${cf.id}`,
        id: cf.id,
        isCurated: true,
        catIds: cf.catIds,
        catLabelsAr: cf.catIds.map((id) => catNameMap.get(id) || `#${id}`),
        icon: cf.icon || 'fa-layer-group',
        currentTitleAr: titleAr,
        currentTitleTr: (cf.titleTr || titleAr).trim(),
        rawTitles: [],
        productCount: matchedList.length,
        folderProducts: matchedList,
        charLength: titleAr.length,
        isLong: titleAr.length > FOLDER_SIDEBAR_MAX_CHARS,
      });
    }

    customFoldersMap.forEach((entry, key) => {
      const titleAr = entry.titleAr.trim();
      items.push({
        key,
        id: `custom::${titleAr}`,
        isCurated: false,
        catIds: entry.catId ? [entry.catId] : [],
        catLabelsAr: [catNameMap.get(entry.catId) || `#${entry.catId}`],
        icon: 'fa-layer-group',
        currentTitleAr: titleAr,
        currentTitleTr: (entry.titleTr || titleAr).trim(),
        rawTitles: Array.from(entry.rawTitles),
        productCount: entry.folderProducts.length,
        folderProducts: entry.folderProducts,
        charLength: titleAr.length,
        isLong: titleAr.length > FOLDER_SIDEBAR_MAX_CHARS,
      });
    });

    items.sort((a, b) => {
      if (a.isLong !== b.isLong) return a.isLong ? -1 : 1;
      if (b.charLength !== a.charLength) return b.charLength - a.charLength;
      return a.currentTitleAr.localeCompare(b.currentTitleAr, 'ar');
    });

    return items;
  }, [products, folderAuditVersion]);

  const longFolderItems = useMemo(
    () => allFolderAuditItems.filter((f) => f.isLong),
    [allFolderAuditItems]
  );

  const visibleFolderItems = useMemo(() => {
    const base = showAllFolders ? allFolderAuditItems : longFolderItems;
    const q = longNameSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (f) =>
        f.currentTitleAr.toLowerCase().includes(q) ||
        f.currentTitleTr.toLowerCase().includes(q) ||
        f.catLabelsAr.some((c) => c.toLowerCase().includes(q))
    );
  }, [showAllFolders, allFolderAuditItems, longFolderItems, longNameSearch]);

  const handleSaveFolderTitle = async (item: FolderAuditItem) => {
    const cleanAr = (folderDraftsAr[item.key] ?? item.currentTitleAr).trim();
    if (!cleanAr || cleanAr === item.currentTitleAr) return;
    if (item.catIds.length === 0) return;

    setSavingFolderKey(item.key);
    try {
      // Use already-synced local overrides immediately (no blocking getDoc round-trip before saving)
      const baseOverrides: Record<number, CategoryOverrideEntry> = { ...loadLocalCategoryOverrides() };
      const baseCustom: Category[] = loadLocalCustomCategories();

      const nextOverrides: Record<number, CategoryOverrideEntry> = { ...baseOverrides };
      const cleanTr = item.currentTitleTr || cleanAr;

      for (const catId of item.catIds) {
        const prevCatEntry = nextOverrides[catId] || {};
        const prevFolderOverrides = { ...(prevCatEntry.folderOverrides || {}) };

        if (item.isCurated) {
          prevFolderOverrides[item.id] = {
            ...(prevFolderOverrides[item.id] || {}),
            titleAr: cleanAr,
            titleTr: cleanTr,
          };
        } else {
          const keysToUpdate = new Set<string>([item.currentTitleAr, ...item.rawTitles]);
          keysToUpdate.forEach((rawTitle) => {
            const trimmedRaw = rawTitle.trim();
            if (!trimmedRaw || trimmedRaw === cleanAr) return;
            const overrideKey = `custom::${trimmedRaw}`;
            prevFolderOverrides[overrideKey] = {
              ...(prevFolderOverrides[overrideKey] || {}),
              titleAr: cleanAr,
              titleTr: cleanTr,
            };
          });
          if (prevFolderOverrides[`custom::${cleanAr}`]) {
            delete prevFolderOverrides[`custom::${cleanAr}`];
          }
        }

        nextOverrides[catId] = {
          ...prevCatEntry,
          folderOverrides: prevFolderOverrides,
        };
      }

      // Apply instantly to runtime & clear draft so the user immediately sees the saved folder name
      applyDynamicCategoriesToRuntime(nextOverrides, baseCustom);
      setFolderDraftsAr((prev) => {
        const next = { ...prev };
        delete next[item.key];
        return next;
      });
      setFolderAuditVersion((v) => v + 1);

      const newRec: ReviewDecisionRecord = {
        id: `folder-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        itemId: item.key,
        decision: 'approved',
        categoryLabelAr: 'أسماء المجلدات الطويلة',
        sku: item.catLabelsAr.join('، '),
        productNameAr: item.currentTitleAr,
        fieldLabelAr: 'اسم المجلد الفرعي',
        before: item.currentTitleAr,
        after: cleanAr,
        decidedAt: new Date().toISOString(),
      };
      setDecisionLog((prev) => {
        const next = [newRec, ...prev];
        saveDecisionsToStorage(next);
        return next;
      });

      const persistPromise = saveCategoryOverridesToFirestore(nextOverrides, baseCustom);
      const result = await Promise.race<'done' | 'timeout'>([
        persistPromise.then(() => 'done' as const),
        new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 4500)),
      ]);

      if (result === 'timeout') {
        // Keep syncing in the background without trapping the button in a spinner
        persistPromise.catch((bgErr: any) => {
          triggerActionPopup({
            id: Date.now(),
            category: 'error',
            title: isAr ? 'تنبيه مزامنة السحابة' : 'Senkronizasyon uyarısı',
            message:
              bgErr?.message ||
              (isAr
                ? 'تم حفظ الاسم محلياً لكن تأخرت المزامنة مع السيرفر.'
                : 'Yerel olarak kaydedildi, bulut eşitlemesi gecikti.'),
            autoDismissMs: 3600,
          });
        });
        triggerActionPopup({
          id: Date.now(),
          category: 'success',
          title: isAr ? 'تم حفظ اسم المجلد فوراً' : 'Klasör adı kaydedildi',
          message: isAr
            ? `تم تطبيق الاسم «${cleanAr}» مباشرة وجاري استكمال المزامنة السحابية في الخلفية.`
            : `«${cleanAr}» uygulandı, arka planda eşitleniyor.`,
          autoDismissMs: 2200,
        });
      } else {
        triggerActionPopup({
          id: Date.now(),
          category: 'success',
          title: isAr ? 'تم تحديث اسم المجلد' : 'Klasör adı güncellendi',
          message: isAr
            ? `تم تغيير اسم المجلد إلى «${cleanAr}» ومزامنته مباشرة مع القائمة الجانبية والمتجر.`
            : `Klasör adı «${cleanAr}» olarak güncellendi.`,
          autoDismissMs: 2000,
        });
      }
    } catch (err: any) {
      triggerActionPopup({
        id: Date.now(),
        category: 'error',
        title: isAr ? 'تعذر حفظ اسم المجلد' : 'Klasör adı kaydedilemedi',
        message:
          err?.message ||
          (isAr
            ? 'حدث خطأ أثناء حفظ الاسم الجديد في قاعدة البيانات. حاول مرة أخرى.'
            : 'Klasör adı kaydedilirken bir hata oluştu.'),
        autoDismissMs: 3600,
      });
    } finally {
      setSavingFolderKey(null);
    }
  };

  if (!isOpen) return null;

  const toggleSet = (setter: React.Dispatch<React.SetStateAction<Set<string>>>, id: string) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Single-item Approve / Reject handlers
  const handleRejectGeneric = (entry: Omit<ReviewDecisionRecord, 'id' | 'decidedAt' | 'decision'>) => {
    recordDecisions([{ ...entry, decision: 'rejected' }]);
  };

  const handleApplySpacingItem = (item: SpacingAuditItem) => {
    onApplyFixesToSheet(
      { spacingFixes: [{ productId: item.productId, field: item.field, after: item.after }] },
      `تنظيف ${item.fieldLabelAr} للمنتج (${item.sku})`
    );
    recordDecisions([
      {
        itemId: item.id,
        decision: 'approved',
        categoryLabelAr: 'أخطاء المسافات والرموز',
        sku: item.sku,
        productNameAr: item.productLabel,
        fieldLabelAr: item.fieldLabelAr,
        before: item.before,
        after: item.after,
      },
    ]);
  };

  const handleRequestBatchSpacing = () => {
    const chosen = visibleSpacingItems.filter((i) => selectedSpacingIds.has(i.id));
    if (chosen.length === 0) return;
    const prodIds = new Set(chosen.map((c) => c.productId));
    setPendingBatchConfirm({
      titleAr: `تأكيد تصحيح ${chosen.length} خطأ مسافات ورموز`,
      itemCount: chosen.length,
      productCount: prodIds.size,
      breakdownLines: chosen.slice(0, 6).map((c) => `• [${c.sku}] ${c.fieldLabelAr}: ${c.reasonAr}`),
      payload: {
        spacingFixes: chosen.map((i) => ({ productId: i.productId, field: i.field, after: i.after })),
      },
      recordsToLog: chosen.map((i) => ({
        itemId: i.id,
        decision: 'approved',
        categoryLabelAr: 'أخطاء المسافات والرموز',
        sku: i.sku,
        productNameAr: i.productLabel,
        fieldLabelAr: i.fieldLabelAr,
        before: i.before,
        after: i.after,
      })),
    });
  };

  const serisiSpacingItems = visibleSpacingItems.filter(
    (i) => i.field === 'nameTr' && /\bserisi\b/i.test(i.before)
  );

  const handleRequestCleanAllSerisi = () => {
    if (serisiSpacingItems.length === 0) return;
    const prodIds = new Set(serisiSpacingItems.map((c) => c.productId));
    setPendingBatchConfirm({
      titleAr: `تأكيد حذف كلمة «Serisi» من ${serisiSpacingItems.length} منتج`,
      itemCount: serisiSpacingItems.length,
      productCount: prodIds.size,
      breakdownLines: serisiSpacingItems
        .slice(0, 6)
        .map((c) => `• [${c.sku}] ${c.before} ← ${c.after}`),
      payload: {
        spacingFixes: serisiSpacingItems.map((i) => ({
          productId: i.productId,
          field: i.field,
          after: i.after,
        })),
      },
      recordsToLog: serisiSpacingItems.map((i) => ({
        itemId: i.id,
        decision: 'approved',
        categoryLabelAr: 'حذف كلمة Serisi',
        sku: i.sku,
        productNameAr: i.productLabel,
        fieldLabelAr: i.fieldLabelAr,
        before: i.before,
        after: i.after,
      })),
    });
  };

  const handleApplyUnitItem = (item: UnitConsistencyAuditItem) => {
    const finalAfter = stripBidiMarks((customDraftsAr[item.id] ?? item.after).trim()) || stripBidiMarks(item.after);
    onApplyFixesToSheet(
      { unitFixes: [{ productId: item.productId, field: item.field, after: finalAfter }] },
      `توحيد المقاس والوحدة للمنتج (${item.sku})`
    );
    recordDecisions([
      {
        itemId: item.id,
        decision: 'approved',
        categoryLabelAr: unitStyle === 'arabic' ? 'المقاسات والوحدات (عربي)' : 'المقاسات والوحدات (إنجليزي)',
        sku: item.sku,
        productNameAr: item.productLabel,
        fieldLabelAr: item.fieldLabelAr,
        before: item.before,
        after: finalAfter,
      },
    ]);
  };

  const handleRequestBatchUnits = () => {
    const chosen = visibleUnitItems.filter((i) => selectedUnitIds.has(i.id));
    if (chosen.length === 0) return;
    const prodIds = new Set(chosen.map((c) => c.productId));
    setPendingBatchConfirm({
      titleAr:
        unitStyle === 'arabic'
          ? `تأكيد توحيد المقاسات والوحدات بالنمط العربي (× / سم / مم / غرام) لـ ${chosen.length} حقل`
          : `تأكيد توحيد المقاسات والوحدات بالنمط المعتمد (23x32x6 cm و 700gr) لـ ${chosen.length} حقل`,
      itemCount: chosen.length,
      productCount: prodIds.size,
      breakdownLines: chosen.slice(0, 6).map((c) => `• [${c.sku}] ${c.fieldLabelAr}: ${c.issueAr}`),
      payload: {
        unitFixes: chosen.map((i) => ({
          productId: i.productId,
          field: i.field,
          after: stripBidiMarks((customDraftsAr[i.id] ?? i.after).trim()) || stripBidiMarks(i.after),
        })),
      },
      recordsToLog: chosen.map((i) => ({
        itemId: i.id,
        decision: 'approved',
        categoryLabelAr: unitStyle === 'arabic' ? 'المقاسات والوحدات (عربي)' : 'المقاسات والوحدات (إنجليزي)',
        sku: i.sku,
        productNameAr: i.productLabel,
        fieldLabelAr: i.fieldLabelAr,
        before: i.before,
        after: stripBidiMarks((customDraftsAr[i.id] ?? i.after).trim()) || stripBidiMarks(i.after),
      })),
    });
  };

  const handleApplyVariantItem = (item: VariantTranslationAuditItem) => {
    onApplyFixesToSheet(
      {
        variantTranslations: [
          {
            productId: item.productId,
            variantId: item.variantId,
            variantSku: item.variantSku,
            afterNameAr: item.afterNameAr,
            afterNameEn: item.afterNameEn,
          },
        ],
      },
      `تعريب المتغير «${item.beforeNameAr}» ← «${item.afterNameAr}»`
    );
    recordDecisions([
      {
        itemId: item.id,
        decision: 'approved',
        categoryLabelAr: 'المتغيرات (عربي + إنجليزي)',
        sku: item.variantSku,
        productNameAr: item.parentNameAr,
        fieldLabelAr: 'اسم المتغير',
        before: item.beforeNameAr,
        after: `${item.afterNameAr} | ${item.afterNameEn}`,
      },
    ]);
  };

  const handleRequestBatchVariants = () => {
    const chosen = visibleVariantItems.filter((v) => selectedVariantIds.has(v.id) && !v.alreadyApplied);
    if (chosen.length === 0) return;
    const prodIds = new Set(chosen.map((c) => c.productId));
    setPendingBatchConfirm({
      titleAr: `تأكيد تعريب وترجمة ${chosen.length} متغير فني`,
      itemCount: chosen.length,
      productCount: prodIds.size,
      breakdownLines: [
        `• سيتم تحديث الاسم العربي حسب قاموسك المعتمد وإضافة الترجمة الإنجليزية لـ ${chosen.length} متغير ضمن ${prodIds.size} منتج.`,
        ...chosen.slice(0, 4).map((c) => `• [${c.parentSku}] «${c.beforeNameAr}» ← «${c.afterNameAr}» (${c.afterNameEn})`),
      ],
      payload: {
        variantTranslations: chosen.map((v) => ({
          productId: v.productId,
          variantId: v.variantId,
          variantSku: v.variantSku,
          afterNameAr: v.afterNameAr,
          afterNameEn: v.afterNameEn,
        })),
      },
      recordsToLog: chosen.map((v) => ({
        itemId: v.id,
        decision: 'approved',
        categoryLabelAr: 'المتغيرات (عربي + إنجليزي)',
        sku: v.variantSku,
        productNameAr: v.parentNameAr,
        fieldLabelAr: 'اسم المتغير',
        before: v.beforeNameAr,
        after: `${v.afterNameAr} | ${v.afterNameEn}`,
      })),
    });
  };

  const handleApplySampleItem = (item: Sample5AuditItem) => {
    const patch: { productId: string; sku: string; nameEn?: string; descTr?: string; expandedDescTr?: string } = {
      productId: item.productId,
      sku: item.sku,
    };
    for (const f of item.fields) patch[f.field] = f.after;
    onApplyFixesToSheet({ sample5Enrichments: [patch] }, `تطبيق ترجمة المنتج التجريبي (${item.sku})`);
    recordDecisions([
      {
        itemId: `sample5-${item.sku}`,
        decision: 'approved',
        categoryLabelAr: 'عينة الترجمة',
        sku: item.sku,
        productNameAr: item.nameAr,
        fieldLabelAr: item.fields.map((f) => f.labelAr).join(' + '),
        before: '(فارغ)',
        after: item.fields.map((f) => f.after).join(' | '),
      },
    ]);
  };

  const handleAutoTranslateCatalogEnTr = async () => {
    if (isAutoTranslatingAll) return;
    const targets = missingEnTrProducts;
    if (targets.length === 0) {
      setAutoTranslateSuccessMsg(
        isAr
          ? 'جميع منتجات الكتالوج تحتوي بالفعل على الاسم الإنجليزي والأوصاف التركية والإنجليزية كاملة ✓'
          : 'Tüm ürünlerin Türkçe ve İngilizce içerikleri zaten eksiksiz ✓'
      );
      return;
    }
    setIsAutoTranslatingAll(true);
    setAutoTranslateError(null);
    setAutoTranslateSuccessMsg(null);
    setAutoTranslateProgress({ done: 0, total: targets.length });

    try {
      const payloads: LocalizableProductPayload[] = targets.map((p) => ({
        key: String(p.id),
        nameAr: p.nameAr || '',
        nameTr: p.nameTr || '',
        nameEn: p.nameEn || '',
        descAr: p.descAr || '',
        descTr: p.descTr || '',
        descEn: p.descEn || '',
        expandedDescAr: p.expandedDescAr || '',
        expandedDescTr: p.expandedDescTr || '',
        expandedDescEn: p.expandedDescEn || '',
        material: p.material || '',
        subCatName: p.subCatName || '',
      }));

      const resultMap = await localizeAndProofreadBatch(payloads, (done, total) => {
        setAutoTranslateProgress({ done, total });
      });

      const enrichments: NonNullable<CatalogFixApplyPayload['sample5Enrichments']> = [];
      for (const p of targets) {
        const res = resultMap.get(String(p.id));
        if (!res) continue;
        const cleanNameEn = res.nameEn ? stripBidiMarks(res.nameEn).trim() : '';
        const cleanDescTr = res.descTr ? stripBidiMarks(res.descTr).trim() : '';
        const cleanExpandedDescTr = res.expandedDescTr ? stripBidiMarks(res.expandedDescTr).trim() : '';
        const cleanDescEn = res.descEn ? stripBidiMarks(res.descEn).trim() : '';
        const cleanExpandedDescEn = res.expandedDescEn ? stripBidiMarks(res.expandedDescEn).trim() : '';
        if (cleanNameEn || cleanDescTr || cleanExpandedDescTr || cleanDescEn || cleanExpandedDescEn) {
          enrichments.push({
            productId: p.id,
            sku: String(p.sku || p.id || ''),
            ...(cleanNameEn ? { nameEn: cleanNameEn } : {}),
            ...(cleanDescTr ? { descTr: cleanDescTr } : {}),
            ...(cleanExpandedDescTr ? { expandedDescTr: cleanExpandedDescTr } : {}),
            ...(cleanDescEn ? { descEn: cleanDescEn } : {}),
            ...(cleanExpandedDescEn ? { expandedDescEn: cleanExpandedDescEn } : {}),
          });
        }
      }

      if (enrichments.length === 0) {
        setAutoTranslateError(
          isAr ? 'لم يتم إرجاع حقول ترجمة جديدة من الخادم.' : 'Sunucudan yeni çeviri alanı dönmedi.'
        );
        return;
      }

      onApplyFixesToSheet(
        { sample5Enrichments: enrichments },
        isAr
          ? `توليد وتعبئة الإنجليزية والتركية تلقائياً لـ ${enrichments.length} منتج`
          : `${enrichments.length} ürün için EN/TR otomatik çeviri uygulandı`
      );

      recordDecisions(
        enrichments.slice(0, 60).map((item) => ({
          itemId: `auto-tr-en-${item.productId}`,
          decision: 'approved',
          categoryLabelAr: 'ترجمة تلقائية شاملة (EN + TR)',
          sku: item.sku,
          productNameAr: item.nameEn || item.sku,
          fieldLabelAr: 'الاسم والوصف التركي والإنجليزي',
          before: '(ناقص)',
          after: item.nameEn || item.descTr || item.descEn || 'مكتمل',
        }))
      );

      const doneMsg = isAr
        ? `تم توليد وتعبئة الترجمة التركية والإنجليزية لـ ${enrichments.length} منتج في الجدول مع الحفاظ التام على الأسعار والمقاسات. اضغط «حفظ التعديلات» لاعتمادها في المتجر.`
        : `${enrichments.length} ürün için Türkçe ve İngilizce çeviriler tabloya uygulandı. Mağazada yayınlamak için «Değişiklikleri Kaydet»e basın.`;
      setAutoTranslateSuccessMsg(doneMsg);
      triggerActionPopup({
        id: Date.now(),
        category: 'success',
        title: isAr ? 'اكتملت الترجمة التلقائية للكتالوج ✓' : 'Otomatik Katalog Çevirisi Tamamlandı ✓',
        message: doneMsg,
        autoDismissMs: 5000,
      });
    } catch (err: any) {
      setAutoTranslateError(
        err?.message || (isAr ? 'تعذر إتمام الترجمة التلقائية للكتالوج.' : 'Otomatik çeviri tamamlanamadı.')
      );
    } finally {
      setIsAutoTranslatingAll(false);
    }
  };

  const handleRequestBatchSample5 = () => {
    const chosen = visibleSample5Items.filter((s) => selectedSampleSkus.has(s.sku));
    if (chosen.length === 0) return;
    setPendingBatchConfirm({
      titleAr: `تأكيد تطبيق ترجمات عينة الـ ${chosen.length} منتجات`,
      itemCount: chosen.reduce((acc, s) => acc + s.fields.length, 0),
      productCount: chosen.length,
      breakdownLines: chosen.map((s) => `• [${s.sku}] ${s.nameAr} (${s.fields.map((f) => f.labelAr).join('، ')})`),
      payload: {
        sample5Enrichments: chosen.map((item) => {
          const patch: {
            productId: string;
            sku: string;
            nameEn?: string;
            descTr?: string;
            expandedDescTr?: string;
            descEn?: string;
            expandedDescEn?: string;
          } = {
            productId: item.productId,
            sku: item.sku,
          };
          for (const f of item.fields) patch[f.field] = f.after;
          return patch;
        }),
      },
      recordsToLog: chosen.map((s) => ({
        itemId: `sample5-${s.sku}`,
        decision: 'approved',
        categoryLabelAr: 'عينة الترجمة',
        sku: s.sku,
        productNameAr: s.nameAr,
        fieldLabelAr: s.fields.map((f) => f.labelAr).join(' + '),
        before: '(فارغ)',
        after: s.fields.map((f) => f.after).join(' | '),
      })),
    });
  };

  const handleApplyLongNameItem = (item: LongNameAuditItem, customAfter?: string) => {
    const finalAfter = (customAfter ?? item.proposedNameAr).trim();
    if (!finalAfter) return;
    onApplyFixesToSheet(
      { longNameUpdates: [{ productId: item.productId, afterNameAr: finalAfter }] },
      `اختصار اسم المنتج (${item.sku})`
    );
    recordDecisions([
      {
        itemId: `long-${item.productId}`,
        decision: 'approved',
        categoryLabelAr: 'الأسماء الطويلة',
        sku: item.sku,
        productNameAr: item.beforeNameAr,
        fieldLabelAr: 'الاسم العربي',
        before: item.beforeNameAr,
        after: finalAfter,
      },
    ]);
  };

  const handleApplySemanticItem = (item: SemanticAccuracyAuditItem, customAfter?: string) => {
    const finalAfter = (customAfter ?? item.proposedNameAr).trim();
    if (!finalAfter || finalAfter === item.beforeNameAr) return;
    onApplyFixesToSheet(
      { longNameUpdates: [{ productId: item.productId, afterNameAr: finalAfter }] },
      `تصحيح دقة اسم المنتج (${item.sku})`
    );
    recordDecisions([
      {
        itemId: item.id,
        decision: 'approved',
        categoryLabelAr: 'فحص المعنى والمعلومات',
        sku: item.sku,
        productNameAr: item.beforeNameAr,
        fieldLabelAr: item.badgeLabelAr,
        before: item.beforeNameAr,
        after: finalAfter,
      },
    ]);
  };

  const handleRequestBatchSemanticAutoFixes = () => {
    const chosen = filteredSemanticItems.filter((s) => {
      const val = (customDraftsAr[s.id] ?? s.proposedNameAr).trim();
      return val && val !== s.beforeNameAr;
    });
    if (chosen.length === 0) return;
    setPendingBatchConfirm({
      titleAr: `تأكيد تصحيح المعنى والمقاسات لـ ${chosen.length} منتج`,
      itemCount: chosen.length,
      productCount: new Set(chosen.map((c) => c.productId)).size,
      breakdownLines: chosen.slice(0, 6).map((c) => {
        const afterVal = (customDraftsAr[c.id] ?? c.proposedNameAr).trim();
        return `• [${c.sku}] (${c.badgeLabelAr}): «${afterVal}»`;
      }),
      payload: {
        longNameUpdates: chosen.map((c) => ({
          productId: c.productId,
          afterNameAr: (customDraftsAr[c.id] ?? c.proposedNameAr).trim(),
        })),
      },
      recordsToLog: chosen.map((c) => ({
        itemId: c.id,
        decision: 'approved',
        categoryLabelAr: 'فحص المعنى والمعلومات',
        sku: c.sku,
        productNameAr: c.beforeNameAr,
        fieldLabelAr: c.badgeLabelAr,
        before: c.beforeNameAr,
        after: (customDraftsAr[c.id] ?? c.proposedNameAr).trim(),
      })),
    });
  };

  const confirmPendingBatch = () => {
    if (!pendingBatchConfirm) return;
    onApplyFixesToSheet(pendingBatchConfirm.payload, pendingBatchConfirm.titleAr);
    recordDecisions(pendingBatchConfirm.recordsToLog);
    setPendingBatchConfirm(null);
  };

  // Pending variants matching terms explicitly confirmed by the user (Solvent, UV, UV + Laminasyon, Tek Yön, Çift Yön, etc.)
  const confirmedPendingVariants = useMemo(
    () =>
      visibleVariantItems.filter(
        (v) => !v.alreadyApplied && USER_CONFIRMED_GLOSSARY_TERMS.has(v.beforeNameAr)
      ),
    [visibleVariantItems]
  );

  // Grouped unique variant terms with exact affected product names so the store owner knows WHICH products contain each option
  const groupedVariantTerms = useMemo(() => {
    const map = new Map<
      string,
      {
        term: string;
        afterNameAr: string;
        afterNameEn: string;
        isUserConfirmed: boolean;
        pendingItems: VariantTranslationAuditItem[];
        appliedCount: number;
        affectedProducts: Array<{ productId: string; parentSku: string; parentNameAr: string }>;
        seenProductIds: Set<string>;
      }
    >();
    for (const v of filteredVariants) {
      const existing = map.get(v.beforeNameAr);
      if (existing) {
        if (v.alreadyApplied) existing.appliedCount++;
        else existing.pendingItems.push(v);
        if (!existing.seenProductIds.has(v.productId)) {
          existing.seenProductIds.add(v.productId);
          existing.affectedProducts.push({
            productId: v.productId,
            parentSku: v.parentSku,
            parentNameAr: v.parentNameAr,
          });
        }
      } else {
        const seen = new Set<string>([v.productId]);
        map.set(v.beforeNameAr, {
          term: v.beforeNameAr,
          afterNameAr: v.afterNameAr,
          afterNameEn: v.afterNameEn,
          isUserConfirmed: USER_CONFIRMED_GLOSSARY_TERMS.has(v.beforeNameAr),
          pendingItems: v.alreadyApplied ? [] : [v],
          appliedCount: v.alreadyApplied ? 1 : 0,
          affectedProducts: [
            {
              productId: v.productId,
              parentSku: v.parentSku,
              parentNameAr: v.parentNameAr,
            },
          ],
          seenProductIds: seen,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.isUserConfirmed !== b.isUserConfirmed) return a.isUserConfirmed ? -1 : 1;
      return b.pendingItems.length - a.pendingItems.length;
    });
  }, [filteredVariants]);

  const handleApplyAllConfirmedTermsNow = () => {
    if (confirmedPendingVariants.length === 0) return;
    const prodIds = new Set(confirmedPendingVariants.map((v) => v.productId));
    onApplyFixesToSheet(
      {
        variantTranslations: confirmedPendingVariants.map((v) => ({
          productId: v.productId,
          variantId: v.variantId,
          variantSku: v.variantSku,
          afterNameAr: v.afterNameAr,
          afterNameEn: v.afterNameEn,
        })),
      },
      `تطبيق جميع المصطلحات المتفق عليها (${confirmedPendingVariants.length} متغير في ${prodIds.size} منتج)`
    );
    recordDecisions(
      confirmedPendingVariants.map((v) => ({
        itemId: v.id,
        decision: 'approved',
        categoryLabelAr: 'المتغيرات المتفق عليها',
        sku: v.variantSku,
        productNameAr: v.parentNameAr,
        fieldLabelAr: 'اسم المتغير',
        before: v.beforeNameAr,
        after: `${v.afterNameAr} | ${v.afterNameEn}`,
      }))
    );
  };

  const handleApplySingleGroupedTerm = (
    items: VariantTranslationAuditItem[],
    termLabel: string,
    afterAr: string,
    afterEn?: string
  ) => {
    if (items.length === 0) return;
    const finalAr = afterAr.trim() || items[0].afterNameAr;
    const finalEn = (afterEn ?? items[0].afterNameEn).trim() || items[0].afterNameEn;
    onApplyFixesToSheet(
      {
        variantTranslations: items.map((v) => ({
          productId: v.productId,
          variantId: v.variantId,
          variantSku: v.variantSku,
          afterNameAr: finalAr,
          afterNameEn: finalEn,
        })),
      },
      `تطبيق «${termLabel}» ← «${finalAr}» على كل المنتجات (${items.length} متغير)`
    );
    recordDecisions(
      items.map((v) => ({
        itemId: v.id,
        decision: 'approved',
        categoryLabelAr: 'المتغيرات (عربي + إنجليزي)',
        sku: v.variantSku,
        productNameAr: v.parentNameAr,
        fieldLabelAr: 'اسم المتغير',
        before: v.beforeNameAr,
        after: `${finalAr} | ${finalEn}`,
      }))
    );
  };

  const approvedCount = decisionLog.filter((d) => d.decision === 'approved').length;
  const rejectedCount = decisionLog.filter((d) => d.decision === 'rejected').length;

  const tabs: Array<{
    key: ReviewerTabKey;
    labelAr: string;
    labelTr: string;
    count: number;
    icon: string;
    badgeTone: string;
  }> = [
    {
      key: 'guided',
      labelAr: 'مراجعة خطوة بخطوة',
      labelTr: 'Adım Adım',
      count: guidedItems.length,
      icon: 'fa-shoe-prints',
      badgeTone: guidedItems.length > 0 ? 'bg-indigo-100 text-indigo-900' : 'bg-emerald-100 text-emerald-800',
    },
    {
      key: 'semantic',
      labelAr: 'فحص المعنى والمعلومات',
      labelTr: 'Bilgi & Anlam',
      count: visibleSemanticItems.length,
      icon: 'fa-magnifying-glass-chart',
      badgeTone: visibleSemanticItems.length > 0 ? 'bg-rose-100 text-rose-900' : 'bg-emerald-100 text-emerald-800',
    },
    {
      key: 'spacing',
      labelAr: 'المسافات والرموز',
      labelTr: 'Boşluk & Yazım',
      count: visibleSpacingItems.length,
      icon: 'fa-spell-check',
      badgeTone: visibleSpacingItems.length > 0 ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-800',
    },
    {
      key: 'variants',
      labelAr: 'المتغيرات (عربي + EN)',
      labelTr: 'Varyant Sözlüğü',
      count: pendingVisibleVariantsCount,
      icon: 'fa-language',
      badgeTone: pendingVisibleVariantsCount > 0 ? 'bg-blue-100 text-blue-900' : 'bg-emerald-100 text-emerald-800',
    },
    {
      key: 'units',
      labelAr: 'وحدات القياس',
      labelTr: 'Birimler',
      count: visibleUnitItems.length,
      icon: 'fa-ruler-combined',
      badgeTone: visibleUnitItems.length > 0 ? 'bg-teal-100 text-teal-900' : 'bg-emerald-100 text-emerald-800',
    },
    {
      key: 'sample5',
      labelAr: 'الترجمة التلقائية (TR+EN)',
      labelTr: 'Otomatik Çeviri',
      count: 0,
      icon: 'fa-wand-magic-sparkles',
      badgeTone: 'bg-emerald-100 text-emerald-800',
    },
    {
      key: 'missing',
      labelAr: 'حقول ناقصة',
      labelTr: 'Eksik Alanlar',
      count: audit.missingOperationalItems.length,
      icon: 'fa-clipboard-list',
      badgeTone: audit.missingOperationalItems.length > 0 ? 'bg-rose-100 text-rose-900' : 'bg-emerald-100 text-emerald-800',
    },
    {
      key: 'long_names',
      labelAr: 'الأسماء الطويلة',
      labelTr: 'Uzun İsimler',
      count: visibleLongNameItems.length + longFolderItems.length,
      icon: 'fa-text-width',
      badgeTone:
        longFolderItems.length > 0 || visibleLongNameItems.length > 0
          ? 'bg-amber-100 text-amber-900'
          : 'bg-slate-200 text-slate-800',
    },
    {
      key: 'zero_price',
      labelAr: 'السعر 0',
      labelTr: 'Fiyat 0',
      count: audit.zeroPriceItems.length,
      icon: 'fa-tag',
      badgeTone: 'bg-cyan-100 text-cyan-900',
    },
    {
      key: 'decisions',
      labelAr: 'سجل القرارات',
      labelTr: 'Karar Günlüğü',
      count: decisionLog.length,
      icon: 'fa-clock-rotate-left',
      badgeTone: 'bg-slate-200 text-slate-800',
    },
  ];

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[120] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-1.5 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !pendingBatchConfirm) onClose();
      }}
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-6xl max-h-[92dvh] sm:max-h-[94dvh] flex flex-col overflow-hidden text-start relative">
        {/* Compact 1-Row Header */}
        <div className="px-4 py-2.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center text-sm shrink-0">
              <i className="fas fa-columns"></i>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xs sm:text-sm font-black">
                  {isAr ? 'مصحّح ومراجع الكتالوج (قبل / بعد)' : 'Katalog Denetçisi (Önce / Sonra)'}
                </h2>
                <span className="text-[10px] font-bold text-slate-300 bg-white/10 px-2 py-0.5 rounded-md">
                  {isAr
                    ? `${audit.totalProducts} منتج • معتمد: ${approvedCount} • مرفوض: ${rejectedCount}`
                    : `${audit.totalProducts} ürün`}
                </span>
                <span className="hidden lg:inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 rounded-md">
                  <i className="fas fa-lock text-[9px]"></i>
                  <span>{isAr ? 'الأسعار والصور محمية — لا يُحفظ إلا عند «حفظ»' : 'Fiyatlar korunur'}</span>
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {confirmedPendingVariants.length > 0 && (
              <button
                type="button"
                onClick={handleApplyAllConfirmedTermsNow}
                className="h-8 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-black flex items-center gap-1.5 cursor-pointer shadow-xs transition"
                title={
                  isAr
                    ? 'يطبق فوراً: Solvent / UV / UV + Laminasyon / وجه واحد / وجهان / قص CNC / طباعة وقص / لامع / مت بدون لامعه / تغليف حراري'
                    : ''
                }
              >
                <i className="fas fa-bolt text-[11px]"></i>
                <span>
                  {isAr
                    ? `تطبيق المصطلحات المتفق عليها على الكل (${confirmedPendingVariants.length})`
                    : `Onaylı Terimleri Uygula (${confirmedPendingVariants.length})`}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : 'Kapat'}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition shrink-0"
            >
              <i className="fas fa-times text-sm"></i>
            </button>
          </div>
        </div>

        {/* Clean Wrapping Tabs Bar (Zero horizontal clipping!) */}
        <div className="px-3 sm:px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-1.5 shrink-0">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`h-8 px-2.5 rounded-lg text-[11px] font-black flex items-center gap-1.5 transition whitespace-nowrap cursor-pointer border ${
                  isActive
                    ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <i className={`fas ${tab.icon} text-[10px]`}></i>
                <span>{isAr ? tab.labelAr : tab.labelTr}</span>
                <span
                  className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-black ${
                    isActive ? 'bg-white/20 text-white' : tab.badgeTone
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3 bg-slate-50/50 custom-scrollbar">
          {/* TAB 0: ZERO-SCROLL STEP-BY-STEP GUIDED REVIEW */}
          {activeTab === 'guided' && (
            <div className="max-w-5xl mx-auto">
              {!currentGuidedItem ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-8 text-center space-y-2">
                  <i className="fas fa-check-circle text-3xl text-emerald-600"></i>
                  <div className="text-base font-black text-emerald-950">
                    {isAr ? 'أتممت مراجعة جميع الاقتراحات القابلة للتعديل!' : 'Tüm öneriler incelendi!'}
                  </div>
                  <p className="text-xs text-emerald-800">
                    {isAr
                      ? 'يمكنك مراجعة قراراتك من تبويب «سجل القرارات» أو إغلاق النافذة والضغط على «حفظ» لنشر التعديلات التي وافقت عليها.'
                      : 'Karar günlüğünü inceleyebilir veya Kaydet ile yayınlayabilirsiniz.'}
                  </p>
                </div>
              ) : (
                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                  {/* Compact 1-Line Product & Position Header */}
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                      <span className="px-2.5 py-0.5 rounded-lg bg-indigo-600 text-white text-[11px] font-black shrink-0">
                        {isAr ? `${safeGuidedIndex + 1} / ${guidedItems.length}` : `${safeGuidedIndex + 1} / ${guidedItems.length}`}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-black shrink-0">
                        {currentGuidedItem.sku}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[11px] font-black shrink-0">
                        {currentGuidedItem.fieldLabelAr}
                      </span>
                      <h3 className="text-xs sm:text-sm font-black text-slate-950 truncate">
                        {formatUnitsLtr(currentGuidedItem.productNameAr)}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToProductRow(currentGuidedItem.productId, currentGuidedItem.colKey);
                        onClose();
                      }}
                      className="h-7 px-2.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-black cursor-pointer shrink-0"
                    >
                      <i className="fas fa-location-crosshairs ms-1"></i>
                      {isAr ? 'اذهب للصف' : 'Satıra Git'}
                    </button>
                  </div>

                  {/* Main Body: Exact Storefront Location + Side-by-side Before / After + Compact Problem / Why Strip */}
                  <div className="p-4 space-y-3">
                    {/* Crystal-Clear Location Banner so user knows WHERE on the store/product this applies */}
                    <div className="rounded-xl bg-indigo-50/90 border border-indigo-200 px-3 py-2 flex items-center gap-2 text-xs text-indigo-950">
                      <i className="fas fa-map-marker-alt text-indigo-600 shrink-0"></i>
                      <span className="font-black shrink-0">{isAr ? 'أين يظهر هذا التعديل؟' : 'Nerede görünür?'}</span>
                      <span className="font-semibold">{currentGuidedItem.whereAr}</span>
                    </div>

                    {/* Side-by-side Before vs Editable After (Clean readable font + multi-line wrapping textarea) */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="rounded-xl bg-rose-50/85 border border-rose-200 p-3.5 space-y-2">
                        <div className="text-[11px] font-black text-rose-700 flex items-center gap-1.5">
                          <i className="fas fa-times-circle"></i>
                          <span>{isAr ? 'القيمة الأصلية (قبل التعديل):' : 'Önce:'}</span>
                        </div>
                        <div className="text-xs sm:text-sm font-bold text-slate-900 whitespace-pre-line break-words leading-relaxed">
                          {renderHighlightedDiffBefore(currentGuidedItem.before, currentGuidedItem.colKey)}
                        </div>
                        {currentGuidedItem.referenceTr && (
                          <div className="pt-2 mt-1 border-t border-rose-200/80 flex items-center gap-1.5 flex-wrap text-[11px]">
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-white font-black text-[10px]">
                              TR
                            </span>
                            <span className="font-bold text-slate-700">
                              {currentGuidedItem.kind === 'variant'
                                ? (isAr ? 'النسخة التركية محفوظة كما هي للزبون التركي:' : 'Türkçe değer korunur:')
                                : (isAr ? 'المرجع التركي للمقارنة:' : 'Türkçe referans:')}
                            </span>
                            <span dir="ltr" className="font-mono font-bold text-slate-900 break-words">
                              {currentGuidedItem.referenceTr}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="rounded-xl bg-emerald-50/85 border border-emerald-200 p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="text-[11px] font-black text-emerald-700 flex items-center gap-1.5">
                            <i className="fas fa-check-circle"></i>
                            <span>{isAr ? 'القيمة المقترحة (بعد التعديل):' : 'Sonra:'}</span>
                          </div>
                          {currentGuidedItem.editable && (
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-bold text-emerald-800 bg-white/80 border border-emerald-200 px-2 py-0.5 rounded-md">
                                <i className="fas fa-pen text-[9px] ms-1"></i>
                                {isAr ? 'يمكنك تعديل الصيغة مباشرة' : 'Düzenlenebilir'}
                              </span>
                              {(customDraftsAr[currentGuidedItem.id] !== undefined ||
                                customDraftsEn[currentGuidedItem.id] !== undefined) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCustomDraftsAr((prev) => {
                                      const next = { ...prev };
                                      delete next[currentGuidedItem.id];
                                      return next;
                                    });
                                    setCustomDraftsEn((prev) => {
                                      const next = { ...prev };
                                      delete next[currentGuidedItem.id];
                                      return next;
                                    });
                                  }}
                                  className="text-[10px] font-black text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-1.5 py-0.5 rounded-md cursor-pointer"
                                  title={isAr ? 'استعادة المقترح الأصلي' : 'Sıfırla'}
                                >
                                  <i className="fas fa-rotate-left"></i>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        {currentGuidedItem.editable ? (
                          (() => {
                            const draftVal = customDraftsAr[currentGuidedItem.id] ?? currentGuidedItem.after;
                            const hasLatinUnit = HAS_LATIN_UNIT_RE.test(draftVal);
                            return (
                              <div className="space-y-1.5">
                                {hasLatinUnit && (
                                  <div
                                    dir="rtl"
                                    className="px-3 py-2 rounded-lg bg-emerald-100/75 border border-emerald-300 text-xs sm:text-sm font-black text-emerald-950 leading-relaxed break-words flex flex-wrap items-center gap-x-2 gap-y-0.5"
                                  >
                                    <span className="text-[10px] font-black text-emerald-800 bg-white/80 border border-emerald-200 px-1.5 py-0.5 rounded">
                                      {isAr ? 'المعاينة للزبون:' : 'Önizleme:'}
                                    </span>
                                    <span>{renderWithLtrUnits(draftVal)}</span>
                                  </div>
                                )}
                                <textarea
                                  rows={2}
                                  dir="rtl"
                                  value={draftVal}
                                  onChange={(e) =>
                                    setCustomDraftsAr((prev) => ({
                                      ...prev,
                                      [currentGuidedItem.id]: stripBidiMarks(e.target.value),
                                    }))
                                  }
                                  className="w-full px-3 py-2 rounded-lg bg-white border border-emerald-300 focus:border-emerald-600 text-xs sm:text-sm font-bold text-emerald-950 leading-relaxed resize-y focus:outline-hidden shadow-2xs"
                                />
                                {hasLatinUnit && isAr && (
                                  <p className="text-[10px] font-semibold text-emerald-800/90 leading-snug">
                                    ملاحظة: النص محفوظ وسيظهر للزبون كما في «المعاينة للزبون» بالأعلى تماماً (مثلاً <bdi dir="ltr" className="font-black">3 mm</bdi>).
                                  </p>
                                )}
                              </div>
                            );
                          })()
                        ) : (
                          <div className="text-xs sm:text-sm font-bold text-emerald-950 whitespace-pre-line break-words leading-relaxed">
                            {renderWithLtrUnits(currentGuidedItem.after)}
                          </div>
                        )}
                        {currentGuidedItem.extraEn !== undefined && (
                          <div dir="ltr" className="pt-2 mt-1 border-t border-emerald-200 flex items-center gap-2 text-left">
                            <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-blue-100 text-blue-900 shrink-0">
                              EN
                            </span>
                            {currentGuidedItem.editable ? (
                              <input
                                type="text"
                                dir="ltr"
                                value={customDraftsEn[currentGuidedItem.id] ?? currentGuidedItem.extraEn}
                                onChange={(e) =>
                                  setCustomDraftsEn((prev) => ({
                                    ...prev,
                                    [currentGuidedItem.id]: e.target.value,
                                  }))
                                }
                                className="flex-1 px-2.5 py-1 rounded-lg bg-white border border-blue-200 focus:border-blue-500 text-xs font-bold text-blue-950 focus:outline-hidden"
                              />
                            ) : (
                              <span className="text-xs font-bold text-blue-900">{currentGuidedItem.extraEn}</span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Parent Product Variants Context Strip so user ALWAYS sees all sibling variants & applied translations */}
                    {(() => {
                      const parentProd = productByIdMap.get(currentGuidedItem.productId);
                      const siblingVars = parentProd?.variants;
                      if (!parentProd || !Array.isArray(siblingVars) || siblingVars.length === 0) return null;
                      return (
                        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <div className="flex items-center gap-1.5 font-black text-slate-800">
                              <i className="fas fa-sitemap text-indigo-600"></i>
                              <span>
                                {isAr
                                  ? `خيارات منتج الأب الحالية (${siblingVars.length} متغيرات) — لكي لا تضيع في الترجمات:`
                                  : `Ana Ürün Varyantları (${siblingVars.length}):`}
                              </span>
                            </div>
                            {parentProd.nameTr && (
                              <span dir="ltr" className="text-[10px] font-mono font-bold text-slate-500">
                                TR: {parentProd.nameTr}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto custom-scrollbar">
                            {siblingVars.map((sv) => {
                              const isCurrentVar =
                                currentGuidedItem.kind === 'variant' &&
                                (currentGuidedItem.id.endsWith(`::${sv.id}`) || currentGuidedItem.sku === sv.sku);
                              const cleanAr = String(sv.nameAr || '').replace(/^⬅️?\s*/g, '').trim();
                              const hasAr = /[\u0600-\u06FF]/.test(cleanAr);
                              return (
                                <div
                                  key={sv.id || sv.sku}
                                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex flex-col gap-0.5 ${
                                    isCurrentVar
                                      ? 'bg-amber-50 border-amber-400 ring-1 ring-amber-300'
                                      : 'bg-white border-slate-200'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-bold text-slate-900 truncate" title={cleanAr}>
                                      {cleanAr ? renderWithLtrUnits(cleanAr) : '—'}
                                    </span>
                                    <span
                                      className={`px-1.5 py-0.2 rounded text-[9px] font-black shrink-0 ${
                                        isCurrentVar
                                          ? 'bg-amber-200 text-amber-950'
                                          : hasAr
                                            ? 'bg-emerald-100 text-emerald-800'
                                            : 'bg-slate-100 text-slate-600'
                                      }`}
                                    >
                                      {isCurrentVar ? (isAr ? 'الحالي' : 'Aktif') : hasAr ? '✓ عربي' : 'TR'}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between gap-1 text-[10px] text-slate-500" dir="ltr">
                                    <span className="truncate">{sv.nameTr || sv.sku}</span>
                                    {sv.nameEn && <span className="text-blue-700 font-semibold truncate">{sv.nameEn}</span>}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Compact 2-Column Problem + Why Strip */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2">
                        <div className="text-[11px] font-black text-amber-900 mb-0.5">
                          <i className="fas fa-circle-exclamation ms-1 text-amber-600"></i>
                          {isAr ? 'المشكلة المرصودة:' : 'Sorun:'}
                        </div>
                        <div className="text-xs font-semibold text-slate-900 leading-relaxed">
                          {currentGuidedItem.issueAr}
                        </div>
                      </div>

                      <div className="rounded-xl bg-blue-50/80 border border-blue-200 px-3 py-2">
                        <div className="text-[11px] font-black text-blue-900 mb-0.5">
                          <i className="fas fa-lightbulb ms-1 text-blue-600"></i>
                          {isAr ? 'لماذا نقترح هذا التعديل؟' : 'Neden:'}
                        </div>
                        <div className="text-xs font-semibold text-blue-950 leading-relaxed">
                          {currentGuidedItem.whyAr}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 0B: SEMANTIC & INFORMATION ACCURACY CHECKER */}
          {activeTab === 'semantic' && (
            <div className="space-y-3">
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                <div className="space-y-0.5">
                  <h3 className="text-xs sm:text-sm font-black text-slate-900">
                    {isAr
                      ? `فاحص دقة المعلومات والمعنى (${visibleSemanticItems.length} ملاحظة)`
                      : `Bilgi ve Anlam Doğruluğu (${visibleSemanticItems.length})`}
                  </h3>
                  <p className="text-[11px] text-slate-600">
                    {isAr
                      ? 'يكتشف فقط الأخطاء الفعلية في المعنى أو الترجمة (مثل «التوتال» بدل «التواليه»)، الكلمات التركية المكررة داخل العربي، وأي تعارض حقيقي بين العربي والتركي — بدون المساس بطريقة كتابتك للمقاسات، ويمكنك تعديل الصيغة مباشرة قبل الموافقة.'
                      : 'Yanlış çevirileri, ters boyutları ve Arapça/Türkçe çelişkileri yakalar.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={semanticSearch}
                    onChange={(e) => setSemanticSearch(e.target.value)}
                    placeholder={isAr ? 'بحث في الملاحظات...' : 'Ara...'}
                    className="h-9 px-3 w-44 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold focus:bg-white focus:border-blue-500 focus:outline-hidden"
                  />
                  {filteredSemanticItems.some((s) => (customDraftsAr[s.id] ?? s.proposedNameAr).trim() !== s.beforeNameAr) && (
                    <button
                      type="button"
                      onClick={handleRequestBatchSemanticAutoFixes}
                      className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <i className="fas fa-check-double"></i>
                      <span>{isAr ? 'موافقة على جميع التصحيحات الجاهزة' : 'Tümünü Uygula'}</span>
                    </button>
                  )}
                </div>
              </div>

              {filteredSemanticItems.length === 0 ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6 text-center text-emerald-900 font-black text-sm">
                  <i className="fas fa-check-circle text-2xl text-emerald-600 mb-2 block"></i>
                  {isAr ? 'ممتاز! لم تُرصد أي أخطاء معنى أو تعارض معلومات في المنتجات حالياً.' : 'Bilgi çelişkisi bulunmadı.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredSemanticItems.map((item) => {
                    const draftVal = customDraftsAr[item.id] ?? item.proposedNameAr;
                    const hasChange = draftVal.trim().length > 0 && draftVal.trim() !== item.beforeNameAr;
                    return (
                      <div key={item.id} className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-black">
                              {item.sku}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                item.severity === 'error'
                                  ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                  : 'bg-amber-100 text-amber-900 border border-amber-200'
                              }`}
                            >
                              {item.badgeLabelAr}
                            </span>
                            <span className="text-[11px] font-bold text-slate-500">{item.catNameAr}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleRejectGeneric({
                                  itemId: item.id,
                                  categoryLabelAr: 'فحص المعنى والمعلومات',
                                  sku: item.sku,
                                  productNameAr: item.beforeNameAr,
                                  fieldLabelAr: item.badgeLabelAr,
                                  before: item.beforeNameAr,
                                  after: draftVal,
                                })
                              }
                              className="h-7 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-black cursor-pointer"
                            >
                              {isAr ? 'رفض' : 'Reddet'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onJumpToProductRow(item.productId, 'nameAr');
                                onClose();
                              }}
                              className="h-7 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                            >
                              {isAr ? 'فتح في الجدول' : 'Satıra Git'}
                            </button>
                            <button
                              type="button"
                              disabled={!hasChange}
                              onClick={() => handleApplySemanticItem(item, draftVal)}
                              className="h-7 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-black cursor-pointer"
                            >
                              <i className="fas fa-check ms-1"></i>
                              {isAr ? 'موافقة وتطبيق' : 'Onayla'}
                            </button>
                          </div>
                        </div>

                        <div className="text-xs font-bold text-rose-800 bg-rose-50/70 border border-rose-200 rounded-lg px-3 py-1.5">
                          <i className="fas fa-circle-exclamation ms-1.5 text-rose-600"></i>
                          {item.issueAr}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                            <div className="text-[10px] font-black text-slate-500">
                              {isAr ? 'الاسم العربي الحالي:' : 'Mevcut Arapça:'}
                            </div>
                            <div className="font-bold text-slate-900 leading-relaxed">{formatUnitsLtr(item.beforeNameAr)}</div>
                            {item.referenceNameTr && (
                              <div className="pt-1.5 border-t border-slate-200 text-[11px] text-slate-600">
                                <span className="font-black text-slate-800 ms-1">TR:</span>
                                <span dir="ltr" className="font-mono font-semibold">{item.referenceNameTr}</span>
                              </div>
                            )}
                          </div>
                          <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                            <div className="flex items-center justify-between text-[10px] font-black text-emerald-800">
                              <span>{isAr ? 'الصيغة المصحّحة (يمكنك تعديلها مباشرة):' : 'Önerilen (düzenlenebilir):'}</span>
                              <i className="fas fa-pen text-[9px]"></i>
                            </div>
                            {HAS_LATIN_UNIT_RE.test(draftVal) && (
                              <div
                                dir="rtl"
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-100/70 border border-emerald-300 font-black text-emerald-950 text-xs leading-relaxed break-words"
                              >
                                {renderWithLtrUnits(draftVal)}
                              </div>
                            )}
                            <textarea
                              rows={2}
                              dir="rtl"
                              value={draftVal}
                              onChange={(e) =>
                                setCustomDraftsAr((prev) => ({
                                  ...prev,
                                  [item.id]: stripBidiMarks(e.target.value),
                                }))
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-emerald-300 focus:border-emerald-600 font-bold text-emerald-950 text-xs leading-relaxed resize-y focus:outline-hidden"
                            />
                            <div className="text-[10px] text-blue-900 font-semibold">{item.whyAr}</div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 1: SPACING & PUNCTUATION */}
          {activeTab === 'spacing' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-white p-3 rounded-xl border border-slate-200">
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-slate-900">
                    {isAr
                      ? `أخطاء المسافات وكلمات الحشو مثل Serisi (${visibleSpacingItems.length})`
                      : `Fazla Boşluk ve Serisi Temizliği (${visibleSpacingItems.length})`}
                  </h3>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    {isAr
                      ? 'الرمز الوردي يوضح المسافات الزائدة أو كلمة «Serisi» التي سيتم حذفها نهائياً عند الموافقة والحفظ.'
                      : 'Kırmızı işaretler kaldırılacak boşlukları ve «Serisi» kelimesini gösterir.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {serisiSpacingItems.length > 0 && (
                    <button
                      type="button"
                      onClick={handleRequestCleanAllSerisi}
                      className="h-9 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black flex items-center gap-2 cursor-pointer shadow-xs"
                    >
                      <i className="fas fa-trash-can"></i>
                      <span>
                        {isAr
                          ? `حذف كلمة Serisi من الكل (${serisiSpacingItems.length})`
                          : `Tüm «Serisi» Sil (${serisiSpacingItems.length})`}
                      </span>
                    </button>
                  )}
                  {visibleSpacingItems.length > 0 && (
                    <button
                      type="button"
                      disabled={selectedSpacingIds.size === 0}
                      onClick={handleRequestBatchSpacing}
                      className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-black flex items-center gap-2 cursor-pointer shadow-xs"
                    >
                      <i className="fas fa-check-double"></i>
                      <span>
                        {isAr
                          ? `موافقة على جميع التعديلات المحددة (${selectedSpacingIds.size})`
                          : `Seçilenleri Onayla (${selectedSpacingIds.size})`}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {visibleSpacingItems.length === 0 ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6 text-center text-emerald-900 font-black text-sm">
                  <i className="fas fa-check-circle text-2xl text-emerald-600 mb-2 block"></i>
                  {isAr ? 'ممتاز! لا توجد مسافات زائدة أو رموز غريبة قيد المراجعة.' : 'Harika! Fazla boşluk veya hatalı karakter yok.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {visibleSpacingItems.map((item) => {
                    const checked = selectedSpacingIds.has(item.id);
                    return (
                      <div
                        key={item.id}
                        className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex items-center gap-2.5 cursor-pointer flex-wrap">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSet(setSelectedSpacingIds, item.id)}
                              className="w-4 h-4 accent-emerald-600 cursor-pointer"
                            />
                            <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white font-mono text-[11px] font-black">
                              {item.sku}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[11px] font-black">
                              {item.fieldLabelAr}
                            </span>
                            <span className="text-xs font-bold text-rose-700">
                              <i className="fas fa-circle-exclamation ms-1"></i>
                              {isAr ? item.reasonAr : item.reasonTr}
                            </span>
                          </label>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleRejectGeneric({
                                  itemId: item.id,
                                  categoryLabelAr: 'أخطاء المسافات والرموز',
                                  sku: item.sku,
                                  productNameAr: item.productLabel,
                                  fieldLabelAr: item.fieldLabelAr,
                                  before: item.before,
                                  after: item.after,
                                })
                              }
                              className="h-7 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-black cursor-pointer"
                            >
                              {isAr ? 'رفض' : 'Reddet'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleApplySpacingItem(item)}
                              className="h-7 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer"
                            >
                              <i className="fas fa-check ms-1"></i>
                              {isAr ? 'موافقة على هذا التعديل' : 'Onayla'}
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          <div className="rounded-xl bg-rose-50/80 border border-rose-200 p-2.5">
                            <div className="text-[10px] font-black text-rose-700 mb-1">
                              {isAr ? 'قبل (الحالي في الكتالوج):' : 'Önce:'}
                            </div>
                            <div className="text-xs font-bold text-slate-900 leading-relaxed break-words">
                              {renderHighlightedDiffBefore(item.before, item.field)}
                            </div>
                          </div>
                          <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-2.5">
                            <div className="text-[10px] font-black text-emerald-700 mb-1">
                              {isAr ? 'بعد (المقترح):' : 'Sonra:'}
                            </div>
                            <div className="text-xs font-bold text-emerald-950 leading-relaxed break-words">
                              {formatUnitsLtr(item.after)}
                            </div>
                          </div>
                        </div>

                        <div className="text-[11px] text-blue-900 bg-blue-50/60 border border-blue-100 rounded-lg px-2.5 py-1.5 font-semibold">
                          <strong className="font-black">{isAr ? 'سبب الاقتراح: ' : 'Neden: '}</strong>
                          {item.whyAr}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: VARIANTS ARABIC GLOSSARY + ENGLISH */}
          {activeTab === 'variants' && (
            <div className="space-y-3">
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-xs sm:text-sm font-black text-slate-900">
                    {isAr
                      ? `تعريب وترجمة المتغيرات الفنية حسب قاموسك (${pendingVisibleVariantsCount} قيد المراجعة)`
                      : `Teknik Varyant Sözlüğü (${pendingVisibleVariantsCount})`}
                  </h3>
                  <p className="text-[11px] text-slate-600">
                    {isAr
                      ? 'وجه واحد • وجهان • قص CNC حسب الطلب • طباعة وقص • لامع • مت بدون لامعه • تغليف حراري + الترجمة الإنجليزية.'
                      : 'Onaylı Arapça ve İngilizce varyant adları.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setVariantViewMode('grouped')}
                      className={`h-8 px-2.5 rounded-lg text-[11px] font-black cursor-pointer transition ${
                        variantViewMode === 'grouped' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:text-slate-950'
                      }`}
                    >
                      {isAr ? `مجمّع حسب المصطلح (${groupedVariantTerms.length})` : 'Gruplu'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setVariantViewMode('by_parent')}
                      className={`h-8 px-2.5 rounded-lg text-[11px] font-black cursor-pointer transition ${
                        variantViewMode === 'by_parent' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:text-slate-950'
                      }`}
                    >
                      {isAr ? `حسب منتج الأب (${parentProductsWithVariants.length})` : 'Ana Ürüne Göre'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setVariantViewMode('detailed')}
                      className={`h-8 px-2.5 rounded-lg text-[11px] font-black cursor-pointer transition ${
                        variantViewMode === 'detailed' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:text-slate-950'
                      }`}
                    >
                      {isAr ? `كل المتغيرات (${filteredVariants.length})` : 'Detaylı'}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={variantSearch}
                    onChange={(e) => setVariantSearch(e.target.value)}
                    placeholder={isAr ? 'بحث في المتغيرات...' : 'Varyant ara...'}
                    className="h-9 px-3 w-40 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold focus:bg-white focus:border-blue-500 focus:outline-hidden"
                  />
                  {confirmedPendingVariants.length > 0 && (
                    <button
                      type="button"
                      onClick={handleApplyAllConfirmedTermsNow}
                      className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <i className="fas fa-bolt"></i>
                      <span>
                        {isAr ? `تطبيق المتفق عليها (${confirmedPendingVariants.length})` : 'Onaylıları Uygula'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={selectedVariantIds.size === 0}
                    onClick={handleRequestBatchVariants}
                    className="h-9 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <i className="fas fa-check-double"></i>
                    <span>
                      {isAr
                        ? `تطبيق الكل (${selectedVariantIds.size})`
                        : `Tümünü Onayla (${selectedVariantIds.size})`}
                    </span>
                  </button>
                </div>
              </div>

              {variantViewMode === 'by_parent' ? (
                <div className="space-y-2.5">
                  <div className="rounded-xl bg-indigo-50 border border-indigo-200 px-3.5 py-2 flex items-center gap-2 text-xs text-indigo-950">
                    <i className="fas fa-sitemap text-indigo-600 shrink-0"></i>
                    <span className="font-semibold">
                      {isAr
                        ? 'هنا ترى كل منتج أب مع جميع خياراته الحالية (العربي + التركي + الإنجليزي) لتميّز فوراً ما تمت ترجمته وما تبقى بدون أي تشتيت.'
                        : 'Her ana ürün ve tüm varyant çevirileri tek kartta görünür.'}
                    </span>
                  </div>
                  {parentProductsWithVariants.slice(0, 60).map((entry) => {
                    const translatedCount = entry.variants.filter((v) =>
                      /[\u0600-\u06FF]/.test(String(v.nameAr || '').replace(/^⬅️?\s*/g, ''))
                    ).length;
                    return (
                      <div key={entry.product.id} className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
                        <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2 py-0.5 rounded bg-indigo-700 text-white text-[10px] font-black">
                                {isAr ? '👑 منتج أب (العنوان الرئيسي)' : 'Ana Ürün'}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-black">
                                {entry.sku}
                              </span>
                              <span className="text-xs font-black text-slate-950">
                                {entry.product.nameAr || entry.sku}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-black">
                                {isAr
                                  ? `خيارات فرعية معرّبة: ${translatedCount} / ${entry.variants.length}`
                                  : `${translatedCount}/${entry.variants.length}`}
                              </span>
                            </div>
                            {entry.product.nameTr && (
                              <div dir="ltr" className="text-[11px] font-mono text-slate-500 text-start">
                                TR: {entry.product.nameTr}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onJumpToProductRow(entry.product.id, 'nameAr');
                                onClose();
                              }}
                              className="h-7 px-2.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                            >
                              {isAr ? 'اذهب للصف' : 'Satıra Git'}
                            </button>
                            {entry.pendingVars.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  onApplyFixesToSheet(
                                    {
                                      variantTranslations: entry.pendingVars.map((pv) => ({
                                        productId: pv.productId,
                                        variantId: pv.variantId,
                                        variantSku: pv.variantSku,
                                        afterNameAr: (customDraftsAr[pv.id] ?? pv.afterNameAr).trim() || pv.afterNameAr,
                                        afterNameEn: (customDraftsEn[pv.id] ?? pv.afterNameEn).trim() || pv.afterNameEn,
                                      })),
                                    },
                                    `تطبيق ترجمة خيارات الأب (${entry.sku})`
                                  );
                                  recordDecisions(
                                    entry.pendingVars.map((pv) => ({
                                      itemId: pv.id,
                                      decision: 'approved',
                                      categoryLabelAr: 'متغيرات منتج الأب',
                                      sku: pv.variantSku,
                                      productNameAr: entry.product.nameAr || entry.sku,
                                      fieldLabelAr: 'اسم المتغير',
                                      before: pv.beforeNameAr,
                                      after: `${(customDraftsAr[pv.id] ?? pv.afterNameAr).trim() || pv.afterNameAr} | ${(customDraftsEn[pv.id] ?? pv.afterNameEn).trim() || pv.afterNameEn}`,
                                    }))
                                  );
                                }}
                                className="h-7 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer"
                              >
                                {isAr ? `تطبيق خيارات هذا الأب (${entry.pendingVars.length})` : `Uygula (${entry.pendingVars.length})`}
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead className="bg-slate-50/70 text-[10px] text-slate-600 border-b border-slate-100">
                              <tr>
                                <th className="p-2 text-start font-black w-28">{isAr ? 'الكود' : 'SKU'}</th>
                                <th className="p-2 text-start font-black">{isAr ? 'الاسم العربي الحالي / المقترح' : 'Arapça (AR)'}</th>
                                <th className="p-2 text-start font-black">{isAr ? 'الأصل التركي (TR)' : 'Türkçe (TR)'}</th>
                                <th className="p-2 text-start font-black">{isAr ? 'الإنجليزي (EN)' : 'İngilizce (EN)'}</th>
                                <th className="p-2 text-center font-black w-28">{isAr ? 'الحالة' : 'Durum'}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {entry.variants.map((v) => {
                                const cleanAr = String(v.nameAr || '').replace(/^⬅️?\s*/g, '').trim();
                                const pendingItem = entry.auditByVarId.get(v.id);
                                const isPending = Boolean(pendingItem && !pendingItem.alreadyApplied);
                                const hasArabic = /[\u0600-\u06FF]/.test(cleanAr);
                                return (
                                  <tr key={v.id || v.sku} className={isPending ? 'bg-amber-50/35' : ''}>
                                    <td className="p-2 font-mono text-[10px] font-bold text-slate-600">{v.sku || v.id}</td>
                                    <td className="p-2">
                                      {isPending && pendingItem ? (
                                        <div className="space-y-1">
                                          <div className="text-[10px] text-rose-700 line-through font-mono">{cleanAr}</div>
                                          <input
                                            type="text"
                                            dir="rtl"
                                            value={customDraftsAr[pendingItem.id] ?? pendingItem.afterNameAr}
                                            onChange={(e) =>
                                              setCustomDraftsAr((prev) => ({ ...prev, [pendingItem.id]: e.target.value }))
                                            }
                                            className="w-full px-2 py-1 rounded border border-emerald-300 bg-white text-xs font-bold text-emerald-950 focus:outline-hidden"
                                          />
                                        </div>
                                      ) : (
                                        <span className="font-bold text-slate-900">{cleanAr || '—'}</span>
                                      )}
                                    </td>
                                    <td dir="ltr" className="p-2 font-mono text-[11px] text-slate-700 text-left">
                                      {v.nameTr || '—'}
                                    </td>
                                    <td dir="ltr" className="p-2 text-[11px] text-blue-900 text-left">
                                      {isPending && pendingItem ? (
                                        <input
                                          type="text"
                                          dir="ltr"
                                          value={customDraftsEn[pendingItem.id] ?? pendingItem.afterNameEn}
                                          onChange={(e) =>
                                            setCustomDraftsEn((prev) => ({ ...prev, [pendingItem.id]: e.target.value }))
                                          }
                                          className="w-full px-2 py-1 rounded border border-blue-200 bg-white text-xs font-semibold text-blue-950 focus:outline-hidden"
                                        />
                                      ) : (
                                        <span className="font-semibold">{v.nameEn || '—'}</span>
                                      )}
                                    </td>
                                    <td className="p-2 text-center">
                                      {isPending && pendingItem ? (
                                        <button
                                          type="button"
                                          onClick={() => handleApplyVariantItem({
                                            ...pendingItem,
                                            afterNameAr: (customDraftsAr[pendingItem.id] ?? pendingItem.afterNameAr).trim() || pendingItem.afterNameAr,
                                            afterNameEn: (customDraftsEn[pendingItem.id] ?? pendingItem.afterNameEn).trim() || pendingItem.afterNameEn,
                                          })}
                                          className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black cursor-pointer"
                                        >
                                          {isAr ? 'موافقة' : 'Onayla'}
                                        </button>
                                      ) : hasArabic ? (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-black">
                                          ✓ {isAr ? 'مترجم' : 'Hazır'}
                                        </span>
                                      ) : (
                                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">
                                          {isAr ? 'كما هو' : 'Mevcut'}
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })}
                  {parentProductsWithVariants.length > 60 && (
                    <div className="text-center text-xs font-bold text-slate-500 py-2">
                      {isAr
                        ? `يتم عرض أول 60 منتج أب من أصل ${parentProductsWithVariants.length} — استخدم مربع البحث للوصول لأي أب فوراً`
                        : `İlk 60 / ${parentProductsWithVariants.length} ana ürün`}
                    </div>
                  )}
                </div>
              ) : filteredVariants.length === 0 ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6 text-center text-emerald-900 font-black text-sm">
                  {isAr ? 'لا توجد متغيرات قيد المراجعة حالياً ✓' : 'Eşleşen varyant bulunamadı.'}
                </div>
              ) : variantViewMode === 'grouped' ? (
                <div className="space-y-2">
                  {/* Clear Arabic Explanation of WHERE these variant options appear on the store */}
                  <div className="rounded-xl bg-indigo-50 border border-indigo-200 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-indigo-950">
                    <i className="fas fa-map-marker-alt text-indigo-600 mt-0.5 shrink-0"></i>
                    <div>
                      <strong className="font-black">
                        {isAr ? 'أين تظهر هذه التعديلات في المتجر؟ ' : 'Bu değişiklikler mağazada nerede görünür? '}
                      </strong>
                      <span className="font-semibold">
                        {isAr
                          ? 'هذه هي أسماء الخيارات (المتغيرات) داخل صفحة كل منتج التي يختار منها الزبون قبل الإضافة للسلة. الأسعار والصور والنسخة التركية محفوظة 100% كما هي للزبون التركي — ويمكنك تعديل الصيغة العربية أو الإنجليزية مباشرة داخل أي صف قبل الضغط على «تطبيق على الكل».'
                          : 'Bunlar her ürün sayfasında müşterinin seçtiği varyant seçenekleridir. Türkçe adlar, fiyatlar ve görseller korunur.'}
                      </span>
                    </div>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                          <tr>
                            <th className="p-2.5 text-start font-black text-rose-800 bg-rose-50/70">
                              {isAr ? 'قبل (التركي — يبقى محفوظاً بالتركي)' : 'Önce (TR)'}
                            </th>
                            <th className="p-2.5 text-start font-black text-emerald-800 bg-emerald-50/70 min-w-[210px]">
                              {isAr ? 'بعد (العربي — قابل للتعديل ✏️)' : 'Sonra (AR)'}
                            </th>
                            <th className="p-2.5 text-start font-black text-blue-800 bg-blue-50/60 min-w-[190px]">
                              {isAr ? 'الإنجليزي (EN — قابل للتعديل ✏️)' : 'İngilizce (EN)'}
                            </th>
                            <th className="p-2.5 text-start font-black min-w-[210px]">
                              {isAr ? 'في أي منتجات يظهر هذا الخيار؟' : 'Hangi Ürünlerde?'}
                            </th>
                            <th className="p-2.5 text-center font-black w-40">{isAr ? 'تطبيق على الكل' : 'İşlem'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {groupedVariantTerms.map((grp) => {
                            const draftKey = `grp::${grp.term}`;
                            const effectiveAr = customDraftsAr[draftKey] ?? grp.afterNameAr;
                            const effectiveEn = customDraftsEn[draftKey] ?? grp.afterNameEn;
                            return (
                            <tr key={grp.term} className="hover:bg-slate-50/80">
                              <td className="p-2.5 bg-rose-50/30 font-mono text-xs font-black text-rose-900">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span>{grp.term}</span>
                                  {grp.isUserConfirmed && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black font-sans">
                                      {isAr ? 'متفق عليه ✓' : 'Onaylı'}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="p-2 bg-emerald-50/30">
                                <input
                                  type="text"
                                  dir="rtl"
                                  value={effectiveAr}
                                  disabled={grp.pendingItems.length === 0}
                                  onChange={(e) =>
                                    setCustomDraftsAr((prev) => ({ ...prev, [draftKey]: e.target.value }))
                                  }
                                  className="w-full px-2 py-1 rounded-lg bg-white/90 border border-emerald-200 focus:border-emerald-600 font-black text-emerald-950 text-xs focus:outline-hidden disabled:bg-transparent disabled:border-transparent"
                                />
                              </td>
                              <td dir="ltr" className="p-2 bg-blue-50/20 text-left">
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={effectiveEn}
                                  disabled={grp.pendingItems.length === 0}
                                  onChange={(e) =>
                                    setCustomDraftsEn((prev) => ({ ...prev, [draftKey]: e.target.value }))
                                  }
                                  className="w-full px-2 py-1 rounded-lg bg-white/90 border border-blue-200 focus:border-blue-500 font-semibold text-blue-950 text-xs focus:outline-hidden disabled:bg-transparent disabled:border-transparent"
                                />
                              </td>
                              <td className="p-2.5">
                                <div className="flex flex-wrap items-center gap-1">
                                  {grp.affectedProducts.slice(0, 3).map((prod) => (
                                    <button
                                      key={prod.productId}
                                      type="button"
                                      onClick={() => {
                                        onJumpToProductRow(prod.productId, 'nameAr');
                                        onClose();
                                      }}
                                      title={isAr ? `اضغط لفتح المنتج (${prod.parentSku}) في الجدول` : prod.parentSku}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-indigo-100 border border-slate-200 hover:border-indigo-300 text-[10px] font-bold text-slate-800 hover:text-indigo-900 max-w-[210px] cursor-pointer transition"
                                    >
                                      <span className="font-mono text-[9px] font-black text-slate-500 shrink-0">
                                        {prod.parentSku}
                                      </span>
                                      <span className="truncate">{formatUnitsLtr(prod.parentNameAr)}</span>
                                    </button>
                                  ))}
                                  {grp.affectedProducts.length > 3 && (
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 text-[10px] font-black">
                                      +{grp.affectedProducts.length - 3} {isAr ? 'منتجات أخرى' : 'diğer'}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="p-2.5 text-center">
                                {grp.pendingItems.length === 0 ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-black">
                                    <i className="fas fa-check"></i>
                                    {isAr ? 'تم التطبيق ✓' : 'Uygulandı'}
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleApplySingleGroupedTerm(grp.pendingItems, grp.term, effectiveAr, effectiveEn)
                                    }
                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer shadow-2xs"
                                  >
                                    {isAr ? `تطبيق على الكل (${grp.pendingItems.length})` : `Tümüne Uygula (${grp.pendingItems.length})`}
                                  </button>
                                )}
                              </td>
                            </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                        <tr>
                          <th className="p-2.5 w-10 text-center">#</th>
                          <th className="p-2.5 text-start font-black">{isAr ? 'المنتج الأب' : 'Ana Ürün'}</th>
                          <th className="p-2.5 text-start font-black text-rose-800 bg-rose-50/70">
                            {isAr ? 'قبل (الحالي)' : 'Önce'}
                          </th>
                          <th className="p-2.5 text-start font-black text-emerald-800 bg-emerald-50/70">
                            {isAr ? 'بعد (العربي بقاموسك)' : 'Sonra (AR)'}
                          </th>
                          <th className="p-2.5 text-start font-black text-blue-800 bg-blue-50/60">
                            {isAr ? 'الإنجليزي (EN)' : 'İngilizce'}
                          </th>
                          <th className="p-2.5 text-center font-black w-40">{isAr ? 'قرارك' : 'Karar'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredVariants.map((v) => {
                          const checked = selectedVariantIds.has(v.id);
                          return (
                            <tr key={v.id} className="hover:bg-slate-50/80">
                              <td className="p-2.5 text-center">
                                <input
                                  type="checkbox"
                                  disabled={v.alreadyApplied}
                                  checked={checked}
                                  onChange={() => toggleSet(setSelectedVariantIds, v.id)}
                                  className="w-4 h-4 accent-blue-600 cursor-pointer"
                                />
                              </td>
                              <td className="p-2.5 max-w-[230px]">
                                <div className="font-black text-slate-900 truncate" title={formatUnitsLtr(v.parentNameAr)}>
                                  {formatUnitsLtr(v.parentNameAr)}
                                </div>
                                <div className="text-[10px] font-mono text-slate-500">
                                  {v.parentSku} • {v.variantSku}
                                </div>
                              </td>
                              <td className="p-2.5 bg-rose-50/30 font-mono text-[11px] font-bold text-rose-900">
                                {formatUnitsLtr(v.beforeNameAr)}
                              </td>
                              <td className="p-2.5 bg-emerald-50/30 font-black text-emerald-950">
                                {formatUnitsLtr(v.afterNameAr)}
                              </td>
                              <td dir="ltr" className="p-2.5 bg-blue-50/20 font-semibold text-blue-950 text-left">
                                {v.afterNameEn}
                              </td>
                              <td className="p-2.5 text-center">
                                {v.alreadyApplied ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[10px] font-black">
                                    <i className="fas fa-check"></i>
                                    {isAr ? 'معتمد ✓' : 'Onaylandı'}
                                  </span>
                                ) : (
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleApplyVariantItem(v)}
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black cursor-pointer"
                                    >
                                      {isAr ? 'موافقة' : 'Onayla'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleRejectGeneric({
                                          itemId: v.id,
                                          categoryLabelAr: 'المتغيرات (عربي + إنجليزي)',
                                          sku: v.variantSku,
                                          productNameAr: v.parentNameAr,
                                          fieldLabelAr: 'اسم المتغير',
                                          before: v.beforeNameAr,
                                          after: `${v.afterNameAr} | ${v.afterNameEn}`,
                                        })
                                      }
                                      className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[10px] font-black cursor-pointer"
                                    >
                                      {isAr ? 'رفض' : 'Reddet'}
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: UNIT & MEASUREMENT CONSISTENCY (ARABIC / ENGLISH POST-NUMBER STYLES) */}
          {activeTab === 'units' && (
            <div className="space-y-3">
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs sm:text-sm font-black text-slate-900">
                      {isAr
                        ? `مصحّح وتوحيد المقاسات والوحدات (${visibleUnitItems.length} حقل)`
                        : `Ölçü ve Birim Standartlaştırma (${visibleUnitItems.length})`}
                    </h3>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      {isAr
                        ? 'اختر الأسلوب المطلوب (عربي أو إنجليزي — الوحدة دائماً بعد الرقم)، ويمكنك تعديل أي نص يدوياً أو تطبيق الكل بضغطة واحدة.'
                        : 'Arapça veya İngilizce birim stilini seçip tek tıkla uygulayabilirsiniz.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={unitSearch}
                      onChange={(e) => setUnitSearch(e.target.value)}
                      placeholder={isAr ? 'بحث في المنتجات...' : 'Ara...'}
                      className="h-9 px-3 w-44 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold focus:bg-white focus:border-teal-500 focus:outline-hidden"
                    />
                    {filteredUnits.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const allSelected = filteredUnits.every((i) => selectedUnitIds.has(i.id));
                          if (allSelected) {
                            setSelectedUnitIds(new Set());
                          } else {
                            setSelectedUnitIds(new Set(filteredUnits.map((i) => i.id)));
                          }
                        }}
                        className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 text-xs font-black cursor-pointer"
                      >
                        {filteredUnits.every((i) => selectedUnitIds.has(i.id))
                          ? isAr
                            ? 'إلغاء تحديد الكل'
                            : 'Seçimi Kaldır'
                          : isAr
                            ? `تحديد الكل (${filteredUnits.length})`
                            : `Tümünü Seç (${filteredUnits.length})`}
                      </button>
                    )}
                    {visibleUnitItems.length > 0 && (
                      <button
                        type="button"
                        disabled={selectedUnitIds.size === 0}
                        onClick={handleRequestBatchUnits}
                        className="h-9 px-3.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-xs font-black flex items-center gap-2 cursor-pointer"
                      >
                        <i className="fas fa-check-double"></i>
                        <span>
                          {isAr ? `تطبيق على المحدد (${selectedUnitIds.size})` : `Seçilenleri Uygula (${selectedUnitIds.size})`}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* 2-Mode Format Switcher: English Post-Number (Default, matching 23x32x6 cm) vs Arabic */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      if (unitStyle !== 'english') {
                        setUnitStyle('english');
                        setSelectedUnitIds(new Set());
                      }
                    }}
                    className={`p-2.5 rounded-xl border text-start transition cursor-pointer ${
                      unitStyle === 'english'
                        ? 'bg-indigo-50 border-indigo-500 text-indigo-950 shadow-2xs'
                        : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black">
                        {isAr ? 'النمط المعتمد (x • cm • mm • و gr ملتصق بالرقم)' : 'Standart Stil (cm • mm • 700gr)'}
                      </span>
                      {unitStyle === 'english' && (
                        <span className="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-black">
                          {isAr ? 'مفعّل' : 'Aktif'}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-bold opacity-80 mt-1" dir="ltr">
                      23x32x6 cm  •  5 mm  •  350gr  •  700gr
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (unitStyle !== 'arabic') {
                        setUnitStyle('arabic');
                        setSelectedUnitIds(new Set());
                      }
                    }}
                    className={`p-2.5 rounded-xl border text-start transition cursor-pointer ${
                      unitStyle === 'arabic'
                        ? 'bg-teal-50 border-teal-500 text-teal-950 shadow-2xs'
                        : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black">
                        {isAr ? 'النمط العربي الاختياري (× • سم • مم • غرام)' : 'Arapça Stil (× • سم • مم • غرام)'}
                      </span>
                      {unitStyle === 'arabic' && (
                        <span className="px-2 py-0.5 rounded-md bg-teal-600 text-white text-[10px] font-black">
                          {isAr ? 'مفعّل' : 'Aktif'}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-bold opacity-80 mt-1">
                      {isAr
                        ? 'مثال: 75×200 سم  •  5 مم  •  350 غرام'
                        : 'Örnek: 75×200 سم • 5 مم • 350 غرام'}
                    </div>
                  </button>
                </div>
              </div>

              {filteredUnits.length === 0 ? (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6 text-center text-emerald-900 font-black text-sm">
                  {isAr ? 'ممتاز! جميع المقاسات والوحدات مطابقة لهذا النمط حالياً ✓' : 'Tüm birimler bu stile uygun ✓'}
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredUnits.slice(0, 100).map((item) => {
                    const checked = selectedUnitIds.has(item.id);
                    const draftVal = customDraftsAr[item.id] ?? item.after;
                    return (
                      <div key={item.id} className="bg-white rounded-xl border border-slate-200 p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="flex items-center gap-2 cursor-pointer flex-wrap">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSet(setSelectedUnitIds, item.id)}
                              className="w-4 h-4 accent-teal-600 cursor-pointer"
                            />
                            <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-black">
                              {item.sku}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-teal-100 text-teal-900 text-[10px] font-black">
                              {item.fieldLabelAr}
                            </span>
                            <span className="text-xs font-bold text-slate-700">{item.issueAr}</span>
                          </label>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleRejectGeneric({
                                  itemId: item.id,
                                  categoryLabelAr: 'المقاسات والوحدات',
                                  sku: item.sku,
                                  productNameAr: item.productLabel,
                                  fieldLabelAr: item.fieldLabelAr,
                                  before: item.before,
                                  after: draftVal,
                                })
                              }
                              className="h-7 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-black cursor-pointer"
                            >
                              {isAr ? 'رفض' : 'Reddet'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleApplyUnitItem(item)}
                              className="h-7 px-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-[11px] font-black cursor-pointer"
                            >
                              {isAr ? 'موافقة' : 'Onayla'}
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                          <div className="p-2 rounded-lg bg-rose-50/70 border border-rose-200">
                            <span className="text-[10px] font-black text-rose-700 block mb-0.5">{isAr ? 'قبل:' : 'Önce:'}</span>
                            <span className="font-bold text-slate-900 leading-relaxed break-words">{formatUnitsLtr(item.before)}</span>
                          </div>
                          <div className="p-2 rounded-lg bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                            <span className="text-[10px] font-black text-emerald-700 block">
                              {isAr ? 'بعد (معاينة سليمة وقابل للتعديل):' : 'Sonra (Düzenlenebilir):'}
                            </span>
                            <div className="px-2.5 py-1.5 rounded-lg bg-emerald-100/60 border border-emerald-200 font-bold text-emerald-950 text-xs leading-relaxed break-words">
                              {renderWithLtrUnits(draftVal)}
                            </div>
                            <textarea
                              rows={2}
                              dir={item.field === 'nameEn' ? 'ltr' : 'auto'}
                              value={draftVal}
                              onChange={(e) =>
                                setCustomDraftsAr((prev) => ({
                                  ...prev,
                                  [item.id]: stripBidiMarks(e.target.value),
                                }))
                              }
                              className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-emerald-300 focus:border-emerald-600 font-bold text-emerald-950 text-xs leading-relaxed resize-y focus:outline-hidden"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {filteredUnits.length > 100 && (
                    <div className="text-center text-xs font-bold text-slate-500 py-2">
                      {isAr
                        ? `يتم عرض أول 100 عنصر من أصل ${filteredUnits.length} — استخدم البحث أو «تحديد الكل» لتطبيقها دفعة واحدة`
                        : `İlk 100 / ${filteredUnits.length} gösteriliyor`}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: SAMPLE 5 TRANSLATIONS + FULL CATALOG AUTO-TRANSLATE */}
          {activeTab === 'sample5' && (
            <div className="space-y-3">
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs sm:text-sm font-black text-slate-900">
                      {isAr
                        ? 'نموذج الترجمة الجاهز (5 منتجات) + التعبئة التلقائية الشاملة للكتالوج (تركي + إنجليزي)'
                        : '5 Ürünlük Örnek & Tüm Katalog Otomatik Çeviri (TR + EN)'}
                    </h3>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      {isAr
                        ? 'تم اختيار 5 منتجات هنا كنموذج فحص سريع قبل التعميم. يمكنك تطبيق النموذج أو الضغط على زر التعبئة الشاملة لتوليد الاسم الإنجليزي والأوصاف التركية والإنجليزية لجميع المنتجات الناقصة فوراً دون المساس بأي سعر أو مقاس.'
                        : 'Bu 5 ürün kalite örneği olarak seçilmiştir. Tüm eksik ürünlerin Türkçe ve İngilizce ad/açıklamalarını fiyat ve ölçülere dokunmadan otomatik doldurabilirsiniz.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isAutoTranslatingAll || missingEnTrProducts.length === 0}
                      onClick={handleAutoTranslateCatalogEnTr}
                      className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-black flex items-center gap-2 cursor-pointer shadow-xs transition"
                    >
                      <i className={`fas ${isAutoTranslatingAll ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`}></i>
                      <span>
                        {isAutoTranslatingAll && autoTranslateProgress
                          ? (isAr
                              ? `جارٍ توليد وملء الترجمة (${autoTranslateProgress.done} / ${autoTranslateProgress.total})...`
                              : `Çevriliyor (${autoTranslateProgress.done} / ${autoTranslateProgress.total})...`)
                          : (isAr
                              ? `توليد وملء الإنجليزية والتركية لكل الناقص (${missingEnTrProducts.length})`
                              : `Eksik Tüm Ürünleri TR+EN Doldur (${missingEnTrProducts.length})`)}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={selectedSampleSkus.size === 0 || isAutoTranslatingAll}
                      onClick={handleRequestBatchSample5}
                      className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-black flex items-center gap-2 cursor-pointer"
                    >
                      <i className="fas fa-check-double"></i>
                      <span>
                        {isAr
                          ? `موافقة على عينة المحدد (${selectedSampleSkus.size})`
                          : `Örneği Onayla (${selectedSampleSkus.size})`}
                      </span>
                    </button>
                  </div>
                </div>

                {isAutoTranslatingAll && autoTranslateProgress && (
                  <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-black text-emerald-900">
                      <span>{isAr ? 'تقدّم الترجمة الذكية للكتالوج (TR + EN):' : 'Otomatik Çeviri İlerlemesi:'}</span>
                      <span className="font-mono">
                        {autoTranslateProgress.done} / {autoTranslateProgress.total} (
                        {Math.round((autoTranslateProgress.done / Math.max(1, autoTranslateProgress.total)) * 100)}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-emerald-200 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.round((autoTranslateProgress.done / Math.max(1, autoTranslateProgress.total)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {autoTranslateSuccessMsg && (
                  <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-900">
                    {autoTranslateSuccessMsg}
                  </div>
                )}
                {autoTranslateError && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-bold text-rose-800">
                    {autoTranslateError}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                {visibleSample5Items.map((item) => {
                  const allApplied = item.fields.every((f) => f.alreadyMatches);
                  const checked = selectedSampleSkus.has(item.sku);
                  return (
                    <div key={item.sku} className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-2.5 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={allApplied}
                            checked={checked}
                            onChange={() => toggleSet(setSelectedSampleSkus, item.sku)}
                            className="w-4 h-4 accent-indigo-600 cursor-pointer"
                          />
                          <span className="px-2 py-0.5 rounded-md bg-indigo-900 text-white font-mono text-[11px] font-black">
                            {item.sku}
                          </span>
                          <span className="text-xs font-black text-slate-900">{formatUnitsLtr(item.nameAr)}</span>
                        </label>
                        {allApplied ? (
                          <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-black">
                            <i className="fas fa-check ms-1"></i>
                            {isAr ? 'معتمد ✓' : 'Onaylandı'}
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleRejectGeneric({
                                  itemId: `sample5-${item.sku}`,
                                  categoryLabelAr: 'عينة الترجمة',
                                  sku: item.sku,
                                  productNameAr: item.nameAr,
                                  fieldLabelAr: item.fields.map((f) => f.labelAr).join(' + '),
                                  before: '(فارغ)',
                                  after: item.fields.map((f) => f.after).join(' | '),
                                })
                              }
                              className="h-7 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-black cursor-pointer"
                            >
                              {isAr ? 'رفض' : 'Reddet'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleApplySampleItem(item)}
                              className="h-7 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-black cursor-pointer"
                            >
                              {isAr ? 'موافقة على هذا التعديل' : 'Onayla'}
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="space-y-2">
                        {item.fields.map((f) => (
                          <div key={f.field} className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                            <div className="rounded-lg bg-rose-50/70 border border-rose-200 p-2.5">
                              <div className="text-[10px] font-black text-rose-700 mb-1">
                                {isAr ? `قبل — ${f.labelAr}:` : `Önce — ${f.field}:`}
                              </div>
                              <div className="text-slate-700 font-medium">
                                {f.before ? f.before : <span className="text-rose-500 italic">(فارغ حالياً)</span>}
                              </div>
                            </div>
                            <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 p-2.5">
                              <div className="text-[10px] font-black text-emerald-700 mb-1">
                                {isAr ? `بعد — ${f.labelAr}:` : `Sonra — ${f.field}:`}
                              </div>
                              <div dir="ltr" className="text-emerald-950 font-bold text-left leading-relaxed">
                                {f.after}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 5: MISSING OPERATIONAL FIELDS & TRANSLATION GAPS */}
          {activeTab === 'missing' && (
            <div className="space-y-3">
              <div className="bg-white rounded-xl border border-emerald-200 p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-slate-900">
                    {isAr
                      ? 'الترجمة التلقائية الشاملة للوصف والاسم (التركي + الإنجليزي)'
                      : 'Tüm Katalog Türkçe & İngilizce Otomatik Çeviri'}
                  </h3>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    {isAr
                      ? 'يولّد النظام الأسماء الإنجليزية والأوصاف التركية والإنجليزية القصيرة والموسّعة لجميع المنتجات الناقصة بالاعتماد على كتالوجك وبدون أي تغيير في الأسعار أو المقاسات الأصلية.'
                      : 'Eksik ürün adları ve açıklamaları fiyat veya ölçüleri değiştirmeden otomatik doldurulur.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isAutoTranslatingAll || missingEnTrProducts.length === 0}
                  onClick={handleAutoTranslateCatalogEnTr}
                  className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-black flex items-center gap-2 cursor-pointer shadow-xs transition shrink-0"
                >
                  <i className={`fas ${isAutoTranslatingAll ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`}></i>
                  <span>
                    {isAutoTranslatingAll && autoTranslateProgress
                      ? (isAr
                          ? `جارٍ التعبئة (${autoTranslateProgress.done} / ${autoTranslateProgress.total})...`
                          : `Dolduruluyor (${autoTranslateProgress.done} / ${autoTranslateProgress.total})...`)
                      : (isAr
                          ? `توليد وملء الإنجليزية والتركية لكل الناقص (${missingEnTrProducts.length})`
                          : `Tüm Eksikleri TR+EN Doldur (${missingEnTrProducts.length})`)}
                  </span>
                </button>
              </div>

              {isAutoTranslatingAll && autoTranslateProgress && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-black text-emerald-900">
                    <span>{isAr ? 'تقدّم توليد الأوصاف والأسماء بالذكاء الاصطناعي:' : 'Çeviri İlerlemesi:'}</span>
                    <span className="font-mono">
                      {autoTranslateProgress.done} / {autoTranslateProgress.total} (
                      {Math.round((autoTranslateProgress.done / Math.max(1, autoTranslateProgress.total)) * 100)}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-emerald-200 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all duration-300"
                      style={{
                        width: `${Math.min(100, Math.round((autoTranslateProgress.done / Math.max(1, autoTranslateProgress.total)) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {autoTranslateSuccessMsg && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-bold text-emerald-900">
                  {autoTranslateSuccessMsg}
                </div>
              )}
              {autoTranslateError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-bold text-rose-800">
                  {autoTranslateError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="bg-white rounded-xl border border-slate-200 p-3">
                  <div className="text-[11px] font-bold text-slate-500">
                    {isAr ? 'منتجات بدون اسم إنجليزي' : 'İngilizce Adı Eksik'}
                  </div>
                  <div className="text-xl font-black text-indigo-700 font-mono mt-1">
                    {audit.translationGaps.missingNameEn} <span className="text-xs text-slate-400">/ {audit.totalProducts}</span>
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-3">
                  <div className="text-[11px] font-bold text-slate-500">
                    {isAr ? 'منتجات بدون وصف تركي قصير' : 'Türkçe Kısa Açıklama Eksik'}
                  </div>
                  <div className="text-xl font-black text-amber-700 font-mono mt-1">
                    {audit.translationGaps.missingDescTr} <span className="text-xs text-slate-400">/ {audit.totalProducts}</span>
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-3">
                  <div className="text-[11px] font-bold text-slate-500">
                    {isAr ? 'منتجات بدون وصف تركي موسّع' : 'Türkçe Detaylı Açıklama Eksik'}
                  </div>
                  <div className="text-xl font-black text-rose-700 font-mono mt-1">
                    {audit.translationGaps.missingExpandedDescTr} <span className="text-xs text-slate-400">/ {audit.totalProducts}</span>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-slate-900">
                    {isAr
                      ? `حقول تشغيلية و SEO ناقصة (لم نخمّنها — تحتاج إدخالك اليدوي) (${audit.missingOperationalItems.length})`
                      : `Manuel Bilgi Gerektiren Eksik Alanlar (${audit.missingOperationalItems.length})`}
                  </h3>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    {isAr
                      ? 'التزاماً بالدقة لم نخمّن الوزن أو مدة التحضير أو معلومات الشحن؛ اضغط «تعديل في الجدول» لإكمالها بنفسك.'
                      : 'Ağırlık ve hazırlık süresi tahmin edilmemiştir.'}
                  </p>
                </div>

                {audit.missingOperationalItems.length === 0 ? (
                  <div className="p-4 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-black text-center">
                    {isAr ? 'جميع الحقول التشغيلية والـ SEO مكتملة 100% ✓' : 'Tüm alanlar eksiksiz ✓'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {audit.missingOperationalItems.map((item) => (
                      <div
                        key={item.productId}
                        className="p-3 rounded-xl border border-rose-200 bg-rose-50/40 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[11px] font-black">
                              {item.sku}
                            </span>
                            <span className="text-xs font-black text-slate-900">{formatUnitsLtr(item.nameAr)}</span>
                            <span className="text-[10px] text-slate-500">({item.catNameAr})</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-black text-rose-700">{isAr ? 'الناقص:' : 'Eksik:'}</span>
                            {item.missingFields.map((mf) => (
                              <span
                                key={mf.key}
                                className="px-2 py-0.5 rounded-md bg-white border border-rose-200 text-rose-900 text-[10px] font-bold"
                              >
                                {mf.labelAr}
                              </span>
                            ))}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onJumpToProductRow(item.productId, item.missingFields[0]?.key);
                            onClose();
                          }}
                          className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-black cursor-pointer shrink-0"
                        >
                          <i className="fas fa-pen ms-1"></i>
                          {isAr ? 'تعديل في الجدول' : 'Tabloda Düzenle'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 6: LONG NAMES (Folders + Products) */}
          {activeTab === 'long_names' && (
            <div className="space-y-4">
              {/* Shared Search Header */}
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-slate-900">
                    {isAr
                      ? 'فحص وتعديل الأسماء الطويلة (المجلدات والمنتجات)'
                      : 'Uzun Klasör ve Ürün İsimleri'}
                  </h3>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    {isAr
                      ? `المجلدات التي تتجاوز ${FOLDER_SIDEBAR_MAX_CHARS} حرفاً تُقصّ في القائمة الجانبية بـ (...). عدّل أي اسم بالصيغة التي تناسبك واحفظه مباشرة.`
                      : `${FOLDER_SIDEBAR_MAX_CHARS} karakteri aşan klasör isimleri yan menüde kesilir.`}
                  </p>
                </div>
                <input
                  type="text"
                  value={longNameSearch}
                  onChange={(e) => setLongNameSearch(e.target.value)}
                  placeholder={isAr ? 'بحث في المجلدات أو المنتجات...' : 'Ara...'}
                  className="h-9 px-3 w-56 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold focus:bg-white focus:border-blue-500 focus:outline-hidden"
                />
              </div>

              {/* Section 1: Long Sub-Folder / Sub-Category Names */}
              <div className="bg-white rounded-xl border border-amber-200 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-amber-50/80 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <i className="fas fa-folder-open text-amber-700 text-xs"></i>
                    <h4 className="text-xs sm:text-sm font-black text-slate-900">
                      {isAr
                        ? `أسماء المجلدات والأقسام الفرعية الطويلة (أكثر من ${FOLDER_SIDEBAR_MAX_CHARS} حرفاً)`
                        : `Uzun Klasör ve Alt Kategori İsimleri (>${FOLDER_SIDEBAR_MAX_CHARS})`}
                    </h4>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                        longFolderItems.length > 0
                          ? 'bg-amber-200 text-amber-950'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {longFolderItems.length > 0
                        ? isAr
                          ? `${longFolderItems.length} مجلد طويل`
                          : `${longFolderItems.length} uzun`
                        : isAr
                          ? 'كلها مناسبة ✓'
                          : 'Tümü uygun ✓'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAllFolders((prev) => !prev)}
                    className="h-7 px-3 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-[11px] font-black cursor-pointer"
                  >
                    {showAllFolders
                      ? isAr
                        ? `عرض الطويلة فقط (${longFolderItems.length})`
                        : `Sadece Uzunlar (${longFolderItems.length})`
                      : isAr
                        ? `عرض كل المجلدات (${allFolderAuditItems.length})`
                        : `Tüm Klasörleri Göster (${allFolderAuditItems.length})`}
                  </button>
                </div>

                <div className="p-3 space-y-2.5">
                  {visibleFolderItems.length === 0 ? (
                    <div className="text-center py-5 text-xs font-bold text-slate-500">
                      {isAr
                        ? showAllFolders || longNameSearch.trim()
                          ? 'لا توجد مجلدات مطابقة للبحث.'
                          : 'ممتاز! لا توجد أسماء مجلدات أطول من 33 حرفاً.'
                        : 'Eşleşen klasör bulunamadı.'}
                    </div>
                  ) : (
                    visibleFolderItems.map((folder) => {
                      const draftVal = folderDraftsAr[folder.key] ?? folder.currentTitleAr;
                      const trimmedDraft = draftVal.trim();
                      const draftLen = trimmedDraft.length;
                      const draftIsLong = draftLen > FOLDER_SIDEBAR_MAX_CHARS;
                      const isDirty = trimmedDraft.length > 0 && trimmedDraft !== folder.currentTitleAr;
                      const isSaving = savingFolderKey === folder.key;

                      return (
                        <div
                          key={folder.key}
                          className={`rounded-xl border p-3 flex flex-col gap-2 ${
                            folder.isLong
                              ? 'bg-amber-50/30 border-amber-200'
                              : 'bg-slate-50/60 border-slate-200'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                  folder.isCurated
                                    ? 'bg-slate-800 text-white'
                                    : 'bg-orange-100 text-orange-900 border border-orange-200'
                                }`}
                              >
                                {folder.isCurated
                                  ? isAr
                                    ? 'مجلد رئيسي'
                                    : 'Ana Klasör'
                                  : isAr
                                    ? 'قسم فرعي مخصص'
                                    : 'Özel Alt Kategori'}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-black flex items-center gap-1 border ${
                                  folder.isCurated
                                    ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                    : 'bg-slate-100 text-slate-700 border-slate-300'
                                }`}
                                title={
                                  folder.isCurated
                                    ? isAr
                                      ? 'هذا المجلد ظاهر للزبون في القائمة الجانبية للمتجر وكذلك في الجدول.'
                                      : 'Müşteri yan menüsünde görünür.'
                                    : isAr
                                      ? 'هذا الاسم مخزّن لك وفي الجدول فقط (عمود الشجرة والمجلد) ولا يظهر كمجلد منفصل في القائمة الجانبية للزبون.'
                                      : 'Sadece yönetim tablosunda (iç sınıflandırma) yer alır.'
                                }
                              >
                                <i
                                  className={`fas ${
                                    folder.isCurated ? 'fa-eye text-emerald-700' : 'fa-table text-slate-500'
                                  } text-[9px]`}
                                ></i>
                                <span>
                                  {folder.isCurated
                                    ? isAr
                                      ? 'ظاهر للزبون في القائمة'
                                      : 'Müşteride Görünür'
                                    : isAr
                                      ? 'داخلي في الجدول فقط'
                                      : 'Sadece Tabloda (İç)'}
                                </span>
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded font-mono text-[10px] font-black ${
                                  draftIsLong
                                    ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                    : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                }`}
                              >
                                {draftLen} / {FOLDER_SIDEBAR_MAX_CHARS} {isAr ? 'حرف' : 'krk'}
                              </span>
                              <span className="text-[11px] font-bold text-slate-600">
                                {folder.catLabelsAr.join(' • ')}
                              </span>
                              {folder.productCount > 0 && (
                                <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-black text-slate-700">
                                  {folder.productCount} {isAr ? 'منتج' : 'ürün'}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => toggleSet(setExpandedFolderKeys, folder.key)}
                                className={`h-7 px-2.5 rounded-lg text-[11px] font-black flex items-center gap-1.5 border transition cursor-pointer ${
                                  expandedFolderKeys.has(folder.key)
                                    ? 'bg-indigo-600 text-white border-indigo-600'
                                    : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-200'
                                }`}
                              >
                                <i className={`fas ${expandedFolderKeys.has(folder.key) ? 'fa-chevron-up' : 'fa-boxes-stacked'} text-[10px]`}></i>
                                <span>
                                  {expandedFolderKeys.has(folder.key)
                                    ? isAr
                                      ? 'إخفاء المنتجات'
                                      : 'Gizle'
                                    : isAr
                                      ? `عرض المنتجات (${folder.productCount})`
                                      : `Ürünleri Gör (${folder.productCount})`}
                                </span>
                              </button>

                              <button
                                type="button"
                                disabled={!isDirty || isSaving}
                                onClick={() => handleSaveFolderTitle(folder)}
                                className={`h-7 px-3 rounded-lg text-[11px] font-black flex items-center gap-1.5 shrink-0 ${
                                  isDirty && !isSaving
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                                    : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                                }`}
                              >
                                {isSaving ? (
                                  <>
                                    <i className="fas fa-spinner fa-spin text-[10px]"></i>
                                    <span>{isAr ? 'جاري الحفظ...' : 'Kaydediliyor...'}</span>
                                  </>
                                ) : (
                                  <>
                                    <i className="fas fa-check text-[10px]"></i>
                                    <span>{isAr ? 'حفظ الاسم' : 'Kaydet'}</span>
                                  </>
                                )}
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 items-center">
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
                                <span>{isAr ? 'اكتب الاسم المناسب:' : 'Yeni ad:'}</span>
                                {isDirty && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setFolderDraftsAr((prev) => {
                                        const next = { ...prev };
                                        delete next[folder.key];
                                        return next;
                                      })
                                    }
                                    className="text-slate-500 hover:text-slate-800 underline cursor-pointer"
                                  >
                                    {isAr ? 'تراجع' : 'Geri al'}
                                  </button>
                                )}
                              </div>
                              <input
                                type="text"
                                dir="rtl"
                                value={draftVal}
                                onChange={(e) =>
                                  setFolderDraftsAr((prev) => ({
                                    ...prev,
                                    [folder.key]: e.target.value,
                                  }))
                                }
                                placeholder={folder.currentTitleAr}
                                className={`w-full px-2.5 py-1.5 rounded-lg bg-white border text-xs font-black text-slate-900 focus:outline-hidden ${
                                  draftIsLong
                                    ? 'border-amber-300 focus:border-amber-600'
                                    : 'border-emerald-300 focus:border-emerald-600'
                                }`}
                              />
                              {draftIsLong && (
                                <div className="text-[10px] font-bold text-rose-700">
                                  {isAr
                                    ? `سيتم قصّه في القائمة الجانبية (زيادة ${draftLen - FOLDER_SIDEBAR_MAX_CHARS} حرفاً).`
                                    : `Yan menüde kesilebilir (+${draftLen - FOLDER_SIDEBAR_MAX_CHARS} karakter).`}
                                </div>
                              )}
                            </div>

                            {/* Live Sidebar Preview */}
                            <div className="space-y-1">
                              <div className="text-[10px] font-bold text-slate-500">
                                {isAr ? 'معاينة الشكل في القائمة الجانبية:' : 'Yan menü önizlemesi:'}
                              </div>
                              <div className="flex items-center">
                                <div className="w-full max-w-[240px] flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white border border-orange-200/80 shadow-2xs">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <i className={`fas ${folder.icon} text-orange-500 text-[11px] shrink-0`}></i>
                                    <span className="text-[11px] font-extrabold text-slate-900 truncate">
                                      {trimmedDraft || folder.currentTitleAr}
                                    </span>
                                  </div>
                                  <span className="px-1.5 py-0.5 rounded-md bg-orange-50 text-orange-700 text-[10px] font-black shrink-0">
                                    {folder.productCount}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>

                          {expandedFolderKeys.has(folder.key) && (
                            <div className="mt-1 pt-2.5 border-t border-slate-200/80 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <span className="font-black text-indigo-900 flex items-center gap-1.5">
                                  <i className="fas fa-circle-info text-indigo-600"></i>
                                  {folder.isCurated
                                    ? isAr
                                      ? 'هذا عنوان المجلد في القائمة الجانبية (وليس اسم منتج)، وهذه هي المنتجات المعروضة بداخله للزبون:'
                                      : 'Bu klasör adının altında müşteriye gösterilen ürünler:'
                                    : isAr
                                      ? 'المنتجات المرتبطة بهذا التصنيف الداخلي في الجدول:'
                                      : 'Bu iç sınıflandırmaya bağlı ürünler:'}
                                </span>
                                {folder.currentTitleTr && folder.currentTitleTr !== folder.currentTitleAr && (
                                  <span dir="ltr" className="text-[10px] font-mono font-bold text-slate-500 bg-white px-2 py-0.5 rounded border border-slate-200">
                                    TR: {folder.currentTitleTr}
                                  </span>
                                )}
                              </div>

                              {folder.folderProducts.length === 0 ? (
                                <div className="p-3 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-500 text-center">
                                  {isAr
                                    ? 'لا توجد منتجات مرتبطة بهذا المجلد حالياً (عدد المنتجات 0 — هذا مجلد مجمّع في القائمة فقط).'
                                    : 'Bu klasörde şu an ürün yok.'}
                                </div>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-64 overflow-y-auto custom-scrollbar p-0.5">
                                  {folder.folderProducts.map((fp) => {
                                    const fpVariants = Array.isArray(fp.variants) ? fp.variants.length : 0;
                                    const fpSku = String(fp.sku || fp.id || '').trim();
                                    return (
                                      <div
                                        key={fp.id}
                                        className="flex items-center gap-2.5 p-2 rounded-xl bg-white border border-slate-200 shadow-2xs"
                                      >
                                        <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
                                          {fp.image ? (
                                            <img
                                              src={fp.image}
                                              alt={fp.nameAr || fpSku}
                                              loading="lazy"
                                              className="w-full h-full object-cover"
                                            />
                                          ) : (
                                            <i className="fas fa-box-open text-slate-400 text-sm"></i>
                                          )}
                                        </div>
                                        <div className="min-w-0 flex-1 space-y-0.5">
                                          <div
                                            className="text-[11px] font-black text-slate-900 truncate"
                                            title={fp.nameAr || fp.nameTr}
                                          >
                                            {fp.nameAr ? renderWithLtrUnits(fp.nameAr) : fp.nameTr || fpSku}
                                          </div>
                                          <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                                            <span className="px-1.5 py-0.2 rounded bg-slate-900 text-white font-mono font-bold">
                                              {fpSku}
                                            </span>
                                            {Number(fp.price || 0) > 0 && (
                                              <span className="font-black text-emerald-700" dir="ltr">
                                                {fp.price} TL
                                              </span>
                                            )}
                                            {fpVariants > 0 && (
                                              <span className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-800 font-bold border border-indigo-200">
                                                {fpVariants} {isAr ? 'خيارات' : 'seçenek'}
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onClose();
                                            onJumpToProductRow(fp.id, 'nameAr');
                                          }}
                                          title={isAr ? 'الانتقال لهذا المنتج في الجدول' : 'Tabloda göster'}
                                          className="h-7 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black shrink-0 cursor-pointer flex items-center gap-1"
                                        >
                                          <i className="fas fa-arrow-up-right-from-square text-[9px]"></i>
                                          <span>{isAr ? 'بالجدول' : 'Git'}</span>
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Section 2: Long Product Names (> 75 chars) */}
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-slate-900">
                    {isAr
                      ? `أسماء المنتجات الطويلة للمراجعة (أكثر من 75 حرفاً — ${visibleLongNameItems.length} منتج)`
                      : `Uzun Ürün İsimleri (${visibleLongNameItems.length})`}
                  </h3>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    {isAr
                      ? 'لن يتغير أي اسم طويل تلقائياً؛ يمكنك قبول المختصر أو تعديله أو رفضه لكل منتج.'
                      : 'Uzun isimler otomatik değiştirilmez.'}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                {filteredLongNames.map((item) => {
                  const longKey = `long-${item.productId}`;
                  const draftTitle = customDraftsAr[longKey] ?? item.proposedNameAr;
                  const savedChars = item.charLength - draftTitle.trim().length;
                  const canApplyLong = draftTitle.trim().length > 0 && draftTitle.trim() !== item.beforeNameAr;
                  const matchedProd = products.find((p) => p.id === item.productId);
                  const variantCount = matchedProd?.variants?.length || 0;
                  return (
                  <div key={item.productId} className="bg-white rounded-xl border border-slate-200 p-3 flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-black ${
                          variantCount > 0 ? 'bg-indigo-700 text-white' : 'bg-slate-200 text-slate-800'
                        }`}>
                          {variantCount > 0
                            ? isAr ? `👑 منتج أب (${variantCount} خيارات)` : `Ana Ürün (${variantCount})`
                            : isAr ? '📦 منتج مفرد' : 'Tekli Ürün'}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-black">
                          {item.sku}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-mono text-[10px] font-black">
                          {item.charLength} {isAr ? 'حرف' : 'krk'}
                        </span>
                        <span className="text-[11px] font-bold text-slate-500">{item.catNameAr}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleRejectGeneric({
                              itemId: longKey,
                              categoryLabelAr: 'الأسماء الطويلة',
                              sku: item.sku,
                              productNameAr: item.beforeNameAr,
                              fieldLabelAr: 'الاسم العربي',
                              before: item.beforeNameAr,
                              after: draftTitle,
                            })
                          }
                          className="h-7 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-black cursor-pointer"
                        >
                          {isAr ? 'رفض (إبقاء الأصل)' : 'Reddet'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onJumpToProductRow(item.productId, 'nameAr');
                            onClose();
                          }}
                          className="h-7 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                        >
                          {isAr ? 'فتح في الجدول' : 'Tabloda Aç'}
                        </button>
                        {canApplyLong && (
                          <button
                            type="button"
                            onClick={() => handleApplyLongNameItem(item, draftTitle)}
                            className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black cursor-pointer"
                          >
                            {isAr ? 'موافقة على المختصر' : 'Öneriyi Onayla'}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                      <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                        <div className="text-[10px] font-black text-slate-500 mb-0.5">{isAr ? 'الاسم الأصلي:' : 'Orijinal:'}</div>
                        <div className="font-bold text-slate-900">{formatUnitsLtr(item.beforeNameAr)}</div>
                      </div>
                      <div className="p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-black text-emerald-700">
                          <span>
                            {savedChars > 0
                              ? isAr
                                ? `الاسم المختصر المقترح (${draftTitle.trim().length} حرف — توفير ${savedChars} حرفاً):`
                                : `Önerilen (${draftTitle.trim().length}):`
                              : isAr
                                ? `تعديل الاسم مباشرة (${draftTitle.trim().length} حرف):`
                                : `Düzenle (${draftTitle.trim().length}):`}
                          </span>
                          <span className="text-[9px] text-emerald-800">✏️ {isAr ? 'قابل للتعديل' : 'Düzenle'}</span>
                        </div>
                        <input
                          type="text"
                          dir="rtl"
                          value={draftTitle}
                          onChange={(e) =>
                            setCustomDraftsAr((prev) => ({ ...prev, [longKey]: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-emerald-300 focus:border-emerald-600 font-black text-emerald-950 text-xs focus:outline-hidden"
                        />
                      </div>
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 7: ZERO PRICE */}
          {activeTab === 'zero_price' && (
            <div className="space-y-3">
              <div className="bg-white p-3.5 rounded-xl border border-slate-200">
                <h3 className="text-xs sm:text-sm font-black text-slate-900">
                  {isAr ? `توضيح المنتجات ذات السعر 0 ₺ (${audit.zeroPriceItems.length})` : `0 ₺ Fiyatlı Ürünler (${audit.zeroPriceItems.length})`}
                </h3>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {isAr
                    ? 'باقات التجربة المجانية 7 أيام بسعر 0 مقصود وليست أخطاء.'
                    : 'Ücretsiz deneme paketleri kasıtlı olarak 0 ₺ fiyatlıdır.'}
                </p>
              </div>
              <div className="space-y-2">
                {audit.zeroPriceItems.map((item) => (
                  <div
                    key={item.productId}
                    className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-2 ${
                      item.isFreeTrial ? 'bg-cyan-50/70 border-cyan-200' : 'bg-rose-50 border-rose-300'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-black">
                          {item.sku}
                        </span>
                        <span className="text-xs font-black text-slate-900">{formatUnitsLtr(item.nameAr)}</span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                            item.isFreeTrial ? 'bg-cyan-600 text-white' : 'bg-rose-600 text-white'
                          }`}
                        >
                          {item.isFreeTrial ? (isAr ? 'تجربة مجانية مقصودة ✓' : 'Ücretsiz Deneme ✓') : (isAr ? 'خطأ سعر ⚠️' : 'Fiyat Hatası ⚠️')}
                        </span>
                      </div>
                      <div className="text-[11px] font-bold text-slate-700">{item.explanationAr}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToProductRow(item.productId, 'price');
                        onClose();
                      }}
                      className="h-8 px-3 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-[11px] font-black cursor-pointer"
                    >
                      {isAr ? 'فتح في الجدول' : 'Tabloda Aç'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 8: DECISIONS LOG (APPROVED & REJECTED) */}
          {activeTab === 'decisions' && (
            <div className="space-y-3">
              <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-slate-900">
                    {isAr
                      ? `سجل القرارات المعتمدة والمرفوضة (معتمد: ${approvedCount} • مرفوض: ${rejectedCount})`
                      : `Karar Günlüğü (${approvedCount} onay, ${rejectedCount} ret)`}
                  </h3>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    {isAr
                      ? 'كل قرار تتخذه هنا يُحفظ في السجل حتى تراجع ما وافقت عليه وما رفضته، ويمكنك التراجع عن أي رفض.'
                      : 'Tüm onay ve ret kararları burada saklanır.'}
                  </p>
                </div>
                {decisionLog.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearDecisionLog}
                    className="h-8 px-3 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-700 border border-slate-200 text-slate-700 text-xs font-black cursor-pointer"
                  >
                    <i className="fas fa-trash-can ms-1"></i>
                    {isAr ? 'مسح السجل' : 'Temizle'}
                  </button>
                )}
              </div>

              {decisionLog.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-500 font-bold text-xs">
                  {isAr ? 'لم تسجّل أي قرار موافقة أو رفض بعد.' : 'Henüz kayıtlı karar yok.'}
                </div>
              ) : (
                <div className="space-y-2">
                  {decisionLog.map((rec) => (
                    <div
                      key={rec.id}
                      className={`rounded-xl border p-3 flex flex-wrap items-start justify-between gap-2 ${
                        rec.decision === 'approved'
                          ? 'bg-emerald-50/50 border-emerald-200'
                          : 'bg-rose-50/50 border-rose-200'
                      }`}
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                              rec.decision === 'approved'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-rose-600 text-white'
                            }`}
                          >
                            {rec.decision === 'approved' ? (isAr ? 'معتمد ✓' : 'Onaylandı ✓') : (isAr ? 'مرفوض ✕' : 'Reddedildi ✕')}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-black">
                            {rec.sku}
                          </span>
                          <span className="text-[11px] font-black text-slate-900">{formatUnitsLtr(rec.productNameAr)}</span>
                          <span className="text-[10px] text-slate-500">
                            ({rec.categoryLabelAr} • {rec.fieldLabelAr} • {rec.decidedAt})
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-700 flex flex-wrap gap-x-3 gap-y-1">
                          <span>
                            <strong className="text-rose-700">{isAr ? 'قبل: ' : 'Önce: '}</strong>
                            {formatUnitsLtr(rec.before)}
                          </span>
                          <span>
                            <strong className="text-emerald-700">{isAr ? 'بعد: ' : 'Sonra: '}</strong>
                            {formatUnitsLtr(rec.after)}
                          </span>
                        </div>
                      </div>
                      {rec.decision === 'rejected' && (
                        <button
                          type="button"
                          onClick={() => handleRestoreRejectedItem(rec.itemId)}
                          className="h-7 px-2.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-[10px] font-black cursor-pointer shrink-0"
                        >
                          <i className="fas fa-rotate-left ms-1"></i>
                          {isAr ? 'إعادة للمراجعة' : 'Geri Al'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Bottom Action Bar — Always Visible Without Scrolling! */}
        <div className="px-3 sm:px-4 py-2 sm:py-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] bg-white border-t-2 border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {activeTab === 'guided' && currentGuidedItem ? (
            <>
              {/* Previous / Next Navigation */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safeGuidedIndex <= 0}
                  onClick={() => setGuidedIndex((i) => Math.max(0, i - 1))}
                  className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-35 text-slate-800 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <i className="fas fa-arrow-right text-[10px]"></i>
                  <span>{isAr ? 'السابق' : 'Önceki'}</span>
                </button>
                <button
                  type="button"
                  disabled={safeGuidedIndex >= guidedItems.length - 1}
                  onClick={() => setGuidedIndex((i) => Math.min(guidedItems.length - 1, i + 1))}
                  className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-35 text-slate-800 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{isAr ? 'التالي' : 'Sonraki'}</span>
                  <i className="fas fa-arrow-left text-[10px]"></i>
                </button>
              </div>

              {/* Primary Decision Actions: Reject / Approve / Apply All Identical */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleRejectGeneric({
                      itemId: currentGuidedItem.id,
                      categoryLabelAr: currentGuidedItem.categoryLabelAr,
                      sku: currentGuidedItem.sku,
                      productNameAr: currentGuidedItem.productNameAr,
                      fieldLabelAr: currentGuidedItem.fieldLabelAr,
                      before: currentGuidedItem.before,
                      after: currentGuidedItem.after,
                    });
                  }}
                  className="h-9 px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-800 text-xs font-black flex items-center gap-1.5 cursor-pointer transition"
                >
                  <i className="fas fa-ban"></i>
                  <span>{isAr ? 'رفض' : 'Reddet'}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    currentGuidedItem.apply(
                      customDraftsAr[currentGuidedItem.id],
                      customDraftsEn[currentGuidedItem.id]
                    )
                  }
                  className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs transition"
                >
                  <i className="fas fa-check"></i>
                  <span>{isAr ? 'موافقة على هذا التعديل' : 'Onayla'}</span>
                </button>

                {currentGuidedItem.applyAllSameTerm && (currentGuidedItem.sameTermCount || 0) > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      currentGuidedItem.applyAllSameTerm?.(
                        customDraftsAr[currentGuidedItem.id],
                        customDraftsEn[currentGuidedItem.id]
                      )
                    }
                    className="h-9 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs transition"
                  >
                    <i className="fas fa-bolt"></i>
                    <span>
                      {isAr
                        ? `تطبيق على كل المتشابه (${currentGuidedItem.sameTermCount})`
                        : `Benzerlerin Tümüne Uygula (${currentGuidedItem.sameTermCount})`}
                    </span>
                  </button>
                )}
              </div>

              {/* Close */}
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black cursor-pointer"
              >
                {isAr ? 'إغلاق' : 'Kapat'}
              </button>
            </>
          ) : (
            <>
              <div className="text-[11px] font-bold text-slate-600">
                {isAr
                  ? '«موافقة» تعدّل الجدول (وأسعار الجملة محمية 100%) — وبعد الإغلاق اضغط «حفظ» للنشر على السيرفر.'
                  : 'Onayladığınız değişiklikleri tabloda görüp Kaydet ile yayınlayabilirsiniz.'}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black cursor-pointer"
              >
                {isAr ? 'إغلاق والعودة للجدول' : 'Kapat'}
              </button>
            </>
          )}
        </div>

        {/* Pre-Apply Batch Summary Confirmation Overlay */}
        {pendingBatchConfirm && (
          <div className="absolute inset-0 z-30 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg p-5 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center text-lg shrink-0">
                  <i className="fas fa-clipboard-check"></i>
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900">{pendingBatchConfirm.titleAr}</h3>
                  <p className="text-xs text-slate-500">
                    {isAr
                      ? `سيتم تطبيق ${pendingBatchConfirm.itemCount} تعديل على ${pendingBatchConfirm.productCount} منتج داخل جدول الإكسل`
                      : `${pendingBatchConfirm.productCount} üründe ${pendingBatchConfirm.itemCount} değişiklik uygulanacak`}
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1 text-xs text-slate-800 max-h-40 overflow-y-auto">
                {pendingBatchConfirm.breakdownLines.map((line, i) => (
                  <div key={i} className="font-semibold leading-relaxed">
                    {line}
                  </div>
                ))}
              </div>

              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 space-y-1 text-[11px] font-bold text-emerald-950">
                <div>✓ {isAr ? 'الأسعار لم تتغير (0 تعديل على الأسعار)' : 'Fiyatlar değişmez'}</div>
                <div>✓ {isAr ? 'المعرفات والصور والتصنيفات وبيانات الموردين محمية بالكامل' : 'SKU, görseller ve tedarikçiler korunur'}</div>
                <div>✓ {isAr ? 'التعديلات تنزل للجدول للمعاينة فقط ولن تُحفظ في Firebase حتى تضغط «حفظ»' : 'Yalnızca tabloya önizleme olarak uygulanır'}</div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingBatchConfirm(null)}
                  className="h-9 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black cursor-pointer"
                >
                  {isAr ? 'عودة للمراجعة' : 'Geri Dön'}
                </button>
                <button
                  type="button"
                  onClick={confirmPendingBatch}
                  className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer shadow-xs"
                >
                  <i className="fas fa-check ms-1.5"></i>
                  {isAr ? 'تأكيد وتطبيق في الجدول الآن' : 'Onayla ve Tabloya Uygula'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
