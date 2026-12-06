import { CATEGORIES, OFFICIAL_UMBRELLAS } from '../constants';
import { Category } from '../types';
import { authFetch } from './authFetch';
import {
  getDynamicCategoryTreeFromFirestore,
  saveCategoryOverridesToFirestore
} from '../adminFirebaseService';
import {
  allocateNextCustomCategoryId,
  applyDynamicCategoriesToRuntime,
  CategoryOverrideEntry,
  loadLocalCategoryOverrides,
  loadLocalCustomCategories,
  normalizeCategoryAliasKey,
} from './categoryTreeSync';
import { UploadedCategorySectionAudit } from './excelProductSync';

export interface CategoryTreeAdvisorDecision {
  sectionName: string;
  action: 'create_new' | 'rename_existing' | 'map_existing';
  targetCatId?: number;
  resolvedCatId: number;
  umbrellaId: number;
  nameAr: string;
  nameTr: string;
  nameEn: string;
  icon: string;
  reasonAr: string;
}

export interface CategoryTreeAutoSyncResult {
  summaryAr: string;
  decisions: CategoryTreeAdvisorDecision[];
  sectionToCatIdMap: Map<string, number>;
  createdCount: number;
  renamedCount: number;
  mappedCount: number;
}

export async function runCategoryTreeAutoSyncAdvisor(params: {
  missingSections: UploadedCategorySectionAudit[];
  sampleProductsBySection?: Map<string, string[]>;
}): Promise<CategoryTreeAutoSyncResult> {
  const { missingSections, sampleProductsBySection } = params;

  if (!missingSections || missingSections.length === 0) {
    return {
      summaryAr: 'شجرة الأقسام مكتملة ومطابقة ولا توجد أقسام ناقصة حالياً.',
      decisions: [],
      sectionToCatIdMap: new Map(),
      createdCount: 0,
      renamedCount: 0,
      mappedCount: 0,
    };
  }

  const payloadMissing = missingSections.map((sec) => {
    const key = normalizeCategoryAliasKey(sec.sectionName);
    const samples = sampleProductsBySection?.get(key) || sampleProductsBySection?.get(sec.sectionName) || [];
    return {
      sectionName: sec.sectionName,
      subPaths: sec.subPaths,
      rowsCount: sec.rowsCount,
      assignedCatId: sec.assignedCatId,
      assignedCatNameAr: sec.assignedCatNameAr,
      sampleProducts: samples.slice(0, 5),
    };
  });

  let rawDecisions: any[] = [];
  let apiSummaryAr = '';
  try {
    const res = await authFetch('/api/admin/ai-category-tree-advisor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        missingSections: payloadMissing,
        existingCategories: CATEGORIES.map((c) => ({
          id: c.id,
          umbrellaId: c.umbrellaId,
          nameAr: c.nameAr,
          nameTr: c.nameTr,
        })),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.success && Array.isArray(data.decisions)) {
      rawDecisions = data.decisions;
      apiSummaryAr = data.summaryAr || '';
    }
  } catch (err) {
    console.warn('AI category tree advisor API fallback triggered:', err);
  }

  if (rawDecisions.length === 0) {
    rawDecisions = payloadMissing.map((sec) => {
      const assignedCat = CATEGORIES.find((c) => c.id === Number(sec.assignedCatId));
      const hasExistingMatch = Boolean(assignedCat && Number(sec.assignedCatId) > 1);
      if (hasExistingMatch && assignedCat) {
        return {
          sectionName: sec.sectionName,
          action: 'map_existing',
          targetCatId: assignedCat.id,
          umbrellaId: assignedCat.umbrellaId,
          nameAr: assignedCat.nameAr,
          nameTr: assignedCat.nameTr,
          nameEn: assignedCat.nameEn || assignedCat.nameTr,
          icon: assignedCat.icon || 'fa-folder-open',
          reasonAr: `تم ربط «${sec.sectionName}» تلقائياً بالقسم المعتمد «${assignedCat.nameAr}».`,
        };
      }
      return {
        sectionName: sec.sectionName,
        action: 'create_new',
        umbrellaId: assignedCat?.umbrellaId || 3,
        nameAr: sec.sectionName,
        nameTr: sec.sectionName,
        nameEn: sec.sectionName,
        icon: 'fa-folder-open',
        reasonAr: `تم إنشاء القسم الجديد «${sec.sectionName}» تلقائياً في شجرة المتجر.`,
      };
    });
  }

  // Load latest persisted tree overrides + custom categories (fallback to local cache if needed)
  let baseOverrides: Record<number, CategoryOverrideEntry> = loadLocalCategoryOverrides();
  let baseCustom: Category[] = loadLocalCustomCategories();
  try {
    const remote = await getDynamicCategoryTreeFromFirestore();
    if (remote) {
      baseOverrides = { ...baseOverrides, ...(remote.overridesMap || {}) };
      if (Array.isArray(remote.customCategories) && remote.customCategories.length > 0) {
        const mergedById = new Map<number, Category>();
        for (const c of baseCustom) mergedById.set(Number(c.id), c);
        for (const c of remote.customCategories) mergedById.set(Number(c.id), c);
        baseCustom = Array.from(mergedById.values());
      }
    }
  } catch (err) {
    console.warn('Fallback to local category overrides during AI tree sync:', err);
  }

  const nextOverrides: Record<number, CategoryOverrideEntry> = { ...baseOverrides };
  const nextCustom: Category[] = [...baseCustom];
  const sectionToCatIdMap = new Map<string, number>();
  const finalDecisions: CategoryTreeAdvisorDecision[] = [];

  let createdCount = 0;
  let renamedCount = 0;
  let mappedCount = 0;

  const appendAlias = (catId: number, aliasText: string) => {
    const clean = String(aliasText || '').trim();
    if (!clean) return;
    const prev = nextOverrides[catId] || {};
    const existingAliases = Array.isArray(prev.aliases) ? [...prev.aliases] : [];
    const normNew = normalizeCategoryAliasKey(clean);
    if (!existingAliases.some((a) => normalizeCategoryAliasKey(a) === normNew)) {
      existingAliases.push(clean);
    }
    nextOverrides[catId] = { ...prev, aliases: existingAliases };
  };

  for (const raw of rawDecisions) {
    const sectionName = String(raw?.sectionName || '').trim();
    if (!sectionName) continue;

    const action: 'create_new' | 'rename_existing' | 'map_existing' =
      raw.action === 'create_new' || raw.action === 'rename_existing' || raw.action === 'map_existing'
        ? raw.action
        : 'create_new';

    const umbId = Math.min(7, Math.max(1, Number(raw.umbrellaId) || 3));
    const umbObj = OFFICIAL_UMBRELLAS.find((u) => u.umbrellaId === umbId) || OFFICIAL_UMBRELLAS[2] || OFFICIAL_UMBRELLAS[0];
    const nameAr = String(raw.nameAr || sectionName).trim();
    const nameTr = String(raw.nameTr || nameAr).trim();
    const nameEn = String(raw.nameEn || nameTr || nameAr).trim();
    const icon = String(raw.icon || 'fa-folder-open').trim();
    const reasonAr = String(raw.reasonAr || '').trim();

    let resolvedCatId = Number(raw.targetCatId) || 0;

    if (action === 'create_new' || !resolvedCatId) {
      // Prevent duplicating an already existing category with the same normalized Arabic name
      const normName = normalizeCategoryAliasKey(nameAr);
      const duplicateExisting =
        CATEGORIES.find((c) => normalizeCategoryAliasKey(c.nameAr) === normName) ||
        nextCustom.find((c) => normalizeCategoryAliasKey(c.nameAr) === normName);

      if (duplicateExisting) {
        resolvedCatId = duplicateExisting.id;
        appendAlias(resolvedCatId, sectionName);
        mappedCount++;
        finalDecisions.push({
          sectionName,
          action: 'map_existing',
          targetCatId: resolvedCatId,
          resolvedCatId,
          umbrellaId: duplicateExisting.umbrellaId,
          nameAr: duplicateExisting.nameAr,
          nameTr: duplicateExisting.nameTr,
          nameEn: duplicateExisting.nameEn || duplicateExisting.nameTr,
          icon: duplicateExisting.icon || icon,
          reasonAr: reasonAr || `تم ربط القسم مباشرة بالقسم الموجود «${duplicateExisting.nameAr}».`,
        });
      } else {
        resolvedCatId = allocateNextCustomCategoryId(nextCustom);
        const newCat: Category = {
          id: resolvedCatId,
          umbrellaId: umbObj.umbrellaId,
          umbrellaNameAr: umbObj.nameAr,
          umbrellaNameTr: umbObj.nameTr,
          nameAr,
          nameTr,
          nameEn,
          icon: icon.startsWith('fa-') ? icon : 'fa-folder-open',
        };
        nextCustom.push(newCat);
        appendAlias(resolvedCatId, sectionName);
        if (nameAr !== sectionName) appendAlias(resolvedCatId, nameAr);
        createdCount++;
        finalDecisions.push({
          sectionName,
          action: 'create_new',
          resolvedCatId,
          umbrellaId: umbObj.umbrellaId,
          nameAr,
          nameTr,
          nameEn,
          icon: newCat.icon,
          reasonAr,
        });
      }
    } else if (action === 'rename_existing') {
      const existingCustomIdx = nextCustom.findIndex((c) => c.id === resolvedCatId);
      if (existingCustomIdx >= 0) {
        nextCustom[existingCustomIdx] = {
          ...nextCustom[existingCustomIdx],
          nameAr,
          nameTr,
          nameEn,
          icon: icon.startsWith('fa-') ? icon : nextCustom[existingCustomIdx].icon,
          umbrellaId: umbObj.umbrellaId,
          umbrellaNameAr: umbObj.nameAr,
          umbrellaNameTr: umbObj.nameTr,
        };
      }
      nextOverrides[resolvedCatId] = {
        ...(nextOverrides[resolvedCatId] || {}),
        nameAr,
        nameTr,
        nameEn,
        icon: icon.startsWith('fa-') ? icon : nextOverrides[resolvedCatId]?.icon,
        umbrellaId: umbObj.umbrellaId,
      };
      appendAlias(resolvedCatId, sectionName);
      appendAlias(resolvedCatId, nameAr);
      renamedCount++;
      finalDecisions.push({
        sectionName,
        action: 'rename_existing',
        targetCatId: resolvedCatId,
        resolvedCatId,
        umbrellaId: umbObj.umbrellaId,
        nameAr,
        nameTr,
        nameEn,
        icon,
        reasonAr,
      });
    } else {
      // map_existing: teach the tree this alias so future uploads match cleanly without false warnings
      appendAlias(resolvedCatId, sectionName);
      mappedCount++;
      const existingCat = CATEGORIES.find((c) => c.id === resolvedCatId);
      finalDecisions.push({
        sectionName,
        action: 'map_existing',
        targetCatId: resolvedCatId,
        resolvedCatId,
        umbrellaId: existingCat?.umbrellaId || umbObj.umbrellaId,
        nameAr: existingCat?.nameAr || nameAr,
        nameTr: existingCat?.nameTr || nameTr,
        nameEn: existingCat?.nameEn || nameEn,
        icon: existingCat?.icon || icon,
        reasonAr,
      });
    }

    sectionToCatIdMap.set(normalizeCategoryAliasKey(sectionName), resolvedCatId);
    sectionToCatIdMap.set(sectionName, resolvedCatId);
  }

  // Apply live to runtime immediately + persist to localStorage & Firestore
  applyDynamicCategoriesToRuntime(nextOverrides, nextCustom);
  await saveCategoryOverridesToFirestore(nextOverrides, nextCustom);

  return {
    summaryAr:
      apiSummaryAr ||
      `تم تحديث شجرة المتجر تلقائياً: إضافة ${createdCount} قسم جديد، تحديث ${renamedCount} قسم، وربط ${mappedCount} قسم.`,
    decisions: finalDecisions,
    sectionToCatIdMap,
    createdCount,
    renamedCount,
    mappedCount,
  };
}
