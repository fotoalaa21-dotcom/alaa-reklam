import React, { useMemo, useState, useEffect } from 'react';
import { CATEGORIES, OFFICIAL_UMBRELLAS } from '../constants';
import { Category, Lang } from '../types';
import {
  allocateNextCustomCategoryId,
  applyDynamicCategoriesToRuntime,
  CategoryOverrideEntry,
  loadLocalCategoryOverrides,
  loadLocalCustomCategories,
  normalizeCategoryAliasKey,
} from '../utils/categoryTreeSync';
import {
  getDynamicCategoryTreeFromFirestore,
  saveCategoryOverridesToFirestore
} from '../adminFirebaseService';
import {
  getCuratedSubFoldersForCategory,
  CuratedSubFolderMeta,
  DIRECT_CATEGORY_MERGE_TARGET,
} from '../utils/productFolderGrouping';

export interface SheetCategoryStatsRow {
  _uid: string;
  _catId: number;
  _kind: 'category_header' | 'product' | 'variant';
  _deleted?: boolean;
  _subFolderTitle?: string;
  subCatName: string;
}

export type TreeChangeEvent =
  | {
      action: 'rename';
      catId: number;
      oldNameAr: string;
      newNameAr: string;
      umbrellaId: number;
    }
  | {
      action: 'create';
      catId: number;
      newNameAr: string;
      umbrellaId: number;
    }
  | {
      action: 'merge_category';
      sourceCatId: number;
      sourceCatNameAr: string;
      targetCatId: number;
      targetCatNameAr: string;
      keepAsSubFolder: boolean;
      subFolderTitleAr?: string;
    }
  | {
      action: 'rename_folder';
      catId: number;
      catNameAr: string;
      folderId: string;
      isCurated: boolean;
      oldTitleAr: string;
      newTitleAr: string;
      newTitleTr?: string;
    }
  | {
      action: 'merge_folder';
      sourceCatId: number;
      sourceCatNameAr: string;
      sourceFolderId: string;
      sourceIsCurated: boolean;
      sourceTitleAr: string;
      targetMode: 'folder' | 'direct_category' | 'other_category';
      targetCatId: number;
      targetCatNameAr: string;
      targetFolderTitleAr?: string;
    };

interface UnifiedFolderDisplayItem {
  id: string; // curated rule id OR `custom::${titleAr}`
  titleAr: string;
  titleTr: string;
  isCurated: boolean;
  count: number;
}

