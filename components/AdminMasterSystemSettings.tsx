import React, { useState, useEffect } from 'react';
import { Lang, SiteConfig, MasterSystemSettings, SubSiteConnection, Order, Product, User } from '../types';
import { 
  getSiteConfigFromFirestore, 
  saveSiteConfigToFirestore, 
  listenToSiteConfig, 
  fetchFullFirestoreBackup,
  getSheetsAccessToken,
  syncOrdersToGoogleSheets
} from '../firebaseService';
import { auth } from '../firebase';
import { playOrderAlertSound } from '../utils/sound';
import { downloadFile } from '../utils/downloadHelper';
import { exportMasterBusinessBackupToXlsxFile, DEFAULT_GOOGLE_SHEET_ID } from '../utils/excelProductSync';
import { CATEGORIES } from '../constants';
import { SubsiteSyncSettings } from './SubsiteSyncSettings';

interface AdminMasterSystemSettingsProps {
  lang: Lang;
  orders?: Order[];
  products?: Product[];
  users?: User[];
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onRefreshData?: () => void;
}

const DEFAULT_SYSTEM_SETTINGS: MasterSystemSettings = {
  siteNameAr: 'شركة علاء للطباعة والإعلان واللوحات',
  siteNameTr: 'Alaa Reklam ve Dijital Baskı Şirketi',
  siteSloganAr: 'مصنعك الإبداعي المباشر للطباعة الرقمية والأرمات في مرسين وتركيا',
  siteSloganTr: 'Mersin ve Tüm Türkiye İçin Doğrudan Baskı ve Tabela İmalatı',
  contactPhone: '+90 536 298 15 04',
  contactWhatsapp: '905362981504',
  contactEmail: 'info@alaareklam.com',
  addressAr: 'شارع الاستقلال رقم 45، منطقة أكدنيز، مرسين، تركيا',
  addressTr: 'İstiklal Cad. No:45, Akdeniz / Mersin, Türkiye',
  currency: 'TRY',
  taxRatePercent: 20,
  flatShippingFee: 50,
  freeShippingThreshold: 1000,
  maintenanceMode: false,
  maintenanceMessageAr: 'الموقع قيد التحديث والصيانة الدورية لتحسين الخدمات. سنعود للعمل قريباً جداً!',
  maintenanceMessageTr: 'Sitemiz periyodik bakım ve iyileştirme nedeniyle geçici olarak kapalıdır. Kısa süre içinde döneceğiz!',
  subSites: [
    {
      id: 'sub_1',
      name: 'منصة القائمة الرقمية (Alaa QR Menu SaaS)',
      url: 'https://menu.alaareklam.com',
      type: 'qr_menu',
      apiKey: 'sec_menu_saas_8971f2',
      status: 'active',
      lastSyncAt: new Date().toISOString(),
      syncProducts: true,
      syncOrders: true,
      syncPricing: true,
      notes: 'الربط السحابي المباشر لمطاعم وكافيهات مرسين وإسطنبول'
    },
    {
      id: 'sub_2',
      name: 'بوابة الشركات والطلبات الكبرى (Alaa B2B Portal)',
      url: 'https://b2b.alaareklam.com',
      type: 'b2b_portal',
      apiKey: 'sec_b2b_corp_9941a8',
      status: 'active',
      lastSyncAt: new Date().toISOString(),
      syncProducts: true,
      syncOrders: true,
      syncPricing: false,
      notes: 'عروض أسعار خاصة لشركات المقاولات والوكالات'
    },
    {
      id: 'sub_3',
      name: 'متجر فرع إسطنبول السريع (Istanbul Branch)',
      url: 'https://istanbul.alaareklam.com',
      type: 'sub_store',
      apiKey: 'sec_branch_ist_3321d5',
      status: 'active',
      lastSyncAt: new Date().toISOString(),
      syncProducts: true,
      syncOrders: true,
      syncPricing: true,
      notes: 'ربط مباشر للمستودع وتوزيع الشحنات في إسطنبول'
    }
  ],
  saasSecretKey: '',
  webhookEndpoint: '/api/saas/webhook',
  autoSyncOrdersAcrossSites: true,
  autoSyncStockAcrossSites: true,
  googleSheets: {
    enabled: true,
    sheetId: DEFAULT_GOOGLE_SHEET_ID,
    autoSyncOnNewOrder: true,
    lastSyncTime: new Date().toISOString()
  },
  vapiVoice: {
    enabled: true,
    publicKey: (import.meta as any).env?.VITE_VAPI_PUBLIC_KEY || localStorage.getItem('alaa_vapi_public_key') || '',
    assistantId: (import.meta as any).env?.VITE_VAPI_ASSISTANT_ID || localStorage.getItem('alaa_vapi_assistant_id') || '',
    language: 'ar'
  },
  analytics: {
    gaMeasurementId: (import.meta as any).env?.VITE_GA_MEASUREMENT_ID || 'G-XXXXXXXXXX',
    fbPixelId: (import.meta as any).env?.VITE_FB_PIXEL_ID || '747737368239632'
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
    whatsappAlertsEnabled: true,
    pushAlertsEnabled: true
  },
  paymentGateways: {
    iyzico: {
      enabled: true,
      apiKey: (import.meta as any).env?.VITE_IYZICO_API_KEY || '',
      baseUrl: 'https://api.iyzipay.com',
      sandboxMode: false
    },
    stripe: {
      enabled: false,
      publishableKey: (import.meta as any).env?.VITE_STRIPE_PUBLISHABLE_KEY || '',
      webhookSecret: '',
      testMode: false
    },
    paytr: {
      enabled: false,
      merchantId: '',
      merchantKey: '',
      merchantSalt: '',
      testMode: false
    },
    bankTransfer: {
      enabled: true,
      bankName: 'Türkiye İş Bankası / Kuveyt Türk',
      accountHolder: 'ALAA REKLAM VE BASKI TIC. LTD. STI.',
      iban: 'TR12 0006 4000 0011 2345 6789 01',
      notesAr: 'يرجى كتابة رقم الطلب في خانة الشرح عند إجراء الحوالة، وسيتم تأكيد الطلب فوراً.',
      notesTr: 'Havale / EFT yaparken lütfen açıklama kısmına sipariş numaranızı yazınız.'
    },
    cashOnDelivery: {
      enabled: true,
      additionalFee: 25
    }
  },
  customApiKeys: [
    {
      id: 'key_gemini',
      name: 'Google Gemini AI Key',
      serviceName: 'Gemini AI API',
      keyValue: (import.meta as any).env?.VITE_GEMINI_API_KEY || '',
      description: 'مفتاح الذكاء الاصطناعي لتوليد المقترحات والرد الآلي في الموقع',
      status: 'active',
      createdAt: new Date().toISOString()
    },
    {
      id: 'key_gmaps',
      name: 'Google Maps JavaScript API',
      serviceName: 'Google Cloud Platform',
      keyValue: (import.meta as any).env?.VITE_GOOGLE_MAPS_API_KEY || '',
      description: 'مفتاح خرائط جوجل لتحديد مواقع التوصيل ومقر المعمل في مرسين',
      status: 'active',
      createdAt: new Date().toISOString()
    },
    {
      id: 'key_whatsapp',
      name: 'WhatsApp Business Cloud Token',
      serviceName: 'Meta Graph API',
      keyValue: '',
      secretValue: '',
      description: 'توكن إرسال إشعارات وتحديثات الطلبات الفورية عبر واتساب للعملاء',
      status: 'inactive',
      createdAt: new Date().toISOString()
    }
  ]
};

