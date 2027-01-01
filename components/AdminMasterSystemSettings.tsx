import React, { useState, useEffect } from 'react';
import { Lang, SiteConfig, MasterSystemSettings, SubSiteConnection, Order, Product, User, BankAccountConfig, WesternUnionConfig } from '../types';
import { requestConfirm } from '../utils/actionPopup';
import {
  getSiteConfigFromFirestore,
  listenToSiteConfig
} from '../firebaseService';
import {
  saveSiteConfigToFirestore,
  getSheetsAccessToken,
  syncOrdersToGoogleSheets,
  fetchDummyDataPreview,
  executeBatchedDummyDataPurge,
  downloadPurgeBackup,
  reauthenticateSuperAdmin,
  DummyDataPreviewResult,
  DummyDataPurgeResult
} from '../adminFirebaseService';
import { auth } from '../firebase';
import { getFreshAuthToken } from '../utils/authFetch';
import { downloadSuperAdminFirestoreBackup } from '../utils/firestoreBackupDownload';
import { playOrderAlertSound } from '../utils/sound';
import { downloadFile } from '../utils/downloadHelper';
import { exportMasterBusinessBackupToXlsxFile } from '../utils/excelProductSync';
import { CATEGORIES, CONTACT_INFO } from '../constants';
import { DEFAULT_COMMERCIAL_SETTINGS } from '../utils/commercialDefaults';
import { SubsiteSyncSettings } from './SubsiteSyncSettings';
import {
  DEFAULT_EMPTY_BANK_ACCOUNT,
  DEFAULT_PAYMENT_PUBLIC_CONFIG,
  DEFAULT_WESTERN_UNION_CONFIG,
  sanitizePublicSettings,
  validateTurkishIban,
} from '../utils/paymentSecurity';

import type { MasterSettingsSubTabId } from '../utils/adminSearchIndex';
import { escapeHtml } from '../utils/escapeHtml';
import { AdminMigrationReadiness } from './AdminMigrationReadiness';
import { formatDateLatin, formatDateTimeLatin, formatNumberLatin } from '../utils/localeFormat';
import { CACHE_KEYS, invalidateLocalCache } from '../utils/firestoreReadTracker';

interface AdminMasterSystemSettingsProps {
  lang: Lang;
  orders?: Order[];
  products?: Product[];
  users?: User[];
  currentUser?: User | null;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onRefreshData?: () => void;
  requestedSubTab?: MasterSettingsSubTabId | null;
  requestedSubTabTick?: number;
  requestedPurgeOpenTick?: number;
}

const DEFAULT_SYSTEM_SETTINGS: MasterSystemSettings = {
  siteNameAr: 'شركة علاء للطباعة والإعلان واللوحات',
  siteNameTr: 'Alaa Reklam ve Dijital Baskı Şirketi',
  siteSloganAr: 'مصنعك الإبداعي المباشر للطباعة الرقمية والأرمات في مرسين وتركيا',
  siteSloganTr: 'Mersin ve Tüm Türkiye İçin Doğrudan Baskı ve Tabela İmalatı',
  contactPhone: CONTACT_INFO.phone,
  contactWhatsapp: CONTACT_INFO.whatsapp,
  contactEmail: CONTACT_INFO.email,
  addressAr: CONTACT_INFO.address,
  addressTr: CONTACT_INFO.address,
  taxOffice: 'Mersin Uray Vergi Dairesi',
  taxNumber: '981722594325',
  legalName: 'ALAA REKLAM VE MATBAA SAN. TİC. LTD. ŞTİ.',
  currency: 'TRY',
  taxRatePercent: DEFAULT_COMMERCIAL_SETTINGS.kdvTaxPercent,
  flatShippingFee: DEFAULT_COMMERCIAL_SETTINGS.fixedShippingFee,
  freeShippingThreshold: DEFAULT_COMMERCIAL_SETTINGS.freeShippingThreshold,
  maintenanceMode: false,
  maintenanceMessageAr: 'الموقع قيد التحديث والصيانة الدورية لتحسين الخدمات. سنعود للعمل قريباً جداً!',
  maintenanceMessageTr: 'Sitemiz periyodik bakım ve iyileştirme nedeniyle geçici olarak kapalıdır. Kısa süre içinde döneceğiz!',
  subSites: [],
  saasSecretKey: '',
  webhookEndpoint: '/api/saas/webhook',
  autoSyncOrdersAcrossSites: true,
  autoSyncStockAcrossSites: true,
  googleSheets: {
    enabled: false,
    sheetId: '',
    autoSyncOnNewOrder: false,
    lastSyncTime: new Date().toISOString()
  },
  vapiVoice: {
    enabled: false,
    publicKey: (import.meta as any).env?.VITE_VAPI_PUBLIC_KEY || '',
    assistantId: (import.meta as any).env?.VITE_VAPI_ASSISTANT_ID || '',
    language: 'ar'
  },
  analytics: {
    gaMeasurementId: (import.meta as any).env?.VITE_GA_MEASUREMENT_ID || '',
    fbPixelId: (import.meta as any).env?.VITE_FB_PIXEL_ID || '',
    googleSiteVerification: (import.meta as any).env?.VITE_GOOGLE_SITE_VERIFICATION || ''
  },
  aiConfig: {
    enabled: true,
    assistantName: 'مستشار علاء الذكي',
    welcomeMessageAr: 'مرحباً بك! أنا مستشار علاء ريكلام الذكي، كيف أساعدك اليوم في مطبوعاتك؟',
    welcomeMessageTr: 'Merhaba! Alaa Reklam akıllı danışmanıyım, bugün baskı ve reklam ihtiyaçlarınızda nasıl yardımcı olabilirim?'
  },
  alertSettings: {
    soundEnabled: true,
    soundVolume: 0.8,
    emailAlertsEnabled: true,
    whatsappAlertsEnabled: false,
    pushAlertsEnabled: true
  },
  paymentGateways: {
    iyzico: {
      enabled: false,
      apiKey: '',
      baseUrl: 'https://sandbox-api.iyzipay.com',
      sandboxMode: true
    },
    stripe: {
      enabled: false,
      publishableKey: '',
      webhookSecret: '',
      testMode: true
    },
    paytr: {
      enabled: false,
      merchantId: '',
      merchantKey: '',
      merchantSalt: '',
      testMode: true
    },
    bankTransfer: {
      enabled: true,
      bankName: '',
      accountHolder: '',
      iban: '',
      notesAr: DEFAULT_PAYMENT_PUBLIC_CONFIG.bankTransfer.instructionsAr,
      notesTr: DEFAULT_PAYMENT_PUBLIC_CONFIG.bankTransfer.instructionsTr,
      bankAccounts: [
        { ...DEFAULT_EMPTY_BANK_ACCOUNT }
      ]
    },
    cashOnDelivery: {
      enabled: false,
      additionalFee: 50
    }
  },
  printerSettings: {
    thermalWidth: '80mm',
    autoPrintOnPosSale: true,
    autoPrintOnOrderReady: false,
    showQrCodeOnReceipt: true,
    showTaxDetailsOnReceipt: true,
    showDepositAndBalanceOnReceipt: true,
    receiptHeaderTitleAr: 'مطبعة ومصنع شركة العلاء للإعلان - مرسين',
    receiptHeaderTitleTr: 'ALAA REKLAM & MATBAA FABRİKASI - MERSİN',
    receiptFooterTextAr: 'شكراً لزيارتكم! البضاعة المطبوعة حسب الطلب لا ترجع وتستبدل في حال وجود عيب مصنعي خلال 3 أيام.',
    receiptFooterTextTr: 'Bizi tercih ettiğiniz için teşekkür ederiz! Özel baskılı ürünlerde iade yapılmaz.'
  },
  customApiKeys: []
};