interface AdminTreeFolderGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Lang;
  rows: SheetCategoryStatsRow[];
  categoriesTick: number;
  onTreeChanged: (info: TreeChangeEvent) => Promise<void> | void;
  onFilterToCategory?: (catId: number) => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const AdminTreeFolderGuideModal: React.FC<AdminTreeFolderGuideModalProps> = ({
  isOpen,
  onClose,
  lang,
  rows,
  categoriesTick,
  onTreeChanged,
  onFilterToCategory,
  showToast,
}) => {
  const [search, setSearch] = useState('');
  const [expandedUmbrellas, setExpandedUmbrellas] = useState<Record<number, boolean>>({
    1: true,
    2: true,
    3: true,
    4: true,
    5: true,
    6: true,
    7: true,
    8: true,
  });

  // Inline category rename state
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [editNameAr, setEditNameAr] = useState('');
  const [editNameTr, setEditNameTr] = useState('');

  // Inline category merge state
  const [mergingCatId, setMergingCatId] = useState<number | null>(null);
  const [mergeTargetCatId, setMergeTargetCatId] = useState<number>(0);
  const [mergeCatKeepAsFolder, setMergeCatKeepAsFolder] = useState<boolean>(false);

  // Inline folder rename state
  const [editingFolderKey, setEditingFolderKey] = useState<string | null>(null);
  const [editFolderTitleAr, setEditFolderTitleAr] = useState('');
  const [editFolderTitleTr, setEditFolderTitleTr] = useState('');

  // Inline folder merge state
  const [mergingFolderKey, setMergingFolderKey] = useState<string | null>(null);
  const [folderMergeMode, setFolderMergeMode] = useState<'folder' | 'direct_category' | 'other_category'>('folder');
  const [folderMergeTargetId, setFolderMergeTargetId] = useState<string>('');
  const [folderMergeTargetCatId, setFolderMergeTargetCatId] = useState<number>(0);
  const [folderMergeKeepNameInOtherCat, setFolderMergeKeepNameInOtherCat] = useState<boolean>(true);

  const [isSavingTree, setIsSavingTree] = useState(false);

  // Add new tree category state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newUmbrellaId, setNewUmbrellaId] = useState<number>(3);
  const [newNameAr, setNewNameAr] = useState('');
  const [newNameTr, setNewNameTr] = useState('');

  // Copy feedback
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setEditingCatId(null);
      setMergingCatId(null);
      setEditingFolderKey(null);
      setMergingFolderKey(null);
      setShowAddForm(false);
    }
  }, [isOpen]);

  // Count main products per category and per folder (both curated & custom explicit `>` sub-folders)
  const { catProductCounts, folderProductCounts, customFoldersByCat } = useMemo(() => {
    const cMap = new Map<number, number>();
    const fMap = new Map<string, number>();
    const customByCat = new Map<number, Set<string>>();

    for (const r of rows) {
      if (r._deleted || r._kind !== 'product') continue;
      cMap.set(r._catId, (cMap.get(r._catId) || 0) + 1);

      let folderName = (r._subFolderTitle || '').trim();
      if (!folderName && r.subCatName && r.subCatName.includes('>')) {
        const primary = r.subCatName.split(/\s*[,،]\s*/)[0] || '';
        const parts = primary.split('>').map((s) => s.trim()).filter(Boolean);
        if (parts.length >= 2) {
          folderName = parts[parts.length - 1];
        }
      }

      if (folderName) {
        const key = `${r._catId}::${folderName}`;
        fMap.set(key, (fMap.get(key) || 0) + 1);
        if (!customByCat.has(r._catId)) customByCat.set(r._catId, new Set<string>());
        customByCat.get(r._catId)!.add(folderName);
      }
    }
    return { catProductCounts: cMap, folderProductCounts: fMap, customFoldersByCat: customByCat };
  }, [rows]);

  // Build unified folder list per category (active curated folders + custom explicit sub-folders)
  const getUnifiedFoldersForCategory = (catId: number): UnifiedFolderDisplayItem[] => {
    const curated: CuratedSubFolderMeta[] = getCuratedSubFoldersForCategory(catId);
    const items: UnifiedFolderDisplayItem[] = curated.map((f) => ({
      id: f.id,
      titleAr: f.titleAr,
      titleTr: f.titleTr,
      isCurated: true,
      count: folderProductCounts.get(`${catId}::${f.titleAr}`) || 0,
    }));

    const seenTitles = new Set(items.map((i) => i.titleAr.trim().toLowerCase()));
    const customSet = customFoldersByCat.get(catId);
    if (customSet) {
      customSet.forEach((title) => {
        const norm = title.trim().toLowerCase();
        if (!norm || seenTitles.has(norm)) return;
        seenTitles.add(norm);
        items.push({
          id: `custom::${title}`,
          titleAr: title,
          titleTr: title,
          isCurated: false,
          count: folderProductCounts.get(`${catId}::${title}`) || 0,
        });
      });
    }
    return items;
  };

  const categoriesByUmbrella = useMemo(() => {
    const q = search.trim().toLowerCase();
    return OFFICIAL_UMBRELLAS.map((umb) => {
      const cats = CATEGORIES.filter((c) => {
        if (c.umbrellaId !== umb.umbrellaId) return false;
        if (!q) return true;
        const folders = getUnifiedFoldersForCategory(c.id);
        return (
          c.nameAr.toLowerCase().includes(q) ||
          c.nameTr.toLowerCase().includes(q) ||
          String(c.id) === q ||
          folders.some((f) => f.titleAr.toLowerCase().includes(q) || f.titleTr.toLowerCase().includes(q))
        );
      });
      return { umbrella: umb, cats };
    }).filter((grp) => grp.cats.length > 0 || !q);
  }, [search, categoriesTick, rows]);

  const handleCopyText = async (text: string, key: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
      showToast(lang === 'ar' ? `📋 تم نسخ: ${text}` : `📋 Kopyalandı: ${text}`, 'info');
    } catch {
      showToast(lang === 'ar' ? 'تعذر النسخ التلقائي' : 'Kopyalanamadı', 'error');
    }
  };

  const loadLatestTreeConfig = async (): Promise<{
    overrides: Record<number, CategoryOverrideEntry>;
    custom: Category[];
  }> => {
    let baseOverrides: Record<number, CategoryOverrideEntry> = loadLocalCategoryOverrides();
    let baseCustom: Category[] = loadLocalCustomCategories();
    try {
      const remote = await getDynamicCategoryTreeFromFirestore();
      if (remote) {
        baseOverrides = { ...baseOverrides, ...(remote.overridesMap || {}) };
        if (Array.isArray(remote.customCategories) && remote.customCategories.length > 0) {
          const merged = new Map<number, Category>();
          for (const c of baseCustom) merged.set(Number(c.id), c);
          for (const c of remote.customCategories) merged.set(Number(c.id), c);
          baseCustom = Array.from(merged.values());
        }
      }
    } catch (err) {
      console.warn('Fallback to local category overrides:', err);
    }
    return { overrides: baseOverrides, custom: baseCustom };
  };

  // 1) Rename Main Tree Category (synced across Firestore settings + all products + storefront)
  const handleSaveRename = async (cat: Category) => {
    const cleanAr = editNameAr.trim();
    const cleanTr = editNameTr.trim() || cat.nameTr;
    if (!cleanAr) return;
    if (cleanAr === cat.nameAr && cleanTr === cat.nameTr) {
      setEditingCatId(null);
      return;
    }

    setIsSavingTree(true);
    try {
      const oldNameAr = cat.nameAr;
      const { overrides, custom } = await loadLatestTreeConfig();

      const prevEntry = overrides[cat.id] || {};
      const existingAliases = Array.isArray(prevEntry.aliases) ? [...prevEntry.aliases] : [];
      const addAlias = (txt: string) => {
        const norm = normalizeCategoryAliasKey(txt);
        if (norm && !existingAliases.some((a) => normalizeCategoryAliasKey(a) === norm)) {
          existingAliases.push(txt);
        }
      };
      addAlias(oldNameAr);
      addAlias(cleanAr);

      const nextOverrides: Record<number, CategoryOverrideEntry> = {
        ...overrides,
        [cat.id]: {
          ...prevEntry,
          nameAr: cleanAr,
          nameTr: cleanTr,
          umbrellaId: cat.umbrellaId,
          aliases: existingAliases,
        },
      };

      const nextCustom = custom.map((c) =>
        c.id === cat.id ? { ...c, nameAr: cleanAr, nameTr: cleanTr } : c
      );

      applyDynamicCategoriesToRuntime(nextOverrides, nextCustom);
      await saveCategoryOverridesToFirestore(nextOverrides, nextCustom);

      await onTreeChanged({
        action: 'rename',
        catId: cat.id,
        oldNameAr,
        newNameAr: cleanAr,
        umbrellaId: cat.umbrellaId || 1,
      });

      setEditingCatId(null);
      showToast(
        lang === 'ar'
          ? `✅ تم تعديل اسم القسم إلى «${cleanAr}» ومزامنته مع جميع المنتجات والمتجر فوراً!`
          : `✅ Kategori adı «${cleanTr}» olarak güncellendi ve senkronize edildi!`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || (lang === 'ar' ? 'تعذر حفظ تعديل اسم الشجرة' : 'Kaydedilemedi'), 'error');
    } finally {
      setIsSavingTree(false);
    }
  };

  // 2) Merge Entire Main Category into another Target Category
  const handleConfirmMergeCategory = async (sourceCat: Category) => {
    if (!mergeTargetCatId || mergeTargetCatId === sourceCat.id) return;
    const targetCat = CATEGORIES.find((c) => c.id === mergeTargetCatId);
    if (!targetCat) return;

    setIsSavingTree(true);
    try {
      const { overrides, custom } = await loadLatestTreeConfig();
      const prevSource = overrides[sourceCat.id] || {};
      const prevTarget = overrides[targetCat.id] || {};

      const targetAliases = Array.isArray(prevTarget.aliases) ? [...prevTarget.aliases] : [];
      const addTargetAlias = (txt: string) => {
        const norm = normalizeCategoryAliasKey(txt);
        if (norm && !targetAliases.some((a) => normalizeCategoryAliasKey(a) === norm)) {
          targetAliases.push(txt);
        }
      };
      addTargetAlias(sourceCat.nameAr);
      if (sourceCat.nameTr) addTargetAlias(sourceCat.nameTr);
      if (Array.isArray(prevSource.aliases)) {
        prevSource.aliases.forEach(addTargetAlias);
      }

      const nextOverrides: Record<number, CategoryOverrideEntry> = {
        ...overrides,
        [sourceCat.id]: {
          ...prevSource,
          nameAr: sourceCat.nameAr,
          nameTr: sourceCat.nameTr,
          mergedIntoCatId: targetCat.id,
        },
        [targetCat.id]: {
          ...prevTarget,
          nameAr: prevTarget.nameAr || targetCat.nameAr,
          nameTr: prevTarget.nameTr || targetCat.nameTr,
          umbrellaId: targetCat.umbrellaId,
          aliases: targetAliases,
        },
      };

      const nextCustom = custom.filter((c) => c.id !== sourceCat.id);

      applyDynamicCategoriesToRuntime(nextOverrides, nextCustom);
      await saveCategoryOverridesToFirestore(nextOverrides, nextCustom);

      await onTreeChanged({
        action: 'merge_category',
        sourceCatId: sourceCat.id,
        sourceCatNameAr: sourceCat.nameAr,
        targetCatId: targetCat.id,
        targetCatNameAr: targetCat.nameAr,
        keepAsSubFolder: mergeCatKeepAsFolder,
        subFolderTitleAr: mergeCatKeepAsFolder ? sourceCat.nameAr : undefined,
      });

      setMergingCatId(null);
      setMergeTargetCatId(0);
      showToast(
        lang === 'ar'
          ? `🔀 تم دمج «${sourceCat.nameAr}» داخل «${targetCat.nameAr}» ونقل جميع المنتجات ومزامنة المتجر بنجاح!`
          : `🔀 «${sourceCat.nameTr}» → «${targetCat.nameTr}» birleştirildi!`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || (lang === 'ar' ? 'تعذر دمج القسم' : 'Birleştirme başarısız'), 'error');
    } finally {
      setIsSavingTree(false);
    }
  };

  // 3) Rename Sub-Folder (Curated OR Custom) — synced everywhere!
  const handleSaveFolderRename = async (cat: Category, folder: UnifiedFolderDisplayItem) => {
    const cleanAr = editFolderTitleAr.trim();
    const cleanTr = editFolderTitleTr.trim() || folder.titleTr || cleanAr;
    if (!cleanAr) return;
    if (cleanAr === folder.titleAr && cleanTr === folder.titleTr) {
      setEditingFolderKey(null);
      return;
    }

    setIsSavingTree(true);
    try {
      const { overrides, custom } = await loadLatestTreeConfig();
      const prevCatEntry = overrides[cat.id] || {};
      const prevFolderOverrides = { ...(prevCatEntry.folderOverrides || {}) };

      if (folder.isCurated) {
        prevFolderOverrides[folder.id] = {
          ...(prevFolderOverrides[folder.id] || {}),
          titleAr: cleanAr,
          titleTr: cleanTr,
        };
      } else {
        // Store mapping for old custom folder name so any stale references resolve to the new title too
        prevFolderOverrides[`custom::${folder.titleAr}`] = {
          ...(prevFolderOverrides[`custom::${folder.titleAr}`] || {}),
          titleAr: cleanAr,
          titleTr: cleanTr,
        };
        // Also ensure the new title itself has clean metadata (and isn't accidentally hidden/merged from an earlier op)
        if (prevFolderOverrides[`custom::${cleanAr}`]) {
          delete prevFolderOverrides[`custom::${cleanAr}`];
        }
      }

      const nextOverrides: Record<number, CategoryOverrideEntry> = {
        ...overrides,
        [cat.id]: {
          ...prevCatEntry,
          folderOverrides: prevFolderOverrides,
        },
      };

      applyDynamicCategoriesToRuntime(nextOverrides, custom);
      await saveCategoryOverridesToFirestore(nextOverrides, custom);

      await onTreeChanged({
        action: 'rename_folder',
        catId: cat.id,
        catNameAr: cat.nameAr,
        folderId: folder.id,
        isCurated: folder.isCurated,
        oldTitleAr: folder.titleAr,
        newTitleAr: cleanAr,
        newTitleTr: cleanTr,
      });

      setEditingFolderKey(null);
      showToast(
        lang === 'ar'
          ? `✅ تم تعديل اسم المجلد إلى «${cleanAr}» ومزامنته في الجدول والمتجر وقاعدة البيانات!`
          : `✅ Klasör adı «${cleanTr}» olarak güncellendi ve senkronize edildi!`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || (lang === 'ar' ? 'تعذر تعديل اسم المجلد' : 'Klasör adı güncellenemedi'), 'error');
    } finally {
      setIsSavingTree(false);
    }
  };

  // 4) Merge Sub-Folder (into another folder in same cat, dissolve into parent cat, OR move into another cat)
  const handleConfirmMergeFolder = async (
    cat: Category,
    sourceFolder: UnifiedFolderDisplayItem,
    siblingFolders: UnifiedFolderDisplayItem[]
  ) => {
    setIsSavingTree(true);
    try {
      const { overrides, custom } = await loadLatestTreeConfig();
      const prevCatEntry = overrides[cat.id] || {};
      const prevFolderOverrides = { ...(prevCatEntry.folderOverrides || {}) };
      const sourceOverrideKey = sourceFolder.isCurated ? sourceFolder.id : `custom::${sourceFolder.titleAr}`;

      let targetCat = cat;
      let targetFolderTitleAr: string | undefined = undefined;

      if (folderMergeMode === 'folder') {
        const targetSibling = siblingFolders.find((f) => f.id === folderMergeTargetId && f.id !== sourceFolder.id);
        if (!targetSibling) {
          showToast(lang === 'ar' ? 'اختر المجلد الهدف أولاً' : 'Hedef klasörü seçin', 'error');
          setIsSavingTree(false);
          return;
        }
        targetFolderTitleAr = targetSibling.titleAr;
        prevFolderOverrides[sourceOverrideKey] = {
          ...(prevFolderOverrides[sourceOverrideKey] || {}),
          mergedIntoFolderId: targetSibling.id,
          mergedIntoTitleAr: targetSibling.titleAr,
        };
      } else if (folderMergeMode === 'direct_category') {
        targetFolderTitleAr = undefined;
        prevFolderOverrides[sourceOverrideKey] = {
          ...(prevFolderOverrides[sourceOverrideKey] || {}),
          mergedIntoFolderId: DIRECT_CATEGORY_MERGE_TARGET,
          mergedIntoTitleAr: '',
        };
      } else if (folderMergeMode === 'other_category') {
        const otherCat = CATEGORIES.find((c) => c.id === folderMergeTargetCatId && c.id !== cat.id);
        if (!otherCat) {
          showToast(lang === 'ar' ? 'اختر القسم الهدف أولاً' : 'Hedef kategoriyi seçin', 'error');
          setIsSavingTree(false);
          return;
        }
        targetCat = otherCat;
        targetFolderTitleAr = folderMergeKeepNameInOtherCat ? sourceFolder.titleAr : undefined;
        // Hide/dissolve the emptied folder inside the old category so it doesn't linger empty
        prevFolderOverrides[sourceOverrideKey] = {
          ...(prevFolderOverrides[sourceOverrideKey] || {}),
          mergedIntoFolderId: DIRECT_CATEGORY_MERGE_TARGET,
          mergedIntoCatId: otherCat.id,
          hidden: true,
        };
      }

      const nextOverrides: Record<number, CategoryOverrideEntry> = {
        ...overrides,
        [cat.id]: {
          ...prevCatEntry,
          folderOverrides: prevFolderOverrides,
        },
      };

      applyDynamicCategoriesToRuntime(nextOverrides, custom);
      await saveCategoryOverridesToFirestore(nextOverrides, custom);

      await onTreeChanged({
        action: 'merge_folder',
        sourceCatId: cat.id,
        sourceCatNameAr: cat.nameAr,
        sourceFolderId: sourceFolder.id,
        sourceIsCurated: sourceFolder.isCurated,
        sourceTitleAr: sourceFolder.titleAr,
        targetMode: folderMergeMode,
        targetCatId: targetCat.id,
        targetCatNameAr: targetCat.nameAr,
        targetFolderTitleAr,
      });

      setMergingFolderKey(null);
      setFolderMergeTargetId('');
      setFolderMergeTargetCatId(0);
      showToast(
        lang === 'ar'
          ? folderMergeMode === 'direct_category'
            ? `🔀 تم فك المجلد «${sourceFolder.titleAr}» ودمج منتجاته مباشرة داخل «${cat.nameAr}» ومزامنة المتجر!`
            : `🔀 تم دمج المجلد «${sourceFolder.titleAr}» داخل «${targetFolderTitleAr ? `${targetCat.nameAr} > ${targetFolderTitleAr}` : targetCat.nameAr}» ومزامنة جميع المنتجات!`
          : `🔀 Klasör başarıyla birleştirildi ve senkronize edildi!`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || (lang === 'ar' ? 'تعذر دمج المجلد' : 'Klasör birleştirilemedi'), 'error');
    } finally {
      setIsSavingTree(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAr = newNameAr.trim();
    if (!cleanAr) return;
    const cleanTr = newNameTr.trim() || cleanAr;

    // Prevent duplicate name
    const normNew = normalizeCategoryAliasKey(cleanAr);
    const existing = CATEGORIES.find((c) => normalizeCategoryAliasKey(c.nameAr) === normNew);
    if (existing) {
      showToast(
        lang === 'ar'
          ? `هذا القسم موجود مسبقاً باسم «${existing.nameAr}» (#${existing.id})`
          : `Bu kategori zaten mevcut: ${existing.nameTr}`,
        'info'
      );
      return;
    }

    setIsSavingTree(true);
    try {
      const { overrides, custom } = await loadLatestTreeConfig();
      const umb =
        OFFICIAL_UMBRELLAS.find((u) => u.umbrellaId === newUmbrellaId) ||
        OFFICIAL_UMBRELLAS[2] ||
        OFFICIAL_UMBRELLAS[0];

      const newId = allocateNextCustomCategoryId(custom);
      const createdCat: Category = {
        id: newId,
        umbrellaId: umb.umbrellaId,
        umbrellaNameAr: umb.nameAr,
        umbrellaNameTr: umb.nameTr,
        nameAr: cleanAr,
        nameTr: cleanTr,
        nameEn: cleanTr,
        icon: 'fa-folder-open',
      };

      const nextCustom = [...custom, createdCat];
      const nextOverrides: Record<number, CategoryOverrideEntry> = {
        ...overrides,
        [newId]: {
          nameAr: cleanAr,
          nameTr: cleanTr,
          umbrellaId: umb.umbrellaId,
          aliases: [cleanAr],
        },
      };

      applyDynamicCategoriesToRuntime(nextOverrides, nextCustom);
      await saveCategoryOverridesToFirestore(nextOverrides, nextCustom);

      await onTreeChanged({
        action: 'create',
        catId: newId,
        newNameAr: cleanAr,
        umbrellaId: umb.umbrellaId,
      });

      setNewNameAr('');
      setNewNameTr('');
      setShowAddForm(false);
      setExpandedUmbrellas((prev) => ({ ...prev, [umb.umbrellaId]: true }));
      showToast(
        lang === 'ar'
          ? `🌳 تمت إضافة القسم الجديد «${cleanAr}» إلى المظلة ${umb.umbrellaId} بنجاح!`
          : `🌳 Yeni kategori «${cleanTr}» eklendi!`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || (lang === 'ar' ? 'تعذر إضافة القسم الجديد' : 'Eklenemedi'), 'error');
    } finally {
      setIsSavingTree(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[10020] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-orange-500/20 border border-orange-400/40 text-orange-300 flex items-center justify-center shrink-0">
              <i className="fas fa-sitemap text-lg"></i>
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-black truncate">
                {lang === 'ar' ? 'دليل وتعديل ودمج الشجرة والمجلدات الفرعية' : 'Mağaza Kategori Ağacı & Klasör Yönetimi'}
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                {lang === 'ar'
                  ? 'أي تعديل اسم أو دمج لقسم أو مجلد هنا يتزامن تلقائياً مع جميع المنتجات والجدول وقاعدة البيانات وواجهة المتجر فوراً.'
                  : 'Kategori veya alt klasör adı değişiklikleri ve birleştirmeler tüm ürünlerle ve mağazayla anında senkronize olur.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        {/* Formula Explanation Strip + Toolbar */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-blue-50/80 border border-blue-200 rounded-xl px-3.5 py-2 text-xs text-blue-950">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-black text-blue-800">
                <i className="fas fa-arrows-rotate ms-1"></i>
                {lang === 'ar' ? 'مزامنة شاملة فورية:' : 'Anlık Tam Senkronizasyon:'}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-slate-800 text-white font-bold text-[11px]">
                🌳 اسم الشجرة
              </span>
              <span className="font-black text-slate-400">&gt;</span>
              <span className="px-2 py-0.5 rounded-md bg-orange-100 text-orange-900 border border-orange-300 font-bold text-[11px]">
                📂 اسم المجلد (تعديل + دمج)
              </span>
            </div>
            <span className="text-[11px] font-semibold text-blue-800">
              {lang === 'ar'
                ? '💡 التعديل والدمج يحدّث كل الأقسام والمنتجات تلقائياً بدون إعادة رفع الإكسل!'
                : '💡 Değişiklikler tüm ürünlere ve mağazaya otomatik yansır!'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <i className="fas fa-search absolute start-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none"></i>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={lang === 'ar' ? 'ابحث باسم الشجرة أو المجلد الفرعي...' : 'Kategori veya klasör ara...'}
                className="w-full h-9 ps-9 pe-3 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:outline-hidden focus:border-orange-500"
              />
            </div>

            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="h-9 px-3.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-2xs transition"
            >
              <i className={`fas ${showAddForm ? 'fa-minus' : 'fa-plus'}`}></i>
              <span>{lang === 'ar' ? 'إضافة قسم جديد للشجرة' : 'Yeni Kategori Ekle'}</span>
            </button>
          </div>

          {/* Add New Category Form */}
          {showAddForm && (
            <form
              onSubmit={handleCreateCategory}
              className="p-3.5 bg-white border-2 border-orange-200 rounded-xl grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
            >
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-black text-slate-700 mb-1">
                  {lang === 'ar' ? 'اختر المظلة الرئيسية (1 - 8)' : 'Ana Grup (1 - 8)'}
                </label>
                <select
                  value={newUmbrellaId}
                  onChange={(e) => setNewUmbrellaId(Number(e.target.value))}
                  className="w-full h-9 px-2.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-800"
                >
                  {OFFICIAL_UMBRELLAS.map((u) => (
                    <option key={u.umbrellaId} value={u.umbrellaId}>
                      {lang === 'ar' ? `المظلة ${u.umbrellaId}: ${u.shortNameAr}` : `${u.umbrellaId}. ${u.shortNameTr}`}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-black text-slate-700 mb-1">
                  {lang === 'ar' ? 'اسم القسم الجديد (بالعربي) *' : 'Yeni Kategori Adı (AR) *'}
                </label>
                <input
                  type="text"
                  required
                  value={newNameAr}
                  onChange={(e) => setNewNameAr(e.target.value)}
                  placeholder={lang === 'ar' ? 'مثال: ستاندات الأكريليك والواجهات' : 'Kategori adı...'}
                  className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-hidden focus:border-orange-500"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  {lang === 'ar' ? 'بالتركي (اختياري)' : 'Türkçe Adı'}
                </label>
                <input
                  type="text"
                  value={newNameTr}
                  onChange={(e) => setNewNameTr(e.target.value)}
                  placeholder="Türkçe..."
                  className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:outline-hidden focus:border-orange-500"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={isSavingTree || !newNameAr.trim()}
                  className="w-full h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
                >
                  {isSavingTree
                    ? lang === 'ar' ? 'جاري الحفظ...' : 'Kaydediliyor...'
                    : lang === 'ar' ? 'حفظ وإضافة ✓' : 'Kaydet ✓'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Body: All 8 Umbrellas + Categories + Curated & Custom Sub-Folders */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 custom-scrollbar bg-slate-50/40">
          {categoriesByUmbrella.map(({ umbrella, cats }) => {
            const isExp = expandedUmbrellas[umbrella.umbrellaId] !== false;
            return (
              <div key={umbrella.umbrellaId} className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedUmbrellas((prev) => ({ ...prev, [umbrella.umbrellaId]: !isExp }))
                  }
                  className="w-full px-4 py-2.5 bg-slate-100/80 hover:bg-slate-100 border-b border-slate-200 flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-black">
                      {lang === 'ar' ? `المظلة ${umbrella.umbrellaId}` : `Grup ${umbrella.umbrellaId}`}
                    </span>
                    <span className="text-xs sm:text-sm font-black text-slate-900">
                      {lang === 'ar' ? umbrella.nameAr : umbrella.nameTr}
                    </span>
                    <span className="text-[11px] font-bold text-slate-500">
                      ({cats.length} {lang === 'ar' ? 'قسم' : 'kategori'})
                    </span>
                  </div>
                  <i className={`fas fa-chevron-${isExp ? 'up' : 'down'} text-slate-400 text-xs`}></i>
                </button>

                {isExp && (
                  <div className="divide-y divide-slate-100">
                    {cats.map((cat) => {
                      const prodCount = catProductCounts.get(cat.id) || 0;
                      const unifiedFolders = getUnifiedFoldersForCategory(cat.id);
                      const isEditingThis = editingCatId === cat.id;
                      const isMergingThis = mergingCatId === cat.id;

                      return (
                        <div key={cat.id} className="px-4 py-3 hover:bg-slate-50/60 transition">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            {isEditingThis ? (
                              <div className="flex-1 flex flex-wrap items-center gap-2">
                                <input
                                  type="text"
                                  autoFocus
                                  value={editNameAr}
                                  onChange={(e) => setEditNameAr(e.target.value)}
                                  className="flex-1 min-w-[200px] h-8 px-2.5 bg-white border-2 border-orange-500 rounded-lg text-xs font-black text-slate-900 focus:outline-hidden"
                                  placeholder={lang === 'ar' ? 'اسم الشجرة بالعربي' : 'Arapça ad'}
                                />
                                <input
                                  type="text"
                                  value={editNameTr}
                                  onChange={(e) => setEditNameTr(e.target.value)}
                                  className="w-48 h-8 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 focus:outline-hidden"
                                  placeholder="Türkçe"
                                />
                                <button
                                  type="button"
                                  disabled={isSavingTree || !editNameAr.trim()}
                                  onClick={() => handleSaveRename(cat)}
                                  className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
                                >
                                  {isSavingTree
                                    ? (lang === 'ar' ? 'جاري المزامنة...' : 'Kaydediliyor...')
                                    : (lang === 'ar' ? 'حفظ ومزامنة الكل ✓' : 'Kaydet & Eşitle ✓')}
                                </button>
                                <button
                                  type="button"
                                  disabled={isSavingTree}
                                  onClick={() => setEditingCatId(null)}
                                  className="h-8 px-2.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                                >
                                  {lang === 'ar' ? 'إلغاء' : 'İptal'}
                                </button>
                              </div>
                            ) : (
                              <>
                                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                  <span className="font-mono text-[10px] font-black px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200 shrink-0">
                                    #{cat.id}
                                  </span>
                                  <span className="text-xs sm:text-[13px] font-black text-slate-900">
                                    🌳 {cat.nameAr}
                                  </span>
                                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                                    {prodCount} {lang === 'ar' ? 'منتج' : 'ürün'}
                                  </span>
                                  {unifiedFolders.length > 0 && (
                                    <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-orange-50 text-orange-800 border border-orange-200 shrink-0">
                                      📂 {unifiedFolders.length} {lang === 'ar' ? 'مجلد' : 'klasör'}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => handleCopyText(cat.nameAr, `cat-${cat.id}`)}
                                    className="h-7 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
                                    title={lang === 'ar' ? 'نسخ اسم الشجرة للصقه في الإكسل' : 'Kategori adını kopyala'}
                                  >
                                    <i className={`fas ${copiedKey === `cat-${cat.id}` ? 'fa-check text-emerald-600' : 'fa-copy'} text-[10px]`}></i>
                                    <span>{copiedKey === `cat-${cat.id}` ? (lang === 'ar' ? 'تم النسخ' : 'Kopyalandı') : (lang === 'ar' ? 'نسخ الاسم' : 'Kopyala')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setMergingCatId(null);
                                      setEditingFolderKey(null);
                                      setMergingFolderKey(null);
                                      setEditingCatId(cat.id);
                                      setEditNameAr(cat.nameAr);
                                      setEditNameTr(cat.nameTr);
                                    }}
                                    className="h-7 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-black flex items-center gap-1 cursor-pointer transition"
                                  >
                                    <i className="fas fa-pen text-[10px]"></i>
                                    <span>{lang === 'ar' ? 'تعديل اسم الشجرة' : 'Yeniden Adlandır'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingCatId(null);
                                      setEditingFolderKey(null);
                                      setMergingFolderKey(null);
                                      if (isMergingThis) {
                                        setMergingCatId(null);
                                      } else {
                                        const fallbackTarget = CATEGORIES.find((c) => c.id !== cat.id && c.umbrellaId === cat.umbrellaId) || CATEGORIES.find((c) => c.id !== cat.id);
                                        setMergingCatId(cat.id);
                                        setMergeTargetCatId(fallbackTarget?.id || 0);
                                        setMergeCatKeepAsFolder(false);
                                      }
                                    }}
                                    className={`h-7 px-2.5 rounded-lg border text-[11px] font-black flex items-center gap-1 cursor-pointer transition ${
                                      isMergingThis
                                        ? 'bg-purple-600 text-white border-purple-600'
                                        : 'bg-purple-50 hover:bg-purple-100 text-purple-800 border-purple-200'
                                    }`}
                                    title={lang === 'ar' ? 'دمج هذا القسم ومنتجاته داخل قسم آخر مع مزامنة شاملة' : 'Bu kategoriyi başka kategoriyle birleştir'}
                                  >
                                    <i className="fas fa-code-merge text-[10px]"></i>
                                    <span>{lang === 'ar' ? 'دمج القسم' : 'Birleştir'}</span>
                                  </button>
                                  {onFilterToCategory && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onFilterToCategory(cat.id);
                                        onClose();
                                      }}
                                      className="h-7 px-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
                                    >
                                      <i className="fas fa-eye text-[10px]"></i>
                                      <span>{lang === 'ar' ? 'عرض' : 'Göster'}</span>
                                    </button>
                                  )}
                                </div>
                              </>
                            )}
                          </div>

                          {/* Inline Category Merge Panel */}
                          {isMergingThis && (
                            <div className="mt-2.5 p-3 rounded-xl bg-purple-50/90 border border-purple-200 space-y-2.5">
                              <div className="text-xs font-black text-purple-950 flex items-center gap-1.5">
                                <i className="fas fa-code-merge text-purple-600"></i>
                                <span>
                                  {lang === 'ar'
                                    ? `دمج القسم «${cat.nameAr}» (${prodCount} منتج) داخل قسم آخر:`
                                    : `«${cat.nameTr}» (${prodCount} ürün) kategorisini başka kategoriye birleştir:`}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  value={mergeTargetCatId}
                                  onChange={(e) => setMergeTargetCatId(Number(e.target.value))}
                                  className="flex-1 min-w-[240px] h-8 px-2.5 bg-white border border-purple-300 rounded-lg text-xs font-bold text-slate-900"
                                >
                                  <option value={0}>{lang === 'ar' ? '— اختر القسم الهدف —' : '— Hedef kategori seçin —'}</option>
                                  {OFFICIAL_UMBRELLAS.map((u) => {
                                    const uCats = CATEGORIES.filter((c) => c.umbrellaId === u.umbrellaId && c.id !== cat.id);
                                    if (uCats.length === 0) return null;
                                    return (
                                      <optgroup key={u.umbrellaId} label={lang === 'ar' ? `المظلة ${u.umbrellaId}: ${u.shortNameAr}` : `${u.umbrellaId}. ${u.shortNameTr}`}>
                                        {uCats.map((c) => (
                                          <option key={c.id} value={c.id}>
                                            #{c.id} — {lang === 'ar' ? c.nameAr : c.nameTr}
                                          </option>
                                        ))}
                                      </optgroup>
                                    );
                                  })}
                                </select>
                                <label className="flex items-center gap-1.5 text-[11px] font-bold text-purple-900 cursor-pointer bg-white px-2.5 py-1.5 rounded-lg border border-purple-200">
                                  <input
                                    type="checkbox"
                                    checked={mergeCatKeepAsFolder}
                                    onChange={(e) => setMergeCatKeepAsFolder(e.target.checked)}
                                    className="rounded border-purple-300 text-purple-600"
                                  />
                                  <span>{lang === 'ar' ? 'الاحتفاظ باسمه كمجلد فرعي داخل القسم الهدف' : 'Eski adını alt klasör olarak koru'}</span>
                                </label>
                              </div>
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="text-[11px] text-purple-800 font-semibold">
                                  {lang === 'ar'
                                    ? 'سيتم نقل جميع المنتجات وتحديث عمود القسم الفرعي وإخفاء القسم المدمج في المتجر وقاعدة البيانات فوراً.'
                                    : 'Tüm ürünler hedef kategoriye taşınacak ve mağazada anında güncellenecektir.'}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isSavingTree || !mergeTargetCatId}
                                    onClick={() => handleConfirmMergeCategory(cat)}
                                    className="h-8 px-3 rounded-lg bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-xs font-black cursor-pointer"
                                  >
                                    {isSavingTree
                                      ? (lang === 'ar' ? 'جاري الدمج والمزامنة...' : 'Birleştiriliyor...')
                                      : (lang === 'ar' ? 'تأكيد دمج القسم ومزامنة الكل ✓' : 'Birleştir & Eşitle ✓')}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isSavingTree}
                                    onClick={() => setMergingCatId(null)}
                                    className="h-8 px-2.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                                  >
                                    {lang === 'ar' ? 'إلغاء' : 'İptal'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* All Sub-Folders (Curated + Custom) inside this Tree Category */}
                          {unifiedFolders.length > 0 && (
                            <div className="mt-2.5 me-6 ps-2 border-r-2 border-orange-200 pe-3 space-y-1.5">
                              {unifiedFolders.map((folder) => {
                                const fullPath = `${cat.nameAr} > ${folder.titleAr}`;
                                const fKey = `folder-${cat.id}-${folder.id}`;
                                const isEditingFolder = editingFolderKey === fKey;
                                const isMergingFolder = mergingFolderKey === fKey;
                                const otherSiblings = unifiedFolders.filter((sf) => sf.id !== folder.id);

                                return (
                                  <div
                                    key={fKey}
                                    className="rounded-lg bg-orange-50/70 border border-orange-200/80 px-3 py-2 space-y-2"
                                  >
                                    {isEditingFolder ? (
                                      <div className="flex flex-wrap items-center gap-2">
                                        <input
                                          type="text"
                                          autoFocus
                                          value={editFolderTitleAr}
                                          onChange={(e) => setEditFolderTitleAr(e.target.value)}
                                          className="flex-1 min-w-[200px] h-7 px-2.5 bg-white border-2 border-orange-500 rounded-md text-xs font-black text-slate-900 focus:outline-hidden"
                                          placeholder={lang === 'ar' ? 'اسم المجلد الجديد بالعربي' : 'Yeni klasör adı (AR)'}
                                        />
                                        <input
                                          type="text"
                                          value={editFolderTitleTr}
                                          onChange={(e) => setEditFolderTitleTr(e.target.value)}
                                          className="w-44 h-7 px-2 bg-white border border-slate-300 rounded-md text-xs font-semibold text-slate-700 focus:outline-hidden"
                                          placeholder="Türkçe (اختياري)"
                                        />
                                        <button
                                          type="button"
                                          disabled={isSavingTree || !editFolderTitleAr.trim()}
                                          onClick={() => handleSaveFolderRename(cat, folder)}
                                          className="h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-black cursor-pointer"
                                        >
                                          {isSavingTree
                                            ? (lang === 'ar' ? 'جاري المزامنة...' : 'Kaydediliyor...')
                                            : (lang === 'ar' ? 'حفظ ومزامنة الكل ✓' : 'Kaydet ✓')}
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isSavingTree}
                                          onClick={() => setEditingFolderKey(null)}
                                          className="h-7 px-2 rounded-md bg-slate-200 hover:bg-slate-300 text-slate-700 text-[11px] font-bold cursor-pointer"
                                        >
                                          {lang === 'ar' ? 'إلغاء' : 'İptal'}
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                          <span
                                            className={`px-1.5 py-0.5 rounded text-[9.5px] font-black shrink-0 ${
                                              folder.isCurated
                                                ? 'bg-orange-600 text-white'
                                                : 'bg-slate-700 text-white'
                                            }`}
                                          >
                                            {folder.isCurated
                                              ? (lang === 'ar' ? '📂 مجلد معتمد' : '📂 Klasör')
                                              : (lang === 'ar' ? '📁 مجلد فرعي' : '📁 Alt Klasör')}
                                          </span>
                                          <span className="text-xs font-extrabold text-orange-950">
                                            {folder.titleAr}
                                          </span>
                                          <span className="text-[10px] font-bold text-orange-700 shrink-0">
                                            ({folder.count} {lang === 'ar' ? 'منتج' : 'ürün'})
                                          </span>
                                        </div>

                                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingCatId(null);
                                              setMergingCatId(null);
                                              setMergingFolderKey(null);
                                              setEditingFolderKey(fKey);
                                              setEditFolderTitleAr(folder.titleAr);
                                              setEditFolderTitleTr(folder.titleTr);
                                            }}
                                            className="h-6 px-2 rounded-md bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-900 text-[10.5px] font-black flex items-center gap-1 cursor-pointer transition"
                                            title={lang === 'ar' ? 'تعديل اسم المجلد ومزامنته مع جميع المنتجات والمتجر' : 'Klasör adını düzenle'}
                                          >
                                            <i className="fas fa-pen text-[9.5px]"></i>
                                            <span>{lang === 'ar' ? 'تعديل الاسم' : 'Düzenle'}</span>
                                          </button>

                                          <button
                                            type="button"
                                            onClick={() => {
                                              setEditingCatId(null);
                                              setMergingCatId(null);
                                              setEditingFolderKey(null);
                                              if (isMergingFolder) {
                                                setMergingFolderKey(null);
                                              } else {
                                                setMergingFolderKey(fKey);
                                                if (otherSiblings.length > 0) {
                                                  setFolderMergeMode('folder');
                                                  setFolderMergeTargetId(otherSiblings[0].id);
                                                } else {
                                                  setFolderMergeMode('direct_category');
                                                  setFolderMergeTargetId('');
                                                }
                                                const otherCat = CATEGORIES.find((c) => c.id !== cat.id);
                                                setFolderMergeTargetCatId(otherCat?.id || 0);
                                                setFolderMergeKeepNameInOtherCat(true);
                                              }
                                            }}
                                            className={`h-6 px-2 rounded-md border text-[10.5px] font-black flex items-center gap-1 cursor-pointer transition ${
                                              isMergingFolder
                                                ? 'bg-purple-600 text-white border-purple-600'
                                                : 'bg-purple-50 hover:bg-purple-100 border-purple-300 text-purple-900'
                                            }`}
                                            title={lang === 'ar' ? 'دمج هذا المجلد مع مجلد آخر أو فكّه داخل القسم أو نقله لقسم آخر' : 'Klasörü birleştir'}
                                          >
                                            <i className="fas fa-code-merge text-[9.5px]"></i>
                                            <span>{lang === 'ar' ? 'دمج' : 'Birleştir'}</span>
                                          </button>

                                          <button
                                            type="button"
                                            onClick={() => handleCopyText(fullPath, fKey)}
                                            className="h-6 px-2 rounded-md bg-white hover:bg-orange-100 border border-orange-300 text-orange-900 text-[10.5px] font-bold flex items-center gap-1 cursor-pointer transition"
                                            title={fullPath}
                                          >
                                            <i className={`fas ${copiedKey === fKey ? 'fa-check text-emerald-600' : 'fa-copy'} text-[9.5px]`}></i>
                                            <span>
                                              {copiedKey === fKey
                                                ? (lang === 'ar' ? 'تم النسخ ✓' : 'Kopyalandı ✓')
                                                : (lang === 'ar' ? 'نسخ المسار' : 'Yolu Kopyala')}
                                            </span>
                                          </button>
                                        </div>
                                      </div>
                                    )}

                                    {/* Inline Sub-Folder Merge Panel */}
                                    {isMergingFolder && (
                                      <div className="p-2.5 rounded-lg bg-white border border-purple-200 space-y-2">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          {otherSiblings.length > 0 && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setFolderMergeMode('folder');
                                                if (!folderMergeTargetId && otherSiblings[0]) {
                                                  setFolderMergeTargetId(otherSiblings[0].id);
                                                }
                                              }}
                                              className={`px-2.5 py-1 rounded-md text-[11px] font-black border cursor-pointer ${
                                                folderMergeMode === 'folder'
                                                  ? 'bg-purple-600 text-white border-purple-600'
                                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                              }`}
                                            >
                                              {lang === 'ar' ? 'دمج مع مجلد آخر في نفس القسم' : 'Aynı kategorideki klasörle birleştir'}
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => setFolderMergeMode('direct_category')}
                                            className={`px-2.5 py-1 rounded-md text-[11px] font-black border cursor-pointer ${
                                              folderMergeMode === 'direct_category'
                                                ? 'bg-purple-600 text-white border-purple-600'
                                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                            }`}
                                          >
                                            {lang === 'ar' ? 'فك المجلد ودمجه داخل القسم الرئيسي مباشرة' : 'Klasörü kaldır, kategoriye doğrudan ekle'}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setFolderMergeMode('other_category')}
                                            className={`px-2.5 py-1 rounded-md text-[11px] font-black border cursor-pointer ${
                                              folderMergeMode === 'other_category'
                                                ? 'bg-purple-600 text-white border-purple-600'
                                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                            }`}
                                          >
                                            {lang === 'ar' ? 'نقل ودمج في قسم آخر بالشجرة' : 'Başka kategoriye taşı ve birleştir'}
                                          </button>
                                        </div>

                                        {folderMergeMode === 'folder' && otherSiblings.length > 0 && (
                                          <select
                                            value={folderMergeTargetId}
                                            onChange={(e) => setFolderMergeTargetId(e.target.value)}
                                            className="w-full h-8 px-2.5 bg-slate-50 border border-purple-300 rounded-md text-xs font-bold text-slate-900"
                                          >
                                            {otherSiblings.map((sf) => (
                                              <option key={sf.id} value={sf.id}>
                                                📂 {sf.titleAr} ({sf.count} {lang === 'ar' ? 'منتج' : 'ürün'})
                                              </option>
                                            ))}
                                          </select>
                                        )}

                                        {folderMergeMode === 'other_category' && (
                                          <div className="flex flex-wrap items-center gap-2">
                                            <select
                                              value={folderMergeTargetCatId}
                                              onChange={(e) => setFolderMergeTargetCatId(Number(e.target.value))}
                                              className="flex-1 min-w-[220px] h-8 px-2.5 bg-slate-50 border border-purple-300 rounded-md text-xs font-bold text-slate-900"
                                            >
                                              {OFFICIAL_UMBRELLAS.map((u) => {
                                                const uCats = CATEGORIES.filter((c) => c.umbrellaId === u.umbrellaId && c.id !== cat.id);
                                                if (uCats.length === 0) return null;
                                                return (
                                                  <optgroup key={u.umbrellaId} label={lang === 'ar' ? `المظلة ${u.umbrellaId}: ${u.shortNameAr}` : `${u.umbrellaId}. ${u.shortNameTr}`}>
                                                    {uCats.map((c) => (
                                                      <option key={c.id} value={c.id}>
                                                        #{c.id} — {lang === 'ar' ? c.nameAr : c.nameTr}
                                                      </option>
                                                    ))}
                                                  </optgroup>
                                                );
                                              })}
                                            </select>
                                            <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 cursor-pointer">
                                              <input
                                                type="checkbox"
                                                checked={folderMergeKeepNameInOtherCat}
                                                onChange={(e) => setFolderMergeKeepNameInOtherCat(e.target.checked)}
                                              />
                                              <span>{lang === 'ar' ? 'إبقاء اسم المجلد داخل القسم الجديد' : 'Klasör adını koru'}</span>
                                            </label>
                                          </div>
                                        )}

                                        <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                                          <span className="text-[10.5px] font-semibold text-purple-800">
                                            {lang === 'ar'
                                              ? `سيتم تحديث (${folder.count} منتج) ومزامنة الجدول والمتجر وقاعدة البيانات فوراً.`
                                              : `${folder.count} ürün anında güncellenip senkronize edilecektir.`}
                                          </span>
                                          <div className="flex items-center gap-1.5">
                                            <button
                                              type="button"
                                              disabled={isSavingTree}
                                              onClick={() => handleConfirmMergeFolder(cat, folder, unifiedFolders)}
                                              className="h-7 px-3 rounded-md bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white text-[11px] font-black cursor-pointer"
                                            >
                                              {isSavingTree
                                                ? (lang === 'ar' ? 'جاري الدمج والمزامنة...' : 'Birleştiriliyor...')
                                                : (lang === 'ar' ? 'تأكيد الدمج والمزامنة ✓' : 'Birleştir & Eşitle ✓')}
                                            </button>
                                            <button
                                              type="button"
                                              disabled={isSavingTree}
                                              onClick={() => setMergingFolderKey(null)}
                                              className="h-7 px-2 rounded-md bg-slate-200 hover:bg-slate-300 text-slate-700 text-[11px] font-bold cursor-pointer"
                                            >
                                              {lang === 'ar' ? 'إلغاء' : 'İptal'}
                                            </button>
                                          </div>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface AdminSubCatCellPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Lang;
  rowLabel: string;
  initialCatId: number;
  initialSubCatName: string;
  selectedRowsCount: number;
  existingSubPathsByCat: Map<number, string[]>;
  onApply: (payload: {
    catId: number;
    subCatName: string;
    applyToSelection: boolean;
  }) => void;
  onSwitchToManualEdit: () => void;
  onOpenTreeGuide: () => void;
}

export const AdminSubCatCellPickerModal: React.FC<AdminSubCatCellPickerModalProps> = ({
  isOpen,
  onClose,
  lang,
  rowLabel,
  initialCatId,
  initialSubCatName,
  selectedRowsCount,
  existingSubPathsByCat,
  onApply,
  onSwitchToManualEdit,
  onOpenTreeGuide,
}) => {
  const [catSearch, setCatSearch] = useState('');
  const [selectedCatId, setSelectedCatId] = useState<number>(initialCatId || 2);
  const [folderMode, setFolderMode] = useState<'none' | 'curated' | 'custom'>('none');
  const [selectedFolderName, setSelectedFolderName] = useState('');
  const [customFolderText, setCustomFolderText] = useState('');
  const [secondaryCatId, setSecondaryCatId] = useState<number>(0);

  useEffect(() => {
    if (!isOpen) return;
    const catId = initialCatId || 2;
    setSelectedCatId(catId);
    setCatSearch('');

    // Parse existing subCatName into primary child folder + optional secondary category
    const segments = (initialSubCatName || '').split(/\s*[,،]\s*/).filter(Boolean);
    const primary = segments[0] || '';
    const parts = primary.split('>').map((s) => s.trim()).filter(Boolean);
    const childPart = parts.length > 1 ? parts.slice(1).join(' > ') : '';

    const curated = getCuratedSubFoldersForCategory(catId);
    const matchedCurated = curated.find(
      (f) => f.titleAr === childPart || childPart.includes(f.titleAr)
    );

    if (matchedCurated) {
      setFolderMode('curated');
      setSelectedFolderName(matchedCurated.titleAr);
      setCustomFolderText('');
    } else if (childPart) {
      setFolderMode('custom');
      setSelectedFolderName('');
      setCustomFolderText(childPart);
    } else {
      setFolderMode('none');
      setSelectedFolderName('');
      setCustomFolderText('');
    }

    // Parse optional secondary category
    if (segments.length > 1) {
      const secText = segments[1].split('>')[0].trim().toLowerCase();
      const matchedSec = CATEGORIES.find(
        (c) =>
          c.id !== catId &&
          (c.nameAr.toLowerCase() === secText ||
            secText.includes(c.nameAr.toLowerCase()) ||
            c.nameAr.toLowerCase().includes(secText))
      );
      setSecondaryCatId(matchedSec?.id || 0);
    } else {
      setSecondaryCatId(0);
    }
  }, [isOpen, initialCatId, initialSubCatName]);

  const selectedCatObj = useMemo(
    () => CATEGORIES.find((c) => c.id === selectedCatId) || CATEGORIES[0],
    [selectedCatId]
  );

  const curatedFoldersForSelected = useMemo(
    () => getCuratedSubFoldersForCategory(selectedCatId),
    [selectedCatId]
  );

  const otherSubPathsForSelected = useMemo(() => {
    const rawList = existingSubPathsByCat.get(selectedCatId) || [];
    const curatedSet = new Set(curatedFoldersForSelected.map((f) => f.titleAr));
    return rawList.filter((s) => s && !curatedSet.has(s));
  }, [existingSubPathsByCat, selectedCatId, curatedFoldersForSelected]);

  const finalSubCatPath = useMemo(() => {
    const baseName = selectedCatObj?.nameAr || '';
    let primary = baseName;
    if (folderMode === 'curated' && selectedFolderName.trim()) {
      primary = `${baseName} > ${selectedFolderName.trim()}`;
    } else if (folderMode === 'custom' && customFolderText.trim()) {
      primary = `${baseName} > ${customFolderText.trim()}`;
    }
    if (secondaryCatId > 0 && secondaryCatId !== selectedCatId) {
      const secCat = CATEGORIES.find((c) => c.id === secondaryCatId);
      if (secCat) {
        return `${primary} ، ${secCat.nameAr}`;
      }
    }
    return primary;
  }, [selectedCatObj, folderMode, selectedFolderName, customFolderText, secondaryCatId, selectedCatId]);

  const filteredUmbrellas = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    return OFFICIAL_UMBRELLAS.map((umb) => ({
      umb,
      cats: CATEGORIES.filter(
        (c) =>
          c.umbrellaId === umb.umbrellaId &&
          (!q || c.nameAr.toLowerCase().includes(q) || c.nameTr.toLowerCase().includes(q))
      ),
    })).filter((g) => g.cats.length > 0);
  }, [catSearch]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[10025] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[88vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-black flex items-center gap-2">
              <i className="fas fa-folder-tree text-orange-400"></i>
              <span>{lang === 'ar' ? 'اختيار الشجرة والمجلد الفرعي للمنتج' : 'Kategori ve Alt Klasör Seçici'}</span>
            </h3>
            <p className="text-[11px] text-slate-300 truncate mt-0.5">{rowLabel}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTreeGuide();
              }}
              className="h-7 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-orange-200 flex items-center gap-1 cursor-pointer"
            >
              <i className="fas fa-pen-to-square text-[10px]"></i>
              <span>{lang === 'ar' ? 'تعديل/إضافة أسماء الشجرة' : 'Ağacı Düzenle'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
            >
              <i className="fas fa-times text-xs"></i>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 custom-scrollbar">
          {/* Step 1: Select Tree Category */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-md bg-slate-900 text-white text-[10px] flex items-center justify-center">1</span>
                <span>{lang === 'ar' ? 'اختر القسم الرئيسي في الشجرة (اسم الشجرة المعتمد):' : 'Ana Kategori Seçin:'}</span>
              </label>
              <input
                type="text"
                value={catSearch}
                onChange={(e) => setCatSearch(e.target.value)}
                placeholder={lang === 'ar' ? 'بحث في الشجرة...' : 'Ara...'}
                className="h-7 px-2.5 w-44 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold focus:outline-hidden focus:border-orange-500"
              />
            </div>

            <div className="max-h-52 overflow-y-auto border border-slate-200 rounded-xl p-2.5 bg-slate-50/70 space-y-2.5 custom-scrollbar">
              {filteredUmbrellas.map(({ umb, cats }) => (
                <div key={umb.umbrellaId}>
                  <div className="text-[10.5px] font-black text-slate-500 px-1 mb-1">
                    {lang === 'ar' ? `المظلة ${umb.umbrellaId}: ${umb.shortNameAr}` : `${umb.umbrellaId}. ${umb.shortNameTr}`}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {cats.map((c) => {
                      const active = c.id === selectedCatId;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSelectedCatId(c.id);
                            setFolderMode('none');
                            setSelectedFolderName('');
                            setCustomFolderText('');
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-orange-400 hover:bg-orange-50/40'
                          }`}
                        >
                          🌳 {c.nameAr}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Step 2: Select Curated or Custom Sub-Folder */}
          <div className="space-y-2">
            <label className="text-xs font-black text-slate-900 flex items-center gap-1.5">
              <span className="w-5 h-5 rounded-md bg-orange-600 text-white text-[10px] flex items-center justify-center">2</span>
              <span>{lang === 'ar' ? 'اختر المجلد الفرعي داخل القسم (اختياري):' : 'Alt Klasör Seçin (İsteğe Bağlı):'}</span>
            </label>

            <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-2.5">
              {/* Direct without folder */}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setFolderMode('none');
                    setSelectedFolderName('');
                    setCustomFolderText('');
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black border transition cursor-pointer ${
                    folderMode === 'none'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {lang === 'ar' ? '✓ مباشرة داخل القسم (بدون مجلد)' : '✓ Doğrudan kategori içinde'}
                </button>
              </div>

              {/* Curated Folders (the ones we built together!) */}
              {curatedFoldersForSelected.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-slate-100">
                  <div className="text-[11px] font-black text-orange-800">
                    {lang === 'ar' ? '📂 المجلدات المعتمدة في هذا القسم:' : '📂 Tanımlı Alt Klasörler:'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {curatedFoldersForSelected.map((f) => {
                      const active = folderMode === 'curated' && selectedFolderName === f.titleAr;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            setFolderMode('curated');
                            setSelectedFolderName(f.titleAr);
                            setCustomFolderText('');
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer flex items-center gap-1.5 ${
                            active
                              ? 'bg-orange-600 text-white border-orange-600 shadow-2xs'
                              : 'bg-orange-50 text-orange-950 border-orange-200 hover:bg-orange-100'
                          }`}
                        >
                          <span>📂</span>
                          <span>{f.titleAr}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Other existing sub-paths used in this category */}
              {otherSubPathsForSelected.length > 0 && (
                <div className="space-y-1.5 pt-1 border-t border-slate-100">
                  <div className="text-[11px] font-bold text-slate-500">
                    {lang === 'ar' ? 'تصنيفات فرعية مستخدمة في هذا القسم:' : 'Mevcut alt başlıklar:'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {otherSubPathsForSelected.map((sp) => {
                      const active = folderMode === 'custom' && customFolderText === sp;
                      return (
                        <button
                          key={sp}
                          type="button"
                          onClick={() => {
                            setFolderMode('custom');
                            setSelectedFolderName('');
                            setCustomFolderText(sp);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                            active
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {sp}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Custom sub-path input */}
              <div className="pt-1 border-t border-slate-100 flex items-center gap-2">
                <input
                  type="text"
                  value={folderMode === 'custom' ? customFolderText : ''}
                  onFocus={() => setFolderMode('custom')}
                  onChange={(e) => {
                    setFolderMode('custom');
                    setSelectedFolderName('');
                    setCustomFolderText(e.target.value);
                  }}
                  placeholder={lang === 'ar' ? 'أو اكتب اسم تصنيف فرعي جديد هنا (اختياري)...' : 'Veya yeni alt başlık yazın...'}
                  className="flex-1 h-8 px-3 bg-slate-50 focus:bg-white border border-slate-300 focus:border-orange-500 rounded-lg text-xs font-semibold text-slate-800 focus:outline-hidden"
                />
              </div>
            </div>
          </div>

          {/* Step 3: Optional Secondary Category */}
          <div className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
            <label className="text-[11px] font-black text-slate-700 whitespace-nowrap">
              {lang === 'ar' ? '3. قسم إضافي ثانٍ (اختياري للعرض في قسمين):' : '3. İkincil Kategori (İsteğe Bağlı):'}
            </label>
            <select
              value={secondaryCatId}
              onChange={(e) => setSecondaryCatId(Number(e.target.value))}
              className="flex-1 min-w-[200px] h-8 px-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800"
            >
              <option value={0}>{lang === 'ar' ? '— بدون قسم إضافي —' : '— Yok —'}</option>
              {CATEGORIES.filter((c) => c.id !== selectedCatId).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameAr}
                </option>
              ))}
            </select>
          </div>

          {/* Live Final Preview */}
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
            <div className="text-[10.5px] font-black text-emerald-800 mb-1">
              {lang === 'ar' ? 'المسار النهائي الذي سيُكتب في عمود «القسم الفرعي»:' : 'Alt Kategori Hücresine Yazılacak Değer:'}
            </div>
            <div className="text-xs sm:text-sm font-black text-slate-900 break-words" dir="auto">
              {finalSubCatPath}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onSwitchToManualEdit();
            }}
            className="h-9 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
          >
            <i className="fas fa-keyboard ms-1"></i>
            {lang === 'ar' ? 'تعديل نصي يدوي' : 'Manuel Metin Düzenle'}
          </button>

          <div className="flex flex-wrap items-center gap-2">
            {selectedRowsCount > 1 && (
              <button
                type="button"
                onClick={() => {
                  onApply({
                    catId: selectedCatId,
                    subCatName: finalSubCatPath,
                    applyToSelection: true,
                  });
                  onClose();
                }}
                className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black cursor-pointer shadow-2xs"
              >
                {lang === 'ar'
                  ? `تطبيق على الصفوف المحددة (${selectedRowsCount})`
                  : `Seçili Satırlara Uygula (${selectedRowsCount})`}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onApply({
                  catId: selectedCatId,
                  subCatName: finalSubCatPath,
                  applyToSelection: false,
                });
                onClose();
              }}
              className="h-9 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-black cursor-pointer shadow-2xs"
            >
              <i className="fas fa-check ms-1"></i>
              {lang === 'ar' ? 'تطبيق على هذا الصف' : 'Bu Satıra Uygula'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
