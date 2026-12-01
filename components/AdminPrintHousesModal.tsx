import React, { useState, useEffect, useMemo } from 'react';
import { Lang } from '../types';
import {
  PrintHouseConfig,
  COST_COLUMN_OPTIONS,
  CostColumnKey,
  MatchingMethodology,
  getCostColumnShortCode,
  sanitizeExternalPortalUrl,
} from '../utils/printHousesRegistry';

interface AdminPrintHousesModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Lang;
  printHouses: PrintHouseConfig[];
  onSavePrintHouses: (updated: PrintHouseConfig[]) => Promise<{ savedToCloud: boolean }>;
  onOpenOcrForHouse: (house: PrintHouseConfig) => void;
}

const AdminPrintHousesModal: React.FC<AdminPrintHousesModalProps> = ({
  isOpen,
  onClose,
  lang,
  printHouses,
  onSavePrintHouses,
  onOpenOcrForHouse,
}) => {
  const isAr = lang === 'ar';
  const [draftHouses, setDraftHouses] = useState<PrintHouseConfig[]>(printHouses);
  const [selectedId, setSelectedId] = useState<string>(printHouses[0]?.id || '');
  const [newHouseName, setNewHouseName] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saved_cloud' | 'saved_local'>('idle');

  // Sync draft with parent registry when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setDraftHouses(printHouses);
    setSaveState('idle');
    if (!printHouses.some((h) => h.id === selectedId) && printHouses.length > 0) {
      setSelectedId(printHouses[0].id);
    }
  }, [isOpen, printHouses]);

  const hasUnsavedChanges = useMemo(() => {
    return JSON.stringify(draftHouses) !== JSON.stringify(printHouses);
  }, [draftHouses, printHouses]);

  if (!isOpen) return null;

  const selectedHouse = draftHouses.find((h) => h.id === selectedId) || draftHouses[0] || null;
  const safeSelectedUrl = selectedHouse ? sanitizeExternalPortalUrl(selectedHouse.websiteUrl) : null;

  const handleUpdateSelected = (patch: Partial<PrintHouseConfig>) => {
    if (!selectedHouse) return;
    setDraftHouses((prev) => prev.map((h) => (h.id === selectedHouse.id ? { ...h, ...patch } : h)));
    setSaveState('idle');
  };

  const persistList = async (listToSave: PrintHouseConfig[]) => {
    setIsSaving(true);
    try {
      const cleaned = listToSave.map((h) => ({
        ...h,
        name: h.name.trim() || h.name,
        websiteUrl: (h.websiteUrl || '').trim(),
      }));
      setDraftHouses(cleaned);
      const res = await onSavePrintHouses(cleaned);
      setSaveState(res.savedToCloud ? 'saved_cloud' : 'saved_local');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveAll = async () => {
    if (isSaving) return;
    await persistList(draftHouses);
  };

  const handleAddHouse = async () => {
    const trimmed = newHouseName.trim();
    if (!trimmed) return;
    const newId = `custom-${Date.now()}`;
    const nextHouse: PrintHouseConfig = {
      id: newId,
      name: trimmed,
      costColumnKey: 'costPriceTRY',
      websiteUrl: '',
      methodology: 'paper_print',
      isDefault: false,
    };
    const updated = [...draftHouses, nextHouse];
    setSelectedId(newId);
    setNewHouseName('');
    await persistList(updated);
  };

  const handleDeleteHouse = async (id: string) => {
    if (draftHouses.length <= 1) return;
    const updated = draftHouses.filter((h) => h.id !== id);
    if (selectedId === id && updated.length > 0) {
      setSelectedId(updated[0].id);
    }
    await persistList(updated);
  };

  const handleOpenOcr = async () => {
    if (!selectedHouse) return;
    if (hasUnsavedChanges) {
      await persistList(draftHouses);
    }
    onOpenOcrForHouse(selectedHouse);
  };

  return (
    <div
      className="fixed inset-0 z-[10050] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-fade-in"
      onClick={onClose}
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div
        className="bg-white w-full max-w-5xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-white">
          <div className="text-start">
            <h2 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 border border-blue-200 flex items-center justify-center text-sm shrink-0">
                <i className="fas fa-industry"></i>
              </span>
              <span>{isAr ? 'المطابع ومصادر التكلفة' : 'Matbaalar ve Maliyet Kaynakları'}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 font-medium">
              {isAr
                ? 'حدد عمود السعر الخاص بكل مطبعة وسجل رابط موقعها للدخول المباشر وإتمام المطابقة الآلية'
                : 'Her matbaa için maliyet sütununu ve doğrudan giriş bağlantısını tanımlayın'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition cursor-pointer shrink-0"
            aria-label={isAr ? 'إغلاق' : 'Kapat'}
          >
            <i className="fas fa-times"></i>
          </button>
        </div>

        {/* Body: 2-column layout */}
        <div className="flex-1 overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[460px]">
          {/* Sidebar: Print Houses List */}
          <div className="md:col-span-4 border-b md:border-b-0 md:border-e border-slate-200 bg-slate-50/60 flex flex-col min-h-0">
            <div className="px-4 py-3 border-b border-slate-200/80 flex items-center justify-between">
              <span className="text-xs font-black text-slate-700">
                {isAr ? 'قائمة المطابع المسجلة' : 'Kayıtlı Matbaalar'}
              </span>
              <span className="text-[11px] font-mono font-black px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600">
                {draftHouses.length}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
              {draftHouses.map((house) => {
                const isSelected = selectedHouse?.id === house.id;
                const portalUrl = sanitizeExternalPortalUrl(house.websiteUrl);
                return (
                  <div
                    key={house.id}
                    onClick={() => setSelectedId(house.id)}
                    className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition ${
                      isSelected
                        ? 'bg-blue-50/90 border-blue-400 shadow-xs ring-1 ring-blue-300/60'
                        : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0 text-start">
                      <div className={`text-xs font-black truncate ${isSelected ? 'text-blue-900' : 'text-slate-800'}`}>
                        {house.name}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 mt-0.5 truncate" dir="ltr">
                        {isAr ? `عمود: ${getCostColumnShortCode(house.costColumnKey)}` : getCostColumnShortCode(house.costColumnKey)}
                        {house.usdColumnKey ? ' + USD' : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {portalUrl && (
                        <a
                          href={portalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title={isAr ? 'فتح موقع المطبعة مباشرة' : 'Siteyi Aç'}
                          className="w-7 h-7 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 flex items-center justify-center text-[11px] transition"
                        >
                          <i className="fas fa-arrow-up-right-from-square"></i>
                        </a>
                      )}
                      {draftHouses.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteHouse(house.id);
                          }}
                          title={isAr ? 'حذف المطبعة' : 'Sil'}
                          className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center text-xs transition cursor-pointer"
                        >
                          <i className="fas fa-times"></i>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Add New Print House */}
            <div className="p-3 border-t border-slate-200 bg-white flex items-center gap-2">
              <input
                type="text"
                value={newHouseName}
                onChange={(e) => setNewHouseName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddHouse();
                }}
                placeholder={isAr ? 'اسم المطبعة الجديدة...' : 'Yeni matbaa adı...'}
                className="flex-1 h-9 px-3 rounded-xl border border-slate-200 text-xs font-medium focus:outline-none focus:border-blue-500 bg-slate-50 focus:bg-white"
              />
              <button
                type="button"
                onClick={handleAddHouse}
                disabled={!newHouseName.trim() || isSaving}
                className="h-9 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer transition shrink-0"
              >
                <i className="fas fa-plus text-[10px]"></i>
                <span>{isAr ? 'إضافة' : 'Ekle'}</span>
              </button>
            </div>
          </div>

          {/* Main Column: Selected Print House Settings */}
          <div className="md:col-span-8 p-5 sm:p-6 overflow-y-auto bg-white">
            {selectedHouse ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5 shadow-2xs">
                {/* Settings Header + Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div className="text-start">
                    <h3 className="text-base font-black text-slate-900">
                      {isAr ? `إعدادات: ${selectedHouse.name}` : `Ayarlar: ${selectedHouse.name}`}
                    </h3>
                    <p className="text-xs text-slate-500 font-mono mt-0.5">
                      {isAr ? 'الربط الحالي: ' : 'Mevcut Sütun: '}
                      <span className="text-blue-700 font-bold">{getCostColumnShortCode(selectedHouse.costColumnKey)}</span>
                      {selectedHouse.usdColumnKey && (
                        <span className="text-emerald-700 font-bold ms-1.5">
                          + {getCostColumnShortCode(selectedHouse.usdColumnKey)}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {safeSelectedUrl && (
                      <a
                        href={safeSelectedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-10 px-4 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 text-xs font-black flex items-center gap-2 transition"
                      >
                        <i className="fas fa-globe"></i>
                        <span>{isAr ? 'دخول مباشر للموقع' : 'Siteye Git'}</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={handleOpenOcr}
                      className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black shadow-sm flex items-center gap-2 cursor-pointer transition"
                    >
                      <i className="fas fa-camera"></i>
                      <span>{isAr ? 'قراءة أسعار هذه المطبعة' : 'Bu Matbaanın Fiyatlarını Oku'}</span>
                    </button>
                  </div>
                </div>

                {/* Form Fields */}
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-black text-slate-700 mb-1.5">
                      {isAr ? 'اسم المطبعة' : 'Matbaa Adı'}
                    </label>
                    <input
                      type="text"
                      value={selectedHouse.name}
                      onChange={(e) => handleUpdateSelected({ name: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveAll();
                      }}
                      className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-sm font-bold text-slate-800 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-black text-slate-700 mb-1.5">
                        {isAr ? 'عمود السعر المرتبط في إكسل (الأساسي)' : 'Bağlı Maliyet Sütunu (Ana)'}
                      </label>
                      <select
                        value={selectedHouse.costColumnKey}
                        onChange={(e) => handleUpdateSelected({ costColumnKey: e.target.value as CostColumnKey })}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:border-blue-500"
                      >
                        {COST_COLUMN_OPTIONS.map((opt) => (
                          <option key={opt.key} value={opt.key}>
                            {isAr ? opt.labelAr : opt.labelTr}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-black text-slate-700 mb-1.5">
                        {isAr ? 'عمود الدولار ($) المرافق (اختياري)' : 'İkincil USD ($) Sütunu (İsteğe bağlı)'}
                      </label>
                      <select
                        value={selectedHouse.usdColumnKey || ''}
                        onChange={(e) =>
                          handleUpdateSelected({
                            usdColumnKey: (e.target.value || undefined) as CostColumnKey | undefined,
                          })
                        }
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white focus:outline-none focus:border-blue-500"
                      >
                        <option value="">{isAr ? '-- لا يوجد (ليرة تركية فقط ₺) --' : '-- Yok (Sadece TL) --'}</option>
                        {COST_COLUMN_OPTIONS.filter((o) => o.currency === 'USD').map((opt) => (
                          <option key={opt.key} value={opt.key}>
                            {isAr ? opt.labelAr : opt.labelTr}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-black text-slate-700 mb-1.5">
                      {isAr ? 'منهجية مطابقة الفواتير الافتراضية' : 'Varsayılan Eşleştirme Yöntemi'}
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {(
                        [
                          {
                            id: 'paper_print' as MatchingMethodology,
                            icon: 'fa-file-lines',
                            titleAr: 'مطبوعات ورقية (مقاس + كمية + ورق + أوجه)',
                            titleTr: 'Matbaa / Kağıt Baskı',
                          },
                          {
                            id: 'turkish_sku_usd_try' as MatchingMethodology,
                            icon: 'fa-tags',
                            titleAr: 'الاسم التركي والكود (دولار $ + ليرة ₺)',
                            titleTr: 'Türkçe İsim & SKU (USD+TRY)',
                          },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleUpdateSelected({ methodology: m.id })}
                          className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 text-start cursor-pointer transition ${
                            selectedHouse.methodology === m.id
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-blue-300'
                          }`}
                        >
                          <i className={`fas ${m.icon} shrink-0`}></i>
                          <span>{isAr ? m.titleAr : m.titleTr}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-black text-slate-700 mb-1.5">
                      {isAr ? 'رابط موقع المطبعة أو بوابة الدخول (اختياري)' : 'Matbaa Web Sitesi veya Giriş Portalı (İsteğe bağlı)'}
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="url"
                        dir="ltr"
                        value={selectedHouse.websiteUrl || ''}
                        onChange={(e) => handleUpdateSelected({ websiteUrl: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveAll();
                        }}
                        placeholder="https://turmatsan.com"
                        className="flex-1 h-10 px-3.5 rounded-xl border border-slate-200 text-sm font-mono text-slate-800 focus:outline-none focus:border-blue-500 text-left"
                      />
                      {safeSelectedUrl && (
                        <a
                          href={safeSelectedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-10 px-3.5 rounded-xl bg-slate-100 hover:bg-blue-600 text-slate-700 hover:text-white border border-slate-200 text-xs font-black flex items-center gap-1.5 transition shrink-0"
                        >
                          <i className="fas fa-external-link-alt"></i>
                          <span>{isAr ? 'فتح' : 'Aç'}</span>
                        </a>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">
                      {isAr
                        ? 'بعد تعديل الرابط أو أي إعداد، اضغط زر «حفظ التعديلات» بالأسفل (أو Enter) لتثبيته في قاعدة البيانات على جميع أجهزتك.'
                        : 'Bağlantıyı veya ayarları değiştirdikten sonra veritabanına kaydetmek için «Değişiklikleri Kaydet» düğmesine basın.'}
                    </p>
                  </div>
                </div>

                {/* Explicit Save Bar + Status Feedback */}
                <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs font-bold flex items-center gap-2">
                    {isSaving ? (
                      <span className="text-blue-600 flex items-center gap-1.5">
                        <i className="fas fa-circle-notch fa-spin"></i>
                        <span>{isAr ? 'جاري الحفظ في قاعدة البيانات...' : 'Veritabanına kaydediliyor...'}</span>
                      </span>
                    ) : hasUnsavedChanges ? (
                      <span className="text-amber-600 flex items-center gap-1.5">
                        <i className="fas fa-circle text-[7px]"></i>
                        <span>{isAr ? 'توجد تعديلات غير محفوظة' : 'Kaydedilmemiş değişiklikler var'}</span>
                      </span>
                    ) : saveState === 'saved_cloud' ? (
                      <span className="text-emerald-600 flex items-center gap-1.5">
                        <i className="fas fa-check-circle"></i>
                        <span>{isAr ? 'تم الحفظ في قاعدة البيانات بنجاح' : 'Veritabanına başarıyla kaydedildi'}</span>
                      </span>
                    ) : saveState === 'saved_local' ? (
                      <span className="text-emerald-700 flex items-center gap-1.5">
                        <i className="fas fa-check-circle"></i>
                        <span>{isAr ? 'تم الحفظ محلياً في المتصفح' : 'Tarayıcıya kaydedildi'}</span>
                      </span>
                    ) : (
                      <span className="text-slate-400 flex items-center gap-1.5">
                        <i className="fas fa-cloud-check"></i>
                        <span>{isAr ? 'جميع الإعدادات محفوظة ومتزامنة' : 'Tüm ayarlar güncel'}</span>
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveAll}
                    disabled={isSaving || !hasUnsavedChanges}
                    className={`h-10 px-5 rounded-xl text-xs font-black flex items-center gap-2 transition shrink-0 ${
                      hasUnsavedChanges
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm cursor-pointer'
                        : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                    }`}
                  >
                    <i className={`fas ${isSaving ? 'fa-spinner fa-spin' : 'fa-save'}`}></i>
                    <span>{isAr ? 'حفظ التعديلات' : 'Değişiklikleri Kaydet'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="h-full flex items-center justify-center text-slate-400 text-sm font-bold">
                {isAr ? 'اختر مطبعة من القائمة لتعديل إعداداتها' : 'Bir matbaa seçin'}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminPrintHousesModal;
