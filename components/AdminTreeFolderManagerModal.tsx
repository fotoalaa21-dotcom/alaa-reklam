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
} from '../utils/productFolderGrouping';

export interface SheetCategoryStatsRow {
  _uid: string;
  _catId: number;
  _kind: 'category_header' | 'product' | 'variant';
  _deleted?: boolean;
  _subFolderTitle?: string;
  subCatName: string;
}

interface AdminTreeFolderGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Lang;
  rows: SheetCategoryStatsRow[];
  categoriesTick: number;
  onTreeChanged: (info: {
    action: 'rename' | 'create';
    catId: number;
    oldNameAr?: string;
    newNameAr: string;
    umbrellaId: number;
  }) => void;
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
  });

  // Inline rename state
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [editNameAr, setEditNameAr] = useState('');
  const [editNameTr, setEditNameTr] = useState('');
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
      setShowAddForm(false);
    }
  }, [isOpen]);

  // Count main products per category and per curated folder
  const { catProductCounts, folderProductCounts } = useMemo(() => {
    const cMap = new Map<number, number>();
    const fMap = new Map<string, number>();
    for (const r of rows) {
      if (r._deleted || r._kind !== 'product') continue;
      cMap.set(r._catId, (cMap.get(r._catId) || 0) + 1);
      if (r._subFolderTitle) {
        const key = `${r._catId}::${r._subFolderTitle}`;
        fMap.set(key, (fMap.get(key) || 0) + 1);
      }
    }
    return { catProductCounts: cMap, folderProductCounts: fMap };
  }, [rows]);

  const categoriesByUmbrella = useMemo(() => {
    const q = search.trim().toLowerCase();
    return OFFICIAL_UMBRELLAS.map((umb) => {
      const cats = CATEGORIES.filter((c) => {
        if (c.umbrellaId !== umb.umbrellaId) return false;
        if (!q) return true;
        const curated = getCuratedSubFoldersForCategory(c.id);
        return (
          c.nameAr.toLowerCase().includes(q) ||
          c.nameTr.toLowerCase().includes(q) ||
          String(c.id) === q ||
          curated.some((f) => f.titleAr.toLowerCase().includes(q) || f.titleTr.toLowerCase().includes(q))
        );
      });
      return { umbrella: umb, cats };
    }).filter((grp) => grp.cats.length > 0 || !q);
  }, [search, categoriesTick]);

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

      onTreeChanged({
        action: 'rename',
        catId: cat.id,
        oldNameAr,
        newNameAr: cleanAr,
        umbrellaId: cat.umbrellaId,
      });

      setEditingCatId(null);
      showToast(
        lang === 'ar'
          ? `✅ تم تعديل اسم الشجرة إلى «${cleanAr}» وتحديث جميع منتجاته في الجدول والمتجر!`
          : `✅ Kategori adı «${cleanTr}» olarak güncellendi!`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || (lang === 'ar' ? 'تعذر حفظ تعديل اسم الشجرة' : 'Kaydedilemedi'), 'error');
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

      onTreeChanged({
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
                {lang === 'ar' ? 'دليل وتعديل أسماء الشجرة والمجلدات الفرعية' : 'Mağaza Kategori Ağacı & Klasör Rehberi'}
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                {lang === 'ar'
                  ? 'هنا تجد جميع أسماء الشجرة المعتمدة والمجلدات الخاصة بها — يمكنك تعديل أي اسم شجرة أو إضافة شجرة جديدة أو نسخ المسار الجاهز للإكسل.'
                  : 'Tüm resmi kategori isimlerini ve alt klasörleri buradan görüntüleyip düzenleyebilirsiniz.'}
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
                <i className="fas fa-circle-info ms-1"></i>
                {lang === 'ar' ? 'قاعدة عمود «القسم الفرعي»:' : 'Alt Kategori Sütunu Kuralı:'}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-slate-800 text-white font-bold text-[11px]">
                🌳 اسم الشجرة
              </span>
              <span className="font-black text-slate-400">&gt;</span>
              <span className="px-2 py-0.5 rounded-md bg-orange-100 text-orange-900 border border-orange-300 font-bold text-[11px]">
                📂 اسم المجلد (اختياري)
              </span>
            </div>
            <span className="text-[11px] font-semibold text-blue-800">
              {lang === 'ar'
                ? '💡 انقر مرتين على أي خلية في عمود «القسم الفرعي» لاختيار الشجرة والمجلد بدون كتابة يدوية!'
                : '💡 Manuel yazmak yerine Alt Kategori hücresine çift tıklayarak seçin!'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <i className="fas fa-search absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={lang === 'ar' ? 'ابحث باسم الشجرة أو المجلد الفرعي...' : 'Kategori veya klasör ara...'}
                className="w-full h-9 pe-9 ps-3 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:outline-hidden focus:border-orange-500"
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
                  {lang === 'ar' ? 'اختر المظلة الرئيسية (1 - 7)' : 'Ana Grup (1 - 7)'}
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

        {/* Body: 7 Umbrellas + Categories + Curated Sub-Folders */}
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
                      const curatedFolders: CuratedSubFolderMeta[] = getCuratedSubFoldersForCategory(cat.id);
                      const isEditingThis = editingCatId === cat.id;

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
                                  className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer"
                                >
                                  {lang === 'ar' ? 'حفظ الاسم وتحديث الجدول' : 'Kaydet'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingCatId(null)}
                                  className="h-8 px-2.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                                >
                                  {lang === 'ar' ? 'إلغاء' : 'İptal'}
                                </button>
                              </div>
                            ) : (
                              <>
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="font-mono text-[10px] font-black px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 border border-slate-200 shrink-0">
                                    #{cat.id}
                                  </span>
                                  <span className="text-xs sm:text-[13px] font-black text-slate-900">
                                    🌳 {cat.nameAr}
                                  </span>
                                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                                    {prodCount} {lang === 'ar' ? 'منتج' : 'ürün'}
                                  </span>
                                  {curatedFolders.length > 0 && (
                                    <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-orange-50 text-orange-800 border border-orange-200 shrink-0">
                                      📂 {curatedFolders.length} {lang === 'ar' ? 'مجلد معتمد' : 'klasör'}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5">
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
                                      setEditingCatId(cat.id);
                                      setEditNameAr(cat.nameAr);
                                      setEditNameTr(cat.nameTr);
                                    }}
                                    className="h-7 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-black flex items-center gap-1 cursor-pointer transition"
                                  >
                                    <i className="fas fa-pen text-[10px]"></i>
                                    <span>{lang === 'ar' ? 'تعديل اسم الشجرة' : 'Yeniden Adlandır'}</span>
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

                          {/* Curated Sub-Folders inside this Tree Category */}
                          {curatedFolders.length > 0 && (
                            <div className="mt-2.5 me-6 ps-2 border-r-2 border-orange-200 pe-3 space-y-1.5">
                              {curatedFolders.map((folder) => {
                                const fullPath = `${cat.nameAr} > ${folder.titleAr}`;
                                const fCount = folderProductCounts.get(`${cat.id}::${folder.titleAr}`) || 0;
                                const fKey = `folder-${cat.id}-${folder.id}`;
                                return (
                                  <div
                                    key={folder.id}
                                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-orange-50/70 border border-orange-200/80"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="px-1.5 py-0.5 rounded bg-orange-600 text-white text-[9.5px] font-black shrink-0">
                                        📂 مجلد معتمد
                                      </span>
                                      <span className="text-xs font-extrabold text-orange-950">
                                        {folder.titleAr}
                                      </span>
                                      <span className="text-[10px] font-bold text-orange-700 shrink-0">
                                        ({fCount} {lang === 'ar' ? 'منتج' : 'ürün'})
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleCopyText(fullPath, fKey)}
                                      className="h-6 px-2.5 rounded-md bg-white hover:bg-orange-100 border border-orange-300 text-orange-900 text-[10.5px] font-black flex items-center gap-1 cursor-pointer transition shrink-0"
                                      title={fullPath}
                                    >
                                      <i className={`fas ${copiedKey === fKey ? 'fa-check text-emerald-600' : 'fa-copy'} text-[10px]`}></i>
                                      <span>
                                        {copiedKey === fKey
                                          ? (lang === 'ar' ? 'تم نسخ المسار ✓' : 'Kopyalandı ✓')
                                          : (lang === 'ar' ? 'نسخ المسار الجاهز (الشجرة > المجلد)' : 'Tam Yolu Kopyala')}
                                      </span>
                                    </button>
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
