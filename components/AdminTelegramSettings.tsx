import React, { useEffect, useState, useCallback } from 'react';
import { Lang } from '../types';
import { getFreshAuthToken } from '../utils/authFetch';

interface AdminTelegramSettingsProps {
  lang: Lang;
  showToast?: (message: string, type?: 'success' | 'error' | 'info') => void;
}

interface TelegramBotProfile {
  botName: string;
  botNameTr: string;
  shortDescription: string;
  shortDescriptionTr: string;
  description: string;
  descriptionTr: string;
  customWelcomeNote: string;
  supportWebsite: string;
  enableCustomerBot: boolean;
  enableOrderAlerts: boolean;
  defaultLanguage: 'auto' | 'ar' | 'tr' | 'en';
}

interface TelegramRegisteredUser {
  chatId: string;
  name: string;
  username: string;
  phone: string;
  lang: string;
  role: string;
  isStaffActive: boolean;
  lastActiveAt: string;
}

interface TelegramSyncFeedback {
  ok: boolean;
  syncedFields: string[];
  warnings: string[];
}

const DEFAULT_PROFILE: TelegramBotProfile = {
  botName: 'ALAA REKLAM | مطبعة ووكالة علاء ريكلام',
  botNameTr: 'ALAA REKLAM | Dijital Baskı & Tabela Fabrikası',
  shortDescription: '',
  shortDescriptionTr: '',
  description: '',
  descriptionTr: '',
  customWelcomeNote: '',
  supportWebsite: 'https://alaa-reklam.com',
  enableCustomerBot: true,
  enableOrderAlerts: true,
  defaultLanguage: 'auto',
};

const ROLE_OPTIONS = [
  { value: 'customer', ar: 'زبون عادي', tr: 'Müşteri' },
  { value: 'sales', ar: 'موظف مبيعات وكاشير', tr: 'Satış & Kasiyer' },
  { value: 'designer', ar: 'مصمم جرافيك', tr: 'Grafik Tasarımcı' },
  { value: 'production', ar: 'مسؤول المطبعة والإنتاج', tr: 'Üretim & Matbaa' },
  { value: 'support', ar: 'دعم فني وخدمة عملاء', tr: 'Müşteri Destek' },
  { value: 'finance', ar: 'محاسب ومالية', tr: 'Finans & Muhasebe' },
  { value: 'super_admin', ar: 'مدير عام', tr: 'Süper Yönetici' },
];

