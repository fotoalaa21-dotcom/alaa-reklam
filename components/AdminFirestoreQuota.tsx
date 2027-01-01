import React, { useEffect, useState, useCallback } from 'react';
import { Lang } from '../types';
import { auth } from '../firebase';
import {
  FirestoreQuotaControls,
  setFirestoreQuotaControlsLocal,
} from '../firebaseService';
import { formatNumberLatin, formatTimeLatin } from '../utils/localeFormat';
import {
  FirestoreReadStats,
  subscribeFirestoreReadStats,
} from '../utils/firestoreReadTracker';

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

interface NextQuotaResetInfo {
  nextResetUtcIso: string;
  pacificOffsetLabel: string;
  istanbulDateKey: string;
  istanbulTimeLabel: string;
  istanbulHour: number;
  istanbulMinute: number;
  msUntilReset: number;
}

interface BackendMeterSnapshot {
  scope: 'backend_instance_memory';
  startedAt: string;
  totalReads: number;
  totalWrites: number;
  totalDeletes: number;
  routes: Array<{
    route: string;
    reads: number;
    writes: number;
    deletes: number;
  }>;
  note: string;
}

interface QuotaReport {
  firestoreStatus: 'healthy' | 'quota_exceeded' | 'error';
  statusDetail: string;
  projectId: string;
  databaseId: string;
  databaseIsNamed?: boolean;
  consoleUsageUrl: string;
  consoleBillingUrl: string;
  nextQuotaReset?: NextQuotaResetInfo;
  backendMeter?: BackendMeterSnapshot;
  sparkLimits: {
    editionBaseline?: string;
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
  const [browserStats, setBrowserStats] = useState<FirestoreReadStats | null>(null);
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

  useEffect(() => {
    return subscribeFirestoreReadStats((snap) => setBrowserStats(snap));
  }, []);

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
                    {formatTimeLatin(report.checkedAt, lang)}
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

        {report?.databaseIsNamed && (
          <div className="p-3.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 text-xs space-y-1">
            <div className="font-bold">
              {isAr
                ? 'تنبيه مهم: هذه قاعدة بيانات مسمّاة (وليست قاعدة default)'
                : 'Önemli Uyarı: Bu adlandırılmış (named) bir veritabanıdır'}
            </div>
            <div>
              {isAr ? (
                <>
                  المعرّف: <span className="font-mono font-semibold" dir="ltr">{report.databaseId}</span>. قد لا تنطبق الحصة المجانية على القاعدة المسمّاة حسب نوع القاعدة وخطة المشروع، لذا يجب التأكد دائماً من الاستهلاك والحدود الفعلية داخل Firebase Console.
                </>
              ) : (
                <>
                  Veritabanı: <span className="font-mono font-semibold" dir="ltr">{report.databaseId}</span>. Ücretsiz kota adlandırılmış veritabanlarında geçerli olmayabilir; gerçek limitleri Firebase Console üzerinden doğrulayın.
                </>
              )}
            </div>
          </div>
        )}

        {/* Clear KPI Summary Row (Standard edition reference limits + dynamic Pacific-midnight reset) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2 border-t border-slate-100">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="text-xs text-slate-500">
              {isAr ? 'المرجع اليومي للقراءة (Standard)' : 'Günlük Okuma Referansı (Standard)'}
            </div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
              {formatNumberLatin(report?.sparkLimits.dailyReads ?? 50000)}
            </div>
            <div className="text-[11px] text-slate-500">
              {report?.nextQuotaReset
                ? isAr
                  ? `التجدد القادم: ${report.nextQuotaReset.istanbulTimeLabel} بتوقيت تركيا (${report.nextQuotaReset.pacificOffsetLabel})`
                  : `Sonraki yenilenme: TR ${report.nextQuotaReset.istanbulTimeLabel} (${report.nextQuotaReset.pacificOffsetLabel})`
                : isAr
                ? 'منتصف الليل بتوقيت المحيط الهادئ (11:00 شتاءً / 10:00 صيفاً في تركيا)'
                : 'Pasifik gece yarısı (TR kış 11:00 / yaz 10:00)'}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="text-xs text-slate-500">
              {isAr ? 'المرجع اليومي للكتابة / الحذف (Standard)' : 'Günlük Yazma / Silme (Standard)'}
            </div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums" dir="ltr">
              {formatNumberLatin(report?.sparkLimits.dailyWrites ?? 20000)} / {formatNumberLatin(report?.sparkLimits.dailyDeletes ?? 20000)}
            </div>
            <div className="text-[11px] text-slate-500">
              {isAr ? 'الحدود الفعلية تعتمد على نوع قاعدة البيانات في Console' : 'Gerçek limitler veritabanı sürümüne göre değişir'}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="text-xs text-slate-500">{isAr ? 'البيانات الأساسية المحفوظة' : 'Kayıtlı Temel Veriler'}</div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
              {formatNumberLatin(report?.totals.coreDocs || 0)}
            </div>
            <div className="text-[11px] text-slate-500">
              {isAr ? 'طلبات، منتجات، عملاء، كوبونات، رسائل' : 'Siparişler, ürünler, müşteriler, kuponlar'}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
            <div className="text-xs text-slate-500">{isAr ? 'السجلات المتراكمة (قابلة للتنظيف)' : 'Temizlenebilir Günlük Kayıtları'}</div>
            <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
              {formatNumberLatin(report?.totals.logDocs || 0)}
            </div>
            <div className="text-[11px] text-slate-500">
              {isAr ? 'أخطاء وبحث ونشاط — لا تؤثر على الطلبات' : 'Hata, arama ve aktivite kayıtları'}
            </div>
          </div>
        </div>
      </div>

      {/* Three strictly separated measurement sources — NEVER summed together */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 1) Backend per-instance in-memory meter */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="space-y-1 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {isAr ? 'ما رصده الـ Backend (منذ آخر تشغيل، لكل نسخة سيرفر)' : 'Backend Tarafından Ölçülen (Son başlatmadan beri, sunucu örneği başına)'}
            </h3>
            <p className="text-[11px] text-slate-500">
              {isAr
                ? 'عداد ذاكرة لهذه النسخة فقط — ليس استهلاك المشروع الكلي.'
                : 'Yalnızca bu sunucu örneğinin bellek sayacıdır; proje toplamı değildir.'}
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="text-[11px] text-slate-500">{isAr ? 'قراءات' : 'Okuma'}</div>
              <div className="text-base font-bold text-slate-900 font-mono tabular-nums">
                {formatNumberLatin(report?.backendMeter?.totalReads || 0)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="text-[11px] text-slate-500">{isAr ? 'كتابات' : 'Yazma'}</div>
              <div className="text-base font-bold text-slate-900 font-mono tabular-nums">
                {formatNumberLatin(report?.backendMeter?.totalWrites || 0)}
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="text-[11px] text-slate-500">{isAr ? 'حذف' : 'Silme'}</div>
              <div className="text-base font-bold text-slate-900 font-mono tabular-nums">
                {formatNumberLatin(report?.backendMeter?.totalDeletes || 0)}
              </div>
            </div>
          </div>
          {report?.backendMeter?.startedAt && (
            <div className="text-[11px] text-slate-400">
              {isAr ? 'بداية الرصد:' : 'Başlangıç:'}{' '}
              <span className="font-mono tabular-nums">{formatTimeLatin(report.backendMeter.startedAt, lang)}</span>
            </div>
          )}
          <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 border-t border-slate-100 pt-1">
            {(report?.backendMeter?.routes || []).length === 0 ? (
              <div className="py-3 text-xs text-slate-400 text-center">
                {isAr ? 'لا توجد قراءات مسجلة بعد في هذه النسخة' : 'Bu örnekte henüz kayıtlı okuma yok'}
              </div>
            ) : (
              (report?.backendMeter?.routes || []).map((row) => (
                <div key={row.route} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono text-slate-700 truncate" dir="ltr" title={row.route}>
                    {row.route}
                  </span>
                  <span className="font-mono tabular-nums text-slate-900 shrink-0" dir="ltr">
                    R:{formatNumberLatin(row.reads)} · W:{formatNumberLatin(row.writes)} · D:{formatNumberLatin(row.deletes)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* 2) Browser session reads */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="space-y-1 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {isAr ? 'ما رصده هذا المتصفح' : 'Bu Tarayıcının Ölçtüğü'}
            </h3>
            <p className="text-[11px] text-slate-500">
              {isAr
                ? 'قراءات SDK في تبويب المتصفح الحالي فقط — ليس استهلاك المشروع الكلي.'
                : 'Yalnızca mevcut tarayıcı sekmesindeki SDK okumalarıdır; proje toplamı değildir.'}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between">
            <span className="text-xs text-slate-600">{isAr ? 'قراءات الجلسة الحالية' : 'Mevcut oturum okumaları'}</span>
            <span className="text-lg font-bold text-slate-900 font-mono tabular-nums">
              {formatNumberLatin(browserStats?.totalReads || 0)}
            </span>
          </div>
          <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 border-t border-slate-100 pt-1">
            {Object.entries(browserStats?.byPage || {}).length === 0 ? (
              <div className="py-3 text-xs text-slate-400 text-center">
                {isAr ? 'لا توجد قراءات مسجلة في هذا التبويب' : 'Bu sekmede kayıtlı okuma yok'}
              </div>
            ) : (
              Object.entries(browserStats?.byPage || {})
                .sort((a, b) => b[1] - a[1])
                .map(([page, count]) => (
                  <div key={page} className="py-1.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono text-slate-700 truncate" dir="ltr">
                      {page}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                      {formatNumberLatin(count)}
                    </span>
                  </div>
                ))
            )}
          </div>
        </div>

        {/* 3) Authoritative Firebase Console usage */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="space-y-1 border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                {isAr ? 'الاستهلاك الفعلي: من Firebase Console' : 'Gerçek Kullanım: Firebase Console'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {isAr
                  ? 'المصدر الرسمي الوحيد لإجمالي استهلاك المشروع والحدود الفعلية حسب نوع قاعدة البيانات.'
                  : 'Toplam proje kullanımının ve veritabanı sürümüne göre gerçek limitlerin tek resmi kaynağıdır.'}
              </p>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {isAr
                ? 'لا يمكن جمع عدّاد السيرفر أو المتصفح معاً أو اعتبارهما إجمالي المشروع لأن هناك نسخ سيرفر متعددة وزواراً متعددين وتكلفة استعلامات وفهارس إضافية.'
                : 'Sunucu ve tarayıcı sayaçları birden fazla örnek, ziyaretçi ve indeks maliyeti nedeniyle toplanmaz veya proje toplamı sayılmaz.'}
            </p>
          </div>
          <div className="flex flex-col gap-2 pt-2">
            {report?.consoleUsageUrl && (
              <a
                href={report.consoleUsageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full justify-center px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors inline-flex items-center gap-2"
              >
                <i className="fas fa-external-link-alt text-[11px]" />
                <span>{isAr ? 'فتح الاستخدام الفعلي في Firebase Console' : 'Firebase Console Kullanımını Aç'}</span>
              </a>
            )}
            {report?.consoleBillingUrl && (
              <a
                href={report.consoleBillingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full justify-center px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors inline-flex items-center gap-2"
              >
                <span>{isAr ? 'إعدادات قاعدة البيانات والخطة' : 'Veritabanı ve Plan Ayarları'}</span>
                <i className="fas fa-arrow-up-right-from-square text-[10px]" />
              </a>
            )}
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
                        {formatNumberLatin(count)} {isAr ? 'سجل' : 'kayıt'}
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
                    {formatNumberLatin(col.count)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Plain-language guidance on database editions, Pacific reset & Blaze upgrade */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              {isAr ? 'توضيح حدود الحصة ووقت التجدد' : 'Kota Limitleri ve Yenilenme Zamanı'}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {isAr
                ? 'تعتمد الحدود اليومية على نوع قاعدة البيانات في Firebase (في Standard المجاني: 50,000 قراءة، 20,000 كتابة، و 20,000 حذف يومياً). وقد لا تنطبق الحصة المجانية على القواعد المسمّاة أو تختلف في Enterprise، لذلك المرجع النهائي هو Firebase Console. يتجدد العداد عند منتصف الليل بتوقيت المحيط الهادئ (11:00 صباحاً في تركيا شتاءً و 10:00 صيفاً).'
                : 'Günlük limitler veritabanı sürümüne göre değişir (Standard ücretsiz: 50,000 okuma, 20,000 yazma, 20,000 silme). Adlandırılmış veritabanlarında veya Enterprise sürümünde koşullar farklı olabilir; resmi kaynak Firebase Console\'dur. Sıfırlama Pasifik gece yarısındadır (TR kış 11:00, yaz 10:00).'}
            </p>
            {report?.consoleBillingUrl && (
              <a
                href={report.consoleBillingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
              >
                <span>{isAr ? 'مراجعة الخطة والترقية إلى Blaze في Firebase' : 'Firebase Planı ve Blaze Ayarlarını Aç'}</span>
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
