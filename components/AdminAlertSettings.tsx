import React, { useState, useEffect } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { isFirestoreQuotaError, isFirestoreQuotaExhaustedNow, warnFirestoreQuotaOnce } from '../firebaseService';
import { Lang } from '../types';
import {
  AdminNotificationSettings,
  getAdminNotifSettings,
  saveAdminNotifSettings,
  requestBrowserNotificationPermission,
  sendTelegramAdminAlert,
  sendResendEmailAlert
} from '../utils/adminAlerts';
import { playOrderAlertSound, unlockAudioContext } from '../utils/sound';
import { useCompanyProfile } from '../utils/companyProfile';
import { authFetch } from '../utils/authFetch';

interface AdminAlertSettingsProps {
  lang: Lang;
  showToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

export const AdminAlertSettings: React.FC<AdminAlertSettingsProps> = ({ lang, showToast }) => {
  const company = useCompanyProfile();
  const isAr = lang === 'ar';
  const [settings, setSettings] = useState<AdminNotificationSettings>(getAdminNotifSettings);
  const [telegramBotTokenInput, setTelegramBotTokenInput] = useState<string>('');
  const [telegramChatIdInput, setTelegramChatIdInput] = useState<string>('');
  const [vaultTokenConfigured, setVaultTokenConfigured] = useState(false);
  const [vaultTokenMasked, setVaultTokenMasked] = useState('');
  const [vaultChatIdMasked, setVaultChatIdMasked] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [browserPermission, setBrowserPermission] = useState<string>('default');
  
  // Custom Startup / Preloader Logo URL state
  const [startupLogoUrl, setStartupLogoUrl] = useState<string>(() => {
    try {
      return localStorage.getItem('alaa_custom_loader_logo') || '';
    } catch (_) {
      return '';
    }
  });

  const refreshVaultStatus = async (isCancelledCheck?: () => boolean) => {
    try {
      const res = await authFetch('/api/admin/api-vault-status');
      if (!res.ok || isCancelledCheck?.()) return;
      const data = await res.json().catch(() => null);
      const st = data?.status || {};
      if (!isCancelledCheck?.()) {
        setVaultTokenConfigured(Boolean(st.TELEGRAM_BOT_TOKEN?.configured));
        setVaultTokenMasked(String(st.TELEGRAM_BOT_TOKEN?.maskedLast4 || ''));
        setVaultChatIdMasked(String(st.TELEGRAM_CHAT_ID?.maskedLast4 || ''));
      }
    } catch (_) {}
  };

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setBrowserPermission(Notification.permission);
    } else {
      setBrowserPermission('unsupported');
    }