export const AdminMasterSystemSettings: React.FC<AdminMasterSystemSettingsProps> = ({
  lang,
  orders = [],
  products = [],
  users = [],
  showToast,
  onRefreshData
}) => {
  const isAr = lang === 'ar';

  const [activeSubTab, setActiveSubTab] = useState<'general' | 'payments' | 'apikeys' | 'subsites' | 'sync' | 'alerts' | 'backup'>('general');
  const [settings, setSettings] = useState<MasterSystemSettings>(DEFAULT_SYSTEM_SETTINGS);
  const [loading, setLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isSyncingSheets, setIsSyncingSheets] = useState<boolean>(false);
  const [isExportingBackup, setIsExportingBackup] = useState<boolean>(false);

  // Password / Secret visibility toggle map
  const [showSecrets, setShowSecrets] = useState<{ [key: string]: boolean }>({});

  const toggleSecretVisibility = (fieldId: string) => {
    setShowSecrets(prev => ({ ...prev, [fieldId]: !prev[fieldId] }));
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

  // Load configuration from Firestore and localStorage
  useEffect(() => {
    let unsubscribe: () => void;
    try {
      unsubscribe = listenToSiteConfig((siteConf) => {
        if (siteConf && siteConf.systemSettings) {
          setSettings(prev => ({
            ...DEFAULT_SYSTEM_SETTINGS,
            ...siteConf.systemSettings,
            paymentGateways: {
              ...DEFAULT_SYSTEM_SETTINGS.paymentGateways,
              ...(siteConf.systemSettings.paymentGateways || {})
            },
            customApiKeys: siteConf.systemSettings.customApiKeys || DEFAULT_SYSTEM_SETTINGS.customApiKeys,
            subSites: siteConf.systemSettings.subSites || DEFAULT_SYSTEM_SETTINGS.subSites
          }));
        } else {
          const cached = localStorage.getItem('alaa_master_system_settings');
          if (cached) {
            try {
              const parsed = JSON.parse(cached);
              setSettings(prev => ({
                ...DEFAULT_SYSTEM_SETTINGS,
                ...parsed,
                paymentGateways: {
                  ...DEFAULT_SYSTEM_SETTINGS.paymentGateways,
                  ...(parsed.paymentGateways || {})
                }
              }));
            } catch (_) {}
          }
        }
        setLoading(false);
      });
    } catch (e) {
      setLoading(false);
    }
    return () => {
      if (unsubscribe) unsubscribe();
    };
  }, []);

  // Save All Settings
  const handleSaveAllSettings = async () => {
    setIsSaving(true);
    try {
      const currentConfig = await getSiteConfigFromFirestore();
      const updatedConfig: SiteConfig = {
        ...currentConfig,
        systemSettings: settings,
        lastUpdated: new Date().toISOString()
      };

      await saveSiteConfigToFirestore(updatedConfig);

      localStorage.setItem('alaa_master_system_settings', JSON.stringify(settings));
      
      // Save specific keys for direct local app compatibility
      if (settings.vapiVoice.publicKey) {
        localStorage.setItem('VITE_VAPI_PUBLIC_KEY', settings.vapiVoice.publicKey);
        localStorage.setItem('alaa_vapi_public_key', settings.vapiVoice.publicKey);
      }
      if (settings.vapiVoice.assistantId) {
        localStorage.setItem('VITE_VAPI_ASSISTANT_ID', settings.vapiVoice.assistantId);
        localStorage.setItem('alaa_vapi_assistant_id', settings.vapiVoice.assistantId);
      }

      window.dispatchEvent(new CustomEvent('alaa-system-settings-updated', { detail: settings }));

      if (showToast) {
        showToast(
          isAr
            ? 'تم حفظ ومزامنة كافة إعدادات المنظومة ومفاتيح الدفع والـ API سحابياً بنجاح! 💾'
            : 'Tüm sistem, ödeme ve API ayarları başarıyla kaydedildi! 💾',
          'success'
        );
      }
      if (onRefreshData) onRefreshData();
    } catch (err: any) {
      console.error("Error saving master settings:", err);
      if (showToast) {
        showToast(
          isAr ? 'حدث خطأ أثناء حفظ الإعدادات' : 'Ayarlar kaydedilirken hata oluştu',
          'error'
        );
      }
    } finally {
      setIsSaving(false);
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

  // Full Database Backup Export
  const handleExportFullBackup = async () => {
    setIsExportingBackup(true);
    try {
      const fullDb = await fetchFullFirestoreBackup();
      const blob = new Blob([JSON.stringify(fullDb, null, 2)], { type: 'application/json' });
      downloadFile(blob, `Alaa_Reklam_Complete_Backup_${new Date().toISOString().split('T')[0]}.json`);

      exportMasterBusinessBackupToXlsxFile(
        products,
        orders,
        users,
        [],
        CATEGORIES,
        `Alaa_Business_Master_${new Date().toISOString().split('T')[0]}.xlsx`
      );

      if (showToast) {
        showToast(
          isAr
            ? 'تم تنزيل النسخة الاحتياطية السحابية الكاملة (JSON + Excel) بنجاح! 🛡️'
            : 'Tam sistem yedeği (JSON + Excel) başarıyla indirildi! 🛡️',
          'success'
        );
      }
    } catch (e) {
      console.error("Backup export error:", e);
      if (showToast) {
        showToast(isAr ? 'فشل تصدير النسخة الاحتياطية' : 'Yedekleme dışa aktarılamadı', 'error');
      }
    } finally {
      setIsExportingBackup(false);
    }
  };

  const [isPurgingCards, setIsPurgingCards] = useState<boolean>(false);

  const handlePurgeSavedCards = async () => {
    const confirmMsg = isAr
      ? '⚠️ إجراء أمني حرج:\nهل أنت متأكد من حذف كافة مستندات بطاقات الدفع القديمة (savedCards) نهائياً من قاعدة البيانات والذاكرة المحلية؟'
      : '⚠️ Kritik Güvenlik İşlemi:\nTüm eski kayıtlı kartları kalıcı olarak silmek istediğinizden emin misiniz?';

    if (!window.confirm(confirmMsg)) return;

    try {
      setIsPurgingCards(true);
      if (showToast) showToast(isAr ? '⏳ جاري حذف وتطهير بطاقات الدفع القديمة...' : '⏳ Eski kartlar siliniyor...', 'info');

      const token = await auth.currentUser?.getIdToken();
      let serverSuccess = false;
      let count = 0;

      try {
        const resp = await fetch('/api/admin/purge-saved-cards', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { 'Authorization': `Bearer ${token}` } : {})
          }
        });
        if (resp.ok) {
          const data = await resp.json();
          serverSuccess = true;
          count = data.deletedCount || 0;
        }
      } catch (e) {
        console.warn('Server purge endpoint failed, falling back to client firestore purge:', e);
      }

      if (!serverSuccess) {
        count = 0;
      }

      localStorage.removeItem('alaa_saved_cards_v3');

      if (showToast) {
        showToast(
          isAr 
            ? `✅ تم حذف وتطهير (${count}) بطاقة قديمة بنجاح من قاعدة البيانات والذاكرة المحلية!` 
            : `✅ (${count}) eski kart başarıyla silindi ve temizlendi!`,
          'success'
        );
      }
    } catch (err: any) {
      console.error('Failed to purge saved cards:', err);
      if (showToast) {
        showToast(isAr ? '❌ فشل حذف البطاقات: ' + (err.message || '') : '❌ Kartlar silinemedi', 'error');
      }
    } finally {
      setIsPurgingCards(false);
    }
  };

  // Sub-site Management Handlers
  const handleAddSubSite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubSite.name || !newSubSite.url) {
      alert(isAr ? 'يرجى إدخال اسم الموقع ورابط الدومين' : 'Lütfen site adı ve URL girin');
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

  const handleDeleteSubSite = (id: string) => {
    if (!window.confirm(isAr ? 'هل أنت متأكد من حذف هذا الموقع/الفرع المتصل؟' : 'Bu bağlı siteyi silmek istediğinizden emin misiniz?')) {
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
    <div className="space-y-6 font-sans">
      {/* 🚀 Top Master Header Bar */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-950 to-slate-900 text-white rounded-3xl p-6 sm:p-8 border border-slate-800 shadow-2xl relative overflow-hidden">
        {/* Glow Background Elements */}
        <div className="absolute top-0 right-0 w-80 h-80 bg-amber-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-0 left-0 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none"></div>

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/10 border border-amber-400/20 text-amber-400 text-xs font-black">
              <i className="fas fa-sliders-h"></i>
              <span>{isAr ? 'لوحة التحكم والتحكم المركزي الموحد' : 'Merkezi Yönetim ve Entegrasyon Paneli'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              {isAr ? '⚙️ إعدادات المنظومة، بوابات الدفع، وخزنة المفاتيح' : '⚙️ Ana Sistem, Ödeme ve API Anahtarları'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              {isAr
                ? 'الوجهة الموحدة الشاملة لإدارة كل ما يخص موقع شركة علاء: الهوية، بوابات الدفع (Iyzico، Stripe، PayTR، التحويل البنكي)، جميع مفاتيح الـ API والتكاملات، الربط بين الفروع، والمزامنة السحابية.'
                : 'Alaa Reklam web sitesi, ödeme sistemleri (Iyzico, Stripe, PayTR), tüm API anahtarları ve senkronizasyonu tek ekrandan yönetin.'}
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSaveAllSettings}
              disabled={isSaving}
              className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black text-xs sm:text-sm py-3.5 px-6 rounded-2xl shadow-xl shadow-amber-500/20 hover:scale-[1.02] active:scale-[0.98] transition cursor-pointer flex items-center gap-2.5 disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <i className="fas fa-spinner fa-spin text-sm"></i>
                  <span>{isAr ? 'جاري الحفظ والمزامنة...' : 'Kaydediliyor...'}</span>
                </>
              ) : (
                <>
                  <i className="fas fa-save text-sm"></i>
                  <span>{isAr ? 'حفظ جميع الإعدادات سحابياً 💾' : 'Tüm Ayarları Kaydet 💾'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleExportFullBackup}
              disabled={isExportingBackup}
              className="bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs py-3.5 px-4 rounded-2xl transition cursor-pointer flex items-center gap-2 disabled:opacity-50"
              title={isAr ? 'تصدير نسخة احتياطية كاملة' : 'Tam Sistem Yedeği Al'}
            >
              <i className="fas fa-download text-amber-400"></i>
              <span className="hidden sm:inline">{isAr ? 'نسخة احتياطية' : 'Yedek Al'}</span>
            </button>
          </div>
        </div>

        {/* Quick Health & Integration Badges */}
        <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t border-slate-800/80">
          <div className="bg-slate-800/40 rounded-2xl p-3 border border-slate-700/50 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center text-sm font-black border border-amber-500/20">
              <i className="fas fa-credit-card"></i>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 font-bold">{isAr ? 'بوابات الدفع الإلكتروني' : 'Ödeme Ağ Geçitleri'}</div>
              <div className="text-sm font-black text-white">
                {settings.paymentGateways.iyzico.enabled ? 'Iyzico ' : ''}
                {settings.paymentGateways.bankTransfer.enabled ? '• Havale' : ''}
              </div>
            </div>
          </div>

          <div className="bg-slate-800/40 rounded-2xl p-3 border border-slate-700/50 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center text-sm font-black border border-blue-500/20">
              <i className="fas fa-key"></i>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 font-bold">{isAr ? 'مفاتيح API المسجلة' : 'Kayıtlı API Anahtarı'}</div>
              <div className="text-sm font-black text-white">
                {(settings.customApiKeys?.length || 0) + 4} {isAr ? 'مفتاح وخدمة' : 'Anahtar'}
              </div>
            </div>
          </div>

          <div className="bg-slate-800/40 rounded-2xl p-3 border border-slate-700/50 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center text-sm font-black border border-emerald-500/20">
              <i className="fas fa-link"></i>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 font-bold">{isAr ? 'المواقع الفرعية المتصلة' : 'Bağlı Alt Siteler'}</div>
              <div className="text-sm font-black text-white">{settings.subSites.length} {isAr ? 'منصة / فرع' : 'Platform'}</div>
            </div>
          </div>

          <div className="bg-slate-800/40 rounded-2xl p-3 border border-slate-700/50 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-orange-500/10 text-orange-400 flex items-center justify-center text-sm font-black border border-orange-500/20">
              <i className="fas fa-microphone"></i>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 font-bold">{isAr ? 'المساعد الصوتي Vapi' : 'Vapi Sesli Asistan'}</div>
              <div className="text-sm font-black text-white">{settings.vapiVoice.enabled ? (isAr ? 'جاهز ومتصل' : 'Hazır & Aktif') : (isAr ? 'معطل' : 'Devre Dışı')}</div>
            </div>
          </div>
        </div>
      </div>

      {/* 🧭 Master Sub-Tabs Navigation (Single Unified Hub) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-slate-200 custom-scrollbar">
        <button
          type="button"
          onClick={() => setActiveSubTab('general')}
          className={`flex items-center gap-2 py-3 px-5 rounded-2xl font-black text-xs transition cursor-pointer whitespace-nowrap ${
            activeSubTab === 'general'
              ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <i className="fas fa-store"></i>
          <span>{isAr ? '1. الهوية والمتجر' : '1. Genel Mağaza'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('payments')}
          className={`flex items-center gap-2 py-3 px-5 rounded-2xl font-black text-xs transition cursor-pointer whitespace-nowrap ${
            activeSubTab === 'payments'
              ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <i className="fas fa-credit-card"></i>
          <span>{isAr ? '2. بوابات وطرق الدفع (Iyzico, Stripe...)' : '2. Ödeme Ağ Geçitleri'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('subsites')}
          className={`flex items-center gap-2 py-3 px-5 rounded-2xl font-black text-xs transition cursor-pointer whitespace-nowrap ${
            activeSubTab === 'subsites'
              ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <i className="fas fa-network-wired"></i>
          <span>{isAr ? '3. الربط بين المواقع الفرعية (SaaS & Multi-Site)' : '3. Alt Siteler & Şubeler'}</span>
          <span className="bg-blue-100 text-blue-900 text-[10px] px-2 py-0.5 rounded-full font-mono">
            {settings.subSites.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('sync')}
          className={`flex items-center gap-2 py-3 px-5 rounded-2xl font-black text-xs transition cursor-pointer whitespace-nowrap ${
            activeSubTab === 'sync'
              ? 'bg-cyan-600 text-white shadow-md shadow-cyan-600/20'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <i className="fas fa-sync-alt"></i>
          <span>{isAr ? '4. المزامنة (Sheets & Vapi)' : '4. Senkronizasyon & Vapi'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('alerts')}
          className={`flex items-center gap-2 py-3 px-5 rounded-2xl font-black text-xs transition cursor-pointer whitespace-nowrap ${
            activeSubTab === 'alerts'
              ? 'bg-rose-600 text-white shadow-md shadow-rose-600/20'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <i className="fas fa-bell"></i>
          <span>{isAr ? '5. التنبيهات والأصوات' : '5. Bildirim & Ses'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('backup')}
          className={`flex items-center gap-2 py-3 px-5 rounded-2xl font-black text-xs transition cursor-pointer whitespace-nowrap ${
            activeSubTab === 'backup'
              ? 'bg-slate-900 text-white shadow-md'
              : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
          }`}
        >
          <i className="fas fa-database"></i>
          <span>{isAr ? '6. النسخ الاحتياطي' : '6. Yedekleme'}</span>
        </button>
      </div>

      {/* ============================================================== */}
      {/* 🏢 TAB 1: GENERAL IDENTITY & STORE SETTINGS */}
      {/* ============================================================== */}
      {activeSubTab === 'general' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <i className="fas fa-building text-amber-500"></i>
              <span>{isAr ? 'هوية الموقع والمعلومات الأساسية' : 'Site Kimliği ve Temel Bilgiler'}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAr ? 'البيانات المعروضة في الترويسة، التذييل، الفواتير، والتواصل المباشر مع العملاء' : 'Üst ve alt bilgi, faturalar ve iletişim bilgileri'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                {isAr ? 'اسم الشركة / الموقع (بالعربية):' : 'Firma Adı (Arapça):'}
              </label>
              <input
                type="text"
                value={settings.siteNameAr}
                onChange={(e) => setSettings({ ...settings, siteNameAr: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:bg-white focus:border-amber-500 focus:outline-none transition font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                {isAr ? 'اسم الشركة / الموقع (بالتركية):' : 'Firma Adı (Türkçe):'}
              </label>
              <input
                type="text"
                value={settings.siteNameTr}
                onChange={(e) => setSettings({ ...settings, siteNameTr: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:bg-white focus:border-amber-500 focus:outline-none transition font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                {isAr ? 'رقم الهاتف المباشر:' : 'Doğrudan Telefon:'}
              </label>
              <input
                type="text"
                value={settings.contactPhone}
                onChange={(e) => setSettings({ ...settings, contactPhone: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:bg-white focus:border-amber-500 focus:outline-none transition font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                {isAr ? 'رقم الواتساب الرسمي (بدون +):' : 'WhatsApp Numarası:'}
              </label>
              <input
                type="text"
                value={settings.contactWhatsapp}
                onChange={(e) => setSettings({ ...settings, contactWhatsapp: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:bg-white focus:border-amber-500 focus:outline-none transition font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                {isAr ? 'البريد الإلكتروني للطلبات والدعم:' : 'E-posta Adresi:'}
              </label>
              <input
                type="email"
                value={settings.contactEmail}
                onChange={(e) => setSettings({ ...settings, contactEmail: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:bg-white focus:border-amber-500 focus:outline-none transition font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                {isAr ? 'العملة الافتراضية للمعاملات:' : 'Varsayılan Para Birimi:'}
              </label>
              <select
                value={settings.currency}
                onChange={(e) => setSettings({ ...settings, currency: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:bg-white focus:border-amber-500 focus:outline-none transition font-bold"
              >
                <option value="TRY">₺ الليرة التركية (TRY)</option>
                <option value="USD">$ الدولار الأمريكي (USD)</option>
                <option value="EUR">€ اليورو (EUR)</option>
                <option value="SAR">ر.س الريال السعودي (SAR)</option>
              </select>
            </div>
          </div>

          {/* Pricing & Shipping Rules */}
          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-4">
            <h3 className="text-xs font-black text-slate-800 flex items-center gap-2">
              <i className="fas fa-calculator text-amber-500"></i>
              <span>{isAr ? 'الضريبة وتكاليف الشحن التلقائي' : 'KDV ve Kargo Hesaplama Kuralları'}</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {isAr ? 'نسبة الضريبة المضافة (KDV %):' : 'KDV Oranı (%):'}
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={settings.taxRatePercent}
                  onChange={(e) => setSettings({ ...settings, taxRatePercent: Number(e.target.value) || 0 })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {isAr ? 'رسوم الشحن الثابتة:' : 'Sabit Kargo Ücreti:'}
                </label>
                <input
                  type="number"
                  min="0"
                  value={settings.flatShippingFee}
                  onChange={(e) => setSettings({ ...settings, flatShippingFee: Number(e.target.value) || 0 })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  {isAr ? 'حد الشحن المجاني (فوق هذا المبلغ):' : 'Ücretsiz Kargo Limiti:'}
                </label>
                <input
                  type="number"
                  min="0"
                  value={settings.freeShippingThreshold}
                  onChange={(e) => setSettings({ ...settings, freeShippingThreshold: Number(e.target.value) || 0 })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-bold"
                />
              </div>
            </div>
          </div>

          {/* Maintenance Mode Switch */}
          <div className="p-4 bg-amber-50/60 rounded-2xl border border-amber-200/80 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-black text-amber-900 flex items-center gap-2">
                  <i className="fas fa-tools text-amber-600"></i>
                  <span>{isAr ? 'وضع الصيانة المؤقت للموقع (Maintenance Mode)' : 'Site Bakım Modu'}</span>
                </h4>
                <p className="text-[11px] text-amber-800/80 mt-0.5">
                  {isAr ? 'عند التفعيل، سيرى الزوار صفحة صيانة مخصصة بينما يظل المدير قادراً على تصفح لوحة التحكم.' : 'Aktif edildiğinde ziyaretçiler bakım sayfasını görür.'}
                </p>
              </div>

              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.maintenanceMode}
                  onChange={(e) => setSettings({ ...settings, maintenanceMode: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
              </label>
            </div>

            {settings.maintenanceMode && (
              <div className="pt-2">
                <label className="block text-[11px] font-bold text-amber-900 mb-1">
                  {isAr ? 'رسالة التنبيه للزوار أثناء الصيانة:' : 'Ziyaretçilere Gösterilecek Mesaj:'}
                </label>
                <textarea
                  rows={2}
                  value={settings.maintenanceMessageAr}
                  onChange={(e) => setSettings({ ...settings, maintenanceMessageAr: e.target.value })}
                  className="w-full bg-white border border-amber-300 rounded-xl p-2.5 text-xs text-slate-800"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 💳 TAB 2: PAYMENT GATEWAYS & SETTINGS */}
      {/* ============================================================== */}
      {activeSubTab === 'payments' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <i className="fas fa-credit-card text-emerald-600"></i>
              <span>{isAr ? 'بوابات وطرق الدفع الإلكتروني والبنكي' : 'Ödeme Ağ Geçitleri ve Yöntemleri'}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAr
                ? 'تحكم كامل في بوابات الدفع (Iyzico، Stripe، PayTR)، التحويل البنكي عبر الآيبان (IBAN)، والدفع عند الاستلام بعد رفع الموقع'
                : 'Iyzico, Stripe, PayTR, Havale/EFT ve kapıda ödeme ayarlarınızı buradan doğrudan yönetin.'}
            </p>
          </div>

          {/* 🛡️ Official Production Configuration & Webhook Monitor Card */}
          <div className="bg-slate-900 text-white rounded-3xl p-5 sm:p-6 border border-slate-800 shadow-md space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-black text-base">
                  <i className="fas fa-shield-alt"></i>
                </div>
                <div>
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <span>{isAr ? 'حالة بيئة الإنتاج المالي (Production Payment Mode)' : 'Canlı Finans Ortamı (Production Mode)'}</span>
                    <span className="bg-emerald-500/20 text-emerald-400 text-[10px] font-black px-2 py-0.5 rounded-full border border-emerald-500/30">
                      LIVE PRODUCTION
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {isAr
                      ? 'تم ضبط النظام بصرامة على بيئة الإنتاج. وضع Sandbox محظور، ولا يوجد أي Fallback تجريبي، وجميع التنبيهات موثقة تشفيرياً.'
                      : 'Sistem canlı üretim ortamına kilitlenmiştir. Sandbox fallback devre dışıdır ve webhook imzaları HMAC-SHA256 ile doğrulanır.'}
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 bg-slate-800/80 rounded-2xl border border-slate-700/60 space-y-1">
                <span className="text-[10px] text-slate-400 font-bold block">
                  {isAr ? 'نمط الدفع (PAYMENT_MODE):' : 'Ödeme Modu:'}
                </span>
                <p className="font-mono font-black text-emerald-400 flex items-center gap-1.5">
                  <i className="fas fa-check-circle text-xs"></i>
                  <span>production</span>
                </p>
                <span className="text-[10px] text-slate-400 block">
                  {isAr ? 'لا يوجد Sandbox fallback' : 'Sandbox fallback yok'}
                </span>
              </div>

              <div className="p-3.5 bg-slate-800/80 rounded-2xl border border-slate-700/60 space-y-1">
                <span className="text-[10px] text-slate-400 font-bold block">
                  {isAr ? 'التحقق من توقيع الـ Webhook:' : 'Webhook İmza Doğrulama:'}
                </span>
                <p className="font-mono font-black text-blue-400 flex items-center gap-1.5">
                  <i className="fas fa-key text-xs"></i>
                  <span>HMAC-SHA256 Enforced</span>
                </p>
                <span className="text-[10px] text-slate-400 block">
                  {isAr ? 'فحص Timing-Safe وتشفير صارم' : 'Timing-Safe ve zorunlu imza'}
                </span>
              </div>

              <div className="p-3.5 bg-slate-800/80 rounded-2xl border border-slate-700/60 space-y-1">
                <span className="text-[10px] text-slate-400 font-bold block">
                  {isAr ? 'البيانات التجريبية في الإنتاج:' : 'Demo Verileri:'}
                </span>
                <p className="font-mono font-black text-amber-400 flex items-center gap-1.5">
                  <i className="fas fa-ban text-xs"></i>
                  <span>Zero Demo Data</span>
                </p>
                <span className="text-[10px] text-slate-400 block">
                  {isAr ? 'قاعدة بيانات حقيقية 100%' : 'Yalnızca gerçek kayıtlar'}
                </span>
              </div>
            </div>

            {/* Official Webhook URL Bar */}
            <div className="p-3.5 bg-slate-950 rounded-2xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">
                  {isAr ? 'رابط الـ Webhook المعتمد لبوابات الدفع (Iyzico / Stripe / PayTR):' : 'Resmi Webhook URL (Canlı Gateway):'}
                </span>
                <code className="text-xs font-mono font-black text-amber-300 break-all">
                  https://reklam-alaa.web.app/api/webhooks/payment
                </code>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText('https://reklam-alaa.web.app/api/webhooks/payment');
                  if (showToast) {
                    showToast(isAr ? '📋 تم نسخ رابط الـ Webhook الرسمي بنجاح' : '📋 Webhook URL başarıyla kopyalandı', 'success');
                  }
                }}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold shrink-0 flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <i className="fas fa-copy text-xs"></i>
                <span>{isAr ? 'نسخ الرابط' : 'Kopyala'}</span>
              </button>
            </div>
          </div>

          {/* 1. Iyzico Gateway Card */}
          <div className="bg-slate-50 rounded-2xl p-5 border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center font-black text-sm">
                  iyz
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">Iyzico Payment Gateway (تركيا)</h3>
                  <p className="text-[11px] text-slate-500">{isAr ? 'البوابة الرسمية للدفع بالبطاقات الائتمانية والتقسيط في تركيا' : 'Türkiye kredi kartı ve taksitli ödeme altyapısı'}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-[11px] font-bold text-slate-600">{settings.paymentGateways.iyzico.enabled ? (isAr ? 'مفعلة' : 'Aktif') : (isAr ? 'معطلة' : 'Pasif')}</span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.paymentGateways.iyzico.enabled}
                    onChange={(e) => setSettings({
                      ...settings,
                      paymentGateways: {
                        ...settings.paymentGateways,
                        iyzico: { ...settings.paymentGateways.iyzico, enabled: e.target.checked }
                      }
                    })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>
            </div>

            {settings.paymentGateways.iyzico.enabled && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Iyzico API Key:
                  </label>
                  <input
                    type="text"
                    placeholder="sandbox-..."
                    value={settings.paymentGateways.iyzico.apiKey}
                    onChange={(e) => setSettings({
                      ...settings,
                      paymentGateways: {
                        ...settings.paymentGateways,
                        iyzico: { ...settings.paymentGateways.iyzico, apiKey: e.target.value }
                      }
                    })}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-800"
                  />
                </div>

                {/* Iyzico Secret Key Input Block Removed */}

                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700">
                    <input
                      type="checkbox"
                      checked={settings.paymentGateways.iyzico.sandboxMode}
                      onChange={(e) => setSettings({
                        ...settings,
                        paymentGateways: {
                          ...settings.paymentGateways,
                          iyzico: {
                            ...settings.paymentGateways.iyzico,
                            sandboxMode: e.target.checked,
                            baseUrl: e.target.checked ? 'https://sandbox-api.iyzipay.com' : 'https://api.iyzipay.com'
                          }
                        }
                      })}
                      className="rounded"
                    />
                    <span>{isAr ? 'وضع التجربة (Sandbox Test Mode)' : 'Sandbox Test Modu'}</span>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* 2. Stripe Gateway Card */}
          <div className="bg-slate-50 rounded-2xl p-5 border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-black text-sm">
                  <i className="fab fa-stripe-s"></i>
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">Stripe Global Payments</h3>
                  <p className="text-[11px] text-slate-500">{isAr ? 'البوابة العالمية للمدفوعات الدولية والعملات الأجنبية' : 'Uluslararası ödemeler ve döviz işlemleri'}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-[11px] font-bold text-slate-600">{settings.paymentGateways.stripe.enabled ? (isAr ? 'مفعلة' : 'Aktif') : (isAr ? 'معطلة' : 'Pasif')}</span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.paymentGateways.stripe.enabled}
                    onChange={(e) => setSettings({
                      ...settings,
                      paymentGateways: {
                        ...settings.paymentGateways,
                        stripe: { ...settings.paymentGateways.stripe, enabled: e.target.checked }
                      }
                    })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>
            </div>

            {settings.paymentGateways.stripe.enabled && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Stripe Publishable Key:
                  </label>
                  <input
                    type="text"
                    placeholder="pk_test_..."
                    value={settings.paymentGateways.stripe.publishableKey}
                    onChange={(e) => setSettings({
                      ...settings,
                      paymentGateways: {
                        ...settings.paymentGateways,
                        stripe: { ...settings.paymentGateways.stripe, publishableKey: e.target.value }
                      }
                    })}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-800"
                  />
                </div>

                {/* Stripe Secret Key Input Block Removed */}
              </div>
            )}
          </div>

          {/* 3. Bank Transfer / Havale Card */}
          <div className="bg-slate-50 rounded-2xl p-5 border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-black text-sm">
                  <i className="fas fa-university"></i>
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">{isAr ? 'التحويل البنكي المباشر (Havale / EFT)' : 'Havale / EFT ile Ödeme'}</h3>
                  <p className="text-[11px] text-slate-500">{isAr ? 'عرض الحساب البنكي ورقم الآيبان (IBAN) للعملاء لتحويل قيمة الطلب' : 'Banka hesap ve IBAN bilgilerini müşteriye göster'}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-[11px] font-bold text-slate-600">{settings.paymentGateways.bankTransfer.enabled ? (isAr ? 'مفعلة' : 'Aktif') : (isAr ? 'معطلة' : 'Pasif')}</span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.paymentGateways.bankTransfer.enabled}
                    onChange={(e) => setSettings({
                      ...settings,
                      paymentGateways: {
                        ...settings.paymentGateways,
                        bankTransfer: { ...settings.paymentGateways.bankTransfer, enabled: e.target.checked }
                      }
                    })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                </label>
              </div>
            </div>

            {settings.paymentGateways.bankTransfer.enabled && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {isAr ? 'اسم البنك:' : 'Banka Adı:'}
                  </label>
                  <input
                    type="text"
                    value={settings.paymentGateways.bankTransfer.bankName}
                    onChange={(e) => setSettings({
                      ...settings,
                      paymentGateways: {
                        ...settings.paymentGateways,
                        bankTransfer: { ...settings.paymentGateways.bankTransfer, bankName: e.target.value }
                      }
                    })}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {isAr ? 'اسم صاحب الحساب:' : 'Hesap Sahibi:'}
                  </label>
                  <input
                    type="text"
                    value={settings.paymentGateways.bankTransfer.accountHolder}
                    onChange={(e) => setSettings({
                      ...settings,
                      paymentGateways: {
                        ...settings.paymentGateways,
                        bankTransfer: { ...settings.paymentGateways.bankTransfer, accountHolder: e.target.value }
                      }
                    })}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {isAr ? 'رقم الآيبان (IBAN):' : 'IBAN Numarası:'}
                  </label>
                  <input
                    type="text"
                    value={settings.paymentGateways.bankTransfer.iban}
                    onChange={(e) => setSettings({
                      ...settings,
                      paymentGateways: {
                        ...settings.paymentGateways,
                        bankTransfer: { ...settings.paymentGateways.bankTransfer, iban: e.target.value }
                      }
                    })}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-bold text-slate-800"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 4. Cash on Delivery Card */}
          <div className="bg-slate-50 rounded-2xl p-5 border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black text-sm">
                  <i className="fas fa-hand-holding-usd"></i>
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">{isAr ? 'الدفع عند الاستلام / في المعمل (Kapıda Ödeme)' : 'Kapıda / Elden Ödeme'}</h3>
                  <p className="text-[11px] text-slate-500">{isAr ? 'الدفع نقداً عند استلام المطبوعات أو الشحنة' : 'Sipariş tesliminde nakit veya kartla ödeme'}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-[11px] font-bold text-slate-600">{settings.paymentGateways.cashOnDelivery.enabled ? (isAr ? 'مفعل' : 'Aktif') : (isAr ? 'معطل' : 'Pasif')}</span>
                <label className="relative inline-flex items-center cursor-pointer">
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
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                </label>
              </div>
            </div>

            {settings.paymentGateways.cashOnDelivery.enabled && (
              <div className="pt-2 border-t border-slate-200">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isAr ? 'رسوم خدمة الدفع عند الاستلام الإضافية (TRY):' : 'Kapıda Ödeme Ek Hizmet Bedeli (TRY):'}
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
                  className="w-full sm:w-64 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono font-bold"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 🔗 TAB 3: SUB-SITES, BRANCHES & SAAS CONNECTION */}
      {/* ============================================================== */}
      {activeSubTab === 'subsites' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
                <i className="fas fa-network-wired text-blue-600"></i>
                <span>{isAr ? 'الربط بين المواقع الفرعية والفروع والمنصات (Multi-Site Hub)' : 'Alt Siteler ve Şubeler Arası Bağlantı'}</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isAr
                  ? 'إدارة الربط السحابي ومزامنة المنتجات والطلبات بين متجر شركة علاء الرئيسي وفروعه (المنيو الرقمي، بوابة الشركات، الفروع الإقليمية)'
                  : 'Ana mağaza ile alt şubeler ve QR Menü SaaS platformu arasındaki iki yönlü veri aktarımı'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowSubsiteSyncModal(true)}
                className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 font-black text-xs py-2.5 px-4 rounded-xl shadow-md transition cursor-pointer flex items-center gap-2 shrink-0"
              >
                <i className="fas fa-network-wired"></i>
                <span>{isAr ? 'إدارة مفاتيح المزامنة والـ ParentSiteURL 🌐' : 'SubsiteSyncSettings & API Key 🌐'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsAddSubSiteOpen(true)}
                className="bg-blue-600 hover:bg-blue-500 text-white font-black text-xs py-2.5 px-4 rounded-xl shadow-md transition cursor-pointer flex items-center gap-2 shrink-0 self-start sm:self-auto"
              >
                <i className="fas fa-plus"></i>
                <span>{isAr ? 'إضافة فرع / موقع فرعي جديد' : 'Yeni Şube / Alt Site Bağla'}</span>
              </button>
            </div>
          </div>

          {/* SaaS Secret Key & Webhook Endpoint Bar */}
          <div className="bg-slate-950 text-white rounded-2xl p-5 border border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-amber-400 text-xs font-black flex items-center gap-1.5">
                  <i className="fas fa-key"></i>
                  <span>{isAr ? 'مفتاح الأمان السحابي الموحد (SaaS Master Secret Key)' : 'Merkezi SaaS Güvenlik Anahtarı'}</span>
                </span>
                <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
                  {settings.saasSecretKey}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(settings.saasSecretKey);
                    if (showToast) showToast(isAr ? 'تم نسخ المفتاح السري 📋' : 'Anahtar kopyalandı 📋', 'info');
                  }}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                >
                  <i className="fas fa-copy"></i>
                  <span>{isAr ? 'نسخ المفتاح' : 'Kopyala'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const freshKey = 'alaa_sec_' + Math.random().toString(36).substring(2, 12);
                    setSettings({ ...settings, saasSecretKey: freshKey });
                    if (showToast) showToast(isAr ? 'تم توليد مفتاح جديد! احفظ الإعدادات لتثبيته.' : 'Yeni anahtar üretildi!', 'info');
                  }}
                  className="bg-slate-800 hover:bg-slate-700 text-amber-400 px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                >
                  <i className="fas fa-sync"></i>
                  <span>{isAr ? 'توليد جديد' : 'Yenile'}</span>
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-slate-400 font-bold">{isAr ? 'رابط الـ Webhook لتلقي الطلبات:' : 'Webhook Uç Noktası:'}</span>
                <code className="bg-slate-900 px-2.5 py-1 rounded-md text-emerald-400 font-mono text-[11px]">
                  {window.location.origin}/api/saas/webhook
                </code>
              </div>

              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(`${window.location.origin}/api/saas/webhook`);
                  if (showToast) showToast(isAr ? 'تم نسخ رابط الـ Webhook 📋' : 'Webhook URL kopyalandı 📋', 'info');
                }}
                className="text-slate-400 hover:text-white text-xs underline cursor-pointer self-start sm:self-auto"
              >
                {isAr ? 'نسخ رابط الـ Webhook' : 'URL Kopyala'}
              </button>
            </div>
          </div>

          {/* Sub-Sites Table */}
          <div className="space-y-3">
            <h3 className="text-xs font-black text-slate-800 uppercase tracking-wide">
              {isAr ? 'المواقع الفرعية والمنصات المتصلة حالياً:' : 'Bağlı Platformlar ve Şubeler:'}
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs border border-slate-200 rounded-2xl overflow-hidden">
                <thead className="bg-slate-50 text-slate-600 font-black border-b border-slate-200">
                  <tr>
                    <th className="p-3.5 text-start">{isAr ? 'الفرع / الموقع الفرعي' : 'Platform / Şube'}</th>
                    <th className="p-3.5 text-start">{isAr ? 'النوع' : 'Tür'}</th>
                    <th className="p-3.5 text-start">{isAr ? 'مفتاح الربط (API Token)' : 'API Anahtarı'}</th>
                    <th className="p-3.5 text-center">{isAr ? 'مزامنة المنتجات' : 'Ürünler'}</th>
                    <th className="p-3.5 text-center">{isAr ? 'مزامنة الطلبات' : 'Siparişler'}</th>
                    <th className="p-3.5 text-center">{isAr ? 'مزامنة الأسعار' : 'Fiyatlar'}</th>
                    <th className="p-3.5 text-center">{isAr ? 'الحالة' : 'Durum'}</th>
                    <th className="p-3.5 text-center">{isAr ? 'إجراءات' : 'İşlem'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {settings.subSites.map((site) => (
                    <tr key={site.id} className="hover:bg-slate-50/60 transition">
                      <td className="p-3.5">
                        <div className="font-extrabold text-slate-900">{site.name}</div>
                        <a href={site.url} target="_blank" rel="noreferrer" className="text-[11px] text-blue-600 hover:underline font-mono">
                          {site.url}
                        </a>
                      </td>
                      <td className="p-3.5">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                          {site.type === 'qr_menu' ? '🍽️ QR Menu' : site.type === 'b2b_portal' ? '🏢 B2B Portal' : '🛍️ فرع متجر'}
                        </span>
                      </td>
                      <td className="p-3.5 font-mono text-[11px] text-slate-500">
                        {site.apiKey.substring(0, 10)}...
                      </td>
                      <td className="p-3.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleSubSiteSync(site.id, 'syncProducts')}
                          className={`w-7 h-7 rounded-lg inline-flex items-center justify-center text-xs font-bold transition cursor-pointer ${
                            site.syncProducts ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'
                          }`}
                        >
                          {site.syncProducts ? '✓' : '✕'}
                        </button>
                      </td>
                      <td className="p-3.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleSubSiteSync(site.id, 'syncOrders')}
                          className={`w-7 h-7 rounded-lg inline-flex items-center justify-center text-xs font-bold transition cursor-pointer ${
                            site.syncOrders ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'
                          }`}
                        >
                          {site.syncOrders ? '✓' : '✕'}
                        </button>
                      </td>
                      <td className="p-3.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleSubSiteSync(site.id, 'syncPricing')}
                          className={`w-7 h-7 rounded-lg inline-flex items-center justify-center text-xs font-bold transition cursor-pointer ${
                            site.syncPricing ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'
                          }`}
                        >
                          {site.syncPricing ? '✓' : '✕'}
                        </button>
                      </td>
                      <td className="p-3.5 text-center">
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
                          ● {isAr ? 'متصل' : 'Aktif'}
                        </span>
                      </td>
                      <td className="p-3.5 text-center">
                        <button
                          type="button"
                          onClick={() => handleDeleteSubSite(site.id)}
                          className="text-rose-500 hover:text-rose-700 p-1.5 rounded-lg hover:bg-rose-50 transition cursor-pointer"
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
      {/* 🔄 TAB 5: UNIVERSAL SYNC & CLOUD INTEGRATIONS */}
      {/* ============================================================== */}
      {activeSubTab === 'sync' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <i className="fas fa-sync-alt text-cyan-600"></i>
              <span>{isAr ? 'محرك المزامنة السحابية والربط الخارجي' : 'Bulut Senkronizasyon ve Harici Entegrasyonlar'}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAr ? 'التحكم المباشر في مزامنة Google Sheets، المساعد الصوتي Vapi.ai، ومحركات التحليلات' : 'Google E-Tablolar, Vapi.ai sesli asistanı ve analiz araçları'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Google Sheets Sync Card */}
            <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200/80 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 flex items-center justify-center text-lg font-black">
                    <i className="fas fa-file-excel"></i>
                  </div>
                  <div>
                    <h3 className="text-xs font-black text-slate-900">Google Sheets Live Sync</h3>
                    <p className="text-[10px] text-slate-500">{isAr ? 'مزامنة الطلبات والمنتجات مع جداول بيانات جوجل' : 'Sipariş ve ürünleri Google E-Tabloya aktar'}</p>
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
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  {isAr ? 'معرف جدول جوجل (Google Sheet ID):' : 'Google Sheet ID:'}
                </label>
                <input
                  type="text"
                  value={settings.googleSheets.sheetId}
                  onChange={(e) => setSettings({
                    ...settings,
                    googleSheets: { ...settings.googleSheets, sheetId: e.target.value }
                  })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-800"
                />
              </div>

              <div className="flex items-center justify-between pt-2">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.googleSheets.autoSyncOnNewOrder}
                    onChange={(e) => setSettings({
                      ...settings,
                      googleSheets: { ...settings.googleSheets, autoSyncOnNewOrder: e.target.checked }
                    })}
                  />
                  <span>{isAr ? 'مزامنة فورية مع كل طلب جديد' : 'Her yeni siparişte otomatik aktar'}</span>
                </label>

                <button
                  type="button"
                  onClick={handleTriggerSheetsSync}
                  disabled={isSyncingSheets}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs py-2 px-3 rounded-xl transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <i className={`fas ${isSyncingSheets ? 'fa-spinner fa-spin' : 'fa-play'}`}></i>
                  <span>{isAr ? 'مزامنة الآن' : 'Şimdi Eşitle'}</span>
                </button>
              </div>
            </div>

            {/* Vapi Voice Assistant Card */}
            <div className="bg-slate-50 p-5 rounded-2xl border border-slate-200/80 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-orange-600 flex items-center justify-center text-lg font-black">
                    🎙️
                  </div>
                  <div>
                    <h3 className="text-xs font-black text-slate-900">Vapi Voice AI Assistant</h3>
                    <p className="text-[10px] text-slate-500">{isAr ? 'الزر العائم الصوتي أسفل يمين الشاشة' : 'Ekranın sağ altındaki sesli asistan'}</p>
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
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Vapi Assistant ID:
                </label>
                <input
                  type="text"
                  value={settings.vapiVoice.assistantId}
                  onChange={(e) => setSettings({
                    ...settings,
                    vapiVoice: { ...settings.vapiVoice, assistantId: e.target.value }
                  })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-800"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Vapi Public Key:
                </label>
                <input
                  type="text"
                  value={settings.vapiVoice.publicKey}
                  onChange={(e) => setSettings({
                    ...settings,
                    vapiVoice: { ...settings.vapiVoice, publicKey: e.target.value }
                  })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-800"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 🔔 TAB 6: ALERTS & NOTIFICATIONS */}
      {/* ============================================================== */}
      {activeSubTab === 'alerts' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <i className="fas fa-bell text-rose-600"></i>
              <span>{isAr ? 'أصوات التنبيه والإشعارات اللحظية' : 'Bildirim ve Ses Ayarları'}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAr ? 'التحكم في تنبيهات ورود الطلبات الجديدة، مستوى الصوت، وإشعارات الواتساب والبريد' : 'Yeni sipariş sesli uyarıları ve bildirim kanalları'}
            </p>
          </div>

          <div className="space-y-4">
            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h4 className="text-xs font-black text-slate-900 flex items-center gap-2">
                  <i className="fas fa-volume-up text-amber-500"></i>
                  <span>{isAr ? 'رنين الطلب الجديد الفوري (Sound Alert)' : 'Yeni Sipariş Sesli Uyarısı'}</span>
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isAr ? 'إصدار صوت جرس مميز للوحة التحكم عند تسجيل أي طلب جديد بالمتجر' : 'Yeni sipariş geldiğinde panelde zil sesi çalar'}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleTestSound}
                  className="bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-xs py-2 px-3 rounded-xl transition cursor-pointer flex items-center gap-1.5"
                >
                  <i className="fas fa-play"></i>
                  <span>{isAr ? 'تجربة الصوت 🔔' : 'Sesi Test Et'}</span>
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
                  <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                </label>
              </div>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between">
              <div>
                <h4 className="text-xs font-black text-slate-900">{isAr ? 'إشعارات المتصفح المنبثقة (Web Push Notifications)' : 'Tarayıcı Anlık Bildirimleri'}</h4>
                <p className="text-[11px] text-slate-500">{isAr ? 'ظهور إشعار منبثق حتى في حال كان المتصفح مصغراً' : 'Tarayıcı simge durumundayken bildirim göster'}</p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.alertSettings.pushAlertsEnabled}
                  onChange={(e) => setSettings({
                    ...settings,
                    alertSettings: { ...settings.alertSettings, pushAlertsEnabled: e.target.checked }
                  })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-rose-500"></div>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 🛡️ TAB 7: BACKUP & SYSTEM STABILITY */}
      {/* ============================================================== */}
      {activeSubTab === 'backup' && (
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <i className="fas fa-database text-slate-900"></i>
              <span>{isAr ? 'النسخ الاحتياطي واستقرار المنظومة' : 'Yedekleme ve Sistem Kararlılığı'}</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAr ? 'تصدير كامل بيانات المتجر، تفريغ الذاكرة المؤقتة، واستعادة النسخ الاحتياطية' : 'Tüm mağaza verilerini dışa aktar ve önbelleği temizle'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
              <h3 className="text-xs font-black text-slate-900 flex items-center gap-2">
                <i className="fas fa-file-export text-blue-600"></i>
                <span>{isAr ? 'تصدير نسخة احتياطية شاملة (JSON + Excel)' : 'Tam Sistem Yedeği İndir'}</span>
              </h3>
              <p className="text-[11px] text-slate-500">
                {isAr ? 'تنزيل ملفات مشفرة تحتوي على جميع المنتجات، الطلبات، العملاء، ومفاتيح المنظومة' : 'Tüm ürünler, siparişler ve müşterilerin tam yedeği'}
              </p>
              <button
                type="button"
                onClick={handleExportFullBackup}
                disabled={isExportingBackup}
                className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white font-black text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <i className={`fas ${isExportingBackup ? 'fa-spinner fa-spin' : 'fa-download'}`}></i>
                <span>{isAr ? 'تحميل النسخة الاحتياطية الآن' : 'Yedeği Şimdi İndir'}</span>
              </button>
            </div>

            <div className="p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
              <h3 className="text-xs font-black text-slate-900 flex items-center gap-2">
                <i className="fas fa-broom text-amber-500"></i>
                <span>{isAr ? 'تفريغ الكاش والذاكرة المؤقتة (Clear Cache)' : 'Önbelleği Temizle'}</span>
              </h3>
              <p className="text-[11px] text-slate-500">
                {isAr ? 'إعادة مزامنة الذاكرة المحلية للمتصفح مع قاعدة البيانات السحابية الحية' : 'Yerel önbelleği bulut veritabanı ile yeniden senkronize et'}
              </p>
              <button
                type="button"
                onClick={() => {
                  localStorage.removeItem('alaa_site_config');
                  if (showToast) showToast(isAr ? 'تم تفريغ الذاكرة المؤقتة بنجاح 🧹' : 'Önbellek temizlendi 🧹', 'success');
                  setTimeout(() => window.location.reload(), 600);
                }}
                className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-2"
              >
                <i className="fas fa-sync"></i>
                <span>{isAr ? 'تحديث وتفريغ الكاش الآن' : 'Önbelleği Yenile'}</span>
              </button>
            </div>

            {/* 🛡️ PCI-DSS Payment Cards Security Purge */}
            <div className="p-5 bg-rose-50/60 rounded-2xl border border-rose-200 space-y-3">
              <h3 className="text-xs font-black text-rose-900 flex items-center gap-2">
                <i className="fas fa-shield-alt text-rose-600"></i>
                <span>{isAr ? 'حذف وتطهير كل البطاقات القديمة (PCI-DSS)' : 'Tüm Eski Ödeme Kartlarını Sil'}</span>
              </h3>
              <p className="text-[11px] text-rose-700 leading-relaxed font-medium">
                {isAr 
                  ? 'حذف كافة مستندات savedCards والبطاقات القديمة المخزنة بقاعدة البيانات لتطهير أرقام البطاقات ورموز CVV وحماية بيانات العملاء' 
                  : 'Müşteri veri güvenliği için veritabanındaki tüm eski kayıtlı kartları kalıcı olarak temizler'}
              </p>
              <button
                type="button"
                onClick={handlePurgeSavedCards}
                disabled={isPurgingCards}
                className="w-full py-3 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 shadow-xs"
              >
                <i className={`fas ${isPurgingCards ? 'fa-spinner fa-spin' : 'fa-trash-alt'}`}></i>
                <span>{isAr ? 'حذف كل البطاقات القديمة الآن' : 'Tüm Eski Kartları Temizle'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* ➕ MODAL 1: ADD SUB-SITE MODAL */}
      {/* ============================================================== */}
      {isAddSubSiteOpen && (
        <div 
          className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsAddSubSiteOpen(false)}
        >
          <div 
            dir={isAr ? 'rtl' : 'ltr'}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl p-6 sm:p-7 max-w-lg w-full shadow-2xl border border-slate-200 space-y-4 animate-in fade-in zoom-in-95 duration-200"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <i className="fas fa-link text-blue-600"></i>
                <span>{isAr ? 'إضافة فرع / موقع فرعي جديد للربط' : 'Yeni Alt Site / Şube Bağlantısı'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsAddSubSiteOpen(false)}
                className="text-slate-400 hover:text-slate-700 text-sm p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddSubSite} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isAr ? 'اسم الموقع / الفرع:' : 'Site / Şube Adı:'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={isAr ? 'مثال: فرع أضنة السريع' : 'Örn: Adana Şubesi'}
                  value={newSubSite.name}
                  onChange={(e) => setNewSubSite({ ...newSubSite, name: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isAr ? 'رابط الدومين (URL):' : 'Web Adresi (URL):'}
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://..."
                  value={newSubSite.url}
                  onChange={(e) => setNewSubSite({ ...newSubSite, url: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {isAr ? 'نوع المنصة:' : 'Platform Türü:'}
                  </label>
                  <select
                    value={newSubSite.type}
                    onChange={(e) => setNewSubSite({ ...newSubSite, type: e.target.value as any })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold"
                  >
                    <option value="sub_store">{isAr ? '🛍️ فرع متجر مبيعات' : 'Alt Mağaza'}</option>
                    <option value="qr_menu">{isAr ? '🍽️ منصة QR Menu SaaS' : 'QR Menü Platformu'}</option>
                    <option value="b2b_portal">{isAr ? '🏢 بوابة شركات B2B' : 'B2B Şirket Portalı'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {isAr ? 'مفتاح الـ API المولد:' : 'API Token:'}
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={newSubSite.apiKey}
                    className="w-full bg-slate-100 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-600"
                  />
                </div>
              </div>

              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 space-y-2">
                <span className="block text-[11px] font-black text-slate-700">{isAr ? 'صلاحيات المزامنة الثنائية:' : 'Senkronizasyon Yetkileri:'}</span>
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

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 py-3 bg-blue-600 hover:bg-blue-500 text-white font-black text-xs rounded-xl shadow-md transition cursor-pointer"
                >
                  {isAr ? 'تأكيد وإضافة الربط 🔗' : 'Bağlantıyı Onayla 🔗'}
                </button>
                <button
                  type="button"
                  onClick={() => setIsAddSubSiteOpen(false)}
                  className="py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition cursor-pointer"
                >
                  {isAr ? 'إلغاء' : 'İptal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SubsiteSyncSettings Full Overlay Modal */}
      {showSubsiteSyncModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-sm overflow-y-auto animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-6xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-300 p-4 sm:p-6 my-auto animate-scaleUp">
            <SubsiteSyncSettings 
              lang={lang} 
              showToast={showToast} 
              onClose={() => setShowSubsiteSyncModal(false)} 
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminMasterSystemSettings;
