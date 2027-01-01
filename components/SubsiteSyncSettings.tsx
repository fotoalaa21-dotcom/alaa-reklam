import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useDraggableScroll } from '../hooks/useDraggableScroll';
import { Lang, SubsiteSyncConfig } from '../types';
import { requestConfirm } from '../utils/actionPopup';
import {
  getSubsiteSyncFromFirestore,
  saveSubsiteSyncToFirestore,
  DEFAULT_SUBSITE_SYNC_CONFIG
} from '../adminFirebaseService';
import { authFetch } from '../utils/authFetch';

type ComputedSubscriptionStatus = 'active' | 'expiring_soon' | 'expired' | 'unknown';

interface SubsiteHealthSnapshot {
  serverOk: boolean | null;
  serverCheckedAt: string | null;
  serverHttpStatus: number | null;
  serverLatencyMs: number | null;
  serverCheckSource: string | null;
  dbOk: boolean | null;
  dbCheckedAt: string | null;
  operationsOk: boolean | null;
  operationsCheckedAt: string | null;
  lastActivityAt: string | null;
  lastEventType: string | null;
  lastContactAt: string | null;
  lastHeartbeatAt: string | null;
  syncStatus: 'ok' | 'failed' | 'unknown';
  notificationStatus: 'ok' | 'failed' | 'unmeasured';
}

interface SubsiteDailyStatsSnapshot {
  date: string;
  orders: number;
  bookings: number;
  errors: number;
  syncFailures: number;
}

interface RegistrySubsite {
  id: string;
  name: string;
  origin: string;
  restaurantId: string;
  keyLast4?: string;
  status: 'active' | 'disabled';
  createdAt?: string;
  subscriptionPlan?: string;
  subscriptionEndDate?: string;
  lastRenewedAt?: string;
  latestInvoiceNumber?: string;
  latestPaidAmount?: number;
  currency?: string;
  allowCatalogSync?: boolean;
  subscriptionStatus: ComputedSubscriptionStatus;
  daysRemaining: number | null;
  health?: SubsiteHealthSnapshot;
  dailyStats?: SubsiteDailyStatsSnapshot;
}

interface SubscriptionCounts {
  total: number;
  active: number;
  expiring_soon: number;
  expired: number;
  unknown: number;
}

const EMPTY_SUBSITE_COUNTS: SubscriptionCounts = {
  total: 0,
  active: 0,
  expiring_soon: 0,
  expired: 0,
  unknown: 0,
};

interface SubsiteSyncSettingsProps {
  lang: Lang;
  showToast?: (msg: string, type: 'success' | 'error' | 'info') => void;
  onClose?: () => void;
}

