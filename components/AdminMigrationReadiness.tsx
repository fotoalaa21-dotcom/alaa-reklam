import React, { useMemo, useState } from 'react';
import { Lang } from '../types';
import { MasterSettingsSubTabId } from '../utils/adminSearchIndex';
import { formatNumberLatin } from '../utils/localeFormat';
import { downloadFile } from '../utils/downloadHelper';

export interface MigrationServiceItem {
  id: string;
  name: string;
  status: string;
  currentTarget: string;
  includedInBackup: boolean;
  migrationActionAr: string;
  migrationActionTr?: string;
}

interface AdminMigrationReadinessProps {
  lang: Lang;
  isSuperAdmin: boolean;
  vaultStatus: Record<string, { configured: boolean; masked?: string; rotatedAt?: string | null }>;
  ordersCount: number;
  productsCount: number;
  usersCount: number;
  migrationServices: MigrationServiceItem[];
  isLoadingStatus: boolean;
  onRefreshStatus: () => void;
  onOpenSubTab: (subTab: MasterSettingsSubTabId) => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type HostingModeId = 'cloud_run' | 'vps_node' | 'firebase_hybrid' | 'custom_domain';

const DEFAULT_SERVICES: MigrationServiceItem[] = [
  {
    id: 'firebase_core',
    name: 'Firebase Project & Core SDK',
    status: 'connected',
    currentTarget: 'alaa-reklam',
    includedInBackup: true,
    migrationActionAr: 'عند النقل لاستضافة جديدة: استبدل ملف firebase-applet-config.json ببيانات مشروع Firebase الجديد فقط.',
    migrationActionTr: 'Yeni projeye taşırken yalnızca firebase-applet-config.json dosyasını güncelleyin.',
  },
  {
    id: 'firestore_db',
    name: 'Cloud Firestore Database',
    status: 'connected',
    currentTarget: 'ai-studio-alaacompany',
    includedInBackup: true,
    migrationActionAr: 'جميع المجموعات (المنتجات، الأقسام، الباقات، الشركاء، المعرض، التقييمات، الطلبات، الإعدادات) تُصدَّر في ملف JSON واحد وتُستعاد بضغطة زر.',
    migrationActionTr: 'Tüm koleksiyonlar tek JSON dosyasına aktarılır ve tek tıkla geri yüklenir.',
  },
  {
    id: 'firebase_auth',
    name: 'Firebase Authentication (RBAC & Google Sign-In)',
    status: 'connected',
    currentTarget: 'Google OAuth & Staff Roles',
    includedInBackup: true,
    migrationActionAr: 'بيانات الموظفين والأدوار محفوظة ضمن النسخة الاحتياطية؛ فعّل Google Sign-In وأضف الدومين الجديد في Authorized Domains.',
    migrationActionTr: 'Personel rolleri yedekte saklanır; Firebase Console içinden yeni domaini Authorized Domains listesine ekleyin.',
  },
  {
    id: 'media_storage',
    name: 'Storage & Cloudinary CDN (الصور والملفات)',
    status: 'connected',
    currentTarget: 'Cloudinary CDN + Local Assets (/assets/*)',
    includedInBackup: true,
    migrationActionAr: 'جميع روابط الصور الخارجية وملفات /assets تنتقل تلقائياً مع الكود والنسخة الاحتياطية دون كسر أي صورة.',
    migrationActionTr: 'Cloudinary bağlantıları ve yerel görseller yedek ve kod ile birlikte sorunsuz taşınır.',
  },
  {
    id: 'fcm_notifications',
    name: 'FCM & Telegram Instant Alerts (الإشعارات)',
    status: 'connected',
    currentTarget: 'Telegram Bot Webhook + Browser Alerts',
    includedInBackup: true,
    migrationActionAr: 'انقل مفاتيح TELEGRAM_BOT_TOKEN و TELEGRAM_CHAT_ID في خزنة المفاتيح (API Vault) أو ملف البيئة .env على الخادم الجديد.',
    migrationActionTr: 'TELEGRAM_BOT_TOKEN ve TELEGRAM_CHAT_ID değerlerini yeni sunucunun .env veya API kasasına tanımlayın.',
  },
  {
    id: 'cloud_functions_server',
    name: 'Node.js Express Backend & Zero-Quota Cache',
    status: 'connected',
    currentTarget: 'server.ts (Port 3000) + Disk Cache',
    includedInBackup: true,
    migrationActionAr: 'الخادم مدمج بالكامل في server.ts ويعمل مباشرة عبر npm run build && npm start على أي استضافة Node.js 20+.',
    migrationActionTr: 'Sunucu server.ts içinde hazırdır; Node.js 20+ üzerinde npm run build && npm start ile doğrudan çalışır.',
  },
  {
    id: 'domain_settings',
    name: 'Domain Settings, CORS & SSL Security',
    status: 'connected',
    currentTarget: 'alaa-reklam.com + Authorized Origins',
    includedInBackup: true,
    migrationActionAr: 'عند ربط دومين جديد: وجّه سجلات DNS (A / CNAME) إلى الخادم وأضف الدومين في متغير ALLOWED_ORIGINS أو AUTHORIZED_ORIGINS.',
    migrationActionTr: 'Yeni domain bağlarken DNS yönlendirmesini yapın ve domaini CORS izin listesine ekleyin.',
  },
];

const REQUIRED_ENV_KEY_NAMES = [
  'PORT',
  'NODE_ENV',
  'APP_URL',
  'ALLOWED_ORIGINS',
  'GEMINI_API_KEY',
  'RESEND_API_KEY',
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
  'SAAS_SECRET_KEY',
  'SHEETS_WEBHOOK_SECRET',
  'GOOGLE_MAPS_SERVER_KEY',
  'EXCHANGE_RATE_API_KEY',
  'WHATSAPP_BUSINESS_TOKEN',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_CHAT_ID',
  'IYZICO_API_KEY',
  'IYZICO_SECRET_KEY',
  'PAYTR_MERCHANT_ID',
  'PAYTR_MERCHANT_KEY',
  'PAYTR_MERCHANT_SALT',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
];

export const AdminMigrationReadiness: React.FC<AdminMigrationReadinessProps> = ({
  lang,
  isSuperAdmin,
  vaultStatus,
  ordersCount,
  productsCount,
  usersCount,
  migrationServices,
  isLoadingStatus,
  onRefreshStatus,
  onOpenSubTab,
  showToast,
}) => {
  const isAr = lang === 'ar';
  const [hostingMode, setHostingMode] = useState<HostingModeId>('cloud_run');
  const [checklist, setChecklist] = useState<Record<string, boolean>>({
    backupDownloaded: false,
    envKeysPrepared: false,
    oauthDomainsAdded: false,
    rulesDeployed: false,
    dnsSslVerified: false,
  });

  const servicesList = migrationServices.length > 0 ? migrationServices : DEFAULT_SERVICES;

  const configuredSecretsCount = useMemo(
    () => Object.values(vaultStatus).filter((item) => Boolean(item?.configured)).length,
    [vaultStatus]
  );

  const completedChecklistCount = useMemo(
    () => Object.values(checklist).filter(Boolean).length,
    [checklist]
  );

  const totalChecklistCount = Object.keys(checklist).length;

  const readinessPercent = useMemo(() => {
    const baseScore = 80;
    const checklistBonus = Math.round((completedChecklistCount / totalChecklistCount) * 20);
    return Math.min(100, baseScore + checklistBonus);
  }, [completedChecklistCount, totalChecklistCount]);

  const hostingGuide = useMemo(() => {
    const guides: Record<HostingModeId, { titleAr: string; titleTr: string; badge: string; stepsAr: string[]; stepsTr: string[] }> = {
      cloud_run: {
        titleAr: 'النشر على Google Cloud Run / Docker (موصى به)',
        titleTr: 'Google Cloud Run / Docker Dağıtımı (Önerilen)',
        badge: 'Container Ready',
        stepsAr: [
          'تنزيل آخر نسخة احتياطية JSON من تبويب النسخ الاحتياطي قبل أي نقل.',
          'بناء الحاوية أو التشغيل مباشرة عبر: npm install && npm run build && npm start على المنفذ 3000.',
          'تعيين متغيرات البيئة (الأسماء فقط في القائمة أدناه) داخل Secret Manager أو Cloud Run Env.',
          'تحديث Firebase Authorized Domains برابط خدمة Cloud Run أو الدومين المخصص.',
        ],
        stepsTr: [
          'Taşımadan önce Yedekleme sekmesinden güncel JSON yedeğini indirin.',
          'Konteyneri port 3000 üzerinde npm install && npm run build && npm start ile başlatın.',
          'Ortam değişkenlerini Cloud Run Secret Manager / Env alanına tanımlayın.',
          'Firebase Authorized Domains listesine Cloud Run veya özel alan adınızı ekleyin.',
        ],
      },
      vps_node: {
        titleAr: 'الاستضافة على خادم خاص VPS (Node.js 20+ و Nginx / PM2)',
        titleTr: 'Özel VPS Sunucusu (Node.js 20+ & Nginx / PM2)',
        badge: 'VPS + PM2',
        stepsAr: [
          'تثبيت Node.js 20+ مع PM2 لإبقاء خادم Express قيد التشغيل الدائم.',
          'بناء الواجهة وتشغيل السيرفر عبر: pm2 start "npx tsx server.ts" --name alaa-reklam.',
          'تهيئة Nginx Reverse Proxy على المنفذ 3000 مع شهادة SSL مجانية عبر Certbot.',
          'نسخ قيم المفاتيح السرية إلى ملف .env محمي على السيرفر بصلاحيات 600 فقط.',
        ],
        stepsTr: [
          'Node.js 20+ ve PM2 kurulumunu tamamlayın.',
          'Uygulamayı derleyip port 3000 üzerinde PM2 ile başlatın.',
          'Nginx Reverse Proxy + Certbot SSL sertifikasını yapılandırın.',
          'Gizli anahtarları yalnızca sunucuda güvenli .env dosyasına kaydedin.',
        ],
      },
      firebase_hybrid: {
        titleAr: 'الانتقال إلى مشروع Firebase جديد مع خادم API خارجي',
        titleTr: 'Yeni Firebase Projesine Geçiş + Harici API Sunucusu',
        badge: 'New Firebase Project',
        stepsAr: [
          'إنشاء المشروع الجديد في Firebase وتفعيل Firestore و Authentication (Google Sign-In).',
          'استبدال بيانات firebase-applet-config.json ونشر قواعد الحماية firestore.rules.',
          'رفع النسخة الاحتياطية JSON عبر أداة الاستعادة لاستيراد المنتجات والإعدادات بضغطة زر.',
          'تحديث المفاتيح في تبويب خزنة المفاتيح ليتم حفظها داخل settings/api_vault الجديد.',
        ],
        stepsTr: [
          'Yeni Firebase projesinde Firestore ve Authentication (Google) servislerini açın.',
          'firebase-applet-config.json bilgilerini güncelleyip firestore.rules kurallarını yayınlayın.',
          'Yedekleme sekmesinden JSON yedeğini tek tıkla geri yükleyin.',
          'API Kasası üzerinden sunucu sırlarını yeni projeye kaydedin.',
        ],
      },
      custom_domain: {
        titleAr: 'ربط دومين مخصص (alaa-reklam.com) وشهادة SSL',
        titleTr: 'Özel Alan Adı (Domain) ve SSL Bağlantısı',
        badge: 'DNS & SSL',
        stepsAr: [
          'إضافة سجلات DNS من نوع A أو CNAME لدى مزوّد الدومين لتشير إلى الاستضافة.',
          'إضافة الدومين في Firebase Console → Authentication → Settings → Authorized Domains.',
          'تفعيل إعادة التوجيه التلقائي HTTPS وإضافة الدومين في ALLOWED_ORIGINS.',
          'اختبار Webhook الدفع وتيليجرام بعد تفعيل الدومين للتأكد من عدم تعطل الروابط.',
        ],
        stepsTr: [
          'Domain panelinden DNS A veya CNAME kayıtlarını sunucuya yönlendirin.',
          'Firebase Authorized Domains listesine alan adınızı ekleyin.',
          'HTTPS yönlendirmesini ve ALLOWED_ORIGINS ayarını doğrulayın.',
          'Ödeme webhook ve Telegram bağlantısını canlı domain üzerinden test edin.',
        ],
      },
    };
    return guides[hostingMode];
  }, [hostingMode]);

  const handleCopyEnvKeysList = () => {
    const template = REQUIRED_ENV_KEY_NAMES.map((k) => `${k}=`).join('\n');
    navigator.clipboard?.writeText(template).then(() => {
      showToast?.(
        isAr
          ? '📋 تم نسخ قائمة أسماء متغيرات البيئة المطلوبة (بدون قيم سرية) بنجاح!'
          : '📋 Gerekli ortam değişkeni adları (gizli değerler olmadan) kopyalandı!',
        'success'
      );
    }).catch(() => {
      showToast?.(isAr ? 'تعذر النسخ التلقائي للحافظة' : 'Panoya kopyalanamadı', 'error');
    });
  };

  const handleDownloadMigrationBlueprint = () => {
    const safeBlueprint = {
      schemaVersion: 'alaa-migration-blueprint-v1',
      generatedAt: new Date().toISOString(),
      selectedHostingMode: hostingMode,
      summaryCounts: {
        products: productsCount,
        orders: ordersCount,
        users: usersCount,
        configuredServerSecretsCount: configuredSecretsCount,
      },
      requiredEnvironmentKeyNamesOnly: REQUIRED_ENV_KEY_NAMES,
      configuredVaultKeyFlags: Object.fromEntries(
        Object.entries(vaultStatus).map(([k, v]) => [k, { configured: Boolean(v?.configured) }])
      ),
      services: servicesList,
      checklist,
    };

    const blob = new Blob([JSON.stringify(safeBlueprint, null, 2)], { type: 'application/json' });
    downloadFile(blob, `Alaa_Migration_Blueprint_${new Date().toISOString().split('T')[0]}.json`);
    showToast?.(
      isAr ? '📥 تم تنزيل ملف جاهزية النقل (خالي من أي أسرار) بنجاح!' : '📥 Taşıma planı dosyası (sırsız) indirildi!',
      'success'
    );
  };

  const checklistItems: Array<{ key: string; ar: string; tr: string }> = [
    { key: 'backupDownloaded', ar: 'تم تنزيل أحدث نسخة احتياطية كاملة (JSON)', tr: 'En güncel tam JSON yedeği indirildi' },
    { key: 'envKeysPrepared', ar: 'تم تجهيز متغيرات البيئة وخزنة المفاتيح على الخادم الجديد', tr: 'Yeni sunucu için ortam değişkenleri hazırlandı' },
    { key: 'oauthDomainsAdded', ar: 'تمت إضافة الدومين في Firebase Authorized Domains', tr: 'Domain Firebase Authorized Domains listesine eklendi' },
    { key: 'rulesDeployed', ar: 'تم التحقق من نشر قواعد الحماية firestore.rules', tr: 'firestore.rules güvenlik kuralları doğrulandı' },
    { key: 'dnsSslVerified', ar: 'تم التحقق من شهادة SSL وروابط Webhook للدفع وتيليجرام', tr: 'SSL sertifikası ve webhook bağlantıları doğrulandı' },
  ];

  return (
    <div className="space-y-4">
      {/* Executive Standalone Header */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.85)]" />
                <i className="fas fa-server text-purple-600" />
                <span>{isAr ? 'شاشة جاهزية النقل والاستضافة الخارجية' : 'Taşıma Hazırlığı ve Harici Sunucu Merkezi'}</span>
              </h2>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-black font-mono">
                {isAr ? `الجاهزية ${formatNumberLatin(readinessPercent)}%` : `%${formatNumberLatin(readinessPercent)} Hazır`}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-bold">
                {isAr ? 'صفر استهلاك قراءات (Zero-Read)' : '0 Okuma Tüketimi'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {isAr
                ? 'شاشة مستقلة لإدارة خطوات الانتقال إلى استضافة خارجية أو خادم خاص أو مشروع Firebase جديد دون تداخل مع النسخ الاحتياطي.'
                : 'Harici sunucuya, VPS ortama veya yeni Firebase projesine geçiş adımlarını yönetin.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefreshStatus}
              disabled={isLoadingStatus}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-black text-xs transition cursor-pointer flex items-center gap-1.5"
            >
              <i className={`fas fa-sync-alt text-[11px] ${isLoadingStatus ? 'fa-spin' : ''}`} />
              <span>{isAr ? 'تحديث الحالة' : 'Durumu Yenile'}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenSubTab('backup')}
              className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-black text-xs transition cursor-pointer flex items-center gap-1.5"
            >
              <i className="fas fa-database text-[11px]" />
              <span>{isAr ? 'النسخ الاحتياطي' : 'Yedekleme'}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenSubTab('apikeys')}
              className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs transition cursor-pointer flex items-center gap-1.5"
            >
              <i className="fas fa-key text-[11px] text-emerald-400" />
              <span>{isAr ? 'خزنة المفاتيح' : 'API Kasası'}</span>
            </button>
          </div>
        </div>

        {/* Snapshot KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="text-[11px] font-bold text-slate-500">{isAr ? 'المنتجات والطلبات' : 'Ürün ve Sipariş'}</div>
            <div className="text-sm font-black text-slate-900 font-mono mt-0.5">
              {formatNumberLatin(productsCount)} / {formatNumberLatin(ordersCount)}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="text-[11px] font-bold text-slate-500">{isAr ? 'الحسابات والموظفون' : 'Kullanıcı ve Personel'}</div>
            <div className="text-sm font-black text-slate-900 font-mono mt-0.5">
              {formatNumberLatin(usersCount)}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <div className="text-[11px] font-bold text-emerald-800 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981]" />
              <span>{isAr ? 'المفاتيح النشطة بالخزنة' : 'Aktif Sunucu Anahtarları'}</span>
            </div>
            <div className="text-sm font-black text-emerald-950 font-mono mt-0.5">
              {formatNumberLatin(configuredSecretsCount)} {isAr ? 'مفتاح نشط' : 'Aktif'}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <div className="text-[11px] font-bold text-slate-500">{isAr ? 'اكتمال قائمة الفحص' : 'Kontrol Listesi'}</div>
            <div className="text-sm font-black text-slate-900 font-mono mt-0.5">
              {formatNumberLatin(completedChecklistCount)} / {formatNumberLatin(totalChecklistCount)}
            </div>
          </div>
        </div>
      </div>

      {/* Hosting Target Options + Tailored Instructions */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
              <i className="fas fa-sliders-h text-indigo-600" />
              <span>{isAr ? 'خيارات بيئة الاستضافة المستهدفة' : 'Hedef Sunucu & Barındırma Seçenekleri'}</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {isAr ? 'اختر نوع الاستضافة لعرض خطوات النقل المخصصة لها.' : 'Özel adımları görmek için hedef ortamı seçin.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyEnvKeysList}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-black transition cursor-pointer flex items-center gap-1.5"
            >
              <i className="fas fa-copy text-slate-600" />
              <span>{isAr ? 'نسخ أسماء متغيرات .env' : '.env Anahtar Listesini Kopyala'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadMigrationBlueprint}
              className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-black transition cursor-pointer flex items-center gap-1.5"
            >
              <i className="fas fa-file-export" />
              <span>{isAr ? 'تنزيل مخطط النقل (JSON آمن)' : 'Güvenli Taşıma Planı İndir'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {([
            { id: 'cloud_run', icon: 'fa-cloud', ar: 'Cloud Run / Docker', tr: 'Cloud Run / Docker' },
            { id: 'vps_node', icon: 'fa-server', ar: 'خادم VPS + Nginx', tr: 'VPS + Nginx' },
            { id: 'firebase_hybrid', icon: 'fa-fire', ar: 'مشروع Firebase جديد', tr: 'Yeni Firebase' },
            { id: 'custom_domain', icon: 'fa-globe', ar: 'ربط دومين و SSL', tr: 'Özel Domain & SSL' },
          ] as Array<{ id: HostingModeId; icon: string; ar: string; tr: string }>).map((opt) => {
            const active = hostingMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setHostingMode(opt.id)}
                className={`p-3 rounded-xl border text-start transition cursor-pointer flex items-center gap-2.5 ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                }`}
              >
                <i className={`fas ${opt.icon} text-xs ${active ? 'text-emerald-400' : 'text-slate-500'}`} />
                <span className="text-xs font-black truncate">{isAr ? opt.ar : opt.tr}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Tailored Steps */}
          <div className="lg:col-span-7 p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-black text-slate-900">
                {isAr ? hostingGuide.titleAr : hostingGuide.titleTr}
              </h4>
              <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-mono font-bold text-slate-700">
                {hostingGuide.badge}
              </span>
            </div>
            <ol className="space-y-2">
              {(isAr ? hostingGuide.stepsAr : hostingGuide.stepsTr).map((stepText, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-xs text-slate-700 bg-white p-2.5 rounded-lg border border-slate-100">
                  <span className="w-5 h-5 rounded-full bg-slate-900 text-white font-mono text-[10px] font-black flex items-center justify-center shrink-0">
                    {formatNumberLatin(idx + 1)}
                  </span>
                  <span className="leading-relaxed">{stepText}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* Interactive Pre-Migration Checklist */}
          <div className="lg:col-span-5 p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
            <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
              <i className="fas fa-tasks text-emerald-600" />
              <span>{isAr ? 'قائمة التحقق قبل النقل' : 'Taşıma Öncesi Kontrol Listesi'}</span>
            </h4>
            <div className="space-y-2">
              {checklistItems.map((item) => {
                const checked = Boolean(checklist[item.key]);
                return (
                  <label
                    key={item.key}
                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition ${
                      checked
                        ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => setChecklist((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                      className="mt-0.5 accent-emerald-600"
                    />
                    <span className="text-xs font-bold leading-snug">{isAr ? item.ar : item.tr}</span>
                  </label>
                );
              })}
            </div>
            {!isSuperAdmin && (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                {isAr
                  ? 'ملاحظة: تنفيذ الاستعادة الكاملة وتعديل مفاتيح الخزنة متاح للمدير العام فقط.'
                  : 'Not: Tam geri yükleme ve kasa düzenleme yalnızca Süper Yönetici yetkisindedir.'}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Connected Services Matrix */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/90 shadow-2xs space-y-3.5">
        <div className="border-b border-slate-100 pb-2.5 flex items-center justify-between gap-2">
          <h3 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-2">
            <i className="fas fa-project-diagram text-emerald-600" />
            <span>{isAr ? 'حالة الخدمات المرتبطة بالمشروع وخطوات نقلها' : 'Bağlı Servislerin Canlı Durumu ve Taşıma Adımları'}</span>
          </h3>
          <span className="text-[11px] font-mono font-bold text-slate-500">
            {formatNumberLatin(servicesList.length)} {isAr ? 'خدمات' : 'servis'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {servicesList.map((svc) => (
            <div
              key={svc.id}
              className="p-3.5 rounded-xl bg-slate-50/90 border border-slate-200/80 flex flex-col justify-between gap-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.85)] shrink-0" />
                    <span>{svc.name}</span>
                  </h4>
                  <div className="text-[10px] font-mono text-slate-500 mt-0.5" dir="ltr">
                    {svc.currentTarget}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-black shrink-0">
                  {svc.includedInBackup ? (isAr ? 'مشمول بالنسخة ✓' : 'Yedekte Dahil ✓') : (isAr ? 'يدوي' : 'Manuel')}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed bg-white p-2.5 rounded-lg border border-slate-100">
                <strong className="text-slate-800">{isAr ? 'خطوة النقل: ' : 'Taşıma Adımı: '}</strong>
                {isAr ? svc.migrationActionAr : (svc.migrationActionTr || svc.migrationActionAr)}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default AdminMigrationReadiness;