export const AdminTelegramSettings: React.FC<AdminTelegramSettingsProps> = ({ lang, showToast }) => {
  const isAr = lang === 'ar';

  const [activeSection, setActiveSection] = useState<'identity' | 'connection' | 'audience'>('identity');
  const [editLang, setEditLang] = useState<'ar' | 'tr'>('ar');

  const [loading, setLoading] = useState(true);
  const [refreshingLive, setRefreshingLive] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Connection state
  const [configured, setConfigured] = useState(false);
  const [botUsername, setBotUsername] = useState('');
  const [maskedToken, setMaskedToken] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [chatIdInput, setChatIdInput] = useState('');
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionFeedback, setConnectionFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Profile & behavior state
  const [profile, setProfile] = useState<TelegramBotProfile>(DEFAULT_PROFILE);
  const [savingProfile, setSavingProfile] = useState(false);
  const [syncResult, setSyncResult] = useState<TelegramSyncFeedback | null>(null);

  // Registered users & broadcast state
  const [users, setUsers] = useState<TelegramRegisteredUser[]>([]);
  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [sendingBroadcast, setSendingBroadcast] = useState(false);
  const [updatingRoleId, setUpdatingRoleId] = useState<string | null>(null);

  // Quick add staff form
  const [newStaffChatId, setNewStaffChatId] = useState('');
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffRole, setNewStaffRole] = useState('sales');
  const [addingStaff, setAddingStaff] = useState(false);

  const getTokenHeader = async () => {
    const token = await getFreshAuthToken();
    if (!token) {
      throw new Error(isAr ? 'يرجى تسجيل الدخول كمدير عام أولاً.' : 'Lütfen önce Süper Yönetici olarak giriş yapın.');
    }
    return { Authorization: `Bearer ${token}` };
  };

  const loadSettings = useCallback(async (syncFromTelegram = false) => {
    try {
      if (syncFromTelegram) {
        setRefreshingLive(true);
      } else {
        setLoading(true);
      }
      setLoadError(null);
      const headers = await getTokenHeader();
      const url = syncFromTelegram
        ? '/api/admin/telegram-bot-settings?syncFromTelegram=1'
        : '/api/admin/telegram-bot-settings';
      const resp = await fetch(url, { headers });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || (isAr ? 'تعذر تحميل إعدادات بوت تيليجرام' : 'Telegram bot ayarları yüklenemedi'));
      }

      setConfigured(Boolean(data.telegramConfigured));
      setBotUsername(String(data.telegramBotUsername || ''));
      setMaskedToken(String(data.telegramMaskedToken || ''));
      setTokenInput(String(data.telegramMaskedToken || ''));
      setChatIdInput(String(data.telegramChatId || ''));
      if (data.telegramBotProfile) {
        setProfile({ ...DEFAULT_PROFILE, ...data.telegramBotProfile });
      }
      if (Array.isArray(data.telegramRegisteredUsers)) {
        setUsers(data.telegramRegisteredUsers);
      }
      if (syncFromTelegram && showToast) {
        showToast(
          isAr ? 'تم سحب الاسم والوصف الحالي من تيليجرام بنجاح' : 'Güncel ad ve açıklama Telegram üzerinden çekildi',
          'success'
        );
      }
    } catch (err: any) {
      setLoadError(err?.message || (isAr ? 'حدث خطأ أثناء تحميل الإعدادات' : 'Ayarlar yüklenirken hata oluştu'));
    } finally {
      setLoading(false);
      setRefreshingLive(false);
    }
  }, [isAr, showToast]);

  useEffect(() => {
    void loadSettings(false);
  }, [loadSettings]);

  const handleSaveProfile = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSavingProfile(true);
    setSyncResult(null);
    try {
      const headers = await getTokenHeader();
      const resp = await fetch('/api/admin/telegram-bot-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(profile),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || (isAr ? 'فشل حفظ إعدادات البوت' : 'Bot ayarları kaydedilemedi'));
      }
      if (data.telegramBotProfile) {
        setProfile({ ...DEFAULT_PROFILE, ...data.telegramBotProfile });
      }
      if (data.telegramSync) {
        setSyncResult(data.telegramSync);
      }
      if (showToast) {
        showToast(
          data.message || (isAr ? 'تم حفظ وتحديث إعدادات البوت بنجاح' : 'Bot ayarları kaydedildi ve güncellendi'),
          data.telegramSync && !data.telegramSync.ok ? 'info' : 'success'
        );
      }
    } catch (err: any) {
      if (showToast) {
        showToast(err?.message || (isAr ? 'تعذر الحفظ' : 'Kaydedilemedi'), 'error');
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveAndTestConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    setTestingConnection(true);
    setConnectionFeedback(null);
    try {
      const headers = await getTokenHeader();
      const resp = await fetch('/api/admin/test-telegram-alert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          botToken: tokenInput.trim(),
          chatId: chatIdInput.trim(),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.success) {
        const msg = data?.error || (isAr ? 'تعذر الاتصال ببوت تيليجرام، تأكد من التوكن ورقم الحساب.' : 'Telegram bot bağlantısı başarısız.');
        setConnectionFeedback({ type: 'error', text: msg });
        if (showToast) showToast(msg, 'error');
        return;
      }

      setConfigured(true);
      if (data.telegramMaskedToken) {
        setMaskedToken(data.telegramMaskedToken);
        setTokenInput(data.telegramMaskedToken);
      }
      if (data.telegramBotUsername) {
        setBotUsername(data.telegramBotUsername);
      }
      const okMsg =
        data.message ||
        (isAr ? 'تم حفظ الاتصال وإرسال رسالة تجريبية إلى حسابك في تيليجرام بنجاح.' : 'Bağlantı kaydedildi ve test mesajı Telegram hesabınıza gönderildi.');
      setConnectionFeedback({ type: 'success', text: okMsg });
      if (showToast) showToast(okMsg, 'success');
    } catch (err: any) {
      const msg = err?.message || (isAr ? 'خطأ في الاتصال بالخادم' : 'Sunucu bağlantı hatası');
      setConnectionFeedback({ type: 'error', text: msg });
    } finally {
      setTestingConnection(false);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!broadcastMessage.trim()) return;
    setSendingBroadcast(true);
    try {
      const headers = await getTokenHeader();
      const resp = await fetch('/api/admin/telegram-broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          title: broadcastTitle.trim(),
          message: broadcastMessage.trim(),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || (isAr ? 'فشل إرسال الرسالة الجماعية' : 'Toplu mesaj gönderilemedi'));
      }
      setBroadcastTitle('');
      setBroadcastMessage('');
      if (showToast) {
        showToast(data.message || (isAr ? 'تم إرسال الرسالة بنجاح' : 'Mesaj başarıyla gönderildi'), 'success');
      }
    } catch (err: any) {
      if (showToast) showToast(err?.message || (isAr ? 'تعذر الإرسال' : 'Gönderilemedi'), 'error');
    } finally {
      setSendingBroadcast(false);
    }
  };

  const handleUpdateUserRole = async (chatId: string, newRole: string, userName?: string) => {
    setUpdatingRoleId(chatId);
    try {
      const headers = await getTokenHeader();
      const resp = await fetch('/api/admin/telegram-user-role', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({
          chatId,
          role: newRole,
          isStaffActive: newRole !== 'customer',
          name: userName,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || (isAr ? 'تعذر تحديث الصلاحية' : 'Yetki güncellenemedi'));
      }
      if (Array.isArray(data.telegramRegisteredUsers)) {
        setUsers(data.telegramRegisteredUsers);
      }
      if (showToast) {
        showToast(data.message || (isAr ? 'تم تحديث الصلاحية بنجاح' : 'Yetki güncellendi'), 'success');
      }
    } catch (err: any) {
      if (showToast) showToast(err?.message || (isAr ? 'تعذر التحديث' : 'Güncellenemedi'), 'error');
    } finally {
      setUpdatingRoleId(null);
    }
  };

  const handleAddStaffMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStaffChatId.trim()) return;
    setAddingStaff(true);
    try {
      await handleUpdateUserRole(newStaffChatId.trim(), newStaffRole, newStaffName.trim() || undefined);
      setNewStaffChatId('');
      setNewStaffName('');
    } finally {
      setAddingStaff(false);
    }
  };

  // Active preview values based on selected editing language
  const previewName = editLang === 'tr' ? (profile.botNameTr || profile.botName) : profile.botName;
  const previewShort = editLang === 'tr' ? (profile.shortDescriptionTr || profile.shortDescription) : profile.shortDescription;
  const previewDesc = editLang === 'tr' ? (profile.descriptionTr || profile.description) : profile.description;

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="h-7 w-64 bg-slate-100 rounded-lg animate-pulse" />
        <div className="h-4 w-96 bg-slate-100 rounded animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
          <div className="lg:col-span-7 space-y-4">
            <div className="h-11 bg-slate-100 rounded-xl animate-pulse" />
            <div className="h-11 bg-slate-100 rounded-xl animate-pulse" />
            <div className="h-32 bg-slate-100 rounded-xl animate-pulse" />
          </div>
          <div className="lg:col-span-5 h-72 bg-slate-100 rounded-2xl animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6" dir={isAr ? 'rtl' : 'ltr'}>
      {/* Top Workspace Header & Status Summary */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              {isAr ? 'إعدادات بوت تيليجرام' : 'Telegram Bot Ayarları'}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className={configured ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-semibold'}>
                {configured
                  ? isAr
                    ? 'متصل ونشط'
                    : 'Bağlı ve Aktif'
                  : isAr
                  ? 'غير مربوط بعد'
                  : 'Henüz Bağlı Değil'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums" dir="ltr">
                {botUsername ? `@${botUsername}` : isAr ? 'لم يتم تحديد اسم المستخدم' : 'Kullanıcı adı yok'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {isAr ? `${users.length} مستخدم مسجل` : `${users.length} kayıtlı kullanıcı`}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {botUsername && (
              <a
                href={`https://t.me/${encodeURIComponent(botUsername)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-2"
              >
                <i className="fab fa-telegram-plane text-sky-600" />
                <span>{isAr ? 'فتح البوت في تيليجرام' : 'Telegram\'da Aç'}</span>
              </a>
            )}
            <button
              type="button"
              disabled={refreshingLive || !configured}
              onClick={() => void loadSettings(true)}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-2"
            >
              <i className={`fas fa-sync-alt text-slate-500 ${refreshingLive ? 'fa-spin' : ''}`} />
              <span>{isAr ? 'سحب البيانات الحالية من تيليجرام' : 'Telegram\'dan Güncel Veriyi Çek'}</span>
            </button>
          </div>
        </div>

        {loadError && (
          <div className="mt-4 p-3.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-xs font-medium flex items-center justify-between gap-3">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void loadSettings(false)}
              className="px-3 py-1.5 rounded-lg bg-rose-700 text-white font-semibold whitespace-nowrap cursor-pointer"
            >
              {isAr ? 'إعادة المحاولة' : 'Tekrar Dene'}
            </button>
          </div>
        )}

        {/* Section Segmented Navigation */}
        <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveSection('identity')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeSection === 'identity'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
            }`}
          >
            {isAr ? 'الاسم والوصف والترحيب' : 'Ad, Açıklama ve Karşılama'}
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('connection')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeSection === 'connection'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
            }`}
          >
            {isAr ? 'الربط والتنبيهات وسلوك البوت' : 'Bağlantı, Bildirim ve Davranış'}
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('audience')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              activeSection === 'audience'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
            }`}
          >
            {isAr ? `العملاء والصلاحيات والعروض (${users.length})` : `Kullanıcılar, Yetkiler & Duyuru (${users.length})`}
          </button>
        </div>
      </div>

      {/* SECTION 1: IDENTITY (NAME, BIO, DESCRIPTION, WELCOME BANNER) */}
      {activeSection === 'identity' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleSaveProfile} className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {isAr ? 'هوية البوت الظاهرة في تيليجرام' : 'Telegram\'da Görünen Bot Kimliği'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isAr
                    ? 'أي تعديل هنا يُحفظ في خزنة الموقع ويُرسل مباشرة إلى تيليجرام.'
                    : 'Buradaki değişiklikler kasaya kaydedilir ve doğrudan Telegram\'a uygulanır.'}
                </p>
              </div>

              {/* Language Switcher for Arabic/Default vs Turkish */}
              <div className="inline-flex items-center p-1 rounded-xl bg-slate-100">
                <button
                  type="button"
                  onClick={() => setEditLang('ar')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    editLang === 'ar' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {isAr ? 'العربية / الافتراضي' : 'Arapça / Varsayılan'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditLang('tr')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    editLang === 'tr' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Türkçe
                </button>
              </div>
            </div>

            {/* Bot Name */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-800">
                  {editLang === 'ar'
                    ? isAr
                      ? 'اسم البوت الظاهر للعملاء (Bot Name)'
                      : 'Bot Adı (Arapça / Varsayılan)'
                    : isAr
                    ? 'اسم البوت بالتركية (Türkçe Bot Adı)'
                    : 'Bot Adı (Türkçe)'}
                </label>
                <span className="text-slate-400 font-mono tabular-nums">
                  {(editLang === 'ar' ? profile.botName : profile.botNameTr).length}/64
                </span>
              </div>
              <input
                type="text"
                maxLength={64}
                value={editLang === 'ar' ? profile.botName : profile.botNameTr}
                onChange={(e) =>
                  setProfile((prev) =>
                    editLang === 'ar' ? { ...prev, botName: e.target.value } : { ...prev, botNameTr: e.target.value }
                  )
                }
                placeholder={
                  editLang === 'ar'
                    ? 'مثال: ALAA REKLAM | مطبعة ووكالة علاء ريكلام'
                    : 'Örn: ALAA REKLAM | Dijital Baskı & Tabela'
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-slate-900 transition-colors"
              />
            </div>

            {/* Short Description (About) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-800">
                  {editLang === 'ar'
                    ? isAr
                      ? 'النبذة المختصرة في ملف البوت (About)'
                      : 'Profil Özeti — About (Arapça / Varsayılan)'
                    : isAr
                    ? 'النبذة المختصرة بالتركية (Türkçe About)'
                    : 'Profil Özeti — About (Türkçe)'}
                </label>
                <span className="text-slate-400 font-mono tabular-nums">
                  {(editLang === 'ar' ? profile.shortDescription : profile.shortDescriptionTr).length}/120
                </span>
              </div>
              <input
                type="text"
                maxLength={120}
                value={editLang === 'ar' ? profile.shortDescription : profile.shortDescriptionTr}
                onChange={(e) =>
                  setProfile((prev) =>
                    editLang === 'ar'
                      ? { ...prev, shortDescription: e.target.value }
                      : { ...prev, shortDescriptionTr: e.target.value }
                  )
                }
                placeholder={
                  editLang === 'ar'
                    ? 'وصف قصير يظهر في صفحة معلومات البوت وعند مشاركة رابطه...'
                    : 'Bot profil sayfasında ve paylaşım önizlemesinde görünen kısa özet...'
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-slate-900 transition-colors"
              />
            </div>

            {/* Full Description (Pre-Start Welcome Box) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-800">
                  {editLang === 'ar'
                    ? isAr
                      ? 'الوصف الكامل قبل الضغط على زر Start (Description)'
                      : 'Giriş Ekranı Açıklaması — Start Öncesi (Arapça / Varsayılan)'
                    : isAr
                    ? 'الوصف الكامل بالتركية (Türkçe Description)'
                    : 'Giriş Ekranı Açıklaması (Türkçe)'}
                </label>
                <span className="text-slate-400 font-mono tabular-nums">
                  {(editLang === 'ar' ? profile.description : profile.descriptionTr).length}/512
                </span>
              </div>
              <textarea
                rows={5}
                maxLength={512}
                value={editLang === 'ar' ? profile.description : profile.descriptionTr}
                onChange={(e) =>
                  setProfile((prev) =>
                    editLang === 'ar'
                      ? { ...prev, description: e.target.value }
                      : { ...prev, descriptionTr: e.target.value }
                  )
                }
                placeholder={
                  editLang === 'ar'
                    ? 'النص الترحيبي الذي يراه العميل الجديد في شاشة المحادثة قبل الضغط على Start...'
                    : 'Yeni müşterinin Start butonuna basmadan önce gördüğü açıklama...'
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 leading-relaxed focus:outline-none focus:border-slate-900 transition-colors"
              />
            </div>

            {/* Custom Welcome Note on /start */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between text-xs">
                <label className="font-semibold text-slate-800">
                  {isAr ? 'رسالة أو عرض ترحيبي أعلى القائمة الرئيسية (/start)' : 'Ana Menü (/start) Üst Duyuru / Kampanya Notu'}
                </label>
                <span className="text-slate-400 font-mono tabular-nums">{profile.customWelcomeNote.length}/300</span>
              </div>
              <input
                type="text"
                maxLength={300}
                value={profile.customWelcomeNote}
                onChange={(e) => setProfile((prev) => ({ ...prev, customWelcomeNote: e.target.value }))}
                placeholder={
                  isAr
                    ? 'اختياري — مثال: خصم 15% على مطبوعات الشركات والكروت هذا الأسبوع'
                    : 'İsteğe bağlı — Örn: Bu hafta kurumsal baskılarda %15 indirim'
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-slate-900 transition-colors"
              />
            </div>

            {/* Helpful note about Profile Picture */}
            <p className="text-xs text-slate-500 leading-relaxed">
              {isAr
                ? 'ملاحظة: الاسم والنبذة والوصف وقائمة الأوامر تتحدث مباشرة من هذه الصفحة. أما صورة البروفايل (الشعار) ومعرّف البوت (@username) فيتيحهما تيليجرام فقط عبر @BotFather باستخدام الأمر /setuserpic.'
                : 'Not: Bot adı, hakkında özeti, açıklama ve menü komutları buradan anında güncellenir. Profil fotoğrafı yalnızca Telegram @BotFather (/setuserpic) üzerinden değiştirilebilir.'}
            </p>

            {/* Sync Result Feedback */}
            {syncResult && (
              <div
                className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                  syncResult.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="font-semibold">
                  {syncResult.ok
                    ? isAr
                      ? 'تمت مزامنة الاسم والوصف والأوامر مع تيليجرام بالكامل.'
                      : 'Ad, açıklama ve komutlar Telegram ile tamamen senkronize edildi.'
                    : isAr
                    ? 'تم الحفظ في الموقع، مع تنبيهات من خادم تيليجرام:'
                    : 'Ayarlar siteye kaydedildi ancak Telegram şu uyarıları döndürdü:'}
                </div>
                {syncResult.warnings.length > 0 && (
                  <ul className="list-disc list-inside space-y-0.5 text-[11px] font-mono" dir="ltr">
                    {syncResult.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-2"
              >
                <i className={`fas ${savingProfile ? 'fa-spinner fa-spin' : 'fa-save'}`} />
                <span>{isAr ? 'حفظ وتحديث البوت في تيليجرام' : 'Kaydet ve Telegram Botunu Güncelle'}</span>
              </button>
            </div>
          </form>

          {/* Live Telegram Chat Preview */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span className="font-semibold text-slate-800">
                {isAr ? 'معاينة شكل البوت لدى العميل' : 'Müşteri Ekranı Önizlemesi'}
              </span>
              <span>{editLang === 'ar' ? 'AR' : 'TR'}</span>
            </div>

            <div className="rounded-2xl border border-slate-200 overflow-hidden bg-slate-50">
              {/* Mock Telegram Top Bar */}
              <div className="bg-white border-b border-slate-200 px-4 py-3 flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-slate-900 text-white flex items-center justify-center text-sm font-bold shrink-0">
                  AR
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {previewName || 'ALAA REKLAM'}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono truncate" dir="ltr">
                    {botUsername ? `@${botUsername}` : '@alaareklam_bot'} · bot
                  </div>
                </div>
              </div>

              {/* About Bio Box */}
              {previewShort && (
                <div className="px-4 py-2.5 bg-white/70 border-b border-slate-200/70">
                  <div className="text-[10px] font-semibold text-slate-400 mb-0.5">
                    {isAr ? 'النبذة (About)' : 'Hakkında (About)'}
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{previewShort}</p>
                </div>
              )}

              {/* Pre-Start Description Card */}
              <div className="p-4 space-y-3">
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                  <div className="text-xs font-bold text-slate-900">
                    {isAr ? 'ما الذي يمكن لهذا البوت فعله؟' : 'Bu bot neler yapabilir?'}
                  </div>
                  <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                    {previewDesc || (isAr ? 'اكتب وصف البوت في النموذج لتراه هنا...' : 'Önizleme için açıklama yazın...')}
                  </p>
                </div>

                {profile.customWelcomeNote && (
                  <div className="bg-white border border-slate-200 rounded-xl p-3 text-xs text-slate-800">
                    <div className="text-[10px] font-semibold text-slate-400 mb-1">
                      {isAr ? 'تنويه /start الترحيبي' : '/start Üst Duyurusu'}
                    </div>
                    <p className="font-semibold">{profile.customWelcomeNote}</p>
                  </div>
                )}

                <div className="pt-1">
                  <div className="w-full py-2.5 rounded-xl bg-sky-600 text-white text-center text-xs font-bold">
                    START
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: CONNECTION, TOKEN, CHAT ID & BEHAVIOR SETTINGS */}
      {activeSection === 'connection' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Credentials & Live Connection Test */}
          <form onSubmit={handleSaveAndTestConnection} className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="pb-4 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {isAr ? 'ربط حساب وتوكن البوت' : 'Bot Token ve Yönetici Bağlantısı'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {isAr
                  ? 'يُحفظ التوكن داخل خزنة السيرفر المحمية (settings/api_vault) ولا يُكشف للمتصفح.'
                  : 'Token yalnızca sunucu kasasında (settings/api_vault) güvenle saklanır.'}
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-800">
                {isAr ? 'رمز البوت (TELEGRAM_BOT_TOKEN)' : 'Bot Token (TELEGRAM_BOT_TOKEN)'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={tokenInput}
                onFocus={() => {
                  if (tokenInput.includes('•')) setTokenInput('');
                }}
                onBlur={() => {
                  if (!tokenInput.trim() && maskedToken) setTokenInput(maskedToken);
                }}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder={configured ? '•••••••••••••••••••• (محفوظ على السيرفر)' : '1234567890:AAF...'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-slate-900"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-800">
                {isAr ? 'معرّف حساب المدير (TELEGRAM_CHAT_ID)' : 'Yönetici Hesap ID (TELEGRAM_CHAT_ID)'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={chatIdInput}
                onChange={(e) => setChatIdInput(e.target.value)}
                placeholder="5452246348"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:border-slate-900"
              />
            </div>

            {connectionFeedback && (
              <div
                className={`p-3 rounded-xl border text-xs font-medium ${
                  connectionFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {connectionFeedback.text}
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={testingConnection}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-2"
              >
                <i className={`fas ${testingConnection ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`} />
                <span>{isAr ? 'حفظ واختبار الإرسال الآن' : 'Kaydet ve Test Mesajı Gönder'}</span>
              </button>
            </div>
          </form>

          {/* Operational Behavior Settings */}
          <form onSubmit={handleSaveProfile} className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="pb-4 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {isAr ? 'إعدادات التشغيل والرد الآلي' : 'Çalışma ve Otomatik Yanıt Ayarları'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {isAr
                  ? 'تحكم في تشغيل البوت للعملاء، إشعارات الطلبات، ولغة الرد.'
                  : 'Müşteri botu, sipariş bildirimleri ve varsayılan yanıt dilini yönetin.'}
              </p>
            </div>

            <div className="space-y-4">
              {/* Toggle: Customer Bot */}
              <div className="flex items-center justify-between gap-4 py-2 border-b border-slate-100">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {isAr ? 'تفعيل الرد التلقائي للعملاء عبر البوت' : 'Müşteri Otomatik Yanıt Botunu Etkinleştir'}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {isAr
                      ? 'الرد الفوري على استفسارات الكتالوج وتتبع الطلبات وطلبات الأسعار.'
                      : 'Katalog, sipariş takibi ve fiyat teklifi taleplerine otomatik yanıt verir.'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={profile.enableCustomerBot}
                  onClick={() => setProfile((prev) => ({ ...prev, enableCustomerBot: !prev.enableCustomerBot }))}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    profile.enableCustomerBot ? 'bg-slate-900' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      profile.enableCustomerBot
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

              {/* Toggle: Order Alerts */}
              <div className="flex items-center justify-between gap-4 py-2 border-b border-slate-100">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {isAr ? 'إرسال إشعارات الطلبات والتنبيهات للمدير' : 'Yeni Sipariş Bildirimlerini Yöneticiye Gönder'}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {isAr
                      ? 'إشعار فوري على تيليجرام عند وصول طلب جديد أو عرض سعر.'
                      : 'Yeni sipariş veya teklif talebi geldiğinde anında Telegram bildirimi gönderir.'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={profile.enableOrderAlerts}
                  onClick={() => setProfile((prev) => ({ ...prev, enableOrderAlerts: !prev.enableOrderAlerts }))}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    profile.enableOrderAlerts ? 'bg-slate-900' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      profile.enableOrderAlerts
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

              {/* Default Language */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-800">
                  {isAr ? 'لغة الترحيب الافتراضية' : 'Varsayılan Karşılama Dili'}
                </label>
                <select
                  value={profile.defaultLanguage}
                  onChange={(e) =>
                    setProfile((prev) => ({
                      ...prev,
                      defaultLanguage: e.target.value as TelegramBotProfile['defaultLanguage'],
                    }))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-slate-900"
                >
                  <option value="auto">{isAr ? 'تلقائي حسب لغة جهاز العميل (موصى به)' : 'Otomatik — Müşteri Cihaz Diline Göre'}</option>
                  <option value="ar">{isAr ? 'العربية' : 'Arapça (AR)'}</option>
                  <option value="tr">Türkçe (TR)</option>
                  <option value="en">English (EN)</option>
                </select>
              </div>

              {/* Storefront URL used inside Bot buttons */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-800">
                  {isAr ? 'رابط المتجر المستخدم في أزرار البوت' : 'Bot Butonlarında Kullanılan Mağaza Bağlantısı'}
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={profile.supportWebsite}
                  onChange={(e) => setProfile((prev) => ({ ...prev, supportWebsite: e.target.value }))}
                  placeholder="https://alaa-reklam.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-slate-900"
                />
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={savingProfile}
                className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-2"
              >
                <i className={`fas ${savingProfile ? 'fa-spinner fa-spin' : 'fa-check'}`} />
                <span>{isAr ? 'حفظ إعدادات التشغيل' : 'Çalışma Ayarlarını Kaydet'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* SECTION 3: AUDIENCE, STAFF PERMISSIONS & BROADCAST */}
      {activeSection === 'audience' && (
        <div className="space-y-6">
          {/* Broadcast Offer Form */}
          <form onSubmit={handleSendBroadcast} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {isAr ? 'إرسال عرض أو إشعار جماعي لعملاء البوت' : 'Bot Kullanıcılarına Toplu Duyuru / Kampanya Gönder'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {isAr
                  ? `سيتم الإرسال إلى ${users.length} حساب مسجل في البوت.`
                  : `Kayıtlı ${users.length} Telegram hesabına gönderilecektir.`}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-3 space-y-1.5">
                <label className="block text-xs font-semibold text-slate-800">
                  {isAr ? 'عنوان العرض (اختياري)' : 'Başlık (İsteğe bağlı)'}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={broadcastTitle}
                  onChange={(e) => setBroadcastTitle(e.target.value)}
                  placeholder={isAr ? 'عرض نهاية الأسبوع' : 'Hafta Sonu İndirimi'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-slate-900"
                />
              </div>
              <div className="md:col-span-7 space-y-1.5">
                <label className="block text-xs font-semibold text-slate-800">
                  {isAr ? 'نص الرسالة' : 'Mesaj Metni'}
                </label>
                <input
                  type="text"
                  maxLength={1500}
                  value={broadcastMessage}
                  onChange={(e) => setBroadcastMessage(e.target.value)}
                  placeholder={
                    isAr
                      ? 'مثال: خصم 20% على الكروت الشخصية واللوحات المضيئة عند الطلب اليوم!'
                      : 'Örn: Bugün verilen kartvizit ve tabela siparişlerinde %20 indirim!'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-slate-900"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={sendingBroadcast || !broadcastMessage.trim() || !configured}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  {sendingBroadcast ? (isAr ? 'جاري الإرسال...' : 'Gönderiliyor...') : isAr ? 'إرسال للجميع' : 'Herkese Gönder'}
                </button>
              </div>
            </div>
          </form>

          {/* Registered Users & Staff Permissions Table */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {isAr ? 'دليل العملاء وصلاحيات الموظفين في البوت' : 'Kayıtlı Kullanıcılar ve Personel Yetkileri'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isAr
                    ? 'يمكنك ترقية أي حساب موظف لمنحه لوحة التحكم داخل البوت، أو إضافة معرّف تيليجرام جديد مباشرة.'
                    : 'Personel hesaplarına bot yönetim yetkisi verebilir veya yeni bir Chat ID ekleyebilirsiniz.'}
                </p>
              </div>
            </div>

            {/* Quick Add Staff Chat ID */}
            <form onSubmit={handleAddStaffMember} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end pb-4 border-b border-slate-100">
              <div className="sm:col-span-3 space-y-1">
                <label className="block text-[11px] font-semibold text-slate-700">
                  {isAr ? 'معرّف تيليجرام (Chat ID)' : 'Telegram Chat ID'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={newStaffChatId}
                  onChange={(e) => setNewStaffChatId(e.target.value)}
                  placeholder="5452246348"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono tabular-nums text-slate-900 focus:outline-none focus:border-slate-900"
                />
              </div>
              <div className="sm:col-span-4 space-y-1">
                <label className="block text-[11px] font-semibold text-slate-700">
                  {isAr ? 'الاسم' : 'Ad Soyad'}
                </label>
                <input
                  type="text"
                  value={newStaffName}
                  onChange={(e) => setNewStaffName(e.target.value)}
                  placeholder={isAr ? 'اسم الموظف' : 'Personel Adı'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-slate-900"
                />
              </div>
              <div className="sm:col-span-3 space-y-1">
                <label className="block text-[11px] font-semibold text-slate-700">
                  {isAr ? 'الصلاحية' : 'Yetki'}
                </label>
                <select
                  value={newStaffRole}
                  onChange={(e) => setNewStaffRole(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-slate-900"
                >
                  {ROLE_OPTIONS.filter((r) => r.value !== 'customer').map((r) => (
                    <option key={r.value} value={r.value}>
                      {isAr ? r.ar : r.tr}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={addingStaff || !newStaffChatId.trim()}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isAr ? 'إضافة موظف' : 'Personel Ekle'}
                </button>
              </div>
            </form>

            {users.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500">
                {isAr
                  ? 'لا يوجد عملاء مسجلون في البوت بعد. بمجرد ضغط أي عميل على Start في البوت سيظهر هنا تلقائياً.'
                  : 'Henüz kayıtlı kullanıcı yok. Bir müşteri botta Start tuşuna bastığında burada görünür.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-start border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 px-3 font-semibold text-start">{isAr ? 'الاسم' : 'Ad'}</th>
                      <th className="py-2.5 px-3 font-semibold text-start">Chat ID</th>
                      <th className="py-2.5 px-3 font-semibold text-start">{isAr ? 'الهاتف / المعرّف' : 'Telefon / Kullanıcı'}</th>
                      <th className="py-2.5 px-3 font-semibold text-start">{isAr ? 'الصلاحية في البوت' : 'Bot Yetkisi'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => {
                      const isPrimaryAdmin = chatIdInput && u.chatId === chatIdInput.trim();
                      return (
                        <tr key={u.chatId} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-3 font-semibold text-slate-900">{u.name}</td>
                          <td className="py-3 px-3 font-mono tabular-nums text-slate-600" dir="ltr">
                            {u.chatId}
                          </td>
                          <td className="py-3 px-3 text-slate-600 font-mono tabular-nums" dir="ltr">
                            {[u.phone, u.username ? `@${u.username}` : ''].filter(Boolean).join(' · ') || '—'}
                          </td>
                          <td className="py-3 px-3">
                            {isPrimaryAdmin ? (
                              <span className="text-slate-900 font-semibold">
                                {isAr ? 'المدير العام الأساسي' : 'Ana Süper Yönetici'}
                              </span>
                            ) : (
                              <select
                                disabled={updatingRoleId === u.chatId}
                                value={u.isStaffActive ? u.role : 'customer'}
                                onChange={(e) => void handleUpdateUserRole(u.chatId, e.target.value, u.name)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 focus:outline-none focus:border-slate-900"
                              >
                                {ROLE_OPTIONS.map((r) => (
                                  <option key={r.value} value={r.value}>
                                    {isAr ? r.ar : r.tr}
                                  </option>
                                ))}
                              </select>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminTelegramSettings;