export const SubsiteSyncSettings: React.FC<SubsiteSyncSettingsProps> = ({ 
  lang, 
  showToast = () => {}, 
  onClose 
}) => {
  const isAr = lang === 'ar';
  const subsiteTabsRef = useDraggableScroll<HTMLDivElement>();

  // Live registry state (single source of truth: GET /api/admin/subsites)
  const [registrySubsites, setRegistrySubsites] = useState<RegistrySubsite[]>([]);
  const [subsitesCounts, setSubsitesCounts] = useState<SubscriptionCounts>(EMPTY_SUBSITE_COUNTS);
  const [subsitesStale, setSubsitesStale] = useState<boolean>(false);
  const [subsitesLastUpdated, setSubsitesLastUpdated] = useState<string | null>(null);
  const [loadingSubsites, setLoadingSubsites] = useState<boolean>(true);
  const [subsitesFetchError, setSubsitesFetchError] = useState<string | null>(null);
  const [busySubsiteId, setBusySubsiteId] = useState<string | null>(null);
  const [isSendingTestAlert, setIsSendingTestAlert] = useState<boolean>(false);

  // One-time rawKey display modal (cleared immediately on close)
  const [oneTimeKeyModal, setOneTimeKeyModal] = useState<{
    subsiteName: string;
    rawKey: string;
    action: 'created' | 'regenerated';
  } | null>(null);

  // State for subsite addition
  const [newSubName, setNewSubName] = useState('');
  const [newSubOrigin, setNewSubOrigin] = useState('');
  const [newSubRestaurantId, setNewSubRestaurantId] = useState('');
  const [isAddingSubsite, setIsAddingSubsite] = useState<boolean>(false);

  // State for subscription renewal
  const [renewingSite, setRenewingSubsite] = useState<RegistrySubsite | null>(null);
  const [renewDays, setRenewDays] = useState('365');
  const [renewPlan, setRenewPlan] = useState('yearly');
  const [isRenewing, setIsRenewing] = useState<boolean>(false);

  const computeCountsLocal = (list: RegistrySubsite[]): SubscriptionCounts => {
    const next: SubscriptionCounts = {
      total: list.length,
      active: 0,
      expiring_soon: 0,
      expired: 0,
      unknown: 0,
    };
    for (const item of list) {
      const s = item.subscriptionStatus;
      if (s === 'active' || s === 'expiring_soon' || s === 'expired' || s === 'unknown') {
        next[s] += 1;
      } else {
        next.unknown += 1;
      }
    }
    return next;
  };

  const fetchSubsites = useCallback(async () => {
    try {
      setLoadingSubsites(true);
      const res = await authFetch('/api/admin/subsites');
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !Array.isArray(data.subsites)) {
        setSubsitesStale(true);
        setSubsitesFetchError(data.error || (isAr ? 'تعذر جلب سجل المواقع من السيرفر' : 'Alt site listesi alınamadı'));
        return;
      }
      const list: RegistrySubsite[] = data.subsites;
      setRegistrySubsites(list);
      setSubsitesCounts(data.counts && typeof data.counts.total === 'number' ? data.counts : computeCountsLocal(list));
      setSubsitesStale(Boolean(data.stale));
      setSubsitesLastUpdated(typeof data.lastUpdated === 'string' ? data.lastUpdated : null);
      setSubsitesFetchError(null);
    } catch (err: any) {
      setSubsitesStale(true);
      setSubsitesFetchError(err?.message || (isAr ? 'خطأ في الاتصال بالسيرفر' : 'Sunucu bağlantı hatası'));
    } finally {
      setLoadingSubsites(false);
    }
  }, [isAr]);

  useEffect(() => {
    void fetchSubsites();
  }, [fetchSubsites]);

  const handleSendTestAlert = async () => {
    try {
      setIsSendingTestAlert(true);
      const res = await authFetch('/api/admin/subsites/test-alert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.sent) {
        showToast(
          isAr ? 'تم إرسال التنبيه التجريبي إلى تيليجرام بنجاح' : 'Test uyarısı Telegram\'a başarıyla gönderildi',
          'success'
        );
      } else {
        showToast(
          data.error || (isAr ? 'تعذر إرسال التنبيه التجريبي إلى تيليجرام' : 'Test uyarısı gönderilemedi'),
          'error'
        );
      }
    } catch (err: any) {
      showToast(err?.message || (isAr ? 'تعذر الاتصال بالخادم' : 'Sunucu bağlantı hatası'), 'error');
    } finally {
      setIsSendingTestAlert(false);
    }
  };

  const formatLastUpdated = (iso: string | null): string => {
    if (!iso) return isAr ? 'غير معروف' : 'Bilinmiyor';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return isAr ? 'غير معروف' : 'Bilinmiyor';
    return d.toLocaleString(isAr ? 'ar-EG-u-nu-latn' : 'tr-TR', {
      timeZone: 'Europe/Istanbul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleCreateSubsite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubName.trim() || !newSubOrigin.trim() || !newSubRestaurantId.trim()) {
      showToast(isAr ? '⚠️ يرجى ملء جميع الحقول المطلوبة' : '⚠️ Lütfen tüm zorunlu alanları doldurun', 'error');
      return;
    }
    
    // Clean origin URL
    let cleanOrigin = newSubOrigin.trim().toLowerCase();
    if (!cleanOrigin.startsWith('http://') && !cleanOrigin.startsWith('https://')) {
      cleanOrigin = `https://${cleanOrigin}`;
    }

    try {
      setIsAddingSubsite(true);
      const createdName = newSubName.trim();
      const res = await authFetch('/api/admin/subsites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: createdName,
          origin: cleanOrigin,
          restaurantId: newSubRestaurantId.trim()
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        showToast(isAr ? '🎉 تم إضافة الموقع الفرعي وتوليد المفتاح الآمن!' : '🎉 Alt site başarıyla eklendi ve güvenli anahtar oluşturuldu!', 'success');
        setNewSubName('');
        setNewSubOrigin('');
        setNewSubRestaurantId('');
        setIsModalOpen(false);
        if (typeof data.rawKey === 'string' && data.rawKey) {
          setOneTimeKeyModal({
            subsiteName: createdName,
            rawKey: data.rawKey,
            action: 'created',
          });
        }
        await fetchSubsites();
      } else {
        showToast(data.error || (isAr ? 'لم يتم الحفظ، أعد المحاولة' : 'Alt site eklenemedi'), 'error');
      }
    } catch (err: any) {
      showToast(err.message || (isAr ? 'حدث خطأ أثناء الإضافة' : 'Hata oluştu'), 'error');
    } finally {
      setIsAddingSubsite(false);
    }
  };

  const handleRenewSubsiteSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewingSite) return;

    const days = Number(renewDays);
    if (!Number.isInteger(days) || days < 1 || days > 400) {
      showToast(isAr ? 'يرجى إدخال عدد أيام صحيح بين 1 و 400' : 'Lütfen 1-400 arası tam sayı girin', 'error');
      return;
    }

    try {
      setIsRenewing(true);
      const res = await authFetch(`/api/admin/subsites/${encodeURIComponent(renewingSite.id)}/renew`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          durationDays: days,
          plan: renewPlan
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        showToast(
          isAr ? `📅 تم تجديد اشتراك الموقع بنجاح لغاية ${data.newEndDate}` : `📅 Abonelik ${data.newEndDate} tarihine kadar uzatıldı!`,
          'success'
        );
        setRenewingSubsite(null);
        await fetchSubsites();
      } else {
        showToast(data.error || (isAr ? 'لم يتم الحفظ، أعد المحاولة' : 'Abonelik yenilenemedi'), 'error');
      }
    } catch (err: any) {
      showToast(err.message || (isAr ? 'حدث خطأ أثناء التجديد' : 'Hata oluştu'), 'error');
    } finally {
      setIsRenewing(false);
    }
  };

  const handleToggleSubsite = async (sub: RegistrySubsite) => {
    const nextStatus: 'active' | 'disabled' = sub.status === 'active' ? 'disabled' : 'active';
    try {
      setBusySubsiteId(sub.id);
      const res = await authFetch(`/api/admin/subsites/${encodeURIComponent(sub.id)}/toggle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        showToast(
          nextStatus === 'active'
            ? (isAr ? `✅ تم تفعيل الموقع "${sub.name}"` : `✅ "${sub.name}" etkinleştirildi`)
            : (isAr ? `⏸️ تم تعطيل الموقع "${sub.name}"` : `⏸️ "${sub.name}" devre dışı bırakıldı`),
          'success'
        );
        await fetchSubsites();
      } else {
        showToast(data.error || (isAr ? 'لم يتم الحفظ، أعد المحاولة' : 'Durum güncellenemedi'), 'error');
      }
    } catch (err: any) {
      showToast(err.message || (isAr ? 'حدث خطأ أثناء تحديث الحالة' : 'Hata oluştu'), 'error');
    } finally {
      setBusySubsiteId(null);
    }
  };

  const handleRegenerateSubsiteKey = async (sub: RegistrySubsite) => {
    const confirmed = await requestConfirm(
      isAr
        ? `هل أنت متأكد من توليد مفتاح API جديد للموقع "${sub.name}"؟ سيتوقف المفتاح القديم فوراً.`
        : `"${sub.name}" için yeni API anahtarı üretilsin mi? Eski anahtar hemen geçersiz olacaktır.`
    );
    if (!confirmed) return;

    try {
      setBusySubsiteId(sub.id);
      const res = await authFetch(`/api/admin/subsites/${encodeURIComponent(sub.id)}/regenerate-key`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && typeof data.rawKey === 'string') {
        setOneTimeKeyModal({
          subsiteName: sub.name,
          rawKey: data.rawKey,
          action: 'regenerated',
        });
        showToast(isAr ? '🔑 تم توليد مفتاح جديد بنجاح' : '🔑 Yeni anahtar oluşturuldu', 'success');
        await fetchSubsites();
      } else {
        showToast(data.error || (isAr ? 'لم يتم الحفظ، أعد المحاولة' : 'Anahtar yenilenemedi'), 'error');
      }
    } catch (err: any) {
      showToast(err.message || (isAr ? 'حدث خطأ أثناء توليد المفتاح' : 'Hata oluştu'), 'error');
    } finally {
      setBusySubsiteId(null);
    }
  };

  const [config, setConfig] = useState<SubsiteSyncConfig>(DEFAULT_SUBSITE_SYNC_CONFIG);
  const [loading, setLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [showKey, setShowKey] = useState<boolean>(false);
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);

  // Active Tab inside the Settings Panel
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'api_key' | 'parent_url' | 'subsites' | 'sso_orders' | 'test_lab' | 'activity' | 'ai_prompt'>('overview');

  // Subsite Activity & Notifications State
  const [activityLogs, setActivityLogs] = useState<Array<{
    id: string;
    type: string;
    title: string;
    message: string;
    source: string;
    actorEmail?: string;
    read: boolean;
    telegramSent: boolean;
    createdAt: string;
  }>>([]);
  const [unreadActivityCount, setUnreadActivityCount] = useState<number>(0);
  const [loadingActivity, setLoadingActivity] = useState<boolean>(false);

  // Subsite Modal
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);

  // Testing Lab State
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'success' | 'failed'>('idle');
  const [testOutput, setTestOutput] = useState<string>('');
  const [pingLatency, setPingLatency] = useState<number | null>(null);

  // Allowed Origins input buffer
  const [originsText, setOriginsText] = useState<string>('');

  // Developer Snippet Language
  const [snippetTab, setSnippetTab] = useState<'prompt' | 'ts_sdk' | 'webhook_json'>('prompt');

  const fetchActivityLogs = async () => {
    try {
      setLoadingActivity(true);
      const res = await authFetch('/api/admin/subsites/activity');
      if (!res.ok) return;
      const data = await res.json();
      if (data.success && Array.isArray(data.logs)) {
        setActivityLogs(data.logs);
        setUnreadActivityCount(Number(data.unreadCount || 0));
      }
    } catch {
      // keep silent if offline
    } finally {
      setLoadingActivity(false);
    }
  };

  const handleMarkActivityRead = async () => {
    try {
      const res = await authFetch('/api/admin/subsites/activity/mark-read', { method: 'POST' });
      if (res.ok) {
        setActivityLogs(prev => prev.map(item => ({ ...item, read: true })));
        setUnreadActivityCount(0);
        showToast(isAr ? '✅ تم تحديد جميع الإشعارات كمقروءة' : '✅ Tüm bildirimler okundu işaretlendi', 'success');
      }
    } catch {
      showToast(isAr ? 'تعذر تحديث حالة الإشعارات' : 'Bildirim durumu güncellenemedi', 'error');
    }
  };

  useEffect(() => {
    void fetchActivityLogs();
  }, []);

  // One-time config load on open (avoids continuous Firestore listener reads)
  useEffect(() => {
    let isMounted = true;

    const loadConfig = async () => {
      try {
        setLoading(true);
        const data = await getSubsiteSyncFromFirestore();
        if (!isMounted) return;
        setConfig(data);
        setOriginsText(data.allowedOrigins.join('\n'));
        if (data.lastUpdated) {
          setLastSavedTime(new Date(data.lastUpdated).toLocaleTimeString(isAr ? 'ar-EG-u-nu-latn' : 'tr-TR'));
        }
      } catch (err) {
        console.warn("Could not load subsite sync config directly:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    void loadConfig();

    return () => {
      isMounted = false;
    };
  }, [isAr]);

  // Detected origin on client
  const detectedOrigin = useMemo(() => {
    if (typeof window !== 'undefined' && window.location) {
      return window.location.origin;
    }
    return 'https://alaareklam.com';
  }, []);

  // Resolved Parent Site URL (Auto or Custom)
  const resolvedParentUrl = useMemo(() => {
    if (config.autoDetectParentUrl) {
      return detectedOrigin;
    }
    return config.parentSiteUrl || detectedOrigin;
  }, [config.autoDetectParentUrl, config.parentSiteUrl, detectedOrigin]);

  // Generate secure high-entropy API Key
  const generateSecureApiKey = (prefix = 'sec_sync_alaa') => {
    const array = new Uint8Array(18);
    if (typeof window !== 'undefined' && window.crypto) {
      window.crypto.getRandomValues(array);
    } else {
      for (let i = 0; i < array.length; i++) {
        array[i] = Math.floor(Math.random() * 256);
      }
    }
    const hex = Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
    return `${prefix}_${hex.slice(0, 24)}`;
  };

  const copyToClipboard = (text: string, label: string) => {
    if (!text) {
      showToast(isAr ? 'القيمة فارغة' : 'Değer boş', 'info');
      return;
    }
    navigator.clipboard.writeText(text);
    showToast(
      isAr ? `📋 تم نسخ ${label} إلى الحافظة بنجاح!` : `📋 ${label} panoya kopyalandı!`,
      'success'
    );
  };

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    try {
      setIsSaving(true);

      // Parse origins text
      const parsedOrigins = originsText
        .split('\n')
        .map(o => o.trim())
        .filter(Boolean);

      const updatedConfig: SubsiteSyncConfig = {
        ...config,
        parentSiteUrl: config.autoDetectParentUrl ? detectedOrigin : config.parentSiteUrl,
        allowedOrigins: parsedOrigins
      };

      await saveSubsiteSyncToFirestore(updatedConfig);
      setConfig(updatedConfig);
      const timeNow = new Date().toLocaleTimeString(isAr ? 'ar-EG-u-nu-latn' : 'tr-TR');
      setLastSavedTime(timeNow);
      showToast(
        isAr 
          ? `💾 تم حفظ إعدادات ربط المواقع الفرعية وتحديث المفاتيح بنجاح (${timeNow})!` 
          : `💾 Alt site senkronizasyon ayarları başarıyla kaydedildi (${timeNow})!`,
        'success'
      );
    } catch (err) {
      console.error("Error saving subsite sync config:", err);
      showToast(
        isAr ? '❌ حدث خطأ أثناء حفظ الإعدادات، يرجى المحاولة ثانية.' : '❌ Kaydetme hatası oluştu.',
        'error'
      );
    } finally {
      setIsSaving(false);
    }
  };

  // Open Add Subsite Modal
  const openSubsiteModal = () => {
    setIsModalOpen(true);
  };

  const handleDeleteSubsite = async (sub: RegistrySubsite) => {
    const confirmed = await requestConfirm(
      isAr
        ? `هل أنت متأكد من حذف الموقع الفرعي "${sub.name}" نهائياً من السجل؟`
        : `"${sub.name}" alt sitesini kalıcı olarak silmek istediğinize emin misiniz?`
    );
    if (!confirmed) return;

    try {
      setBusySubsiteId(sub.id);
      const res = await authFetch(`/api/admin/subsites/${encodeURIComponent(sub.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        showToast(isAr ? '🗑️ تم حذف الموقع الفرعي بنجاح' : '🗑️ Alt site silindi', 'success');
        await fetchSubsites();
      } else {
        showToast(data.error || (isAr ? 'لم يتم الحذف، أعد المحاولة' : 'Alt site silinemedi'), 'error');
      }
    } catch (err: any) {
      showToast(err.message || (isAr ? 'حدث خطأ أثناء الحذف' : 'Hata oluştu'), 'error');
    } finally {
      setBusySubsiteId(null);
    }
  };

  // Run Test Ping in Lab (Real authenticated server check — zero fake fallbacks)
  const runTestPing = async () => {
    setTestStatus('testing');
    setTestOutput(isAr ? '⏳ جاري فحص الاتصال الحقيقي مع السيرفر...' : '⏳ Sunucu bağlantısı test ediliyor...');
    const start = performance.now();

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (config.syncApiKey && config.syncApiKey.trim().length >= 16) {
        headers['x-sync-api-key'] = config.syncApiKey.trim();
      }
      const res = await authFetch('/api/subsites/test-ping', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          parentUrl: resolvedParentUrl,
          testOrigin: detectedOrigin
        })
      });

      const latency = Math.round(performance.now() - start);
      setPingLatency(latency);

      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setTestStatus('success');
        setTestOutput(JSON.stringify(json, null, 2));
        showToast(
          isAr ? `✅ فحص الاتصال ناجح! تم تسجيل الإشعار (${latency}ms)` : `✅ Bağlantı başarılı! (${latency}ms)`,
          'success'
        );
        void fetchActivityLogs();
      } else {
        setTestStatus('failed');
        setTestOutput(JSON.stringify({ success: false, status: res.status, ...json }, null, 2));
        showToast(
          isAr ? '❌ فشل فحص الاتصال بالسيرفر' : '❌ Sunucu bağlantısı başarısız',
          'error'
        );
      }
    } catch (err: any) {
      const latency = Math.round(performance.now() - start);
      setPingLatency(latency);
      setTestStatus('failed');
      setTestOutput(JSON.stringify({
        success: false,
        error: err?.message || 'Network error',
        latencyMs: latency
      }, null, 2));
      showToast(
        isAr ? '❌ تعذر الوصول إلى السيرفر' : '❌ Sunucuya ulaşılamadı',
        'error'
      );
    }
  };

  // Run Connection & Key Verification (No Mock Order / Zero Data Created)
  const runConnectionCheck = async () => {
    setTestStatus('testing');
    setTestOutput(isAr ? '🔍 جاري فحص الاتصال ومصادقة مفتاح المزامنة (بدون إنشاء بيانات)...' : '🔍 Bağlantı ve API anahtarı doğrulanıyor (veri oluşturulmaz)...');

    const trimmedKey = (config.syncApiKey || '').trim();
    const keyFingerprint = trimmedKey.length >= 16
      ? `••••${trimmedKey.slice(-4)}`
      : (trimmedKey ? '••••' : (isAr ? 'غير محدد' : 'Tanımsız'));

    const start = performance.now();
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (trimmedKey) {
        headers['x-sync-api-key'] = trimmedKey;
      }

      const res = await fetch('/api/subsites/test-ping', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          parentUrl: resolvedParentUrl,
          testOrigin: registrySubsites[0]?.origin || detectedOrigin
        })
      });

      const latency = Math.round(performance.now() - start);
      setPingLatency(latency);

      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.success === true) {
        setTestStatus('success');
        setTestOutput(JSON.stringify({
          success: true,
          status: res.status,
          connectionVerified: true,
          dataCreated: false,
          latencyMs: latency,
          keyFingerprint,
          ...json,
          note: isAr
            ? 'الاتصال سليم ومفتاح المزامنة معتمد (لم يتم إنشاء أي طلبات وهمية).'
            : 'Bağlantı ve API anahtarı doğrulandı (hiçbir sahte sipariş oluşturulmadı).'
        }, null, 2));
        showToast(
          isAr ? `✅ فحص الاتصال ومصادقة المفتاح ناجح (${latency}ms)` : `✅ Bağlantı ve anahtar doğrulama başarılı (${latency}ms)`,
          'success'
        );
        void fetchActivityLogs();
      } else {
        const serverMessage =
          typeof json?.error === 'string' && json.error.trim()
            ? json.error.trim()
            : (typeof json?.message === 'string' && json.message.trim()
              ? json.message.trim()
              : (res.statusText || (isAr ? 'فشل التحقق من الخادم' : 'Sunucu doğrulaması başarısız')));
        setTestStatus('failed');
        setTestOutput(JSON.stringify({
          success: false,
          status: res.status,
          connectionVerified: false,
          latencyMs: latency,
          keyFingerprint,
          error: serverMessage,
          message: isAr
            ? `فشل فحص المصادقة (HTTP ${res.status}): ${serverMessage}`
            : `Kimlik doğrulama başarısız (HTTP ${res.status}): ${serverMessage}`
        }, null, 2));
        showToast(
          isAr
            ? `❌ فشل فحص المصادقة (HTTP ${res.status}): ${serverMessage}`
            : `❌ Doğrulama başarısız (HTTP ${res.status}): ${serverMessage}`,
          'error'
        );
      }
    } catch (err: any) {
      const latency = Math.round(performance.now() - start);
      const networkMsg = err?.message || (isAr ? 'تعذر الاتصال بالخادم' : 'Ağ bağlantı hatası');
      setPingLatency(latency);
      setTestStatus('failed');
      setTestOutput(JSON.stringify({
        success: false,
        status: 0,
        connectionVerified: false,
        latencyMs: latency,
        keyFingerprint,
        error: networkMsg,
        message: isAr
          ? `فشل الاتصال بالخادم: ${networkMsg}`
          : `Sunucu bağlantı hatası: ${networkMsg}`
      }, null, 2));
      showToast(
        isAr ? `❌ تعذر الاتصال بالخادم: ${networkMsg}` : `❌ Sunucuya ulaşılamadı: ${networkMsg}`,
        'error'
      );
    }
  };

  // Dynamic AI Integration Prompt
  const dynamicAiPrompt = useMemo(() => {
    return `# 📍 TECHNICAL INTEGRATION SPECIFICATION FOR ALAA REKLAM SUB-SITES
Role: You are the AI Developer building a Sub-Site / SaaS Platform connected to "Alaa Reklam".
Task: Implement Unified Single Sign-On (SSO), Per-Tenant Subscription Sync, and Order Webhook Synchronization with the Main Store (Alaa Reklam).

---

### 1️⃣ CREDENTIALS, ENV VARS & FIREBASE ARCHITECTURE (READ CAREFULLY)
Set these **server-side environment variables** in the Sub-Site (never expose secrets in browser/VITE_ vars):
* \`MAIN_SITE_URL\`: \`${resolvedParentUrl}\`
* \`ALAA_SYNC_API_KEY\`: \`<ALAA_SYNC_API_KEY>\` *(Per-subsite key generated when adding this subsite in Main Site → Subsites Registry. Send in header \`x-sync-api-key\`. Do NOT use legacy default keys or \`ALAA_SAAS_API_SECRET\`.)*

**Firebase Project & Database Architecture:**
* **Shared Firebase Auth Project ID:** \`alaa-reklam\` *(Owner-managed Google Cloud project with Owner IAM access enabled).*
* **Auth vs Database Separation:** All Alaa Reklam subsites share **Firebase Auth** (\`alaa-reklam\`), while **EACH subsite keeps its OWN isolated Firestore \`databaseId\`**. Do NOT read/write your subsite \`tenants\` collection directly into the Main Store's DB (\`ai-studio-alaacompany-f0eaaa0b-31d4-4643-9e86-314de25de0ae\`); always initialize \`getFirestore(app, yourSubsiteDatabaseId)\` for your own database.
* **IAM & Server-Side Auth (\`createCustomToken\`):**
  - If your backend calls \`adminAuth.createCustomToken(user.uid)\` after \`/sso/verify\` and updates your subsite Firestore DB from the server, ask the owner ONLY to add your runtime service account email (e.g. \`ais-sandbox@...\` or Cloud Run SA) in Google Cloud IAM for project \`alaa-reklam\` with ONLY these 2 roles:
    1. \`Cloud Datastore User\` (\`roles/datastore.user\`)
    2. \`Service Account Token Creator\` (\`roles/iam.serviceAccountTokenCreator\`)
  - If \`signBlob\` IAM permission is unavailable in the current environment, fall back cleanly to an HTTP-only signed session cookie after server-side \`/sso/verify\`.

---

### 2️⃣ UNIFIED ONE-TIME SSO EXCHANGE (PHASE 2 HARDENED)
1. Main Site issues a 60-second single-use code for an authenticated user and redirects to:
   \`<REGISTERED_SUBSITE_ORIGIN>/?sso_code={code}&slug={slug}\`
   *(Note: \`POST ${resolvedParentUrl}/api/subsites/sso/issue\` requires \`Authorization: Bearer <firebaseIdToken>\` and mandatory \`targetOrigin\` matching the registered subsite origin).*
2. Immediately on landing with \`?sso_code=\` in the Sub-Site:
   * Strip \`sso_code\` from the browser URL bar immediately via \`history.replaceState\`.
   * Send \`{ code, slug }\` to your Sub-Site backend (e.g. \`POST /api/auth/sso-exchange\`), which verifies it **server-to-server ONLY**:
   * Endpoint: \`POST ${resolvedParentUrl}/api/subsites/sso/verify\`
   * Header: \`x-sync-api-key: <ALAA_SYNC_API_KEY>\` *(subsite key ONLY — \`ALAA_SAAS_API_SECRET\` is rejected with HTTP 401)*
   * Body accepted: \`{ "code": "...", "slug": "optional-slug", "targetOrigin": "<REGISTERED_SUBSITE_ORIGIN>" }\` *(Sending \`targetOrigin\` from \`APP_URL\`/\`SITE_URL\` is accepted and verified).*
   * Success Response (\`HTTP 200\`) returns BOTH \`uid\` and \`email\`:
     \`{ "success": true, "valid": true, "user": { "uid": "...", "ownerUid": "...", "email": "...", "emailVerified": true, "name": "...", "role": "...", "isMaster": true }, "slug": "...", "verifiedAt": "..." }\`

---

### 3️⃣ SUBSCRIPTION RENEWAL & PER-TENANT STATUS SYNC (SERVER-TO-SERVER)
To submit a renewal request from the subsite to the Main Site for admin review:
* Endpoint: \`POST ${resolvedParentUrl}/api/v1/saas/renew-subscription\`
* Header: \`x-sync-api-key: <ALAA_SYNC_API_KEY>\`
* Body (accepts \`tenantId\` and \`ownerUid\` / \`owner_uid\` / \`uid\`):
\`\`\`json
{
  "restaurantId": "rest_id",
  "tenantId": "subscriber_tenant_id",
  "ownerUid": "firebase_auth_uid",
  "plan": "yearly",
  "amount": 5000,
  "transactionId": "PAY-REF-12345"
}
\`\`\`
* Response (**HTTP 202**, NOT 200): \`{ "success": false, "paymentConfirmed": false, "status": "pending", "requestId": "REQ-...", "tenantId": "subscriber_tenant_id", "message": "..." }\`
* Passing \`tenantId\` isolates each subscriber's pending request and approval state in the Main Site.

To check a subscriber's subscription status (e.g. on dashboard mount & manual "Refresh Status" button, with ~5-min cache):
* Endpoint: \`GET ${resolvedParentUrl}/api/subsites/subscription-status?tenantId=<TENANT_ID>\`
* Header: \`x-sync-api-key: <ALAA_SYNC_API_KEY>\`
* Response (\`HTTP 200\`):
  \`{ "success": true, "status": "approved" | "pending" | "rejected" | "none", "plan": "monthly" | "yearly" | null, "expiresAt": "<ISO|null>", "requestId": "<ID|null>" }\`
* **IMPORTANT (Billing Cycle vs Plan Tier):** Main Site \`plan\` is the billing cycle (\`"monthly"\` or \`"yearly"\`), NOT your subsite's feature tier (\`starter\` / \`pro\` / \`enterprise\`). Preserve/resolve the tenant's actual feature tier from the renewal request or existing tenant doc — never overwrite feature tiers with \`"monthly"\` or \`"yearly"\`.

---

### 4️⃣ ORDER SYNCHRONIZATION VIA SECURE WEBHOOK
To push an order directly into the Parent Site printing system:
* Endpoint: \`${resolvedParentUrl}/api/subsites/sync-order\`
* Method: POST
* Headers:
  - Content-Type: application/json
  - x-sync-api-key: \`<ALAA_SYNC_API_KEY>\`

**Payload Schema:**
\`\`\`json
{
  "subsiteOrigin": "<REGISTERED_SUBSITE_ORIGIN>",
  "customer": {
    "name": "Customer Name",
    "phone": "+90 53x xxx xx xx",
    "email": "customer@email.com",
    "city": "Mersin",
    "district": "Toroslar",
    "address": "Full Address"
  },
  "items": [
    {
      "productId": "custom-print",
      "name": "اسم المنتج المطلوب طباعته",
      "quantity": 1000
    }
  ],
  "currency": "TRY",
  "notes": "Order created from subsite"
}
\`\`\`
`;
  }, [resolvedParentUrl]);

  // Client TypeScript Snippet
  const clientTsSnippet = useMemo(() => {
    return `// alaaSubsiteClient.ts
// Integration helpers for syncing with Alaa Reklam Main Printing Site

export const ALAA_PARENT_CONFIG = {
  parentSiteUrl: "${resolvedParentUrl}",
  ssoIssueUrl: "${resolvedParentUrl}/api/subsites/sso/issue",
  ssoVerifyUrl: "${resolvedParentUrl}/api/subsites/sso/verify", // Server-side ONLY (MAIN_SITE_SSO_VERIFY_URL)
  renewSubscriptionUrl: "${resolvedParentUrl}/api/v1/saas/renew-subscription", // Server-side ONLY
  projectId: "alaa-reklam",
  databaseId: "ai-studio-alaacompany-f0eaaa0b-31d4-4643-9e86-314de25de0ae"
};

/**
 * Request a 60s single-use SSO code for the currently signed-in Firebase user.
 * Pass the registered subsite origin as \`targetOrigin\` (defaults to trusted \`window.location.origin\` on the subsite client).
 */
export async function issueAlaaSsoCode(firebaseUser: any, slug?: string, targetOrigin?: string) {
  const idToken = await firebaseUser.getIdToken(true);
  const resolvedTargetOrigin = (
    targetOrigin ||
    (typeof window !== 'undefined' ? window.location.origin : '')
  ).trim();
  const resp = await fetch(ALAA_PARENT_CONFIG.ssoIssueUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': \`Bearer \${idToken}\`
    },
    body: JSON.stringify({
      slug: slug || '',
      ...(resolvedTargetOrigin ? { targetOrigin: resolvedTargetOrigin } : {})
    })
  });
  return resp.json(); // { success, code, expiresIn: 60, slug }
}

/**
 * Server-side ONLY: verify & consume a single-use SSO code using the subsite's x-sync-api-key
 */
export async function verifyAlaaSsoCodeOnServer(
  code: string,
  slug?: string,
  syncApiKey?: string,
  targetOrigin?: string
) {
  const resolvedTargetOrigin = (
    targetOrigin ||
    (typeof process !== 'undefined' ? (process.env.APP_URL || process.env.SITE_URL || '') : '')
  ).trim();
  const resp = await fetch(ALAA_PARENT_CONFIG.ssoVerifyUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-sync-api-key': syncApiKey || ''
    },
    body: JSON.stringify({
      code,
      slug: slug || '',
      ...(resolvedTargetOrigin ? { targetOrigin: resolvedTargetOrigin } : {})
    })
  });
  return resp.json(); // { success, valid, user: { uid, ownerUid, email, emailVerified, name, role, isMaster }, slug, verifiedAt }
}

/**
 * Server-side ONLY: submit a per-tenant subscription renewal request (subscription changes only after admin approval)
 */
export async function syncSubscriptionRenewalOnServer(payload: {
  restaurantId: string;
  tenantId?: string;
  ownerUid?: string;
  plan: 'monthly' | 'yearly';
  amount?: number;
  transactionId?: string;
}, syncApiKey: string) {
  const resp = await fetch(ALAA_PARENT_CONFIG.renewSubscriptionUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-sync-api-key': syncApiKey
    },
    body: JSON.stringify(payload)
  });
  return resp.json(); // HTTP 202: { success: false, paymentConfirmed: false, status: 'pending', requestId: '...', tenantId?: '...' }
}

/**
 * Push subsite order to central Alaa Reklam factory (use active x-sync-api-key header)
 */
export async function pushOrderToParentFactory(orderPayload: any, syncApiKey: string) {
  const resp = await fetch(\`\${ALAA_PARENT_CONFIG.parentSiteUrl}/api/subsites/sync-order\`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-sync-api-key': syncApiKey
    },
    body: JSON.stringify({
      ...orderPayload,
      subsiteOrigin: window.location.origin
    })
  });
  return await resp.json();
}
`;
  }, [resolvedParentUrl]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-16 bg-white rounded-3xl border border-slate-200 shadow-xs">
        <i className="fas fa-spinner fa-spin text-3xl text-amber-500 mb-4"></i>
        <p className="text-slate-600 font-bold text-sm">
          {isAr ? 'جاري تحميل إعدادات ربط المواقع الفرعية...' : 'Alt site senkronizasyon ayarları yükleniyor...'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-slate-800 pb-12" dir={isAr ? 'rtl' : 'ltr'}>
      {/* 🚀 Top Header Banner */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 text-white rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden border border-slate-800">
        <div className="absolute top-0 right-0 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-0 left-0 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none"></div>

        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-xs font-black tracking-wide">
              <i className="fas fa-network-wired"></i>
              <span>{isAr ? 'منظومة الربط المركزي للمواقع الشقيقة' : 'Merkezi Alt Site Senkronizasyon Portalı'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-3">
              <span>{isAr ? 'إدارة ربط ومزامنة المواقع الفرعية' : 'Subsite Sync Settings'}</span>
              <span className="text-xs bg-emerald-500/20 border border-emerald-400 text-emerald-300 font-bold px-2.5 py-0.5 rounded-full">
                {isAr ? 'نشط وآمن' : 'Aktif & Güvenli'}
              </span>
            </h1>
            <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
              {isAr 
                ? 'تحكم في توليد مفاتيح الربط (Sync API Key)، وتحديد عنوان الموقع الرئيسي (ParentSiteURL)، وضمان تسجيل الدخول الموحد (SSO) وتزامن الطلبات والعملاء بشكل لحظي وآمن.'
                : 'Sync API Key oluşturma, ParentSiteURL belirleme, tek oturum açma (SSO) ve alt sitelerden anlık sipariş senkronizasyonunu yönetin.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 border border-slate-700 font-bold text-xs cursor-pointer transition-all"
              >
                <i className="fas fa-arrow-right ms-1.5"></i>
                {isAr ? 'رجوع' : 'Geri'}
              </button>
            )}
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/25 flex items-center gap-2 cursor-pointer transition-all disabled:opacity-50"
            >
              <i className={`fas ${isSaving ? 'fa-spinner fa-spin' : 'fa-save'}`}></i>
              <span>{isSaving ? (isAr ? 'جاري الحفظ...' : 'Kaydediliyor...') : (isAr ? 'حفظ كافة الإعدادات' : 'Tümünü Kaydet')}</span>
            </button>
          </div>
        </div>

        {/* Live Status Indicators Bar */}
        <div className="relative z-10 mt-6 pt-5 border-t border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="bg-slate-800/60 p-3 rounded-2xl border border-slate-700/60">
            <span className="text-slate-400 block text-[11px] mb-1">{isAr ? 'مفاتيح الربط' : 'Bağlantı Anahtarları'}</span>
            <span className="font-bold text-amber-400">
              {config.syncApiKey
                ? <span className="font-mono">{`${config.syncApiKey.slice(0, 12)}...`}</span>
                : (registrySubsites.some((s) => s.status === 'active')
                    ? (isAr ? 'مفاتيح خاصة بكل موقع ✓' : 'Site Bazlı Aktif ✓')
                    : (isAr ? 'يُنشأ من «سجل المواقع»' : 'Alt Site Eklenince Oluşur'))}
            </span>
          </div>

          <div className="bg-slate-800/60 p-3 rounded-2xl border border-slate-700/60">
            <span className="text-slate-400 block text-[11px] mb-1">{isAr ? 'الموقع الرئيسي المعتمد' : 'Parent Site URL'}</span>
            <span className="font-mono font-bold text-cyan-300 truncate block max-w-full" title={resolvedParentUrl}>
              {resolvedParentUrl.replace(/^https?:\/\//, '')}
            </span>
          </div>

          <div className="bg-slate-800/60 p-3 rounded-2xl border border-slate-700/60">
            <span className="text-slate-400 block text-[11px] mb-1">{isAr ? 'المواقع الفرعية المسجلة' : 'Bağlı Alt Siteler'}</span>
            <span className="font-bold text-white flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  subsitesStale
                    ? 'bg-amber-400'
                    : subsitesCounts.expired > 0
                    ? 'bg-rose-400'
                    : 'bg-emerald-400'
                }`}
              ></span>
              {subsitesCounts.total} {isAr ? 'مواقع' : 'site'}
              {subsitesStale && (
                <span className="text-[10px] font-bold text-amber-300">
                  ({isAr ? 'قديمة' : 'eski'})
                </span>
              )}
            </span>
          </div>

          <div className="bg-slate-800/60 p-3 rounded-2xl border border-slate-700/60">
            <span className="text-slate-400 block text-[11px] mb-1">{isAr ? 'آخر تحديث سحابي' : 'Son Bulut Güncelleme'}</span>
            <span className="font-bold text-slate-200">
              {lastSavedTime || (isAr ? 'مستقر' : 'Kararlı')}
            </span>
          </div>
        </div>
      </div>

      {/* 🛡️ Security Key Rotation Warning Banner */}
      <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 flex items-start gap-3 text-amber-950 shadow-xs">
        <i className="fas fa-shield-alt text-amber-600 text-lg mt-0.5 shrink-0"></i>
        <div className="text-xs space-y-1">
          <p className="font-black">
            {isAr
              ? '⚠️ تنبيه أمني هام: تم تعطيل المفاتيح الافتراضية القديمة لدواعٍ أمنية'
              : '⚠️ Güvenlik Uyarısı: Varsayılan eski API anahtarları güvenlik nedeniyle devre dışı bırakıldı'}
          </p>
          <p className="text-amber-800 font-medium leading-relaxed">
            {isAr
              ? 'لتفعيل المزامنة مع أي موقع فرعي، يرجى توليد مفتاح تشفير جديد (Regenerate Key) وتحديثه في إعدادات الموقع الفرعي عبر الترويسة x-sync-api-key حصراً.'
              : 'Alt sitelerle senkronizasyonu etkinleştirmek için lütfen her alt siteye özel yeni bir anahtar (Regenerate Key) üretin ve yalnızca x-sync-api-key başlığı üzerinden kullanın.'}
          </p>
        </div>
      </div>

      {/* 🧭 Tabs Navigation Bar */}
      <div 
        ref={subsiteTabsRef} 
        className="bg-white rounded-2xl p-1.5 border border-slate-200 shadow-xs flex items-center gap-1 overflow-x-auto no-scrollbar scrollbar-none select-none cursor-grab active:cursor-grabbing"
      >
        <button
          type="button"
          onClick={() => setActiveSubTab('overview')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'overview'
              ? 'bg-amber-500 text-slate-950 font-black shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <i className="fas fa-th-large"></i>
          <span>{isAr ? 'نظرة عامة' : 'Genel Bakış'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('api_key')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'api_key'
              ? 'bg-amber-500 text-slate-950 font-black shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <i className="fas fa-key"></i>
          <span>{isAr ? 'مفتاح الربط (Sync API Key)' : 'Sync API Key'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('parent_url')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'parent_url'
              ? 'bg-amber-500 text-slate-950 font-black shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <i className="fas fa-globe"></i>
          <span>{isAr ? 'رابط الموقع (ParentSiteURL)' : 'ParentSiteURL'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveSubTab('subsites');
            void fetchSubsites();
          }}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'subsites'
              ? 'bg-amber-500 text-slate-950 font-black shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <i className="fas fa-sitemap"></i>
          <span>{isAr ? 'سجل المواقع الفرعية' : 'Alt Site Kayıtları'}</span>
          <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
            subsitesCounts.expired > 0
              ? 'bg-rose-600 text-white'
              : 'bg-slate-900 text-amber-300'
          }`}>
            {subsitesCounts.total}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('sso_orders')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'sso_orders'
              ? 'bg-amber-500 text-slate-950 font-black shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <i className="fas fa-shield-alt"></i>
          <span>{isAr ? 'سياسات الـ SSO والطلبات' : 'SSO & Sipariş Politikaları'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('test_lab')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'test_lab'
              ? 'bg-indigo-600 text-white font-black shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <i className="fas fa-flask"></i>
          <span>{isAr ? 'مختبر الفحص الحي' : 'Canlı Test Laboratuvarı'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveSubTab('activity');
            void fetchActivityLogs();
          }}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'activity'
              ? 'bg-emerald-600 text-white font-black shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <i className="fas fa-bell"></i>
          <span>{isAr ? 'سجل الإشعارات' : 'Bildirimler'}</span>
          {unreadActivityCount > 0 && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-rose-600 text-white font-mono font-black leading-none">
              {unreadActivityCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('ai_prompt')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap flex items-center gap-2 cursor-pointer ${
            activeSubTab === 'ai_prompt'
              ? 'bg-purple-600 text-white font-black shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <i className="fas fa-robot"></i>
          <span>{isAr ? 'مساعد التوجيه والـ AI Prompt' : 'AI Prompt & SDK'}</span>
        </button>
      </div>

      {/* ============================================================== */}
      {/* 1. OVERVIEW TAB */}
      {/* ============================================================== */}
      {activeSubTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Quick Setup Card */}
          <div className="lg:col-span-2 bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                <i className="fas fa-shield-halved text-amber-500"></i>
                <span>{isAr ? 'المحددات الأمنية الرئيسية للربط' : 'Temel Güvenlik Parametreleri'}</span>
              </h2>
              <span className="text-xs font-bold text-slate-500">
                {isAr ? 'جاهز للاستخدام الفوري' : 'Kullanıma Hazır'}
              </span>
            </div>

            {/* Parameter 1: Sync API Key Summary */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold text-sm">
                    <i className="fas fa-key"></i>
                  </div>
                  <div>
                    <h3 className="text-xs font-black text-slate-900">
                      {isAr ? 'مفتاح المزامنة الرئيسي (Sync API Key)' : 'Master Sync API Key'}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {isAr ? 'المفتاح السري المشفر المستخدم لمصادقة طلبات المواقع الفرعية' : 'Alt sitelerden gelen istekleri doğrulamak için gizli anahtar'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveSubTab('api_key')}
                  className="text-xs text-amber-600 hover:text-amber-700 font-bold flex items-center gap-1 cursor-pointer"
                >
                  <span>{isAr ? 'إدارة' : 'Yönet'}</span>
                  <i className="fas fa-chevron-left text-[10px]"></i>
                </button>
              </div>

              <div className="flex items-center gap-2 bg-white p-2.5 rounded-xl border border-slate-200">
                <code className="text-xs font-mono font-bold text-slate-800 flex-1 truncate min-w-0">
                  {!config.syncApiKey
                    ? (isAr ? 'غير محدد — كل موقع فرعي له مفتاحه الخاص في «سجل المواقع الفرعية»' : 'Tanımsız — Her alt site kendi anahtarına sahiptir')
                    : (showKey ? config.syncApiKey : `${config.syncApiKey.slice(0, 8)}••••••••••••••••••••${config.syncApiKey.slice(-4)}`)}
                </code>
                {config.syncApiKey && (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowKey(!showKey)}
                      className="p-1.5 text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
                      title={showKey ? (isAr ? 'إخفاء' : 'Gizle') : (isAr ? 'إظهار' : 'Göster')}
                    >
                      <i className={`fas ${showKey ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                    </button>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(config.syncApiKey, 'Sync API Key')}
                      className="px-3 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-xs font-bold cursor-pointer"
                    >
                      <i className="fas fa-copy ms-1"></i>
                      {isAr ? 'نسخ' : 'Kopyala'}
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Parameter 2: ParentSiteURL Summary */}
            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center font-bold text-sm">
                    <i className="fas fa-globe"></i>
                  </div>
                  <div>
                    <h3 className="text-xs font-black text-slate-900">
                      {isAr ? 'عنوان الموقع الرئيسي (ParentSiteURL)' : 'ParentSiteURL'}
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      {isAr ? 'الرابط الذي يتم توجيه الزبائن إليه لطلب المطبوعات وإرسال الطلبات' : 'Kullanıcıların yönlendirileceği ve siparişlerin gönderileceği ana adres'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveSubTab('parent_url')}
                  className="text-xs text-cyan-600 hover:text-cyan-700 font-bold flex items-center gap-1 cursor-pointer"
                >
                  <span>{isAr ? 'تعديل' : 'Düzenle'}</span>
                  <i className="fas fa-chevron-left text-[10px]"></i>
                </button>
              </div>

              <div className="flex items-center gap-2 bg-white p-2.5 rounded-xl border border-slate-200">
                <code className="text-xs font-mono font-bold text-cyan-900 flex-1 truncate min-w-0">
                  {resolvedParentUrl}
                </code>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                  config.autoDetectParentUrl ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'
                }`}>
                  {config.autoDetectParentUrl ? (isAr ? 'كشف تلقائي' : 'Otomatik') : (isAr ? 'مخصص' : 'Özel')}
                </span>
                <button
                  type="button"
                  onClick={() => copyToClipboard(resolvedParentUrl, 'ParentSiteURL')}
                  className="px-3 py-1 bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 rounded-lg text-xs font-bold cursor-pointer"
                >
                  <i className="fas fa-copy ms-1"></i>
                  {isAr ? 'نسخ' : 'Kopyala'}
                </button>
              </div>
            </div>

            {/* Quick Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setActiveSubTab('test_lab')}
                className="p-3 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-2xl text-slate-900 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all"
              >
                <i className="fas fa-flask text-indigo-600"></i>
                <span>{isAr ? 'فحص الاتصال الحي' : 'Canlı Bağlantı Testi'}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSubTab('ai_prompt')}
                className="p-3 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded-2xl text-purple-900 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all"
              >
                <i className="fas fa-robot text-purple-600"></i>
                <span>{isAr ? 'نسخ برومبت الـ AI للفرعي' : 'Alt Site AI Promptu Al'}</span>
              </button>

              <button
                type="button"
                onClick={() => openSubsiteModal()}
                className="p-3 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-2xl text-amber-900 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-all"
              >
                <i className="fas fa-plus text-amber-600"></i>
                <span>{isAr ? 'إضافة موقع فرعي جديد' : 'Yeni Alt Site Ekle'}</span>
              </button>
            </div>
          </div>

          {/* Side Info & Architecture Card */}
          <div className="bg-slate-900 text-white rounded-3xl p-6 border border-slate-800 space-y-5">
            <h3 className="text-sm font-black text-amber-400 flex items-center gap-2">
              <i className="fas fa-circle-nodes"></i>
              <span>{isAr ? 'كيف تعمل منظومة الربط الموحد؟' : 'Nasıl Çalışır?'}</span>
            </h3>

            <div className="space-y-4 text-xs">
              <div className="flex gap-3">
                <div className="w-6 h-6 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold text-xs shrink-0">
                  1
                </div>
                <div>
                  <h4 className="font-bold text-white mb-0.5">{isAr ? 'تسجيل الدخول الموحد (SSO)' : 'Tek Oturum Açma (SSO)'}</h4>
                  <p className="text-slate-400 leading-relaxed text-[11px]">
                    {isAr 
                      ? 'الزبون يسجل دخوله في موقعك الفرعي. عند طلب مطبوعات يتم تحويله برابط مشفر للموقع الرئيسي ويسجل دخوله فوراً بلمحة بصر.'
                      : 'Kullanıcı alt sitede giriş yapar. Baskı talep ettiğinde şifreli bağlantı ile ana siteye tek tıkla aktarılır.'}
                  </p>
                </div>
              </div>

              <div className="flex gap-3">
                <div className="w-6 h-6 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold text-xs shrink-0">
                  2
                </div>
                <div>
                  <h4 className="font-bold text-white mb-0.5">{isAr ? 'مزامنة الطلبات السحابية' : 'Sipariş Senkronizasyonu'}</h4>
                  <p className="text-slate-400 leading-relaxed text-[11px]">
                    {isAr 
                      ? 'يتم إرسال الطلبات إلى السيرفر الرئيسي عبر Webhook محمي بمفتاح Sync API Key مع تمييز المصدر (siteOrigin).'
                      : 'Siparişler Sync API Key ile korunan webhook aracılığıyla aktarılır ve kaynak site etiketlenir.'}
                  </p>
                </div>
              </div>

              <div className="flex gap-3">
                <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs shrink-0">
                  3
                </div>
                <div>
                  <h4 className="font-bold text-white mb-0.5">{isAr ? 'معمارية Firebase وقواعد البيانات المعزولة' : 'Ortak Auth & İzole Veritabanları'}</h4>
                  <p className="text-slate-400 leading-relaxed text-[11px]">
                    {isAr 
                      ? 'تتشارك المنصات الفرعية تسجيل الدخول الموحد (Firebase Auth في مشروع alaa-reklam)، بينما يحتفظ كل موقع فرعي بقاعدة Firestore معزولة (databaseId خاص به) مع مزامنة الطلبات والاشتراكات عبر API آمن.'
                      : 'Tüm siteler ortak Firebase Auth (alaa-reklam) oturumunu paylaşırken, her alt site kendi izole Firestore veritabanını (ayrı databaseId) kullanır.'}
                  </p>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  const { syncApiKey: _omittedSyncKey, ...safeExportConfig } = config;
                  const sanitizedExport = {
                    ...safeExportConfig,
                    subsites: Array.isArray(config.subsites)
                      ? config.subsites.map((sub: any) => {
                          if (!sub || typeof sub !== 'object') return sub;
                          const { apiKey: _k, syncApiKey: _sk, ...rest } = sub;
                          return rest;
                        })
                      : [],
                    securityNote: 'Secret API keys (syncApiKey / per-subsite keys) are excluded from JSON exports.'
                  };
                  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(sanitizedExport, null, 2));
                  const downloadAnchor = document.createElement('a');
                  downloadAnchor.setAttribute("href", dataStr);
                  downloadAnchor.setAttribute("download", `subsite_sync_config_${new Date().toISOString().split('T')[0]}.json`);
                  document.body.appendChild(downloadAnchor);
                  downloadAnchor.click();
                  downloadAnchor.remove();
                  showToast(
                    isAr
                      ? '📥 تم تصدير إعدادات الربط (تم استبعاد المفاتيح السرية لحمايتها)'
                      : '📥 Yapılandırma indirildi (gizli anahtarlar güvenlik için hariç tutuldu)',
                    'success'
                  );
                }}
                className="w-full py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer border border-slate-700"
              >
                <i className="fas fa-download"></i>
                <span>{isAr ? 'تصدير إعدادات الربط (JSON آمن)' : 'Yapılandırmayı İndir'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 2. SYNC API KEY MANAGEMENT TAB */}
      {/* ============================================================== */}
      {activeSubTab === 'api_key' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                <i className="fas fa-key text-amber-500"></i>
                <span>{isAr ? 'إدارة وتوليد مفتاح الربط (Sync API Key)' : 'Sync API Key Yönetimi'}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {isAr 
                  ? 'يستخدم هذا المفتاح السري كـ Master Token لمصادقة أي عملية اتصال أو طلب يأتي من المواقع الفرعية.'
                  : 'Bu gizli anahtar, alt sitelerden gelen tüm istekleri doğrulamak için Master Token olarak kullanılır.'}
              </p>
            </div>

            <button
              type="button"
              onClick={async () => {
                const ok = await requestConfirm(
                  isAr
                    ? 'هل أنت متأكد من توليد مفتاح ربط أمني جديد؟ تذكر حفظ الإعدادات بعد التوليد.'
                    : 'Yeni güvenli API anahtarı üretilsin mi? Kaydetmeyi unutmayın.'
                );
                if (!ok) return;
                const newKey = generateSecureApiKey();
                setConfig(prev => ({
                  ...prev,
                  syncApiKey: newKey,
                  keyLastRotatedAt: new Date().toISOString()
                }));
                setShowKey(true);
                showToast(
                  isAr
                    ? '🔑 تم توليد مفتاح ربط أمني جديد بنجاح! تذكر حفظ الإعدادات لتفعيله سحابياً.'
                    : '🔑 Yeni güvenli API anahtarı üretildi! Değişikliği kaydetmeyi unutmayın.',
                  'success'
                );
              }}
              className="px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-all self-start"
            >
              <i className="fas fa-arrows-rotate"></i>
              <span>{isAr ? 'توليد مفتاح أمني جديد' : 'Yeni Anahtar Üret'}</span>
            </button>
          </div>

          <div className="space-y-4">
            <label className="block text-xs font-black text-slate-700">
              {isAr ? 'مفتاح الـ Sync API Key النشط حالياً:' : 'Mevcut Aktif Sync API Key:'}
            </label>
            <div className="flex flex-col sm:flex-row items-stretch gap-2">
              <div className="relative flex-1">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={config.syncApiKey}
                  onChange={(e) => setConfig(prev => ({ ...prev, syncApiKey: e.target.value }))}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-hidden"
                  placeholder="sec_sync_..."
                />
                <button
                  type="button"
                  onClick={() => setShowKey(!showKey)}
                  className="absolute left-3 rtl:right-auto rtl:left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-sm cursor-pointer"
                >
                  <i className={`fas ${showKey ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                </button>
              </div>

              <button
                type="button"
                onClick={() => copyToClipboard(config.syncApiKey, 'Sync API Key')}
                className="px-5 py-3 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer transition-all shadow-xs"
              >
                <i className="fas fa-copy"></i>
                <span>{isAr ? 'نسخ المفتاح' : 'Anahtarı Kopyala'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <span className="text-[11px] text-slate-500 block mb-1">{isAr ? 'مستوى قوة التشفير' : 'Şifreleme Gücü'}</span>
                <span className="text-xs font-bold text-emerald-600 flex items-center gap-1.5">
                  <i className="fas fa-shield-check"></i>
                  {isAr ? 'عالي جداً (192-bit High Entropy)' : 'Çok Yüksek (192-bit)'}
                </span>
              </div>

              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <span className="text-[11px] text-slate-500 block mb-1">{isAr ? 'تاريخ آخر تدوير للمفتاح' : 'Son Değiştirme Tarihi'}</span>
                <span className="text-xs font-bold text-slate-700">
                  {config.keyLastRotatedAt ? new Date(config.keyLastRotatedAt).toLocaleDateString(isAr ? 'ar-EG-u-nu-latn' : 'tr-TR') : (isAr ? 'غير محدد' : 'Belirtilmedi')}
                </span>
              </div>

              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <span className="text-[11px] text-slate-500 block mb-1">{isAr ? 'اسم الـ Header المطلوب' : 'Gerekli Header'}</span>
                <code className="text-xs font-mono font-bold text-indigo-700">
                  x-sync-api-key
                </code>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 3. PARENT SITE URL CONFIGURATION TAB */}
      {/* ============================================================== */}
      {activeSubTab === 'parent_url' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-xs space-y-6">
          <div className="border-b border-slate-200 pb-5">
            <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <i className="fas fa-globe text-cyan-600"></i>
              <span>{isAr ? 'تحديد وتكوين عنوان الموقع الرئيسي (ParentSiteURL)' : 'ParentSiteURL Yapılandırması'}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {isAr 
                ? 'هو الرابط المعتمد الذي سترسل إليه المواقع الفرعية طلباتها ويوجه الزبائن نحوه.'
                : 'Alt sitelerin bağlanacağı ve kullanıcıların aktarılacağı ana web adresi.'}
            </p>
          </div>

          <div className="space-y-6">
            {/* Auto-detect toggle */}
            <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-200">
              <div className="space-y-1">
                <h3 className="text-xs font-black text-slate-900 flex items-center gap-2">
                  <i className="fas fa-wand-magic-sparkles text-amber-500"></i>
                  <span>{isAr ? 'الكشف التلقائي الذكي عن عنوان الموقع (Auto Detect)' : 'Otomatik Alan Adı Tespiti'}</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  {isAr 
                    ? `يعتمد تلقائياً على الرابط الذي يفتح منه الموقع حالياً: (${detectedOrigin})`
                    : `Şu an çalışan adresi otomatik olarak temel alır: (${detectedOrigin})`}
                </p>
              </div>

              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.autoDetectParentUrl}
                  onChange={(e) => setConfig(prev => ({ ...prev, autoDetectParentUrl: e.target.checked }))}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
              </label>
            </div>

            {/* Custom URL Input if Auto-detect is off */}
            {!config.autoDetectParentUrl && (
              <div className="space-y-2">
                <label className="block text-xs font-black text-slate-700">
                  {isAr ? 'أدخل عنوان الدومين المخصص (ParentSiteURL):' : 'Özel ParentSiteURL Adresi:'}
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={config.parentSiteUrl}
                    onChange={(e) => setConfig(prev => ({ ...prev, parentSiteUrl: e.target.value }))}
                    className="flex-1 px-4 py-3 bg-white border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 outline-hidden"
                    placeholder="https://alaareklam.com"
                  />
                  <button
                    type="button"
                    onClick={() => copyToClipboard(config.parentSiteUrl, 'Parent URL')}
                    className="px-4 py-3 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-xl text-xs cursor-pointer"
                  >
                    <i className="fas fa-copy ms-1"></i>
                    {isAr ? 'نسخ' : 'Kopyala'}
                  </button>
                </div>
              </div>
            )}

            {/* Quick Environment Presets */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-slate-700 block">
                {isAr ? 'بيئات العمل السريعة المتاحة لهذا المشروع:' : 'Kullanılabilir Hızlı Ortamlar:'}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setConfig(prev => ({
                      ...prev,
                      autoDetectParentUrl: false,
                      parentSiteUrl: 'http://localhost:3000'
                    }));
                    showToast(isAr ? '🧪 تم اختيار رابط التطوير المحلي (Localhost)' : '🧪 Yerel geliştirme adresi seçildi', 'info');
                  }}
                  className="p-3 text-start bg-slate-50 hover:bg-amber-50 border border-slate-200 hover:border-amber-300 rounded-2xl cursor-pointer transition-all"
                >
                  <span className="text-[11px] font-black text-amber-700 block">🧪 {isAr ? 'التطوير المحلي (Local Dev)' : 'Yerel Geliştirme'}</span>
                  <span className="text-[10px] text-slate-500 font-mono truncate block mt-0.5">
                    http://localhost:3000
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setConfig(prev => ({
                      ...prev,
                      autoDetectParentUrl: true,
                      parentSiteUrl: detectedOrigin
                    }));
                    showToast(isAr ? '👁️ تم تفعيل الاكتشاف التلقائي للرابط الحالي' : '👁️ Mevcut alan adı otomatik algılandı', 'info');
                  }}
                  className="p-3 text-start bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 rounded-2xl cursor-pointer transition-all"
                >
                  <span className="text-[11px] font-black text-blue-700 block">👁️ {isAr ? 'النطاق الحالي (Auto Detect)' : 'Mevcut Alan Adı'}</span>
                  <span className="text-[10px] text-slate-500 font-mono truncate block mt-0.5">
                    {detectedOrigin}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setConfig(prev => ({
                      ...prev,
                      autoDetectParentUrl: false,
                      parentSiteUrl: 'https://alaareklam.com'
                    }));
                    showToast(isAr ? '🌐 تم اختيار الدومين الرسمي (Production)' : '🌐 Production adresi seçildi', 'info');
                  }}
                  className="p-3 text-start bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 rounded-2xl cursor-pointer transition-all"
                >
                  <span className="text-[11px] font-black text-emerald-700 block">🌐 {isAr ? 'الدومين الرسمي (alaareklam.com)' : 'Canlı Alan Adı'}</span>
                  <span className="text-[10px] text-slate-500 font-mono truncate block mt-0.5">
                    https://alaareklam.com
                  </span>
                </button>
              </div>
            </div>

            {/* Resolved URL Display Card */}
            <div className="bg-cyan-50 border border-cyan-200 p-4 rounded-2xl flex items-center justify-between">
              <div>
                <span className="text-[11px] text-cyan-800 font-bold block">
                  {isAr ? 'الرابط الفعال حالياً في النظام:' : 'Sistemde Şu An Geçerli Olan Adres:'}
                </span>
                <span className="text-xs font-mono font-black text-cyan-950 mt-0.5 block">
                  {resolvedParentUrl}
                </span>
              </div>
              <button
                type="button"
                onClick={() => copyToClipboard(resolvedParentUrl, 'Resolved ParentSiteURL')}
                className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-xl text-xs cursor-pointer"
              >
                <i className="fas fa-copy ms-1"></i>
                {isAr ? 'نسخ' : 'Kopyala'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 4. SUBSITES DIRECTORY & REGISTRY TAB (Live GET /api/admin/subsites) */}
      {/* ============================================================== */}
      {activeSubTab === 'subsites' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                <i className="fas fa-sitemap text-amber-500"></i>
                <span>{isAr ? 'لوحة المواقع الفرعية وحالة الاشتراكات' : 'Alt Siteler ve Abonelik Durum Paneli'}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {isAr
                  ? 'المصدر الوحيد: سجل المواقع من الخادم مع حساب حالة الاشتراك تلقائياً بتوقيت إسطنبول (Europe/Istanbul).'
                  : 'Tek kaynak: sunucu kayıt defteri; abonelik durumu Europe/Istanbul saat diliminde anlık hesaplanır.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSendTestAlert()}
                disabled={isSendingTestAlert}
                className="px-3.5 py-2.5 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-50"
              >
                <i className={`fas ${isSendingTestAlert ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`}></i>
                <span>{isAr ? 'إرسال تنبيه تجريبي' : 'Test Uyarısı Gönder'}</span>
              </button>
              <button
                type="button"
                onClick={() => void fetchSubsites()}
                disabled={loadingSubsites}
                className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-50"
              >
                <i className={`fas ${loadingSubsites ? 'fa-spinner fa-spin' : 'fa-rotate'}`}></i>
                <span>{isAr ? 'تحديث' : 'Yenile'}</span>
              </button>
              <button
                type="button"
                onClick={() => openSubsiteModal()}
                className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-xs flex items-center gap-2 cursor-pointer transition-all shadow-xs"
              >
                <i className="fas fa-plus"></i>
                <span>{isAr ? 'إضافة موقع فرعي جديد' : 'Yeni Alt Site Ekle'}</span>
              </button>
            </div>
          </div>

          {/* Stale Firestore warning banner */}
          {subsitesStale && (
            <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 flex items-start gap-3 text-rose-950">
              <i className="fas fa-triangle-exclamation text-rose-600 text-lg mt-0.5 shrink-0"></i>
              <div className="text-xs space-y-1">
                <p className="font-black">
                  {isAr
                    ? `البيانات قديمة، آخر تحديث: ${formatLastUpdated(subsitesLastUpdated)}`
                    : `Veriler eski, son güncelleme: ${formatLastUpdated(subsitesLastUpdated)}`}
                </p>
                <p className="text-rose-800 font-medium">
                  {isAr
                    ? 'تعذر قراءة القائمة الحية من قاعدة البيانات الآن، لذا لا تُعرض هذه القائمة كبيانات مباشرة.'
                    : 'Veritabanından canlı liste okunamadı; bu liste canlı olarak gösterilmiyor.'}
                </p>
                {subsitesFetchError && (
                  <p className="text-[11px] font-mono text-rose-700" dir="ltr">
                    {subsitesFetchError}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Subscription Status Summary Counts */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-rose-800">{isAr ? 'منتهي' : 'Süresi Dolmuş'}</span>
                <i className="fas fa-circle-xmark text-rose-500"></i>
              </div>
              <p className="text-2xl font-black font-mono text-rose-700 mt-1">{subsitesCounts.expired}</p>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-900">
                  {isAr ? 'ينتهي قريباً (14 يوم)' : 'Yakında Bitecek (14 gün)'}
                </span>
                <i className="fas fa-clock text-amber-600"></i>
              </div>
              <p className="text-2xl font-black font-mono text-amber-700 mt-1">{subsitesCounts.expiring_soon}</p>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-900">{isAr ? 'فعّال' : 'Aktif'}</span>
                <i className="fas fa-circle-check text-emerald-600"></i>
              </div>
              <p className="text-2xl font-black font-mono text-emerald-700 mt-1">{subsitesCounts.active}</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">{isAr ? 'غير معروف' : 'Bilinmiyor'}</span>
                <i className="fas fa-circle-question text-slate-400"></i>
              </div>
              <p className="text-2xl font-black font-mono text-slate-700 mt-1">{subsitesCounts.unknown}</p>
            </div>
          </div>

          {!subsitesStale && subsitesLastUpdated && (
            <p className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              <span>
                {isAr
                  ? `آخر مزامنة حية: ${formatLastUpdated(subsitesLastUpdated)}`
                  : `Son canlı senkron: ${formatLastUpdated(subsitesLastUpdated)}`}
              </span>
            </p>
          )}

          {loadingSubsites && registrySubsites.length === 0 ? (
            <div className="p-12 text-center bg-slate-50 rounded-2xl border border-slate-200">
              <i className="fas fa-spinner fa-spin text-2xl text-amber-500 mb-2"></i>
              <p className="text-xs font-bold text-slate-500">
                {isAr ? 'جاري تحميل سجل المواقع من الخادم...' : 'Alt site kayıtları yükleniyor...'}
              </p>
            </div>
          ) : registrySubsites.length === 0 ? (
            <div className="p-12 text-center bg-slate-50 rounded-2xl border border-slate-200">
              <i className="fas fa-diagram-project text-3xl text-slate-300 mb-2"></i>
              <p className="text-xs font-bold text-slate-500">
                {isAr
                  ? 'لا توجد مواقع فرعية مسجلة حالياً في قاعدة البيانات.'
                  : 'Veritabanında henüz kayıtlı alt site yok.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {registrySubsites.map((sub) => {
                const isBusy = busySubsiteId === sub.id;
                const statusBadge =
                  sub.subscriptionStatus === 'expired'
                    ? {
                        cls: 'bg-rose-100 text-rose-800 border-rose-200',
                        label:
                          typeof sub.daysRemaining === 'number'
                            ? (isAr
                                ? `منتهي منذ ${Math.abs(sub.daysRemaining)} يوم`
                                : `${Math.abs(sub.daysRemaining)} gün önce doldu`)
                            : (isAr ? 'منتهي' : 'Süresi Dolmuş'),
                      }
                    : sub.subscriptionStatus === 'expiring_soon'
                    ? {
                        cls: 'bg-amber-100 text-amber-900 border-amber-300',
                        label:
                          sub.daysRemaining === 0
                            ? (isAr ? 'ينتهي اليوم' : 'Bugün bitiyor')
                            : (isAr
                                ? `ينتهي قريباً (${sub.daysRemaining} يوم)`
                                : `Yakında bitiyor (${sub.daysRemaining} gün)`),
                      }
                    : sub.subscriptionStatus === 'active'
                    ? {
                        cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
                        label:
                          typeof sub.daysRemaining === 'number'
                            ? (isAr
                                ? `فعّال (${sub.daysRemaining} يوم)`
                                : `Aktif (${sub.daysRemaining} gün)`)
                            : (isAr ? 'فعّال' : 'Aktif'),
                      }
                    : {
                        cls: 'bg-slate-200 text-slate-700 border-slate-300',
                        label: isAr ? 'غير معروف' : 'Bilinmiyor',
                      };

                const cardBorder =
                  sub.subscriptionStatus === 'expired'
                    ? 'border-rose-300 bg-rose-50/30'
                    : sub.subscriptionStatus === 'expiring_soon'
                    ? 'border-amber-300 bg-amber-50/30'
                    : 'border-slate-200 bg-slate-50';

                return (
                  <div
                    key={sub.id}
                    className={`${cardBorder} hover:bg-white rounded-2xl p-5 border hover:shadow-md transition-all flex flex-col justify-between gap-4`}
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${statusBadge.cls}`}>
                          {statusBadge.label}
                        </span>
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                          sub.status === 'active'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-600 text-white'
                        }`}>
                          {sub.status === 'active' ? (isAr ? 'مفعّل' : 'Açık') : (isAr ? 'معطّل' : 'Kapalı')}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-sm font-black text-slate-900 break-words">{sub.name}</h3>
                        <a
                          href={sub.origin}
                          target="_blank"
                          rel="noopener noreferrer"
                          dir="ltr"
                          className="text-xs text-indigo-600 hover:underline font-mono block mt-0.5 truncate text-start"
                        >
                          {sub.origin}
                        </a>
                      </div>

                      <div className="space-y-1.5 text-[11px] bg-white/80 p-3 rounded-xl border border-slate-200/70">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 font-bold">{isAr ? 'معرّف المطعم:' : 'Restaurant ID:'}</span>
                          <code className="font-mono font-bold text-slate-800 truncate" dir="ltr">{sub.restaurantId}</code>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 font-bold">{isAr ? 'نهاية الاشتراك:' : 'Bitiş Tarihi:'}</span>
                          <bdi dir="ltr" className="font-mono font-bold text-slate-800">
                            {sub.subscriptionEndDate || '—'}
                          </bdi>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500 font-bold">{isAr ? 'المفتاح:' : 'Anahtar:'}</span>
                          <bdi dir="ltr" className="font-mono font-bold text-slate-700">
                            {sub.keyLast4 ? `••••${sub.keyLast4}` : (isAr ? 'غير مولّد' : 'Yok')}
                          </bdi>
                        </div>
                        {sub.subscriptionPlan && (
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 font-bold">{isAr ? 'الخطة:' : 'Plan:'}</span>
                            <span className="font-bold text-slate-800">
                              {sub.subscriptionPlan}
                              {typeof sub.latestPaidAmount === 'number'
                                ? ` · ${sub.latestPaidAmount} ${sub.currency || 'TRY'}`
                                : ''}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Three Separate Health States (Never green when unmeasured) */}
                      {(() => {
                        const h = sub.health;
                        const renderTriPill = (label: string, val: boolean | null | undefined, meta?: string | null) => {
                          const cls =
                            val === true
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                              : val === false
                              ? 'bg-rose-100 text-rose-800 border-rose-200'
                              : 'bg-slate-100 text-slate-600 border-slate-200';
                          const text =
                            val === true
                              ? (isAr ? 'سليم' : 'Sağlıklı')
                              : val === false
                              ? (isAr ? 'خطأ' : 'Hata')
                              : (isAr ? 'غير مقاس' : 'Ölçülmedi');
                          return (
                            <div className={`rounded-xl border px-2.5 py-2 text-center ${cls}`}>
                              <div className="text-[10px] font-bold opacity-80">{label}</div>
                              <div className="text-[11px] font-black mt-0.5">{text}</div>
                              {meta && (
                                <div className="text-[9px] font-mono opacity-80 mt-0.5" dir="ltr">{meta}</div>
                              )}
                            </div>
                          );
                        };
                        const serverMeta =
                          typeof h?.serverHttpStatus === 'number'
                            ? `${h.serverHttpStatus}${typeof h.serverLatencyMs === 'number' ? ` · ${h.serverLatencyMs}ms` : ''}`
                            : null;
                        const stats = sub.dailyStats;
                        const syncLabel =
                          h?.syncStatus === 'ok'
                            ? { cls: 'text-emerald-700', text: isAr ? 'سليمة' : 'Başarılı' }
                            : h?.syncStatus === 'failed'
                            ? { cls: 'text-rose-700', text: isAr ? 'فاشلة' : 'Başarısız' }
                            : { cls: 'text-slate-500', text: isAr ? 'غير مقاس' : 'Ölçülmedi' };
                        const notifLabel =
                          h?.notificationStatus === 'ok'
                            ? { cls: 'text-emerald-700', text: isAr ? 'سليمة' : 'Gönderildi' }
                            : h?.notificationStatus === 'failed'
                            ? { cls: 'text-rose-700', text: isAr ? 'فاشلة' : 'Başarısız' }
                            : { cls: 'text-slate-500', text: isAr ? 'غير مقاس' : 'Ölçülmedi' };

                        return (
                          <div className="space-y-2.5">
                            <div className="grid grid-cols-3 gap-1.5">
                              {renderTriPill(isAr ? 'السيرفر' : 'Sunucu', h?.serverOk, serverMeta)}
                              {renderTriPill(isAr ? 'قاعدة البيانات' : 'Veritabanı', h?.dbOk)}
                              {renderTriPill(isAr ? 'العمليات' : 'İşlemler', h?.operationsOk)}
                            </div>

                            <div className="grid grid-cols-4 gap-1.5 text-center bg-white/80 p-2 rounded-xl border border-slate-200/70">
                              <div>
                                <div className="text-[9px] font-bold text-slate-500">{isAr ? 'الطلبات' : 'Sipariş'}</div>
                                <div className="text-xs font-black font-mono text-slate-900">{stats?.orders ?? 0}</div>
                              </div>
                              <div>
                                <div className="text-[9px] font-bold text-slate-500">{isAr ? 'الحجوزات' : 'Rez.'}</div>
                                <div className="text-xs font-black font-mono text-slate-900">{stats?.bookings ?? 0}</div>
                              </div>
                              <div>
                                <div className="text-[9px] font-bold text-slate-500">{isAr ? 'الأخطاء' : 'Hata'}</div>
                                <div className={`text-xs font-black font-mono ${(stats?.errors ?? 0) > 0 ? 'text-rose-700' : 'text-slate-900'}`}>
                                  {stats?.errors ?? 0}
                                </div>
                              </div>
                              <div>
                                <div className="text-[9px] font-bold text-slate-500">{isAr ? 'فشل مزامنة' : 'Senk. Hata'}</div>
                                <div className={`text-xs font-black font-mono ${(stats?.syncFailures ?? 0) > 0 ? 'text-rose-700' : 'text-slate-900'}`}>
                                  {stats?.syncFailures ?? 0}
                                </div>
                              </div>
                            </div>

                            <div className="space-y-1 text-[10px] text-slate-600 px-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold">{isAr ? 'آخر اتصال:' : 'Son iletişim:'}</span>
                                <bdi dir="ltr" className="font-mono">{h?.lastContactAt ? formatLastUpdated(h.lastContactAt) : (isAr ? 'غير مقاس' : 'Ölçülmedi')}</bdi>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold">{isAr ? 'آخر نشاط:' : 'Son etkinlik:'}</span>
                                <bdi dir="ltr" className="font-mono">{h?.lastActivityAt ? formatLastUpdated(h.lastActivityAt) : (isAr ? 'غير مقاس' : 'Ölçülmedi')}</bdi>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold">{isAr ? 'المزامنة / الإشعارات:' : 'Senkron / Bildirim:'}</span>
                                <span className="font-bold">
                                  <span className={syncLabel.cls}>{syncLabel.text}</span>
                                  {' · '}
                                  <span className={notifLabel.cls}>{notifLabel.text}</span>
                                </span>
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Server-Wired Action Buttons */}
                    <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-200/80">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setRenewPlan(sub.subscriptionPlan || 'yearly');
                          setRenewDays(sub.subscriptionPlan === 'monthly' ? '30' : '365');
                          setRenewingSubsite(sub);
                        }}
                        className="px-2.5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-[11px] flex items-center justify-center gap-1.5 cursor-pointer transition-all disabled:opacity-50"
                      >
                        <i className="fas fa-calendar-plus"></i>
                        <span>{isAr ? 'تجديد' : 'Yenile'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleToggleSubsite(sub)}
                        className={`px-2.5 py-2 font-bold rounded-xl text-[11px] flex items-center justify-center gap-1.5 cursor-pointer transition-all disabled:opacity-50 ${
                          sub.status === 'active'
                            ? 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        <i className={`fas ${isBusy ? 'fa-spinner fa-spin' : sub.status === 'active' ? 'fa-pause' : 'fa-play'}`}></i>
                        <span>{sub.status === 'active' ? (isAr ? 'تعطيل' : 'Kapat') : (isAr ? 'تفعيل' : 'Aç')}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRegenerateSubsiteKey(sub)}
                        className="px-2.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold rounded-xl text-[11px] flex items-center justify-center gap-1.5 cursor-pointer transition-all disabled:opacity-50"
                      >
                        <i className="fas fa-key"></i>
                        <span>{isAr ? 'مفتاح جديد' : 'Yeni Anahtar'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeleteSubsite(sub)}
                        className="px-2.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold rounded-xl text-[11px] flex items-center justify-center gap-1.5 cursor-pointer transition-all disabled:opacity-50"
                      >
                        <i className="fas fa-trash"></i>
                        <span>{isAr ? 'حذف' : 'Sil'}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* 5. SSO & ORDERS SECURITY POLICIES TAB */}
      {/* ============================================================== */}
      {activeSubTab === 'sso_orders' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-xs space-y-6">
          <div className="border-b border-slate-200 pb-5">
            <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <i className="fas fa-shield-alt text-indigo-600"></i>
              <span>{isAr ? 'سياسات الأمان والمزامنة المعتمدة' : 'Güvenlik ve Senkronizasyon Politikaları'}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {isAr 
                ? 'تحكم في تفعيل أو تعطيل ميزات تسجيل الدخول والطلبات، وتقييد نطاقات العناوين المسموح بها.'
                : 'SSO ve sipariş senkronizasyonunu genel olarak açıp kapatın, izin verilen alan adlarını yönetin.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Global SSO Toggle */}
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-xs font-black text-slate-900">{isAr ? 'تسجيل الدخول الموحد (SSO)' : 'Tek Oturum Açma (SSO)'}</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">{isAr ? 'السماح بتسجيل الدخول بـ 1-Click' : '1-Tıkla oturum açma izni'}</p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.enableLoginSync}
                  onChange={(e) => setConfig(prev => ({ ...prev, enableLoginSync: e.target.checked }))}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
              </label>
            </div>

            {/* Global Orders Sync Toggle */}
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-xs font-black text-slate-900">{isAr ? 'مزامنة الطلبات السحابية' : 'Sipariş Senkronizasyonu'}</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">{isAr ? 'استقبال طلبات Webhook' : 'Webhook sipariş kabulü'}</p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.enableOrderSync}
                  onChange={(e) => setConfig(prev => ({ ...prev, enableOrderSync: e.target.checked }))}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
              </label>
            </div>

            {/* Global Stock/Pricing Sync Toggle */}
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-xs font-black text-slate-900">{isAr ? 'مزامنة الكتالوج والأسعار' : 'Ürün & Fiyat Senkronu'}</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">{isAr ? 'تحديث الأسعار للمواقع الفرعية' : 'Alt siteler için anlık fiyat'}</p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.enableStockSync}
                  onChange={(e) => setConfig(prev => ({ ...prev, enableStockSync: e.target.checked }))}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-300 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
              </label>
            </div>
          </div>

          {/* Allowed Origins List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-black text-slate-700">
                {isAr ? 'النطاقات والدومينات المسموح بها (CORS & Referrer Whitelist):' : 'İzin Verilen Alan Adları (Whitelist):'}
              </label>
              <button
                type="button"
                onClick={() => {
                  if (detectedOrigin && !originsText.includes(detectedOrigin)) {
                    setOriginsText(prev => `${prev}\n${detectedOrigin}`.trim());
                    showToast(isAr ? '✅ تمت إضافة النطاق الحالي للقائمة' : '✅ Mevcut alan adı eklendi', 'success');
                  }
                }}
                className="text-xs text-indigo-600 hover:text-indigo-700 font-bold cursor-pointer"
              >
                + {isAr ? 'إضافة النطاق الحالي تلقائياً' : 'Mevcut Alan Adını Ekle'}
              </button>
            </div>
            <textarea
              rows={4}
              value={originsText}
              onChange={(e) => setOriginsText(e.target.value)}
              className="w-full p-3 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono text-slate-800 focus:bg-white focus:ring-2 focus:ring-indigo-500 outline-hidden"
              placeholder="https://menu.alaareklam.com&#10;https://linko.alaareklam.com&#10;https://sitepilot.alaareklam.com"
            />
            <p className="text-[11px] text-slate-400">
              {isAr ? 'أدخل نطاقاً واحداً في كل سطر. سيتم رفض أي طلب قادم من نطاق غير موجود في هذه القائمة.' : 'Her satıra bir alan adı girin.'}
            </p>
          </div>

          {/* Unified SSO & Subscription Sync Endpoints Contract */}
          <div className="pt-5 border-t border-slate-200 space-y-3">
            <h3 className="text-xs font-black text-slate-900 flex items-center gap-2">
              <i className="fas fa-key text-indigo-600"></i>
              <span>{isAr ? 'روابط الربط الموحد ومزامنة الاشتراكات (للموقع الفرعي)' : 'SSO ve Abonelik Senkronizasyon Uç Noktaları'}</span>
            </h3>
            <p className="text-[11px] text-slate-500">
              {isAr
                ? 'استخدم مفتاح المزامنة الخاص بكل موقع فرعي (x-sync-api-key) على الخادم فقط للتحقق من SSO وطلبات التجديد. لا تضع أي مفتاح في الواجهة الأمامية.'
                : 'SSO doğrulama ve abonelik istekleri için her alt sitenin kendi x-sync-api-key anahtarını yalnızca sunucu tarafında kullanın.'}
            </p>
            <div className="grid grid-cols-1 gap-2.5">
              {[
                {
                  label: isAr ? 'رابط التحقق من رمز الدخول (MAIN_SITE_SSO_VERIFY_URL)' : 'MAIN_SITE_SSO_VERIFY_URL',
                  url: `${resolvedParentUrl}/api/subsites/sso/verify`,
                  key: 'SSO Verify URL'
                },
                {
                  label: isAr ? 'رابط إصدار رمز الدخول المؤقت (60 ثانية)' : 'SSO Code Issue URL',
                  url: `${resolvedParentUrl}/api/subsites/sso/issue`,
                  key: 'SSO Issue URL'
                },
                {
                  label: isAr
                    ? 'رابط إرسال طلب تجديد اشتراك (بانتظار موافقة المدير)'
                    : 'Abonelik Yenileme Talebi URL (Yönetici Onayı Bekler)',
                  url: `${resolvedParentUrl}/api/v1/saas/renew-subscription`,
                  key: 'Renewal Request URL'
                }
              ].map((item) => (
                <div
                  key={item.key}
                  className="p-3 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold text-slate-600 block">{item.label}</span>
                    <code className="text-xs font-mono font-bold text-slate-900 break-all block mt-0.5" dir="ltr">
                      {item.url}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(item.url, item.key)}
                    className="px-3 py-1.5 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold shrink-0 cursor-pointer transition-all"
                  >
                    <i className="fas fa-copy me-1"></i>
                    {isAr ? 'نسخ' : 'Kopyala'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 6. INTERACTIVE TESTING LAB TAB */}
      {/* ============================================================== */}
      {activeSubTab === 'test_lab' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-xs space-y-6">
          <div className="border-b border-slate-200 pb-5">
            <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <i className="fas fa-flask text-indigo-600"></i>
              <span>{isAr ? 'مختبر الفحص الحي وتجربة الربط' : 'Canlı Bağlantı ve Test Laboratuvarı'}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {isAr 
                ? 'قم بتجربة فحص الـ API Key وإرسال طلب تجريبي أو محاكاة الـ SSO للتأكد من الجاهزية 100%.'
                : 'API anahtarını, SSO doğrulamasını ve örnek sipariş webhook gönderimini anında test edin.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 bg-indigo-50/60 rounded-2xl border border-indigo-200 space-y-3">
              <h3 className="text-xs font-black text-slate-950 flex items-center gap-2">
                <i className="fas fa-satellite-dish"></i>
                <span>{isAr ? '1. فحص الاتصال الحي (Live Ping Test)' : '1. Canlı Ping Testi'}</span>
              </h3>
              <p className="text-[11px] text-indigo-700 leading-relaxed">
                {isAr ? 'يقوم بإرسال طلب فحص مصادقة للتحقق من سلامة المفتاح ورابط السيرفر.' : 'Anahtarın ve sunucu adresinin geçerliliğini anında doğrular.'}
              </p>
              <button
                type="button"
                onClick={runTestPing}
                disabled={testStatus === 'testing'}
                className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50"
              >
                <i className={`fas ${testStatus === 'testing' ? 'fa-spinner fa-spin' : 'fa-play'}`}></i>
                <span>{isAr ? 'بدء فحص الاتصال الآن' : 'Testi Başlat'}</span>
              </button>
            </div>

            <div className="p-4 bg-amber-50/60 rounded-2xl border border-amber-200 space-y-3">
              <h3 className="text-xs font-black text-amber-950 flex items-center gap-2">
                <i className="fas fa-shield-check"></i>
                <span>{isAr ? '2. فحص مصادقة الاتصال (Auth & Ping Check)' : '2. Kimlik & Bağlantı Doğrulama'}</span>
              </h3>
              <p className="text-[11px] text-amber-700 leading-relaxed">
                {isAr ? 'يفحص جاهزية خادم المزامنة وصلاحية المفتاح التشفيري دون إنشاء أي بيانات أو طلبات وهمية.' : 'Webhook sunucu ve API anahtarı durumunu sahte veri oluşturmadan kontrol eder.'}
              </p>
              <button
                type="button"
                onClick={runConnectionCheck}
                disabled={testStatus === 'testing'}
                className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50"
              >
                <i className={`fas ${testStatus === 'testing' ? 'fa-spinner fa-spin' : 'fa-network-wired'}`}></i>
                <span>{isAr ? 'فحص مصادقة الاتصال' : 'Bağlantıyı Doğrula'}</span>
              </button>
            </div>
          </div>

          {/* Test Console / Output */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                <i className="fas fa-terminal text-slate-500"></i>
                <span>{isAr ? 'مخرجات الفحص (Response Console):' : 'Test Çıktısı (Yanıt Konsolu):'}</span>
              </span>
              {pingLatency !== null && (
                <span className="text-[10px] font-mono font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  Latency: {pingLatency}ms
                </span>
              )}
            </div>

            <pre className="p-4 bg-slate-900 text-amber-300 font-mono text-xs rounded-2xl overflow-x-auto min-h-[140px] max-h-[300px] border border-slate-800">
              {testOutput || (isAr ? '// اضغط على أحد أزرار الفحص بالأعلى لمشاهدة الاستجابة هنا في ثوانٍ...' : '// Yukarıdaki test butonlarından birine basarak sonucu burada görün...')}
            </pre>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 6b. LIVE ACTIVITY & NOTIFICATIONS FEED TAB */}
      {/* ============================================================== */}
      {activeSubTab === 'activity' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                <i className="fas fa-bell text-emerald-600"></i>
                <span>{isAr ? 'سجل الإشعارات وحركات الربط الحية' : 'Canlı Senkronizasyon Bildirimleri'}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {isAr
                  ? 'كل اختبار اتصال أو دخول موحّد أو تجديد اشتراك أو طلب طباعة أو تسجيل مطعم يظهر هنا مع إشعار تلجرام تلقائي.'
                  : 'Tüm bağlantı testleri, SSO girişleri, abonelik yenilemeleri ve sipariş senkronları burada listelenir.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void fetchActivityLogs()}
                disabled={loadingActivity}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-50"
              >
                <i className={`fas ${loadingActivity ? 'fa-spinner fa-spin' : 'fa-rotate'}`}></i>
                <span>{isAr ? 'تحديث' : 'Yenile'}</span>
              </button>
              {unreadActivityCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkActivityRead()}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-all"
                >
                  <i className="fas fa-check-double"></i>
                  <span>{isAr ? 'تحديد الكل كمقروء' : 'Tümünü Okundu İşaretle'}</span>
                </button>
              )}
            </div>
          </div>

          {activityLogs.length === 0 ? (
            <div className="p-12 text-center bg-slate-50 rounded-2xl border border-slate-200">
              <i className="fas fa-bell-slash text-3xl text-slate-300 mb-2"></i>
              <p className="text-xs font-bold text-slate-500">
                {isAr
                  ? 'لا توجد إشعارات بعد. جرّب الضغط على «بدء فحص الاتصال الآن» في مختبر الفحص وستظهر النتيجة هنا فوراً!'
                  : 'Henüz bildirim yok. Canlı test başlattığınızda burada görünecektir.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {activityLogs.map((log) => {
                const iconClass =
                  log.type === 'ping' ? 'fa-satellite-dish bg-cyan-100 text-cyan-700' :
                  log.type === 'subscription_renew' ? 'fa-credit-card bg-emerald-100 text-emerald-700' :
                  log.type === 'order_sync' ? 'fa-box bg-amber-100 text-amber-700' :
                  log.type === 'tenant_registered' ? 'fa-store bg-purple-100 text-purple-700' :
                  log.type === 'sso_verify' || log.type === 'sso_issue' ? 'fa-shield-check bg-indigo-100 text-indigo-700' :
                  log.type === 'error' ? 'fa-bug bg-rose-100 text-rose-700' :
                  log.type === 'quota_exceeded' ? 'fa-gauge-high bg-amber-100 text-amber-800' :
                  log.type === 'sync_failed' ? 'fa-link-slash bg-rose-100 text-rose-700' :
                  log.type === 'security_alert' ? 'fa-shield-halved bg-rose-100 text-rose-800' :
                  log.type === 'operation_failed' ? 'fa-circle-xmark bg-rose-100 text-rose-700' :
                  'fa-bell bg-slate-100 text-slate-700';

                return (
                  <div
                    key={log.id}
                    className={`p-4 rounded-2xl border flex items-start gap-3 transition-all ${
                      log.read ? 'bg-white border-slate-200' : 'bg-emerald-50/50 border-emerald-200'
                    }`}
                  >
                    <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-sm ${iconClass.split(' ').slice(1).join(' ')}`}>
                      <i className={`fas ${iconClass.split(' ')[0]}`}></i>
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {!log.read && <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0"></span>}
                          <h3 className="text-xs font-black text-slate-900 truncate">{log.title}</h3>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 shrink-0" dir="ltr">
                          {new Date(log.createdAt).toLocaleString(isAr ? 'ar-EG-u-nu-latn' : 'tr-TR')}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{log.message}</p>
                      <div className="flex flex-wrap items-center gap-2 pt-1 text-[10px] font-bold">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                          {isAr ? 'المصدر:' : 'Kaynak:'} {log.source}
                        </span>
                        {log.telegramSent && (
                          <span className="px-2 py-0.5 rounded-md bg-sky-100 text-sky-700 flex items-center gap-1">
                            <i className="fab fa-telegram-plane"></i>
                            {isAr ? 'أُرسل للتلجرام' : 'Telegram Gönderildi'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* 7. AI PROMPT & DEVELOPER SDK GENERATOR TAB */}
      {/* ============================================================== */}
      {activeSubTab === 'ai_prompt' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                <i className="fas fa-robot text-purple-600"></i>
                <span>{isAr ? 'مساعد التوجيه البرمجي للذكاء الاصطناعي (AI Prompt & SDK)' : 'AI Prompt ve Geliştirici SDK'}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {isAr 
                  ? 'انسخ هذا النص المحدث تلقائياً وأرسله للذكاء الاصطناعي الخاص بالموقع الفرعي ليبرمج الربط تلقائياً!'
                  : 'Bu metni kopyalayıp alt sitenizi geliştiren yapay zekaya verin, entegrasyonu anında kodlasın!'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSnippetTab('prompt')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                  snippetTab === 'prompt' ? 'bg-purple-600 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {isAr ? 'برومبت الـ AI' : 'AI Prompt'}
              </button>
              <button
                type="button"
                onClick={() => setSnippetTab('ts_sdk')}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                  snippetTab === 'ts_sdk' ? 'bg-purple-600 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {isAr ? 'كود TypeScript' : 'TypeScript'}
              </button>
            </div>
          </div>

          {/* Clear Step-by-Step Guide for Keys & Setup */}
          <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 sm:p-5 space-y-3 text-xs text-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <h3 className="font-black text-amber-950 flex items-center gap-2">
                <i className="fas fa-key text-amber-600"></i>
                <span>{isAr ? 'ماذا تعطي لأي موقع فرعي جديد؟ (خطوتان فقط)' : 'Yeni Bir Alt Siteye Ne Vermelisiniz? (2 Adım)'}</span>
              </h3>
              {registrySubsites.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveSubTab('subsites');
                    openSubsiteModal();
                  }}
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-[11px] flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                >
                  <i className="fas fa-plus"></i>
                  <span>{isAr ? 'أضف موقعك الفرعي الآن' : 'Şimdi Alt Site Ekle'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveSubTab('subsites')}
                  className="px-3 py-1.5 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold rounded-xl text-[11px] flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                >
                  <i className="fas fa-sitemap"></i>
                  <span>{isAr ? `عرض المواقع المسجلة (${registrySubsites.length})` : `Kayıtlı Siteler (${registrySubsites.length})`}</span>
                </button>
              )}
            </div>

            <ol className="list-decimal list-inside space-y-1.5 text-[11px] text-amber-950/90 leading-relaxed">
              <li>
                <span className="font-black">{isAr ? 'عنوان المتجر الرئيسي (MAIN_SITE_URL):' : 'Ana Site Adresi (MAIN_SITE_URL):'}</span>{' '}
                <code className="bg-white px-2 py-0.5 rounded border border-amber-200 font-mono text-[11px]" dir="ltr">{resolvedParentUrl}</code>{' '}
                <button
                  type="button"
                  onClick={() => copyToClipboard(resolvedParentUrl, 'MAIN_SITE_URL')}
                  className="text-amber-800 hover:text-amber-950 underline font-bold cursor-pointer"
                >
                  {isAr ? '(نسخ الرابط)' : '(Kopyala)'}
                </button>
              </li>
              <li>
                <span className="font-black">{isAr ? 'مفتاح الموقع الفرعي الخاص به (ALAA_SYNC_API_KEY):' : 'Alt Siteye Özel Anahtar (ALAA_SYNC_API_KEY):'}</span>{' '}
                {isAr
                  ? 'كل موقع فرعي له مفتاح مستقل خاص به؛ افتح تبويب «سجل المواقع الفرعية» وأضف الموقع الفرعي (اسمه + رابطه https://...)، وسيظهر لك مفتاحه لمرة واحدة لتنسخه وتضعه في إعدادات الموقع الفرعي (أو اضغط «مفتاح جديد» على بطاقته).'
                  : 'Her alt site için ayrı anahtar gerekir; «Alt Site Kayıtları» sekmesinden alt sitenizi eklediğinizde tek seferlik anahtarı görünür (veya karttan «Yeni Anahtar» basın).'}
              </li>
              <li>
                <span className="font-black">{isAr ? 'البرومبت أدناه:' : 'Aşağıdaki Prompt:'}</span>{' '}
                {isAr
                  ? 'انسخ «برومبت الـ AI» بالكامل وأرسله للمساعد الذكي في الموقع الفرعي ليفهم تلقائياً مشروع Firebase، والصلاحيات المطلوبة، والدخول الموحّد (SSO)، والاشتراكات.'
                  : 'Aşağıdaki «AI Prompt» metnini kopyalayıp alt sitedeki yapay zekaya gönderin.'}
              </li>
            </ol>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600">
                {snippetTab === 'prompt' ? (isAr ? 'النص الهندسي المتكامل للذكاء الاصطناعي:' : 'Yapay Zeka Entegrasyon Talimatı:') : 'Client SDK Code:'}
              </span>
              <button
                type="button"
                onClick={() => {
                  const toCopy = snippetTab === 'prompt' ? dynamicAiPrompt : clientTsSnippet;
                  copyToClipboard(toCopy, snippetTab === 'prompt' ? 'AI Prompt' : 'SDK Code');
                }}
                className="px-4 py-1.5 bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
              >
                <i className="fas fa-copy"></i>
                <span>{isAr ? 'نسخ الكود بالكامل' : 'Tümünü Kopyala'}</span>
              </button>
            </div>

            <pre className="p-4 bg-slate-900 text-slate-200 font-mono text-xs rounded-2xl overflow-x-auto max-h-[380px] border border-slate-800 leading-relaxed whitespace-pre-wrap select-all">
              {snippetTab === 'prompt' ? dynamicAiPrompt : clientTsSnippet}
            </pre>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* ADD NEW SUBSITE MODAL (Secure database registration) */}
      {/* ============================================================== */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-fadeIn">
          <form onSubmit={handleCreateSubsite} className="bg-white rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl border border-slate-200 space-y-5 animate-scaleUp">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <i className="fas fa-sitemap text-amber-500"></i>
                <span>{isAr ? 'إضافة موقع فرعي جديد لقاعدة البيانات' : 'Yeni Alt Site Ekle'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">{isAr ? 'اسم الموقع الفرعي / المنصة *' : 'Alt Site Adı *'}</label>
                <input
                  type="text"
                  required
                  value={newSubName}
                  onChange={(e) => setNewSubName(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 focus:bg-white outline-hidden"
                  placeholder={isAr ? "مثال: منصة القائمة الرقمية للمطاعم" : "Örn: Dijital Menü Platformu"}
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{isAr ? 'رابط الدومين الخاص بالموقع (Origin / URL) *' : 'Alan Adı (Origin URL) *'}</label>
                <input
                  type="text"
                  required
                  value={newSubOrigin}
                  onChange={(e) => setNewSubOrigin(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-slate-900 focus:bg-white outline-hidden"
                  placeholder="https://menu.alaareklam.com"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{isAr ? 'معرف المطعم Linked Restaurant ID *' : 'Linked Restaurant ID *'}</label>
                <input
                  type="text"
                  required
                  value={newSubRestaurantId}
                  onChange={(e) => setNewSubRestaurantId(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-slate-900 focus:bg-white outline-hidden"
                  placeholder={isAr ? "المعرف المشترك على منصة الـ SaaS" : "SaaS Platformundaki Restaurant ID"}
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'İptal'}
              </button>
              <button
                type="submit"
                disabled={isAddingSubsite}
                className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-xs cursor-pointer shadow-xs flex items-center gap-1.5"
              >
                {isAddingSubsite && <i className="fas fa-spinner fa-spin"></i>}
                <span>{isAr ? 'حفظ وتوليد المفتاح' : 'Kaydet ve Anahtar Üret'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ============================================================== */}
      {/* SUBSCRIPTION RENEWAL MODAL */}
      {/* ============================================================== */}
      {renewingSite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-fadeIn">
          <form onSubmit={handleRenewSubsiteSubscription} className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl border border-slate-200 space-y-4 animate-scaleUp">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <i className="fas fa-calendar-plus text-amber-500"></i>
                <span>{isAr ? `تجديد اشتراك منصة: ${renewingSite.name}` : `Abonelik Uzat: ${renewingSite.name}`}</span>
              </h3>
              <button type="button" onClick={() => setRenewingSubsite(null)} className="text-slate-400 hover:text-slate-600">
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">{isAr ? 'اختر خطة الاشتراك' : 'Abonelik Planı'}</label>
                <div className="relative">
                  <select
                    value={renewPlan}
                    onChange={(e) => setRenewPlan(e.target.value)}
                    className="w-full appearance-none ps-3 pe-9 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900 focus:bg-white outline-hidden cursor-pointer"
                  >
                    <option value="yearly">{isAr ? 'خطة سنوية (Yearly Plan)' : 'Yıllık Plan'}</option>
                    <option value="monthly">{isAr ? 'خطة شهرية (Monthly Plan)' : 'Aylık Plan'}</option>
                  </select>
                  <i className="fas fa-chevron-down text-slate-400 text-xs pointer-events-none absolute top-1/2 -translate-y-1/2 end-3"></i>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">{isAr ? 'عدد الأيام المضافة (مثال: 365) *' : 'Eklenecek Gün Sayısı *'}</label>
                <input
                  type="number"
                  required
                  min="1"
                  max="400"
                  value={renewDays}
                  onChange={(e) => setRenewDays(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono text-slate-900 focus:bg-white outline-hidden"
                  placeholder="365"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setRenewingSubsite(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'İptal'}
              </button>
              <button
                type="submit"
                disabled={isRenewing}
                className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-xs cursor-pointer shadow-xs flex items-center gap-1.5"
              >
                {isRenewing && <i className="fas fa-spinner fa-spin"></i>}
                <span>{isAr ? 'تجديد الاشتراك الآن' : 'Uzat ve Kaydet'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ============================================================== */}
      {/* ONE-TIME RAW API KEY DISPLAY MODAL */}
      {/* ============================================================== */}
      {oneTimeKeyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl border border-amber-300 space-y-5 animate-scaleUp">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div className="space-y-1">
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <i className="fas fa-key text-amber-500"></i>
                  <span>
                    {oneTimeKeyModal.action === 'created'
                      ? (isAr ? 'مفتاح الموقع الجديد (يظهر مرة واحدة فقط)' : 'Yeni Alt Site Anahtarı (Tek Seferlik)')
                      : (isAr ? 'المفتاح الجديد المولّد (يظهر مرة واحدة فقط)' : 'Yenilenen API Anahtarı (Tek Seferlik)')}
                  </span>
                </h3>
                <p className="text-xs font-bold text-slate-600">{oneTimeKeyModal.subsiteName}</p>
              </div>
              <button
                type="button"
                onClick={() => setOneTimeKeyModal(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
                aria-label={isAr ? 'إغلاق' : 'Kapat'}
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3.5 text-xs text-amber-950 font-bold flex items-start gap-2.5">
              <i className="fas fa-triangle-exclamation text-amber-600 mt-0.5 shrink-0"></i>
              <span>
                {isAr
                  ? 'انسخ هذا المفتاح واحفظه الآن في متغير البيئة السري للموقع الفرعي. لن يمكن عرضه مرة أخرى بعد إغلاق هذه النافذة.'
                  : 'Bu anahtarı şimdi kopyalayıp alt sitenin gizli ortam değişkenine kaydedin. Bu pencere kapandıktan sonra tekrar gösterilmez.'}
              </span>
            </div>

            <div className="space-y-2">
              <code
                dir="ltr"
                className="block w-full p-3.5 bg-slate-900 text-amber-300 font-mono text-xs rounded-2xl break-all select-all border border-slate-800"
              >
                {oneTimeKeyModal.rawKey}
              </code>
              <button
                type="button"
                onClick={() => copyToClipboard(oneTimeKeyModal.rawKey, 'Sync API Key')}
                className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-xs flex items-center justify-center gap-2 cursor-pointer transition-all"
              >
                <i className="fas fa-copy"></i>
                <span>{isAr ? 'نسخ المفتاح الآن' : 'Anahtarı Kopyala'}</span>
              </button>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setOneTimeKeyModal(null)}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs cursor-pointer"
              >
                {isAr ? 'تم الحفظ — إغلاق' : 'Kaydettim — Kapat'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SubsiteSyncSettings;
