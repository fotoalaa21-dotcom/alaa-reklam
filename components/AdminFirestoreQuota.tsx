import React, { useEffect, useState, useCallback } from 'react';
import { Lang } from '../types';
import { auth } from '../firebase';
import {
  FirestoreQuotaControls,
  setFirestoreQuotaControlsLocal,
} from '../firebaseService';

interface AdminFirestoreQuotaProps {
  lang: Lang;
  showToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

interface CollectionCountRow {
  key: string;
  labelAr: string;
  labelTr: string;
  category: 'core' | 'logs' | 'audit' | string;
  count: number;
}

interface QuotaReport {
  firestoreStatus: 'healthy' | 'quota_exceeded' | 'error';
  statusDetail: string;
  projectId: string;
  databaseId: string;
  consoleUsageUrl: string;
  consoleBillingUrl: string;
  sparkLimits: {
    dailyReads: number;
    dailyWrites: number;
    dailyDeletes: number;
    storageGiB: number;
  };
  totals: {
    coreDocs: number;
    logDocs: number;
  };
  collections: CollectionCountRow[];
  quotaControls: FirestoreQuotaControls;
  checkedAt: string;
}

export const AdminFirestoreQuota: React.FC<AdminFirestoreQuotaProps> = ({ lang, showToast }) => {
  const isAr = lang === 'ar';

  const [report, setReport] = useState<QuotaReport | null>(null);
  const [controls, setControls] = useState<FirestoreQuotaControls>({
    logSearchesToCloud: false,
    logNonCriticalErrorsToCloud: false,
    lowReadAdminMode: true,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingControls, setSavingControls] = useState(false);
  const [cleaningLogs, setCleaningLogs] = useState(false);
  const [selectedLogs, setSelectedLogs] = useState<string[]>(['system_logs', 'search_logs']);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const getTokenHeader = async () => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) {
      throw new Error(isAr ? 'يرجى تسجيل الدخول كمدير عام أولاً.' : 'Lütfen önce Süper Yönetici olarak giriş yapın.');
    }
    return { Authorization: `Bearer ${token}` };
  };