export const AdminMasterSystemSettings: React.FC<AdminMasterSystemSettingsProps> = ({
  lang,
  orders = [],
  products = [],
  users = [],
  currentUser,
  showToast,
  onRefreshData,
  requestedSubTab,
  requestedSubTabTick,
  requestedPurgeOpenTick,
}) => {
  const isAr = lang === 'ar';

  const isSuperAdmin = currentUser?.role === 'super_admin' || 
    currentUser?.role === 'admin' || 
    Boolean(currentUser?.isAdmin);

  const isSuperAdminOnly = Boolean(
    currentUser &&
      (currentUser.role === 'super_admin' ||
        currentUser.email?.toLowerCase().trim() === 'fotoalaa21@gmail.com' ||
        (currentUser.isAdmin === true &&
          (!currentUser.role || currentUser.role === 'admin' || currentUser.role === 'super_admin')))
  );
  const [isDownloadingLiveFirestoreBackup, setIsDownloadingLiveFirestoreBackup] = useState(false);

  const handleDownloadLiveFirestoreBackup = async () => {
    if (!isSuperAdminOnly || isDownloadingLiveFirestoreBackup) return;
    setIsDownloadingLiveFirestoreBackup(true);
    try {
      const result = await downloadSuperAdminFirestoreBackup();
      showToast?.(
        isAr
          ? `تم تنزيل نسخة Firestore الاحتياطية (${result.documentsCount.toLocaleString('en-US')} مستند، ${result.subcollectionsCount.toLocaleString('en-US')} مجموعة فرعية، ${result.readsCount.toLocaleString('en-US')} قراءة) بدون أي مفاتيح سرية.`
          : `Firestore yedeği indirildi (${result.documentsCount.toLocaleString('en-US')} belge, ${result.subcollectionsCount.toLocaleString('en-US')} alt koleksiyon, ${result.readsCount.toLocaleString('en-US')} okuma).`,
        'success'
      );
    } catch (err: any) {
      showToast?.(
        isAr
          ? `تعذر تنزيل النسخة الاحتياطية: ${err?.message || 'خطأ غير متوقع'}`
          : `Yedek indirilemedi: ${err?.message || 'Beklenmeyen hata'}`,
        'error'
      );
    } finally {
      setIsDownloadingLiveFirestoreBackup(false);
    }
  };

  const [activeSubTab, setActiveSubTab] = useState<MasterSettingsSubTabId>(requestedSubTab || 'general');

  useEffect(() => {
    if (requestedSubTab) {
      setActiveSubTab(requestedSubTab);
    }
  }, [requestedSubTab, requestedSubTabTick]);

  const handleTestPrintReceipt = () => {
    const printWidth = settings.printerSettings?.thermalWidth || '80mm';
    const headerTitle = escapeHtml(
      isAr 
        ? (settings.printerSettings?.receiptHeaderTitleAr || 'مطبعة ومصنع شركة العلاء للإعلان - مرسين') 
        : (settings.printerSettings?.receiptHeaderTitleTr || 'ALAA REKLAM & MATBAA FABRİKASI - MERSİN')
    );
    const footerText = escapeHtml(
      isAr 
        ? (settings.printerSettings?.receiptFooterTextAr || 'شكراً لزيارتكم! البضاعة المطبوعة حسب الطلب لا ترجع وتستبدل في حال وجود عيب مصنعي خلال 3 أيام.') 
        : (settings.printerSettings?.receiptFooterTextTr || 'Bizi tercih ettiğiniz için teşekkür ederiz!')
    );
    const safeContactWhatsapp = escapeHtml(settings.contactWhatsapp || '0536 061 8314');

    const htmlContent = `
      <!DOCTYPE html>
      <html dir="${isAr ? 'rtl' : 'ltr'}">
      <head>
        <meta charset="utf-8">
        <title>اختبار إيصال الطابعة - Alaa Reklam</title>
        <style>
          @page { margin: 0; size: ${printWidth === '80mm' ? '80mm auto' : printWidth === '58mm' ? '58mm auto' : 'A4'}; }
          body {
            font-family: 'Cairo', system-ui, sans-serif;
            width: ${printWidth === '80mm' ? '72mm' : printWidth === '58mm' ? '48mm' : '100%'};
            margin: 0 auto;
            padding: 8px;
            font-size: 11px;
            color: #000;
          }
          .text-center { text-align: center; }
          .font-bold { font-weight: bold; }
          .border-b { border-bottom: 1px dashed #000; padding-bottom: 4px; margin-bottom: 4px; }
          .flex-between { display: flex; justify-content: space-between; margin: 2px 0; }
        </style>
      </head>
      <body>
        <div class="text-center border-b">
          <h2 style="margin: 0; font-size: 13px;">${headerTitle}</h2>
          <p style="margin: 2px 0; font-size: 9px;">هاتف / واتساب: ${safeContactWhatsapp}</p>
          <p style="margin: 2px 0; font-size: 9px;">العنوان: مرسين - طوروسلار - توركمان كوي</p>
        </div>
        <div class="border-b">
          <div class="flex-between"><span>رقم الفاتورة/الطلب:</span><span class="font-bold">#TEST-9812</span></div>
          <div class="flex-between"><span>التاريخ والوقت:</span><span>${escapeHtml(formatDateTimeLatin(new Date(), lang))}</span></div>
          <div class="flex-between"><span>العميل:</span><span class="font-bold">تجربة ورشة الطباعة</span></div>
        </div>
        <div class="border-b">
          <div class="flex-between font-bold"><span>الصنف</span><span>المبلغ</span></div>
          <div class="flex-between"><span>1x أرمة مضيئة لكزس (120x80)</span><span>1,200 TL</span></div>
          <div class="flex-between"><span>1x طباعة كروت فيزيت يوفي</span><span>300 TL</span></div>
        </div>
        <div class="border-b">
          <div class="flex-between"><span>الإجمالي:</span><span class="font-bold">1,500 TL</span></div>
          <div class="flex-between"><span>العربون المدفوع (كاش/IBAN):</span><span class="font-bold">500 TL</span></div>
          <div class="flex-between font-bold" style="font-size: 12px; color: #000;"><span>المتبقي عند التسليم:</span><span>1,000 TL</span></div>
        </div>
        <div class="text-center" style="font-size: 9px; margin-top: 8px;">
          <p>${footerText}</p>
          <p class="font-bold">*** تجربة طباعة ناجحة 🖨️ ***</p>
        </div>
      </body>
      </html>
    `;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    iframe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(htmlContent);
      doc.close();
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } finally {
          setTimeout(() => {
            if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
          }, 1500);
        }
      }, 150);
    } else if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };
  const [settings, setSettings] = useState<MasterSystemSettings>(DEFAULT_SYSTEM_SETTINGS);
  const [loading, setLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isSyncingSheets, setIsSyncingSheets] = useState<boolean>(false);
  const [isExportingBackup, setIsExportingBackup] = useState<boolean>(false);

  // 📋 Error Log State (Fetched from /api/admin/observability)
  const [errorLogEntries, setErrorLogEntries] = useState<Array<{
    timestamp: string;
    requestId: string;
    method: string;
    route: string;
    status: number;
    durationMs: number;
    message?: string;
    source?: 'server' | 'firebase_admin' | 'firebase_client' | 'client';
    code?: string;
    operation?: string;
    severity?: 'warn' | 'error' | 'critical';
  }>>([]);
  const [errorLogSummary, setErrorLogSummary] = useState<{
    total5xx: number;
    totalFirebaseErrors: number;
    clientErrorReports: number;
    totalRequests: number;
  }>({ total5xx: 0, totalFirebaseErrors: 0, clientErrorReports: 0, totalRequests: 0 });
  const [errorSourceFilter, setErrorSourceFilter] = useState<'all' | 'server' | 'firebase' | 'client'>('all');
  const [isLoadingErrorLog, setIsLoadingErrorLog] = useState<boolean>(false);
  const [telegramAlertConfigured, setTelegramAlertConfigured] = useState<boolean>(false);
  const [isTestingTelegramAlert, setIsTestingTelegramAlert] = useState<boolean>(false);
  const [telegramBotTokenInput, setTelegramBotTokenInput] = useState<string>('');
  const [telegramMaskedSaved, setTelegramMaskedSaved] = useState<string>('');
  const [telegramBotUsername, setTelegramBotUsername] = useState<string>('');
  const [telegramChatIdInput, setTelegramChatIdInput] = useState<string>('5452246348');
  const [telegramChatIdDirty, setTelegramChatIdDirty] = useState<boolean>(false);
  const [showTelegramBotProfileEditor, setShowTelegramBotProfileEditor] = useState<boolean>(false);
  const [showTelegramUsersManager, setShowTelegramUsersManager] = useState<boolean>(true);
  const [isSavingTelegramBotProfile, setIsSavingTelegramBotProfile] = useState<boolean>(false);
  const [isUpdatingTelegramUserRole, setIsUpdatingTelegramUserRole] = useState<boolean>(false);
  const [telegramRegisteredUsers, setTelegramRegisteredUsers] = useState<
    Array<{
      chatId: string;
      name: string;
      username: string;
      phone: string;
      lang: string;
      role: string;
      isStaffActive: boolean;
      firstSeenAt: string;
      lastActiveAt: string;
    }>
  >([]);
  const [newTgUserChatId, setNewTgUserChatId] = useState<string>('');
  const [newTgUserName, setNewTgUserName] = useState<string>('');
  const [newTgUserPhone, setNewTgUserPhone] = useState<string>('');
  const [newTgUserRole, setNewTgUserRole] = useState<string>('sales');
  const [tgBroadcastTitle, setTgBroadcastTitle] = useState<string>('');
  const [tgBroadcastMessage, setTgBroadcastMessage] = useState<string>('');
  const [isSendingTgBroadcast, setIsSendingTgBroadcast] = useState<boolean>(false);
  const [telegramBotProfile, setTelegramBotProfile] = useState<{
    botName: string;
    shortDescription: string;
    description: string;
    customWelcomeNote: string;
  }>({
    botName: 'ALAA REKLAM | مطبعة ووكالة علاء ريكلام',
    shortDescription:
      'ALAA REKLAM | مطبعة ووكالة علاء ريكلام — طباعة رقمية وأوفست، لوحات إعلانية، عروض أسعار وتتبع الطلبات | Baskı & Tabela',
    description:
      '🖨️ ALAA REKLAM | مطبعة ووكالة علاء ريكلام\nالمنصة الرسمية للطباعة الرقمية، اللوحات الإعلانية، وخدمات الشركات في تركيا.\n\n✅ تصفح الكتالوج والأسعار المحدثة مباشرة من المتجر\n✅ طلب عرض سعر فوري للمقاسات والكميات الخاصة\n✅ تتبع حالة الطلبات ومراحل الطباعة والشحن لحظة بلحظة\n✅ يدعم العربية والتركية والإنكليزية (AR / TR / EN)\n\n🇹🇷 ALAA REKLAM Resmi Telegram Platformu — Başlamak için START butonuna tıklayın.',
    customWelcomeNote: '',
  });

  const fetchAdminErrorLog = async () => {
    setIsLoadingErrorLog(true);
    try {
      const token = await getFreshAuthToken();
      if (!token) return;
      const res = await fetch('/api/admin/observability', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const metrics = data?.metrics;
        const isCfg = Boolean(data?.telegramConfigured);
        setTelegramAlertConfigured(isCfg);
        if (typeof data?.telegramBotUsername === 'string') {
          setTelegramBotUsername(data.telegramBotUsername);
        }
        if (typeof data?.telegramMaskedToken === 'string' && data.telegramMaskedToken) {
          setTelegramMaskedSaved(data.telegramMaskedToken);
          setTelegramBotTokenInput((prev) => prev || data.telegramMaskedToken);
        }
        if (typeof data?.telegramChatId === 'string' && data.telegramChatId) {
          setTelegramChatIdInput(data.telegramChatId);
          setTelegramChatIdDirty(false);
        }
        if (data?.telegramBotProfile && typeof data.telegramBotProfile === 'object') {
          setTelegramBotProfile((prev) => ({
            botName: data.telegramBotProfile.botName || prev.botName,
            shortDescription: data.telegramBotProfile.shortDescription || prev.shortDescription,
            description: data.telegramBotProfile.description || prev.description,
            customWelcomeNote: data.telegramBotProfile.customWelcomeNote ?? prev.customWelcomeNote,
          }));
        }
        if (Array.isArray(data?.telegramRegisteredUsers)) {
          setTelegramRegisteredUsers(data.telegramRegisteredUsers);
        }
        setErrorLogEntries(Array.isArray(metrics?.recentServerErrors) ? metrics.recentServerErrors : []);
        setErrorLogSummary({
          total5xx: Number(metrics?.api?.total5xx) || 0,
          totalFirebaseErrors: Number(metrics?.api?.totalFirebaseErrors) || 0,
          clientErrorReports: Number(metrics?.api?.clientErrorReports) || 0,
          totalRequests: Number(metrics?.api?.totalRequests) || 0,
        });
      }
    } catch (err) {
      console.error('Failed to fetch error log:', err);
    } finally {
      setIsLoadingErrorLog(false);
    }
  };

  useEffect(() => {
    if (activeSubTab === 'errors') {
      void fetchAdminErrorLog();
    }
  }, [activeSubTab]);

  const handleSendTelegramBroadcast = async () => {
    if (!tgBroadcastMessage.trim()) {
      showToast?.(isAr ? 'يرجى كتابة نص العرض أو الخصم أولاً' : 'Lütfen kampanya mesajını yazın', 'error');
      return;
    }
    setIsSendingTgBroadcast(true);
    try {
      const token = await getFreshAuthToken();
      if (!token) return;
      const res = await fetch('/api/admin/telegram-broadcast', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: tgBroadcastTitle.trim() || undefined,
          message: tgBroadcastMessage.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        setTgBroadcastTitle('');
        setTgBroadcastMessage('');
        showToast?.(
          data.message || (isAr ? 'تم إرسال العرض الجماعي لجميع عملاء البوت بنجاح 🚀' : 'Kampanya mesajı tüm müşterilere gönderildi 🚀'),
          'success'
        );
      } else {
        showToast?.(data?.error || (isAr ? 'تعذر إرسال العرض الجماعي' : 'Mesaj gönderilemedi'), 'error');
      }
    } catch {
      showToast?.(isAr ? 'تعذر الاتصال بالسيرفر' : 'Sunucu bağlantı hatası', 'error');
    } finally {
      setIsSendingTgBroadcast(false);
    }
  };

  const handleUpdateTelegramUserRole = async (params: {
    chatId: string;
    role: string;
    isStaffActive: boolean;
    name?: string;
    phone?: string;
  }) => {
    setIsUpdatingTelegramUserRole(true);
    try {
      const token = await getFreshAuthToken();
      if (!token) return;
      const res = await fetch('/api/admin/telegram-user-role', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(params),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        if (Array.isArray(data.telegramRegisteredUsers)) {
          setTelegramRegisteredUsers(data.telegramRegisteredUsers);
        }
        showToast?.(data.message || (isAr ? 'تم تحديث صلاحية المستخدم بنجاح ✅' : 'Kullanıcı yetkisi güncellendi ✅'), 'success');
      } else {
        showToast?.(data?.error || (isAr ? 'تعذر تحديث صلاحية المستخدم' : 'Yetki güncellenemedi'), 'error');
      }
    } catch {
      showToast?.(isAr ? 'تعذر الاتصال بالسيرفر' : 'Sunucu bağlantı hatası', 'error');
    } finally {
      setIsUpdatingTelegramUserRole(false);
    }
  };

  const handleSaveTelegramBotProfile = async () => {
    setIsSavingTelegramBotProfile(true);
    try {
      const token = await getFreshAuthToken();
      if (!token) return;
      const res = await fetch('/api/admin/telegram-bot-settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(telegramBotProfile),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        showToast?.(
          data?.message || (isAr ? 'تم حفظ وتحديث معلومات وهوية البوت في تيليجرام فوراً ✅' : 'Bot kimliği ve ayarları güncellendi ✅'),
          'success'
        );
      } else {
        showToast?.(data?.error || (isAr ? 'تعذر حفظ إعدادات البوت' : 'Bot ayarları kaydedilemedi'), 'error');
      }
    } catch {
      showToast?.(isAr ? 'تعذر الاتصال بالسيرفر لتحديث البوت' : 'Sunucu bağlantı hatası', 'error');
    } finally {
      setIsSavingTelegramBotProfile(false);
    }
  };

  const handleTestTelegramAlert = async () => {
    setIsTestingTelegramAlert(true);
    try {
      const token = await getFreshAuthToken();
      if (!token) {
        showToast?.(isAr ? 'يرجى تسجيل الدخول كمدير عام أولاً.' : 'Lütfen önce Süper Yönetici olarak giriş yapın.', 'error');
        return;
      }
      const cleanTokenToSend =
        telegramBotTokenInput.trim() &&
        !telegramBotTokenInput.includes('•') &&
        !telegramBotTokenInput.includes('*')
          ? telegramBotTokenInput.trim()
          : undefined;
      const res = await fetch('/api/admin/test-telegram-alert', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          botToken: cleanTokenToSend,
          chatId: telegramChatIdInput.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        setTelegramAlertConfigured(true);
        setTelegramChatIdDirty(false);
        const masked =
          typeof data?.telegramMaskedToken === 'string' && data.telegramMaskedToken
            ? data.telegramMaskedToken
            : cleanTokenToSend && cleanTokenToSend.length > 6
            ? `••••••••••••••••••••${cleanTokenToSend.slice(-4)}`
            : telegramMaskedSaved || '••••••••••••••••••••';
        setTelegramMaskedSaved(masked);
        setTelegramBotTokenInput(masked);
        void fetchVaultStatus();
        showToast?.(data?.message || (isAr ? 'تم إرسال رسالة التحقق إلى تيليجرام بنجاح ✅' : 'Telegram test bildirimi gönderildi ✅'), 'success');
      } else {
        showToast?.(
          data?.error || (isAr ? 'يرجى لصق كود البوت (Token) ورقم حسابك (Chat ID) ثم المحاولة مجدداً' : 'Lütfen Bot Token ve Chat ID girip tekrar deneyin'),
          'error'
        );
      }
    } catch {
      showToast?.(isAr ? 'تعذر الاتصال بخدمة تيليجرام حالياً' : 'Telegram servisine bağlanılamadı', 'error');
    } finally {
      setIsTestingTelegramAlert(false);
    }
  };

  const handleClearAdminErrorLog = async () => {
    try {
      const token = await getFreshAuthToken();
      if (!token) return;
      const res = await fetch('/api/admin/observability/clear-errors', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setErrorLogEntries([]);
        showToast?.(isAr ? 'تم مسح سجل الأخطاء بنجاح ✅' : 'Hata günlüğü temizlendi ✅', 'success');
      }
    } catch (err) {
      console.error('Failed to clear error log:', err);
    }
  };

  // 🛡️ SUPER ADMIN ONLY: Dummy Test Data Purge State
  const [showPurgeDummyModal, setShowPurgeDummyModal] = useState<boolean>(false);
  const [dummyPreview, setDummyPreview] = useState<DummyDataPreviewResult | null>(null);
  const [isLoadingDummyPreview, setIsLoadingDummyPreview] = useState<boolean>(false);
  const [isPurgingDummyData, setIsPurgingDummyData] = useState<boolean>(false);
  const [dummyConfirmationWord, setDummyConfirmationWord] = useState<string>('');
  const [dummyPurgeReport, setDummyPurgeReport] = useState<DummyDataPurgeResult | null>(null);
  const [purgeError, setPurgeError] = useState<string | null>(null);
  const [purgeSelection, setPurgeSelection] = useState({
    deleteProducts: true,
    deleteOrders: true,
    deleteFinancials: true,
    deletePromotions: true,
    deleteNotifications: true,
    deleteCommunications: true,
    deleteReviewsAndCarts: true,
    deleteLogsAndStats: true,
    resetCounters: true,
    deleteDummyCustomers: true,
    deleteCoupons: false,
    deleteBundles: false,
    deletePortfolio: false,
  });
  const [adminPasswordConfirm, setAdminPasswordConfirm] = useState<string>('');

  type PurgeSelectionKey = keyof typeof purgeSelection;

  const togglePurgeOption = (key: PurgeSelectionKey) => {
    setPurgeSelection((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const applyRecommendedPurgeSelection = () => {
    setPurgeSelection({
      deleteProducts: true,
      deleteOrders: true,
      deleteFinancials: true,
      deletePromotions: true,
      deleteNotifications: true,
      deleteCommunications: true,
      deleteReviewsAndCarts: true,
      deleteLogsAndStats: true,
      resetCounters: true,
      deleteDummyCustomers: true,
      deleteCoupons: false,
      deleteBundles: false,
      deletePortfolio: false,
    });
  };

  const applySelectAllPurgeSelection = () => {
    setPurgeSelection({
      deleteProducts: true,
      deleteOrders: true,
      deleteFinancials: true,
      deletePromotions: true,
      deleteNotifications: true,
      deleteCommunications: true,
      deleteReviewsAndCarts: true,
      deleteLogsAndStats: true,
      resetCounters: true,
      deleteDummyCustomers: true,
      deleteCoupons: true,
      deleteBundles: true,
      deletePortfolio: true,
    });
  };

  const applyClearAllPurgeSelection = () => {
    setPurgeSelection({
      deleteProducts: false,
      deleteOrders: false,
      deleteFinancials: false,
      deletePromotions: false,
      deleteNotifications: false,
      deleteCommunications: false,
      deleteReviewsAndCarts: false,
      deleteLogsAndStats: false,
      resetCounters: false,
      deleteDummyCustomers: false,
      deleteCoupons: false,
      deleteBundles: false,
      deletePortfolio: false,
    });
  };

  const selectedPurgeGroupsCount = Object.values(purgeSelection).filter(Boolean).length;

  const handleOpenPurgeModal = async () => {
    setShowPurgeDummyModal(true);
    setIsLoadingDummyPreview(true);
    setDummyConfirmationWord('');
    setDummyPurgeReport(null);
    setPurgeError(null);
    applyRecommendedPurgeSelection();
    setAdminPasswordConfirm('');
    try {
      const data = await fetchDummyDataPreview();
      setDummyPreview(data);
    } catch (err: any) {
      console.error("Failed to load dummy data counts:", err);
      setPurgeError(err.message || (isAr ? 'فشل جلب أعداد المستندات من الخادم' : 'Sunucudan belge sayıları alınamadı'));
    } finally {
      setIsLoadingDummyPreview(false);
    }
  };

  useEffect(() => {
    if (requestedPurgeOpenTick && requestedPurgeOpenTick > 0 && isSuperAdmin) {
      setActiveSubTab('backup');
      handleOpenPurgeModal();
    }
  }, [requestedPurgeOpenTick, isSuperAdmin]);

  const handleExecutePurgeDummyData = async () => {
    const cleanWord = dummyConfirmationWord.trim();
    if (cleanWord !== 'حذف' && cleanWord !== 'تصفير') return;
    if (selectedPurgeGroupsCount === 0) {
      setPurgeError(isAr ? 'يرجى تحديد مجموعة واحدة على الأقل قبل تنفيذ الحذف.' : 'Lütfen en az bir grup seçin.');
      return;
    }
    setIsPurgingDummyData(true);
    setPurgeError(null);
    try {
      // 1. Re-authenticate active Super Admin (Email/Password or Google OAuth)
      await reauthenticateSuperAdmin(adminPasswordConfirm);

      // 2. Automatic backup download before purging
      if (showToast) {
        showToast(
          isAr 
            ? '💾 جاري تنزيل نسخة احتياطية كاملة JSON تلقائياً قبل المسح...' 
            : '💾 Silme öncesi tam JSON yedeği otomatik indiriliyor...', 
          'info'
        );
      }
      try {
        await downloadPurgeBackup();
      } catch (backupErr) {
        console.warn('Backup auto-download warning:', backupErr);
      }

      // 3. Execute batched purge strictly for checked groups
      const res = await executeBatchedDummyDataPurge(cleanWord, purgeSelection);
      setDummyPurgeReport(res);
      if (showToast) {
        showToast(
          isAr 
            ? `✅ تم مسح ${res.totalDeleted} مستند من المجموعات المحددة بنجاح!` 
            : `✅ Seçili gruplardan ${res.totalDeleted} kayıt başarıyla temizlendi!`, 
          'success'
        );
      }
      onRefreshData?.();
    } catch (err: any) {
      console.error("Purge execution error:", err);
      setPurgeError(err.message || (isAr ? 'حدث خطأ أثناء تنفيذ عملية المسح' : 'Temizleme sırasında hata oluştu'));
    } finally {
      setIsPurgingDummyData(false);
    }
  };

  // Sub-site Modal Form State
  const [isAddSubSiteOpen, setIsAddSubSiteOpen] = useState<boolean>(false);
  const [showSubsiteSyncModal, setShowSubsiteSyncModal] = useState<boolean>(false);
  const [newSubSite, setNewSubSite] = useState<Partial<SubSiteConnection>>({
    name: '',
    url: '',
    type: 'sub_store',
    apiKey: 'sec_' + Math.random().toString(36).substring(2, 10),
    status: 'active',
    syncProducts: true,
    syncOrders: true,
    syncPricing: true,
    notes: ''
  });

  // Load configuration from Firestore (sanitized public config) and vault status from server
  const [bankAccounts, setBankAccounts] = useState<BankAccountConfig[]>([{ ...DEFAULT_EMPTY_BANK_ACCOUNT }]);
  const [westernUnion, setWesternUnion] = useState<WesternUnionConfig>({ ...DEFAULT_WESTERN_UNION_CONFIG });
  const [activeProvider, setActiveProvider] = useState<'none' | 'iyzico' | 'paytr' | 'stripe'>('none');
  const [providerReady, setProviderReady] = useState<boolean>(false);
  const [providerMode, setProviderMode] = useState<'sandbox' | 'live'>('sandbox');
  const [ibanErrors, setIbanErrors] = useState<Record<string, string>>({});

  // Server-only API Vault inputs (never persisted to public Firestore or localStorage)
  const [vaultInputs, setVaultInputs] = useState<{
    iyzicoApiKey: string;
    iyzicoSecretKey: string;
    iyzicoBaseUrl: string;
    paytrMerchantId: string;
    paytrMerchantKey: string;
    paytrMerchantSalt: string;
    stripeSecretKey: string;
    stripeWebhookSecret: string;
    stripePublishableKey: string;
    geminiApiKey: string;
    googleMapsServerKey: string;
    resendApiKey: string;
    saasSecretKey: string;
    cloudinaryCloudName: string;
    cloudinaryApiKey: string;
    cloudinaryApiSecret: string;
    whatsappBusinessToken: string;
    exchangeRateApiKey: string;
    sheetsWebhookSecret: string;
    telegramBotToken: string;
    telegramChatId: string;
  }>({
    iyzicoApiKey: '',
    iyzicoSecretKey: '',
    iyzicoBaseUrl: 'https://sandbox-api.iyzipay.com',
    paytrMerchantId: '',
    paytrMerchantKey: '',
    paytrMerchantSalt: '',
    stripeSecretKey: '',
    stripeWebhookSecret: '',
    stripePublishableKey: '',
    geminiApiKey: '',
    googleMapsServerKey: '',
    resendApiKey: '',
    saasSecretKey: '',
    cloudinaryCloudName: '',
    cloudinaryApiKey: '',
    cloudinaryApiSecret: '',
    whatsappBusinessToken: '',
    exchangeRateApiKey: '',
    sheetsWebhookSecret: '',
    telegramBotToken: '',
    telegramChatId: '',
  });

  const [vaultStatus, setVaultStatus] = useState<Record<string, { configured: boolean; masked: string; rotatedAt?: string | null; ageDays?: number | null; needsRotation?: boolean }>>({});
  const [rotationSummary, setRotationSummary] = useState<{ thresholdDays: number; lastUpdated: string | null; oldestKeyDays: number; needsRotationCount: number; needsRotationKeys: string[] } | null>(null);
  const [isSavingVault, setIsSavingVault] = useState<boolean>(false);
  const [isTestingProvider, setIsTestingProvider] = useState<boolean>(false);
  const [isScrubbingPublicConfig, setIsScrubbingPublicConfig] = useState<boolean>(false);
  const [scrubReport, setScrubReport] = useState<string[] | null>(null);

  const fetchVaultStatus = async () => {
    try {
      const token = await getFreshAuthToken();
      if (!token) return;
      const resp = await fetch('/api/admin/api-vault-status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data?.status) {
          setVaultStatus(data.status);
        }
        if (data?.rotationSummary) {
          setRotationSummary(data.rotationSummary);
        }
      }
    } catch (_) {}
  };

  useEffect(() => {
    let unsubscribe: () => void;
    try {
      unsubscribe = listenToSiteConfig((siteConf) => {
        if (siteConf) {
          const pub = siteConf.paymentPublic || (siteConf.systemSettings as any)?.paymentPublic || DEFAULT_PAYMENT_PUBLIC_CONFIG;
          const loadedAccounts = Array.isArray(pub?.bankTransfer?.accounts) && pub.bankTransfer.accounts.length > 0
            ? pub.bankTransfer.accounts
            : [{ ...DEFAULT_EMPTY_BANK_ACCOUNT }];
          setBankAccounts(loadedAccounts);
          setWesternUnion({
            ...DEFAULT_WESTERN_UNION_CONFIG,
            ...(pub?.westernUnion || {}),
          });
          setActiveProvider(pub?.activeProvider || 'none');
          setProviderReady(Boolean(pub?.providerReady));
          setProviderMode(pub?.providerMode || 'sandbox');

          if (siteConf.systemSettings) {
            setSettings(prev => ({
              ...DEFAULT_SYSTEM_SETTINGS,
              ...siteConf.systemSettings,
              paymentGateways: {
                ...DEFAULT_SYSTEM_SETTINGS.paymentGateways,
                ...(siteConf.systemSettings.paymentGateways || {}),
                cashOnDelivery: pub?.cashOnDelivery || siteConf.systemSettings.paymentGateways?.cashOnDelivery || DEFAULT_PAYMENT_PUBLIC_CONFIG.cashOnDelivery,
              },
              subSites: siteConf.systemSettings.subSites || []
            }));
          }
        }
        setLoading(false);
      });
    } catch (e) {
      setLoading(false);
    }
    void fetchVaultStatus();
    const unsubAuth = auth.onAuthStateChanged((user) => {
      if (user) {
        void fetchVaultStatus();
      }
    });
    return () => {
      if (unsubscribe) unsubscribe();
      unsubAuth();
    };
  }, []);

  // Validate all enabled bank accounts before saving public settings
  const handleSaveAllSettings = async () => {
    const newErrors: Record<string, string> = {};
    const validatedAccounts: BankAccountConfig[] = bankAccounts.map((acc, idx) => {
      const isEnabled = Boolean(acc.enabled);
      const trimmedIban = String(acc.iban || '').trim();
      if (isEnabled || trimmedIban.length > 0) {
        const check = validateTurkishIban(trimmedIban);
        if (!check.valid) {
          newErrors[acc.id || String(idx)] = isAr ? (check.reasonAr || 'رقم الآيبان غير صالح') : (check.reasonTr || 'Geçersiz IBAN');
        }
        if (isEnabled && (!String(acc.bankName || '').trim() || !String(acc.accountHolder || '').trim())) {
          newErrors[acc.id || String(idx)] = isAr
            ? 'يرجى إدخال اسم البنك واسم صاحب الحساب للحساب المفعل.'
            : 'Aktif hesap için banka adı ve hesap sahibi zorunludur.';
        }
        return {
          ...acc,
          iban: check.valid ? check.formatted : trimmedIban,
          sortOrder: typeof acc.sortOrder === 'number' ? acc.sortOrder : idx + 1,
        };
      }
      return {
        ...acc,
        enabled: false,
        isActive: false,
        sortOrder: typeof acc.sortOrder === 'number' ? acc.sortOrder : idx + 1,
      };
    });

    setIbanErrors(newErrors);
    if (Object.keys(newErrors).length > 0) {
      if (showToast) {
        showToast(
          isAr
            ? '❌ يوجد خطأ في رقم الآيبان (IBAN) أو بيانات الحساب البنكي. يرجى تصحيحه قبل الحفظ.'
            : '❌ IBAN numarası veya banka hesap bilgilerinde hata var. Lütfen düzeltin.',
          'error'
        );
      }
      return;
    }

    setIsSaving(true);
    try {
      const currentConfig = await getSiteConfigFromFirestore();
      const rawToSanitize = {
        ...settings,
        paymentPublic: {
          bankTransfer: {
            enabled: settings.paymentGateways.bankTransfer.enabled,
            accounts: validatedAccounts,
            instructionsAr: settings.paymentGateways.bankTransfer.notesAr || DEFAULT_PAYMENT_PUBLIC_CONFIG.bankTransfer.instructionsAr,
            instructionsTr: settings.paymentGateways.bankTransfer.notesTr || DEFAULT_PAYMENT_PUBLIC_CONFIG.bankTransfer.instructionsTr,
          },
          westernUnion,
          cashOnDelivery: settings.paymentGateways.cashOnDelivery,
          activeProvider,
          providerReady: activeProvider === 'none' ? false : providerReady,
          providerMode,
        },
      };

      const sanitizedSystem = sanitizePublicSettings(rawToSanitize);

      const updatedConfig: SiteConfig = {
        ...currentConfig,
        paymentPublic: sanitizedSystem.paymentPublic,
        systemSettings: sanitizedSystem,
        lastUpdated: new Date().toISOString()
      };

      await saveSiteConfigToFirestore(updatedConfig);
      setBankAccounts(sanitizedSystem.paymentPublic.bankTransfer.accounts);

      let vaultSyncResult: { saved: boolean; savedKeysCount: number } = { saved: false, savedKeysCount: 0 };
      if (isSuperAdmin) {
        vaultSyncResult = await savePendingVaultSecrets({ silentIfEmpty: true });
      }

      window.dispatchEvent(new CustomEvent('alaa-system-settings-updated', { detail: sanitizedSystem }));

      if (showToast) {
        showToast(
          vaultSyncResult.saved && vaultSyncResult.savedKeysCount > 0
            ? (isAr
                ? `تم حفظ الإعدادات العامة و(${vaultSyncResult.savedKeysCount}) من مفاتيح الـ API في خزنة Firestore (settings/api_vault) بنجاح! 💾🔒`
                : `Genel ayarlar ve ${vaultSyncResult.savedKeysCount} API anahtarı Firestore kasasına kaydedildi! 💾🔒`)
            : (isAr
                ? 'تم حفظ ومزامنة الإعدادات العامة والحسابات البنكية بأمان تام! 💾'
                : 'Genel ayarlar ve banka hesapları güvenle kaydedildi! 💾'),
          'success'
        );
      }
      if (onRefreshData) onRefreshData();
    } catch (err: any) {
      console.error("Error saving master settings:", err);
      if (showToast) {
        showToast(
          err?.message || (isAr ? 'حدث خطأ أثناء حفظ الإعدادات' : 'Ayarlar kaydedilirken hata oluştu'),
          'error'
        );
      }
    } finally {
      setIsSaving(false);
    }
  };

  // Shared helper: persist pasted API Vault / Payment / Telegram secrets to Firestore (settings/api_vault)
  const savePendingVaultSecrets = async (options?: { silentIfEmpty?: boolean }): Promise<{ saved: boolean; savedKeysCount: number }> => {
    const silentIfEmpty = Boolean(options?.silentIfEmpty);

    const cleanTab5TgToken =
      vaultInputs.telegramBotToken.trim() &&
      !vaultInputs.telegramBotToken.includes('•') &&
      !vaultInputs.telegramBotToken.includes('*')
        ? vaultInputs.telegramBotToken.trim()
        : '';
    const cleanErrorsTgToken =
      telegramBotTokenInput.trim() &&
      !telegramBotTokenInput.includes('•') &&
      !telegramBotTokenInput.includes('*')
        ? telegramBotTokenInput.trim()
        : '';
    const resolvedTelegramToken = cleanTab5TgToken || cleanErrorsTgToken;

    const cleanTab5TgChatId =
      vaultInputs.telegramChatId.trim() &&
      !vaultInputs.telegramChatId.includes('•') &&
      !vaultInputs.telegramChatId.includes('*')
        ? vaultInputs.telegramChatId.trim()
        : '';
    const cleanErrorsTgChatId =
      telegramChatIdDirty &&
      telegramChatIdInput.trim() &&
      !telegramChatIdInput.includes('•') &&
      !telegramChatIdInput.includes('*')
        ? telegramChatIdInput.trim()
        : '';
    const resolvedTelegramChatId = cleanTab5TgChatId || cleanErrorsTgChatId;

    const pendingSecretFields = [
      vaultInputs.iyzicoApiKey.trim(),
      vaultInputs.iyzicoSecretKey.trim(),
      vaultInputs.paytrMerchantId.trim(),
      vaultInputs.paytrMerchantKey.trim(),
      vaultInputs.paytrMerchantSalt.trim(),
      vaultInputs.stripeSecretKey.trim(),
      vaultInputs.stripeWebhookSecret.trim(),
      vaultInputs.stripePublishableKey.trim(),
      vaultInputs.geminiApiKey.trim(),
      vaultInputs.googleMapsServerKey.trim(),
      vaultInputs.resendApiKey.trim(),
      vaultInputs.saasSecretKey.trim(),
      vaultInputs.cloudinaryCloudName.trim(),
      vaultInputs.cloudinaryApiKey.trim(),
      vaultInputs.cloudinaryApiSecret.trim(),
      vaultInputs.whatsappBusinessToken.trim(),
      vaultInputs.exchangeRateApiKey.trim(),
      vaultInputs.sheetsWebhookSecret.trim(),
      resolvedTelegramToken,
      resolvedTelegramChatId,
    ].filter(Boolean);

    if (silentIfEmpty && pendingSecretFields.length === 0) {
      return { saved: false, savedKeysCount: 0 };
    }

    const token = await getFreshAuthToken();
    if (!token) {
      throw new Error(isAr ? 'يرجى تسجيل الدخول كمدير عام (Super Admin).' : 'Lütfen Süper Yönetici olarak giriş yapın.');
    }

    const payload: Record<string, any> = {
      activeProvider,
      mode: providerMode,
      iyzico: {
        ...(vaultInputs.iyzicoApiKey.trim() ? { apiKey: vaultInputs.iyzicoApiKey.trim() } : {}),
        ...(vaultInputs.iyzicoSecretKey.trim() ? { secretKey: vaultInputs.iyzicoSecretKey.trim() } : {}),
        baseUrl: vaultInputs.iyzicoBaseUrl.trim() || (providerMode === 'live' ? 'https://api.iyzipay.com' : 'https://sandbox-api.iyzipay.com'),
      },
      paytr: {
        ...(vaultInputs.paytrMerchantId.trim() ? { merchantId: vaultInputs.paytrMerchantId.trim() } : {}),
        ...(vaultInputs.paytrMerchantKey.trim() ? { merchantKey: vaultInputs.paytrMerchantKey.trim() } : {}),
        ...(vaultInputs.paytrMerchantSalt.trim() ? { merchantSalt: vaultInputs.paytrMerchantSalt.trim() } : {}),
      },
      stripe: {
        ...(vaultInputs.stripeSecretKey.trim() ? { secretKey: vaultInputs.stripeSecretKey.trim() } : {}),
        ...(vaultInputs.stripeWebhookSecret.trim() ? { webhookSecret: vaultInputs.stripeWebhookSecret.trim() } : {}),
        ...(vaultInputs.stripePublishableKey.trim() ? { publishableKey: vaultInputs.stripePublishableKey.trim() } : {}),
      },
      ...(vaultInputs.geminiApiKey.trim() ? { gemini: { apiKey: vaultInputs.geminiApiKey.trim(), enabled: true } } : {}),
      ...(vaultInputs.googleMapsServerKey.trim() ? { googleMaps: { apiKey: vaultInputs.googleMapsServerKey.trim(), enabled: true } } : {}),
      ...(vaultInputs.resendApiKey.trim() ? { resend: { apiKey: vaultInputs.resendApiKey.trim(), enabled: true } } : {}),
      ...(vaultInputs.saasSecretKey.trim() ? { saasMaster: { secretKey: vaultInputs.saasSecretKey.trim(), enabled: true } } : {}),
      ...(resolvedTelegramToken || resolvedTelegramChatId
        ? {
            telegram: {
              ...(resolvedTelegramToken ? { botToken: resolvedTelegramToken } : {}),
              ...(resolvedTelegramChatId ? { chatId: resolvedTelegramChatId } : {}),
            },
          }
        : {}),
      ...(vaultInputs.cloudinaryCloudName.trim() || vaultInputs.cloudinaryApiKey.trim() || vaultInputs.cloudinaryApiSecret.trim()
        ? {
            cloudinary: {
              ...(vaultInputs.cloudinaryCloudName.trim() ? { cloudName: vaultInputs.cloudinaryCloudName.trim() } : {}),
              ...(vaultInputs.cloudinaryApiKey.trim() ? { apiKey: vaultInputs.cloudinaryApiKey.trim() } : {}),
              ...(vaultInputs.cloudinaryApiSecret.trim() ? { apiSecret: vaultInputs.cloudinaryApiSecret.trim() } : {}),
            },
          }
        : {}),
      ...(vaultInputs.whatsappBusinessToken.trim() ? { whatsapp: { token: vaultInputs.whatsappBusinessToken.trim() } } : {}),
      ...(vaultInputs.exchangeRateApiKey.trim() ? { exchangeRate: { apiKey: vaultInputs.exchangeRateApiKey.trim() } } : {}),
      ...(vaultInputs.sheetsWebhookSecret.trim() ? { sheetsWebhook: { secret: vaultInputs.sheetsWebhookSecret.trim() } } : {}),
    };

    const resp = await fetch('/api/admin/save-api-vault', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.success) {
      throw new Error(data.error || 'Failed to save API vault');
    }

    // Clear sensitive inputs from browser memory immediately after confirmed Firestore vault storage
    setVaultInputs(prev => ({
      ...prev,
      iyzicoApiKey: '',
      iyzicoSecretKey: '',
      paytrMerchantKey: '',
      paytrMerchantSalt: '',
      stripeSecretKey: '',
      stripeWebhookSecret: '',
      geminiApiKey: '',
      googleMapsServerKey: '',
      resendApiKey: '',
      saasSecretKey: '',
      cloudinaryCloudName: '',
      cloudinaryApiKey: '',
      cloudinaryApiSecret: '',
      whatsappBusinessToken: '',
      exchangeRateApiKey: '',
      sheetsWebhookSecret: '',
      telegramBotToken: '',
      telegramChatId: '',
    }));

    if (resolvedTelegramToken) {
      const masked = `••••••••••••••••••••${resolvedTelegramToken.slice(-4)}`;
      setTelegramAlertConfigured(true);
      setTelegramMaskedSaved(masked);
      setTelegramBotTokenInput(masked);
    }
    if (resolvedTelegramChatId) {
      setTelegramChatIdInput(resolvedTelegramChatId);
      setTelegramChatIdDirty(false);
    }

    await fetchVaultStatus();
    const savedCount = typeof data.savedCount === 'number' ? data.savedCount : pendingSecretFields.length;
    return { saved: true, savedKeysCount: savedCount };
  };

  // Save Secrets Strictly to Server API Vault (POST /api/admin/save-api-vault)
  const handleSaveVaultSecretsToServer = async () => {
    setIsSavingVault(true);
    try {
      const res = await savePendingVaultSecrets({ silentIfEmpty: false });
      if (showToast) {
        showToast(
          res.savedKeysCount > 0
            ? (isAr
                ? `🔒 تم حفظ (${res.savedKeysCount}) مفتاح في خزنة Firestore (settings/api_vault) بنجاح!`
                : `🔒 ${res.savedKeysCount} gizli anahtar Firestore kasasına (settings/api_vault) başarıyla kaydedildi!`)
            : (isAr
                ? '🔒 تم تحديث إعدادات المزوّد في الخادم بنجاح!'
                : '🔒 Sağlayıcı ayarları sunucuya başarıyla kaydedildi!'),
          'success'
        );
      }
    } catch (err: any) {
      if (showToast) {
        showToast(err.message || (isAr ? 'فشل حفظ المفاتيح السرية' : 'Anahtarlar kaydedilemedi'), 'error');
      }
    } finally {
      setIsSavingVault(false);
    }
  };

  // Test Active Payment Provider Connection (POST /api/admin/test-payment-provider)
  const handleTestPaymentProvider = async () => {
    setIsTestingProvider(true);
    try {
      const token = await getFreshAuthToken();
      const resp = await fetch('/api/admin/test-payment-provider', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ provider: activeProvider, mode: providerMode }),
      });
      const data = await resp.json();
      if (resp.ok && data.ok) {
        setProviderReady(true);
        if (showToast) {
          showToast(isAr ? data.messageAr : data.messageTr, 'success');
        }
      } else {
        setProviderReady(false);
        if (showToast) {
          showToast(
            (isAr ? data.messageAr : data.messageTr) || data.error || (isAr ? 'فشل اختبار الاتصال بالمزوّد' : 'Bağlantı testi başarısız'),
            'error'
          );
        }
      }
    } catch (err: any) {
      setProviderReady(false);
      if (showToast) {
        showToast(err.message || (isAr ? 'تعذر الاتصال بالخادم' : 'Sunucuya bağlanılamadı'), 'error');
      }
    } finally {
      setIsTestingProvider(false);
    }
  };

  // Scrub Public Config of Any Legacy Secrets (POST /api/admin/scrub-public-config)
  const handleScrubPublicConfig = async () => {
    setIsScrubbingPublicConfig(true);
    setScrubReport(null);
    try {
      const token = await getFreshAuthToken();
      const resp = await fetch('/api/admin/scrub-public-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to scrub public config');
      }
      setScrubReport(Array.isArray(data.cleanedPaths) ? data.cleanedPaths : []);
      if (showToast) {
        showToast(
          isAr
            ? `🧹 تم فحص وتنظيف الوثائق العامة بنجاح (${(data.cleanedPaths || []).length} مسار تم تطهيره).`
            : `🧹 Genel yapılandırma belgeleri temizlendi (${(data.cleanedPaths || []).length} alan).`,
          'success'
        );
      }
    } catch (err: any) {
      if (showToast) {
        showToast(err.message || (isAr ? 'فشل تنظيف الإعدادات العامة' : 'Temizleme başarısız'), 'error');
      }
    } finally {
      setIsScrubbingPublicConfig(false);
    }
  };

  // Test Sound
  const handleTestSound = () => {
    try {
      playOrderAlertSound();
      if (showToast) {
        showToast(isAr ? 'تم تشغيل صوت التنبيه بنجاح 🔔' : 'Bildirim sesi başarıyla çalındı 🔔', 'info');
      }
    } catch (e) {
      console.warn("Could not play sound:", e);
    }
  };

  // Google Sheets Instant Sync
  const handleTriggerSheetsSync = async () => {
    setIsSyncingSheets(true);
    try {
      const now = new Date().toISOString();
      setSettings(prev => ({
        ...prev,
        googleSheets: {
          ...prev.googleSheets,
          lastSyncTime: now
        }
      }));

      const spreadsheetId = settings.googleSheets?.sheetId?.trim() || "1LLil3iz6Mp6OSA3dpEpbPAGtuUK4134BnLQ9MbfJbTQ";
      const token = getSheetsAccessToken();
      if (token && spreadsheetId && orders.length > 0) {
        await syncOrdersToGoogleSheets(spreadsheetId, orders, token);
      }

      if (showToast) {
        showToast(
          isAr
            ? `تمت مزامنة ${orders.length} طلب بالاسم الكامل وتنسيق العنوان الموحد مع جدول Google Sheets بنجاح! 📊`
            : `${orders.length} sipariş ad soyad ve adres hiyerarşisiyle Google E-Tablolar ile senkronize edildi! 📊`,
          'success'
        );
      }
    } catch (err: any) {
      console.warn("Sheets sync warning:", err);
      if (showToast) {
        showToast(isAr ? 'تم تحديث توقيت المزامنة، يرجى التحقق من إذن Google Sheets' : 'Senkronizasyon güncellendi', 'info');
      }
    } finally {
      setIsSyncingSheets(false);
    }
  };

  // ============================================================================
  // 🛡️ ZERO-QUOTA BACKUP, RESTORE, ARCHIVE & MIGRATION READINESS HUB STATE
  // ============================================================================
  interface SavedBackupItem {
    id: string;
    fileName: string;
    scope: 'full' | 'settings' | 'structure';
    labelAr: string;
    createdAt: string;
    createdBy: string;
    trigger: 'manual' | 'auto_daily' | 'pre_restore';
    sizeBytes: number;
    firestoreReadsUsed: number;
    counts: {
      products: number;
      categories: number;
      curatedBundles: number;
      portfolio: number;
      storeReviews: number;
      partners: number;
      orders: number;
      users: number;
      coupons: number;
      employees: number;
      hasSiteConfig: boolean;
      hasCommercialSettings: boolean;
    };
  }

  interface MigrationServiceItem {
    id: string;
    name: string;
    status: string;
    currentTarget: string;
    includedInBackup: boolean;
    migrationActionAr: string;
  }

  const [savedBackups, setSavedBackups] = useState<SavedBackupItem[]>([]);
  const [latestBackupAt, setLatestBackupAt] = useState<string | null>(null);
  const [totalBackupsSizeBytes, setTotalBackupsSizeBytes] = useState<number>(0);
  const [migrationServices, setMigrationServices] = useState<MigrationServiceItem[]>([]);
  const [isLoadingBackupsHub, setIsLoadingBackupsHub] = useState<boolean>(false);
  const [activeExportScope, setActiveExportScope] = useState<'full' | 'settings' | 'structure' | null>(null);
  const [includeExcelOnFullExport, setIncludeExcelOnFullExport] = useState<boolean>(false);
  const [pendingRestoreBundle, setPendingRestoreBundle] = useState<any | null>(null);
  const [pendingRestoreFileName, setPendingRestoreFileName] = useState<string>('');
  const [syncRestoreToFirestore, setSyncRestoreToFirestore] = useState<boolean>(true);
  const [isRestoringBackup, setIsRestoringBackup] = useState<boolean>(false);
  const [deletingBackupId, setDeletingBackupId] = useState<string | null>(null);
  const [downloadingBackupId, setDownloadingBackupId] = useState<string | null>(null);

  // 🔐 One-Time Supplier Costs Migration State (POST /api/admin/migrate-supplier-costs)
  interface SupplierCostsMigrationResult {
    migratedCount: number;
    skippedCount: number;
    totalProducts: number;
    totalConsolidatedCount?: number;
    documentSizeBytes: number;
    maxDocSizeBytes?: number;
    maxAllowedBytes?: number;
    sharded?: boolean;
    shardCount?: number;
    shardIds?: string[];
    migratedAt?: string;
  }
  const [isMigratingSupplierCosts, setIsMigratingSupplierCosts] = useState<boolean>(false);
  const [supplierCostsMigrationResult, setSupplierCostsMigrationResult] = useState<SupplierCostsMigrationResult | null>(null);
  const [supplierCostsMigrationError, setSupplierCostsMigrationError] = useState<{ message: string; isQuota: boolean } | null>(null);

  const handleMigrateSupplierCosts = async () => {
    if (isMigratingSupplierCosts) return;
    setIsMigratingSupplierCosts(true);
    setSupplierCostsMigrationError(null);
    setSupplierCostsMigrationResult(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        const msg = isAr ? 'يرجى تسجيل الدخول بحساب المدير العام (super_admin) أولاً.' : 'Lütfen önce süper yönetici hesabıyla giriş yapın.';
        setSupplierCostsMigrationError({ message: msg, isQuota: false });
        showToast?.(msg, 'error');
        return;
      }

      const resp = await fetch('/api/admin/migrate-supplier-costs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await resp.json().catch(() => ({}));

      if (!resp.ok || !data?.success) {
        const isQuota = resp.status === 429 || Boolean(data?.quotaExhausted);
        const errMsg = isQuota
          ? (isAr
              ? 'تعذّر الترحيل لأن حصة قاعدة البيانات اليومية منتهية (RESOURCE_EXHAUSTED). يرجى إعادة المحاولة بعد تجدد الحصة.'
              : 'Veritabanı günlük kotası dolduğu için aktarım başarısız oldu (RESOURCE_EXHAUSTED).')
          : (data?.error || (isAr ? 'تعذّر تنفيذ ترحيل تكاليف الموردين.' : 'Tedarikçi maliyeti aktarımı başarısız oldu.'));
        setSupplierCostsMigrationError({ message: errMsg, isQuota });
        showToast?.(errMsg, 'error');
        return;
      }

      invalidateLocalCache(CACHE_KEYS.SUPPLIER_COSTS);
      const result: SupplierCostsMigrationResult = {
        migratedCount: Number(data.migratedCount) || 0,
        skippedCount: Number(data.skippedCount) || 0,
        totalProducts: Number(data.totalProducts) || 0,
        totalConsolidatedCount: Number(data.totalConsolidatedCount) || Number(data.migratedCount) || 0,
        documentSizeBytes: Number(data.documentSizeBytes) || 0,
        maxDocSizeBytes: Number(data.maxDocSizeBytes) || Number(data.documentSizeBytes) || 0,
        maxAllowedBytes: Number(data.maxAllowedBytes) || 800 * 1024,
        sharded: Boolean(data.sharded),
        shardCount: Number(data.shardCount) || 1,
        shardIds: Array.isArray(data.shardIds) ? data.shardIds : ['supplierCosts'],
        migratedAt: data.migratedAt,
      };
      setSupplierCostsMigrationResult(result);
      showToast?.(
        isAr
          ? `تم ترحيل تكاليف ${formatNumberLatin(result.migratedCount)} منتج بنجاح (${formatNumberLatin(result.documentSizeBytes)} B) ✓`
          : `${formatNumberLatin(result.migratedCount)} ürünün tedarikçi maliyeti aktarıldı (${formatNumberLatin(result.documentSizeBytes)} B) ✓`,
        'success'
      );
    } catch (err: any) {
      const errText = String(err?.message || err || '');
      const isQuota = errText.toLowerCase().includes('quota') || errText.toLowerCase().includes('resource-exhausted');
      const msg = isQuota
        ? (isAr
            ? 'تعذّر الترحيل لأن حصة قاعدة البيانات اليومية منتهية (RESOURCE_EXHAUSTED).'
            : 'Veritabanı günlük kotası dolduğu için aktarım başarısız oldu.')
        : (isAr ? 'حدث خطأ في الاتصال أثناء ترحيل تكاليف الموردين.' : 'Aktarım sırasında bağlantı hatası oluştu.');
      setSupplierCostsMigrationError({ message: msg, isQuota });
      showToast?.(msg, 'error');
    } finally {
      setIsMigratingSupplierCosts(false);
    }
  };

  const formatByteSize = (bytes: number): string => {
    if (!bytes || bytes <= 0) return '0 KB';
    if (bytes < 1024) return `${formatNumberLatin(bytes)} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    return `${(kb / 1024).toFixed(2)} MB`;
  };

  const fetchBackupHubStatus = async () => {
    setIsLoadingBackupsHub(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const resp = await fetch('/api/admin/backups', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data.backups)) {
          setSavedBackups(data.backups);
        }
        setLatestBackupAt(data.latestBackupAt || null);
        setTotalBackupsSizeBytes(Number(data.totalSizeBytes) || 0);
        if (Array.isArray(data.migrationReadiness?.services)) {
          setMigrationServices(data.migrationReadiness.services);
        }
      }
    } catch (_) {
    } finally {
      setIsLoadingBackupsHub(false);
    }
  };

  useEffect(() => {
    if (activeSubTab === 'backup' || activeSubTab === 'migration') {
      void fetchBackupHubStatus();
    }
  }, [activeSubTab]);

  // Zero-Firestore-Read Export Engine ('full' | 'settings' | 'structure')
  const handleCreateAndDownloadZeroReadBackup = async (scope: 'full' | 'settings' | 'structure') => {
    setIsExportingBackup(true);
    setActiveExportScope(scope);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        showToast?.(isAr ? 'يرجى تسجيل الدخول أولاً' : 'Lütfen önce giriş yapın', 'error');
        return;
      }

      let parsedLocalCoupons: any[] = [];
      try {
        const rawCoupons = localStorage.getItem('alaa_coupons_cache');
        if (rawCoupons) parsedLocalCoupons = JSON.parse(rawCoupons);
      } catch (_) {}

      const clientDataPayload = {
        products,
        orders,
        users,
        coupons: parsedLocalCoupons,
        employees: users.filter((u: any) => u && u.role && u.role !== 'customer'),
        systemSettings: settings
      };

      const resp = await fetch('/api/admin/backups/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          scope,
          clientData: clientDataPayload
        })
      });

      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || 'فشل إنشاء النسخة الاحتياطية');
      }

      if (Array.isArray(data.backups)) {
        setSavedBackups(data.backups);
        setLatestBackupAt(data.backups[0]?.createdAt || new Date().toISOString());
        setTotalBackupsSizeBytes(data.backups.reduce((acc: number, b: any) => acc + (b.sizeBytes || 0), 0));
      }

      const fileName = data.meta?.fileName || `Alaa_Reklam_${scope}_${new Date().toISOString().split('T')[0]}.json`;
      const blob = new Blob([JSON.stringify(data.bundle, null, 2)], { type: 'application/json' });
      downloadFile(blob, fileName);

      if (scope === 'full' && includeExcelOnFullExport) {
        exportMasterBusinessBackupToXlsxFile(
          products,
          orders,
          users,
          [],
          CATEGORIES,
          `Alaa_Business_Master_${new Date().toISOString().split('T')[0]}.xlsx`
        );
      }

      const labelToastMap: Record<'full' | 'settings' | 'structure', string> = {
        full: isAr ? 'تم حفظ وتنزيل النسخة الاحتياطية الشاملة باستهلاك 0 قراءة Firestore! 🛡️' : 'Tam yedek indirildi (0 okuma)! 🛡️',
        settings: isAr ? 'تم تصدير وحفظ إعدادات المشروع والواجهة بنجاح! ⚙️' : 'Proje ayarları dışa aktarıldı! ⚙️',
        structure: isAr ? 'تم تصدير هيكل المتجر الجاهز للنقل إلى أي استضافة! 🚀' : 'Mağaza yapısı dışa aktarıldı! 🚀'
      };
      showToast?.(labelToastMap[scope], 'success');
    } catch (e: any) {
      console.error("Zero-read backup export error:", e);
      showToast?.(e?.message || (isAr ? 'فشل تصدير النسخة الاحتياطية' : 'Yedekleme dışa aktarılamadı'), 'error');
    } finally {
      setIsExportingBackup(false);
      setActiveExportScope(null);
    }
  };

  const handleExportFullBackup = async () => {
    await handleCreateAndDownloadZeroReadBackup('full');
  };

  const handleDownloadArchivedBackup = async (item: SavedBackupItem) => {
    setDownloadingBackupId(item.id);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const resp = await fetch(`/api/admin/backups/${encodeURIComponent(item.id)}/download`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await resp.json();
      if (!resp.ok || !data?.bundle) {
        throw new Error(data?.error || 'تعذر تحميل النسخة');
      }
      const blob = new Blob([JSON.stringify(data.bundle, null, 2)], { type: 'application/json' });
      downloadFile(blob, item.fileName || `${item.id}.json`);
      showToast?.(isAr ? 'تم تنزيل النسخة الاحتياطية بنجاح' : 'Yedek indirildi', 'success');
    } catch (e: any) {
      showToast?.(e?.message || (isAr ? 'تعذر تنزيل النسخة' : 'İndirme başarısız'), 'error');
    } finally {
      setDownloadingBackupId(null);
    }
  };

  const handleDeleteArchivedBackup = async (item: SavedBackupItem) => {
    if (!(await requestConfirm(isAr ? `هل أنت متأكد من حذف النسخة الاحتياطية (${item.fileName})؟` : 'Bu yedeği silmek istediğinize emin misiniz?'))) {
      return;
    }
    setDeletingBackupId(item.id);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const resp = await fetch(`/api/admin/backups/${encodeURIComponent(item.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || 'تعذر الحذف');
      }
      if (Array.isArray(data.backups)) {
        setSavedBackups(data.backups);
        setLatestBackupAt(data.backups[0]?.createdAt || null);
        setTotalBackupsSizeBytes(data.backups.reduce((acc: number, b: any) => acc + (b.sizeBytes || 0), 0));
      }
      showToast?.(isAr ? 'تم حذف النسخة من الأرشيف' : 'Yedek silindi', 'info');
    } catch (e: any) {
      showToast?.(e?.message || (isAr ? 'تعذر حذف النسخة' : 'Silme başarısız'), 'error');
    } finally {
      setDeletingBackupId(null);
    }
  };

  const handleBackupFileSelectedForImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || '{}'));
        if (!parsed || typeof parsed !== 'object') {
          throw new Error('Invalid JSON');
        }
        setPendingRestoreBundle(parsed);
        setPendingRestoreFileName(file.name);
        showToast?.(
          isAr ? 'تم فحص ملف النسخة الاحتياطية بنجاح — راجع المعاينة قبل الاستعادة' : 'Yedek dosyası doğrulandı',
          'info'
        );
      } catch (_) {
        showToast?.(
          isAr ? 'ملف JSON غير صالح. يرجى اختيار ملف نسخة احتياطية صحيح.' : 'Geçersiz JSON yedek dosyası.',
          'error'
        );
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleStageArchivedBackupForRestore = async (item: SavedBackupItem) => {
    setDownloadingBackupId(item.id);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const resp = await fetch(`/api/admin/backups/${encodeURIComponent(item.id)}/download`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await resp.json();
      if (!resp.ok || !data?.bundle) {
        throw new Error(data?.error || 'تعذر قراءة النسخة');
      }
      setPendingRestoreBundle(data.bundle);
      setPendingRestoreFileName(item.fileName);
    } catch (e: any) {
      showToast?.(e?.message || 'تعذر تجهيز النسخة للاستعادة', 'error');
    } finally {
      setDownloadingBackupId(null);
    }
  };

  const handleExecuteRestoreBackup = async () => {
    if (!pendingRestoreBundle) return;
    setIsRestoringBackup(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const resp = await fetch('/api/admin/backups/restore', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          bundle: pendingRestoreBundle,
          syncToFirestore: syncRestoreToFirestore
        })
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        throw new Error(data?.error || 'فشلت استعادة النسخة الاحتياطية');
      }
      if (Array.isArray(data.backups)) {
        setSavedBackups(data.backups);
        setLatestBackupAt(data.backups[0]?.createdAt || null);
        setTotalBackupsSizeBytes(data.backups.reduce((acc: number, b: any) => acc + (b.sizeBytes || 0), 0));
      }
      setPendingRestoreBundle(null);
      setPendingRestoreFileName('');
      [
        'alaa_site_config',
        'alaa_cached_products',
        'alaa_resilient_products_v2',
        'alaa_store_reviews_cache',
        'alaa_portfolio_local_cache_v1',
        'alaa_custom_categories_v7_map',
        'alaa_custom_categories_v7_list',
        'alaa_curated_bundles_cache',
        'alaa_promotions_cache'
      ].forEach((k) => {
        try {
          localStorage.removeItem(k);
        } catch (_) {}
      });
      showToast?.(
        isAr
          ? 'تمت استعادة النسخة الاحتياطية وتحديث كاش السيرفر والمتصفح تلقائياً بنجاح! 🛡️'
          : 'Yedek başarıyla geri yüklendi ve sunucu önbelleği güncellendi! 🛡️',
        'success'
      );
    } catch (e: any) {
      showToast?.(e?.message || (isAr ? 'فشل استعادة النسخة الاحتياطية' : 'Geri yükleme başarısız'), 'error');
    } finally {
      setIsRestoringBackup(false);
    }
  };

  // Sub-site Management Handlers
  const handleAddSubSite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubSite.name || !newSubSite.url) {
      showToast?.(isAr ? 'يرجى إدخال اسم الموقع ورابط الدومين' : 'Lütfen site adı ve URL girin', 'error');
      return;
    }

    const created: SubSiteConnection = {
      id: 'sub_' + Date.now(),
      name: newSubSite.name || '',
      url: newSubSite.url || '',
      type: newSubSite.type || 'sub_store',
      apiKey: newSubSite.apiKey || 'sec_' + Math.random().toString(36).substring(2, 10),
      status: 'active',
      lastSyncAt: new Date().toISOString(),
      syncProducts: newSubSite.syncProducts ?? true,
      syncOrders: newSubSite.syncOrders ?? true,
      syncPricing: newSubSite.syncPricing ?? true,
      notes: newSubSite.notes || ''
    };

    setSettings(prev => ({
      ...prev,
      subSites: [...prev.subSites, created]
    }));

    setIsAddSubSiteOpen(false);
    setNewSubSite({
      name: '',
      url: '',
      type: 'sub_store',
      apiKey: 'sec_' + Math.random().toString(36).substring(2, 10),
      status: 'active',
      syncProducts: true,
      syncOrders: true,
      syncPricing: true,
      notes: ''
    });

    if (showToast) {
      showToast(isAr ? `تمت إضافة ${created.name} بنجاح! احفظ الإعدادات لتثبيت التغيير.` : `${created.name} eklendi!`, 'success');
    }
  };

  const handleDeleteSubSite = async (id: string) => {
    if (!(await requestConfirm(isAr ? 'هل أنت متأكد من حذف هذا الموقع/الفرع المتصل؟' : 'Bu bağlı siteyi silmek istediğinizden emin misiniz?'))) {
      return;
    }
    setSettings(prev => ({
      ...prev,
      subSites: prev.subSites.filter(s => s.id !== id)
    }));
    if (showToast) {
      showToast(isAr ? 'تم حذف الموقع من قائمة الربط' : 'Site silindi', 'info');
    }
  };

  const handleToggleSubSiteSync = (id: string, field: 'syncProducts' | 'syncOrders' | 'syncPricing') => {
    setSettings(prev => ({
      ...prev,
      subSites: prev.subSites.map(s => s.id === id ? { ...s, [field]: !s[field] } : s)
    }));
  };

  if (loading) {
    return (
      <div className="bg-white rounded-3xl p-12 border border-slate-200 text-center space-y-4">
        <div className="w-12 h-12 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
        <p className="text-sm font-bold text-slate-600">
          {isAr ? 'جاري تحميل إعدادات المنظومة والمفاتيح الشاملة...' : 'Sistem ve API ayarları yükleniyor...'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5 font-sans text-start">
      {/* 🚀 Top Master Header Bar (Ultra-Compact Modern Executive Design) */}
      <div className="bg-white rounded-2xl p-3 sm:p-3.5 border border-slate-200/90 shadow-2xs relative overflow-hidden space-y-2.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-black">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>{isAr ? 'المنظومة المركزية الموحدة' : 'Merkezi Yönetim'}</span>
              </span>
              <h1 className="text-sm sm:text-base font-black text-slate-900 tracking-tight">
                {isAr ? '⚙️ إعدادات المنظومة، بوابات الدفع، وخزنة المفاتيح' : '⚙️ Ana Sistem, Ödeme ve API Anahtarları'}
              </h1>
            </div>
            <p className="text-[11px] text-slate-500 max-w-2xl truncate">
              {isAr
                ? 'إدارة هوية الموقع، بوابات الدفع (Iyzico، Stripe، PayTR)، جميع مفاتيح الـ API، والربط والمزامنة السحابية.'
                : 'Ödeme sistemleri (Iyzico, Stripe, PayTR), API anahtarları ve senkronizasyonu tek ekrandan yönetin.'}
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleSaveAllSettings}
              disabled={isSaving}
              className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs py-2 px-4 rounded-xl shadow-xs hover:scale-[1.01] active:scale-[0.99] transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <i className="fas fa-spinner fa-spin text-xs"></i>
                  <span>{isAr ? 'جاري الحفظ...' : 'Kaydediliyor...'}</span>
                </>
              ) : (
                <>
                  <i className="fas fa-save text-xs"></i>
                  <span>{isAr ? 'حفظ جميع الإعدادات 💾' : 'Tümünü Kaydet 💾'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleExportFullBackup}
              disabled={isExportingBackup}
              className="bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 font-bold text-xs py-2 px-3 rounded-xl transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              title={isAr ? 'تصدير نسخة احتياطية كاملة' : 'Tam Sistem Yedeği Al'}
            >
              <i className="fas fa-download text-emerald-600 text-xs"></i>
              <span>{isAr ? 'نسخة احتياطية' : 'Yedek'}</span>
            </button>

            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => void handleMigrateSupplierCosts()}
                disabled={isMigratingSupplierCosts}
                className="bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-bold text-xs py-2 px-3 rounded-xl transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                title={isAr ? 'تجميع تكاليف الموردين في مستند واحد (settings/supplierCosts) لتقليل قراءات قاعدة البيانات' : 'Tedarikçi maliyetlerini tek belgeye (settings/supplierCosts) taşı'}
              >
                <i className={`fas ${isMigratingSupplierCosts ? 'fa-spinner fa-spin' : 'fa-boxes-packing'} text-amber-600 text-xs`}></i>
                <span>
                  {isMigratingSupplierCosts
                    ? (isAr ? 'جاري الترحيل...' : 'Aktarılıyor...')
                    : (isAr ? 'ترحيل تكاليف الموردين (مرة وحدة)' : 'Tedarikçi Maliyetlerini Aktar (Tek Sefer)')}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Supplier Costs One-Time Migration Result / Error Banner */}
        {supplierCostsMigrationResult && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-bold">
              <span className="font-black text-emerald-800 flex items-center gap-1.5">
                <i className="fas fa-check-circle text-emerald-600"></i>
                {isAr ? 'تم ترحيل تكاليف الموردين بنجاح:' : 'Tedarikçi maliyetleri aktarıldı:'}
              </span>
              <span>
                {isAr ? 'منقولة:' : 'Aktarılan:'}{' '}
                <strong className="font-mono" dir="ltr">{formatNumberLatin(supplierCostsMigrationResult.migratedCount)}</strong>
              </span>
              <span>
                {isAr ? 'متخطاة:' : 'Atlanan:'}{' '}
                <strong className="font-mono" dir="ltr">{formatNumberLatin(supplierCostsMigrationResult.skippedCount)}</strong>
              </span>
              <span>
                {isAr ? 'الحجم:' : 'Boyut:'}{' '}
                <strong className="font-mono" dir="ltr">
                  {formatNumberLatin(supplierCostsMigrationResult.documentSizeBytes)} B ({(supplierCostsMigrationResult.documentSizeBytes / 1024).toFixed(1)} KB)
                </strong>
              </span>
              {supplierCostsMigrationResult.sharded && (
                <span className="text-amber-800">
                  {isAr ? 'مقسّمة إلى:' : 'Bölündü:'}{' '}
                  <strong className="font-mono" dir="ltr">{formatNumberLatin(supplierCostsMigrationResult.shardCount || 1)}</strong>{' '}
                  {isAr ? 'مستندات (< 800 KB لكل مستند)' : 'belge (< 800 KB)'}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSupplierCostsMigrationResult(null)}
              className="text-emerald-700 hover:text-emerald-950 font-black px-1.5 cursor-pointer"
              aria-label="Close"
            >
              ×
            </button>
          </div>
        )}

        {supplierCostsMigrationError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold">
              <i className={`fas ${supplierCostsMigrationError.isQuota ? 'fa-exclamation-triangle' : 'fa-times-circle'} text-rose-600`}></i>
              <span>{supplierCostsMigrationError.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setSupplierCostsMigrationError(null)}
              className="text-rose-700 hover:text-rose-950 font-black px-1.5 cursor-pointer"
              aria-label="Close"
            >
              ×
            </button>
          </div>
        )}

        {/* Quick Health & Integration Badges (Executive KPI Strip with Glowing Active LEDs) */}
        {(() => {
          const activeSecretsCount = Object.values(vaultStatus).filter((item) => Boolean(item?.configured)).length;
          const totalVaultTracked = Object.keys(vaultStatus).length || 19;
          const hasPaymentActive =
            activeProvider !== 'none' ||
            settings.paymentGateways.bankTransfer.enabled ||
            settings.paymentGateways.iyzico.enabled;

          return (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setActiveSubTab('payments')}
                className="bg-slate-50/80 hover:bg-slate-100/80 rounded-xl p-2.5 border border-slate-200/70 flex items-center gap-2.5 transition text-start cursor-pointer"
              >
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center text-xs font-black border border-emerald-100 shrink-0 relative">
                  <i className="fas fa-credit-card"></i>
                  {hasPaymentActive && (
                    <span className="absolute -top-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.9)] ring-2 ring-white" />
                  )}
                </div>
                <div className="truncate">
                  <div className="text-[11px] text-slate-500 font-bold leading-snug">{isAr ? 'بوابات الدفع' : 'Ödeme Ağ Geçitleri'}</div>
                  <div className="text-[11px] font-black text-slate-900 truncate flex items-center gap-1.5">
                    <span>
                      {activeProvider !== 'none' ? activeProvider.toUpperCase() : settings.paymentGateways.iyzico.enabled ? 'Iyzico' : ''}
                      {settings.paymentGateways.bankTransfer.enabled ? (activeProvider !== 'none' ? ' • Havale' : 'Havale / IBAN') : ''}
                      {!hasPaymentActive && (isAr ? 'غير مفعّل' : 'Pasif')}
                    </span>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveSubTab('apikeys')}
                className="bg-slate-50/80 hover:bg-slate-100/80 rounded-xl p-2.5 border border-slate-200/70 flex items-center gap-2.5 transition text-start cursor-pointer"
              >
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center text-xs font-black border border-emerald-100 shrink-0 relative">
                  <i className="fas fa-key"></i>
                  {activeSecretsCount > 0 && (
                    <span className="absolute -top-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.9)] ring-2 ring-white animate-pulse" />
                  )}
                </div>
                <div className="truncate">
                  <div className="text-[11px] text-slate-500 font-bold leading-snug">{isAr ? 'المفاتيح السرية النشطة' : 'Aktif Gizli Anahtarlar'}</div>
                  <div className="text-[11px] font-black text-emerald-700 truncate font-mono flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        activeSecretsCount > 0 ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-slate-300'
                      }`}
                    />
                    <span>
                      {formatNumberLatin(activeSecretsCount)} / {formatNumberLatin(totalVaultTracked)} {isAr ? 'نشط' : 'Aktif'}
                    </span>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveSubTab('subsites')}
                className="bg-slate-50/80 hover:bg-slate-100/80 rounded-xl p-2.5 border border-slate-200/70 flex items-center gap-2.5 transition text-start cursor-pointer"
              >
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center text-xs font-black border border-indigo-100 shrink-0">
                  <i className="fas fa-network-wired"></i>
                </div>
                <div className="truncate">
                  <div className="text-[11px] text-slate-500 font-bold leading-snug">{isAr ? 'المواقع الفرعية' : 'Alt Siteler'}</div>
                  <div className="text-[11px] font-black text-slate-900 truncate font-mono">
                    {formatNumberLatin(settings.subSites.length)} {isAr ? 'فروع' : 'Şube'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveSubTab('migration');
                  void fetchBackupHubStatus();
                }}
                className="bg-slate-50/80 hover:bg-slate-100/80 rounded-xl p-2.5 border border-slate-200/70 flex items-center gap-2.5 transition text-start cursor-pointer"
              >
                <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center text-xs font-black border border-purple-100 shrink-0 relative">
                  <i className="fas fa-server"></i>
                  <span className="absolute -top-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.9)] ring-2 ring-white" />
                </div>
                <div className="truncate">
                  <div className="text-[11px] text-slate-500 font-bold leading-snug">{isAr ? 'جاهزية النقل والاستضافة' : 'Taşıma Hazırlığı'}</div>
                  <div className="text-[11px] font-black text-slate-900 truncate">
                    {isAr ? 'شاشة مستقلة · جاهز 100%' : 'Ayrı Ekran · %100 Hazır'}
                  </div>
                </div>
              </button>
            </div>
          );
        })()}
      </div>

      {/* 🧭 Master Sub-Tabs Navigation (Balanced 2×5 Executive Grid) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5 p-1.5 bg-slate-100/90 rounded-2xl border border-slate-200/80">
        <button
          type="button"
          onClick={() => setActiveSubTab('general')}
          className={`flex items-center justify-center sm:justify-start gap-1.5 py-2.5 px-3 rounded-xl font-black text-xs transition cursor-pointer ${
            activeSubTab === 'general'
              ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
          }`}
        >
          <i className="fas fa-store text-amber-500 text-xs shrink-0"></i>
          <span className="truncate">{isAr ? '1. الهوية والمتجر' : '1. Genel Mağaza'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('payments')}
          className={`flex items-center justify-center sm:justify-start gap-1.5 py-2.5 px-3 rounded-xl font-black text-xs transition cursor-pointer ${
            activeSubTab === 'payments'
              ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
          }`}
        >
          <i className="fas fa-credit-card text-emerald-600 text-xs shrink-0"></i>
          <span className="truncate">{isAr ? '2. بوابات وطرق الدفع' : '2. Ödeme Ağ Geçitleri'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('apikeys')}
          className={`flex items-center justify-center sm:justify-start gap-1.5 py-2.5 px-3 rounded-xl font-black text-xs transition cursor-pointer ${
            activeSubTab === 'apikeys'
              ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
          }`}
        >
          <i className="fas fa-vault text-indigo-600 text-xs shrink-0"></i>
          <span className="truncate">{isAr ? '3. خزنة المفاتيح والـ API' : '3. API Kasası'}</span>
          {Object.values(vaultStatus).some((v) => Boolean(v?.configured)) && (
            <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.95)] shrink-0 ms-auto" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('subsites')}
          className={`flex items-center justify-center sm:justify-start gap-1.5 py-2.5 px-3 rounded-xl font-black text-xs transition cursor-pointer ${
            activeSubTab === 'subsites'
              ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
          }`}
        >
          <i className="fas fa-network-wired text-blue-600 text-xs shrink-0"></i>
          <span className="truncate">{isAr ? '4. المواقع الفرعية والفروع' : '4. Alt Siteler & Şubeler'}</span>
          <span className="bg-blue-100 text-slate-900 text-[11px] px-1.5 py-0.2 rounded-full font-mono shrink-0 ms-auto">
            {formatNumberLatin(settings.subSites.length)}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('sync')}
          className={`flex items-center justify-center sm:justify-start gap-1.5 py-2.5 px-3 rounded-xl font-black text-xs transition cursor-pointer ${
            activeSubTab === 'sync'
              ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
          }`}
        >
          <i className="fas fa-sync-alt text-cyan-600 text-xs shrink-0"></i>
          <span className="truncate">{isAr ? '5. المزامنة والمساعد الصوتي' : '5. Senkronizasyon & Vapi'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('alerts')}
          className={`flex items-center justify-center sm:justify-start gap-1.5 py-2.5 px-3 rounded-xl font-black text-xs transition cursor-pointer ${
            activeSubTab === 'alerts'
              ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
          }`}
        >
          <i className="fas fa-bell text-rose-500 text-xs shrink-0"></i>
          <span className="truncate">{isAr ? '6. التنبيهات والأصوات' : '6. Bildirim & Ses'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('printer')}
          className={`flex items-center justify-center sm:justify-start gap-1.5 py-2.5 px-3 rounded-xl font-black text-xs transition cursor-pointer ${
            activeSubTab === 'printer'
              ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
          }`}
        >
          <i className="fas fa-print text-amber-500 text-xs shrink-0"></i>
          <span className="truncate">{isAr ? '7. الطابعة الحرارية' : '7. Yazıcı Ayarları'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveSubTab('backup');
            void fetchBackupHubStatus();
          }}
          className={`flex items-center justify-center sm:justify-start gap-1.5 py-2.5 px-3 rounded-xl font-black text-xs transition cursor-pointer ${
            activeSubTab === 'backup'
              ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
          }`}
        >
          <i className="fas fa-database text-emerald-600 text-xs shrink-0"></i>
          <span className="truncate">{isAr ? '8. النسخ الاحتياطي والاستعادة' : '8. Yedekleme & Geri Yükleme'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveSubTab('migration');
            void fetchBackupHubStatus();
          }}
          className={`flex items-center justify-center sm:justify-start gap-1.5 py-2.5 px-3 rounded-xl font-black text-xs transition cursor-pointer ${
            activeSubTab === 'migration'
              ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
          }`}
        >
          <i className="fas fa-server text-purple-600 text-xs shrink-0"></i>
          <span className="truncate">{isAr ? '9. جاهزية النقل والاستضافة' : '9. Taşıma & Sunucu'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveSubTab('errors');
            void fetchAdminErrorLog();
          }}
          className={`flex items-center justify-center sm:justify-start gap-1.5 py-2.5 px-3 rounded-xl font-black text-xs transition cursor-pointer ${
            activeSubTab === 'errors'
              ? 'bg-white text-slate-900 shadow-2xs border border-slate-200/80'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
          }`}
        >
          <i className="fas fa-bug text-rose-600 text-xs shrink-0"></i>
          <span className="truncate">{isAr ? '10. سجل الأخطاء وتيليجرام' : '10. Hata Günlüğü & Telegram'}</span>
          {errorLogEntries.length > 0 && (
            <span className="bg-rose-100 text-rose-700 text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold shrink-0 ms-auto">
              {formatNumberLatin(errorLogEntries.length)}
            </span>
          )}
        </button>
      </div>

      {/* ============================================================== */}
      {/* 🏢 TAB 1: GENERAL IDENTITY & STORE SETTINGS (Compact Single Screen) */}
      {/* ============================================================== */}
      {activeSubTab === 'general' && (
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs space-y-4">
          <div className="border-b border-slate-100 pb-2.5 flex items-center justify-between">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <i className="fas fa-building text-amber-500"></i>
              <span>{isAr ? 'هوية الموقع والمعلومات الأساسية' : 'Site Kimliği ve Temel Bilgiler'}</span>
            </h2>
            <span className="text-[11px] text-slate-400">
              {isAr ? 'تحديث فوري على الترويسة والفواتير' : 'Anında güncelleme'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-[10px] font-bold text-slate-600 mb-1">
                {isAr ? 'اسم الشركة / الموقع (بالعربية):' : 'Firma Adı (Arapça):'}
              </label>
              <input
                type="text"
                value={settings.siteNameAr}
                onChange={(e) => setSettings({ ...settings, siteNameAr: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-800 focus:bg-white focus:border-amber-500 focus:outline-none transition font-semibold"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-600 mb-1">
                {isAr ? 'اسم الشركة / الموقع (بالتركية):' : 'Firma Adı (Türkçe):'}
              </label>
              <input
                type="text"
                value={settings.siteNameTr}
                onChange={(e) => setSettings({ ...settings, siteNameTr: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-800 focus:bg-white focus:border-amber-500 focus:outline-none transition font-semibold"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-600 mb-1">
                {isAr ? 'رقم الهاتف المباشر:' : 'Doğrudan Telefon:'}
              </label>
              <input
                type="text"
                value={settings.contactPhone}
                onChange={(e) => setSettings({ ...settings, contactPhone: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-800 focus:bg-white focus:border-amber-500 focus:outline-none transition font-mono"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-600 mb-1">
                {isAr ? 'رقم الواتساب الرسمي (بدون +):' : 'WhatsApp Numarası:'}
              </label>
              <input
                type="text"
                value={settings.contactWhatsapp}
                onChange={(e) => setSettings({ ...settings, contactWhatsapp: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-800 focus:bg-white focus:border-amber-500 focus:outline-none transition font-mono"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-600 mb-1">
                {isAr ? 'البريد الإلكتروني للطلبات والدعم:' : 'E-posta Adresi:'}
              </label>
              <input
                type="email"
                value={settings.contactEmail}
                onChange={(e) => setSettings({ ...settings, contactEmail: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-800 focus:bg-white focus:border-amber-500 focus:outline-none transition font-mono"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-600 mb-1">
                {isAr ? 'العملة الافتراضية للمعاملات:' : 'Varsayılan Para Birimi:'}
              </label>
              <select
                value={settings.currency}
                onChange={(e) => setSettings({ ...settings, currency: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-800 focus:bg-white focus:border-amber-500 focus:outline-none transition font-bold"
              >
                <option value="TRY">₺ الليرة التركية (TRY)</option>
                <option value="USD">$ الدولار الأمريكي (USD)</option>
                <option value="EUR">€ اليورو (EUR)</option>
                <option value="SAR">ر.س الريال السعودي (SAR)</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-600 mb-1">
                {isAr ? 'الاسم التجاري القانوني:' : 'Resmi Şirket Unvanı:'}
              </label>
              <input
                type="text"
                value={settings.legalName || ''}
                onChange={(e) => setSettings({ ...settings, legalName: e.target.value })}
                placeholder="ALAA REKLAM VE MATBAA SAN. TİC. LTD. ŞTİ."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-800 focus:bg-white focus:border-amber-500 focus:outline-none transition"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-600 mb-1">
                {isAr ? 'الدائرة الضريبية (Vergi Dairesi):' : 'Vergi Dairesi:'}
              </label>
              <input
                type="text"
                value={settings.taxOffice || ''}
                onChange={(e) => setSettings({ ...settings, taxOffice: e.target.value })}
                placeholder="Mersin Uray Vergi Dairesi"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-800 focus:bg-white focus:border-amber-500 focus:outline-none transition"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-600 mb-1">
                {isAr ? 'الرقم الضريبي الرسمي (Vergi No):' : 'Vergi Kimlik No:'}
              </label>
              <input
                type="text"
                value={settings.taxNumber || ''}
                onChange={(e) => setSettings({ ...settings, taxNumber: e.target.value })}
                placeholder="981722594325"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-800 focus:bg-white focus:border-amber-500 focus:outline-none transition font-mono"
              />
            </div>
          </div>

          {/* Pricing & Shipping Rules + Maintenance in 2-Column Compact Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 pt-1">
            {/* Pricing & Shipping Rules */}
            <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-2.5">
              <h3 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                <i className="fas fa-calculator text-amber-500 text-xs"></i>
                <span>{isAr ? 'الضريبة وتكاليف الشحن التلقائي' : 'KDV ve Kargo Hesaplama Kuralları'}</span>
              </h3>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                    {isAr ? 'الضريبة (%):' : 'KDV (%):'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={settings.taxRatePercent}
                    onChange={(e) => setSettings({ ...settings, taxRatePercent: Number(e.target.value) || 0 })}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                    {isAr ? 'رسوم الشحن:' : 'Kargo Ücreti:'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={settings.flatShippingFee}
                    onChange={(e) => setSettings({ ...settings, flatShippingFee: Number(e.target.value) || 0 })}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                    {isAr ? 'الشحن المجاني فوق:' : 'Ücretsiz Kargo:'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={settings.freeShippingThreshold}
                    onChange={(e) => setSettings({ ...settings, freeShippingThreshold: Number(e.target.value) || 0 })}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-mono font-bold"
                  />
                </div>
              </div>
            </div>

            {/* Maintenance Mode Switch */}
            <div className="p-3.5 bg-amber-50/60 rounded-xl border border-amber-200/80 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-black text-amber-900 flex items-center gap-1.5">
                    <i className="fas fa-tools text-amber-600 text-xs"></i>
                    <span>{isAr ? 'وضع الصيانة المؤقت (Maintenance)' : 'Site Bakım Modu'}</span>
                  </h4>
                  <p className="text-[10px] text-amber-800/80 mt-0.5">
                    {isAr ? 'عرض صفحة صيانة مخصصة للزوار بينما يظل المدير قادراً على العمل' : 'Ziyaretçilere bakım sayfası gösterilir'}
                  </p>
                </div>

                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.maintenanceMode}
                    onChange={(e) => setSettings({ ...settings, maintenanceMode: e.target.checked })}
                    className="sr-only peer"
                  />
                  <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500"></div>
                </label>
              </div>

              {settings.maintenanceMode && (
                <div className="pt-1">
                  <label className="block text-[10px] font-bold text-amber-900 mb-0.5">
                    {isAr ? 'رسالة التنبيه للزوار:' : 'Ziyaretçi Mesajı:'}
                  </label>
                  <input
                    type="text"
                    value={settings.maintenanceMessageAr}
                    onChange={(e) => setSettings({ ...settings, maintenanceMessageAr: e.target.value })}
                    className="w-full bg-white border border-amber-300 rounded-lg p-2 text-xs text-slate-800"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 💳 TAB 2: PAYMENT GATEWAYS & SETTINGS (Compact 2x2 Grid) */}
      {/* ============================================================== */}
      {/* ============================================================== */}
      {/* 💳 TAB 2: PAYMENT GATEWAYS, BANK ACCOUNTS & WESTERN UNION */}
      {/* ============================================================== */}
      {activeSubTab === 'payments' && (
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-zinc-200/80 shadow-2xs space-y-5">
          <div className="border-b border-zinc-100 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-zinc-900 flex items-center gap-2">
                <i className="fas fa-university text-orange-500"></i>
                <span>{isAr ? 'إدارة الحسابات البنكية، Western Union، وبوابة الدفع الإلكتروني' : 'Banka Hesapları, Western Union ve Ödeme Ağ Geçidi'}</span>
              </h2>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {isAr
                  ? 'أي تعديل في الحسابات البنكية أو Western Union يظهر فوراً للعملاء في صفحة الدفع بعد الضغط على حفظ الإعدادات.'
                  : 'Banka hesapları veya Western Union değişiklikleri kaydedildiğinde ödeme sayfasında anında güncellenir.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSaveAllSettings}
              disabled={isSaving}
              className="px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white font-black text-xs rounded-xl transition cursor-pointer flex items-center gap-1.5 shrink-0 disabled:opacity-50"
            >
              <i className={`fas ${isSaving ? 'fa-spinner fa-spin' : 'fa-save'}`}></i>
              <span>{isAr ? 'حفظ إعدادات الدفع العامة' : 'Ödeme Ayarlarını Kaydet'}</span>
            </button>
          </div>

          {/* 1. Bank Transfer / Multi-IBAN Accounts Manager (Section 1.2 & 1.5) */}
          <div className="bg-zinc-50/80 rounded-2xl p-4 border border-zinc-200/90 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-200/70 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black text-sm shrink-0">
                  <i className="fas fa-university"></i>
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-zinc-900">
                    {isAr ? 'التحويل البنكي (Havale / EFT) — الحسابات البنكية الرسمية' : 'Banka Havalesi / EFT — Resmi Banka Hesapları'}
                  </h3>
                  <p className="text-[11px] text-zinc-500">
                    {isAr
                      ? 'يتم التحقق من صحة كل IBAN تركي (TR + 24 رقماً + خوارزمية ISO 7064 Mod-97) قبل الحفظ. الحسابات المفعلة فقط تظهر للعملاء.'
                      : 'Her Türk IBAN numarası (TR + 24 rakam + ISO 7064 Mod-97) kaydedilmeden önce doğrulanır. Sadece aktif hesaplar müşterilere gösterilir.'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const nextOrder = bankAccounts.length + 1;
                  setBankAccounts([
                    ...bankAccounts,
                    {
                      ...DEFAULT_EMPTY_BANK_ACCOUNT,
                      id: `bank_${Date.now()}`,
                      sortOrder: nextOrder,
                    },
                  ]);
                }}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 shrink-0"
              >
                <i className="fas fa-plus"></i>
                <span>{isAr ? 'إضافة حساب بنكي جديد' : 'Yeni Banka Hesabı Ekle'}</span>
              </button>
            </div>

            <div className="space-y-3">
              {bankAccounts.map((acc, idx) => {
                const errText = ibanErrors[acc.id || String(idx)];
                return (
                  <div
                    key={acc.id || idx}
                    className={`p-3.5 bg-white rounded-xl border ${
                      errText ? 'border-rose-400 bg-rose-50/20' : acc.enabled ? 'border-emerald-300' : 'border-zinc-200'
                    } space-y-3`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-700 font-mono text-[11px] font-black">
                          #{idx + 1}
                        </span>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(acc.enabled)}
                            onChange={(e) => {
                              const next = [...bankAccounts];
                              next[idx] = { ...acc, enabled: e.target.checked, isActive: e.target.checked };
                              setBankAccounts(next);
                            }}
                            className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                          />
                          <span className={`text-xs font-black ${acc.enabled ? 'text-emerald-700' : 'text-zinc-500'}`}>
                            {acc.enabled
                              ? (isAr ? '✅ مفعّل (يظهر للعملاء في الدفع)' : '✅ Aktif (Ödeme sayfasında görünür)')
                              : (isAr ? '⚪ معطّل (مخفي عن العملاء)' : '⚪ Pasif (Müşterilerden gizli)')}
                          </span>
                        </label>
                      </div>

                      <div className="flex items-center gap-2">
                        <label className="text-[10px] font-bold text-zinc-500">
                          {isAr ? 'الترتيب:' : 'Sıra:'}
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={acc.sortOrder ?? idx + 1}
                          onChange={(e) => {
                            const next = [...bankAccounts];
                            next[idx] = { ...acc, sortOrder: Number(e.target.value) || 1 };
                            setBankAccounts(next);
                          }}
                          className="w-14 bg-zinc-50 border border-zinc-200 rounded-lg px-2 py-1 text-xs font-mono font-bold text-center"
                        />
                        {bankAccounts.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              setBankAccounts(bankAccounts.filter((_, i) => i !== idx));
                            }}
                            className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg text-xs font-bold transition cursor-pointer"
                          >
                            <i className="fas fa-trash-alt"></i>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-600 mb-1">
                          {isAr ? 'اسم البنك (Bank Name):' : 'Banka Adı:'}
                        </label>
                        <input
                          type="text"
                          value={acc.bankName}
                          placeholder={isAr ? 'أدخل اسم البنك الرسمي' : 'Banka adını giriniz'}
                          onChange={(e) => {
                            const next = [...bankAccounts];
                            next[idx] = { ...acc, bankName: e.target.value };
                            setBankAccounts(next);
                          }}
                          className="w-full bg-zinc-50 border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-zinc-900"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-zinc-600 mb-1">
                          {isAr ? 'اسم صاحب الحساب (Account Holder):' : 'Hesap Sahibi:'}
                        </label>
                        <input
                          type="text"
                          value={acc.accountHolder}
                          placeholder={isAr ? 'الاسم الرسمي لصاحب الحساب' : 'Resmi hesap sahibi adı'}
                          onChange={(e) => {
                            const next = [...bankAccounts];
                            next[idx] = { ...acc, accountHolder: e.target.value };
                            setBankAccounts(next);
                          }}
                          className="w-full bg-zinc-50 border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-zinc-900"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-zinc-600 mb-1">
                          {isAr ? 'العملة (Currency):' : 'Para Birimi:'}
                        </label>
                        <select
                          value={acc.currency || 'TRY'}
                          onChange={(e) => {
                            const next = [...bankAccounts];
                            next[idx] = { ...acc, currency: e.target.value as 'TRY' | 'USD' | 'EUR' };
                            setBankAccounts(next);
                          }}
                          className="w-full bg-zinc-50 border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-zinc-900"
                        >
                          <option value="TRY">TRY (TL)</option>
                          <option value="USD">USD ($)</option>
                          <option value="EUR">EUR (€)</option>
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold text-zinc-600 mb-1">
                          {isAr ? 'رقم الآيبان التركي (IBAN — 26 خانة):' : 'Türk IBAN Numarası (26 Karakter):'}
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={acc.iban}
                          placeholder="TR.."
                          onChange={(e) => {
                            const next = [...bankAccounts];
                            next[idx] = { ...acc, iban: e.target.value };
                            setBankAccounts(next);
                            if (ibanErrors[acc.id || String(idx)]) {
                              const copy = { ...ibanErrors };
                              delete copy[acc.id || String(idx)];
                              setIbanErrors(copy);
                            }
                          }}
                          className="w-full bg-zinc-50 border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-zinc-900"
                        />
                        {errText && (
                          <p className="text-[11px] font-bold text-rose-600 mt-1 flex items-center gap-1">
                            <i className="fas fa-exclamation-circle"></i>
                            <span>{errText}</span>
                          </p>
                        )}
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-zinc-600 mb-1">
                          {isAr ? 'معلومات الفرع / السويفت (اختياري):' : 'Şube / SWIFT (İsteğe Bağlı):'}
                        </label>
                        <input
                          type="text"
                          value={acc.branchInfo || ''}
                          placeholder={isAr ? 'مثال: فرع مرسين' : 'Örn: Mersin Şubesi'}
                          onChange={(e) => {
                            const next = [...bankAccounts];
                            next[idx] = { ...acc, branchInfo: e.target.value };
                            setBankAccounts(next);
                          }}
                          className="w-full bg-zinc-50 border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs text-zinc-800"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-zinc-600 mb-1">
                          {isAr ? 'ملاحظة للعميل (عربي):' : 'Müşteri Notu (Arapça):'}
                        </label>
                        <input
                          type="text"
                          value={acc.notesAr || ''}
                          placeholder={isAr ? 'يرجى كتابة رقم الطلب في الشرح' : 'Açıklama notu (AR)'}
                          onChange={(e) => {
                            const next = [...bankAccounts];
                            next[idx] = { ...acc, notesAr: e.target.value };
                            setBankAccounts(next);
                          }}
                          className="w-full bg-zinc-50 border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs text-zinc-800"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold text-zinc-600 mb-1">
                          {isAr ? 'ملاحظة للعميل (تركي):' : 'Müşteri Notu (Türkçe):'}
                        </label>
                        <input
                          type="text"
                          value={acc.notesTr || ''}
                          placeholder="Lütfen açıklama kısmına sipariş numaranızı yazınız"
                          onChange={(e) => {
                            const next = [...bankAccounts];
                            next[idx] = { ...acc, notesTr: e.target.value };
                            setBankAccounts(next);
                          }}
                          className="w-full bg-zinc-50 border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs text-zinc-800"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Western Union Settings (Section 1.6) */}
          <div className="bg-zinc-50/80 rounded-2xl p-4 border border-zinc-200/90 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500 text-zinc-950 flex items-center justify-center font-black text-xs shrink-0">
                  WU
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-zinc-900">
                    {isAr ? 'تحويل ويسترن يونيون (Western Union)' : 'Western Union ile Ödeme'}
                  </h3>
                  <p className="text-[11px] text-zinc-500">
                    {isAr
                      ? 'يبقى مخفياً في صفحة الدفع حتى يتم تفعيله وتعبئة اسم المستلم والدولة والمدينة.'
                      : 'Aktif edilip alıcı adı, ülke ve şehir doldurulana kadar ödeme sayfasında gizli kalır.'}
                  </p>
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={westernUnion.enabled}
                  onChange={(e) => setWesternUnion({ ...westernUnion, enabled: e.target.checked })}
                  className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                />
                <span className="text-xs font-black text-zinc-700">
                  {westernUnion.enabled ? (isAr ? 'مفعّل' : 'Aktif') : (isAr ? 'معطّل' : 'Pasif')}
                </span>
              </label>
            </div>

            {westernUnion.enabled && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-zinc-200/70">
                <div>
                  <label className="block text-[10px] font-bold text-zinc-600 mb-1">
                    {isAr ? 'اسم المستلم الكامل (بالحروف اللاتينية):' : 'Alıcı Tam Adı:'}
                  </label>
                  <input
                    type="text"
                    value={westernUnion.recipientName}
                    onChange={(e) => setWesternUnion({ ...westernUnion, recipientName: e.target.value })}
                    className="w-full bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-zinc-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-zinc-600 mb-1">
                    {isAr ? 'الدولة (Country):' : 'Ülke:'}
                  </label>
                  <input
                    type="text"
                    value={westernUnion.country}
                    onChange={(e) => setWesternUnion({ ...westernUnion, country: e.target.value })}
                    className="w-full bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-zinc-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-zinc-600 mb-1">
                    {isAr ? 'المدينة (City):' : 'Şehir:'}
                  </label>
                  <input
                    type="text"
                    value={westernUnion.city}
                    onChange={(e) => setWesternUnion({ ...westernUnion, city: e.target.value })}
                    className="w-full bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-zinc-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-zinc-600 mb-1">
                    {isAr ? 'ملاحظات التحويل (عربي):' : 'Notlar (Arapça):'}
                  </label>
                  <input
                    type="text"
                    value={westernUnion.notesAr || ''}
                    onChange={(e) => setWesternUnion({ ...westernUnion, notesAr: e.target.value })}
                    className="w-full bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs text-zinc-800"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold text-zinc-600 mb-1">
                    {isAr ? 'ملاحظات التحويل (تركي):' : 'Notlar (Türkçe):'}
                  </label>
                  <input
                    type="text"
                    value={westernUnion.notesTr || ''}
                    onChange={(e) => setWesternUnion({ ...westernUnion, notesTr: e.target.value })}
                    className="w-full bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs text-zinc-800"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 3. Cash on Delivery Card */}
          <div className="bg-zinc-50/80 rounded-2xl p-4 border border-zinc-200/90 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-zinc-800 text-white flex items-center justify-center font-black text-xs shrink-0">
                  <i className="fas fa-hand-holding-usd"></i>
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-zinc-900">
                    {isAr ? 'الدفع عند الاستلام (Kapıda Ödeme)' : 'Kapıda Ödeme'}
                  </h3>
                  <p className="text-[11px] text-zinc-500">
                    {isAr ? 'الدفع نقداً عند استلام الشحنة' : 'Teslimatta nakit ödeme'}
                  </p>
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.paymentGateways.cashOnDelivery.enabled}
                  onChange={(e) => setSettings({
                    ...settings,
                    paymentGateways: {
                      ...settings.paymentGateways,
                      cashOnDelivery: { ...settings.paymentGateways.cashOnDelivery, enabled: e.target.checked }
                    }
                  })}
                  className="w-4 h-4 accent-orange-500 rounded cursor-pointer"
                />
                <span className="text-xs font-black text-zinc-700">
                  {settings.paymentGateways.cashOnDelivery.enabled ? (isAr ? 'مفعّل' : 'Aktif') : (isAr ? 'معطّل' : 'Pasif')}
                </span>
              </label>
            </div>

            {settings.paymentGateways.cashOnDelivery.enabled && (
              <div className="pt-2 border-t border-zinc-200/70 max-w-xs">
                <label className="block text-[10px] font-bold text-zinc-600 mb-1">
                  {isAr ? 'رسوم الدفع عند الاستلام (TL):' : 'Ek Hizmet Bedeli (TL):'}
                </label>
                <input
                  type="number"
                  min="0"
                  value={settings.paymentGateways.cashOnDelivery.additionalFee}
                  onChange={(e) => setSettings({
                    ...settings,
                    paymentGateways: {
                      ...settings.paymentGateways,
                      cashOnDelivery: { ...settings.paymentGateways.cashOnDelivery, additionalFee: Number(e.target.value) || 0 }
                    }
                  })}
                  className="w-full bg-white border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold"
                />
              </div>
            )}
          </div>

          {/* 4. Provider-Agnostic Card Payment Gateway (Section 4.5) */}
          <div className="bg-zinc-50/80 rounded-2xl p-4 border border-zinc-200/90 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-200/70 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-orange-500 text-white flex items-center justify-center font-black text-xs shrink-0">
                  <i className="fas fa-credit-card"></i>
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-zinc-900 flex items-center gap-2">
                    <span>{isAr ? 'بوابة الدفع بالبطاقة (Ready-to-Connect Gateway)' : 'Kart Ödeme Ağ Geçidi'}</span>
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                      activeProvider !== 'none' && providerReady
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        : 'bg-zinc-200 text-zinc-700'
                    }`}>
                      {activeProvider !== 'none' && providerReady
                        ? (isAr ? '✅ متصل ومفعّل' : '✅ Bağlı ve Aktif')
                        : (isAr ? '⚪ معطّل للعملاء حالياً' : '⚪ Şu An Kapalı')}
                    </span>
                  </h3>
                  <p className="text-[11px] text-zinc-500">
                    {isAr
                      ? 'المفاتيح السرية تُحفظ حصرياً في خزنة الخادم (settings/api_vault) ولا تُكتب أبداً في الوثائق العامة.'
                      : 'Gizli anahtarlar yalnızca sunucu kasasına (settings/api_vault) kaydedilir.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={activeProvider}
                  onChange={(e) => {
                    const nextProv = e.target.value as 'none' | 'iyzico' | 'paytr' | 'stripe';
                    setActiveProvider(nextProv);
                    if (nextProv === 'none') setProviderReady(false);
                  }}
                  className="bg-white border border-zinc-300 rounded-xl px-3 py-1.5 text-xs font-black text-zinc-900"
                >
                  <option value="none">{isAr ? 'بدون مزوّد بطاقة (معطّل — none)' : 'Devre Dışı (none)'}</option>
                  <option value="iyzico">iyzico (Türkiye)</option>
                  <option value="paytr">PayTR Sanal POS</option>
                  <option value="stripe">Stripe Global</option>
                </select>

                <select
                  value={providerMode}
                  onChange={(e) => setProviderMode(e.target.value as 'sandbox' | 'live')}
                  className="bg-white border border-zinc-300 rounded-xl px-3 py-1.5 text-xs font-bold text-zinc-800"
                >
                  <option value="sandbox">{isAr ? 'وضع الاختبار (Sandbox)' : 'Test Modu (Sandbox)'}</option>
                  <option value="live">{isAr ? 'الوضع الفعلي (Live)' : 'Canlı Mod (Live)'}</option>
                </select>
              </div>
            </div>

            {activeProvider !== 'none' && (
              <div className="space-y-3 pt-1">
                {activeProvider === 'iyzico' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-3.5 rounded-xl border border-zinc-200">
                    <div>
                      <label className="flex items-center justify-between gap-1.5 text-[10px] font-bold text-zinc-700 mb-1">
                        <span>iyzico API Key:</span>
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                          vaultStatus.IYZICO_API_KEY?.configured ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-zinc-100 text-zinc-500'
                        }`}>
                          <span className={`w-2 h-2 rounded-full ${vaultStatus.IYZICO_API_KEY?.configured ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-zinc-300'}`} />
                          <span>{vaultStatus.IYZICO_API_KEY?.configured ? `نشط ${vaultStatus.IYZICO_API_KEY.masked}` : 'غير مضبوط'}</span>
                        </span>
                      </label>
                      <input
                        type="password"
                        value={vaultInputs.iyzicoApiKey}
                        placeholder={vaultStatus.IYZICO_API_KEY?.masked || 'أدخل API Key جديد...'}
                        onChange={(e) => setVaultInputs({ ...vaultInputs, iyzicoApiKey: e.target.value })}
                        className={`w-full bg-zinc-50 border rounded-lg px-2.5 py-1.5 text-xs font-mono ${vaultStatus.IYZICO_API_KEY?.configured ? 'border-emerald-300' : 'border-zinc-200'}`}
                      />
                    </div>
                    <div>
                      <label className="flex items-center justify-between gap-1.5 text-[10px] font-bold text-zinc-700 mb-1">
                        <span>iyzico Secret Key:</span>
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                          vaultStatus.IYZICO_SECRET_KEY?.configured ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-zinc-100 text-zinc-500'
                        }`}>
                          <span className={`w-2 h-2 rounded-full ${vaultStatus.IYZICO_SECRET_KEY?.configured ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-zinc-300'}`} />
                          <span>{vaultStatus.IYZICO_SECRET_KEY?.configured ? `نشط ${vaultStatus.IYZICO_SECRET_KEY.masked}` : 'غير مضبوط'}</span>
                        </span>
                      </label>
                      <input
                        type="password"
                        value={vaultInputs.iyzicoSecretKey}
                        placeholder={vaultStatus.IYZICO_SECRET_KEY?.masked || 'أدخل Secret Key جديد...'}
                        onChange={(e) => setVaultInputs({ ...vaultInputs, iyzicoSecretKey: e.target.value })}
                        className={`w-full bg-zinc-50 border rounded-lg px-2.5 py-1.5 text-xs font-mono ${vaultStatus.IYZICO_SECRET_KEY?.configured ? 'border-emerald-300' : 'border-zinc-200'}`}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-600 mb-1">
                        Base URL:
                      </label>
                      <input
                        type="text"
                        value={vaultInputs.iyzicoBaseUrl}
                        onChange={(e) => setVaultInputs({ ...vaultInputs, iyzicoBaseUrl: e.target.value })}
                        className="w-full bg-zinc-50 border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                      />
                    </div>
                  </div>
                )}

                {activeProvider === 'paytr' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-3.5 rounded-xl border border-zinc-200">
                    <div>
                      <label className="flex items-center justify-between gap-1.5 text-[10px] font-bold text-zinc-700 mb-1">
                        <span>Merchant ID:</span>
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                          vaultStatus.PAYTR_MERCHANT_ID?.configured ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-zinc-100 text-zinc-500'
                        }`}>
                          <span className={`w-2 h-2 rounded-full ${vaultStatus.PAYTR_MERCHANT_ID?.configured ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-zinc-300'}`} />
                          <span>{vaultStatus.PAYTR_MERCHANT_ID?.configured ? `نشط ${vaultStatus.PAYTR_MERCHANT_ID.masked}` : 'غير مضبوط'}</span>
                        </span>
                      </label>
                      <input
                        type="text"
                        value={vaultInputs.paytrMerchantId}
                        placeholder={vaultStatus.PAYTR_MERCHANT_ID?.masked || 'Merchant ID'}
                        onChange={(e) => setVaultInputs({ ...vaultInputs, paytrMerchantId: e.target.value })}
                        className={`w-full bg-zinc-50 border rounded-lg px-2.5 py-1.5 text-xs font-mono ${vaultStatus.PAYTR_MERCHANT_ID?.configured ? 'border-emerald-300' : 'border-zinc-200'}`}
                      />
                    </div>
                    <div>
                      <label className="flex items-center justify-between gap-1.5 text-[10px] font-bold text-zinc-700 mb-1">
                        <span>Merchant Key:</span>
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                          vaultStatus.PAYTR_MERCHANT_KEY?.configured ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-zinc-100 text-zinc-500'
                        }`}>
                          <span className={`w-2 h-2 rounded-full ${vaultStatus.PAYTR_MERCHANT_KEY?.configured ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-zinc-300'}`} />
                          <span>{vaultStatus.PAYTR_MERCHANT_KEY?.configured ? `نشط ${vaultStatus.PAYTR_MERCHANT_KEY.masked}` : 'غير مضبوط'}</span>
                        </span>
                      </label>
                      <input
                        type="password"
                        value={vaultInputs.paytrMerchantKey}
                        placeholder={vaultStatus.PAYTR_MERCHANT_KEY?.masked || 'Merchant Key'}
                        onChange={(e) => setVaultInputs({ ...vaultInputs, paytrMerchantKey: e.target.value })}
                        className={`w-full bg-zinc-50 border rounded-lg px-2.5 py-1.5 text-xs font-mono ${vaultStatus.PAYTR_MERCHANT_KEY?.configured ? 'border-emerald-300' : 'border-zinc-200'}`}
                      />
                    </div>
                    <div>
                      <label className="flex items-center justify-between gap-1.5 text-[10px] font-bold text-zinc-700 mb-1">
                        <span>Merchant Salt:</span>
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                          vaultStatus.PAYTR_MERCHANT_SALT?.configured ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-zinc-100 text-zinc-500'
                        }`}>
                          <span className={`w-2 h-2 rounded-full ${vaultStatus.PAYTR_MERCHANT_SALT?.configured ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-zinc-300'}`} />
                          <span>{vaultStatus.PAYTR_MERCHANT_SALT?.configured ? `نشط ${vaultStatus.PAYTR_MERCHANT_SALT.masked}` : 'غير مضبوط'}</span>
                        </span>
                      </label>
                      <input
                        type="password"
                        value={vaultInputs.paytrMerchantSalt}
                        placeholder={vaultStatus.PAYTR_MERCHANT_SALT?.masked || 'Merchant Salt'}
                        onChange={(e) => setVaultInputs({ ...vaultInputs, paytrMerchantSalt: e.target.value })}
                        className={`w-full bg-zinc-50 border rounded-lg px-2.5 py-1.5 text-xs font-mono ${vaultStatus.PAYTR_MERCHANT_SALT?.configured ? 'border-emerald-300' : 'border-zinc-200'}`}
                      />
                    </div>
                  </div>
                )}

                {activeProvider === 'stripe' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-3.5 rounded-xl border border-zinc-200">
                    <div>
                      <label className="flex items-center justify-between gap-1.5 text-[10px] font-bold text-zinc-700 mb-1">
                        <span>Stripe Secret Key:</span>
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                          vaultStatus.STRIPE_SECRET_KEY?.configured ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-zinc-100 text-zinc-500'
                        }`}>
                          <span className={`w-2 h-2 rounded-full ${vaultStatus.STRIPE_SECRET_KEY?.configured ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-zinc-300'}`} />
                          <span>{vaultStatus.STRIPE_SECRET_KEY?.configured ? `نشط ${vaultStatus.STRIPE_SECRET_KEY.masked}` : 'غير مضبوط'}</span>
                        </span>
                      </label>
                      <input
                        type="password"
                        value={vaultInputs.stripeSecretKey}
                        placeholder={vaultStatus.STRIPE_SECRET_KEY?.masked || 'sk_...'}
                        onChange={(e) => setVaultInputs({ ...vaultInputs, stripeSecretKey: e.target.value })}
                        className={`w-full bg-zinc-50 border rounded-lg px-2.5 py-1.5 text-xs font-mono ${vaultStatus.STRIPE_SECRET_KEY?.configured ? 'border-emerald-300' : 'border-zinc-200'}`}
                      />
                    </div>
                    <div>
                      <label className="flex items-center justify-between gap-1.5 text-[10px] font-bold text-zinc-700 mb-1">
                        <span>Webhook Secret:</span>
                        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                          vaultStatus.STRIPE_WEBHOOK_SECRET?.configured ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-zinc-100 text-zinc-500'
                        }`}>
                          <span className={`w-2 h-2 rounded-full ${vaultStatus.STRIPE_WEBHOOK_SECRET?.configured ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-zinc-300'}`} />
                          <span>{vaultStatus.STRIPE_WEBHOOK_SECRET?.configured ? `نشط ${vaultStatus.STRIPE_WEBHOOK_SECRET.masked}` : 'غير مضبوط'}</span>
                        </span>
                      </label>
                      <input
                        type="password"
                        value={vaultInputs.stripeWebhookSecret}
                        placeholder={vaultStatus.STRIPE_WEBHOOK_SECRET?.masked || 'whsec_...'}
                        onChange={(e) => setVaultInputs({ ...vaultInputs, stripeWebhookSecret: e.target.value })}
                        className={`w-full bg-zinc-50 border rounded-lg px-2.5 py-1.5 text-xs font-mono ${vaultStatus.STRIPE_WEBHOOK_SECRET?.configured ? 'border-emerald-300' : 'border-zinc-200'}`}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-600 mb-1">
                        Publishable Key:
                      </label>
                      <input
                        type="text"
                        value={vaultInputs.stripePublishableKey}
                        placeholder="pk_..."
                        onChange={(e) => setVaultInputs({ ...vaultInputs, stripePublishableKey: e.target.value })}
                        className="w-full bg-zinc-50 border border-zinc-200 rounded-lg px-2.5 py-1.5 text-xs font-mono"
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSaveVaultSecretsToServer}
                    disabled={isSavingVault}
                    className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white font-black text-xs rounded-xl transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <i className={`fas ${isSavingVault ? 'fa-spinner fa-spin' : 'fa-lock'}`}></i>
                    <span>{isAr ? '1. حفظ مفاتيح المزوّد في خزنة الخادم (api_vault)' : '1. Anahtarları Sunucu Kasasına Kaydet'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleTestPaymentProvider}
                    disabled={isTestingProvider}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <i className={`fas ${isTestingProvider ? 'fa-spinner fa-spin' : 'fa-plug'}`}></i>
                    <span>{isAr ? '2. اختبار الاتصال بالمزوّد' : '2. Bağlantıyı Test Et'}</span>
                  </button>

                  <span className="text-[11px] font-mono text-zinc-500">
                    Webhook: <code>{window.location.origin}/api/webhooks/payment/{activeProvider}</code>
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 🔗 TAB 3: SUB-SITES, BRANCHES & SAAS CONNECTION (Compact) */}
      {/* ============================================================== */}
      {activeSubTab === 'subsites' && (
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-2.5">
            <div>
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <i className="fas fa-network-wired text-blue-600"></i>
                <span>{isAr ? 'الربط بين المواقع الفرعية والفروع (Multi-Site Hub)' : 'Alt Siteler ve Şubeler Arası Bağlantı'}</span>
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isAr
                  ? 'مزامنة المنتجات والطلبات بين المتجر الرئيسي وفروعه (المنيو الرقمي، بوابة الشركات، الفروع)'
                  : 'Ana mağaza ile alt şubeler ve QR Menü arasındaki iki yönlü veri aktarımı'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSubsiteSyncModal(prev => !prev)}
                className={`font-black text-xs py-1.5 px-3 rounded-xl shadow-xs transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
                  showSubsiteSyncModal 
                    ? 'bg-slate-900 text-white' 
                    : 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 shadow-xs'
                }`}
              >
                <i className={`fas ${showSubsiteSyncModal ? 'fa-times' : 'fa-network-wired'} text-xs`}></i>
                <span>{showSubsiteSyncModal ? (isAr ? 'إخفاء المفاتيح' : 'Kapat') : (isAr ? 'مفاتيح المزامنة والـ ParentURL 🌐' : 'Subsite API 🌐')}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsAddSubSiteOpen(prev => !prev)}
                className={`font-black text-xs py-1.5 px-3 rounded-xl shadow-xs transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
                  isAddSubSiteOpen 
                    ? 'bg-slate-200 text-slate-800' 
                    : 'bg-blue-600 hover:bg-blue-500 text-white shadow-xs'
                }`}
              >
                <i className={`fas ${isAddSubSiteOpen ? 'fa-times' : 'fa-plus'} text-xs`}></i>
                <span>{isAddSubSiteOpen ? (isAr ? 'إلغاء' : 'Kapat') : (isAr ? '+ إضافة فرع جديد' : '+ Yeni Şube Bağla')}</span>
              </button>
            </div>
          </div>

          {/* INLINE SubsiteSyncSettings View (NO POPUP) */}
          {showSubsiteSyncModal && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3 animate-in fade-in duration-200">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                <h3 className="text-xs font-black text-slate-900 flex items-center gap-2">
                  <i className="fas fa-network-wired text-amber-500"></i>
                  <span>{isAr ? 'إعدادات مزامنة الفروع والـ ParentSiteURL والمفاتيح' : 'Subsite Senkronizasyon ve API Ayarları'}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setShowSubsiteSyncModal(false)}
                  className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 text-[11px] font-bold rounded-lg transition cursor-pointer"
                >
                  {isAr ? '✕ إغلاق' : '✕ Kapat'}
                </button>
              </div>
              <SubsiteSyncSettings 
                lang={lang} 
                showToast={showToast} 
                onClose={() => setShowSubsiteSyncModal(false)} 
              />
            </div>
          )}

          {/* INLINE Add Sub-Site Form (NO POPUP) */}
          {isAddSubSiteOpen && (
            <div className="bg-blue-50/60 border border-blue-200/80 rounded-2xl p-4 space-y-3 animate-in fade-in duration-200">
              <div className="flex items-center justify-between border-b border-blue-200/60 pb-2">
                <h3 className="text-xs font-black text-slate-900 flex items-center gap-2">
                  <i className="fas fa-link text-blue-600"></i>
                  <span>{isAr ? 'إضافة فرع / موقع فرعي جديد للربط' : 'Yeni Alt Site / Şube Bağlantısı'}</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setIsAddSubSiteOpen(false)}
                  className="text-slate-500 hover:text-slate-800 text-xs px-2 py-0.5 rounded-lg"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleAddSubSite} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-black text-slate-700 mb-0.5">
                      {isAr ? 'اسم الموقع / الفرع:' : 'Site / Şube Adı:'}
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={isAr ? 'مثال: فرع أضنة السريع' : 'Örn: Adana Şubesi'}
                      value={newSubSite.name}
                      onChange={(e) => setNewSubSite({ ...newSubSite, name: e.target.value })}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-slate-700 mb-0.5">
                      {isAr ? 'رابط الدومين (URL):' : 'Web Adresi (URL):'}
                    </label>
                    <input
                      type="url"
                      required
                      placeholder="https://..."
                      value={newSubSite.url}
                      onChange={(e) => setNewSubSite({ ...newSubSite, url: e.target.value })}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-black text-slate-700 mb-0.5">
                      {isAr ? 'نوع المنصة:' : 'Platform Türü:'}
                    </label>
                    <select
                      value={newSubSite.type}
                      onChange={(e) => setNewSubSite({ ...newSubSite, type: e.target.value as any })}
                      className="w-full bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold"
                    >
                      <option value="sub_store">{isAr ? '🛍️ فرع متجر مبيعات' : 'Alt Mağaza'}</option>
                      <option value="qr_menu">{isAr ? '🍽️ منصة QR Menu SaaS' : 'QR Menü Platformu'}</option>
                      <option value="b2b_portal">{isAr ? '🏢 بوابة شركات B2B' : 'B2B Şirket Portalı'}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black text-slate-700 mb-0.5">
                      {isAr ? 'مفتاح الـ API المولد:' : 'API Token:'}
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={newSubSite.apiKey}
                      className="w-full bg-slate-100 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-mono text-slate-600"
                    />
                  </div>
                </div>

                <div className="p-3 bg-white rounded-xl border border-slate-200/80 space-y-1.5">
                  <span className="block text-[10px] font-black text-slate-700">{isAr ? 'صلاحيات المزامنة الثنائية:' : 'Senkronizasyon Yetkileri:'}</span>
                  <div className="flex flex-wrap gap-4 text-xs font-bold text-slate-600">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newSubSite.syncProducts}
                        onChange={(e) => setNewSubSite({ ...newSubSite, syncProducts: e.target.checked })}
                      />
                      <span>{isAr ? 'مزامنة المنتجات' : 'Ürünler'}</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newSubSite.syncOrders}
                        onChange={(e) => setNewSubSite({ ...newSubSite, syncOrders: e.target.checked })}
                      />
                      <span>{isAr ? 'مزامنة الطلبات' : 'Siparişler'}</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newSubSite.syncPricing}
                        onChange={(e) => setNewSubSite({ ...newSubSite, syncPricing: e.target.checked })}
                      />
                      <span>{isAr ? 'مزامنة الأسعار' : 'Fiyatlar'}</span>
                    </label>
                  </div>
                </div>

                <div className="flex gap-2 pt-1">
                  <button
                    type="submit"
                    className="flex-1 py-2 bg-blue-600 hover:bg-blue-500 text-white font-black text-xs rounded-xl shadow-xs transition cursor-pointer"
                  >
                    {isAr ? 'تأكيد وإضافة الربط 🔗' : 'Bağlantıyı Onayla 🔗'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAddSubSiteOpen(false)}
                    className="py-2 px-4 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold text-xs rounded-xl transition cursor-pointer"
                  >
                    {isAr ? 'إلغاء' : 'İptal'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* SaaS Secret Key & Webhook Endpoint Bar */}
          <div className="bg-white text-slate-900 rounded-xl p-3.5 border border-slate-200/90 shadow-2xs space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <span className="text-orange-600 text-xs font-black flex items-center gap-1.5">
                  <i className="fas fa-key"></i>
                  <span>{isAr ? 'مفتاح الأمان السحابي (SaaS Master Secret Key)' : 'Merkezi SaaS Anahtarı'}</span>
                </span>
                <p className="text-[10px] text-slate-600 mt-0.5 font-mono">
                  {settings.saasSecretKey}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(settings.saasSecretKey);
                    if (showToast) showToast(isAr ? 'تم نسخ المفتاح 📋' : 'Kopyalandı 📋', 'info');
                  }}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer"
                >
                  <i className="fas fa-copy text-[10px]"></i>
                  <span>{isAr ? 'نسخ' : 'Kopyala'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const freshKey = 'alaa_sec_' + Math.random().toString(36).substring(2, 12);
                    setSettings({ ...settings, saasSecretKey: freshKey });
                    if (showToast) showToast(isAr ? 'تم توليد مفتاح جديد!' : 'Yeni anahtar üretildi!', 'info');
                  }}
                  className="bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200/80 px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer"
                >
                  <i className="fas fa-sync text-[10px]"></i>
                  <span>{isAr ? 'توليد' : 'Yenile'}</span>
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-slate-500 font-bold text-[11px]">{isAr ? 'Webhook لتلقي الطلبات:' : 'Webhook Uç Noktası:'}</span>
                <code className="bg-slate-100 px-2 py-0.5 rounded text-emerald-700 font-mono text-[10px] border border-slate-200">
                  {window.location.origin}/api/saas/webhook
                </code>
              </div>

              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(`${window.location.origin}/api/saas/webhook`);
                  if (showToast) showToast(isAr ? 'تم نسخ رابط الـ Webhook 📋' : 'Webhook URL kopyalandı 📋', 'info');
                }}
                className="text-slate-600 hover:text-slate-900 text-[11px] underline cursor-pointer self-start sm:self-auto font-bold"
              >
                {isAr ? 'نسخ الرابط' : 'URL Kopyala'}
              </button>
            </div>
          </div>

          {/* Sub-Sites Table */}
          <div className="space-y-2">
            <h3 className="text-xs font-black text-slate-800 uppercase tracking-wide">
              {isAr ? 'المواقع الفرعية والمنصات المتصلة حالياً:' : 'Bağlı Platformlar ve Şubeler:'}
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs border border-slate-200 rounded-xl overflow-hidden">
                <thead className="bg-slate-50 text-slate-600 font-black border-b border-slate-200">
                  <tr>
                    <th className="p-2.5 text-start">{isAr ? 'الفرع / الموقع الفرعي' : 'Platform / Şube'}</th>
                    <th className="p-2.5 text-start">{isAr ? 'النوع' : 'Tür'}</th>
                    <th className="p-2.5 text-start">{isAr ? 'مفتاح الربط (API)' : 'API'}</th>
                    <th className="p-2.5 text-center">{isAr ? 'منتجات' : 'Ürünler'}</th>
                    <th className="p-2.5 text-center">{isAr ? 'طلبات' : 'Sipariş'}</th>
                    <th className="p-2.5 text-center">{isAr ? 'أسعار' : 'Fiyat'}</th>
                    <th className="p-2.5 text-center">{isAr ? 'الحالة' : 'Durum'}</th>
                    <th className="p-2.5 text-center">{isAr ? 'إجراءات' : 'İşlem'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {settings.subSites.map((site) => (
                    <tr key={site.id} className="hover:bg-slate-50/60 transition">
                      <td className="p-2.5">
                        <div className="font-extrabold text-slate-900">{site.name}</div>
                        <a href={site.url} target="_blank" rel="noopener noreferrer" className="text-[10px] text-blue-600 hover:underline font-mono">
                          {site.url}
                        </a>
                      </td>
                      <td className="p-2.5">
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700">
                          {site.type === 'qr_menu' ? '🍽️ QR Menu' : site.type === 'b2b_portal' ? '🏢 B2B' : '🛍️ متجر'}
                        </span>
                      </td>
                      <td className="p-2.5 font-mono text-[10px] text-slate-500">
                        {site.apiKey.substring(0, 10)}...
                      </td>
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleSubSiteSync(site.id, 'syncProducts')}
                          className={`w-6 h-6 rounded-md inline-flex items-center justify-center text-[10px] font-bold transition cursor-pointer ${
                            site.syncProducts ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'
                          }`}
                        >
                          {site.syncProducts ? '✓' : '✕'}
                        </button>
                      </td>
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleSubSiteSync(site.id, 'syncOrders')}
                          className={`w-6 h-6 rounded-md inline-flex items-center justify-center text-[10px] font-bold transition cursor-pointer ${
                            site.syncOrders ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'
                          }`}
                        >
                          {site.syncOrders ? '✓' : '✕'}
                        </button>
                      </td>
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleSubSiteSync(site.id, 'syncPricing')}
                          className={`w-6 h-6 rounded-md inline-flex items-center justify-center text-[10px] font-bold transition cursor-pointer ${
                            site.syncPricing ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'
                          }`}
                        >
                          {site.syncPricing ? '✓' : '✕'}
                        </button>
                      </td>
                      <td className="p-2.5 text-center">
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
                          ● {isAr ? 'متصل' : 'Aktif'}
                        </span>
                      </td>
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleDeleteSubSite(site.id)}
                          className="text-rose-500 hover:text-rose-700 p-1 rounded-md hover:bg-rose-50 transition cursor-pointer text-xs"
                          title={isAr ? 'حذف الموقع' : 'Sil'}
                        >
                          <i className="fas fa-trash-alt"></i>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 🔄 TAB 4: UNIVERSAL SYNC (Google Sheets & Vapi Voice) */}
      {/* ============================================================== */}
      {activeSubTab === 'sync' && (
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs space-y-3.5">
          <div className="border-b border-slate-100 pb-2.5 flex items-center justify-between">
            <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <i className="fas fa-sync-alt text-cyan-600"></i>
              <span>{isAr ? 'المزامنة السحابية (Google Sheets & Vapi)' : 'Bulut Senkronizasyon ve Entegrasyonlar'}</span>
            </h2>
            <span className="text-[11px] text-slate-400">
              {isAr ? 'ربط تلقائي بالذكاء الاصطناعي وجداول البيانات' : 'Otomatik veri aktarımı'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Google Sheets Sync Card */}
            <div className="bg-slate-50/80 p-3.5 rounded-xl border border-slate-200/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center text-sm font-black">
                    <i className="fas fa-file-excel"></i>
                  </div>
                  <div>
                    <h3 className="text-xs font-black text-slate-900">Google Sheets Live Sync</h3>
                    <p className="text-[10px] text-slate-500 leading-snug">{isAr ? 'مزامنة الطلبات مع جداول Google' : 'Google E-Tablo senkronizasyonu'}</p>
                  </div>
                </div>

                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.googleSheets.enabled}
                    onChange={(e) => setSettings({
                      ...settings,
                      googleSheets: { ...settings.googleSheets, enabled: e.target.checked }
                    })}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  {isAr ? 'معرف جدول جوجل (Google Sheet ID):' : 'Google Sheet ID:'}
                </label>
                <input
                  type="text"
                  value={settings.googleSheets.sheetId}
                  onChange={(e) => setSettings({
                    ...settings,
                    googleSheets: { ...settings.googleSheets, sheetId: e.target.value }
                  })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-mono text-slate-800"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.googleSheets.autoSyncOnNewOrder}
                    onChange={(e) => setSettings({
                      ...settings,
                      googleSheets: { ...settings.googleSheets, autoSyncOnNewOrder: e.target.checked }
                    })}
                  />
                  <span>{isAr ? 'مزامنة مع كل طلب جديد' : 'Otomatik aktar'}</span>
                </label>

                <button
                  type="button"
                  onClick={handleTriggerSheetsSync}
                  disabled={isSyncingSheets}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs py-1.5 px-3 rounded-lg transition flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <i className={`fas ${isSyncingSheets ? 'fa-spinner fa-spin' : 'fa-play'} text-xs`}></i>
                  <span>{isAr ? 'مزامنة الآن' : 'Şimdi Eşitle'}</span>
                </button>
              </div>
            </div>

            {/* Vapi Voice Assistant Card */}
            <div className="bg-slate-50/80 p-3.5 rounded-xl border border-slate-200/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-orange-500/10 text-orange-600 flex items-center justify-center text-sm font-black">
                    🎙️
                  </div>
                  <div>
                    <h3 className="text-xs font-black text-slate-900">Vapi Voice AI Assistant</h3>
                    <p className="text-[10px] text-slate-500 leading-snug">{isAr ? 'المساعد الصوتي الذكي في الموقع' : 'Sesli yapay zeka asistanı'}</p>
                  </div>
                </div>

                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.vapiVoice.enabled}
                    onChange={(e) => setSettings({
                      ...settings,
                      vapiVoice: { ...settings.vapiVoice, enabled: e.target.checked }
                    })}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-orange-500"></div>
                </label>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  Vapi Assistant ID:
                </label>
                <input
                  type="text"
                  value={settings.vapiVoice.assistantId}
                  onChange={(e) => setSettings({
                    ...settings,
                    vapiVoice: { ...settings.vapiVoice, assistantId: e.target.value }
                  })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-mono text-slate-800"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  Vapi Public Key:
                </label>
                <input
                  type="text"
                  value={settings.vapiVoice.publicKey}
                  onChange={(e) => setSettings({
                    ...settings,
                    vapiVoice: { ...settings.vapiVoice, publicKey: e.target.value }
                  })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-mono text-slate-800"
                />
              </div>
            </div>

            {/* Google Search Console & SEO Indexing Card */}
            <div className="md:col-span-2 bg-slate-50/80 p-4 rounded-xl border border-slate-200/80 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-600 flex items-center justify-center text-sm font-black">
                    <i className="fab fa-google"></i>
                  </div>
                  <div>
                    <h3 className="text-xs font-black text-slate-900">
                      {isAr ? 'ربط Google Search Console وأرشفة محركات البحث' : 'Google Search Console & SEO Doğrulama'}
                    </h3>
                    <p className="text-[10px] text-slate-500 leading-snug">
                      {isAr
                        ? 'أدخل كود التحقق (HTML tag content) من أدوات مشرفي المواقع في جوجل ليتم حقنه تلقائياً في الموقع.'
                        : 'Google Search Console HTML doğrulama kodunu (content değeri) buraya girin.'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                  <a href="/sitemap.xml" target="_blank" rel="noopener noreferrer" className="px-2 py-1 rounded-md bg-white border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-700">
                    /sitemap.xml
                  </a>
                  <a href="/robots.txt" target="_blank" rel="noopener noreferrer" className="px-2 py-1 rounded-md bg-white border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-700">
                    /robots.txt
                  </a>
                  <a href="/llms.txt" target="_blank" rel="noopener noreferrer" className="px-2 py-1 rounded-md bg-white border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-700">
                    /llms.txt
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                    {isAr ? 'رمز تحقق Google Search Console (google-site-verification):' : 'Google Site Verification Kodu:'}
                  </label>
                  <input
                    type="text"
                    value={(settings.analytics as any)?.googleSiteVerification || ''}
                    onChange={(e) => setSettings({
                      ...settings,
                      analytics: {
                        ...settings.analytics,
                        googleSiteVerification: e.target.value.trim(),
                      } as any
                    })}
                    placeholder="e.g. abc123XYZ_google_verification_token"
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                    {isAr ? 'معرّف Google Analytics 4 (اختياري):' : 'Google Analytics 4 Measurement ID:'}
                  </label>
                  <input
                    type="text"
                    value={settings.analytics.gaMeasurementId}
                    onChange={(e) => setSettings({
                      ...settings,
                      analytics: { ...settings.analytics, gaMeasurementId: e.target.value.trim() }
                    })}
                    placeholder="G-XXXXXXXXXX"
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-800"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 🔔 TAB 6: ALERTS & NOTIFICATIONS (Compact) */}
      {/* ============================================================== */}
      {activeSubTab === 'alerts' && (
        <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-slate-200/90 shadow-2xs space-y-3">
          <div className="border-b border-slate-100 pb-2.5 flex items-center justify-between">
            <div>
              <h2 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
                <i className="fas fa-bell text-rose-600 text-xs"></i>
                <span>{isAr ? 'أصوات التنبيه والإشعارات اللحظية' : 'Bildirim ve Ses Ayarları'}</span>
              </h2>
              <p className="text-[10px] text-slate-500 mt-0.5">
                {isAr ? 'التحكم في تنبيهات ورود الطلبات الجديدة، مستوى الصوت، وإشعارات المتصفح' : 'Yeni sipariş sesli uyarıları ve bildirim kanalları'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <div className="p-3 bg-slate-50/80 rounded-xl border border-slate-200/80 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="text-[11px] font-black text-slate-900 flex items-center gap-1.5 truncate min-w-0">
                  <i className="fas fa-volume-up text-amber-500 text-xs"></i>
                  <span>{isAr ? 'رنين الطلب الجديد الفوري' : 'Yeni Sipariş Uyarısı'}</span>
                </h4>
                <p className="text-[9.5px] text-slate-500 mt-0.5 truncate">
                  {isAr ? 'إصدار صوت جرس مميز عند تسجيل أي طلب جديد' : 'Yeni sipariş geldiğinde zil çalar'}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleTestSound}
                  className="bg-amber-100 hover:bg-amber-200 text-amber-900 font-black text-[10px] py-1.5 px-2.5 rounded-lg transition cursor-pointer flex items-center gap-1"
                >
                  <i className="fas fa-play text-[11px]"></i>
                  <span>{isAr ? 'تجربة 🔔' : 'Test'}</span>
                </button>

                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.alertSettings.soundEnabled}
                    onChange={(e) => setSettings({
                      ...settings,
                      alertSettings: { ...settings.alertSettings, soundEnabled: e.target.checked }
                    })}
                    className="sr-only peer"
                  />
                  <div className="w-8 h-4.5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-amber-500"></div>
                </label>
              </div>
            </div>

            <div className="p-3 bg-slate-50/80 rounded-xl border border-slate-200/80 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="text-[11px] font-black text-slate-900 flex items-center gap-1.5 truncate min-w-0">
                  <i className="fas fa-paper-plane text-rose-500 text-xs"></i>
                  <span>{isAr ? 'إشعارات المتصفح المنبثقة (Web Push)' : 'Tarayıcı Anlık Bildirimleri'}</span>
                </h4>
                <p className="text-[9.5px] text-slate-500 mt-0.5 truncate">
                  {isAr ? 'ظهور إشعار منبثق حتى في حال كان المتصفح مصغراً' : 'Tarayıcı simge durumundayken bildirim'}
                </p>
              </div>

              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={settings.alertSettings.pushAlertsEnabled}
                  onChange={(e) => setSettings({
                    ...settings,
                    alertSettings: { ...settings.alertSettings, pushAlertsEnabled: e.target.checked }
                  })}
                  className="sr-only peer"
                />
                <div className="w-8 h-4.5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-rose-500"></div>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 🖨️ TAB 7: PRINTER & THERMAL RECEIPT SETTINGS */}
      {/* ============================================================== */}
      {activeSubTab === 'printer' && (
        <div className="bg-white rounded-2xl p-3.5 sm:p-4 border border-slate-200/90 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
                <i className="fas fa-print text-amber-500 text-xs"></i>
                <span>{isAr ? 'إعدادات ورشة الطباعة وإيصالات الفواتير الحرارية' : 'Yazıcı & Termal Fiş Ayarları'}</span>
              </h2>
              <p className="text-[10px] text-slate-500 mt-0.5">
                {isAr 
                  ? 'ضبط عرض طابعة الفواتير (80mm / 58mm / A4)، خيارات الطباعة التلقائية، ورويسة وخاتمة الفاتورة مع زر اختبار حقيقي.'
                  : 'Termal yazıcı genişliği, otomatik yazdırma ve fiş başlık ayarları.'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleTestPrintReceipt}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs py-2 px-3.5 rounded-xl transition shadow-xs flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <i className="fas fa-print"></i>
              <span>{isAr ? 'طباعة إيصال تجريبي 🖨️' : 'Test Fişi Yazdır'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* 1. Printer Type & Paper Width */}
            <div className="bg-slate-50/80 rounded-xl p-3.5 border border-slate-200/90 space-y-3">
              <h3 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                <i className="fas fa-sliders-h text-amber-600"></i>
                <span>{isAr ? 'نوع ومقاس ورق الطابعة الافتراضي' : 'Varsayılan Kağıt Boyutu'}</span>
              </h3>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-1">
                  {isAr ? 'مقاس إيصال الطابعة الحرارية:' : 'Yazıcı Fiş Genişliği:'}
                </label>
                <select
                  value={settings.printerSettings?.thermalWidth || '80mm'}
                  onChange={(e) => setSettings({
                    ...settings,
                    printerSettings: {
                      ...settings.printerSettings,
                      thermalWidth: e.target.value as any
                    }
                  })}
                  className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs font-bold text-slate-800"
                >
                  <option value="80mm">🖨️ 80mm Standard POS (المقاس المعياري للمطابع)</option>
                  <option value="58mm">📠 58mm Mini POS (طابعة الجيب / الإيصالات الصغيرة)</option>
                  <option value="A4">📄 A4 Sheet Invoice (صفحة A4 طباعة مكتبية كاملة)</option>
                  <option value="A5">📝 A5 Half Sheet (نصف صفحة A5)</option>
                </select>
              </div>

              <div className="space-y-2 pt-1 border-t border-slate-200/70">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    {isAr ? 'طباعة إيصال كاشير فورية عند بيع POS' : 'POS satışında otomatik yazdır'}
                  </span>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.printerSettings?.autoPrintOnPosSale ?? true}
                      onChange={(e) => setSettings({
                        ...settings,
                        printerSettings: {
                          ...settings.printerSettings,
                          autoPrintOnPosSale: e.target.checked
                        }
                      })}
                      className="sr-only peer"
                    />
                    <div className="w-8 h-4.5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-amber-500"></div>
                  </label>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    {isAr ? 'طباعة كود QR على الإيصال لرابط المتابعة' : 'Fiş üzerine Takip QR Kodu ekle'}
                  </span>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.printerSettings?.showQrCodeOnReceipt ?? true}
                      onChange={(e) => setSettings({
                        ...settings,
                        printerSettings: {
                          ...settings.printerSettings,
                          showQrCodeOnReceipt: e.target.checked
                        }
                      })}
                      className="sr-only peer"
                    />
                    <div className="w-8 h-4.5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-amber-500"></div>
                  </label>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    {isAr ? 'إظهار تفاصيل العربون والمتبقي على الإيصال' : 'Fişte kapora ve kalan bakiyeyi göster'}
                  </span>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.printerSettings?.showDepositAndBalanceOnReceipt ?? true}
                      onChange={(e) => setSettings({
                        ...settings,
                        printerSettings: {
                          ...settings.printerSettings,
                          showDepositAndBalanceOnReceipt: e.target.checked
                        }
                      })}
                      className="sr-only peer"
                    />
                    <div className="w-8 h-4.5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-3.5 after:w-3.5 after:transition-all peer-checked:bg-amber-500"></div>
                  </label>
                </div>
              </div>
            </div>

            {/* 2. Receipt Header & Footer Custom Copy */}
            <div className="bg-slate-50/80 rounded-xl p-3.5 border border-slate-200/90 space-y-3">
              <h3 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                <i className="fas fa-file-alt text-amber-600"></i>
                <span>{isAr ? 'نصوص رويسة وخاتمة إيصال الطباعة' : 'Fiş Başlık ve Alt Notları'}</span>
              </h3>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  {isAr ? 'عنوان ورويسة الإيصال (بالعربية):' : 'Fiş Başlığı (Arapça):'}
                </label>
                <input
                  type="text"
                  value={settings.printerSettings?.receiptHeaderTitleAr || ''}
                  onChange={(e) => setSettings({
                    ...settings,
                    printerSettings: {
                      ...settings.printerSettings,
                      receiptHeaderTitleAr: e.target.value
                    }
                  })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-800"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
                  {isAr ? 'ملاحظات الخاتمة والشروط (بالعربية):' : 'Fiş Alt Notu (Arapça):'}
                </label>
                <textarea
                  rows={2}
                  value={settings.printerSettings?.receiptFooterTextAr || ''}
                  onChange={(e) => setSettings({
                    ...settings,
                    printerSettings: {
                      ...settings.printerSettings,
                      receiptFooterTextAr: e.target.value
                    }
                  })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-800"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 🛡️ TAB 5: SECURE SERVER API VAULT & PUBLIC CONFIG SCRUBBER */}
      {/* ============================================================== */}
      {activeSubTab === 'apikeys' && (
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-zinc-200/90 shadow-2xs space-y-4">
          <div className="border-b border-zinc-100 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-zinc-900 flex items-center gap-2">
                <i className="fas fa-vault text-orange-500 text-xs"></i>
                <span>{isAr ? 'خزنة مفاتيح الـ API السرية (Server-Only API Vault)' : 'Güvenli Sunucu API Kasası (settings/api_vault)'}</span>
              </h2>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {isAr
                  ? 'لا يتم إرسال أو حفظ أي مفتاح سري في وثائق Firestore العامة. تُرسل الأسرار حصراً إلى الخادم وتُعرض حالة الضبط وآخر 4 خانات فقط.'
                  : 'Gizli anahtarlar asla genel Firestore belgelerine yazılmaz; yalnızca sunucu kasasına kaydedilir.'}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSaveVaultSecretsToServer}
              disabled={isSavingVault}
              className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white font-black text-xs rounded-xl transition cursor-pointer flex items-center gap-1.5 shrink-0 disabled:opacity-50"
            >
              <i className={`fas ${isSavingVault ? 'fa-spinner fa-spin' : 'fa-lock'}`}></i>
              <span>{isAr ? 'حفظ الأسرار في خزنة الخادم' : 'Sırları Sunucu Kasasına Kaydet'}</span>
            </button>
          </div>

          {/* Warning Banner (Section 2.4) */}
          <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-amber-950 text-xs">
              <i className="fas fa-exclamation-triangle text-amber-600 text-sm mt-0.5 shrink-0"></i>
              <div>
                <p className="font-black">
                  {isAr
                    ? 'إن كنت أدخلتَ أي مفتاح سابقاً فاعتبره مكشوفاً وبدّله لدى المزوّد'
                    : 'Daha önce genel ayarlara herhangi bir anahtar girdiyseniz ifşa olmuş sayın ve sağlayıcı panelinden yenileyin.'}
                </p>
                <p className="text-[11px] text-amber-800 mt-0.5">
                  {isAr
                    ? 'استخدم زر التنظيف لفحص ومسح أي مفاتيح أو أسرار قديمة من وثائق الإعدادات العامة (site_config / settings).'
                    : 'Genel yapılandırma belgelerindeki eski anahtarları temizlemek için aşağıdaki aracı kullanın.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleScrubPublicConfig}
              disabled={isScrubbingPublicConfig}
              className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 text-white font-black text-xs rounded-xl transition cursor-pointer flex items-center gap-1.5 shrink-0 disabled:opacity-50"
            >
              <i className={`fas ${isScrubbingPublicConfig ? 'fa-spinner fa-spin' : 'fa-broom'}`}></i>
              <span>{isAr ? 'تنظيف الإعدادات العامة من أي مفاتيح قديمة' : 'Genel Ayarlardaki Eski Anahtarları Temizle'}</span>
            </button>
          </div>

          {scrubReport && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-950 space-y-1">
              <div className="font-black flex items-center gap-1.5">
                <i className="fas fa-check-circle text-emerald-600"></i>
                <span>
                  {scrubReport.length === 0
                    ? (isAr ? 'الوثائق العامة نظيفة تماماً (0 مفاتيح سرية مكشوفة).' : 'Genel belgeler tamamen temiz (0 açık anahtar).')
                    : (isAr ? `تم تطهير وحذف المسارات التالية (${scrubReport.length}):` : `Temizlenen alanlar (${scrubReport.length}):`)}
                </span>
              </div>
              {scrubReport.length > 0 && (
                <ul className="list-disc list-inside font-mono text-[11px] text-emerald-800">
                  {scrubReport.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="space-y-4">
            {rotationSummary && (
              <div className={`rounded-xl border p-3 flex items-start justify-between gap-3 ${
                rotationSummary.needsRotationCount > 0
                  ? 'bg-amber-50/90 border-amber-200 text-amber-950'
                  : 'bg-zinc-50 border-zinc-200 text-zinc-800'
              }`}>
                <div className="space-y-0.5">
                  <p className="text-xs font-bold">
                    {rotationSummary.needsRotationCount > 0
                      ? (isAr
                          ? `تنبيه تدوير المفاتيح: يوجد ${formatNumberLatin(rotationSummary.needsRotationCount)} مفتاح سري مضى عليه أكثر من ${formatNumberLatin(rotationSummary.thresholdDays)} يوماً`
                          : `Anahtar Rotasyon Uyarısı: ${formatNumberLatin(rotationSummary.needsRotationCount)} gizli anahtar ${formatNumberLatin(rotationSummary.thresholdDays)} günden eski`)
                      : (isAr
                          ? `سياسة تدوير المفاتيح السرية (كل ${formatNumberLatin(rotationSummary.thresholdDays)} يوماً): جميع المفاتيح ضمن المدة الآمنة`
                          : `Anahtar Rotasyon Politikası (${formatNumberLatin(rotationSummary.thresholdDays)} gün): Tüm anahtarlar güncel`)}
                  </p>
                  <p className="text-[11px] opacity-80">
                    {rotationSummary.lastUpdated
                      ? (isAr
                          ? `آخر تحديث للخزنة: ${formatDateLatin(rotationSummary.lastUpdated, lang)} — أقدم مفتاح: ${formatNumberLatin(rotationSummary.oldestKeyDays)} يوم`
                          : `Son güncelleme: ${formatDateLatin(rotationSummary.lastUpdated, lang)} — En eski anahtar: ${formatNumberLatin(rotationSummary.oldestKeyDays)} gün`)
                      : (isAr
                          ? 'أدخل المفاتيح المحدّثة أدناه واضغط حفظ لتسجيل تاريخ التدوير تلقائياً.'
                          : 'Rotasyon tarihini kaydetmek için güncellenmiş anahtarları aşağıdan kaydedin.')}
                  </p>
                </div>
              </div>
            )}

            {/* 1. AI, Maps & Currencies */}
            <div className="space-y-2">
              <h3 className="text-xs font-black text-slate-800 flex items-center gap-2">
                <i className="fas fa-brain text-purple-600" />
                <span>{isAr ? 'الذكاء الاصطناعي والخرائط وأسعار الصرف' : 'Yapay Zeka, Haritalar ve Döviz'}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {[
                  {
                    key: 'geminiApiKey',
                    statusKey: 'GEMINI_API_KEY',
                    title: 'Google Gemini API Key',
                    service: 'GEMINI_API_KEY',
                    desc: isAr ? 'مفتاح الذكاء الاصطناعي على الخادم' : 'Sunucu tarafı Gemini AI anahtarı',
                    websiteUrl: 'https://aistudio.google.com/app/apikey',
                    websiteName: 'Google AI Studio',
                  },
                  {
                    key: 'googleMapsServerKey',
                    statusKey: 'GOOGLE_MAPS_SERVER_KEY',
                    title: 'Google Maps Server Key',
                    service: 'GOOGLE_MAPS_SERVER_KEY',
                    desc: isAr ? 'مفتاح خرائط جوجل وتقدير المسافات' : 'Google Maps sunucu anahtarı',
                    websiteUrl: 'https://console.cloud.google.com/google/maps-apis/credentials',
                    websiteName: 'Google Cloud Console',
                  },
                  {
                    key: 'exchangeRateApiKey',
                    statusKey: 'EXCHANGE_RATE_API_KEY',
                    title: 'Exchange Rate API Key',
                    service: 'EXCHANGE_RATE_API_KEY',
                    desc: isAr ? 'مفتاح تحديث أسعار العملات التلقائي' : 'Otomatik kur güncelleme anahtarı',
                    websiteUrl: 'https://www.exchangerate-api.com/',
                    websiteName: 'ExchangeRate-API',
                  },
                ].map((item) => {
                  const st = vaultStatus[item.statusKey];
                  const isActive = Boolean(st?.configured);
                  return (
                    <div
                      key={item.key}
                      className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 transition ${
                        isActive ? 'bg-emerald-50/40 border-emerald-300/80' : 'bg-zinc-50/80 border-zinc-200'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="bg-zinc-200/80 text-zinc-800 text-[10px] font-mono font-black px-2 py-0.5 rounded-md truncate">
                            {item.service}
                          </span>
                          <span className={`inline-flex items-center gap-1.5 text-[11px] font-black px-2 py-0.5 rounded-full shrink-0 ${
                            isActive
                              ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                              : 'bg-zinc-200 text-zinc-600'
                          }`}>
                            <span className={`w-2 h-2 rounded-full ${
                              isActive ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.95)] animate-pulse' : 'bg-zinc-400'
                            }`} />
                            <span>
                              {isActive ? (isAr ? `نشط (${st.masked})` : `Aktif (${st.masked})`) : (isAr ? 'غير مضبوط' : 'Ayarlanmadı')}
                            </span>
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-xs font-black text-zinc-900 truncate">{item.title}</h4>
                          <a
                            href={item.websiteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={item.websiteUrl}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-black transition shrink-0"
                          >
                            <span>{item.websiteName}</span>
                            <span aria-hidden="true">↗</span>
                          </a>
                        </div>
                        <p className="text-[10px] text-zinc-500">{item.desc}</p>
                      </div>
                      <input
                        type="password"
                        value={(vaultInputs as any)[item.key] || ''}
                        placeholder={st?.masked || (isAr ? 'أدخل المفتاح الجديد لإرساله للخزنة...' : 'Yeni anahtarı girin...')}
                        onChange={(e) => setVaultInputs({ ...vaultInputs, [item.key]: e.target.value })}
                        className="w-full bg-white border border-zinc-300 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-900"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 2. Email, WhatsApp & Telegram */}
            <div className="space-y-2">
              <h3 className="text-xs font-black text-slate-800 flex items-center gap-2">
                <i className="fas fa-paper-plane text-sky-600" />
                <span>{isAr ? 'البريد الإلكتروني وتنبيهات تيليجرام وواتساب' : 'E-posta, WhatsApp ve Telegram'}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  {
                    key: 'resendApiKey',
                    statusKey: 'RESEND_API_KEY',
                    title: 'Resend Email API Key',
                    service: 'RESEND_API_KEY',
                    desc: isAr ? 'إرسال إشعارات البريد الإلكتروني الرسمية' : 'Resend e-posta anahtarı',
                    editable: true,
                    websiteUrl: 'https://resend.com/api-keys',
                    websiteName: 'Resend',
                  },
                  {
                    key: 'whatsappBusinessToken',
                    statusKey: 'WHATSAPP_BUSINESS_TOKEN',
                    title: 'WhatsApp Business Token',
                    service: 'WHATSAPP_BUSINESS_TOKEN',
                    desc: isAr ? 'ربط رسائل واتساب السحابية' : 'WhatsApp Cloud Token',
                    editable: true,
                    websiteUrl: 'https://developers.facebook.com/apps',
                    websiteName: 'Meta Portal',
                  },
                  {
                    key: 'telegramBotToken',
                    statusKey: 'TELEGRAM_BOT_TOKEN',
                    title: 'Telegram Bot Token',
                    service: 'TELEGRAM_BOT_TOKEN',
                    desc: isAr ? 'الصق توكن البوت هنا أو أدِره من تبويب تيليجرام' : 'Bot Token buraya yapıştırın',
                    editable: true,
                    isSecret: true,
                    openTelegramTab: true,
                    websiteUrl: 'https://t.me/BotFather',
                    websiteName: '@BotFather',
                  },
                  {
                    key: 'telegramChatId',
                    statusKey: 'TELEGRAM_CHAT_ID',
                    title: 'Telegram Admin Chat ID',
                    service: 'TELEGRAM_CHAT_ID',
                    desc: isAr ? 'معرّف استقبال تنبيهات المدير' : 'Yönetici bildirim hesabı',
                    editable: true,
                    isSecret: false,
                    openTelegramTab: true,
                    websiteUrl: 'https://t.me/userinfobot',
                    websiteName: '@userinfobot',
                  },
                ].map((item: any) => {
                  const st = vaultStatus[item.statusKey];
                  const isActive = Boolean(st?.configured);
                  return (
                    <div
                      key={item.key}
                      className={`p-3.5 rounded-xl border flex flex-col justify-between gap-2.5 transition ${
                        isActive ? 'bg-emerald-50/40 border-emerald-300/80' : 'bg-zinc-50/80 border-zinc-200'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="bg-zinc-200/80 text-zinc-800 text-[10px] font-mono font-black px-2 py-0.5 rounded-md truncate">
                            {item.service}
                          </span>
                          <span className={`inline-flex items-center gap-1.5 text-[11px] font-black px-2 py-0.5 rounded-full shrink-0 ${
                            isActive
                              ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                              : 'bg-zinc-200 text-zinc-600'
                          }`}>
                            <span className={`w-2 h-2 rounded-full ${
                              isActive ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.95)] animate-pulse' : 'bg-zinc-400'
                            }`} />
                            <span>
                              {isActive ? (isAr ? `نشط (${st.masked})` : `Aktif (${st.masked})`) : (isAr ? 'غير مضبوط' : 'Ayarlanmadı')}
                            </span>
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-xs font-black text-zinc-900 truncate">{item.title}</h4>
                          <a
                            href={item.websiteUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={item.websiteUrl}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-black transition shrink-0"
                          >
                            <span>{item.websiteName}</span>
                            <span aria-hidden="true">↗</span>
                          </a>
                        </div>
                        <p className="text-[10px] text-zinc-500">{item.desc}</p>
                      </div>
                      <div className="space-y-1.5">
                        <input
                          type={item.isSecret === false ? 'text' : 'password'}
                          value={(vaultInputs as any)[item.key] || ''}
                          placeholder={st?.masked || (isAr ? 'أدخل القيمة الجديدة...' : 'Yeni değer girin...')}
                          onChange={(e) => setVaultInputs({ ...vaultInputs, [item.key]: e.target.value })}
                          className="w-full bg-white border border-zinc-300 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-900"
                        />
                        {item.openTelegramTab && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSubTab('errors');
                              void fetchAdminErrorLog();
                            }}
                            className="w-full py-1 px-2 rounded-lg bg-white hover:bg-sky-50 border border-slate-200 text-[10px] font-bold text-sky-700 transition cursor-pointer"
                          >
                            {isAr ? 'خيارات البوت المتقدمة في تبويب تيليجرام ↗' : 'Telegram Sekmesinde Gelişmiş Ayarlar ↗'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3. Media CDN & Subsite Webhooks */}
            <div className="space-y-2">
              <h3 className="text-xs font-black text-slate-800 flex items-center gap-2">
                <i className="fas fa-cloud text-teal-600" />
                <span>{isAr ? 'سحابة الوسائط (Cloudinary) والمزامنة السرية' : 'Medya CDN ve Senkronizasyon Sırları'}</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
                {[
                  {
                    key: 'cloudinaryCloudName',
                    statusKey: 'CLOUDINARY_CLOUD_NAME',
                    title: 'Cloudinary Cloud Name',
                    service: 'CLOUDINARY_CLOUD_NAME',
                    isSecret: false,
                    websiteUrl: 'https://console.cloudinary.com/settings/api-keys',
                    websiteName: 'Cloudinary',
                  },
                  {
                    key: 'cloudinaryApiKey',
                    statusKey: 'CLOUDINARY_API_KEY',
                    title: 'Cloudinary API Key',
                    service: 'CLOUDINARY_API_KEY',
                    isSecret: true,
                    websiteUrl: 'https://console.cloudinary.com/settings/api-keys',
                    websiteName: 'Cloudinary',
                  },
                  {
                    key: 'cloudinaryApiSecret',
                    statusKey: 'CLOUDINARY_API_SECRET',
                    title: 'Cloudinary Secret',
                    service: 'CLOUDINARY_API_SECRET',
                    isSecret: true,
                    websiteUrl: 'https://console.cloudinary.com/settings/api-keys',
                    websiteName: 'Cloudinary',
                  },
                  {
                    key: 'saasSecretKey',
                    statusKey: 'SAAS_SECRET_KEY',
                    title: 'SaaS Webhook Secret',
                    service: 'SAAS_SECRET_KEY',
                    isSecret: true,
                    websiteUrl: '',
                    websiteName: isAr ? 'داخلي بالمتجر' : 'Dahili',
                  },
                  {
                    key: 'sheetsWebhookSecret',
                    statusKey: 'SHEETS_WEBHOOK_SECRET',
                    title: 'Sheets Webhook Secret',
                    service: 'SHEETS_WEBHOOK_SECRET',
                    isSecret: true,
                    websiteUrl: 'https://script.google.com/',
                    websiteName: 'Apps Script',
                  },
                ].map((item) => {
                  const st = vaultStatus[item.statusKey];
                  const isActive = Boolean(st?.configured);
                  return (
                    <div
                      key={item.key}
                      className={`p-3 rounded-xl border flex flex-col justify-between gap-2 transition ${
                        isActive ? 'bg-emerald-50/40 border-emerald-300/80' : 'bg-zinc-50/80 border-zinc-200'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className={`inline-flex items-center gap-1.5 text-[10px] font-black px-2 py-0.5 rounded-full ${
                            isActive
                              ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                              : 'bg-zinc-200 text-zinc-600'
                          }`}>
                            <span className={`w-2 h-2 rounded-full ${
                              isActive ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.95)]' : 'bg-zinc-400'
                            }`} />
                            <span>
                              {isActive ? (isAr ? `نشط ${st.masked}` : `Aktif ${st.masked}`) : (isAr ? 'غير مضبوط' : 'Yok')}
                            </span>
                          </span>
                          {item.websiteUrl ? (
                            <a
                              href={item.websiteUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={item.websiteUrl}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-teal-50 text-teal-700 border border-teal-200 text-[10px] font-black transition shrink-0"
                            >
                              <span>{item.websiteName}</span>
                              <span aria-hidden="true">↗</span>
                            </a>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-500 border border-zinc-200 text-[10px] font-bold shrink-0">
                              {item.websiteName}
                            </span>
                          )}
                        </div>
                        <h4 className="text-xs font-black text-zinc-900 truncate">{item.title}</h4>
                        <div className="text-[10px] font-mono text-zinc-400 truncate">{item.service}</div>
                      </div>
                      <input
                        type={item.isSecret ? 'password' : 'text'}
                        value={(vaultInputs as any)[item.key] || ''}
                        placeholder={st?.masked || (isAr ? 'أدخل القيمة...' : 'Değer girin...')}
                        onChange={(e) => setVaultInputs({ ...vaultInputs, [item.key]: e.target.value })}
                        className="w-full bg-white border border-zinc-300 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-900"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 4. Payment Gateway Secrets Live Status */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-black text-slate-900 flex items-center gap-2">
                  <i className="fas fa-shield-alt text-emerald-600" />
                  <span>{isAr ? 'حالة المفاتيح السرية لبوابات الدفع الإلكتروني' : 'Ödeme Ağ Geçitleri Gizli Anahtar Durumu'}</span>
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  <a
                    href="https://merchant.iyzipay.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-black transition"
                  >
                    iyzico ↗
                  </a>
                  <a
                    href="https://www.paytr.com/magaza"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-black transition"
                  >
                    PayTR ↗
                  </a>
                  <a
                    href="https://dashboard.stripe.com/apikeys"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2 py-1 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-black transition"
                  >
                    Stripe ↗
                  </a>
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('payments')}
                    className="px-3 py-1 rounded-lg bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-black transition cursor-pointer"
                  >
                    {isAr ? 'تعديل مفاتيح الدفع ↗' : 'Ödeme Ayarlarına Git ↗'}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                {[
                  { key: 'IYZICO_API_KEY', label: 'Iyzico Key' },
                  { key: 'IYZICO_SECRET_KEY', label: 'Iyzico Secret' },
                  { key: 'PAYTR_MERCHANT_ID', label: 'PayTR ID' },
                  { key: 'PAYTR_MERCHANT_KEY', label: 'PayTR Key' },
                  { key: 'PAYTR_MERCHANT_SALT', label: 'PayTR Salt' },
                  { key: 'STRIPE_SECRET_KEY', label: 'Stripe Secret' },
                  { key: 'STRIPE_WEBHOOK_SECRET', label: 'Stripe Webhook' },
                ].map((gw) => {
                  const st = vaultStatus[gw.key];
                  const isActive = Boolean(st?.configured);
                  return (
                    <div
                      key={gw.key}
                      className={`p-2 rounded-lg border text-center space-y-1 ${
                        isActive ? 'bg-emerald-50 border-emerald-200' : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1.5 text-[10px] font-black text-slate-800">
                        <span className={`w-2 h-2 rounded-full ${
                          isActive ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-slate-300'
                        }`} />
                        <span className="truncate">{gw.label}</span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-500">
                        {isActive ? st.masked : (isAr ? 'غير مضبوط' : 'Yok')}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 🛡️ TAB 8: ZERO-QUOTA BACKUP, RESTORE & MIGRATION READINESS HUB */}
      {/* ============================================================== */}
      {activeSubTab === 'backup' && (
        <div className="space-y-4">
          {/* 1. Executive Header + Zero-Read Engine Status Banner */}
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                    <i className="fas fa-shield-alt text-emerald-600"></i>
                    <span>{isAr ? 'مركز النسخ الاحتياطي والاستعادة وجاهزية النقل' : 'Yedekleme, Geri Yükleme ve Taşıma Merkezi'}</span>
                  </h2>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-black">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                    <span>{isAr ? 'صفر استهلاك قراءات (0 Firestore Reads)' : '0 Firestore Okuma Tüketimi'}</span>
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {isAr
                    ? 'تصدير واستيراد كامل بيانات المتجر، الإعدادات، وهيكل النقل بضغطة زر من الذاكرة الفورية دون استهلاك حصة قاعدة البيانات أو الدخول إلى Firebase Console.'
                    : 'Veritabanı kotası harcamadan tek tıkla tam yedekleme, geri yükleme ve yeni sunucuya taşıma.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isSuperAdminOnly && (
                  <button
                    type="button"
                    onClick={() => void handleDownloadLiveFirestoreBackup()}
                    disabled={isDownloadingLiveFirestoreBackup}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs transition cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
                    title={
                      isAr
                        ? 'تصدير نسخة احتياطية JSON من Firestore مباشرة مع المجموعات الفرعية (قراءة فقط وبدون كلمات مرور أو مفاتيح سرية)'
                        : 'Firestore veritabanını alt koleksiyonlarıyla birlikte salt okunur JSON olarak indir (gizli anahtarlar hariç)'
                    }
                  >
                    <i className={`fas ${isDownloadingLiveFirestoreBackup ? 'fa-spinner fa-spin' : 'fa-download'} text-[11px]`}></i>
                    <span>
                      {isDownloadingLiveFirestoreBackup
                        ? (isAr ? 'جاري التصدير...' : 'İndiriliyor...')
                        : (isAr ? 'تنزيل نسخة احتياطية' : 'Yedek İndir')}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void fetchBackupHubStatus()}
                  disabled={isLoadingBackupsHub}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-black text-xs transition cursor-pointer flex items-center gap-1.5"
                >
                  <i className={`fas fa-sync-alt text-[11px] ${isLoadingBackupsHub ? 'fa-spin' : ''}`}></i>
                  <span>{isAr ? 'تحديث الأرشيف' : 'Arşivi Yenile'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    localStorage.removeItem('alaa_site_config');
                    showToast?.(isAr ? 'تم تفريغ الذاكرة المؤقتة للمتصفح بنجاح 🧹' : 'Önbellek temizlendi 🧹', 'success');
                    setTimeout(() => window.location.reload(), 600);
                  }}
                  className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-black text-xs transition cursor-pointer flex items-center gap-1.5"
                >
                  <i className="fas fa-broom text-[11px] text-amber-600"></i>
                  <span>{isAr ? 'تفريغ كاش المتصفح' : 'Tarayıcı Önbelleği'}</span>
                </button>
              </div>
            </div>

            {/* Summary KPI Cards: Backups Count, Latest Backup Date, Total Archive Size, Auto Daily Status */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center text-sm shrink-0">
                  <i className="fas fa-archive"></i>
                </div>
                <div>
                  <div className="text-[11px] font-bold text-slate-500">
                    {isAr ? 'عدد النسخ المحفوظة' : 'Kayıtlı Yedek Sayısı'}
                  </div>
                  <div className="text-base font-black text-slate-900">
                    {savedBackups.length} <span className="text-[11px] font-bold text-slate-400">/ 15</span>
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center text-sm shrink-0">
                  <i className="fas fa-clock"></i>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-slate-500">
                    {isAr ? 'تاريخ آخر نسخة' : 'Son Yedek Tarihi'}
                  </div>
                  <div className="text-xs font-black text-slate-900 truncate" dir="ltr">
                    {latestBackupAt
                      ? formatDateTimeLatin(latestBackupAt, lang, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit'
                        })
                      : (isAr ? 'لا يوجد بعد' : 'Yok')}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center text-sm shrink-0">
                  <i className="fas fa-hdd"></i>
                </div>
                <div>
                  <div className="text-[11px] font-bold text-slate-500">
                    {isAr ? 'إجمالي حجم الأرشيف' : 'Toplam Arşiv Boyutu'}
                  </div>
                  <div className="text-sm font-black text-slate-900" dir="ltr">
                    {formatByteSize(totalBackupsSizeBytes)}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center text-sm shrink-0">
                  <i className="fas fa-calendar-check"></i>
                </div>
                <div>
                  <div className="text-[11px] font-bold text-emerald-800">
                    {isAr ? 'النسخ التلقائي اليومي' : 'Günlük Otomatik Yedek'}
                  </div>
                  <div className="text-xs font-black text-emerald-950 flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                    <span>{isAr ? 'مفعل (0 قراءة/يومياً)' : 'Aktif (0 Okuma)'}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Three One-Click Export Action Cards (Full Backup, Project Settings, Store Structure) */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 pt-1">
              {/* Card A: Full Backup */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 text-white border border-slate-800 flex flex-col justify-between gap-3 shadow-xs">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-[10px] font-black">
                      {isAr ? '1. شامل (Full JSON)' : '1. Tam Yedek'}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">0 Reads</span>
                  </div>
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <i className="fas fa-database text-amber-400"></i>
                    <span>{isAr ? 'تصدير نسخة احتياطية كاملة' : 'Tam Sistem Yedeği Dışa Aktar'}</span>
                  </h3>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {isAr
                      ? 'يشمل: المنتجات، الطلبات، المستخدمين، الإعدادات، الكوبونات، الموظفين، الباقات والعروض، ومحتوى الواجهة الرئيسية بصيغة JSON قابلة للاستيراد.'
                      : 'Ürünler, siparişler, kullanıcılar, ayarlar, kuponlar, personel, paketler ve ana sayfa içeriğini JSON olarak indirir.'}
                  </p>
                  <label className="flex items-center gap-2 pt-1 text-[11px] text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeExcelOnFullExport}
                      onChange={(e) => setIncludeExcelOnFullExport(e.target.checked)}
                      className="rounded border-slate-600 text-amber-500 focus:ring-amber-500"
                    />
                    <span>{isAr ? 'تنزيل جدول Excel إضافي مع نسخة الـ JSON' : 'JSON ile birlikte Excel tablosu da indir'}</span>
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCreateAndDownloadZeroReadBackup('full')}
                  disabled={isExportingBackup}
                  className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <i className={`fas ${activeExportScope === 'full' ? 'fa-spinner fa-spin' : 'fa-download'}`}></i>
                  <span>{isAr ? 'حفظ وتنزيل النسخة الكاملة' : 'Tam Yedeği Kaydet ve İndir'}</span>
                </button>
              </div>

              {/* Card B: Project Settings Export */}
              <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/90 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-black">
                      {isAr ? '2. الإعدادات (Settings JSON)' : '2. Proje Ayarları'}
                    </span>
                    <span className="text-[10px] font-mono text-emerald-700 font-bold">0 Reads</span>
                  </div>
                  <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <i className="fas fa-sliders-h text-blue-600"></i>
                    <span>{isAr ? 'تصدير إعدادات المشروع' : 'Proje Ayarlarını Dışa Aktar'}</span>
                  </h3>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {isAr
                      ? 'يشمل: Site Config، الإعدادات التجارية (Commercial Settings)، الإعدادات العامة (Public Settings)، تخصيصات الأقسام (Category Overrides)، ومحتوى CMS.'
                      : 'Site Config, Commercial Settings, Public Settings, Category Overrides ve CMS içeriğini dışa aktarır.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCreateAndDownloadZeroReadBackup('settings')}
                  disabled={isExportingBackup}
                  className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-black text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <i className={`fas ${activeExportScope === 'settings' ? 'fa-spinner fa-spin' : 'fa-file-code'}`}></i>
                  <span>{isAr ? 'تصدير إعدادات المشروع' : 'Proje Ayarlarını İndir'}</span>
                </button>
              </div>

              {/* Card C: Store Structure Export for Migration */}
              <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/90 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[10px] font-black">
                      {isAr ? '3. هيكل المتجر للنقل (Migration)' : '3. Mağaza Yapısı'}
                    </span>
                    <span className="text-[10px] font-mono text-emerald-700 font-bold">0 Reads</span>
                  </div>
                  <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                    <i className="fas fa-sitemap text-purple-600"></i>
                    <span>{isAr ? 'تصدير هيكل المتجر' : 'Mağaza Yapısını Dışa Aktar'}</span>
                  </h3>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {isAr
                      ? 'يشمل: الأقسام، المنتجات، الباقات، الشركاء، معرض الأعمال، والتقييمات — لنقل المتجر إلى Firebase جديد أو أي استضافة أخرى بدون فقدان البيانات.'
                      : 'Kategoriler, ürünler, paketler, iş ortakları, portföy ve değerlendirmeleri yeni sunucuya taşımak için dışa aktarır.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCreateAndDownloadZeroReadBackup('structure')}
                  disabled={isExportingBackup}
                  className="w-full py-2.5 px-4 bg-purple-600 hover:bg-purple-700 text-white font-black text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <i className={`fas ${activeExportScope === 'structure' ? 'fa-spinner fa-spin' : 'fa-boxes'}`}></i>
                  <span>{isAr ? 'تصدير هيكل المتجر' : 'Mağaza Yapısını İndir'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* 3. Import / Restore Backup Section with Dry-Run Preview */}
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
                  <i className="fas fa-file-import text-emerald-600"></i>
                  <span>{isAr ? 'استيراد واستعادة نسخة احتياطية (مع معاينة آمنة قبل التنفيذ)' : 'Yedek İçe Aktar ve Geri Yükle'}</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isAr
                    ? 'ارفع ملف نسخة احتياطية (.json) من جهازك أو اختر نسخة من الأرشيف بالأسفل. يقوم النظام تلقائياً بحفظ نسخة أمان احتياطية قبل تنفيذ أي استعادة.'
                    : 'Bilgisayarınızdan bir JSON yedek dosyası yükleyin veya aşağıdaki arşivden seçin.'}
                </p>
              </div>

              <label className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl transition cursor-pointer inline-flex items-center justify-center gap-2 shrink-0 shadow-2xs">
                <i className="fas fa-upload text-xs"></i>
                <span>{isAr ? 'استيراد نسخة احتياطية (JSON)' : 'Yedek Dosyası Seç (.json)'}</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleBackupFileSelectedForImport}
                  className="hidden"
                />
              </label>
            </div>

            {pendingRestoreBundle && (() => {
              const rawData = pendingRestoreBundle.data && typeof pendingRestoreBundle.data === 'object'
                ? pendingRestoreBundle.data
                : pendingRestoreBundle;
              const previewCounts = {
                products: Array.isArray(rawData.products) ? rawData.products.length : 0,
                curatedBundles: Array.isArray(rawData.curatedBundles) ? rawData.curatedBundles.length : 0,
                portfolio: Array.isArray(rawData.portfolio) ? rawData.portfolio.length : 0,
                storeReviews: Array.isArray(rawData.storeReviews) ? rawData.storeReviews.length : 0,
                partners: Array.isArray(rawData.partners)
                  ? rawData.partners.length
                  : (Array.isArray(rawData.siteConfig?.partnerLogos) ? rawData.siteConfig.partnerLogos.length : 0),
                orders: Array.isArray(rawData.orders) ? rawData.orders.length : 0,
                hasSiteConfig: Boolean(rawData.siteConfig || rawData.cmsContent),
                hasCategoryOverrides: Boolean(rawData.categoryOverrides || rawData.categories)
              };

              return (
                <div className="p-4 rounded-2xl bg-emerald-50/70 border-2 border-emerald-300 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-black">
                          {isAr ? 'معاينة قبل الاستعادة (Dry-Run)' : 'Geri Yükleme Önizlemesi'}
                        </span>
                        <span className="text-xs font-black text-slate-900 font-mono">{pendingRestoreFileName}</span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1">
                        {isAr
                          ? 'سيتم أخذ نسخة أمان تلقائية للوضع الحالي أولاً، ثم تحديث الكاش الفوري والواجهة مباشرة.'
                          : 'Önce mevcut durumun güvenlik yedeği alınacak, ardından veriler geri yüklenecektir.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingRestoreBundle(null);
                        setPendingRestoreFileName('');
                      }}
                      className="text-xs font-bold text-slate-500 hover:text-rose-600 cursor-pointer self-start sm:self-center"
                    >
                      {isAr ? 'إلغاء المعاينة ✕' : 'İptal ✕'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-xs">
                    <div className="p-2.5 bg-white rounded-xl border border-emerald-200">
                      <div className="text-[10px] text-slate-500 font-bold">{isAr ? 'المنتجات' : 'Ürünler'}</div>
                      <div className="text-sm font-black text-slate-900">{previewCounts.products}</div>
                    </div>
                    <div className="p-2.5 bg-white rounded-xl border border-emerald-200">
                      <div className="text-[10px] text-slate-500 font-bold">{isAr ? 'الباقات والعروض' : 'Paketler'}</div>
                      <div className="text-sm font-black text-slate-900">{previewCounts.curatedBundles}</div>
                    </div>
                    <div className="p-2.5 bg-white rounded-xl border border-emerald-200">
                      <div className="text-[10px] text-slate-500 font-bold">{isAr ? 'معرض الأعمال' : 'Portföy'}</div>
                      <div className="text-sm font-black text-slate-900">{previewCounts.portfolio}</div>
                    </div>
                    <div className="p-2.5 bg-white rounded-xl border border-emerald-200">
                      <div className="text-[10px] text-slate-500 font-bold">{isAr ? 'التقييمات' : 'Yorumlar'}</div>
                      <div className="text-sm font-black text-slate-900">{previewCounts.storeReviews}</div>
                    </div>
                    <div className="p-2.5 bg-white rounded-xl border border-emerald-200">
                      <div className="text-[10px] text-slate-500 font-bold">{isAr ? 'شعارات الشركاء' : 'Ortaklar'}</div>
                      <div className="text-sm font-black text-slate-900">{previewCounts.partners}</div>
                    </div>
                    <div className="p-2.5 bg-white rounded-xl border border-emerald-200">
                      <div className="text-[10px] text-slate-500 font-bold">{isAr ? 'إعدادات الواجهة والأقسام' : 'Site & Kategori'}</div>
                      <div className="text-xs font-black text-emerald-700">
                        {previewCounts.hasSiteConfig || previewCounts.hasCategoryOverrides
                          ? (isAr ? 'مشمولة ✓' : 'Dahil ✓')
                          : (isAr ? 'غير مشمولة' : 'Yok')}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={syncRestoreToFirestore}
                        onChange={(e) => setSyncRestoreToFirestore(e.target.checked)}
                        className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>
                        {isAr
                          ? 'مزامنة البيانات المستعادة مع Firestore أيضاً (بالإضافة إلى الكاش الفوري للخادم)'
                          : 'Geri yüklenen verileri Firestore ile de senkronize et'}
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={() => void handleExecuteRestoreBackup()}
                      disabled={isRestoringBackup}
                      className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-black text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <i className={`fas ${isRestoringBackup ? 'fa-spinner fa-spin' : 'fa-check-circle'} text-emerald-400`}></i>
                      <span>{isAr ? 'تأكيد واستعادة النسخة الاحتياطية الآن' : 'Geri Yüklemeyi Onayla ve Başlat'}</span>
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* 4. Saved Backups Archive Table (Count, Date, Size, Scope, Download / Restore / Delete) */}
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
                  <i className="fas fa-history text-blue-600"></i>
                  <span>{isAr ? 'أرشيف النسخ الاحتياطية المحفوظة (تلقائية ويدوية)' : 'Kayıtlı Yedekleme Arşivi'}</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isAr
                    ? 'تُحفظ النسخ الاحتياطية في قرص الخادم الدائم (server/data/backups) باستهلاك 0 قراءة Firestore، ويمكنك تنزيلها إلى جهازك أو Google Drive أو استعادتها في أي وقت.'
                    : 'Yedekler sunucu diskinde 0 Firestore okuma maliyetiyle saklanır; istediğiniz zaman indirebilir veya geri yükleyebilirsiniz.'}
                </p>
              </div>
              <span className="text-[11px] font-bold text-slate-500">
                {isAr ? `إجمالي النسخ: ${savedBackups.length}` : `Toplam: ${savedBackups.length}`}
              </span>
            </div>

            {savedBackups.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 space-y-2">
                <i className="fas fa-box-open text-2xl text-slate-400"></i>
                <p className="text-xs font-bold text-slate-600">
                  {isAr
                    ? 'لا توجد نسخ محفوظة في الأرشيف حالياً. اضغط على أي زر تصدير بالأعلى لإنشاء وحفظ أول نسخة فوراً.'
                    : 'Henüz kayıtlı yedek yok. İlk yedeği oluşturmak için yukarıdaki dışa aktarma butonlarından birine tıklayın.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-start border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 font-black text-[11px] bg-slate-50/80">
                      <th className="py-2.5 px-3 text-start">{isAr ? 'النسخة الاحتياطية / النوع' : 'Yedek / Tür'}</th>
                      <th className="py-2.5 px-3 text-start">{isAr ? 'تاريخ ووقت الإنشاء' : 'Oluşturulma Tarihi'}</th>
                      <th className="py-2.5 px-3 text-start">{isAr ? 'الحجم' : 'Boyut'}</th>
                      <th className="py-2.5 px-3 text-start">{isAr ? 'المحتويات' : 'İçerik'}</th>
                      <th className="py-2.5 px-3 text-end">{isAr ? 'إجراءات (تنزيل / استعادة / حذف)' : 'İşlemler'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {savedBackups.map((item) => {
                      const scopeBadge =
                        item.scope === 'settings'
                          ? { bg: 'bg-blue-50 text-blue-700 border-blue-200', label: isAr ? 'إعدادات المشروع' : 'Ayarlar' }
                          : item.scope === 'structure'
                          ? { bg: 'bg-purple-50 text-purple-700 border-purple-200', label: isAr ? 'هيكل المتجر للنقل' : 'Mağaza Yapısı' }
                          : { bg: 'bg-emerald-50 text-emerald-800 border-emerald-200', label: isAr ? 'نسخة شاملة' : 'Tam Yedek' };

                      const triggerBadge =
                        item.trigger === 'auto_daily'
                          ? (isAr ? 'تلقائية يومية' : 'Otomatik Günlük')
                          : item.trigger === 'pre_restore'
                          ? (isAr ? 'نسخة أمان قبل الاستعادة' : 'Geri Yükleme Öncesi')
                          : (isAr ? 'يدوية' : 'Manuel');

                      return (
                        <tr key={item.id} className="hover:bg-slate-50/80 transition">
                          <td className="py-3 px-3">
                            <div className="font-black text-slate-900">{item.labelAr}</div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              <span className={`px-2 py-0.5 rounded-md border text-[10px] font-black ${scopeBadge.bg}`}>
                                {scopeBadge.label}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold">
                                {triggerBadge}
                              </span>
                              <span className="text-[10px] font-mono text-slate-400">{item.fileName}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono text-[11px] text-slate-700" dir="ltr">
                            {formatDateTimeLatin(item.createdAt, lang, {
                              year: 'numeric',
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </td>
                          <td className="py-3 px-3 font-mono font-black text-slate-800" dir="ltr">
                            {formatByteSize(item.sizeBytes)}
                          </td>
                          <td className="py-3 px-3 text-[11px] text-slate-600">
                            <div className="flex flex-wrap gap-1.5">
                              {item.counts?.products > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                                  {formatNumberLatin(item.counts.products)} {isAr ? 'منتج' : 'ürün'}
                                </span>
                              )}
                              {item.counts?.curatedBundles > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                                  {formatNumberLatin(item.counts.curatedBundles)} {isAr ? 'باقة' : 'paket'}
                                </span>
                              )}
                              {item.counts?.portfolio > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                                  {formatNumberLatin(item.counts.portfolio)} {isAr ? 'عمل' : 'portföy'}
                                </span>
                              )}
                              {item.counts?.storeReviews > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-bold">
                                  {formatNumberLatin(item.counts.storeReviews)} {isAr ? 'تقييم' : 'yorum'}
                                </span>
                              )}
                              {item.counts?.hasSiteConfig && (
                                <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-bold">
                                  CMS + Settings
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-3 text-end">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleDownloadArchivedBackup(item)}
                                disabled={downloadingBackupId === item.id}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-black text-[11px] transition cursor-pointer flex items-center gap-1"
                                title={isAr ? 'تنزيل ملف JSON' : 'JSON İndir'}
                              >
                                <i className={`fas ${downloadingBackupId === item.id ? 'fa-spinner fa-spin' : 'fa-download'} text-[10px]`}></i>
                                <span>{isAr ? 'تنزيل' : 'İndir'}</span>
                              </button>
                              {isSuperAdmin && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleStageArchivedBackupForRestore(item)}
                                    disabled={downloadingBackupId === item.id}
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-black text-[11px] transition cursor-pointer flex items-center gap-1"
                                    title={isAr ? 'معاينة واستعادة هذه النسخة' : 'Bu Yedeği Geri Yükle'}
                                  >
                                    <i className="fas fa-undo-alt text-[10px]"></i>
                                    <span>{isAr ? 'استعادة' : 'Yükle'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteArchivedBackup(item)}
                                    disabled={deletingBackupId === item.id}
                                    className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-black text-[11px] transition cursor-pointer flex items-center gap-1"
                                    title={isAr ? 'حذف النسخة' : 'Sil'}
                                  >
                                    <i className={`fas ${deletingBackupId === item.id ? 'fa-spinner fa-spin' : 'fa-trash-alt'} text-[10px]`}></i>
                                    <span>{isAr ? 'حذف' : 'Sil'}</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Link Banner to Standalone Migration Readiness Screen */}
          <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
                <i className="fas fa-server"></i>
              </div>
              <div>
                <h3 className="text-xs font-black text-slate-900">
                  {isAr ? 'شاشة جاهزية النقل والاستضافة الخارجية أصبحت مستقلة' : 'Taşıma Hazırlığı ve Harici Sunucu Ayrı Ekrana Taşındı'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {isAr
                    ? 'اختر بيئة الاستضافة المستهدفة وراجع الخدمات وقائمة التحقق من التبويب المخصص.'
                    : 'Hedef sunucu seçenekleri ve taşıma adımları için özel sekmeyi açın.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveSubTab('migration');
                void fetchBackupHubStatus();
              }}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition cursor-pointer shrink-0"
            >
              {isAr ? 'فتح شاشة جاهزية النقل ↗' : 'Taşıma Hazırlığını Aç ↗'}
            </button>
          </div>

          {/* 6. SUPER ADMIN ONLY: Master Dummy Data Clean Slate Purge */}
          {isSuperAdmin && (
            <div className="p-4 bg-gradient-to-br from-rose-50 via-white to-amber-50/40 rounded-2xl border-2 border-rose-200 shadow-xs flex flex-col justify-between gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-rose-100">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-600 to-red-500 text-white flex items-center justify-center text-lg shadow-sm shrink-0">
                    <i className="fas fa-broom"></i>
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-black text-slate-900">
                        {isAr ? 'مسح البيانات التجريبية (تهيئة المتجر للإطلاق الحقيقي)' : 'Deneme Verilerini Temizle (Canlıya Hazırlık)'}
                      </h3>
                      <span className="px-2.5 py-0.5 text-[11px] font-black rounded-full bg-rose-600 text-white shadow-2xs">
                        {isAr ? 'Super Admin فقط' : 'Süper Yönetici'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      {isAr 
                        ? 'يعرض عدد المستندات، يطلب كتابة كلمة "تصفير" أو "حذف"، ثم يمسح المنتجات وتكاليفها والطلبات والفواتير والمصروفات المالية والعروض والسلات المشاركة والإشعارات مع حماية المشرفين والتصنيفات والإعدادات.'
                        : 'Belge sayılarını listeler, onay ister ve yönetici ile ayarları koruyarak ürünleri, siparişleri, finansal kayıtları ve deneme verilerini temizler.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleOpenPurgeModal}
                  className="py-2.5 px-5 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-2 shadow-sm shrink-0 active:scale-95"
                >
                  <i className="fas fa-trash-alt text-xs"></i>
                  <span>{isAr ? 'تصفير المتجر بالكامل' : 'Mağazayı Sıfırla'}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-2 bg-rose-50/70 rounded-lg border border-rose-100 flex items-center gap-2 text-rose-800">
                  <i className="fas fa-times-circle text-rose-500"></i>
                  <span>{isAr ? 'مسح المنتجات والتكاليف' : 'Ürünler & Maliyetler'}</span>
                </div>
                <div className="p-2 bg-rose-50/70 rounded-lg border border-rose-100 flex items-center gap-2 text-rose-800">
                  <i className="fas fa-times-circle text-rose-500"></i>
                  <span>{isAr ? 'مسح الفواتير والمصروفات' : 'Faturalar & Giderler'}</span>
                </div>
                <div className="p-2 bg-emerald-50 rounded-lg border border-emerald-200 flex items-center gap-2 text-emerald-800 font-bold">
                  <i className="fas fa-shield-check text-emerald-600"></i>
                  <span>{isAr ? 'حماية المعرض والباقات' : 'Portföy & Paketler Korunur'}</span>
                </div>
                <div className="p-2 bg-emerald-50 rounded-lg border border-emerald-200 flex items-center gap-2 text-emerald-800 font-bold">
                  <i className="fas fa-shield-check text-emerald-600"></i>
                  <span>{isAr ? 'حماية المشرفين والإعدادات' : 'Yöneticiler & Ayarlar'}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* 🚀 TAB 9: STANDALONE EXTERNAL HOSTING & MIGRATION READINESS */}
      {/* ============================================================== */}
      {activeSubTab === 'migration' && (
        <AdminMigrationReadiness
          lang={lang}
          isSuperAdmin={isSuperAdmin}
          vaultStatus={vaultStatus}
          ordersCount={orders.length}
          productsCount={products.length}
          usersCount={users.length}
          migrationServices={migrationServices}
          isLoadingStatus={isLoadingBackupsHub}
          onRefreshStatus={() => void fetchBackupHubStatus()}
          onOpenSubTab={(sub) => setActiveSubTab(sub)}
          showToast={showToast}
        />
      )}

      {/* ============================================================== */}
      {/* 📋 TAB 10: SYSTEM, FIREBASE & BROWSER ERROR LOG */}
      {/* ============================================================== */}
      {activeSubTab === 'errors' && (
        <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-2xs space-y-4">
          <div className="border-b border-slate-100 pb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black text-slate-900 flex items-center gap-2 leading-snug">
                <i className="fas fa-bug text-rose-600"></i>
                <span>{isAr ? 'سجل أخطاء السيرفر و Firebase والمتصفح' : 'Sunucu, Firebase ve Tarayıcı Hata Günlüğü'}</span>
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isAr
                  ? 'يعرض آخر الأخطاء المسجلة في السيرفر و Firebase والمتصفح (محفوظة تلقائياً) مع رقم الطلب المرجعي.'
                  : 'Sunucu, Firebase ve tarayıcı hatalarını kalıcı olarak zaman, yol ve referans koduyla listeler.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void fetchAdminErrorLog()}
                disabled={isLoadingErrorLog}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
              >
                <i className={`fas fa-sync-alt text-xs ${isLoadingErrorLog ? 'fa-spin' : ''}`}></i>
                <span>{isAr ? 'تحديث السجل' : 'Yenile'}</span>
              </button>
              {errorLogEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleClearAdminErrorLog()}
                  className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
                >
                  <i className="fas fa-trash-alt text-xs"></i>
                  <span>{isAr ? 'مسح السجل' : 'Günlüğü Temizle'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600">{isAr ? 'الأخطاء المسجلة:' : 'Kayıtlı Hatalar:'}</span>
              <span className="font-mono font-black text-sm text-slate-900 tabular-nums">{formatNumberLatin(errorLogEntries.length)}</span>
            </div>
            <div className="p-3 rounded-xl bg-rose-50/60 border border-rose-200/70 flex items-center justify-between">
              <span className="text-xs font-bold text-rose-800">{isAr ? 'أخطاء السيرفر:' : 'Sunucu (5xx):'}</span>
              <span className="font-mono font-black text-sm text-rose-700 tabular-nums">{formatNumberLatin(errorLogSummary.total5xx)}</span>
            </div>
            <div className="p-3 rounded-xl bg-orange-50/70 border border-orange-200/70 flex items-center justify-between">
              <span className="text-xs font-bold text-orange-900">{isAr ? 'أخطاء Firebase:' : 'Firebase Hataları:'}</span>
              <span className="font-mono font-black text-sm text-orange-800 tabular-nums">{formatNumberLatin(errorLogSummary.totalFirebaseErrors)}</span>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200/70 flex items-center justify-between">
              <span className="text-xs font-bold text-amber-900">{isAr ? 'أخطاء المتصفح:' : 'Tarayıcı Hataları:'}</span>
              <span className="font-mono font-black text-sm text-amber-800 tabular-nums">{formatNumberLatin(errorLogSummary.clientErrorReports)}</span>
            </div>
          </div>

          {/* Instant Telegram Alerts Status, Direct Setup & Test Card */}
          <div className="p-4 rounded-xl bg-sky-50/70 border border-sky-200/80 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-sky-500 text-white flex items-center justify-center shrink-0">
                  <i className="fab fa-telegram-plane text-base"></i>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-black text-slate-900">
                      {isAr ? 'ALAA REKLAM | مطبعة ووكالة علاء ريكلام (منصة تيليجرام للزبائن والموظفين والإدارة)' : 'ALAA REKLAM | Resmi Telegram Platformu (Müşteri, Personel & Yönetim)'}
                    </span>
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black ${telegramAlertConfigured ? 'bg-emerald-100 text-emerald-900 border border-emerald-300' : 'bg-amber-100 text-amber-800'}`}>
                      <span className={`w-2 h-2 rounded-full ${telegramAlertConfigured ? 'bg-emerald-500 shadow-[0_0_8px_#10b981]' : 'bg-amber-500'}`} />
                      <span>{telegramAlertConfigured ? (isAr ? 'متصل ونشط ✅' : 'Bağlı & Aktif ✅') : (isAr ? 'بانتظار لصق كود البوت أدناه' : 'Bot Token Bekleniyor')}</span>
                    </span>
                    {telegramBotUsername && (
                      <a
                        href={`https://t.me/${encodeURIComponent(telegramBotUsername)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        dir="ltr"
                        className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-white text-sky-700 border border-sky-200 hover:bg-sky-100 transition"
                      >
                        @{telegramBotUsername} ↗
                      </a>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    {isAr
                      ? 'يرسل لك إشعاراً فورياً بكل طلب جديد، ويرد تلقائياً على الزبائن بالعربية والتركية (الأسعار، المنتجات، وتتبع الطلبات برقم الطلب أو الجوال مع إرسال تحديثات مراحل الطباعة والشحن للزبون).'
                      : 'Yeni siparişleri size bildirir; müşterilere Arapça ve Türkçe fiyat, ürün ve anlık sipariş durumu yanıtı verir.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleTestTelegramAlert()}
                disabled={isTestingTelegramAlert}
                className="px-4 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shrink-0"
              >
                <i className={`fas ${isTestingTelegramAlert ? 'fa-spinner fa-spin' : 'fa-paper-plane'} text-xs`}></i>
                <span>{isAr ? 'حفظ واختبار تنبيه تيليجرام' : 'Kaydet ve Telegram Testi Gönder'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  {isAr ? '1. كود البوت الطويل (TELEGRAM_BOT_TOKEN):' : '1. Bot Token (TELEGRAM_BOT_TOKEN):'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={telegramBotTokenInput}
                  onFocus={() => {
                    if (telegramBotTokenInput.includes('•')) {
                      setTelegramBotTokenInput('');
                    }
                  }}
                  onBlur={() => {
                    if (!telegramBotTokenInput.trim() && telegramMaskedSaved) {
                      setTelegramBotTokenInput(telegramMaskedSaved);
                    }
                  }}
                  onChange={(e) => setTelegramBotTokenInput(e.target.value)}
                  placeholder={telegramAlertConfigured ? '•••••••••••••••••••• (محفوظ على السيرفر)' : '9183855353:AAGp...'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-sky-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  {isAr ? '2. رقم حسابك (TELEGRAM_CHAT_ID):' : '2. Hesap Numaranız (TELEGRAM_CHAT_ID):'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={telegramChatIdInput}
                  onChange={(e) => {
                    setTelegramChatIdInput(e.target.value);
                    setTelegramChatIdDirty(true);
                  }}
                  placeholder="5452246348"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            {/* Super Admin Direct Control Over Bot Name, Bio, Welcome Description & Custom Banner */}
            <div className="pt-2 border-t border-sky-200/70">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowTelegramBotProfileEditor((prev) => !prev)}
                  className="text-xs font-black text-sky-900 hover:text-sky-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <i className={`fas ${showTelegramBotProfileEditor ? 'fa-chevron-up' : 'fa-sliders-h'} text-sky-600`}></i>
                  <span>
                    {isAr
                      ? '⚙️ التحكم بمعلومات وهوية البوت من المتجر (خاص بالمدير — الاسم، الوصف، ورسالة الترحيب)'
                      : '⚙️ Mağazadan Telegram Bot Kimliği ve Karşılama Ayarları (Yönetici)'}
                  </span>
                </button>
              </div>

              {showTelegramBotProfileEditor && (
                <div className="mt-3 p-3.5 rounded-xl bg-white border border-sky-200 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        {isAr ? 'اسم البوت الظاهر للزبائن (Bot Name):' : 'Görünür Bot Adı (Name):'}
                      </label>
                      <input
                        type="text"
                        maxLength={64}
                        value={telegramBotProfile.botName}
                        onChange={(e) => setTelegramBotProfile((prev) => ({ ...prev, botName: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-900 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">
                        {isAr ? 'تنويه أو عرض ترحيبي أعلى القائمة الرئيسية (/start):' : 'Ana Menü (/start) Üst Duyuru / Kampanya:'}
                      </label>
                      <input
                        type="text"
                        maxLength={250}
                        placeholder={isAr ? 'مثال: 🎉 خصم 15% على مطبوعات الشركات هذا الأسبوع!' : 'Örn: 🎉 Kurumsal baskılarda %15 indirim!'}
                        value={telegramBotProfile.customWelcomeNote}
                        onChange={(e) => setTelegramBotProfile((prev) => ({ ...prev, customWelcomeNote: e.target.value }))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-sky-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      {isAr ? 'النبذة التعريفية في بروفايل البوت (About — حتى 120 حرفاً):' : 'Bot Profil Özeti (About — max 120 karakter):'}
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={telegramBotProfile.shortDescription}
                      onChange={(e) => setTelegramBotProfile((prev) => ({ ...prev, shortDescription: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      {isAr ? 'وصف شاشة الدخول قبل ضغط Start (Description — حتى 512 حرفاً):' : 'Giriş Ekranı Açıklaması (Description — max 512 karakter):'}
                    </label>
                    <textarea
                      rows={4}
                      maxLength={512}
                      value={telegramBotProfile.description}
                      onChange={(e) => setTelegramBotProfile((prev) => ({ ...prev, description: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-sky-500"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => void handleSaveTelegramBotProfile()}
                      disabled={isSavingTelegramBotProfile}
                      className="px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5"
                    >
                      <i className={`fas ${isSavingTelegramBotProfile ? 'fa-spinner fa-spin' : 'fa-save'}`}></i>
                      <span>
                        {isAr ? 'حفظ وتحديث معلومات البوت في تيليجرام فوراً' : 'Kaydet ve Telegram Botunu Güncelle'}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 👥 Super Admin Live Directory of Telegram Bot Customers (Phone Numbers) & One-Click Staff Permission Manager */}
            <div className="pt-2 border-t border-sky-200/70">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowTelegramUsersManager((prev) => !prev)}
                  className="text-xs font-black text-sky-900 hover:text-sky-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <i className={`fas ${showTelegramUsersManager ? 'fa-chevron-up' : 'fa-users-cog'} text-sky-600`}></i>
                  <span>
                    {isAr
                      ? `👥 سجل عملاء وموظفي البوت (${telegramRegisteredUsers.length}) — الأرقام المسجلة والتحكم بصلاحيات الموظفين بنقرة واحدة`
                      : `👥 Telegram Bot Müşterileri ve Personel Yetkileri (${telegramRegisteredUsers.length})`}
                  </span>
                </button>
              </div>

              {showTelegramUsersManager && (
                <div className="mt-3 p-3.5 rounded-xl bg-white border border-sky-200 space-y-3">
                  {/* 📢 One-Click Broadcast Offer/Discount to All Registered Telegram Customers */}
                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
                    <div className="text-xs font-black text-amber-950 flex items-center gap-1.5">
                      <i className="fas fa-bullhorn text-amber-600"></i>
                      <span>
                        {isAr
                          ? `📢 إرسال عرض أو خصم جماعي لكل عملاء البوت (${telegramRegisteredUsers.length} عميل مسجل)`
                          : `📢 Tüm Bot Müşterilerine Toplu Kampanya Gönder (${telegramRegisteredUsers.length})`}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-700 mb-1">
                          {isAr ? 'عنوان العرض (اختياري):' : 'Kampanya Başlığı:'}
                        </label>
                        <input
                          type="text"
                          placeholder={isAr ? 'مثال: 🔥 عرض خاص لنهاية الأسبوع!' : 'Örn: 🔥 Hafta Sonu İndirimi!'}
                          value={tgBroadcastTitle}
                          onChange={(e) => setTgBroadcastTitle(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs text-slate-900"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold text-slate-700 mb-1">
                          {isAr ? 'نص العرض / الخصم الذي سيصل للزبائن في تيليجرام:' : 'Müşterilere Gönderilecek Mesaj:'}
                        </label>
                        <input
                          type="text"
                          placeholder={
                            isAr
                              ? 'مثال: خصم 20% على جميع الكروت الشخصية واللوحات المضيئة عند الطلب اليوم من المتجر!'
                              : 'Örn: Bugün verilen tüm kartvizit ve tabela siparişlerinde %20 indirim!'
                          }
                          value={tgBroadcastMessage}
                          onChange={(e) => setTgBroadcastMessage(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs text-slate-900"
                        />
                      </div>
                      <div>
                        <button
                          type="button"
                          disabled={isSendingTgBroadcast || !tgBroadcastMessage.trim()}
                          onClick={() => void handleSendTelegramBroadcast()}
                          className="w-full py-1.5 px-3 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-lg text-xs font-black transition cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <i className={`fas ${isSendingTgBroadcast ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`}></i>
                          <span>{isAr ? 'إرسال العرض للجميع 🚀' : 'Herkese Gönder 🚀'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    {isAr
                      ? 'أي زبون يضغط Start في البوت يُسجل هنا تلقائياً كعميل في المتجر. بصفتك المدير العام الوحيد (علاء)، يمكنك ترقية أي حساب إلى موظف أو إيقاف صلاحيته بنقرة واحدة.'
                      : 'Bota giren tüm müşteriler otomatik olarak burada listelenir. Tek tıkla personel yetkisi verebilir veya durdurabilirsiniz.'}
                  </p>

                  {/* Quick Add / Grant Permission by Chat ID & Phone */}
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-700 mb-1">
                        {isAr ? 'معرّف تيليجرام (Chat ID):' : 'Telegram Chat ID:'}
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        placeholder="مثال: 681920314"
                        value={newTgUserChatId}
                        onChange={(e) => setNewTgUserChatId(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-700 mb-1">
                        {isAr ? 'اسم الموظف / العميل:' : 'Ad Soyad:'}
                      </label>
                      <input
                        type="text"
                        placeholder={isAr ? 'مثال: أحمد (مبيعات)' : 'Örn: Ahmet'}
                        value={newTgUserName}
                        onChange={(e) => setNewTgUserName(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-700 mb-1">
                        {isAr ? 'رقم الجوال (اختياري):' : 'Telefon:'}
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        placeholder="0536..."
                        value={newTgUserPhone}
                        onChange={(e) => setNewTgUserPhone(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-700 mb-1">
                        {isAr ? 'الصلاحية في البوت:' : 'Yetki:'}
                      </label>
                      <select
                        value={newTgUserRole}
                        onChange={(e) => setNewTgUserRole(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900"
                      >
                        <option value="sales">{isAr ? '💼 موظف مبيعات (Sales)' : '💼 Satış'}</option>
                        <option value="designer">{isAr ? '🎨 مصمم جرافيك (Designer)' : '🎨 Tasarımcı'}</option>
                        <option value="production">{isAr ? '🏭 مسؤول مطبعة وإنتاج' : '🏭 Üretim'}</option>
                        <option value="support">{isAr ? '🎧 دعم فني وخدمة عملاء' : '🎧 Destek'}</option>
                        <option value="finance">{isAr ? '💰 محاسب ومالية' : '💰 Muhasebe'}</option>
                        <option value="customer">{isAr ? '🛍️ زبون عادي (Customer)' : '🛍️ Müşteri'}</option>
                      </select>
                    </div>
                    <div>
                      <button
                        type="button"
                        disabled={isUpdatingTelegramUserRole || !newTgUserChatId.trim()}
                        onClick={() => {
                          void handleUpdateTelegramUserRole({
                            chatId: newTgUserChatId.trim(),
                            name: newTgUserName.trim() || undefined,
                            phone: newTgUserPhone.trim() || undefined,
                            role: newTgUserRole,
                            isStaffActive: newTgUserRole !== 'customer',
                          });
                          setNewTgUserChatId('');
                          setNewTgUserName('');
                          setNewTgUserPhone('');
                        }}
                        className="w-full py-1.5 px-3 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-lg text-xs font-black transition cursor-pointer flex items-center justify-center gap-1"
                      >
                        <i className="fas fa-user-plus"></i>
                        <span>{isAr ? 'إضافة / منح صلاحية' : 'Ekle / Yetki Ver'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Registered Users & Staff Table */}
                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-xs text-start border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                          <th className="py-2 px-3 text-start">{isAr ? 'الاسم واليوزر' : 'Ad & Kullanıcı'}</th>
                          <th className="py-2 px-3 text-start">{isAr ? 'رقم الجوال المسجل' : 'Kayıtlı Telefon'}</th>
                          <th className="py-2 px-3 text-start">{isAr ? 'معرّف تيليجرام (Chat ID)' : 'Chat ID'}</th>
                          <th className="py-2 px-3 text-start">{isAr ? 'الصلاحية الحالية' : 'Mevcut Yetki'}</th>
                          <th className="py-2 px-3 text-start">{isAr ? 'تحكم المدير (تغيير أو إيقاف)' : 'Yönetici İşlemi'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {telegramRegisteredUsers.map((u) => {
                          const isPrimaryAdminRow = u.chatId === telegramChatIdInput.trim() || u.role === 'super_admin';
                          return (
                            <tr key={u.chatId} className="hover:bg-slate-50/80">
                              <td className="py-2 px-3 font-bold text-slate-900">
                                <div>{u.name}</div>
                                {u.username && (
                                  <div dir="ltr" className="text-[11px] font-mono text-sky-600">
                                    @{u.username}
                                  </div>
                                )}
                              </td>
                              <td dir="ltr" className="py-2 px-3 font-mono text-xs">
                                {u.phone ? (
                                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                                    📞 {u.phone}
                                  </span>
                                ) : (
                                  <span className="text-slate-400 text-[11px]">
                                    {isAr ? 'لم يشارك رقمه بعد' : 'Henüz paylaşılmadı'}
                                  </span>
                                )}
                              </td>
                              <td dir="ltr" className="py-2 px-3 font-mono text-xs text-slate-700">
                                <code>{u.chatId}</code>
                              </td>
                              <td className="py-2 px-3">
                                {isPrimaryAdminRow ? (
                                  <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 font-black text-[11px]">
                                    👑 {isAr ? 'المدير العام (علاء — تحكم كامل)' : 'Süper Yönetici'}
                                  </span>
                                ) : u.isStaffActive && u.role !== 'customer' ? (
                                  <span className="px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-900 font-bold text-[11px]">
                                    🛡️ {u.role}
                                  </span>
                                ) : (
                                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[11px]">
                                    🛍️ {isAr ? 'عميل مسجل بالمتجر' : 'Kayıtlı Müşteri'}
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3">
                                {isPrimaryAdminRow ? (
                                  <span className="text-[11px] text-slate-400 font-bold">
                                    {isAr ? 'صلاحية دائمة غير قابلة للإيقاف' : 'Kalıcı Tam Yetki'}
                                  </span>
                                ) : (
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <select
                                      value={u.isStaffActive ? u.role : 'customer'}
                                      disabled={isUpdatingTelegramUserRole}
                                      onChange={(e) => {
                                        const nextRole = e.target.value;
                                        void handleUpdateTelegramUserRole({
                                          chatId: u.chatId,
                                          role: nextRole,
                                          isStaffActive: nextRole !== 'customer',
                                          name: u.name,
                                          phone: u.phone,
                                        });
                                      }}
                                      className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-slate-800"
                                    >
                                      <option value="customer">{isAr ? '🛍️ زبون (بدون صلاحية موظف)' : '🛍️ Müşteri'}</option>
                                      <option value="sales">{isAr ? '💼 موظف مبيعات' : '💼 Satış'}</option>
                                      <option value="designer">{isAr ? '🎨 مصمم جرافيك' : '🎨 Tasarımcı'}</option>
                                      <option value="production">{isAr ? '🏭 مسؤول مطبعة' : '🏭 Üretim'}</option>
                                      <option value="support">{isAr ? '🎧 دعم فني' : '🎧 Destek'}</option>
                                      <option value="finance">{isAr ? '💰 محاسب' : '💰 Muhasebe'}</option>
                                    </select>
                                    {u.isStaffActive && u.role !== 'customer' && (
                                      <button
                                        type="button"
                                        disabled={isUpdatingTelegramUserRole}
                                        onClick={() =>
                                          void handleUpdateTelegramUserRole({
                                            chatId: u.chatId,
                                            role: 'customer',
                                            isStaffActive: false,
                                            name: u.name,
                                            phone: u.phone,
                                          })
                                        }
                                        className="px-2 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 text-[11px] font-black transition cursor-pointer"
                                      >
                                        {isAr ? '⏸️ إيقاف الموظف' : '⏸️ Yetkiyi Durdur'}
                                      </button>
                                    )}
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
          </div>

          {/* Source Filter Bar & Error Table */}
          {(() => {
            const filteredErrors = errorLogEntries.filter((err) => {
              if (errorSourceFilter === 'all') return true;
              if (errorSourceFilter === 'firebase') {
                return err.source === 'firebase_admin' || err.source === 'firebase_client' || err.method === 'FIREBASE_ADMIN' || err.method === 'FIREBASE_WEB';
              }
              if (errorSourceFilter === 'client') {
                return err.source === 'client' || err.method === 'CLIENT';
              }
              return !err.source || err.source === 'server';
            });

            if (errorLogEntries.length === 0) {
              return (
                <div className="p-8 rounded-2xl bg-emerald-50/50 border border-emerald-200/80 text-center space-y-2">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto text-lg">
                    <i className="fas fa-check-circle"></i>
                  </div>
                  <h3 className="text-sm font-black text-emerald-950 leading-snug">
                    {isAr ? 'لا توجد أي أخطاء مسجلة حالياً — النظام يعمل بكفاءة 100% ✅' : 'Kayıtlı hata bulunmuyor — Sistem %100 sorunsuz çalışıyor ✅'}
                  </h3>
                  <p className="text-xs text-emerald-800">
                    {isAr
                      ? 'أي خطأ يحدث في السيرفر أو Firebase أو المتصفح سيظهر هنا تلقائياً مع وقت حدوثه وتفاصيله.'
                      : 'Sunucu, Firebase veya tarayıcıda oluşabilecek herhangi bir hata otomatik olarak burada listelenir.'}
                  </p>
                </div>
              );
            }

            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {([
                    { id: 'all', ar: 'الكل', tr: 'Tümü' },
                    { id: 'server', ar: 'السيرفر (Server)', tr: 'Sunucu' },
                    { id: 'firebase', ar: 'Firebase', tr: 'Firebase' },
                    { id: 'client', ar: 'المتصفح (Browser)', tr: 'Tarayıcı' },
                  ] as const).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setErrorSourceFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-black transition cursor-pointer ${
                        errorSourceFilter === tab.id
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      {isAr ? tab.ar : tab.tr}
                    </button>
                  ))}
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-xs text-start border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold">
                        <th className="py-2.5 px-3 text-start">{isAr ? 'الوقت' : 'Zaman'}</th>
                        <th className="py-2.5 px-3 text-start">{isAr ? 'المصدر' : 'Kaynak'}</th>
                        <th className="py-2.5 px-3 text-start">{isAr ? 'المسار / العملية' : 'Yol / İşlem'}</th>
                        <th className="py-2.5 px-3 text-start">{isAr ? 'رسالة الخطأ' : 'Hata Mesajı'}</th>
                        <th className="py-2.5 px-3 text-start">{isAr ? 'رقم الطلب (ID)' : 'Request ID'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredErrors.map((err, idx) => {
                        const isFbAdmin = err.source === 'firebase_admin' || err.method === 'FIREBASE_ADMIN';
                        const isFbClient = err.source === 'firebase_client' || err.method === 'FIREBASE_WEB';
                        const isBrowser = err.source === 'client' || err.method === 'CLIENT';
                        return (
                          <tr key={`${err.requestId}_${idx}`} className="hover:bg-slate-50/80">
                            <td dir="ltr" className="py-2.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap tabular-nums">
                              {formatDateTimeLatin(err.timestamp, lang)}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              {isFbAdmin ? (
                                <span className="px-2 py-0.5 rounded-md bg-orange-100 text-orange-900 font-bold text-[11px]">
                                  Firebase Admin
                                </span>
                              ) : isFbClient ? (
                                <span className="px-2 py-0.5 rounded-md bg-orange-50 text-orange-800 border border-orange-200 font-bold text-[11px]">
                                  Firebase Web
                                </span>
                              ) : isBrowser ? (
                                <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 font-bold text-[11px]">
                                  {isAr ? 'متصفح' : 'Tarayıcı'}
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 font-bold text-[11px]">
                                  {isAr ? `سيرفر (${formatNumberLatin(err.status)})` : `Sunucu (${formatNumberLatin(err.status)})`}
                                </span>
                              )}
                            </td>
                            <td dir="ltr" className="py-2.5 px-3 font-mono text-[11px] text-slate-800 whitespace-nowrap">
                              <div>{!isBrowser && !isFbClient ? `${err.method} ` : ''}{err.route}</div>
                              {(err.code || err.operation) && (
                                <div className="text-[10px] text-slate-500">
                                  {[err.code, err.operation].filter(Boolean).join(' · ')}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-slate-900 font-medium max-w-md break-words">
                              {err.message || (isAr ? 'خطأ داخلي في الخادم' : 'Sunucu hatası')}
                            </td>
                            <td dir="ltr" className="py-2.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                              {err.requestId}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* ============================================================== */}
      {/* 🛡️ MODAL: SUPER ADMIN DUMMY DATA CLEAN SLATE PURGE */}
      {/* ============================================================== */}
      {showPurgeDummyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs animate-fade-in">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200/90 flex flex-col">
            
            {/* Modal Header */}
            <div className="sticky top-0 bg-white/95 backdrop-blur-md px-5 py-4 border-b border-slate-100 flex items-center justify-between z-10">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center text-sm shadow-xs">
                  <i className="fas fa-broom"></i>
                </span>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900">
                    {isAr ? 'أداة مسح البيانات التجريبية (إعداد الإطلاق)' : 'Deneme Verilerini Temizleme Aracı'}
                  </h3>
                  <p className="text-[10px] text-slate-500">
                    {isAr ? 'صلاحية حصرية للمدير العام (Super Admin) - فحص وتأكيد ومسح دفعات' : 'Sadece Süper Yönetici için özel araç'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isPurgingDummyData) setShowPurgeDummyModal(false);
                }}
                disabled={isPurgingDummyData}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition cursor-pointer disabled:opacity-40"
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4">

              {/* Error Alert */}
              {purgeError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-center gap-2">
                  <i className="fas fa-exclamation-triangle text-rose-500 text-sm shrink-0"></i>
                  <span>{purgeError}</span>
                </div>
              )}

              {/* State A: Loading Preview */}
              {isLoadingDummyPreview && (
                <div className="py-12 flex flex-col items-center justify-center gap-3">
                  <i className="fas fa-circle-notch fa-spin text-3xl text-rose-600"></i>
                  <p className="text-xs font-bold text-slate-700">
                    {isAr ? 'جاري فحص قاعدة البيانات وعدّ المستندات التجريبية...' : 'Veritabanı taranıyor ve kayıtlar sayılıyor...'}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    {isAr ? 'يتم الاستعلام عن كافة المجموعات المستهدفة بدقة...' : 'Tüm hedef tablolar sorgulanıyor...'}
                  </p>
                </div>
              )}

              {/* State B: Completion Report */}
              {!isLoadingDummyPreview && dummyPurgeReport && (
                <div className="space-y-4">
                  <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center text-lg shrink-0">
                      <i className="fas fa-check"></i>
                    </span>
                    <div>
                      <h4 className="text-sm font-black text-emerald-950">
                        {isAr ? 'اكتملت عملية المسح بنجاح تام! 🎉' : 'Temizleme İşlemi Başarıyla Tamamlandı! 🎉'}
                      </h4>
                      <p className="text-xs text-emerald-800 mt-0.5">
                        {isAr 
                          ? `تم حذف إجمالي (${dummyPurgeReport.totalDeleted}) مستنداً تجريبياً، وتصفير الذاكرة المؤقتة والعدادات.`
                          : `Toplam (${dummyPurgeReport.totalDeleted}) kayıt silindi ve sayaçlar sıfırlandı.`}
                      </p>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-2xl overflow-hidden">
                    <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 text-xs font-black text-slate-800">
                      {isAr ? 'تقرير الحذف التفصيلي حسب المجموعة:' : 'Tablo Başına Silinen Kayıtlar:'}
                    </div>
                    <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto text-xs">
                      {Object.entries(dummyPurgeReport.report || {}).map(([col, cnt]) => (
                        <div key={col} className="px-3.5 py-2 flex items-center justify-between">
                          <span className="font-mono text-slate-700 text-[11px]">{col}</span>
                          <span className="font-black px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 text-[11px]">
                            {cnt} {isAr ? 'مستند' : 'belge'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-slate-900 text-xs leading-relaxed">
                    <i className="fas fa-info-circle text-blue-600 me-1.5 ms-1.5"></i>
                    {isAr 
                      ? 'تم تنظيف ذاكرة المتصفح (localStorage) للإشعارات والسلة والمفضلة والطلبات، وإعادة ضبط عدادات الفواتير. يمكنك الآن بدء استقبال طلبات حقيقية على متجر نظيف.'
                      : 'Tarayıcı önbelleği ve sayaçlar sıfırlandı. Artık mağazanızı sıfırdan kullanabilirsiniz.'}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setShowPurgeDummyModal(false);
                      onRefreshData?.();
                    }}
                    className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-black text-xs rounded-xl transition cursor-pointer"
                  >
                    {isAr ? 'إغلاق وتحديث الصفحة' : 'Kapat ve Sayfayı Yenile'}
                  </button>
                </div>
              )}

              {/* State C: Interactive Per-Group Selection & Confirmation Step */}
              {!isLoadingDummyPreview && !dummyPurgeReport && dummyPreview && (() => {
                const c = dummyPreview.counts || {};
                const purgeGroups: Array<{
                  key: PurgeSelectionKey;
                  titleAr: string;
                  titleTr: string;
                  sub: string;
                  icon: string;
                  iconColor: string;
                  count: number;
                  section: 'core' | 'keepLater';
                }> = [
                  {
                    key: 'deleteProducts',
                    titleAr: 'المنتجات والتكاليف المخفية',
                    titleTr: 'Ürünler & Gizli Maliyetler',
                    sub: 'products, private_financials',
                    icon: 'fa-box-open',
                    iconColor: 'text-rose-600',
                    count: c['products'] || 0,
                    section: 'core',
                  },
                  {
                    key: 'deleteOrders',
                    titleAr: 'الطلبات والمدفوعات والفواتير (POS)',
                    titleTr: 'Siparişler, Ödemeler & POS Faturaları',
                    sub: 'orders, audits, payments, sessions, designRequests',
                    icon: 'fa-shopping-bag',
                    iconColor: 'text-rose-500',
                    count: (c['orders'] || 0) + (c['order_audit_logs'] || 0) + (c['idempotency_keys'] || 0) + (c['payment_sessions'] || 0) + (c['payment_events'] || 0) + (c['designRequests'] || 0),
                    section: 'core',
                  },
                  {
                    key: 'deleteFinancials',
                    titleAr: 'المصروفات والسجلات المالية',
                    titleTr: 'Giderler & Finans Kayıtları',
                    sub: 'expenses, financials',
                    icon: 'fa-coins',
                    iconColor: 'text-emerald-600',
                    count: (c['expenses'] || 0) + (c['financials'] || 0),
                    section: 'core',
                  },
                  {
                    key: 'deletePromotions',
                    titleAr: 'العروض والسلات المشاركة',
                    titleTr: 'Promosyonlar & Paylaşılan Sepetler',
                    sub: 'promotions, shared_collections',
                    icon: 'fa-bullhorn',
                    iconColor: 'text-purple-500',
                    count: (c['promotions'] || 0) + (c['shared_collections'] || 0),
                    section: 'core',
                  },
                  {
                    key: 'deleteReviewsAndCarts',
                    titleAr: 'التقييمات والسلات والمفضلة',
                    titleTr: 'Yorumlar, Sepetler & Favoriler',
                    sub: 'productReviews, reviews, carts, abandonedCarts, favorites',
                    icon: 'fa-star',
                    iconColor: 'text-amber-500',
                    count: (c['productReviews'] || 0) + (c['reviews'] || 0) + (c['carts'] || 0) + (c['abandonedCarts'] || 0) + (c['favorites'] || 0),
                    section: 'core',
                  },
                  {
                    key: 'deleteLogsAndStats',
                    titleAr: 'السجلات والإحصائيات والنسخ القديمة',
                    titleTr: 'Sistem Logları, İstatistikler & Yedekler',
                    sub: 'logs, site_stats, backups, subscriptions, driverLocations',
                    icon: 'fa-history',
                    iconColor: 'text-slate-600',
                    count: (c['activity_logs'] || 0) + (c['system_logs'] || 0) + (c['security_audit_logs'] || 0) + (c['search_logs'] || 0) + (c['spin_wheel_history'] || 0) + (c['saas_subscription_logs'] || 0) + (c['subscription_requests'] || 0) + (c['subscriptionRequests'] || 0) + (c['site_stats'] || 0) + (c['products_backups'] || 0) + (c['driverLocations'] || 0),
                    section: 'core',
                  },
                  {
                    key: 'deleteNotifications',
                    titleAr: 'الإشعارات والتنبيهات',
                    titleTr: 'Bildirimler & Uyarılar',
                    sub: 'user/promo/admin_notifications, notifications',
                    icon: 'fa-bell',
                    iconColor: 'text-amber-500',
                    count: (c['user_notifications'] || 0) + (c['promo_notifications'] || 0) + (c['admin_notifications'] || 0) + (c['notifications'] || 0),
                    section: 'core',
                  },
                  {
                    key: 'deleteCommunications',
                    titleAr: 'الشكاوى والرسائل والدعم',
                    titleTr: 'Şikayetler, Mesajlar & Destek',
                    sub: 'complaints, contact, support, messages, chatLogs',
                    icon: 'fa-comments',
                    iconColor: 'text-blue-500',
                    count: (c['complaints'] || 0) + (c['contact_messages'] || 0) + (c['support_messages'] || 0) + (c['messages'] || 0) + (c['manager_questions'] || 0) + (c['chatLogs'] || 0),
                    section: 'core',
                  },
                  {
                    key: 'resetCounters',
                    titleAr: 'عداد أرقام الطلبات (إعادة ضبط إلى 1000)',
                    titleTr: 'Sipariş Sayacı (1000 sıfırlama)',
                    sub: 'order_counters (reset)',
                    icon: 'fa-hashtag',
                    iconColor: 'text-emerald-500',
                    count: c['order_counters'] || 0,
                    section: 'core',
                  },
                  {
                    key: 'deleteDummyCustomers',
                    titleAr: 'العملاء التجريبيون فقط',
                    titleTr: 'Sadece Deneme Müşterileri',
                    sub: 'users (customer role only)',
                    icon: 'fa-user-times',
                    iconColor: 'text-indigo-500',
                    count: c['dummy_customers'] || 0,
                    section: 'core',
                  },
                  {
                    key: 'deleteCoupons',
                    titleAr: 'كوبونات الخصم',
                    titleTr: 'İndirim Kuponları',
                    sub: 'coupons',
                    icon: 'fa-ticket-alt',
                    iconColor: 'text-amber-600',
                    count: c['coupons'] || 0,
                    section: 'keepLater',
                  },
                  {
                    key: 'deleteBundles',
                    titleAr: 'الباقات المجمعة',
                    titleTr: 'Özel Paketler',
                    sub: 'curated_bundles',
                    icon: 'fa-layer-group',
                    iconColor: 'text-amber-600',
                    count: c['curated_bundles'] || 0,
                    section: 'keepLater',
                  },
                  {
                    key: 'deletePortfolio',
                    titleAr: 'معرض الأعمال',
                    titleTr: 'Portföy Galerisi',
                    sub: 'portfolio',
                    icon: 'fa-images',
                    iconColor: 'text-amber-600',
                    count: c['portfolio'] || 0,
                    section: 'keepLater',
                  },
                ];

                const selectedDocsTotal = purgeGroups.reduce(
                  (acc, grp) => acc + (purgeSelection[grp.key] ? grp.count : 0),
                  0
                );
                const coreGroups = purgeGroups.filter((g) => g.section === 'core');
                const optionalLaterGroups = purgeGroups.filter((g) => g.section === 'keepLater');

                const renderSelectableGroupCard = (grp: typeof purgeGroups[number]) => {
                  const checked = purgeSelection[grp.key];
                  return (
                    <label
                      key={grp.key}
                      className={`p-2.5 rounded-xl border-2 flex items-center justify-between gap-2 cursor-pointer transition select-none ${
                        checked
                          ? 'bg-rose-50/90 border-rose-400 shadow-2xs'
                          : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePurgeOption(grp.key)}
                          disabled={isPurgingDummyData}
                          className="sr-only"
                        />
                        <span
                          className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition ${
                            checked
                              ? 'bg-rose-600 border-rose-600 text-white'
                              : 'bg-white border-slate-300 text-transparent'
                          }`}
                        >
                          <i className="fas fa-check text-[10px]"></i>
                        </span>
                        <i className={`fas ${grp.icon} ${grp.iconColor} text-xs shrink-0`}></i>
                        <div className="min-w-0">
                          <span className={`font-bold block text-[11px] truncate ${checked ? 'text-rose-950' : 'text-slate-900'}`}>
                            {isAr ? grp.titleAr : grp.titleTr}
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono block truncate">{grp.sub}</span>
                        </div>
                      </div>
                      <span
                        className={`font-black font-mono px-2 py-0.5 rounded border text-[11px] shrink-0 ${
                          checked && grp.count > 0
                            ? 'bg-rose-600 border-rose-600 text-white'
                            : checked
                            ? 'bg-white border-rose-200 text-rose-700'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        {grp.count}
                      </span>
                    </label>
                  );
                };

                return (
                <div className="space-y-4">
                  
                  {/* Summary Header */}
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] text-slate-500 block font-bold">
                        {isAr ? 'المحدد للحذف الآن (لن يُحذف أي شيء غير محدد):' : 'Silinmek Üzere Seçilenler:'}
                      </span>
                      <div className="flex items-baseline gap-2">
                        <span className="text-xl font-black text-rose-600 font-mono">
                          {selectedDocsTotal} {isAr ? 'مستند' : 'Kayıt'}
                        </span>
                        <span className="text-[11px] font-bold text-slate-600">
                          ({selectedPurgeGroupsCount} / {purgeGroups.length} {isAr ? 'مجموعة محددة' : 'grup seçili'})
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenPurgeModal}
                      className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
                    >
                      <i className="fas fa-sync text-[10px]"></i>
                      <span>{isAr ? 'إعادة فحص الأعداد' : 'Yeniden Tara'}</span>
                    </button>
                  </div>

                  {/* Unified Selectable Checklist */}
                  <div className="border border-slate-200 rounded-2xl overflow-hidden">
                    <div className="bg-slate-100/80 px-3.5 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-slate-900">
                        {isAr ? 'حدّد بالضبط المجموعات التي تريد حذفها:' : 'Silmek istediğiniz grupları seçin:'}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={applyRecommendedPurgeSelection}
                          disabled={isPurgingDummyData}
                          className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[10px] font-bold transition cursor-pointer"
                        >
                          {isAr ? 'تحديد تصفير المتجر' : 'Önerilen Sıfırlama'}
                        </button>
                        <button
                          type="button"
                          onClick={applySelectAllPurgeSelection}
                          disabled={isPurgingDummyData}
                          className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-[10px] font-bold transition cursor-pointer"
                        >
                          {isAr ? 'تحديد الكل' : 'Tümünü Seç'}
                        </button>
                        <button
                          type="button"
                          onClick={applyClearAllPurgeSelection}
                          disabled={isPurgingDummyData}
                          className="px-2.5 py-1 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-[10px] font-bold transition cursor-pointer"
                        >
                          {isAr ? 'إلغاء الكل' : 'Temizle'}
                        </button>
                      </div>
                    </div>

                    <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs max-h-72 overflow-y-auto">
                      {coreGroups.map(renderSelectableGroupCard)}
                    </div>
                  </div>

                  {/* Secondary Optional Groups (Unchecked by default so you keep them for later) */}
                  <div className="p-3.5 bg-amber-50/80 border border-amber-200 rounded-2xl space-y-2">
                    <div className="flex items-center gap-2 text-amber-900 font-black text-xs">
                      <i className="fas fa-sliders-h text-amber-600"></i>
                      <span>{isAr ? 'مجموعات إضافية (غير محددة افتراضياً للعمل عليها لاحقاً — يمكنك تحديدها إذا أردت):' : 'İsteğe Bağlı Ek Gruplar (Varsayılan olarak korunur):'}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      {optionalLaterGroups.map(renderSelectableGroupCard)}
                    </div>
                  </div>

                  {/* Strict Protection Whitelist Guarantee */}
                  <div className="p-3.5 bg-emerald-50/90 border border-emerald-200 rounded-2xl">
                    <div className="flex items-center gap-2 text-emerald-900 font-black text-xs mb-1.5">
                      <i className="fas fa-shield-alt text-emerald-600 text-sm"></i>
                      <span>{isAr ? '🛡️ القائمة المحمية نهائياً (لن تُمس أو تُحذف أبداً):' : '🛡️ Kesinlikle Korunan Tablolar (Asla Silinmez):'}</span>
                    </div>
                    <p className="text-[11px] text-emerald-800 leading-relaxed">
                      {isAr 
                        ? 'حساب المدير العام (fotoalaa21@gmail.com)، الموظفون، الصلاحيات، التصنيفات، إعدادات المتجر وبوابات الدفع والحسابات البنكية (site_config / settings / api_vault)، والصفحات الثابتة CMS لن تُمس أو تُحذف أبداً.'
                        : 'Yönetici hesabı (fotoalaa21@gmail.com), çalışanlar, kategoriler, mağaza ayarları, banka hesapları ve CMS içerikleri asla silinmez.'}
                    </p>
                  </div>

                  {/* Confirmation Input Box */}
                  <div className="p-4 bg-rose-50/80 border-2 border-rose-200 rounded-2xl space-y-3">
                    <div className="flex items-center gap-2 text-rose-900 font-black text-xs">
                      <i className="fas fa-lock text-rose-600"></i>
                      <span>
                        {isAr 
                          ? 'تأكيد الحماية: اكتب كلمة "تصفير" أو "حذف" لتفعيل زر المسح' 
                          : 'Güvenlik Onayı: Butonu açmak için "تصفير" veya "حذف" yazınız'}
                      </span>
                    </div>
                    <p className="text-[11px] text-rose-700 leading-relaxed font-medium">
                      {isAr 
                        ? 'سيتم حذف المجموعات التي عليها علامة (✓) فقط مع تنزيل نسخة احتياطية JSON تلقائياً قبل التنفيذ. اكتب كلمة "تصفير" أو "حذف" أدناه:' 
                        : 'Yalnızca işaretli (✓) gruplar silinecek ve öncesinde otomatik JSON yedeği indirilecektir. Onaylamak için "تصفير" veya "حذف" yazın:'}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {auth.currentUser?.providerData?.some((p) => p.providerId === 'password') ? (
                        <input
                          type="password"
                          value={adminPasswordConfirm}
                          onChange={(e) => setAdminPasswordConfirm(e.target.value)}
                          placeholder={isAr ? 'كلمة مرور المشرف للتأكيد' : 'Yönetici Şifresi'}
                          disabled={isPurgingDummyData}
                          className="w-full px-3.5 py-2.5 bg-white border-2 border-rose-200 rounded-xl text-center text-xs text-rose-900 placeholder-slate-400 focus:outline-hidden focus:border-rose-500 transition"
                        />
                      ) : (
                        <div className="w-full px-3.5 py-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-center text-xs font-bold text-emerald-800 flex items-center justify-center gap-1.5">
                          <i className="fas fa-check-circle text-emerald-600"></i>
                          <span>{isAr ? `موثق: ${auth.currentUser?.email || 'Super Admin'}` : `Doğrulandı: ${auth.currentUser?.email || 'Super Admin'}`}</span>
                        </div>
                      )}
                      <input
                        type="text"
                        value={dummyConfirmationWord}
                        onChange={(e) => setDummyConfirmationWord(e.target.value)}
                        placeholder={isAr ? 'اكتب كلمة: تصفير أو حذف' : 'تصفير veya حذف'}
                        disabled={isPurgingDummyData}
                        className="w-full px-3.5 py-2.5 bg-white border-2 border-rose-300 rounded-xl text-center font-black text-sm text-rose-900 placeholder-rose-300 focus:outline-hidden focus:border-rose-600 transition"
                      />
                    </div>

                    {/* Action Execution Button */}
                    <button
                      type="button"
                      onClick={handleExecutePurgeDummyData}
                      disabled={selectedPurgeGroupsCount === 0 || (dummyConfirmationWord.trim() !== 'حذف' && dummyConfirmationWord.trim() !== 'تصفير') || isPurgingDummyData}
                      className="w-full py-3 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-black text-xs sm:text-sm rounded-xl transition cursor-pointer flex items-center justify-center gap-2 shadow-sm"
                    >
                      <i className={`fas ${isPurgingDummyData ? 'fa-spinner fa-spin' : 'fa-trash-alt'} text-xs`}></i>
                      <span>
                        {isPurgingDummyData 
                          ? (isAr ? '⏳ جاري تنزيل النسخة الاحتياطية ومسح المجموعات المحددة...' : '⏳ Yedekleniyor ve seçili gruplar siliniyor...') 
                          : selectedPurgeGroupsCount === 0
                          ? (isAr ? 'حدد مجموعة واحدة على الأقل لتفعيل الحذف' : 'Silmek için en az bir grup seçin')
                          : (isAr ? `تنزيل نسخة احتياطية وحذف المحدد الآن (${selectedDocsTotal} مستند)` : `Yedekle ve Seçilenleri Sil (${selectedDocsTotal} kayıt)`)}
                      </span>
                    </button>
                  </div>

                </div>
                );
              })()}

            </div>

          </div>
        </div>
      )}
    </div>
  );
};

export default AdminMasterSystemSettings;