    // Fetch masked Telegram vault status strictly from server and load alert toggles from Firestore settings/alert_settings
    let cancelled = false;
    (async () => {
      try {
        const authWithReady = auth as typeof auth & { authStateReady?: () => Promise<void> };
        if (typeof authWithReady.authStateReady === 'function') {
          await authWithReady.authStateReady();
        }
      } catch (_) {}

      if (cancelled) return;

      await refreshVaultStatus(() => cancelled);

      if (!cancelled && auth.currentUser && !isFirestoreQuotaExhaustedNow()) {
        try {
          const snap = await getDoc(doc(db, 'settings', 'alert_settings'));
          if (!cancelled && snap.exists()) {
            const data = snap.data() || {};
            setSettings((prev) => {
              const merged: AdminNotificationSettings = {
                ...prev,
                ...(typeof data.soundAlertsEnabled === 'boolean' ? { soundAlertsEnabled: data.soundAlertsEnabled } : {}),
                ...(typeof data.telegramAlertsEnabled === 'boolean' ? { telegramAlertsEnabled: data.telegramAlertsEnabled } : {}),
                ...(typeof data.emailAlertsEnabled === 'boolean' ? { emailAlertsEnabled: data.emailAlertsEnabled } : {}),
                ...(typeof data.browserPopupsEnabled === 'boolean' ? { browserPopupsEnabled: data.browserPopupsEnabled } : {}),
                ...(typeof data.autoBackupReminderEnabled === 'boolean' ? { autoBackupReminderEnabled: data.autoBackupReminderEnabled } : {}),
                ...(typeof data.autoBackupIntervalDays === 'number' ? { autoBackupIntervalDays: data.autoBackupIntervalDays } : {}),
              };
              saveAdminNotifSettings(merged);
              return merged;
            });
          }
        } catch (err) {
          if (isFirestoreQuotaError(err)) {
            warnFirestoreQuotaOnce('admin-alert-settings');
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleToggle = (key: keyof AdminNotificationSettings) => {
    setSettings((prev) => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    saveAdminNotifSettings(settings);
    try {
      if (startupLogoUrl && startupLogoUrl.trim()) {
        localStorage.setItem('alaa_custom_loader_logo', startupLogoUrl.trim());
      } else {
        localStorage.removeItem('alaa_custom_loader_logo');
      }
    } catch (_) {}

    const trimmedToken = telegramBotTokenInput.trim();
    const trimmedChatId = telegramChatIdInput.trim();
    const hasNewVaultSecrets =
      (trimmedToken.length > 0 && !trimmedToken.includes('•') && !trimmedToken.includes('*')) ||
      (trimmedChatId.length > 0 && !trimmedChatId.includes('•') && !trimmedChatId.includes('*'));

    if (hasNewVaultSecrets) {
      try {
        const payload: Record<string, string> = {};
        if (trimmedToken && !trimmedToken.includes('•') && !trimmedToken.includes('*')) {
          payload.TELEGRAM_BOT_TOKEN = trimmedToken;
        }
        if (trimmedChatId && !trimmedChatId.includes('•') && !trimmedChatId.includes('*')) {
          payload.TELEGRAM_CHAT_ID = trimmedChatId;
        }
        const secretRes = await authFetch('/api/admin/secrets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const secretJson = await secretRes.json().catch(() => ({}));
        if (!secretRes.ok || !secretJson.success) {
          setIsSaving(false);
          showToast(
            secretJson.error || (isAr ? '⚠️ تعذر حفظ مفاتيح تيليجرام في خزنة Firestore' : '⚠️ Sunucu kasasına kaydedilemedi'),
            'error'
          );
          return;
        }
        if (payload.TELEGRAM_BOT_TOKEN) {
          setVaultTokenConfigured(true);
          setVaultTokenMasked(`••••${payload.TELEGRAM_BOT_TOKEN.slice(-4)}`);
          setTelegramBotTokenInput('');
        }
        if (payload.TELEGRAM_CHAT_ID) {
          setVaultChatIdMasked(`••••${payload.TELEGRAM_CHAT_ID.slice(-4)}`);
          setTelegramChatIdInput('');
        }
        await refreshVaultStatus();
      } catch (err: any) {
        setIsSaving(false);
        showToast(err?.message || (isAr ? 'خطأ اتصال بخزنة السيرفر' : 'Sunucu bağlantı hatası'), 'error');
        return;
      }
    }

    // Persist non-secret alert toggles to Firestore settings/alert_settings (strictly without secrets)
    let firestoreTogglesSaved = false;
    if (!isFirestoreQuotaExhaustedNow()) {
      try {
        await setDoc(
          doc(db, 'settings', 'alert_settings'),
          {
            soundAlertsEnabled: Boolean(settings.soundAlertsEnabled),
            telegramAlertsEnabled: Boolean(settings.telegramAlertsEnabled),
            emailAlertsEnabled: Boolean(settings.emailAlertsEnabled),
            browserPopupsEnabled: Boolean(settings.browserPopupsEnabled),
            autoBackupReminderEnabled: settings.autoBackupReminderEnabled !== false,
            autoBackupIntervalDays: Number(settings.autoBackupIntervalDays || 7),
            lastUpdated: new Date().toISOString(),
            updatedBy: auth.currentUser?.email || 'super_admin',
          },
          { merge: true }
        );
        firestoreTogglesSaved = true;
      } catch (err: any) {
        if (isFirestoreQuotaError(err)) {
          warnFirestoreQuotaOnce('admin-alert-settings-save');
        } else if (err?.code !== 'permission-denied') {
          setIsSaving(false);
          showToast(
            err?.message || (isAr ? '⚠️ تعذر حفظ إعدادات التنبيهات في Firestore' : '⚠️ Firestore kaydı başarısız'),
            'error'
          );
          return;
        }
      }
    }

    setIsSaving(false);
    showToast(
      isAr
        ? firestoreTogglesSaved || hasNewVaultSecrets
          ? '🎉 تم حفظ التغييرات في Firestore (خزنة السيرفر وإعدادات التنبيهات) بنجاح!'
          : '🎉 تم حفظ إعدادات التنبيهات بنجاح!'
        : '🎉 Bildirim ayarları Firestore üzerine güvenle kaydedildi!',
      'success'
    );
  };

  const handleRequestBrowserPermission = async () => {
    const res = await requestBrowserNotificationPermission();
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setBrowserPermission(Notification.permission);
    }
    if (res === 'granted') {
      showToast(
        isAr ? '✅ تم تفعيل إشعارات المتصفح بنجاح! ستصلك تنبيهات فورية على الشاشة.' : '✅ Bildirim izni verildi!',
        'success'
      );
      try {
        new Notification('🔔 علاء ريكلام', {
          body: 'تم تفعيل التنبيهات الفورية بنجاح!',
          icon: '/favicon.ico'
        });
      } catch (e) {
        console.error(e);
      }
    } else if (res === 'denied') {
      showToast(
        isAr ? '⚠️ تم رفض الصلاحية من المتصفح. يرجى تفعيلها من إعدادات الموقع بالمتصفح.' : '⚠️ Bildirim izni reddedildi.',
        'error'
      );
    }
  };

  const handleTestSound = () => {
    unlockAudioContext();
    playOrderAlertSound();
    showToast(
      isAr ? '🔊 جاري تشغيل نغمة وصول الطلب التجريبية...' : '🔊 Test sesi çalınıyor...',
      'info'
    );
  };

  const handleTestTelegram = async () => {
    const tokenToSend = telegramBotTokenInput.trim();
    const chatIdToSend = telegramChatIdInput.trim();
    const hasTypedCreds = Boolean(tokenToSend && chatIdToSend);

    if (!hasTypedCreds && !vaultTokenConfigured) {
      showToast(
        isAr ? '⚠️ يرجى إدخال توكن البوت ومعرف الشات (Chat ID) أولاً لغرض الاختبار' : '⚠️ Lütfen Telegram Bot Token ve Chat ID girin',
        'error'
      );
      return;
    }

    setTestingTelegram(true);
    const res = await sendTelegramAdminAlert('', tokenToSend || undefined, chatIdToSend || undefined);
    setTestingTelegram(false);

    if (res.success) {
      if (tokenToSend) {
        setVaultTokenConfigured(true);
        setVaultTokenMasked(res.telegramMaskedToken || `••••${tokenToSend.slice(-4)}`);
        setTelegramBotTokenInput('');
      }
      if (chatIdToSend) {
        setVaultChatIdMasked(`••••${chatIdToSend.slice(-4)}`);
        setTelegramChatIdInput('');
      }
      showToast(
        res.message || (isAr ? '📱 تم إرسال رسالة الاختبار إلى تليجرام بنجاح عبر الخادم! تفقد تطبيق تليجرام الآن.' : '📱 Telegram mesajı sunucu üzerinden başarıyla gönderildi!'),
        'success'
      );
    } else {
      showToast(
        isAr ? `❌ فشل إرسال تليجرام: ${res.error}` : `❌ Telegram Hatası: ${res.error}`,
        'error'
      );
    }
  };

  const handleTestEmail = async () => {
    setTestingEmail(true);
    const mockOrder: any = {
      id: 'TEST-' + Math.floor(1000 + Math.random() * 9000),
      customerName: 'تجربة التنبيهات (Admin Test)',
      customerPhone: '05360000000',
      customerEmail: 'fotoalaa21@gmail.com',
      totalAmount: 1450,
      items: [{ name: 'اختبار تنبيهات الطلبات الفورية', quantity: 1, unitPrice: 1450 }],
      createdAt: new Date().toISOString()
    };

    const res = await sendResendEmailAlert(mockOrder);
    setTestingEmail(false);

    if (res.success) {
      showToast(
        isAr ? '✉️ تم إرسال إيميل الاختبار التجريبي إلى fotoalaa21@gmail.com عبر Resend!' : '✉️ Test e-postası başarıyla gönderildi!',
        'success'
      );
    } else {
      showToast(
        isAr ? `❌ فشل إرسال الإيميل: ${res.error}` : `❌ E-posta Hatası: ${res.error}`,
        'error'
      );
    }
  };

  const handleTestBrowserPopup = () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast(isAr ? '⚠️ المتصفح لا يدعم التنبيهات المنبثقة' : '⚠️ Bildirimler desteklenmiyor', 'error');
      return;
    }

    if (Notification.permission !== 'granted') {
      showToast(isAr ? '⚠️ يرجى الضغط على زر "تفعيل صلاحية المتصفح" أولاً' : '⚠️ Lütfen önce bildirim izni verin', 'error');
      return;
    }

    try {
      new Notification('📦 طلب تجريبي جديد! #8274', {
        body: 'الزبون: علاء | القيمة: 1,450 TL | النظام يعمل بفخامة ⚡',
        icon: '/favicon.ico'
      });
      showToast(isAr ? '🔔 تم إرسال إشعار المتصفح المنبثق بنجاح!' : '🔔 Masaüstü bildirimi gönderildi!', 'success');
    } catch (e: any) {
      showToast(isAr ? `❌ خطأ: ${e.message}` : `❌ Hata: ${e.message}`, 'error');
    }
  };

  return (
    <div className="space-y-6 text-start animate-fade-in font-sans">
      {/* Top Banner Card */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-slate-950 text-white rounded-3xl p-6 md:p-8 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-amber-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 bg-amber-500/20 text-amber-300 border border-amber-500/30 px-3 py-1 rounded-full text-xs font-black">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
              <span>{isAr ? 'نظام التنبيهات الفورية ⚡ Real-Time Admin Alerts' : 'Canlı Bildirim Sistemi'}</span>
            </div>
            <h2 className="text-xl md:text-2xl font-black text-white flex items-center gap-2">
              <i className="fas fa-bell text-amber-400 animate-bounce-slow"></i>
              {isAr ? 'إعدادات التنبيهات الفورية وبوت تليجرام' : 'Bildirim ve Telegram Bot Ayarları'}
            </h2>
            <p className="text-slate-300 text-xs md:text-sm max-w-2xl leading-relaxed">
              {isAr
                ? 'تحكم بجميع وسائل التنبيه والإنذار عند وصول طلب جديد أو رسالة استفسار بالمنصة لضمان إشعارك خلال أقل من 5 ثوانٍ سواءً كنت على الكمبيوتر أو الموبايل.'
                : 'Yeni sipariş ve mesajlarda 5 saniye içinde anında haberdar olabilmeniz için sesli, Telegram, e-posta ve tarayıcı bildirimlerini yönetin.'}
            </p>
          </div>

          <button
            onClick={handleSave}
            disabled={isSaving}
            className="bg-amber-500 hover:bg-amber-400 active:scale-95 text-slate-950 font-black text-sm px-6 py-3.5 rounded-2xl shadow-lg transition flex items-center justify-center gap-2 shrink-0 cursor-pointer"
          >
            {isSaving ? (
              <>
                <i className="fas fa-spinner fa-spin"></i>
                <span>{isAr ? 'جاري الحفظ...' : 'Kaydediliyor...'}</span>
              </>
            ) : (
              <>
                <i className="fas fa-save text-base"></i>
                <span>{isAr ? 'حفظ التغييرات 💾' : 'Kaydet 💾'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Grid: Toggles & Telegram Setup */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Column: Toggles & Channels (col-span-7) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white border border-slate-200/90 rounded-3xl p-6 shadow-xs space-y-5">
            <h3 className="font-extrabold text-slate-900 text-base border-b border-slate-100 pb-3 flex items-center gap-2">
              <i className="fas fa-sliders-h text-blue-600"></i>
              <span>{isAr ? 'تفعيل قنوات التنبيه الفوري' : 'Bildirim Kanalları'}</span>
            </h3>

            {/* 1. Sound Alert Toggle */}
            <div className="flex items-center justify-between p-4 bg-slate-50 border border-slate-200/60 rounded-2xl transition hover:border-slate-300">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center text-lg shrink-0 mt-0.5">
                  <i className="fas fa-volume-up"></i>
                </div>
                <div>
                  <h4 className="font-extrabold text-slate-800 text-sm">
                    {isAr ? '1. التنبيهات الصوتية (Sound Alerts)' : '1. Sesli Bildirimler'}
                  </h4>
                  <p className="text-slate-500 text-xs mt-0.5">
                    {isAr ? 'تشغيل نغمة تنبيه مميزة فور وصول طلب جديد أو استفسار.' : 'Yeni siparişte özel ses efekti çalınır.'}
                  </p>
                  <button
                    onClick={handleTestSound}
                    className="mt-2 text-[11px] font-black text-amber-700 hover:text-amber-800 bg-amber-100/80 hover:bg-amber-200 px-2.5 py-1 rounded-lg transition inline-flex items-center gap-1 cursor-pointer"
                  >
                    <i className="fas fa-play text-[10px]"></i>
                    <span>{isAr ? 'اختبار الصوت 🔊' : 'Sesi Test Et 🔊'}</span>
                  </button>
                </div>
              </div>

              {/* Custom Toggle Switch */}
              <button
                onClick={() => handleToggle('soundAlertsEnabled')}
                className={`w-14 h-8 rounded-full p-1 transition-colors duration-200 ease-in-out cursor-pointer shrink-0 ${
                  settings.soundAlertsEnabled ? 'bg-emerald-500' : 'bg-slate-300'
                }`}
              >
                <div
                  className={`w-6 h-6 rounded-full bg-white shadow-md transform transition-transform duration-200 ease-in-out ${
                    settings.soundAlertsEnabled ? 'translate-x-6 rtl:-translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* 2. Telegram Alert Toggle */}
            <div className="flex items-center justify-between p-4 bg-slate-50 border border-slate-200/60 rounded-2xl transition hover:border-slate-300">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center text-lg shrink-0 mt-0.5">
                  <i className="fab fa-telegram-plane"></i>
                </div>
                <div>
                  <h4 className="font-extrabold text-slate-800 text-sm">
                    {isAr ? '2. تنبيهات بوت تليجرام (Telegram Alerts)' : '2. Telegram Bot Bildirimleri'}
                  </h4>
                  <p className="text-slate-500 text-xs mt-0.5">
                    {isAr ? 'إرسال رسالة فورية إلى هاتفك برقم الطلب، اسم الزبون، والقيمة.' : 'Sipariş detayları anında Telegram hesabınıza gönderilir.'}
                  </p>
                </div>
              </div>

              <button
                onClick={() => handleToggle('telegramAlertsEnabled')}
                className={`w-14 h-8 rounded-full p-1 transition-colors duration-200 ease-in-out cursor-pointer shrink-0 ${
                  settings.telegramAlertsEnabled ? 'bg-emerald-500' : 'bg-slate-300'
                }`}
              >
                <div
                  className={`w-6 h-6 rounded-full bg-white shadow-md transform transition-transform duration-200 ease-in-out ${
                    settings.telegramAlertsEnabled ? 'translate-x-6 rtl:-translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* 3. Email Alert Toggle */}
            <div className="flex items-center justify-between p-4 bg-slate-50 border border-slate-200/60 rounded-2xl transition hover:border-slate-300">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-600 flex items-center justify-center text-lg shrink-0 mt-0.5">
                  <i className="fas fa-envelope"></i>
                </div>
                <div>
                  <h4 className="font-extrabold text-slate-800 text-sm">
                    {isAr ? '3. تنبيهات البريد الإلكتروني (Resend Email)' : '3. Resend E-posta Bildirimleri'}
                  </h4>
                  <p className="text-slate-500 text-xs mt-0.5">
                    {isAr ? 'إرسال إيميل رسمي تلقائياً إلى fotoalaa21@gmail.com يحتوي على الفاتورة.' : 'fotoalaa21@gmail.com adresine otomatik e-posta faturası gönderilir.'}
                  </p>
                  <button
                    onClick={handleTestEmail}
                    disabled={testingEmail}
                    className="mt-2 text-[11px] font-black text-purple-700 hover:text-purple-800 bg-purple-100/80 hover:bg-purple-200 px-2.5 py-1 rounded-lg transition inline-flex items-center gap-1 cursor-pointer"
                  >
                    {testingEmail ? (
                      <i className="fas fa-spinner fa-spin text-[10px]"></i>
                    ) : (
                      <i className="fas fa-paper-plane text-[10px]"></i>
                    )}
                    <span>{isAr ? 'اختبار الإيميل ✉️' : 'E-posta Test Et ✉️'}</span>
                  </button>
                </div>
              </div>

              <button
                onClick={() => handleToggle('emailAlertsEnabled')}
                className={`w-14 h-8 rounded-full p-1 transition-colors duration-200 ease-in-out cursor-pointer shrink-0 ${
                  settings.emailAlertsEnabled ? 'bg-emerald-500' : 'bg-slate-300'
                }`}
              >
                <div
                  className={`w-6 h-6 rounded-full bg-white shadow-md transform transition-transform duration-200 ease-in-out ${
                    settings.emailAlertsEnabled ? 'translate-x-6 rtl:-translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* 4. Browser System Popups Toggle */}
            <div className="flex items-center justify-between p-4 bg-slate-50 border border-slate-200/60 rounded-2xl transition hover:border-slate-300">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-cyan-100 text-cyan-600 flex items-center justify-center text-lg shrink-0 mt-0.5">
                  <i className="fas fa-desktop"></i>
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="font-extrabold text-slate-800 text-sm">
                      {isAr ? '4. تنبيهات متصفح النظام (Desktop Popups)' : '4. Masaüstü Tarayıcı Bildirimleri'}
                    </h4>
                    <span
                      className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                        browserPermission === 'granted'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {browserPermission === 'granted'
                        ? isAr
                          ? 'مفّعل ✅'
                          : 'İzin Var ✅'
                        : isAr
                        ? 'بحاجة صلاحية ⚠️'
                        : 'İzin Gerekli ⚠️'}
                    </span>
                  </div>
                  <p className="text-slate-500 text-xs mt-0.5">
                    {isAr ? 'إظهار نافذة منبثقة بالنظام حتى لو كانت النافذة يصغّر Tab.' : 'Sekme kapalı/arkada olsa bile masaüstü bildirimi çıkar.'}
                  </p>
                  <div className="flex items-center gap-2 mt-2">
                    {browserPermission !== 'granted' && (
                      <button
                        onClick={handleRequestBrowserPermission}
                        className="text-[11px] font-black text-cyan-800 bg-cyan-100 hover:bg-cyan-200 px-2.5 py-1 rounded-lg transition inline-flex items-center gap-1 cursor-pointer"
                      >
                        <i className="fas fa-key text-[10px]"></i>
                        <span>{isAr ? 'تفعيل صلاحية المتصفح 🔔' : 'Tarayıcı İzni Ver 🔔'}</span>
                      </button>
                    )}
                    <button
                      onClick={handleTestBrowserPopup}
                      className="text-[11px] font-black text-slate-700 bg-slate-200/80 hover:bg-slate-300 px-2.5 py-1 rounded-lg transition inline-flex items-center gap-1 cursor-pointer"
                    >
                      <i className="fas fa-flask text-[10px]"></i>
                      <span>{isAr ? 'اختبار النافذة 🔔' : 'Bildirimi Test Et 🔔'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <button
                onClick={() => handleToggle('browserPopupsEnabled')}
                className={`w-14 h-8 rounded-full p-1 transition-colors duration-200 ease-in-out cursor-pointer shrink-0 ${
                  settings.browserPopupsEnabled ? 'bg-emerald-500' : 'bg-slate-300'
                }`}
              >
                <div
                  className={`w-6 h-6 rounded-full bg-white shadow-md transform transition-transform duration-200 ease-in-out ${
                    settings.browserPopupsEnabled ? 'translate-x-6 rtl:-translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Telegram Bot Configuration (col-span-5) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200/90 rounded-3xl p-6 shadow-xs space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                <i className="fab fa-telegram text-blue-500 text-xl"></i>
                <span>{isAr ? 'إعدادات بوت تليجرام 📱' : 'Telegram Bot İçi Ayarları'}</span>
              </h3>
              <span className="text-[10px] font-extrabold bg-blue-50 text-blue-700 px-2.5 py-1 rounded-full border border-blue-100">
                Telegram API
              </span>
            </div>

            <p className="text-slate-500 text-xs leading-relaxed">
              {isAr
                ? 'أدخل توكن البوت ومعرف الشات (Chat ID) لإرسال تفاصيل كل طلب جديد فوراً عبر السيرفر. تُحفظ المفاتيح في خزنة السيرفر (settings/api_vault) ولا تُخزَّن في المتصفح.'
                : 'Bot Token ve Chat ID yalnızca sunucu kasasında (settings/api_vault) güvenle saklanır, tarayıcıda tutulmaz.'}
            </p>

            {(vaultTokenConfigured || vaultChatIdMasked) && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2 text-xs text-emerald-900">
                <div className="flex items-center gap-2 font-bold">
                  <i className="fas fa-check-circle text-emerald-600"></i>
                  <span>
                    {isAr
                      ? 'تم الحفظ في خزنة Firestore (settings/api_vault) — الحقل يفرغ تلقائياً للأمان بعد الحفظ'
                      : 'Firestore kasasına (settings/api_vault) kaydedildi'}
                  </span>
                </div>
                <span className="font-mono text-[11px] font-black text-emerald-800 shrink-0" dir="ltr">
                  {[vaultTokenMasked, vaultChatIdMasked].filter(Boolean).join(' | ')}
                </span>
              </div>
            )}

            {/* Input 1: Telegram Bot Token */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-black text-slate-700">
                  {isAr ? '🔑 توكن البوت (Telegram Bot Token):' : '🔑 Bot Token:'}
                </label>
                {vaultTokenConfigured && (
                  <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-mono" dir="ltr">
                    {vaultTokenMasked || '••••'} ✓
                  </span>
                )}
              </div>
              <input
                type="password"
                autoComplete="new-password"
                value={telegramBotTokenInput}
                onChange={(e) => setTelegramBotTokenInput(e.target.value)}
                placeholder={vaultTokenConfigured ? '•••••••• (محفوظ في خزنة السيرفر — اكتب لتغييره)' : '123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ'}
                className="w-full bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 rounded-xl p-3 text-xs font-mono text-slate-800 dir-ltr outline-none transition"
              />
              <p className="text-[10px] text-slate-400">
                {isAr ? '💡 احصل على التوكن مجاناً عبر مراسلة @BotFather في تليجرام.' : '💡 Token almak için Telegram’da @BotFather yazın.'}
              </p>
            </div>

            {/* Input 2: Telegram Chat ID */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-black text-slate-700">
                  {isAr ? '💬 معرف الشات / القناة (Chat ID):' : '💬 Chat ID:'}
                </label>
                {vaultChatIdMasked && (
                  <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full font-mono" dir="ltr">
                    {vaultChatIdMasked} ✓
                  </span>
                )}
              </div>
              <input
                type="text"
                value={telegramChatIdInput}
                onChange={(e) => setTelegramChatIdInput(e.target.value)}
                placeholder={vaultChatIdMasked ? `${vaultChatIdMasked} (محفوظ — اكتب لتغييره)` : 'مثال: 987654321 أو -100xxxxxxx'}
                className="w-full bg-slate-50 border border-slate-200 focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 rounded-xl p-3 text-xs font-mono text-slate-800 dir-ltr outline-none transition"
              />
              <p className="text-[10px] text-slate-400">
                {isAr ? '💡 لمعرفة Chat ID الخاص بك أرسل أي رسالة للبوت @userinfobot.' : '💡 Chat ID öğrenmek için @userinfobot botuna yazabilirsiniz.'}
              </p>
            </div>

            {/* Tester Button */}
            <div className="pt-2">
              <button
                onClick={handleTestTelegram}
                disabled={testingTelegram}
                className="w-full bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-black text-xs py-3 rounded-xl transition shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {testingTelegram ? (
                  <>
                    <i className="fas fa-spinner fa-spin"></i>
                    <span>{isAr ? 'جاري الاختبار...' : 'Test Ediliyor...'}</span>
                  </>
                ) : (
                  <>
                    <i className="fab fa-telegram-plane text-sm"></i>
                    <span>{isAr ? 'تجربة إرسال رسالة تليجرام الآن 📱' : 'Telegram Mesajını Test Et 📱'}</span>
                  </>
                )}
              </button>
            </div>

            {/* Preview Telegram Box */}
            <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-2 text-xs font-sans dir-rtl border border-slate-800">
              <div className="flex items-center justify-between text-[11px] text-slate-400 border-b border-slate-800 pb-2">
                <span className="flex items-center gap-1">
                  <i className="fab fa-telegram text-blue-400"></i>
                  <span>معاينة شكل التنبيه في تليجرام</span>
                </span>
                <span className="text-[10px] bg-slate-800 px-2 py-0.5 rounded-md">Bot Preview</span>
              </div>
              <div className="space-y-1 text-[11px] font-medium leading-relaxed">
                <p className="font-bold text-amber-400">📦 طلب جديد!</p>
                <p><b>الرقم:</b> #8274</p>
                <p><b>الزبون:</b> علاء عراج</p>
                <p><b>الهاتف:</b> {company.phone}</p>
                <p><b>القيمة:</b> <span className="text-emerald-400 font-bold">1,450 TL</span></p>
                <p><b>المنتجات:</b> 2 عنصر</p>
              </div>
            </div>
          </div>
        </div>

        {/* 👑 Section 4: Startup Screen / Animated Logo Customizer */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center text-lg">
                👑
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  {isAr ? 'شعار شاشة الإقلاع والتحميل (Startup Animated Logo)' : 'Açılış Ekranı ve Animasyonlu Logo'}
                </h3>
                <p className="text-xs text-slate-500 font-medium">
                  {isAr ? 'تعديل أو استبدال الصورة المتحركة التي تظهر عند فتح المتجر والتطبيق' : 'Uygulama açılırken görünen animasyonlu logoyu güncelleyin'}
                </p>
              </div>
            </div>
            <span className="text-[10px] font-bold bg-amber-100 text-amber-900 px-2.5 py-1 rounded-full">
              {isAr ? 'تخصيص الهوية' : 'Özelleştirme'}
            </span>
          </div>

          <div className="space-y-4 pt-2">
            {/* File Upload Zone */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                {isAr ? '📂 رفع صورة أو GIF أو فيديو متحرك من جهازك مباشرة:' : '📂 Cihazınızdan Görsel / GIF Yükleyin:'}
              </label>
              <div className="flex flex-col sm:flex-row items-center gap-3">
                <label className="w-full sm:w-auto px-4 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 rounded-xl font-bold text-xs cursor-pointer shadow-md transition flex items-center justify-center gap-2 select-none active:scale-95">
                  <i className="fas fa-upload"></i>
                  <span>{isAr ? 'اختيار صورة أو GIF من جهازك' : 'Görsel / GIF Seç'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const reader = new FileReader();
                        reader.onload = (event) => {
                          const result = event.target?.result as string;
                          if (result) {
                            setStartupLogoUrl(result);
                            try {
                              localStorage.setItem('alaa_custom_loader_logo', result);
                              showToast(
                                isAr ? '🎉 تم تحميل الصورة وحفظها كشعار للإقلاع بنجاح!' : '🎉 Görsel açılış logosu olarak kaydedildi!',
                                'success'
                              );
                            } catch (_) {}
                          }
                        };
                        reader.readAsDataURL(file);
                      }
                    }}
                  />
                </label>
                <span className="text-[11px] text-slate-400 font-medium text-center">
                  {isAr ? 'يدعم صور PNG, JPG, WebP, SVG أو GIF المتحركة' : 'PNG, JPG, WebP, SVG veya Animasyonlu GIF destekler'}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                {isAr ? 'أو أدخل رابط صورة / GIF مباشر (URL):' : 'Veya Doğrudan Görsel Bağlantısı (URL):'}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={startupLogoUrl}
                  onChange={(e) => setStartupLogoUrl(e.target.value)}
                  placeholder={isAr ? 'اتركه فارغاً لاستخدام الشعار الرسمي ثلاثي الأبعاد (/loading-logo.svg)' : 'Varsayılan logo için boş bırakın'}
                  className="flex-1 bg-slate-50 border border-slate-200 focus:bg-white focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 rounded-xl p-3 text-xs font-mono text-slate-800 dir-ltr outline-none transition"
                />
                {startupLogoUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setStartupLogoUrl('');
                      try {
                        localStorage.removeItem('alaa_custom_loader_logo');
                        showToast(isAr ? 'تمت استعادة الشعار الرسمي الافتراضي' : 'Varsayılan logo geri yüklendi', 'info');
                      } catch (_) {}
                    }}
                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-bold transition whitespace-nowrap"
                    title={isAr ? 'استعادة الافتراضي' : 'Varsayılana Sıfırla'}
                  >
                    {isAr ? 'استعادة الافتراضي ↺' : 'Sıfırla ↺'}
                  </button>
                )}
              </div>
            </div>

            {/* Live Preview Box */}
            <div className="bg-radial from-slate-800 via-slate-900 to-slate-950 border border-slate-800 rounded-2xl p-6 flex flex-col items-center justify-center space-y-3 relative overflow-hidden shadow-inner">
              <span className="text-[11px] text-amber-400 font-bold uppercase tracking-wider">
                {isAr ? 'معاينة شاشة الإقلاع الحالية' : 'Açılış Ekranı Canlı Önizleme'}
              </span>
              <div className="w-44 h-44 relative flex items-center justify-center">
                <img
                  src={startupLogoUrl || '/loading-logo.svg'}
                  alt="Startup Preview"
                  className="max-w-full max-h-full object-contain drop-shadow-[0_0_25px_rgba(245,158,11,0.6)]" loading="lazy" decoding="async"  width={400} height={400}/>
              </div>
              <p className="text-[10px] text-slate-400 text-center">
                {isAr ? 'متجاوبة تلقائياً: 200px للموبايل | 400px للكمبيوتر مع تأثير تلاشي ناعم وسرعة إقلاع فائقة' : 'Mobil 200px / Masaüstü 400px otomatik uyumlu'}
              </p>
            </div>
          </div>
        </div>

        {/* Card 5: الجدولة والنسخ الاحتياطي التلقائي (Automated Backups & Scheduling) */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 md:p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-lg font-black shrink-0">
                <i className="fas fa-shield-alt"></i>
              </div>
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  {isAr ? '5. النسخ الاحتياطي الدوري والآلي لقاعدة البيانات' : '5. Periyodik & Otomatik Veritabanı Yedeği'}
                </h3>
                <p className="text-xs text-slate-500">
                  {isAr
                    ? 'جدولة تذكيرات دورية وتصدير تلقائي لبيانات المنتجات، الطلبات، والعملاء لحماية عملك من الحذف المفاجئ.'
                    : 'Ürünler, siparişler ve müşterilerin düzenli yedekleme hatırlatıcısı ve dışa aktarımı.'}
                </p>
              </div>
            </div>

            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoBackupReminderEnabled !== false}
                onChange={() =>
                  setSettings(prev => ({
                    ...prev,
                    autoBackupReminderEnabled: !prev.autoBackupReminderEnabled
                  }))
                }
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
            </label>
          </div>

          <div className="space-y-4 pt-2">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                {isAr ? 'تكرار التذكير الدوري بالنسخ الاحتياطي (أسبوعي/شهري):' : 'Yedekleme Hatırlatma Aralığı:'}
              </label>
              <select
                value={settings.autoBackupIntervalDays || 7}
                onChange={(e) =>
                  setSettings(prev => ({
                    ...prev,
                    autoBackupIntervalDays: Number(e.target.value)
                  }))
                }
                className="w-full bg-slate-50 border border-slate-200 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 rounded-xl p-3 text-xs font-bold text-slate-800 outline-none transition"
              >
                <option value={3}>{isAr ? 'كل 3 أيام (موصى به للمبيعات المكثفة)' : 'Her 3 Günde Bir (Yoğun Satışlar)'}</option>
                <option value={7}>{isAr ? 'كل أسبوع (أسبوعي - الأنسب والأكثر أماناً)' : 'Her Hafta (Haftalık - Önerilen)'}</option>
                <option value={14}>{isAr ? 'كل أسبوعين' : 'Her 2 Haftada Bir'}</option>
                <option value={30}>{isAr ? 'كل شهر' : 'Her Ay'}</option>
              </select>
            </div>

            <div className="p-3.5 bg-emerald-50 border border-emerald-200/80 rounded-xl flex items-start gap-2.5 text-xs text-emerald-900 leading-relaxed">
              <i className="fas fa-check-circle text-emerald-600 mt-0.5 text-sm shrink-0"></i>
              <div>
                <strong>{isAr ? 'حماية فائقة واستعادة بنقرة واحدة:' : 'Tam Güvenlik ve Kolay Geri Yükleme:'}</strong>{' '}
                {isAr
                  ? 'يتم تخزين النسخ الاحتياطية بصيغة إكسل الأعمال الشاملة (5 في 1) و JSON متكامل، مما يتيح استرجاع أي صنف أو طلب محذوف بسهولة تامة.'
                  : 'Yedekler 5-in-1 Excel ve JSON formatında saklanır, silinen veriler anında geri yüklenebilir.'}
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};