  const loadQuotaReport = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);

      const headers = await getTokenHeader();
      const resp = await fetch('/api/admin/firestore-quota', { headers });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || (isAr ? 'تعذر جلب حالة قاعدة البيانات' : 'Veritabanı durumu alınamadı'));
      }
      setReport(data as QuotaReport);
      if (data.quotaControls) {
        setControls(data.quotaControls);
        setFirestoreQuotaControlsLocal(data.quotaControls);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || (isAr ? 'حدث خطأ أثناء فحص الحصة' : 'Kota kontrolünde hata oluştu'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAr]);

  useEffect(() => {
    void loadQuotaReport(false);
  }, [loadQuotaReport]);

  const handleSaveControls = async () => {
    setSavingControls(true);
    try {
      const headers = await getTokenHeader();
      const resp = await fetch('/api/admin/firestore-quota/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(controls),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || (isAr ? 'فشل حفظ إعدادات الحصة' : 'Kota ayarları kaydedilemedi'));
      }
      setFirestoreQuotaControlsLocal(controls);
      if (showToast) {
        showToast(
          data.message || (isAr ? 'تم حفظ إعدادات توفير الحصة بنجاح' : 'Kota koruma ayarları kaydedildi'),
          'success'
        );
      }
    } catch (err: any) {
      if (showToast) showToast(err?.message || (isAr ? 'تعذر الحفظ' : 'Kaydedilemedi'), 'error');
    } finally {
      setSavingControls(false);
    }
  };

  const toggleLogSelection = (key: string) => {
    setSelectedLogs((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const handleCleanupLogs = async () => {
    if (selectedLogs.length === 0) return;
    setCleaningLogs(true);
    try {
      const headers = await getTokenHeader();
      const resp = await fetch('/api/admin/firestore-quota/cleanup-logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ collections: selectedLogs }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || (isAr ? 'تعذر تنظيف السجلات' : 'Günlükler temizlenemedi'));
      }
      if (showToast) {
        showToast(
          data.message || (isAr ? `تم تنظيف ${data.totalDeleted || 0} سجل بنجاح` : `${data.totalDeleted || 0} kayıt temizlendi`),
          'success'
        );
      }
      await loadQuotaReport(true);
    } catch (err: any) {
      if (showToast) showToast(err?.message || (isAr ? 'تعذر التنظيف' : 'Temizlenemedi'), 'error');
    } finally {
      setCleaningLogs(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="h-7 w-72 bg-slate-100 rounded-lg animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-24 bg-slate-100 rounded-xl animate-pulse" />
          <div className="h-24 bg-slate-100 rounded-xl animate-pulse" />
          <div className="h-24 bg-slate-100 rounded-xl animate-pulse" />
        </div>
        <div className="h-56 bg-slate-100 rounded-xl animate-pulse" />
      </div>
    );
  }

  const isHealthy = report?.firestoreStatus === 'healthy';
  const isQuotaExhausted = report?.firestoreStatus === 'quota_exceeded';

  return (
    <div className="space-y-6" dir={isAr ? 'rtl' : 'ltr'}>
      {/* Header & Direct Firebase Console Links */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              {isAr ? 'حصة قاعدة البيانات والتحكم بالاستهلاك' : 'Veritabanı Kotası ve Kullanım Kontrolü'}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span
                className={
                  isHealthy
                    ? 'text-emerald-700 font-semibold'
                    : isQuotaExhausted
                    ? 'text-rose-700 font-semibold'
                    : 'text-amber-700 font-semibold'
                }
              >
                {isHealthy
                  ? isAr
                    ? 'الحصة متوفرة وقاعدة البيانات تعمل بشكل طبيعي'
                    : 'Kota müsait, veritabanı normal çalışıyor'
                  : isQuotaExhausted
                  ? isAr
                    ? 'تم الوصول للحد اليومي المجاني'
                    : 'Günlük ücretsiz limit doldu'
                  : isAr
                  ? 'يتطلب مراجعة الاتصال'
                  : 'Bağlantı kontrolü gerekiyor'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono" dir="ltr">
                {report?.projectId || 'alaa-reklam'}
              </span>
              {report?.checkedAt && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {new Date(report.checkedAt).toLocaleTimeString(isAr ? 'ar-EG' : 'tr-TR')}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void loadQuotaReport(true)}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-2"
            >
              <i className={`fas fa-sync-alt text-slate-500 ${refreshing ? 'fa-spin' : ''}`} />
              <span>{isAr ? 'تحديث الفحص' : 'Durumu Yenile'}</span>
            </button>
            {report?.consoleUsageUrl && (
              <a
                href={report.consoleUsageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-2"
              >
                <i className="fas fa-external-link-alt text-[11px]" />
                <span>{isAr ? 'فتح عدّاد الحصة المباشر في Firebase' : 'Firebase Canlı Kota Ekranını Aç'}</span>
              </a>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs font-medium">
            {errorMsg}
          </div>
        )}

        {report?.statusDetail && (
          <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs font-medium">
            {report.statusDetail}
          </div>
        )}

        {/* Clear KPI Summary Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="text-xs text-slate-500">{isAr ? 'الحد المجاني اليومي للقراءة' : 'Günlük Ücretsiz Okuma Limiti'}</div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
              {(report?.sparkLimits.dailyReads || 50000).toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500">
              {isAr ? 'يتجدد يومياً الساعة 10:00 ص بتوقيت تركيا' : 'Her gün TR 10:00\'da yenilenir'}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="text-xs text-slate-500">{isAr ? 'الحد المجاني اليومي للكتابة' : 'Günlük Ücretsiz Yazma Limiti'}</div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
              {(report?.sparkLimits.dailyWrites || 20000).toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500">
              {isAr ? 'خطة Spark المجانية (توسع تلقائي في Blaze)' : 'Spark ücretsiz plan (Blaze ile sınırsız)'}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="text-xs text-slate-500">{isAr ? 'البيانات الأساسية المحفوظة' : 'Kayıtlı Temel Veriler'}</div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
              {(report?.totals.coreDocs || 0).toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500">
              {isAr ? 'طلبات، منتجات، عملاء، كوبونات، رسائل' : 'Siparişler, ürünler, müşteriler, kuponlar'}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="text-xs text-slate-500">{isAr ? 'السجلات المتراكمة (قابلة للتنظيف)' : 'Temizlenebilir Günlük Kayıtları'}</div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
              {(report?.totals.logDocs || 0).toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500">
              {isAr ? 'أخطاء وبحث ونشاط — لا تؤثر على الطلبات' : 'Hata, arama ve aktivite kayıtları'}
            </div>
          </div>
        </div>
      </div>

      {/* Main 2-Column Controls & Live Collection Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Quota Protection Switches & Log Cleanup */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="pb-4 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {isAr ? 'التحكم بتوفير الحصة اليومية' : 'Günlük Kota Tasarruf Kontrolleri'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {isAr
                  ? 'أوقف التسجيلات الثانوية التي تستهلك آلاف الكتابات دون فائدة، واحتفظ بالحصة للطلبات والعملاء فقط.'
                  : 'Gereksiz yazma tüketen kayıtları kapatıp kotayı yalnızca sipariş ve müşterilere ayırın.'}
              </p>
            </div>

            <div className="space-y-4">
              {/* Toggle 1: Low-read Admin Mode */}
              <div className="flex items-center justify-between gap-4 py-2 border-b border-slate-100">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {isAr ? 'وضع توفير القراءات في لوحة المدير (موصى به)' : 'Yönetim Paneli Düşük Okuma Modu (Önerilen)'}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {isAr
                      ? 'لا يفتح سجلات النشاط والتدقيق في الخلفية إلا عند دخولك لصفحة السجلات فعلياً.'
                      : 'Aktivite ve denetim kayıtlarını yalnızca ilgili sekmeyi açtığınızda yükler.'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={controls.lowReadAdminMode}
                  onClick={() => setControls((prev) => ({ ...prev, lowReadAdminMode: !prev.lowReadAdminMode }))}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    controls.lowReadAdminMode ? 'bg-slate-900' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      controls.lowReadAdminMode
                        ? isAr
                          ? '-translate-x-6'
                          : 'translate-x-6'
                        : isAr
                        ? '-translate-x-1'
                        : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* Toggle 2: Search Logging */}
              <div className="flex items-center justify-between gap-4 py-2 border-b border-slate-100">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {isAr ? 'حفظ كلمات بحث الزوار في السحابة (search_logs)' : 'Ziyaretçi Aramalarını Buluta Kaydet (search_logs)'}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {isAr
                      ? 'إيقافه يوفّر كتابة جديدة مع كل بحث يقوم به الزائر (الإيقاف موصى به لتوفير الحصة).'
                      : 'Kapalı tutmak her aramada ekstra Firestore yazma tüketimini önler.'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={controls.logSearchesToCloud}
                  onClick={() => setControls((prev) => ({ ...prev, logSearchesToCloud: !prev.logSearchesToCloud }))}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    controls.logSearchesToCloud ? 'bg-slate-900' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      controls.logSearchesToCloud
                        ? isAr
                          ? '-translate-x-6'
                          : 'translate-x-6'
                        : isAr
                        ? '-translate-x-1'
                        : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* Toggle 3: Non-critical Error Logging */}
              <div className="flex items-center justify-between gap-4 py-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {isAr ? 'تسجيل تنبيهات المتصفح غير الحرجة (404 / Rejections)' : 'Kritik Olmayan Tarayıcı Uyarılarını Kaydet'}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {isAr
                      ? 'إيقافه يمنع امتلاء سجل الأخطاء بتحذيرات عادية مع الإبقاء على تسجيل الأعطال الحقيقية فقط.'
                      : 'Kapalı olduğunda yalnızca gerçek sistem çökmeleri kaydedilir.'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={controls.logNonCriticalErrorsToCloud}
                  onClick={() =>
                    setControls((prev) => ({
                      ...prev,
                      logNonCriticalErrorsToCloud: !prev.logNonCriticalErrorsToCloud,
                    }))
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    controls.logNonCriticalErrorsToCloud ? 'bg-slate-900' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      controls.logNonCriticalErrorsToCloud
                        ? isAr
                          ? '-translate-x-6'
                          : 'translate-x-6'
                        : isAr
                        ? '-translate-x-1'
                        : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={savingControls}
                onClick={() => void handleSaveControls()}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-2"
              >
                <i className={`fas ${savingControls ? 'fa-spinner fa-spin' : 'fa-save'}`} />
                <span>{isAr ? 'حفظ إعدادات توفير الحصة' : 'Kota Tasarruf Ayarlarını Kaydet'}</span>
              </button>
            </div>
          </div>

          {/* Safe One-Click Log Cleanup */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {isAr ? 'تنظيف السجلات القديمة المتراكمة' : 'Biriken Eski Günlükleri Temizle'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {isAr
                  ? 'يحذف السجلات التقنية المحددة فقط لتخفيف قاعدة البيانات، ولا يمس الطلبات أو المنتجات أو العملاء أو المفاتيح.'
                  : 'Yalnızca seçili teknik günlükleri siler; sipariş, ürün, müşteri ve ayarlara dokunmaz.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { key: 'system_logs', ar: 'سجل الأخطاء (system_logs)', tr: 'Hata Günlükleri' },
                { key: 'search_logs', ar: 'سجل البحث (search_logs)', tr: 'Arama Günlükleri' },
                { key: 'activity_logs', ar: 'سجل النشاط (activity_logs)', tr: 'Aktivite Günlükleri' },
              ].map((item) => {
                const count = report?.collections.find((c) => c.key === item.key)?.count ?? 0;
                const checked = selectedLogs.includes(item.key);
                return (
                  <label
                    key={item.key}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-colors flex items-start gap-2.5 ${
                      checked ? 'border-slate-900 bg-slate-50' : 'border-slate-200 bg-white hover:bg-slate-50/50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleLogSelection(item.key)}
                      className="mt-0.5 accent-slate-900"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">{isAr ? item.ar : item.tr}</div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                        {count.toLocaleString()} {isAr ? 'سجل' : 'kayıt'}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                disabled={cleaningLogs || selectedLogs.length === 0}
                onClick={() => void handleCleanupLogs()}
                className="px-5 py-2.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-2"
              >
                <i className={`fas ${cleaningLogs ? 'fa-spinner fa-spin' : 'fa-broom'}`} />
                <span>{isAr ? 'تنظيف السجلات المحددة الآن' : 'Seçili Günlükleri Şimdi Temizle'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: Collection Sizes + Permanent Unlimited Option (Blaze) */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {isAr ? 'توزيع البيانات في Firestore' : 'Firestore Koleksiyon Dağılımı'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {isAr ? 'أعداد حقيقية فورية بأقل استهلاك قراءة ممكن.' : 'En düşük okuma maliyetiyle gerçek canlı sayılar.'}
              </p>
            </div>

            <div className="divide-y divide-slate-100">
              {(report?.collections || []).map((col) => (
                <div key={col.key} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 truncate">{isAr ? col.labelAr : col.labelTr}</div>
                    <div className="text-[11px] font-mono text-slate-400" dir="ltr">
                      {col.key}
                    </div>
                  </div>
                  <div className="font-mono tabular-nums font-bold text-slate-900 shrink-0">
                    {col.count.toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Plain-language guidance on ending quota caps forever */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              {isAr ? 'كيف تتخلص من قلق الحصة اليومية نهائياً؟' : 'Günlük Kota Sınırından Kalıcı Olarak Nasıl Kurtulursunuz?'}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {isAr
                ? 'طالما بقيت على الخطة المجانية (Spark)، يتوقف Firestore مؤقتاً إذا تجاوزت 50 ألف قراءة أو 20 ألف كتابة في اليوم. أما إذا فعّلت خطة Blaze في Firebase فتبقى أول 50 ألف قراءة و20 ألف كتابة يومياً مجانية تماماً، ولا يتوقف الموقع أبداً حتى لو ارتفعت الزيارات.'
                : 'Spark ücretsiz planında günlük 50.000 okuma veya 20.000 yazma aşılırsa geçici duraklama olur. Blaze planına geçildiğinde aynı günlük ücretsiz haklar aynen devam eder ve site hiçbir zaman kota nedeniyle durmaz.'}
            </p>
            {report?.consoleBillingUrl && (
              <a
                href={report.consoleBillingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 hover:underline pt-1"
              >
                <span>{isAr ? 'مراجعة الخطة والعدّاد الدقيق في لوحة Firebase' : 'Firebase Plan ve Kullanım Detaylarını İncele'}</span>
                <i className="fas fa-arrow-up-right-from-square text-[10px]" />
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default AdminFirestoreQuota;
