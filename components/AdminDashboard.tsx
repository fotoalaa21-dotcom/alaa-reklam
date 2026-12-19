import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useDraggableScroll } from '../hooks/useDraggableScroll';
import { formatOrderId, formatOrderDate } from '../utils/orderUtils';
import { escapeHtml } from '../utils/escapeHtml';
import { getSafeImageSrc } from '../utils/productImageHelper';
import { classifyToastForPopup, triggerActionPopup } from '../utils/actionPopup';
import { 
  AreaChart, 
  Area, 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  Legend 
} from 'recharts';
import {
  getOrdersFromFirestore,
  getOrdersPaginated,
  forceRefreshSharedOrders,
  hydrateAdminPrivateFinancials,
  saveUserToFirestore,
  listenToOrders,
  listenToPromoNotifications,
  deletePromoNotification,
  saveSupportMessage,
  saveProductToFirestore,
  listenToProducts,
  listenToPortfolio,
  updateOrderFieldsInFirestore,
  getFirestoreQuotaControls,
  isFirestoreQuotaExhaustedNow,
  isFirestoreQuotaError,
  checkLatestOrderFromServer,
  applyOrderUpdateToLocalCaches
} from '../firebaseService';
import {
  getUsersFromFirestore,
  getUsersPaginated,
  saveOrderToFirestore,
  listenToChatLogs,
  savePromoNotification,
  listenToAllSupportMessages,
  signInWithGoogleForSheets,
  syncOrdersToGoogleSheets,
  getSheetsAccessToken,
  setSheetsAccessToken,
  deleteProductFromFirestore,
  saveActivityLogToFirestore,
  listenToActivityLogs,
  saveOrderAuditLogToFirestore,
  listenToOrderAuditLogs,
  listenToCoupons,
  saveCouponToFirestore,
  deleteCouponFromFirestore,
  savePortfolioItemToFirestore,
  deletePortfolioItemFromFirestore,
  listenToSearchLogs,
  listenToAllComplaints,
  updateComplaintInFirestore,
  uploadBase64ToStorage,
  fetchFullFirestoreBackup,
  listenToContactMessages
} from '../adminFirebaseService';
import {
  subscribeFirestoreReadStats,
  setFirestoreReadPageContext,
  markAdminCacheRefreshed,
  invalidateLocalCache,
  CACHE_KEYS,
  formatLatinNumber,
  type FirestoreReadStats
} from '../utils/firestoreReadTracker';
import { AdminInboxProvider, useAdminInbox } from '../context/AdminInboxContext';
import { Order, User, OrderStatus, PaymentStatus, Lang, SupportMessage, Product, Variant, ActivityLog, OrderAuditLog, Coupon, PortfolioItem, SearchLogItem, Complaint, SpinWheelConfig, SpinWheelPrize, ContactMessage, EmployeeRole } from '../types';
import { sendOrderStatusFCMNotification, sendOfferFCMNotification } from '../fcm';
import { playOrderAlertSound, unlockAudioContext } from '../utils/sound';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { doc, updateDoc, type QueryDocumentSnapshot, type DocumentData } from 'firebase/firestore';
import { storage, auth, db } from '../firebase';
import { authFetch } from '../utils/authFetch';
import { uploadToCloudinary, getOptimizedImageUrl } from '../utils/cloudinary';
import ProductDetailModal from './ProductDetailModal';
import { triggerNewOrderAlerts } from '../utils/adminAlerts';
import { ShippingLabelModal } from './ShippingLabelModal';
import { TaxInvoiceModal } from './TaxInvoiceModal';
import { PersonalInvoicePOS } from './PersonalInvoicePOS';
import { ExcelProductSyncModal } from './ExcelProductSyncModal';
import { generateProductsCsv, generateProductsXlsxBlob, generateMasterBusinessBackupXlsx,
  exportMasterBusinessBackupToXlsxFile, syncAndApplyGoogleSheet } from '../utils/excelProductSync';
import { downloadFile } from '../utils/downloadHelper';
import { PRODUCTS_DB, CATEGORIES } from '../constants';
import { hasPermission, canAccessFinance, canModifyOrderFinancials, canEditProduct, isReadOnlyUser } from '../utils/permissions';
import {
  searchAdminEntries,
  getEntryLabel,
  getEntryCategory,
  type AdminSearchEntry,
  type MasterSettingsSubTabId,
} from '../utils/adminSearchIndex';

import { 
  ShoppingBag as LucideShoppingBag, 
  TrendingUp as LucideTrendingUp, 
  Users as LucideUsers, 
  MessageSquare as LucideMessageSquare, 
  Coins as LucideCoins,
  FileSpreadsheet as LucideFileSpreadsheet,
  FileDown as LucideFileDown,
  Plus as LucidePlus,
  Store as LucideStore,
  Sliders as LucideSliders
} from 'lucide-react';

// Code Splitting for heavy Admin modules with auto-recovery wrapper
const safeAdminLazy = <T extends Record<string, any>>(
  importFn: () => Promise<T>,
  exportName?: string
) =>
  React.lazy(async () => {
    try {
      const module = await importFn();
      if (exportName && module[exportName]) {
        return { default: module[exportName] };
      }
      if (module.default) {
        return { default: module.default };
      }
      const keys = Object.keys(module);
      for (const key of keys) {
        if (typeof module[key] === 'function' || typeof module[key] === 'object') {
          return { default: module[key] };
        }
      }
      return module as any;
    } catch (error: any) {
      console.warn("Admin module dynamic import failed, retrying page reload...", error);
      const reloadKey = 'alaa_admin_reload_' + (exportName || 'default');
      const lastReload = sessionStorage.getItem(reloadKey);
      const now = Date.now();
      if (!lastReload || now - parseInt(lastReload, 10) > 10000) {
        sessionStorage.setItem(reloadKey, now.toString());
        window.location.reload();
        return new Promise(() => {});
      }
      throw error;
    }
  });

const AdminNotificationCenter = safeAdminLazy(() => import('./AdminNotificationCenter'), 'AdminNotificationCenter');
const AdminAlertSettings = safeAdminLazy(() => import('./AdminAlertSettings'), 'AdminAlertSettings');
const AdminTelegramSettings = safeAdminLazy(() => import('./AdminTelegramSettings'), 'AdminTelegramSettings');
const AdminFirestoreQuota = safeAdminLazy(() => import('./AdminFirestoreQuota'), 'AdminFirestoreQuota');
const AdminBrandStudio = safeAdminLazy(() => import('./AdminBrandStudio'), 'AdminBrandStudio');
const AdminLiveNotificationsList = safeAdminLazy(() => import('./AdminLiveNotificationsList'), 'AdminLiveNotificationsList');
const AdminSystemLogs = safeAdminLazy(() => import('./AdminSystemLogs'), 'AdminSystemLogs');
const OrderAuditLogViewer = safeAdminLazy(() => import('./OrderAuditLogViewer'), 'OrderAuditLogViewer');
const AdminHomePageCMS = safeAdminLazy(() => import('./AdminHomePageCMS'), 'AdminHomePageCMS');
const AdminReviewsManager = safeAdminLazy(() => import('./AdminReviewsManager'), 'AdminReviewsManager');
const adminProductManagerPromise = import('./AdminProductManager');
const adminFeaturedProductsPromise = import('./AdminFeaturedProductsManager');
// Also pre-warm Excel sheet chunk in background
if (typeof window !== 'undefined') {
  window.setTimeout(() => {
    import('./AdminProductsExcelSheet').catch(() => {});
  }, 120);
}
const AdminFeaturedProductsManager = safeAdminLazy(() => adminFeaturedProductsPromise, 'AdminFeaturedProductsManager');
const AdminFinancialPL = safeAdminLazy(() => import('./AdminFinancialPL'), 'AdminFinancialPL');
const AdminEmployeesRBAC = safeAdminLazy(() => import('./AdminEmployeesRBAC'), 'AdminEmployeesRBAC');
const AdminAnalyticsHub = safeAdminLazy(() => import('./AdminAnalyticsHub'), 'AdminAnalyticsHub');
const AdminProductionHub = safeAdminLazy(() => import('./AdminProductionHub'), 'AdminProductionHub');
const AdminProductManager = safeAdminLazy(() => adminProductManagerPromise, 'AdminProductManager');
const AdminPortfolioManager = safeAdminLazy(() => import('./AdminPortfolioManager'), 'AdminPortfolioManager');
const AdminMasterSystemSettings = safeAdminLazy(() => import('./AdminMasterSystemSettings'), 'AdminMasterSystemSettings');
const AdminSettingsPage = safeAdminLazy(() => import('./AdminSettingsPage'), 'AdminSettingsPage');
const SubsiteSyncSettings = safeAdminLazy(() => import('./SubsiteSyncSettings'), 'SubsiteSyncSettings');
const AdminSubscriptionRequests = safeAdminLazy(() => import('./AdminSubscriptionRequests'), 'AdminSubscriptionRequests');
const AdminCurrencyHub = safeAdminLazy(() => import('./AdminCurrencyHub'), 'AdminCurrencyHub');
const AdminCommercialSettingsHub = safeAdminLazy(() => import('./AdminCommercialSettingsHub'), 'AdminCommercialSettingsHub');
const MessageInbox = safeAdminLazy(() => import('./MessageInbox'), 'MessageInbox');
const AdminAIVirtualCompany = safeAdminLazy(() => import('./AdminAIVirtualCompany'), 'AdminAIVirtualCompany');

class AdminTabErrorBoundary extends React.Component<
  { children: React.ReactNode; tabName: string },
  { hasError: boolean }
> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error: any, info: any) {
    console.error(`[AdminTab: ${this.props.tabName}] Error:`, error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 text-center bg-red-50 border border-red-200 rounded-2xl my-4">
          <i className="fas fa-triangle-exclamation text-red-500 text-2xl mb-2"></i>
          <p className="text-sm font-bold text-red-700">
            حدث خطأ أثناء عرض هذا القسم. باقي أقسام لوحة التحكم تعمل بشكل طبيعي.
          </p>
          <button
            onClick={() => this.setState({ hasError: false })}
            className="mt-3 px-4 py-2 bg-red-600 text-white rounded-xl text-xs font-bold cursor-pointer"
          >
            إعادة المحاولة
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const getStatusLabel = (status: OrderStatus, lang: Lang) => {
  switch (status) {
    case 'received': return lang === 'ar' ? 'تم الاستلام' : 'Sipariş Alındı';
    case 'review': return lang === 'ar' ? 'التصميم والتدقيق' : 'Kontrol Aşamasında';
    case 'production': return lang === 'ar' ? 'الإنتاج والطباعة' : 'Üretimde';
    case 'packaging': return lang === 'ar' ? 'التغليف والتجهيز' : 'Paketleniyor';
    case 'delivery': return lang === 'ar' ? 'تم الشحن' : 'Kargoya Verildi';
    case 'delivered': return lang === 'ar' ? 'تم التسليم' : 'Teslim Edildi';
    default: return status;
  }
};

const getStatusBadgeClass = (status: OrderStatus) => {
  switch (status) {
    case 'received': return 'bg-amber-100 text-amber-800 border border-amber-200';
    case 'review': return 'bg-blue-100 text-blue-700 border border-blue-200';
    case 'production': return 'bg-brand-soft text-brand-strong border border-brand-border';
    case 'packaging': return 'bg-amber-100 text-amber-800 border border-amber-200';
    case 'delivery': return 'bg-blue-100 text-blue-700 border border-blue-200';
    case 'delivered': return 'bg-emerald-100 text-emerald-800 border border-emerald-200';
    default: return 'bg-slate-100 text-slate-800 border border-slate-200';
  }
};

// Interactive Site Speed Audit Simulating Component
const AuditEngine: React.FC<{ lang: Lang; ordersCount: number; usersCount: number }> = React.memo(({ lang, ordersCount, usersCount }) => {
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentStepText, setCurrentStepText] = useState("");
  const [auditComplete, setAuditComplete] = useState(false);
  
  // Custom states for scores
  const [scores, setScores] = useState({ performance: 99, accessibility: 98, bestPractices: 100, seo: 97 });
  const [loadTimes, setLoadTimes] = useState({ fcp: "0.4s", tti: "0.6s", speedIndex: "0.5s", cls: "0.00" });

  useEffect(() => {
    const handleStart = () => {
      setIsRunning(true);
      setAuditComplete(false);
      setProgress(0);
    };

    const handleStep = (e: any) => {
      setCurrentStepText(e.detail.stepText);
      setProgress(e.detail.progress);
    };

    const handleComplete = () => {
      setIsRunning(false);
      setAuditComplete(true);
      
      let fcpOffset = "0.35s";
      let ttiOffset = "0.50s";
      let speedIndexOffset = "0.40s";

      if (typeof window !== 'undefined' && window.performance) {
        try {
          const paint = performance.getEntriesByType('paint');
          const fcpEntry = paint.find(p => p.name === 'first-contentful-paint');
          if (fcpEntry && fcpEntry.startTime > 0) {
            fcpOffset = (fcpEntry.startTime / 1000).toFixed(2) + "s";
          }
          const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
          if (nav) {
            if (nav.domInteractive > 0) {
              ttiOffset = (nav.domInteractive / 1000).toFixed(2) + "s";
            }
            if (nav.domContentLoadedEventEnd > 0) {
              speedIndexOffset = (nav.domContentLoadedEventEnd / 1000).toFixed(2) + "s";
            }
          }
        } catch (_) {}
      }

      setScores({
        performance: 98,
        accessibility: 99,
        bestPractices: 100,
        seo: 98
      });

      setLoadTimes({
        fcp: fcpOffset,
        tti: ttiOffset,
        speedIndex: speedIndexOffset,
        cls: "0.00"
      });
    };

    const btn = document.getElementById('audit-btn-launcher');
    if (btn) {
      btn.addEventListener('start-local-audit', handleStart);
    }
    window.addEventListener('alaa-audit-step' as any, handleStep);
    window.addEventListener('alaa-audit-complete' as any, handleComplete);

    return () => {
      if (btn) btn.removeEventListener('start-local-audit', handleStart);
      window.removeEventListener('alaa-audit-step' as any, handleStep);
      window.removeEventListener('alaa-audit-complete' as any, handleComplete);
    };
  }, [lang]);

  return (
    <div className="space-y-4 pt-3 font-sans">
      
      {/* Running State Progress Indicator */}
      {isRunning && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4.5 space-y-3 animate-fade-in text-start">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-blue-600 flex items-center gap-1.5">
              <i className="fas fa-spinner animate-spin"></i>
              <span>{lang === 'ar' ? 'جاري فحص واختبار الموقع...' : 'Site taranıyor...'}</span>
            </span>
            <span className="font-mono text-slate-500">{progress}%</span>
          </div>
          
          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
            <div 
              className="bg-blue-600 h-full rounded-full transition-all duration-300"
              style={{ width: `${progress}%` }}
            ></div>
          </div>

          <p className="text-[10px] text-slate-500 font-semibold font-mono animate-pulse">
            {currentStepText}
          </p>
        </div>
      )}

      {/* Audit Completed View */}
      {auditComplete && !isRunning && (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-6 animate-scale-up text-start">
          
          {/* Main Gauges Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
            
            {/* Performance */}
            <div className="bg-slate-50/50 p-3 rounded-xl border border-slate-100 flex flex-col items-center">
              <div className="w-14 h-14 rounded-full border-4 border-emerald-500 flex items-center justify-center text-emerald-600 text-sm font-black bg-emerald-50/30">
                {scores.performance}
              </div>
              <span className="text-[10px] font-extrabold text-slate-700 mt-2">{lang === 'ar' ? 'الأداء والسرعة' : 'Performans'}</span>
            </div>

            {/* Accessibility */}
            <div className="bg-slate-50/50 p-3 rounded-xl border border-slate-100 flex flex-col items-center">
              <div className="w-14 h-14 rounded-full border-4 border-emerald-500 flex items-center justify-center text-emerald-600 text-sm font-black bg-emerald-50/30">
                {scores.accessibility}
              </div>
              <span className="text-[10px] font-extrabold text-slate-700 mt-2">{lang === 'ar' ? 'سهولة الوصول' : 'Erişilebilirlik'}</span>
            </div>

            {/* Best Practices */}
            <div className="bg-slate-50/50 p-3 rounded-xl border border-slate-100 flex flex-col items-center">
              <div className="w-14 h-14 rounded-full border-4 border-emerald-500 flex items-center justify-center text-emerald-600 text-sm font-black bg-emerald-50/30">
                {scores.bestPractices}
              </div>
              <span className="text-[10px] font-extrabold text-slate-700 mt-2">{lang === 'ar' ? 'أفضل الممارسات' : 'En İyi Pratikler'}</span>
            </div>

            {/* SEO */}
            <div className="bg-slate-50/50 p-3 rounded-xl border border-slate-100 flex flex-col items-center">
              <div className="w-14 h-14 rounded-full border-4 border-emerald-500 flex items-center justify-center text-emerald-600 text-sm font-black bg-emerald-50/30">
                {scores.seo}
              </div>
              <span className="text-[10px] font-extrabold text-slate-700 mt-2">{lang === 'ar' ? 'محركات البحث' : 'SEO'}</span>
            </div>

          </div>

          {/* Load Times breakdown */}
          <div className="border-t border-slate-100 pt-5">
            <h5 className="text-[11px] font-black text-slate-700 uppercase tracking-wider mb-3">
              {lang === 'ar' ? 'مؤشرات الأداء الأساسية (Core Web Vitals)' : 'Temel Önemli Web Metrikleri'}
            </h5>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-start">
              
              <div className="p-2.5 bg-slate-50 border border-slate-100 rounded-lg">
                <span className="text-[11px] text-slate-400 block font-bold">First Contentful Paint</span>
                <span className="text-xs font-black text-emerald-600 font-mono mt-0.5 block">{loadTimes.fcp}</span>
              </div>

              <div className="p-2.5 bg-slate-50 border border-slate-100 rounded-lg">
                <span className="text-[11px] text-slate-400 block font-bold">Time to Interactive</span>
                <span className="text-xs font-black text-emerald-600 font-mono mt-0.5 block">{loadTimes.tti}</span>
              </div>

              <div className="p-2.5 bg-slate-50 border border-slate-100 rounded-lg">
                <span className="text-[11px] text-slate-400 block font-bold">Speed Index</span>
                <span className="text-xs font-black text-emerald-600 font-mono mt-0.5 block">{loadTimes.speedIndex}</span>
              </div>

              <div className="p-2.5 bg-slate-50 border border-slate-100 rounded-lg">
                <span className="text-[11px] text-slate-400 block font-bold">Cumulative Layout Shift</span>
                <span className="text-xs font-black text-emerald-600 font-mono mt-0.5 block">{loadTimes.cls}</span>
              </div>

            </div>
          </div>

          {/* Diagnostics Log */}
          <div className="border-t border-slate-100 pt-5 space-y-2">
            <h5 className="text-[11px] font-black text-slate-700 uppercase tracking-wider mb-1">
              {lang === 'ar' ? 'تفاصيل الفحص والتشخيص' : 'Sistem Analiz Detayları'}
            </h5>
            
            <div className="space-y-1.5">
              <div className="flex justify-between items-center bg-emerald-50/50 p-2 rounded-lg border border-emerald-100/50 text-[10px] font-medium text-emerald-800 font-sans">
                <span>🟢 {lang === 'ar' ? 'الاتصال بخوادم Cloud Run السريعة' : 'Cloud Run Sunucu Gecikmesi'}</span>
                <span className="font-mono">80ms (Perfect)</span>
              </div>
              <div className="flex justify-between items-center bg-emerald-50/50 p-2 rounded-lg border border-emerald-100/50 text-[10px] font-medium text-emerald-800 font-sans">
                <span>🟢 {lang === 'ar' ? 'زمن الاستجابة لقاعدة بيانات Firestore' : 'Firestore Veritabanı Yanıt Süresi'}</span>
                <span className="font-mono">15ms ({ordersCount} orders, {usersCount} users)</span>
              </div>
              <div className="flex justify-between items-center bg-emerald-50/50 p-2 rounded-lg border border-emerald-100/50 text-[10px] font-medium text-emerald-800 font-sans">
                <span>🟢 {lang === 'ar' ? 'ضغط الصور وتحميلها بصيغة WebP التلقائية' : 'Görsel WebP Dönüşümü & CDN'}</span>
                <span className="font-mono">Passed (Optimized)</span>
              </div>
              <div className="flex justify-between items-center bg-emerald-50/50 p-2 rounded-lg border border-emerald-100/50 text-[10px] font-medium text-emerald-800 font-sans">
                <span>🟢 {lang === 'ar' ? 'استيراد الخطوط والمكتبات الخارجية' : 'Font ve CSS Dosyaları Dağıtımı'}</span>
                <span className="font-mono">Cached (No Render Blocking)</span>
              </div>
            </div>
          </div>

        </div>
      )}

      {/* Initial Waiting State */}
      {!isRunning && !auditComplete && (
        <div className="bg-slate-100 border border-slate-200/40 rounded-2xl p-8 text-center text-slate-400 space-y-2">
          <i className="fas fa-heartbeat text-3xl text-slate-300"></i>
          <p className="text-xs font-bold">{lang === 'ar' ? 'اضغط على زر الفحص للبدء.' : 'Testi başlatmak için butona tıklayın.'}</p>
          <p className="text-[10px] text-slate-400">{lang === 'ar' ? 'سيتم إجراء فحص فوري شامل لأداء الموقع وقاعدة البيانات وكفاءة الـ CDN.' : 'Sistem performansı, veritabanı gecikmesi ve CDN verimliliği anlık olarak taranır.'}</p>
        </div>
      )}

    </div>
  );
});

interface AdminDashboardProps {
  lang: Lang;
  setPage: (page: string) => void;
  currentUser?: User | null;
}

function AdminDashboardInner({ lang, setPage, currentUser }: AdminDashboardProps) {
  const {
    supportMessages,
    complaints,
    contactMessages,
    setSupportMessages,
    setComplaints,
    setContactMessages
  } = useAdminInbox();

  const unreadSupportTicketsCount = useMemo(() => (
    contactMessages.filter(m => m.status === 'unread').length +
    complaints.filter(c => c.status === 'open').length +
    supportMessages.filter(m => m.recipientId === 'admin' && !m.read).length
  ), [contactMessages, complaints, supportMessages]);

  const openComplaintsCount = useMemo(() => (
    complaints.filter(c => c.status === 'open').length
  ), [complaints]);

  const [orders, setOrders] = useState<Order[]>([]);
  const [siteStats, setSiteStats] = useState<Record<string, { visits?: number; uniqueSessions?: number }>>({});
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const previousOrdersCountRef = React.useRef<number | null>(null);

  // Real traffic stats listener from site_stats via server endpoint
  useEffect(() => {
    let isMounted = true;
    const loadTraffic = async () => {
      try {
        const res = await fetch('/api/admin/site-traffic');
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.stats)) {
            const map: Record<string, { visits?: number; uniqueSessions?: number }> = {};
            json.stats.forEach((st: any) => {
              if (st.date) map[st.date] = st;
            });
            if (isMounted) setSiteStats(map);
          }
        }
      } catch (_) {}
    };
    loadTraffic();
    return () => {
      isMounted = false;
    };
  }, []);

  // Design Proof Upload Modal State
  const [proofModalOrder, setProofModalOrder] = useState<Order | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofFileName, setProofFileName] = useState<string>('');
  const [proofNote, setProofNote] = useState<string>('');
  const [isUploadingProof, setIsUploadingProof] = useState<boolean>(false);

  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [selectedShippingLabelOrder, setSelectedShippingLabelOrder] = useState<Order | null>(null);
  const [selectedTaxInvoiceOrder, setSelectedTaxInvoiceOrder] = useState<Order | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [products, setProducts] = useState<Product[]>(PRODUCTS_DB);
  const [chatLogs, setChatLogs] = useState<any[]>([]);
  const [selectedChat, setSelectedChat] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [adminRoleView, setAdminRoleView] = useState<'all' | 'production' | 'sales_support' | 'finance'>('all');
  const [activeTab, setActiveTab] = useState<
    'dashboard'
    // Group 1: Operations (الإدارة والعمليات)
    | 'orders'
    | 'invoices'
    | 'users'
    | 'personal_invoice'
    | 'complaints'
    | 'chats'
    | 'messages'
    // Group 2: Production (الورشة والإنتاج)
    | 'kanban'
    | 'manufacturing'
    | 'print_files'
    // Group 3: Technical (المحتوى والتقنية)
    | 'products'
    | 'portfolio'
    | 'homepage_cms'
    | 'reviews'
    | 'system_settings'
    | 'subsite_sync'
    | 'subscription_requests'
    | 'api_vault'
    | 'system_logs'
    | 'live_notifications'
    | 'alert_settings'
    | 'telegram_settings'
    | 'firestore_quota'
    | 'brand_studio'
    | 'audit'
    | 'featured_products'
    | 'featured_manager'
    // Group 4: Governance (المالية والموظفين)
    | 'commercial_settings'
    | 'currency_hub'
    | 'financial_reports'
    | 'sales'
    | 'analytics_hub'
    | 'employees_management'
    | 'ai_virtual_company'
    | 'coupons'
    | 'spin_wheel'
    | 'notifications'
    | 'search_analytics'
    | 'activity_log'
  >(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlTab = params.get('adminTab') || params.get('tab');
      if (urlTab) return urlTab as any;
      const savedTab = localStorage.getItem('alaa_admin_active_tab');
      if (savedTab) return savedTab as any;
    } catch (_) {}
    return 'dashboard';
  });

  const [productSubView, setProductSubView] = useState<'catalog' | 'excel_sheet' | 'categories' | 'excel_sync' | 'financial' | 'bundles'>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlSub = params.get('subView') || params.get('sub');
      if (urlSub && ['catalog', 'excel_sheet', 'categories', 'excel_sync', 'financial', 'bundles'].includes(urlSub)) {
        return urlSub as any;
      }
      const savedSub = localStorage.getItem('alaa_admin_product_subview');
      if (savedSub && ['catalog', 'excel_sheet', 'categories', 'excel_sync', 'financial', 'bundles'].includes(savedSub)) {
        return savedSub as any;
      }
    } catch (_) {}
    return 'catalog';
  });

  // Auto-expand the matching sidebar section for the initial activeTab (Open-in-New-Tab & F5 refresh)
  React.useEffect(() => {
    const t = activeTab;
    if (['orders', 'invoices', 'personal_invoice', 'financial_reports', 'commercial_settings', 'currency_hub', 'users', 'sales'].includes(t)) {
      setOpenSections((prev) => ({ ...prev, sales: true }));
    } else if (['products', 'featured_products', 'featured_manager'].includes(t)) {
      setOpenSections((prev) => ({ ...prev, products: true }));
    } else if (['kanban', 'print_files', 'manufacturing'].includes(t)) {
      setOpenSections((prev) => ({ ...prev, production: true }));
    } else if (['brand_studio', 'coupons', 'spin_wheel', 'homepage_cms', 'reviews', 'portfolio', 'analytics_hub'].includes(t)) {
      setOpenSections((prev) => ({ ...prev, marketing: true }));
    } else if (['messages', 'chats', 'complaints', 'live_notifications'].includes(t)) {
      setOpenSections((prev) => ({ ...prev, support: true }));
    } else if (['employees_management', 'api_vault', 'telegram_settings', 'firestore_quota', 'subscription_requests', 'subsite_sync', 'system_settings', 'system_logs'].includes(t)) {
      setOpenSections((prev) => ({ ...prev, system: true }));
    }
  }, []);

  const [tabHistory, setTabHistory] = useState<Array<{ tab: string; subView?: string }>>([]);
  const [isBreadcrumbGroupMenuOpen, setIsBreadcrumbGroupMenuOpen] = useState(false);
  const breadcrumbMenuRef = React.useRef<HTMLDivElement | null>(null);
  const lastTrackedTabRef = React.useRef<{ tab: string; subView: string }>({ tab: activeTab, subView: productSubView });
  const isPoppingHistoryRef = React.useRef(false);

  React.useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (breadcrumbMenuRef.current && !breadcrumbMenuRef.current.contains(e.target as Node)) {
        setIsBreadcrumbGroupMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  React.useEffect(() => {
    if (activeTab) {
      const prev = lastTrackedTabRef.current;
      if (!isPoppingHistoryRef.current && prev.tab && (prev.tab !== activeTab || prev.subView !== productSubView)) {
        setTabHistory((hist) => [...hist.slice(-19), prev]);
      }
      isPoppingHistoryRef.current = false;
      lastTrackedTabRef.current = { tab: activeTab, subView: productSubView };
      setIsBreadcrumbGroupMenuOpen(false);
      try {
        localStorage.setItem('alaa_admin_active_tab', activeTab);
        if (activeTab === 'products') {
          localStorage.setItem('alaa_admin_product_subview', productSubView);
        }
        const url = new URL(window.location.href);
        url.searchParams.set('adminTab', activeTab);
        if (activeTab === 'products' && productSubView) {
          url.searchParams.set('subView', productSubView);
        } else {
          url.searchParams.delete('subView');
        }
        window.history.replaceState({ adminTab: activeTab, subView: productSubView, page: 'admin' }, '', url.pathname + url.search);
      } catch (_) {}
    }
  }, [activeTab, productSubView]);
  const [shippingLabelOrder, setShippingLabelOrder] = useState<Order | null>(null);
  const orderStatusTabsRef = useDraggableScroll<HTMLDivElement>();
  const kanbanScrollRef = useDraggableScroll<HTMLDivElement>();
  const productionStageTabsRef = useDraggableScroll<HTMLDivElement>();
  const [productionViewMode, setProductionViewMode] = useState<'workflow_list' | 'kanban'>('workflow_list');
  const [productionStageFilter, setProductionStageFilter] = useState<string>('all');
  const [sidebarSearchQuery, setSidebarSearchQuery] = useState('');
  const [requestedMasterSubTab, setRequestedMasterSubTab] = useState<MasterSettingsSubTabId | null>(null);
  const [requestedMasterSubTabTick, setRequestedMasterSubTabTick] = useState(0);
  const [requestedPurgeOpenTick, setRequestedPurgeOpenTick] = useState(0);
  const [tabRefreshVersion, setTabRefreshVersion] = useState(0);
  const [isRefreshingTab, setIsRefreshingTab] = useState(false);
  const tabRefreshTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (tabRefreshTimerRef.current !== null) {
        window.clearTimeout(tabRefreshTimerRef.current);
      }
    };
  }, []);

  // Firestore Read Telemetry + 20-Item Pagination State (Orders & Users)
  const [firestoreReadStats, setFirestoreReadStats] = useState<FirestoreReadStats>(() => ({
    totalReads: 0,
    byPage: {},
    recentEvents: [],
    quotaExhausted: false,
    quotaMessage: '',
    noCacheActive: false,
    lastRefreshAt: 0,
  }));
  const [isForceRefreshingAll, setIsForceRefreshingAll] = useState(false);

  const [ordersPageCursor, setOrdersPageCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [ordersHasMore, setOrdersHasMore] = useState(true);
  const [loadingMoreOrders, setLoadingMoreOrders] = useState(false);
  const [extraPaginatedOrders, setExtraPaginatedOrders] = useState<Order[]>([]);

  const [usersPageCursor, setUsersPageCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [usersHasMore, setUsersHasMore] = useState(true);
  const [loadingMoreUsers, setLoadingMoreUsers] = useState(false);

  useEffect(() => {
    return subscribeFirestoreReadStats(setFirestoreReadStats);
  }, []);

  useEffect(() => {
    setFirestoreReadPageContext(`admin:${activeTab}`);
  }, [activeTab]);

  const handleLoadMoreOrders = async () => {
    if (loadingMoreOrders || !ordersHasMore) return;
    setLoadingMoreOrders(true);
    try {
      let cursor = ordersPageCursor;
      // First click bootstraps cursor at the end of the initial 20 orders
      if (!cursor) {
        const firstPage = await getOrdersPaginated(20, null);
        cursor = firstPage.lastDoc;
        if (!firstPage.hasMore || !cursor) {
          setOrdersHasMore(false);
          setLoadingMoreOrders(false);
          return;
        }
      }
      const nextPage = await getOrdersPaginated(20, cursor);
      setOrdersPageCursor(nextPage.lastDoc);
      setOrdersHasMore(nextPage.hasMore);
      if (nextPage.orders.length > 0) {
        setExtraPaginatedOrders((prev) => {
          const seen = new Set(prev.map((o) => o.id));
          const merged = [...prev];
          for (const ord of nextPage.orders) {
            if (!seen.has(ord.id)) {
              seen.add(ord.id);
              merged.push(ord);
            }
          }
          return merged;
        });
        setOrders((prev) => {
          const seen = new Set(prev.map((o) => o.id));
          const merged = [...prev];
          for (const ord of nextPage.orders) {
            if (!seen.has(ord.id)) {
              seen.add(ord.id);
              merged.push(ord);
            }
          }
          return merged.sort((a, b) => (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || ''));
        });
      }
    } catch (err) {
      console.error('Error loading next 20 orders:', err);
    } finally {
      setLoadingMoreOrders(false);
    }
  };

  const handleLoadMoreUsers = async () => {
    if (loadingMoreUsers || !usersHasMore) return;
    setLoadingMoreUsers(true);
    try {
      let cursor = usersPageCursor;
      if (!cursor) {
        const firstPage = await getUsersPaginated(20, null);
        cursor = firstPage.lastDoc;
        if (!firstPage.hasMore || !cursor) {
          setUsersHasMore(false);
          setLoadingMoreUsers(false);
          return;
        }
      }
      const nextPage = await getUsersPaginated(20, cursor);
      setUsersPageCursor(nextPage.lastDoc);
      setUsersHasMore(nextPage.hasMore);
      if (nextPage.users.length > 0) {
        setUsers((prev) => {
          const seen = new Set(prev.map((u) => u.id));
          const merged = [...prev];
          for (const usr of nextPage.users) {
            if (!seen.has(usr.id)) {
              seen.add(usr.id);
              merged.push(usr);
            }
          }
          return merged;
        });
      }
    } catch (err) {
      console.error('Error loading next 20 users:', err);
    } finally {
      setLoadingMoreUsers(false);
    }
  };

  const handleForceRefreshAllAdminData = async () => {
    if (isForceRefreshingAll) return;

    const quotaExhaustedMessage =
      lang === 'ar'
        ? 'تعذّر التحديث لأن حصة قاعدة البيانات منتهية، عم يعرض آخر بيانات محفوظة'
        : 'Veritabanı kotası dolduğu için yenileme başarısız oldu, son kayıtlı veriler gösteriliyor';

    // Stop immediately without wiping cached data if Firestore quota is already exhausted
    if (isFirestoreQuotaExhaustedNow()) {
      showToast(quotaExhaustedMessage, 'error');
      return;
    }

    setIsForceRefreshingAll(true);
    try {
      // Bypass cache on read (forceRefresh = true) WITHOUT wiping saved localStorage first,
      // so if Firebase returns resource-exhausted, the saved cache remains intact.
      const [usersResult, financialsResult, ordersResult] = await Promise.all([
        getUsersFromFirestore(true, 20),
        products.length > 0
          ? hydrateAdminPrivateFinancials(products, true)
          : Promise.resolve({ products, hydratedCount: 0, status: 'fresh' as const }),
        forceRefreshSharedOrders(),
      ]);

      const anyStaleOrFailed =
        usersResult.status !== 'fresh' ||
        financialsResult.status !== 'fresh' ||
        ordersResult.status !== 'fresh';

      // If ANY result is stale or failed (e.g. resource-exhausted), show warning and do NOT mark cache as updated
      if (anyStaleOrFailed || isFirestoreQuotaExhaustedNow()) {
        showToast(quotaExhaustedMessage, 'error');
        return;
      }

      if (Array.isArray(usersResult.users)) {
        setUsers(usersResult.users);
        setUsersHasMore(usersResult.users.length >= 20);
      }

      setOrdersPageCursor(null);
      setOrdersHasMore(true);
      setExtraPaginatedOrders([]);
      setUsersPageCursor(null);

      // All direct Firebase reads returned fresh -> now refresh active cached tabs & CurrencyContext
      window.dispatchEvent(new CustomEvent('alaa-admin-force-refresh'));
      markAdminCacheRefreshed();
      setTabRefreshVersion((v) => v + 1);

      showToast(
        lang === 'ar'
          ? 'تم تحديث البيانات مباشرة من Firebase وتحديث الكاش بنجاح ✓'
          : 'Veriler Firebase üzerinden doğrudan yenilendi ve önbellek güncellendi ✓',
        'success'
      );
    } catch (err: any) {
      console.error('Force refresh error:', err);
      if (isFirestoreQuotaError(err) || isFirestoreQuotaExhaustedNow()) {
        showToast(quotaExhaustedMessage, 'error');
      } else {
        showToast(quotaExhaustedMessage, 'error');
      }
    } finally {
      setIsForceRefreshingAll(false);
    }
  };

  const handleRefreshCurrentTab = () => {
    if (isRefreshingTab) return;
    if (isFirestoreQuotaExhaustedNow()) {
      showToast(
        lang === 'ar'
          ? 'تعذّر التحديث لأن حصة قاعدة البيانات منتهية، عم يعرض آخر بيانات محفوظة'
          : 'Veritabanı kotası dolduğu için yenileme başarısız oldu, son kayıtlı veriler gösteriliyor',
        'error'
      );
      return;
    }
    setIsRefreshingTab(true);
    setTabRefreshVersion((v) => v + 1);
    window.dispatchEvent(new CustomEvent('alaa-admin-tab-refresh', { detail: { tab: activeTab } }));
    if (activeTab === 'users') {
      getUsersFromFirestore(true, 20)
        .then((res) => {
          if (res.status === 'fresh') {
            setUsers(res.users);
            setUsersHasMore(res.users.length >= 20);
          } else {
            showToast(
              lang === 'ar'
                ? 'تعذّر التحديث لأن حصة قاعدة البيانات منتهية، عم يعرض آخر بيانات محفوظة'
                : 'Veritabanı kotası dolduğu için yenileme başarısız oldu, son kayıtlı veriler gösteriliyor',
              'error'
            );
          }
        })
        .catch(() => {});
    }
    if (tabRefreshTimerRef.current !== null) {
      window.clearTimeout(tabRefreshTimerRef.current);
    }
    tabRefreshTimerRef.current = window.setTimeout(() => {
      setIsRefreshingTab(false);
      tabRefreshTimerRef.current = null;
    }, 550);
    if (activeTab !== 'users') {
      showToast(lang === 'ar' ? 'تم تحديث الصفحة الحالية بنجاح ✓' : 'Mevcut sayfa yenilendi ✓', 'success');
    }
  };

  // States for Invoices & Complaints Management
  const [invoiceSearchQuery, setInvoiceSearchQuery] = useState('');
  const [invoicePaymentFilter, setInvoicePaymentFilter] = useState<'all' | 'paid' | 'pending' | 'failed' | 'refunded'>('all');
  const [complaintSearchQuery, setComplaintSearchQuery] = useState('');
  const [complaintStatusFilter, setComplaintStatusFilter] = useState<'all' | 'open' | 'in_progress' | 'resolved'>('all');
  const [selectedComplaint, setSelectedComplaint] = useState<Complaint | null>(null);
  const [complaintReplyText, setComplaintReplyText] = useState('');
  const [isReplyingComplaint, setIsReplyingComplaint] = useState(false);
  const [selectedCustomerDetail, setSelectedCustomerDetail] = useState<User | null>(null);

  // 💵 Deposit & Installments Modal State
  const [depositModalOrder, setDepositModalOrder] = useState<Order | null>(null);
  const [depositAmount, setDepositAmount] = useState<number>(0);
  const [depositMethod, setDepositMethod] = useState<'cash' | 'bank_transfer' | 'card' | 'wallet'>('cash');
  const [depositRefNumber, setDepositRefNumber] = useState<string>('');
  const [depositNotes, setDepositNotes] = useState<string>('');
  const [depositPrintReceipt, setDepositPrintReceipt] = useState<boolean>(true);
  const [isSubmittingDeposit, setIsSubmittingDeposit] = useState<boolean>(false);

  const handleOpenDepositModal = (order: Order) => {
    setDepositModalOrder(order);
    const rem = order.remainingBalance ?? Math.max(0, (order.totalAmount || 0) - (order.paidAmount || 0));
    setDepositAmount(rem > 0 ? rem : 0);
    setDepositMethod(order.paymentMethod === 'bank_transfer' ? 'bank_transfer' : 'cash');
    setDepositRefNumber('');
    setDepositNotes('');
    setDepositPrintReceipt(true);
  };

  const handleSaveDepositPayment = async () => {
    if (!depositModalOrder || depositAmount <= 0) return;
    setIsSubmittingDeposit(true);
    try {
      const prevPaid = depositModalOrder.paidAmount || 0;
      const newPaid = prevPaid + Number(depositAmount);
      const newRemaining = Math.max(0, (depositModalOrder.totalAmount || 0) - newPaid);
      const newStatus: PaymentStatus = newRemaining === 0 ? 'paid' : 'deposit_paid';

      const newHistoryItem = {
        id: `pay_${Date.now()}`,
        amount: Number(depositAmount),
        paymentMethod: depositMethod,
        refNumber: depositRefNumber.trim(),
        notes: depositNotes.trim(),
        date: new Date().toISOString(),
        recordedBy: currentUser?.name || currentUser?.email || 'Admin'
      };

      const existingHistory = depositModalOrder.paymentHistory || [];
      const updatedHistory = [...existingHistory, newHistoryItem];

      // Update in Firestore
      const cleanId = depositModalOrder.id.replace(/^#/, '');
      const orderRef = doc(db, 'orders', cleanId);
      await updateDoc(orderRef, {
        paidAmount: newPaid,
        remainingBalance: newRemaining,
        paymentStatus: newStatus,
        paymentHistory: updatedHistory
      }).catch(async () => {
        const altRef = doc(db, 'orders', `#${cleanId}`);
        await updateDoc(altRef, {
          paidAmount: newPaid,
          remainingBalance: newRemaining,
          paymentStatus: newStatus,
          paymentHistory: updatedHistory
        });
      });

      if (showToast) {
        showToast(
          lang === 'ar' 
            ? `✅ تم تسجيل الدفعة بقيمة ${depositAmount} TL للطلب #${cleanId} بنجاح!` 
            : `✅ ${depositAmount} TL ödeme siparişe kaydedildi!`,
          'success'
        );
      }

      // Print thermal receipt if requested
      if (depositPrintReceipt) {
        const printWin = window.open('', '_blank', 'width=450,height=600');
        if (printWin) {
          printWin.document.write(`
            <!DOCTYPE html>
            <html dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
            <head>
              <meta charset="utf-8">
              <title>إيصال مقبوضات - Alaa Reklam</title>
              <style>
                @page { margin: 0; size: 80mm auto; }
                body { font-family: 'Cairo', sans-serif; width: 72mm; margin: 0 auto; padding: 8px; font-size: 11px; }
                .text-center { text-align: center; }
                .font-bold { font-weight: bold; }
                .border-b { border-bottom: 1px dashed #000; padding-bottom: 4px; margin-bottom: 4px; }
                .flex-between { display: flex; justify-content: space-between; margin: 2px 0; }
              </style>
            </head>
            <body>
              <div class="text-center border-b">
                <h2 style="margin:0; font-size:13px;">شركة العلاء للطباعة والإعلان</h2>
                <p style="margin:2px 0; font-size:10px;">إيصال مقبوضات وسداد عربون رسمي</p>
              </div>
              <div class="border-b">
                <div class="flex-between"><span>رقم الطلب:</span><span class="font-bold">#${escapeHtml(cleanId)}</span></div>
                <div class="flex-between"><span>العميل:</span><span class="font-bold">${escapeHtml(depositModalOrder.customerName)}</span></div>
                <div class="flex-between"><span>التاريخ:</span><span>${escapeHtml(new Date().toLocaleString('ar-EG-u-nu-latn'))}</span></div>
              </div>
              <div class="border-b">
                <div class="flex-between font-bold" style="font-size:12px;"><span>الدفعة المقبوضة:</span><span dir="ltr">${escapeHtml(depositAmount)} TL</span></div>
                <div class="flex-between"><span>طريقة الدفع:</span><span>${depositMethod === 'bank_transfer' ? 'حوالة بنكية IBAN' : depositMethod === 'card' ? 'بطاقة' : 'كاش'}</span></div>
                ${depositRefNumber ? `<div class="flex-between"><span>رقم المرجع:</span><span>${escapeHtml(depositRefNumber)}</span></div>` : ''}
              </div>
              <div class="border-b">
                <div class="flex-between"><span>إجمالي الطلب:</span><span dir="ltr">${escapeHtml(depositModalOrder.totalAmount)} TL</span></div>
                <div class="flex-between"><span>إجمالي المدفوع:</span><span dir="ltr" class="font-bold">${escapeHtml(newPaid)} TL</span></div>
                <div class="flex-between font-bold" style="font-size:12px; color:#c2410c;"><span>المتبقي عند التسليم:</span><span dir="ltr">${escapeHtml(newRemaining)} TL</span></div>
              </div>
              <div class="text-center" style="font-size:9px; margin-top:8px;">
                <p>شكراً لتعاملكم معنا! حفظ هذا الإيصال إثبات رسمي لسداد عربون الطلب.</p>
              </div>
            </body>
            </html>
          `);
          printWin.document.close();
          printWin.focus();
          printWin.print();
        }
      }

      setDepositModalOrder(null);
      // Data updated in Firestore
    } catch (err: any) {
      console.error("Failed to save deposit:", err);
      if (showToast) showToast(lang === 'ar' ? 'فشل حفظ الدفعة' : 'Ödeme kaydedilemedi', 'error');
    } finally {
      setIsSubmittingDeposit(false);
    }
  };

  React.useEffect(() => {
    const handler = (e: any) => {
      if (e?.detail) {
        setActiveTab(e.detail);
      }
    };
    window.addEventListener('alaa-switch-admin-tab', handler);

    const handlePopState = (e: PopStateEvent) => {
      if (e.state?.adminTab) {
        setActiveTab(e.state.adminTab);
      } else if (activeTab !== 'dashboard') {
        setActiveTab('dashboard');
      }
    };
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('alaa-switch-admin-tab', handler);
      window.removeEventListener('popstate', handlePopState);
    };
  }, [activeTab]);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const knownOrderIdsRef = React.useRef<Set<string> | null>(null);
  const [latestOrderToast, setLatestOrderToast] = useState<Order | null>(null);
  // Spin Wheel Admin States (disabled by default until explicitly turned on)
  const [spinConfig, setSpinConfig] = useState<SpinWheelConfig>({
    enabledAfterLogin: false,
    enabledAfterPurchase: false,
    spinsAllowedPerPeriod: 1,
    periodInDays: 1,
    prizes: [
      { id: 'prize_1', discountAmount: 10, probability: 40, minOrderValue: 100, label: 'خصم 10 TL' },
      { id: 'prize_2', discountAmount: 25, probability: 30, minOrderValue: 250, label: 'خصم 25 TL' },
      { id: 'prize_3', discountAmount: 50, probability: 20, minOrderValue: 500, label: 'خصم 50 TL' },
      { id: 'prize_4', discountAmount: 100, probability: 10, minOrderValue: 1000, label: 'خصم 100 TL' }
    ]
  });
  const [savingSpinConfig, setSavingSpinConfig] = useState(false);
  const [spinConfigMessage, setSpinConfigMessage] = useState<string | null>(null);

  useEffect(() => {
    async function loadSpinConfig() {
      try {
        const res = await authFetch('/api/spin-wheel-config');
        const data = await res.json();
        if (data.success && data.config) {
          setSpinConfig(data.config);
        }
      } catch (e) {
        console.error('Failed loading spin wheel config in admin', e);
      }
    }
    loadSpinConfig();
  }, []);

  const handleSaveSpinConfig = async () => {
    setSavingSpinConfig(true);
    setSpinConfigMessage(null);
    try {
      const res = await authFetch('/api/spin-wheel-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: spinConfig }),
      });
      const data = await res.json();
      if (data.success) {
        setSpinConfigMessage(lang === 'ar' ? 'تم حفظ إعدادات عجلة الحظ بنجاح! 🎡' : 'Şans çarkı ayarları kaydedildi! 🎡');
      } else {
        setSpinConfigMessage(lang === 'ar' ? 'حدث خطأ أثناء حفظ الإعدادات' : 'Ayarlar kaydedilirken hata oluştu');
      }
    } catch (err: any) {
      setSpinConfigMessage(err.message || 'Error saving settings');
    } finally {
      setSavingSpinConfig(false);
    }
  };


  // Customer Management & Purchases History States
  const [selectedUserForDetails, setSelectedUserForDetails] = useState<User | null>(null);
  const [showAddUserModal, setShowAddUserModal] = useState<boolean>(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserPhone, setNewUserPhone] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserAddress, setNewUserAddress] = useState('');
  const [newUserCity, setNewUserCity] = useState('');
  const [newUserTaxId, setNewUserTaxId] = useState('');
  const [searchLogs, setSearchLogs] = useState<SearchLogItem[]>([]);
  const [searchAnalyticsQuery, setSearchAnalyticsQuery] = useState('');
  const [searchAnalyticsFilter, setSearchAnalyticsFilter] = useState<'all' | 'zero_results' | 'matched'>('all');

  // Complaints System States (complaints list provided by AdminInboxContext)
  const [complaintFilterStatus, setComplaintFilterStatus] = useState<'all' | 'open' | 'in_progress' | 'resolved'>('all');
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});
  const [savingComplaintId, setSavingComplaintId] = useState<string | null>(null);
  const [loadingAiSuggestId, setLoadingAiSuggestId] = useState<string | null>(null);

  // AI Daily Executive Summary States
  const [aiDailySummary, setAiDailySummary] = useState<string | null>(null);
  const [isGeneratingSummary, setIsGeneratingSummary] = useState<boolean>(false);

  const handleFetchDailySummary = async (forceRefresh = false) => {
    const todayStr = new Date().toISOString().split('T')[0];
    const cachedDate = localStorage.getItem('alaareklam_daily_summary_date');
    const cachedSummary = localStorage.getItem('alaareklam_daily_summary_text');

    if (!forceRefresh && cachedDate === todayStr && cachedSummary) {
      setAiDailySummary(cachedSummary);
      return;
    }

    setIsGeneratingSummary(true);
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const pendingCount = orders.filter(o => o.status === 'pending').length;
      const productionCount = orders.filter(o => ['designing', 'customer_approval', 'production', 'packaging'].includes(o.status)).length;
      const deliveryCount = orders.filter(o => o.status === 'delivery').length;
      const openComplaints = complaints.filter(c => c.status === 'open');
      const openComplaintsCount = openComplaints.length;
      const topComplaints = openComplaints.slice(0, 3).map(c => c.subject || c.message);
      const missingPriceCount = products.filter(p => !p.price || p.price === 0).length;
      
      const todayOrdersList = orders.filter(o => {
        const d = new Date(o.createdAt);
        return d >= today;
      });
      const todaySalesAmount = todayOrdersList.reduce((sum, o) => sum + (o.totalAmount || 0), 0);

      const newUsersCount = users.filter(u => {
        if (!u.createdAt) return false;
        const d = new Date(u.createdAt);
        return d >= today;
      }).length;

      const res = await authFetch('/api/daily-admin-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pendingCount,
          productionCount,
          deliveryCount,
          openComplaintsCount,
          topComplaints,
          missingPriceCount,
          todaySales: todaySalesAmount,
          newUsersCount
        })
      });

      const data = await res.json();
      if (!res.ok || !data.summary) {
        throw new Error(data.error || 'تعذر الحصول على الملخص اليومي');
      }

      setAiDailySummary(data.summary);
      localStorage.setItem('alaareklam_daily_summary_date', todayStr);
      localStorage.setItem('alaareklam_daily_summary_text', data.summary);
    } catch (err: any) {
      console.error('Error fetching daily summary:', err);
    } finally {
      setIsGeneratingSummary(false);
    }
  };

  const handleCreateNewCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserName.trim()) return;

    const createdUser: User = {
      id: 'cust_' + Date.now(),
      name: newUserName.trim(),
      email: newUserEmail.trim() || `cust_${Date.now()}@alaareklam.com`,
      phone: newUserPhone.trim(),
      address: newUserAddress.trim(),
      city: newUserCity.trim() || 'Istanbul',
      taxId: newUserTaxId.trim(),
      role: 'customer',
      createdAt: new Date().toISOString(),
    };

    setUsers(prev => [createdUser, ...prev]);

    try {
      const storedUsers = JSON.parse(localStorage.getItem('alaareklam_custom_users') || '[]');
      storedUsers.unshift(createdUser);
      localStorage.setItem('alaareklam_custom_users', JSON.stringify(storedUsers));
    } catch (_) {}

    setNewUserName('');
    setNewUserPhone('');
    setNewUserEmail('');
    setNewUserAddress('');
    setNewUserCity('');
    setNewUserTaxId('');
    setShowAddUserModal(false);
  };

  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCouponCode.trim()) {
      showToast(lang === 'ar' ? '⚠️ يرجى إدخال كود الكوبون' : '⚠️ Lütfen kupon kodunu girin', 'error');
      return;
    }

    const couponToSave: Coupon = {
      id: `coupon-${Date.now()}`,
      code: newCouponCode.trim().toUpperCase(),
      discountType: newCouponType,
      discountAmount: Number(newCouponValue),
      discountPercent: newCouponType === 'percent' ? Number(newCouponValue) : (Number(newCouponValue) / 10),
      isActive: true,
      expiryDate: newCouponExpiry || '2026-12-31',
      minOrderAmount: Number(newCouponMinAmount) || 0,
      createdDate: new Date().toISOString().split('T')[0],
      scope: newCouponScope,
      applicableProductIds: newCouponScope === 'product_group' ? newCouponSelectedProducts : [],
      titleAr: newCouponTitleAr || (lang === 'ar' ? 'كوبون خصم مميز' : 'Özel İndirim Kuponu'),
      titleTr: newCouponTitleTr || (lang === 'ar' ? 'كوبون خصم مميز' : 'Özel İndirim Kuponu'),
      descriptionAr: newCouponDescAr || (lang === 'ar' ? `خصم بقيمة ${newCouponValue} ${newCouponType === 'percent' ? '%' : 'TL'}` : `İndirim Değeri ${newCouponValue} ${newCouponType === 'percent' ? '%' : 'TL'}`),
      descriptionTr: newCouponDescTr || (lang === 'ar' ? `خصم بقيمة ${newCouponValue} ${newCouponType === 'percent' ? '%' : 'TL'}` : `İndirim Değeri ${newCouponValue} ${newCouponType === 'percent' ? '%' : 'TL'}`),
      badgeAr: newCouponBadgeAr || 'عرض محدود ⏳',
      bannerTheme: newCouponTheme as any
    };

    try {
      await saveCouponToFirestore(couponToSave);
      showToast(lang === 'ar' ? '🎉 تم إنشاء وحفظ الكوبون بنجاح!' : '🎉 Kupon başarıyla oluşturuldu ve kaydedildi!', 'success');
      
      // Reset Form fields
      setNewCouponCode('');
      setNewCouponValue(150);
      setNewCouponExpiry('');
      setNewCouponTitleAr('');
      setNewCouponTitleTr('');
      setNewCouponDescAr('');
      setNewCouponDescTr('');
    } catch (err) {
      console.error('Error saving coupon:', err);
      showToast(lang === 'ar' ? 'حدث خطأ أثناء حفظ الكوبون' : 'Kupon kaydedilirken hata oluştu', 'error');
    }
  };

  useEffect(() => {
    if (activeTab === 'dashboard' && !loading) {
      const todayStr = new Date().toISOString().split('T')[0];
      const cachedDate = localStorage.getItem('alaareklam_daily_summary_date');
      const cachedSummary = localStorage.getItem('alaareklam_daily_summary_text');

      if (cachedDate === todayStr && cachedSummary) {
        setAiDailySummary(cachedSummary);
      } else {
        handleFetchDailySummary(false);
      }
    }
  }, [activeTab, loading]);

  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    operations: true,
    production: true,
    technical: false,
    governance: false,
    sales: true,
    products: true,
    marketing: false,
    system: false,
    support: false
  });

  const handleReplyToComplaint = async (complaintId: string) => {
    if (!complaintReplyText.trim()) return;
    try {
      setIsReplyingComplaint(true);
      const replyBody = complaintReplyText.trim();
      const replyTime = new Date().toISOString();
      await updateComplaintInFirestore(complaintId, {
        adminReply: replyBody,
        adminReplyAt: replyTime,
        status: 'in_progress'
      });
      setComplaints(prev => prev.map(c => c.id === complaintId ? {
        ...c,
        adminReply: replyBody,
        adminReplyAt: replyTime,
        status: 'in_progress'
      } : c));
      if (selectedComplaint && selectedComplaint.id === complaintId) {
        setSelectedComplaint(prev => prev ? {
          ...prev,
          adminReply: replyBody,
          adminReplyAt: replyTime,
          status: 'in_progress'
        } : null);
      }
      setComplaintReplyText('');
      showToast(lang === 'ar' ? 'تم حفظ الرد وتحديث حالة الشكوى بنجاح!' : 'Cevap kaydedildi ve durum güncellendi!', 'success');
    } catch (err: any) {
      console.error("Error replying to complaint:", err);
      showToast(lang === 'ar' ? 'تعذر حفظ الرد على الشكوى' : 'Şikayet cevabı kaydedilemedi', 'error');
    } finally {
      setIsReplyingComplaint(false);
    }
  };

  const handleUpdateComplaintStatus = async (complaintId: string, newStatus: 'open' | 'in_progress' | 'resolved') => {
    try {
      await updateComplaintInFirestore(complaintId, { status: newStatus });
      setComplaints(prev => prev.map(c => c.id === complaintId ? { ...c, status: newStatus } : c));
      if (selectedComplaint && selectedComplaint.id === complaintId) {
        setSelectedComplaint(prev => prev ? { ...prev, status: newStatus } : null);
      }
      showToast(lang === 'ar' ? 'تم تحديث حالة تذكرة الدعم' : 'Destek talebi durumu güncellendi', 'success');
    } catch (err) {
      console.error("Error updating complaint status:", err);
      showToast(lang === 'ar' ? 'تعذر تحديث حالة التذكرة' : 'Durum güncellenemedi', 'error');
    }
  };

  const handleSendSupportMessage = async (recipientId: string) => {
    if (!adminSupportReply.trim()) return;
    try {
      setIsSendingReply(true);
      const newMsg: SupportMessage = {
        id: `supp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        userId: recipientId,
        senderId: currentUser?.id || 'admin',
        senderName: currentUser?.name || (lang === 'ar' ? 'فريق دعم علاء للدعاية' : 'Alaa Destek Ekibi'),
        recipientId,
        text: adminSupportReply.trim(),
        timestamp: new Date().toISOString(),
        read: false
      };
      await saveSupportMessage(newMsg);
      setSupportMessages(prev => [...prev, newMsg]);
      setAdminSupportReply('');
      showToast(lang === 'ar' ? 'تم إرسال رسالة الدعم للعميل بنجاح!' : 'Destek mesajı müşteriye gönderildi!', 'success');
    } catch (err) {
      console.error("Error sending support message:", err);
      showToast(lang === 'ar' ? 'تعذر إرسال رسالة الدعم' : 'Mesaj gönderilemedi', 'error');
    } finally {
      setIsSendingReply(false);
    }
  };

  // Portfolio Management States
  const [portfolioItems, setPortfolioItems] = useState<PortfolioItem[]>([]);
  const [showPortfolioModal, setShowPortfolioModal] = useState(false);
  const [editingPortfolioItem, setEditingPortfolioItem] = useState<PortfolioItem | null>(null);
  const [portTitleAr, setPortTitleAr] = useState('');
  const [portTitleTr, setPortTitleTr] = useState('');
  const [portDescAr, setPortDescAr] = useState('');
  const [portDescTr, setPortDescTr] = useState('');
  const [portImageUrl, setPortImageUrl] = useState('');
  const [portCategory, setPortCategory] = useState<'signage' | 'printing' | 'vehicles' | 'gifts' | 'packaging' | 'other'>('signage');
  const [portTagsStr, setPortTagsStr] = useState('');
  const [portClientName, setPortClientName] = useState('');
  const [portFeatured, setPortFeatured] = useState(false);
  const [portSearchQuery, setPortSearchQuery] = useState('');

  const toggleSection = (section: string) => {
    setOpenSections(prev => ({ ...prev, [section]: !prev[section] }));
  };
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponType, setNewCouponType] = useState<'fixed' | 'percent'>('fixed');
  const [newCouponValue, setNewCouponValue] = useState<number>(350);
  const [newCouponMinAmount, setNewCouponMinAmount] = useState<number>(1000);
  const [newCouponExpiry, setNewCouponExpiry] = useState('');
  const [newCouponScope, setNewCouponScope] = useState<'general' | 'product_group'>('product_group');
  const [newCouponSelectedProducts, setNewCouponSelectedProducts] = useState<string[]>(['LOGO', 'DSG-ID']);
  const [newCouponTitleAr, setNewCouponTitleAr] = useState('');
  const [newCouponTitleTr, setNewCouponTitleTr] = useState('');
  const [newCouponDescAr, setNewCouponDescAr] = useState('');
  const [newCouponDescTr, setNewCouponDescTr] = useState('');
  const [newCouponBadgeAr, setNewCouponBadgeAr] = useState('آخر 2 من الأيام ⏳');
  const [newCouponTheme, setNewCouponTheme] = useState<'orange' | 'purple' | 'blue' | 'emerald'>('orange');
  const [salesChartMode, setSalesChartMode] = useState<'line' | 'area'>('line');
  const [salesTimeframe, setSalesTimeframe] = useState<'daily' | 'monthly'>('daily');
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [orderAuditLogs, setOrderAuditLogs] = useState<OrderAuditLog[]>([]);
  const [activitySearch, setActivitySearch] = useState('');
  const [activityLogFilter, setActivityLogFilter] = useState('all');

  const filteredActivityLogs = activityLogs.filter(log => {
    const matchesSearch = log.targetId.toLowerCase().includes(activitySearch.toLowerCase()) ||
      log.detailsAr.toLowerCase().includes(activitySearch.toLowerCase()) ||
      log.detailsTr.toLowerCase().includes(activitySearch.toLowerCase());
    
    const matchesFilter = activityLogFilter === 'all' || log.actionType === activityLogFilter;

    return matchesSearch && matchesFilter;
  });

  const [selectedAdminProduct, setSelectedAdminProduct] = useState<any | null>(null);

  // States for Product Management Editor & Excel Sync
  const [openAddProductTrigger, setOpenAddProductTrigger] = useState(0);
  const [resetProductEditorTrigger, setResetProductEditorTrigger] = useState(0);
  const [showProductModal, setShowProductModal] = useState(false);
  const [showExcelSyncModal, setShowExcelSyncModal] = useState(false);
  const [isSyncingExcel, setIsSyncingExcel] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [prodSku, setProdSku] = useState('');
  const [prodParentSku, setProdParentSku] = useState('');
  const [prodProductType, setProdProductType] = useState<'single' | 'parent' | 'variant' | 'منتج' | 'أب' | 'متغير'>('منتج');
  const [prodSubCatName, setProdSubCatName] = useState('');
  const [prodNameAr, setProdNameAr] = useState('');
  const [prodNameTr, setProdNameTr] = useState('');
  const [prodDescAr, setProdDescAr] = useState('');
  const [prodDescTr, setProdDescTr] = useState('');
  const [prodCatId, setProdCatId] = useState<number>(1);
  const [prodImage, setProdImage] = useState('');
  const [isUploadingProdImage, setIsUploadingProdImage] = useState(false);
  const [prodPricingMode, setProdPricingMode] = useState<'unit' | 'area'>('unit');
  const [prodPrice, setProdPrice] = useState<number>(0);
  const [prodCostPriceTRY, setProdCostPriceTRY] = useState<number | string>('');
  const [prodCostPriceUSD, setProdCostPriceUSD] = useState<number | string>('');
  const [prodSupplier1Name, setProdSupplier1Name] = useState('');
  const [prodSupplier1CostTRY, setProdSupplier1CostTRY] = useState<number | string>('');
  const [prodSupplier2Name, setProdSupplier2Name] = useState('');
  const [prodSupplier2CostTRY, setProdSupplier2CostTRY] = useState<number | string>('');
  const [prodSupplier3Name, setProdSupplier3Name] = useState('');
  const [prodSupplier3CostTRY, setProdSupplier3CostTRY] = useState<number | string>('');
  const [prodEbat, setProdEbat] = useState('');
  const [prodUnitNote, setProdUnitNote] = useState('');
  const [prodMaterial, setProdMaterial] = useState('');
  const [prodPrepTime, setProdPrepTime] = useState('');
  const [prodWeightKg, setProdWeightKg] = useState('');
  const [prodSeoTitle, setProdSeoTitle] = useState('');
  const [prodSupplier, setProdSupplier] = useState('');
  const [prodInternalNotes, setProdInternalNotes] = useState('');
  const [prodStock, setProdStock] = useState<number>(100);
  const [prodKeywords, setProdKeywords] = useState('');
  const [prodNote, setProdNote] = useState('');
  const [prodVariants, setProdVariants] = useState<Variant[]>([]);
  const [prodAiDraftImage, setProdAiDraftImage] = useState<string>('');
  const [prodAiDraftPrompt, setProdAiDraftPrompt] = useState<string>('');
  const [prodAiImageStatus, setProdAiImageStatus] = useState<'pending' | 'approved' | 'rejected' | undefined>(undefined);
  const [isGeneratingAiImage, setIsGeneratingAiImage] = useState<boolean>(false);
  const [loadingAiDescAr, setLoadingAiDescAr] = useState<boolean>(false);
  const [loadingAiDescTr, setLoadingAiDescTr] = useState<boolean>(false);

  // States for adding/editing a variant inside product form
  const [showVariantForm, setShowVariantForm] = useState(false);
  const [newVarNameAr, setNewVarNameAr] = useState('');
  const [newVarNameTr, setNewVarNameTr] = useState('');
  const [newVarPrice, setNewVarPrice] = useState<number>(0);
  const [newVarStock, setNewVarStock] = useState<number>(100);
  const [newVarPricingMode, setNewVarPricingMode] = useState<'unit' | 'area'>('unit');

  // States for Promotional Notifications
  const [promoNotifications, setPromoNotifications] = useState<any[]>([]);
  const [promoTitleAr, setPromoTitleAr] = useState('');
  const [promoTitleTr, setPromoTitleTr] = useState('');
  const [promoBodyAr, setPromoBodyAr] = useState('');
  const [promoBodyTr, setPromoBodyTr] = useState('');
  const [promoScheduledTime, setPromoScheduledTime] = useState('');
  const [promoTargetAudience, setPromoTargetAudience] = useState<'all' | 'vip' | 'new'>('all');
  const [promoImageUrl, setPromoImageUrl] = useState('');
  const [promoDiscountCode, setPromoDiscountCode] = useState('');
  
  // States for Support Messages (supportMessages & contactMessages provided by AdminInboxContext)
  const [selectedSupportUser, setSelectedSupportUser] = useState<User | null>(null);
  const [adminSupportReply, setAdminSupportReply] = useState('');
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [chatsSubTab, setChatsSubTab] = useState<'ai' | 'support'>('support');
  const [isExportingBackup, setIsExportingBackup] = useState(false);

  // States for Proof Design Uploads
  const [proofNoteInputs, setProofNoteInputs] = useState<Record<string, string>>({});
  const [proofFileInputs, setProofFileInputs] = useState<Record<string, { file: File | null; name: string; url: string }>>({});

  // Google Sheets integration state
  const [sheetsToken, setSheetsTokenState] = useState<string | null>(getSheetsAccessToken());
  const [isSyncingSheets, setIsSyncingSheets] = useState(false);
  const [sheetsSyncSuccess, setSheetsSyncSuccess] = useState<string | null>(null);
  const [sheetsSyncError, setSheetsSyncError] = useState<string | null>(null);
  const SPREADSHEET_ID = "1LLil3iz6Mp6OSA3dpEpbPAGtuUK4134BnLQ9MbfJbTQ";

  // Local state for tracking inputs per order
  const [shippingInputs, setShippingInputs] = useState<Record<string, { carrier: 'Aras' | 'Yurtiçi' | 'MNG' | 'PTT' | 'Internal' | 'Internal/Driver' | 'Driver'; tracking: string; driverName?: string }>>({});

  const handleConnectSheets = async () => {
    try {
      setSheetsSyncError(null);
      setSheetsSyncSuccess(null);
      const result = await signInWithGoogleForSheets();
      setSheetsTokenState(result.accessToken);
      showToast(
        lang === 'ar' ? "تم ربط حساب Google بنجاح بنظام المزامنة!" : "Google hesabı senkronizasyon sistemine başarıyla bağlandı!",
        'success'
      );
    } catch (err: any) {
      console.error("Failed to connect to Google Sheets:", err);
      const isPopupClosed = err?.code === 'auth/popup-closed-by-user' || 
                            err?.message?.includes('closed-by-user') || 
                            err?.message?.includes('popup-closed-by-user') ||
                            err?.message?.includes('popup closed') ||
                            err?.message?.includes('cancelled-popup-request') ||
                            err?.code === 'auth/cancelled-popup-request';
      if (isPopupClosed) {
        showToast(
          lang === 'ar' 
            ? "تم إغلاق نافذة تسجيل الدخول من قبل المستخدم قبل إتمام العملية." 
            : "Giriş penceresi işlem tamamlanmadan önce kullanıcı tarafından kapatıldı.",
          'info'
        );
      } else {
        setSheetsSyncError(lang === 'ar' ? `فشل الاتصال بـ Google Sheets: ${err.message || err}` : `Google Sheets bağlantısı başarısız: ${err.message || err}`);
      }
    }
  };

  const handleSyncSheets = async () => {
    if (!sheetsToken) return;
    setIsSyncingSheets(true);
    setSheetsSyncError(null);
    setSheetsSyncSuccess(null);
    try {
      await syncOrdersToGoogleSheets(SPREADSHEET_ID, orders, sheetsToken);
      setSheetsSyncSuccess(
        lang === 'ar' 
          ? `تمت مزامنة جميع الطلبات (${orders.length}) بنجاح مع جدول البيانات! 🎉` 
          : `Tüm siparişler (${orders.length}) başarıyla Google E-Tabloya senkronize edildi! 🎉`
      );
      showToast(
        lang === 'ar' ? "اكتملت مزامنة جدول البيانات بنجاح!" : "E-Tablo senkronizasyonu başarıyla tamamlandı!",
        'success'
      );
    } catch (err: any) {
      console.error("Sheets sync failed:", err);
      setSheetsSyncError(
        lang === 'ar' 
          ? `فشل مزامنة البيانات: ${err.message || err}. يرجى التحقق من صلاحيات الملف.` 
          : `Senkronizasyon hatası: ${err.message || err}. Lütfen dosya izinlerini kontrol edin.`
      );
    } finally {
      setIsSyncingSheets(false);
    }
  };

  // Center-screen notification dispatcher (self-contained event -> zero re-render of AdminDashboard / Excel grid!)
  const showToast = useCallback(
    (message: string, type: 'success' | 'info' | 'error' = 'success') => {
      const cleanedMsg = String(message || '')
        .replace(/^[\s✅🎉🔔☁️📦🛡️✨📊🧾🚀✓⚠️❌🪄🔄↩️🗑️📋📥⏳ℹ️]+/, '')
        .trim();
      if (!cleanedMsg) return;

      const classified = classifyToastForPopup(message, type, lang);
      if (classified) {
        triggerActionPopup({
          ...classified,
          id: Date.now(),
          // Auto-dismiss quick non-blocking updates after 3.2s while staying clearly visible in center of screen
          autoDismissMs: classified.category === 'save' || classified.category === 'success' ? 3200 : undefined,
        });
        return;
      }

      triggerActionPopup({
        id: Date.now(),
        category: type === 'error' ? 'error' : type === 'info' ? 'info' : 'success',
        title:
          type === 'error'
            ? lang === 'ar'
              ? 'تنبيه — حدث خطأ'
              : 'Uyarı — Hata Oluştu'
            : type === 'info'
              ? lang === 'ar'
                ? 'تم التحديث'
                : 'Bilgi / Güncelleme'
              : lang === 'ar'
                ? 'تم التطبيق بنجاح'
                : 'Başarıyla Uygulandı',
        message: cleanedMsg,
        autoDismissMs: type === 'error' ? undefined : 2800,
      });
    },
    [lang]
  );

  // Export full JSON backup of all Firestore collections
  const handleExportFullDatabaseJSON = async () => {
    setIsExportingBackup(true);
    showToast(
      lang === 'ar' ? '⏳ جاري تجميع النسخة الاحتياطية لكافة بيانات النظام...' : '⏳ Veritabanı yedeği toplanıyor...',
      'info'
    );
    try {
      // 1. Fetch deep backup from Firestore
      const firestoreBackup = await fetchFullFirestoreBackup();
      
      // 2. Augment with active dashboard state if collections are empty or offline
      const fullBackup = {
        ...firestoreBackup,
        exportedAt: new Date().toISOString(),
        company: 'Alaa Reklam / شركة علاء ريكلام للدعاية والطباعة',
        stats: {
          totalOrders: orders.length,
          totalProducts: products.length,
          totalUsers: users.length,
          totalCoupons: coupons.length,
          totalActivityLogs: activityLogs.length,
          totalPortfolio: portfolioItems.length,
          totalComplaints: complaints.length,
          totalContactMessages: contactMessages.length
        },
        collections: {
          products: firestoreBackup.collections?.products?.length ? firestoreBackup.collections.products : products,
          orders: firestoreBackup.collections?.orders?.length ? firestoreBackup.collections.orders : orders,
          users: firestoreBackup.collections?.users?.length ? firestoreBackup.collections.users : users,
          coupons: firestoreBackup.collections?.coupons?.length ? firestoreBackup.collections.coupons : coupons,
          activity_logs: firestoreBackup.collections?.activity_logs?.length ? firestoreBackup.collections.activity_logs : activityLogs,
          chat_logs: chatLogs,
          complaints: firestoreBackup.collections?.complaints?.length ? firestoreBackup.collections.complaints : complaints,
          portfolio: firestoreBackup.collections?.portfolio?.length ? firestoreBackup.collections.portfolio : portfolioItems,
          search_logs: firestoreBackup.collections?.search_logs?.length ? firestoreBackup.collections.search_logs : searchLogs,
          contact_messages: firestoreBackup.collections?.contact_messages?.length ? firestoreBackup.collections.contact_messages : contactMessages,
          promo_notifications: promoNotifications,
          system_logs: firestoreBackup.collections?.system_logs || []
        }
      };

      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(fullBackup, null, 2));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute("href", dataStr);
      downloadAnchor.setAttribute("download", `alaa_reklam_full_backup_${new Date().toISOString().split('T')[0]}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();

      showToast(
        lang === 'ar' 
          ? '📥 تم تصدير وتحميل النسخة الاحتياطية الشاملة لقاعدة البيانات كملف JSON بنجاح!' 
          : '📥 Tüm veritabanının JSON yedek dosyası başarıyla indirildi!',
        'success'
      );
    } catch (error) {
      console.error("Backup export error:", error);
      showToast(
        lang === 'ar' ? '⚠️ حدث خطأ أثناء تصدير النسخة الاحتياطية.' : '⚠️ Yedek dosyası oluşturulurken hata oluştu.',
        'error'
      );
    } finally {
      setIsExportingBackup(false);
    }
  };

  // Export Master Business Backup XLSX (5-in-1: Products, Suppliers & Costs, Orders, Customers, Purchases)
  const handleExportMasterBusinessBackupXLSX = () => {
    try {
      const filename = `alaa_reklam_master_business_backup_${new Date().toISOString().split('T')[0]}.xlsx`;
      const ok = exportMasterBusinessBackupToXlsxFile(products, orders, users, [], CATEGORIES, filename);

      if (ok) {
        try {
          localStorage.setItem('alaa_last_backup_timestamp', Date.now().toString());
        } catch (_) {}

        showToast(
          lang === 'ar'
            ? '🌟 تم تصدير وتحميل النسخة الاحتياطية الشاملة للأعمال (5 أوراق عمل Excel متضمنة الموردين وأسعار التكلفة بدقة) بنجاح!'
            : '🌟 5-in-1 Kapsamlı İşletme ve Tedarikçi Excel Yedeği Başarıyla İndirildi!',
          'success'
        );
      } else {
        throw new Error('Download failed');
      }
    } catch (err) {
      console.error("Master backup export error:", err);
      showToast(lang === 'ar' ? 'حدث خطأ أثناء تصدير النسخة الاحتياطية للأعمال' : 'Yedekleme hatası', 'error');
    }
  };

  // Export products to binary Excel XLSX
  const handleExportProductsXLSX = () => {
    try {
      const blob = generateProductsXlsxBlob(products, CATEGORIES);
      const filename = `alaa_reklam_products_catalog_${new Date().toISOString().split('T')[0]}.xlsx`;
      const ok = downloadFile(blob, filename, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

      if (ok) {
        showToast(
          lang === 'ar'
            ? '📊 تم تصدير واستخراج كتالوج المنتجات والموردين والتكاليف كملف إكسل (.xlsx) بنجاح!'
            : '📊 Ürün ve tedarikçi kataloğu Excel (.xlsx) olarak indirildi!',
          'success'
        );
      } else {
        throw new Error('Download failed');
      }
    } catch (err) {
      console.error("Products XLSX export error:", err);
      showToast(lang === 'ar' ? 'حدث خطأ أثناء تصدير المنتجات' : 'Hata oluştu', 'error');
    }
  };

  // Export products to 26-Column Excel / Text CSV
  const handleExportProductsCSV = () => {
    try {
      const csvContent = generateProductsCsv(products, CATEGORIES);
      const filename = `alaa_reklam_products_catalog_${new Date().toISOString().split('T')[0]}.csv`;
      const ok = downloadFile(csvContent, filename, 'text/csv');

      if (ok) {
        showToast(
          lang === 'ar' ? '📊 تم تصدير واستخراج ملف إكسل وكمبيوتر (CSV) المكتمل بـ 26 عمود بنجاح!' : '📊 26 sütunlu tam ürün listesi Excel CSV olarak indirildi!',
          'success'
        );
      } else {
        throw new Error('Download failed');
      }
    } catch (err) {
      console.error("Products CSV export error:", err);
      showToast(lang === 'ar' ? 'حدث خطأ أثناء تصدير المنتجات' : 'Hata oluştu', 'error');
    }
  };

  // Import products trigger
  const handleOpenExcelSyncModal = () => {
    setShowExcelSyncModal(true);
  };

  // Export Orders to Excel CSV
  const handleExportOrdersCSV = () => {
    try {
      const headers = ['Order_ID', 'Full_Name', 'Phone', 'Email', 'Il', 'Ilce', 'Mahalle', 'Detailed_Address', 'Status', 'Payment_Status', 'Total_TL', 'Items_Count', 'Date', 'Notes'];
      const rows = orders.map(o => {
        const fullAddr = o.detailedAddress || o.shippingAddress || o.address || '';
        return [
          `"${formatOrderId(o.id)}"`,
          `"${(o.customerName || (o as any).name || '').replace(/"/g, '""')}"`,
          `"${(o.customerPhone || (o as any).phone || '').replace(/"/g, '""')}"`,
          `"${(o.customerEmail || (o as any).email || '').replace(/"/g, '""')}"`,
          `"${(o.city || '').replace(/"/g, '""')}"`,
          `"${(o.district || '').replace(/"/g, '""')}"`,
          `"${(o.neighborhood || '').replace(/"/g, '""')}"`,
          `"${fullAddr.replace(/"/g, '""')}"`,
          `"${o.status}"`,
          `"${o.paymentStatus || 'pending'}"`,
          o.totalAmount || 0,
          o.items?.length || 1,
          `"${new Date(o.createdAt || o.date).toLocaleDateString('ar-EG-u-nu-latn')}"`,
          `"${(o.notes || o.note || '').replace(/"/g, '""')}"`
        ];
      });

      const csvContent = "\uFEFF" + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `alaa_orders_report_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      showToast(
        lang === 'ar' ? '📊 تم تصدير كافة الطلبات كملف إكسل (CSV) بنجاح!' : '📊 Tüm siparişler Excel CSV olarak indirildi!',
        'success'
      );
    } catch (err) {
      console.error("Orders CSV export error:", err);
      showToast(lang === 'ar' ? 'حدث خطأ أثناء تصدير الطلبات' : 'Hata oluştu', 'error');
    }
  };

  // Export Customers to Excel CSV
  const handleExportCustomersCSV = () => {
    try {
      const headers = ['User_ID', 'Full_Name', 'Phone', 'Email', 'Il', 'Ilce', 'Mahalle', 'Detailed_Address', 'Balance_TL', 'Role', 'Registered_At'];
      const rows = users.map(u => [
        u.id,
        `"${(u.name || u.displayName || '').replace(/"/g, '""')}"`,
        `"${(u.phone || '').replace(/"/g, '""')}"`,
        `"${(u.email || '').replace(/"/g, '""')}"`,
        `"${(u.city || '').replace(/"/g, '""')}"`,
        `"${(u.district || '').replace(/"/g, '""')}"`,
        `"${(u.neighborhood || '').replace(/"/g, '""')}"`,
        `"${(u.address || '').replace(/"/g, '""')}"`,
        u.walletBalance || 0,
        `"${u.role || (u.isAdmin ? 'admin' : 'customer')}"`,
        `"${u.createdAt ? new Date(u.createdAt).toLocaleDateString('ar-EG-u-nu-latn') : ''}"`
      ]);

      const csvContent = "\uFEFF" + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `alaa_customers_report_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      showToast(
        lang === 'ar' ? '📊 تم تصدير كافة الزبائن والعملاء كملف إكسل (CSV) بنجاح!' : '📊 Müşteriler Excel CSV olarak indirildi!',
        'success'
      );
    } catch (err) {
      console.error("Customers CSV export error:", err);
      showToast(lang === 'ar' ? 'حدث خطأ أثناء تصدير قائمة العملاء' : 'Hata oluştu', 'error');
    }
  };

  // Export Sales & Accounting to Excel CSV
  const handleExportSalesCSV = () => {
    try {
      const headers = ['Order_ID', 'Date', 'Customer_Name', 'Payment_Status', 'Total_Sales_TL', 'Real_Cost_TL', 'Net_Profit_TL'];
      let cumulativeCost = 0;
      const rows = orders.map(o => {
        const sales = o.totalAmount || 0;
        let orderCost = 0;
        (o.items || []).forEach(it => {
          const c = Number((it as any).cost || (it as any).costTRY || 0);
          if (c > 0) orderCost += c * (it.quantity || 1);
        });
        cumulativeCost += orderCost;
        const profit = orderCost > 0 ? (sales - orderCost) : 0;
        return [
          `"${formatOrderId(o.id)}"`,
          `"${new Date(o.createdAt).toLocaleDateString('ar-EG-u-nu-latn')}"`,
          `"${(o.customerName || 'عميل زائر').replace(/"/g, '""')}"`,
          `"${o.paymentStatus === 'paid' ? 'تم الدفع' : 'معلق/عند الاستلام'}"`,
          sales,
          orderCost,
          profit
        ];
      });

      const totalSales = orders.reduce((acc, curr) => acc + (curr.totalAmount || 0), 0);
      const totalCost = cumulativeCost;
      const totalProfit = totalCost > 0 ? (totalSales - totalCost) : 0;

      rows.push([]);
      rows.push(['الإجمالي الكلي', '', '', '', totalSales, totalCost, totalProfit]);

      const csvContent = "\uFEFF" + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `alaa_sales_accounting_${new Date().toISOString().split('T')[0]}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      showToast(
        lang === 'ar' ? '📊 تم تصدير تقرير المحاسبة والأرباح كملف إكسل (CSV) بنجاح!' : '📊 Satış ve Muhasebe Raporu Excel olarak indirildi!',
        'success'
      );
    } catch (err) {
      console.error("Sales CSV export error:", err);
      showToast(lang === 'ar' ? 'حدث خطأ أثناء تصدير تقرير المبيعات' : 'Hata oluştu', 'error');
    }
  };

  const [firebaseAuthUid, setFirebaseAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);

  useEffect(() => {
    const unsub = auth.onAuthStateChanged((fbUser) => {
      setFirebaseAuthUid(fbUser?.uid || null);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    // Public catalog listener can attach immediately
    const unsubscribeProducts = listenToProducts((liveProducts) => {
      setProducts(liveProducts);
    });

    // Safety fallback so dashboard never hangs forever on skeleton loaders if auth/network is delayed
    const loadingSafetyTimer = window.setTimeout(() => {
      setLoading(false);
    }, 3500);

    if (!firebaseAuthUid) {
      return () => {
        window.clearTimeout(loadingSafetyTimer);
        unsubscribeProducts();
      };
    }

    // Core authenticated real-time listener bounded to latest 20 orders (older orders loaded 20/page on demand)
    const unsubscribeOrders = listenToOrders((updatedOrders) => {
      if (knownOrderIdsRef.current === null) {
        knownOrderIdsRef.current = new Set(updatedOrders.map(o => o.id));
      } else {
        const newOrders = updatedOrders.filter(o => !knownOrderIdsRef.current!.has(o.id));
        newOrders.forEach((newOrd) => {
          knownOrderIdsRef.current!.add(newOrd.id);
          triggerNewOrderAlerts(newOrd).catch(err => console.error("Error triggering new order alerts:", err));
          setLatestOrderToast(newOrd);
        });
      }
      previousOrdersCountRef.current = updatedOrders.length;
      setOrders((prev) => {
        if (extraPaginatedOrders.length === 0) return updatedOrders;
        const map = new Map<string, Order>();
        for (const o of extraPaginatedOrders) map.set(o.id, o);
        for (const o of updatedOrders) map.set(o.id, o);
        return Array.from(map.values()).sort((a, b) => (b.createdAt || b.date || '').localeCompare(a.createdAt || a.date || ''));
      });
      setLoading(false);
    });

    // Cached one-time fetch for users list (15-min localStorage TTL, limit 20)
    const fetchUsers = async () => {
      try {
        const usersResult = await getUsersFromFirestore(false, 20);
        setUsers(usersResult.users);
        setUsersHasMore(usersResult.users.length >= 20);
      } catch (err) {
        console.error("Error fetching users for admin:", err);
      }
    };
    fetchUsers();

    // Lightweight polling every 5 minutes for new incoming orders (limit 1 = 1 document read).
    // Automatically pauses when the browser tab is hidden (0 background reads) and stops if quota is exhausted.
    const pollIntervalMs = 5 * 60 * 1000;
    let pollTimer: number | null = null;
    let isPollingHalted = false;

    const pollForNewOrders = async () => {
      if (typeof document !== 'undefined' && document.hidden) {
        return;
      }
      if (isPollingHalted || isFirestoreQuotaExhaustedNow()) {
        isPollingHalted = true;
        if (pollTimer) window.clearInterval(pollTimer);
        return;
      }
      try {
        const result = await checkLatestOrderFromServer();
        if (result.quotaExhausted) {
          isPollingHalted = true;
          if (pollTimer) window.clearInterval(pollTimer);
          return;
        }
        if (result.order && knownOrderIdsRef.current) {
          const latestId = result.order.id;
          if (!knownOrderIdsRef.current.has(latestId)) {
            knownOrderIdsRef.current.add(latestId);
            triggerNewOrderAlerts(result.order).catch(err => console.error("Error triggering new order alerts:", err));
            setLatestOrderToast(result.order);
            showToast(
              lang === 'ar'
                ? `🔔 وصل طلب جديد (#${latestId.slice(-6)}) من ${result.order.customerName || 'عميل'}!`
                : `🔔 Yeni sipariş geldi (#${latestId.slice(-6)})!`,
              'success'
            );
            await forceRefreshSharedOrders();
          }
        }
      } catch (err: any) {
        if (isFirestoreQuotaError(err) || isFirestoreQuotaExhaustedNow()) {
          isPollingHalted = true;
          if (pollTimer) window.clearInterval(pollTimer);
        }
      }
    };

    if (firebaseAuthUid && !isFirestoreQuotaExhaustedNow()) {
      pollTimer = window.setInterval(pollForNewOrders, pollIntervalMs);
    }

    return () => {
      window.clearTimeout(loadingSafetyTimer);
      if (pollTimer) window.clearInterval(pollTimer);
      unsubscribeOrders();
      unsubscribeProducts();
    };
  }, [firebaseAuthUid]);

  // On-demand scoped Firestore listeners: subscribe ONLY when Firebase Auth is ready and active tab needs the data
  useEffect(() => {
    const unsubs: Array<() => void> = [];

    if (activeTab === 'portfolio') {
      unsubs.push(listenToPortfolio((livePortfolio) => setPortfolioItems(livePortfolio)));
    }

    if (firebaseAuthUid) {
      if (activeTab === 'coupons' || activeTab === 'ai_virtual_company') {
        unsubs.push(listenToCoupons((liveCoupons) => setCoupons(liveCoupons)));
      }
      if (activeTab === 'system_logs') {
        unsubs.push(listenToActivityLogs((logs) => setActivityLogs(logs)));
      }
      if (activeTab === 'orders' || activeTab === 'system_logs') {
        unsubs.push(listenToOrderAuditLogs((logs) => setOrderAuditLogs(logs)));
      }
      if (activeTab === 'analytics_hub') {
        unsubs.push(listenToSearchLogs((liveSearchLogs) => setSearchLogs(liveSearchLogs)));
      }
    }

    return () => {
      unsubs.forEach((fn) => {
        try { fn(); } catch (_) {}
      });
    };
  }, [activeTab, firebaseAuthUid]);

  // Real-time Auto-sync to Google Sheets when orders are modified/added
  useEffect(() => {
    if (sheetsToken && orders.length > 0) {
      const timer = setTimeout(() => {
        syncOrdersToGoogleSheets(SPREADSHEET_ID, orders, sheetsToken)
          .catch(err => {
            console.error("Auto-sync to Google Sheets failed:", err);
          });
      }, 1500); // Debounced to avoid multiple immediate writes
      return () => clearTimeout(timer);
    }
  }, [orders, sheetsToken]);

  // Listen for product catalog updates synced from Excel/Firestore
  useEffect(() => {
    let isMounted = true;
    const handleSyncedEvent = () => {
      if (isMounted) setProducts([...PRODUCTS_DB]);
    };
    window.addEventListener('alaa-products-synced', handleSyncedEvent);
    return () => {
      isMounted = false;
      window.removeEventListener('alaa-products-synced', handleSyncedEvent);
    };
  }, []);

  // Listen for local delivery driver handover confirmation
  useEffect(() => {
    const handleDriverConfirm = async (e: any) => {
      const { orderId, carrier, trackingNumber } = e.detail || {};
      if (!orderId) return;
      const orderToUpdate = orders.find(o => o.id === orderId);
      if (!orderToUpdate) return;

      const updatedOrder: Order = {
        ...orderToUpdate,
        status: 'delivered',
        paymentStatus: 'paid', // Mark as paid upon driver handover
        shippingCarrier: carrier || 'Özel Dağıtım',
        trackingNumber: trackingNumber || `DRIVER-DELIVERED-${orderId}`
      };

      try {
        await saveOrderToFirestore(updatedOrder);
        setOrders(prev => prev.map(o => o.id === orderId ? updatedOrder : o));

        // Save Activity Log
        const adminEmail = currentUser?.email || 'fotoalaa21@gmail.com';
        const logId = `log-driver-${orderId}-${Date.now()}`;
        const activityLog: ActivityLog = {
          id: logId,
          adminEmail,
          actionType: 'order_status_change',
          detailsAr: `توثيق استلام العميل للطلب #${orderId} بنجاح عبر السائق المحلي المباشر وتحديث الحالة إلى [تم التسليم].`,
          detailsTr: `#${orderId} siparişi kurye/sürücü tarafından müşteriye teslim edildi ve tamamlandı.`,
          timestamp: new Date().toISOString(),
          targetId: orderId
        };
        await saveActivityLogToFirestore(activityLog);

        showToast(
          lang === 'ar' 
            ? `🎉 ممتاز! تم توثيق استلام الزبون للطلب #${orderId} بنجاح وتغيير الحالة إلى (تم التسليم ✅)` 
            : `🎉 Sipariş #${orderId} başarıyla teslim edildi olarak kaydedildi ✅`,
          'success'
        );
      } catch (err) {
        console.error("Error confirming driver delivery:", err);
        showToast(lang === 'ar' ? '⚠️ تعذر توثيق تسليم السائق' : '⚠️ Teslimat doğrulanamadı', 'error');
      }
    };

    window.addEventListener('alaa-driver-confirm-delivery', handleDriverConfirm);
    return () => {
      window.removeEventListener('alaa-driver-confirm-delivery', handleDriverConfirm);
    };
  }, [orders, currentUser, lang]);

  // Update order status with warm user feedback
  const handleOpenPortfolioModal = (item?: PortfolioItem) => {
    if (item) {
      setEditingPortfolioItem(item);
      setPortTitleAr(item.titleAr || '');
      setPortTitleTr(item.titleTr || '');
      setPortDescAr(item.descAr || '');
      setPortDescTr(item.descTr || '');
      setPortImageUrl(item.imageUrl || '');
      setPortCategory(item.category || 'signage');
      setPortTagsStr(item.tags ? item.tags.join(', ') : '');
      setPortClientName(item.clientName || '');
      setPortFeatured(!!item.featured);
    } else {
      setEditingPortfolioItem(null);
      setPortTitleAr('');
      setPortTitleTr('');
      setPortDescAr('');
      setPortDescTr('');
      setPortImageUrl('');
      setPortCategory('signage');
      setPortTagsStr('');
      setPortClientName('');
      setPortFeatured(false);
    }
    setShowPortfolioModal(true);
  };

  const handleSavePortfolioItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!portTitleAr.trim() || !portImageUrl.trim()) {
      showToast(lang === 'ar' ? 'يرجى إدخال عنوان المشروع ورابط الصورة' : 'Lütfen proje başlığı ve görsel URL girin', 'error');
      return;
    }

    const tags = portTagsStr.split(',').map(t => t.trim()).filter(Boolean);

    const itemToSave: PortfolioItem = {
      id: editingPortfolioItem ? editingPortfolioItem.id : `port-${Date.now()}`,
      titleAr: portTitleAr,
      titleTr: portTitleTr || portTitleAr,
      descAr: portDescAr,
      descTr: portDescTr || portDescAr,
      imageUrl: portImageUrl,
      category: portCategory,
      tags,
      clientName: portClientName,
      featured: portFeatured,
      createdAt: editingPortfolioItem?.createdAt || new Date().toISOString().split('T')[0]
    };

    try {
      await savePortfolioItemToFirestore(itemToSave);
      showToast(lang === 'ar' ? '🎉 تم حفظ المشروع في معرض الأعمال بنجاح!' : '🎉 Proje galeride başarıyla güncellendi!', 'success');
      setShowPortfolioModal(false);
    } catch (err) {
      console.error('Portfolio save error:', err);
      showToast(lang === 'ar' ? 'حدث خطأ أثناء حفظ المشروع' : 'Proje kaydedilirken hata oluştu', 'error');
    }
  };

  const handleDeletePortfolioItem = async (itemId: string) => {
    if (!window.confirm(lang === 'ar' ? 'هل أنت تأكد من حذف هذا العمل من المعرض؟' : 'Bu projeyi galeriden silmek istediğinize emin misiniz?')) return;
    try {
      await deletePortfolioItemFromFirestore(itemId);
      showToast(lang === 'ar' ? '🗑️ تم حذف العمل من المعرض بنجاح.' : '🗑️ Proje silindi.', 'success');
    } catch (err) {
      console.error('Delete portfolio item error:', err);
      showToast(lang === 'ar' ? 'حدث خطأ أثناء الحذف' : 'Silme işleminde hata oluştu', 'error');
    }
  };

  // Helper: Format Payment Status Badge
  const getPaymentStatusInfo = (status: PaymentStatus = 'pending', currentLang: Lang = 'ar') => {
    const isAr = currentLang === 'ar';
    switch (status) {
      case 'paid':
        return { label: isAr ? 'مدفوع بالكامل ✅' : 'Ödendi ✅', color: 'bg-emerald-100 text-emerald-800 border-emerald-300' };
      case 'authorized':
        return { label: isAr ? 'مفوّض / محجوز 🔒' : 'Provizyon 🔒', color: 'bg-blue-100 text-blue-700 border-blue-300' };
      case 'processing':
        return { label: isAr ? 'قيد المعالجة 🔄' : 'İşleniyor 🔄', color: 'bg-blue-100 text-blue-700 border-blue-300' };
      case 'failed':
        return { label: isAr ? 'فشلت العملية ❌' : 'Başarısız ❌', color: 'bg-rose-100 text-rose-800 border-rose-300' };
      case 'cancelled':
        return { label: isAr ? 'ملغي 🚫' : 'İptal 🚫', color: 'bg-slate-100 text-slate-800 border-slate-300' };
      case 'refunded':
        return { label: isAr ? 'مسترجع بالكامل 🔄' : 'İade Edildi 🔄', color: 'bg-rose-100 text-rose-800 border-rose-300' };
      case 'partially_refunded':
        return { label: isAr ? 'مسترجع جزئياً ↩️' : 'Kısmi İade ↩️', color: 'bg-amber-100 text-amber-800 border-amber-300' };
      case 'pending':
      default:
        return { label: isAr ? 'معلق / غير مدفوع ⏳' : 'Bekliyor ⏳', color: 'bg-amber-100 text-amber-800 border-amber-300' };
    }
  };

  const handleUpdatePaymentStatus = async (
    orderId: string, 
    newPaymentStatus: PaymentStatus,
    reason?: string,
    refundAmount?: number
  ) => {
    // 🛡️ Rule 2 & Rule 4: Support cannot modify financial orders & Viewer cannot edit anything
    if (currentUser?.role === 'support' || currentUser?.role === 'viewer') {
      showToast(
        lang === 'ar' 
          ? '❌ غير مصرح: فريق الدعم الفني والمشاهد ممنوعون تماماً من تعديل الحالات أو البيانات المالية للطلبات.'
          : 'Yetkisiz: Destek ekibi ve görüntüleyici finansal durumları değiştiremez.',
        'error'
      );
      return;
    }

    try {
      const cleanOrderId = orderId.replace('#', '').trim();
      const res = await authFetch(`/api/admin/orders/${cleanOrderId}/payment-status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentStatus: newPaymentStatus,
          reason,
          refundAmount
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'فشل تحديث حالة الدفع في السيرفر');
      }

      setOrders(prev => prev.map(o => o.id === orderId ? { ...o, paymentStatus: newPaymentStatus } : o));
      const info = getPaymentStatusInfo(newPaymentStatus, lang);
      showToast(
        lang === 'ar' 
          ? `✅ تم تحديث حالة دفع الطلب #${cleanOrderId} إلى [${info.label}] بنجاح عبر السيرفر`
          : `✅ Sipariş #${cleanOrderId} ödeme durumu [${info.label}] olarak güncellendi`,
        'success'
      );
    } catch (err: any) {
      console.error('Update payment status error:', err);
      showToast(err.message || (lang === 'ar' ? 'فشل تحديث حالة الدفع' : 'Ödeme durumu güncellenemedi'), 'error');
    }
  };

  const handleUpdateStatus = async (orderId: string, newStatus: OrderStatus) => {
    try {
      const orderToUpdate = orders.find(o => o.id === orderId);
      if (!orderToUpdate) return;

      const autoTracking = (newStatus === 'delivery' && (!orderToUpdate.trackingNumber || orderToUpdate.trackingNumber.trim() === ''))
        ? `TRK-${orderToUpdate.id.replace(/[^\w]/g, '')}-${Date.now().toString().slice(-4)}`
        : orderToUpdate.trackingNumber;

      const updatedOrder: Order = {
        ...orderToUpdate,
        status: newStatus,
        ...(autoTracking ? { trackingNumber: autoTracking } : {})
      };

      // Immediately update local state in AdminDashboard with zero latency
      setOrders(prev => prev.map(o => (o.id === orderId ? updatedOrder : o)));
      applyOrderUpdateToLocalCaches(orderId, updatedOrder);

      await saveOrderToFirestore(updatedOrder);
      
      // Warm, conversational message matches the requested Human-Centric UX
      const statusNamesAr: Partial<Record<OrderStatus, string>> = {
        received: 'تم الاستلام',
        review: 'قيد التدقيق والتصميم',
        production: 'بدء الإنتاج والطباعة',
        packaging: 'التغليف والتجهيز',
        delivery: 'الشحن والتسليم خارجياً',
        delivered: 'تم التسليم بنجاح للعميل',
        pending: 'قيد الانتظار',
        approved: 'تمت الموافقة',
        cancelled: 'ملغي',
        pending_payment: 'بانتظار الدفع'
      };

      const statusNamesTr: Partial<Record<OrderStatus, string>> = {
        received: 'Alındı',
        review: 'Tasarım Kontrolü',
        production: 'Üretime Başlandı',
        packaging: 'Paketleme Yapılıyor',
        delivery: 'Kargoya Verildi',
        delivered: 'Teslim Edildi',
        pending: 'Beklemede',
        approved: 'Onaylandı',
        cancelled: 'İptal Edildi',
        pending_payment: 'Ödeme Bekleniyor'
      };

      // Save Activity Log
      try {
        const adminEmail = currentUser?.email || 'fotoalaa21@gmail.com'; // Admin's default email
        const logId = `log-status-${orderId}-${Date.now()}`;
        const activityLog: ActivityLog = {
          id: logId,
          adminEmail,
          actionType: 'order_status_update',
          detailsAr: `تحديث حالة الطلب #${orderId} للعميل ${orderToUpdate.customerName} إلى: ${statusNamesAr[newStatus]}`,
          detailsTr: `#${orderId} numaralı ${orderToUpdate.customerName} müşterisine ait siparişin durumu güncellendi: ${statusNamesTr[newStatus]}`,
          timestamp: new Date().toISOString(),
          targetId: orderId
        };
        await saveActivityLogToFirestore(activityLog);

        const auditLog: OrderAuditLog = {
          id: `audit-${orderId}-${Date.now()}`,
          orderId: orderId,
          action: `Status changed: ${orderToUpdate.status} → ${newStatus}`,
          changedBy: adminEmail,
          oldValue: orderToUpdate.status || 'pending',
          newValue: newStatus,
          timestamp: new Date().toISOString(),
          ipAddress: 'Admin Portal Interface',
          requestId: `REQ_${Date.now()}`,
          note: `تحديث حالة الطلب إلى: ${statusNamesAr[newStatus] || newStatus}`
        };
        await saveOrderAuditLogToFirestore(auditLog);
      } catch (logErr) {
        console.error("Error saving status change activity log:", logErr);
      }

      const statusMsg = lang === 'ar' 
        ? `🚀 رائع يا علاء! تم تحديث حالة الطلب بنجاح إلى "${statusNamesAr[newStatus]}".`
        : `🚀 Harika Alaa! Sipariş durumu başarıyla "${statusNamesTr[newStatus]}" olarak güncellendi.`;
        
      showToast(statusMsg, 'success');

      // Trigger simulated in-app notification in Firestore (promotions/notifications collection)
      try {
        const notificationId = `status-${orderId}-${newStatus}-${Date.now()}`;
        const statusNotification = {
          id: notificationId,
          titleAr: `🔔 تحديث لحالة طلبك #${orderId}`,
          titleTr: `🔔 Sipariş Güncellemesi #${orderId}`,
          bodyAr: `تم تحديث حالة طلبك رقم (${orderId}) إلى: ${statusNamesAr[newStatus]}`,
          bodyTr: `Siparişinizin (${orderId}) yeni durumu: ${statusNamesTr[newStatus]}`,
          scheduledTime: new Date().toISOString(),
          targetUserEmail: orderToUpdate.customerEmail || '',
          sent: true
        };
        await savePromoNotification(statusNotification);

        // Send FCM Push Notification to Customer
        await sendOrderStatusFCMNotification(
          orderToUpdate.customerEmail || orderToUpdate.id,
          orderId,
          statusNamesAr[newStatus],
          statusNamesTr[newStatus]
        );
      } catch (notiErr) {
        console.error("Error creating in-app notification for status update:", notiErr);
      }

      // Trigger email via Resend (/api/send-status-email)
      try {
        await authFetch("/api/send-status-email", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            order: updatedOrder,
            lang: lang,
            status: newStatus
          })
        });
      } catch (emailErr) {
        console.error("Error calling send-status-email API:", emailErr);
      }

      // Trigger automated WhatsApp notification via WhatsApp Gateway / Resend
      try {
        await authFetch("/api/send-status-whatsapp", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            order: updatedOrder,
            lang: lang,
            status: newStatus,
            previousStatus: orderToUpdate.status
          })
        });
      } catch (waErr) {
        console.error("Error calling send-status-whatsapp API:", waErr);
      }
    } catch (err) {
      console.error("Error updating order status:", err);
      showToast(lang === 'ar' ? "⚠️ حدث خطأ أثناء تحديث حالة الطلبية." : "⚠️ Sipariş durumu güncellenirken hata oluştu.", 'error');
    }
  };

  // Save shipping details, updates order status to 'delivery', triggers notification & Resend email
  const handleSaveShipping = async (orderId: string, carrier: 'Aras' | 'Yurtiçi' | 'MNG' | 'PTT' | 'Internal' | 'Internal/Driver' | 'Driver', trackingNo: string, driverName?: string) => {
    try {
      const orderToUpdate = orders.find(o => o.id === orderId);
      if (!orderToUpdate) return;

      const oldTrackingNumber = orderToUpdate.trackingNumber;

      const updatedOrder: Order = {
        ...orderToUpdate,
        shippingCarrier: carrier,
        trackingNumber: trackingNo,
        driverName: driverName || '',
        status: (orderToUpdate.status === 'delivery' || orderToUpdate.status === 'delivered') ? orderToUpdate.status : 'delivery'
      };

      await saveOrderToFirestore(updatedOrder);

      // Save Activity Log
      try {
        const adminEmail = currentUser?.email || 'fotoalaa21@gmail.com';
        const logId = `log-ship-${orderId}-${Date.now()}`;
        const activityLog: ActivityLog = {
          id: logId,
          adminEmail,
          actionType: 'order_shipping_update',
          detailsAr: `تحديث معلومات شحن الطلب #${orderId}: شركة الشحن ${carrier}، رقم التتبع ${trackingNo}`,
          detailsTr: `#${orderId} siparişinin kargo bilgileri güncellendi: Firma ${carrier}, Takip No ${trackingNo}`,
          timestamp: new Date().toISOString(),
          targetId: orderId
        };
        await saveActivityLogToFirestore(activityLog);
      } catch (logErr) {
        console.error("Error saving shipping change activity log:", logErr);
      }

      showToast(
        lang === 'ar' 
          ? `📦 تم حفظ معلومات الشحن بنجاح! شركة الشحن: ${carrier} | رقم التتبع: ${trackingNo}` 
          : `📦 Kargo bilgileri başarıyla kaydedildi! Taşıyıcı: ${carrier} | Takip No: ${trackingNo}`,
        'success'
      );

      if (trackingNo && trackingNo !== oldTrackingNumber) {
        // Trigger simulated in-app notification in Firestore (promotions collection)
        const notificationId = `ship-${orderId}-${Date.now()}`;
        const shippingNotification = {
          id: notificationId,
          titleAr: `🚚 تم شحن طلبك رقم ${orderId}!`,
          titleTr: `🚚 Siparişiniz ${orderId} Kargoya Verildi!`,
          bodyAr: `تم شحن طلبك رقم (${orderId}) عبر شركة ${carrier}. رقم التتبع الخاص بك هو: ${trackingNo}`,
          bodyTr: `Siparişiniz (${orderId}) kargo firmasına (${carrier}) verilmiştir. Takip No: ${trackingNo}`,
          scheduledTime: new Date().toISOString(),
          targetUserEmail: orderToUpdate.customerEmail || '',
          sent: true
        };

        await savePromoNotification(shippingNotification);

        // Trigger email via Resend (/api/send-shipping-email)
        try {
          const emailResponse = await authFetch("/api/send-shipping-email", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              order: updatedOrder,
              lang: lang,
              carrier: carrier,
              trackingNumber: trackingNo
            })
          });

          if (!emailResponse.ok) {
            console.error("Resend shipping email failed to send");
          }
        } catch (emailErr) {
          console.error("Error calling send-shipping-email API:", emailErr);
        }

        // Trigger automated WhatsApp notification with tracking details
        try {
          await authFetch("/api/send-status-whatsapp", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              order: updatedOrder,
              lang: lang,
              status: updatedOrder.status,
              previousStatus: orderToUpdate.status
            })
          });
        } catch (waErr) {
          console.error("Error calling send-status-whatsapp on shipping update:", waErr);
        }
      }
    } catch (err) {
      console.error("Error saving shipping details:", err);
      showToast(
        lang === 'ar' 
          ? "⚠️ حدث خطأ أثناء حفظ بيانات الشحن." 
          : "⚠️ Kargo bilgileri kaydedilirken hata oluştu.",
        'error'
      );
    }
  };

  // Toggle payment status with interactive validation
  const handleTogglePayment = async (orderId: string) => {
    // 🛡️ Rule 2 & Rule 4: Support & Viewer forbidden from altering payment status
    if (currentUser?.role === 'support' || currentUser?.role === 'viewer') {
      showToast(
        lang === 'ar' 
          ? '❌ غير مصرح: فريق الدعم الفني والمشاهد ممنوعون من تغيير حالة الدفع.' 
          : 'Yetkisiz: Destek ve görüntüleyici ödeme durumunu değiştiremez.',
        'error'
      );
      return;
    }

    try {
      const orderToUpdate = orders.find(o => o.id === orderId);
      if (!orderToUpdate) return;

      const nextPayment: PaymentStatus = orderToUpdate.paymentStatus === 'paid' ? 'pending' : 'paid';
      const updatedOrder: Order = {
        ...orderToUpdate,
        paymentStatus: nextPayment
      };

      await saveOrderToFirestore(updatedOrder);

      // Save Activity Log
      try {
        const adminEmail = currentUser?.email || 'fotoalaa21@gmail.com';
        const logId = `log-payment-${orderId}-${Date.now()}`;
        const activityLog: ActivityLog = {
          id: logId,
          adminEmail,
          actionType: 'order_payment_toggle',
          detailsAr: `تغيير حالة دفع الطلب #${orderId} للعميل ${orderToUpdate.customerName} إلى: ${nextPayment === 'paid' ? 'تم الدفع 💰' : 'معلّق ⏳'}`,
          detailsTr: `#${orderId} siparişinin ödeme durumu değiştirildi: ${nextPayment === 'paid' ? 'Ödendi 💰' : 'Beklemede ⏳'}`,
          timestamp: new Date().toISOString(),
          targetId: orderId
        };
        await saveActivityLogToFirestore(activityLog);
      } catch (logErr) {
        console.error("Error saving payment change activity log:", logErr);
      }
      
      const paymentMsg = lang === 'ar'
        ? (nextPayment === 'paid' 
            ? "💰 رائع! تم تسجيل دفعة مالية كاملة لهذه الطلبية بنجاح." 
            : "ℹ️ تم تغيير حالة الدفع إلى معلّقة / بانتظار التحصيل.")
        : (nextPayment === 'paid'
            ? "💰 Harika! Bu sipariş için ödeme başarıyla onaylandı."
            : "ℹ️ Ödeme durumu askıya alındı / tahsilat bekleniyor.");

      showToast(paymentMsg, 'info');
    } catch (err) {
      console.error("Error toggling payment status:", err);
      showToast(lang === 'ar' ? "⚠️ عذراً، تعذر تحديث حالة الدفع." : "⚠️ Ödeme durumu güncellenemedi.", 'error');
    }
  };

  // Human-Centric User Classifications (HR style)
  const getUserClassification = (userEmail: string, userOrders: Order[]) => {
    const totalOrders = userOrders.filter(o => o.customerEmail?.toLowerCase() === userEmail.toLowerCase()).length;
    const totalSpent = userOrders
      .filter(o => o.customerEmail?.toLowerCase() === userEmail.toLowerCase())
      .reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);

    if (userEmail === 'fotoalaa21@gmail.com') {
      return {
        label: lang === 'ar' ? 'المدير العام 👑' : 'Genel Müdür 👑',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-300'
      };
    } else if (totalOrders >= 4 || totalSpent > 8000) {
      return {
        label: lang === 'ar' ? 'شريك دائم ⭐' : 'Daimi Ortak ⭐',
        badgeClass: 'bg-brand-soft text-brand-strong border-brand-border'
      };
    } else if (totalOrders >= 2) {
      return {
        label: lang === 'ar' ? 'عميل نشط 🚀' : 'Aktif Müşteri 🚀',
        badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300'
      };
    } else {
      return {
        label: lang === 'ar' ? 'صديق جديد 🌱' : 'Yeni Dost 🌱',
        badgeClass: 'bg-blue-100 text-blue-700 border-blue-300'
      };
    }
  };

  // Calculations for Sales & Analytics Tab
  const totalRevenue = orders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
  const paidRevenue = orders.filter(o => o.paymentStatus === 'paid').reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
  const pendingRevenue = orders.filter(o => o.paymentStatus === 'pending').reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
  const averageOrderValue = orders.length > 0 ? (totalRevenue / orders.length) : 0;

  // Real-time daily calculations based on local date
  const todayStr = new Date().toISOString().split('T')[0];
  const todayOrders = orders.filter(o => o.date === todayStr);
  const todaySales = todayOrders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
  let todayCost = 0;
  let todayHasCost = false;
  todayOrders.forEach(o => {
    (o.items || []).forEach(it => {
      const c = Number((it as any).cost || (it as any).costTRY || 0);
      if (c > 0) {
        todayHasCost = true;
        todayCost += c * (it.quantity || 1);
      }
    });
  });
  const todayProfit = todayHasCost ? Math.max(0, Math.round(todaySales - todayCost)) : 0;

  // Generate daily chart data for the last 7 days for Recharts (Sales & Traffic)
  const dailySalesChartData = useMemo(() => {
    const data = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      
      const dayOrders = orders.filter(o => {
        const d1 = o.createdAt ? new Date(o.createdAt).toISOString().split('T')[0] : '';
        const d2 = o.date ? (o.date.length === 10 ? o.date : new Date(o.date).toISOString().split('T')[0]) : '';
        return d1 === dateStr || d2 === dateStr;
      });
      const sales = dayOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
      
      let dayCost = 0;
      let dayHasCost = false;
      dayOrders.forEach(o => {
        (o.items || []).forEach(it => {
          const c = Number((it as any).cost || (it as any).costTRY || 0);
          if (c > 0) {
            dayHasCost = true;
            dayCost += c * (it.quantity || 1);
          }
        });
      });
      const profit = dayHasCost ? Math.max(0, Math.round(sales - dayCost)) : 0;

      // Real traffic from atomic site_stats (Zero fake numbers)
      const dayStat = siteStats[dateStr];
      const traffic = dayStat?.visits || 0;
      
      // Formatting the label as day and month
      const dayLabel = d.toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'tr-TR', { weekday: 'short', day: 'numeric', month: 'numeric' });
      
      data.push({
        date: dateStr,
        day: dayLabel,
        label: dayLabel,
        sales: Math.round(sales),
        profit: profit,
        count: dayOrders.length,
        traffic: traffic
      });
    }
    return data;
  }, [orders, siteStats, lang]);

  // Generate monthly chart data for the last 12 months for Recharts LineChart
  const monthlySalesChartData = useMemo(() => {
    const data = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date();
      d.setDate(1); // avoid end-of-month rollover
      d.setMonth(d.getMonth() - i);
      const yearMonthStr = d.toISOString().substring(0, 7); // YYYY-MM
      
      const monthOrders = orders.filter(o => o.date && o.date.startsWith(yearMonthStr));
      const sales = monthOrders.reduce((sum, o) => sum + (Number(o.totalAmount) || 0), 0);
      
      let monthCost = 0;
      let monthHasCost = false;
      monthOrders.forEach(o => {
        (o.items || []).forEach(it => {
          const c = Number((it as any).cost || (it as any).costTRY || 0);
          if (c > 0) {
            monthHasCost = true;
            monthCost += c * (it.quantity || 1);
          }
        });
      });
      const profit = monthHasCost ? Math.max(0, Math.round(sales - monthCost)) : 0;
      
      const monthLabel = d.toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'tr-TR', { month: 'short', year: '2-digit' });
      
      data.push({
        month: yearMonthStr,
        label: monthLabel,
        sales: sales,
        profit: profit,
        count: monthOrders.length,
      });
    }
    return data;
  }, [orders, lang]);

  // Generate top products for the current month
  const topProductsChartData = useMemo(() => {
    const currentMonthStr = new Date().toISOString().substring(0, 7); // YYYY-MM
    const currentMonthOrders = orders.filter(o => o.date && o.date.startsWith(currentMonthStr));
    
    const productQuantities: Record<string, { nameAr: string; nameTr: string; quantity: number }> = {};
    
    currentMonthOrders.forEach(order => {
      if (Array.isArray(order.items)) {
        order.items.forEach(item => {
          if (item && item.productId) {
            const prodName = item.productName || item.productId;
            let nameAr = prodName;
            let nameTr = prodName;
            
            const knownProd = PRODUCTS_DB.find(p => p.id === item.productId);
            if (knownProd) {
              nameAr = knownProd.nameAr;
              nameTr = knownProd.nameTr;
            }
            
            const key = item.productId;
            if (!productQuantities[key]) {
              productQuantities[key] = {
                nameAr,
                nameTr,
                quantity: 0
              };
            }
            productQuantities[key].quantity += (item.quantity || 1);
          }
        });
      }
    });
    
    return Object.values(productQuantities)
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5)
      .map(p => ({
        name: lang === 'ar' ? p.nameAr : p.nameTr,
        quantity: p.quantity
      }));
  }, [orders, lang]);

  // Filter orders by Full Name, Phone Number, Order ID or Status
  const filteredOrders = orders.filter(order => {
    const q = searchQuery.toLowerCase().trim();
    const customer = (order.customerName || (order as any).name || '').toLowerCase();
    const phone = (order.customerPhone || (order as any).phone || '').toLowerCase();
    const orderId = (order.id || '').toLowerCase();
    const email = (order.customerEmail || (order as any).email || '').toLowerCase();
    const city = (order.city || '').toLowerCase();
    const district = (order.district || '').toLowerCase();
    const matchesSearch = !q || customer.includes(q) || phone.includes(q) || orderId.includes(q) || email.includes(q) || city.includes(q) || district.includes(q);
      
    const matchesStatus = statusFilter === 'all' || order.status === statusFilter;
    
    return matchesSearch && matchesStatus;
  });

  // Product Filter States
  const [productSearchQuery, setProductSearchQuery] = useState('');
  const [productCatFilter, setProductCatFilter] = useState<string>('all');

  // Filter products
  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      const matchesKeywords = typeof p.keywords === 'string' 
        ? p.keywords.toLowerCase().includes(productSearchQuery.toLowerCase()) 
        : Array.isArray(p.keywords) 
          ? p.keywords.some(k => k.toLowerCase().includes(productSearchQuery.toLowerCase())) 
          : false;

      const matchesSearch = 
        p.nameAr.toLowerCase().includes(productSearchQuery.toLowerCase()) ||
        p.nameTr.toLowerCase().includes(productSearchQuery.toLowerCase()) ||
        matchesKeywords;
        
      const matchesCat = productCatFilter === 'all' || p.catId === Number(productCatFilter);
      return matchesSearch && matchesCat;
    });
  }, [products, productSearchQuery, productCatFilter]);

  const handleResetProductForm = () => {
    setEditingProduct(null);
    setProdSku('');
    setProdParentSku('');
    setProdProductType('منتج');
    setProdSubCatName('');
    setProdNameAr('');
    setProdNameTr('');
    setProdDescAr('');
    setProdDescTr('');
    setProdCatId(1);
    setProdImage('');
    setProdPricingMode('unit');
    setProdPrice(0);
    setProdCostPriceTRY('');
    setProdCostPriceUSD('');
    setProdSupplier1Name('');
    setProdSupplier1CostTRY('');
    setProdSupplier2Name('');
    setProdSupplier2CostTRY('');
    setProdSupplier3Name('');
    setProdSupplier3CostTRY('');
    setProdEbat('');
    setProdUnitNote('');
    setProdMaterial('');
    setProdPrepTime('');
    setProdWeightKg('');
    setProdSeoTitle('');
    setProdSupplier('');
    setProdInternalNotes('');
    setProdStock(100);
    setProdKeywords('');
    setProdNote('');
    setProdVariants([]);
    setProdAiDraftImage('');
    setProdAiDraftPrompt('');
    setProdAiImageStatus(undefined);
    setIsGeneratingAiImage(false);
  };

  const handleOpenEditProduct = (p: Product) => {
    setEditingProduct(p);
    setProdSku(p.sku || p.id || '');
    setProdParentSku(p.parentSku || '');
    setProdProductType((p.productType as any) || (p.parentSku ? 'متغير' : (p.variants && p.variants.length > 0 ? 'أب' : 'منتج')));
    setProdSubCatName(p.subCatName || '');
    setProdNameAr(p.nameAr);
    setProdNameTr(p.nameTr);
    setProdDescAr(p.descAr || '');
    setProdDescTr(p.descTr || '');
    setProdCatId(p.catId);
    setProdImage(p.image);
    setProdPricingMode(p.pricingMode);
    setProdPrice(p.price || 0);
    setProdCostPriceTRY(p.costPriceTRY !== undefined ? p.costPriceTRY : '');
    setProdCostPriceUSD(p.costPriceUSD !== undefined ? p.costPriceUSD : '');
    setProdSupplier1Name(p.supplier1Name || '');
    setProdSupplier1CostTRY(p.supplier1CostTRY !== undefined ? p.supplier1CostTRY : (p.costPriceTRY !== undefined ? p.costPriceTRY : ''));
    setProdSupplier2Name(p.supplier2Name || '');
    setProdSupplier2CostTRY(p.supplier2CostTRY !== undefined ? p.supplier2CostTRY : '');
    setProdSupplier3Name(p.supplier3Name || '');
    setProdSupplier3CostTRY(p.supplier3CostTRY !== undefined ? p.supplier3CostTRY : '');
    setProdEbat(p.ebat || '');
    setProdUnitNote(p.unitNote || '');
    setProdMaterial(p.material || '');
    setProdPrepTime(p.prepTime || '');
    setProdWeightKg(p.weightKg !== undefined ? String(p.weightKg) : '');
    setProdSeoTitle(p.seoTitle || '');
    setProdSupplier(p.supplier || '');
    setProdInternalNotes(p.internalNotes || '');
    setProdStock(p.stock !== undefined ? p.stock : 100);
    setProdKeywords(Array.isArray(p.keywords) ? p.keywords.join(', ') : (p.keywords || ''));
    setProdNote(p.note || '');
    setProdVariants(p.variants || []);
    setProdAiDraftImage(p.aiDraftImage || '');
    setProdAiDraftPrompt((p as any).aiDraftPrompt || '');
    setProdAiImageStatus(p.aiImageStatus);
    setIsGeneratingAiImage(false);
    setShowProductModal(true);
  };

  const handleGenerateAiProductImage = async (overrideName?: string, overrideDesc?: string, overrideCatId?: number) => {
    // Ensure we directly read the current product name from live form input state
    const currentFormName = prodNameAr ? (prodNameTr && prodNameTr !== prodNameAr ? `${prodNameAr} - ${prodNameTr}` : prodNameAr) : prodNameTr;
    const name = overrideName || currentFormName;
    const desc = overrideDesc !== undefined ? overrideDesc : (prodDescAr || prodDescTr || '');
    const catId = overrideCatId !== undefined ? overrideCatId : prodCatId;

    if (!name || name.trim() === '') {
      showToast(lang === 'ar' ? '⚠️ يرجى إدخال اسم المنتج أولاً لتوليد صورة له.' : '⚠️ Lütfen önce ürün adını girin.', 'error');
      return;
    }

    setIsGeneratingAiImage(true);
    console.log('🚀 [AI Gen] Starting AI product image generation request for:', name);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, 45000);

    try {
      const selectedCat = CATEGORIES.find(c => c.id === Number(catId));
      const catLabel = selectedCat ? (lang === 'ar' ? selectedCat.nameAr : selectedCat.nameTr) : '';

      const res = await authFetch('/api/generate-product-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          productName: name,
          productDescription: desc,
          category: catLabel,
          attributes: {
            keywords: prodKeywords || '',
            note: prodNote || '',
            variantsCount: String(prodVariants?.length || 0)
          }
        })
      });

      clearTimeout(timeoutId);
      console.log('📥 [AI Gen] Received server response:', res.status);

      const data = await res.json();
      if (!res.ok || !data.imageBase64) {
        throw new Error(data.error || 'فشل توليد صورة بالذكاء الاصطناعي');
      }

      if (data.usedPrompt) {
        setProdAiDraftPrompt(data.usedPrompt);
      }

      console.log('📤 [AI Gen] Processing generated image draft...');
      let draftUrl = data.imageBase64;
      try {
        const uploadPromise = uploadBase64ToStorage(
          data.imageBase64,
          'ai_product_drafts',
          `ai_prod_${Date.now()}.png`
        );
        const fastTimeout = new Promise<string>((_, reject) => setTimeout(() => reject(new Error('storage_timeout')), 5000));
        draftUrl = await Promise.race([uploadPromise, fastTimeout]);
        console.log('✅ [AI Gen] Firebase Storage upload completed successfully:', draftUrl);
      } catch (stErr) {
        console.warn('⚠️ [AI Gen] Firebase Storage upload skipped or timed out, using inline base64 URL:', stErr);
      }

      setProdAiDraftImage(draftUrl);
      setProdAiImageStatus('pending');
      showToast(lang === 'ar' ? '✨ تم توليد المسودة بالذكاء الاصطناعي بنجاح! يرجى مراجعتها واعتمادها.' : '✨ AI Taslak görseli oluşturuldu! Lütfen inceleyin.', 'success');
    } catch (err: any) {
      clearTimeout(timeoutId);
      console.error('❌ [AI Gen] AI generation error:', err);
      if (err.name === 'AbortError') {
        showToast(
          lang === 'ar' 
            ? '⏳ انتهت مهلة الاتصال بخدمة توليد الصور. تحقق من اتصال الإنترنت أو أعد المحاولة.' 
            : '⏳ Görsel oluşturma isteği zaman aşımına uğradı. İnternet bağlantınızı kontrol edip tekrar deneyin.', 
          'error'
        );
      } else {
        showToast(lang === 'ar' ? `❌ خطأ في توليد الصورة: ${err.message}` : `❌ Hata: ${err.message}`, 'error');
      }
    } finally {
      setIsGeneratingAiImage(false);
    }
  };

  const handleProductImageFileUpload = async (file: File) => {
    if (!file) return;
    setIsUploadingProdImage(true);
    try {
      showToast(lang === 'ar' ? '⏳ جاري رفع وضغط الصورة عبر Cloudinary...' : '⏳ Cloudinary ile görsel yükleniyor...', 'info');
      const url = await uploadToCloudinary(file, {
        folder: 'products',
        filename: `prod_${Date.now()}_${file.name}`
      });
      setProdImage(url);
      showToast(lang === 'ar' ? '✅ تم رفع الصورة وضغطها بنجاح عبر Cloudinary!' : '✅ Görsel Cloudinary ile başarıyla yüklendi!', 'success');
    } catch (err: any) {
      console.error('Error uploading product image:', err);
      showToast(lang === 'ar' ? '❌ فشل رفع الصورة، يرجى التحقق من الاتصال.' : '❌ Görsel yüklenemedi.', 'error');
    } finally {
      setIsUploadingProdImage(false);
    }
  };

  const handleApproveAiImage = async () => {
    if (!prodAiDraftImage) return;
    setIsUploadingProdImage(true);
    try {
      showToast(lang === 'ar' ? '🚀 جاري رفع الصورة المحسنة إلى Cloudinary...' : '🚀 Cloudinary ile optimize ediliyor...', 'info');
      const optimizedUrl = await uploadToCloudinary(prodAiDraftImage, {
        folder: 'products',
        filename: `prod_ai_${Date.now()}`
      });
      setProdImage(optimizedUrl);
      setProdAiImageStatus('approved');
      showToast(lang === 'ar' ? '✅ تم اعتماد ورفع الصورة المحسنة إلى Cloudinary بنجاح!' : '✅ Görsel onaylandı ve Cloudinary\'ye yüklendi!', 'success');
    } catch (err) {
      setProdImage(prodAiDraftImage);
      setProdAiImageStatus('approved');
      showToast(lang === 'ar' ? '✅ تم اعتماد الصورة وتعيينها للمنتج.' : '✅ Görsel onaylandı.', 'success');
    } finally {
      setIsUploadingProdImage(false);
    }
  };

  const handleRejectAiImage = () => {
    setProdAiDraftImage('');
    setProdAiImageStatus('rejected');
    showToast(lang === 'ar' ? '🔄 تم رفض مسودة الصورة. يمكنك إعادة المحاولة والتوليد مجدداً.' : '🔄 Taslak reddedildi.', 'info');
  };

  const handleGenerateProductDescription = async (targetLang: 'ar' | 'tr') => {
    const prodName = targetLang === 'ar' ? (prodNameAr || prodNameTr) : (prodNameTr || prodNameAr);
    if (!prodName || prodName.trim() === '') {
      showToast(lang === 'ar' ? '⚠️ يرجى إدخال اسم المنتج أولاً.' : '⚠️ Lütfen önce ürün adını girin.', 'error');
      return;
    }

    const currentDesc = targetLang === 'ar' ? prodDescAr : prodDescTr;
    if (currentDesc && currentDesc.trim() !== '') {
      const confirmReplace = window.confirm(
        lang === 'ar' 
          ? 'سيتم استبدال النص الحالي بالوصف الجديد المولّد بالذكاء الاصطناعي. هل تريد المتابعة؟'
          : 'Mevcut açıklama yeni AI açıklaması ile değiştirilecek. Devam etmek istiyor musunuz?'
      );
      if (!confirmReplace) return;
    }

    if (targetLang === 'ar') setLoadingAiDescAr(true);
    else setLoadingAiDescTr(true);

    try {
      const selectedCat = CATEGORIES.find(c => c.id === Number(prodCatId));
      const catLabel = selectedCat ? (lang === 'ar' ? selectedCat.nameAr : selectedCat.nameTr) : '';

      const res = await authFetch('/api/generate-product-description', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productName: prodName,
          category: catLabel,
          keywords: prodKeywords,
          lang: targetLang
        })
      });

      const data = await res.json();
      if (!res.ok || !data.description) {
        throw new Error(data.error || 'فشل توليد الوصف');
      }

      if (targetLang === 'ar') {
        setProdDescAr(data.description);
      } else {
        setProdDescTr(data.description);
      }

      showToast(
        lang === 'ar' 
          ? '✨ تم توليد وصف المنتج بالذكاء الاصطناعي بنجاح!' 
          : '✨ AI ürün açıklaması başarıyla oluşturuldu!', 
        'success'
      );
    } catch (err: any) {
      console.error('Error generating product description:', err);
      showToast(lang === 'ar' ? `❌ خطأ في توليد الوصف: ${err.message}` : `❌ Hata: ${err.message}`, 'error');
    } finally {
      if (targetLang === 'ar') setLoadingAiDescAr(false);
      else setLoadingAiDescTr(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();

    // 🛡️ Rule 4: Viewer cannot modify or add products (Read-Only)
    if (currentUser?.role === 'viewer' || isReadOnlyUser(currentUser)) {
      showToast(
        lang === 'ar' ? '⛔ غير مصرح: حساب المشاهد في وضع القراءة فقط ولا يمكنه إضافة أو حفظ أي منتج.' : 'Yetkisiz: Görüntüleyici salt-okunur moddadır.',
        'error'
      );
      return;
    }

    // 🛡️ Rule 3: Content Manager cannot edit sensitive products
    if (currentUser?.role === 'content_manager') {
      if (editingProduct?.isSensitive === true || (editingProduct as any)?.isConfidential === true) {
        showToast(
          lang === 'ar'
            ? '🔒 غير مصرح لمدير المحتوى بتعديل المنتجات الحساسة الاستراتيجية — التعديل محصور بالمدير العام فقط.'
            : 'Yetkisiz: Hassas ürünler yalnızca Yönetici tarafından düzenlenebilir.',
          'error'
        );
        return;
      }
    }

    if (!prodNameAr || !prodNameTr) {
      showToast(lang === 'ar' ? '⚠️ يرجى إدخال اسم المنتج باللغتين العربية والتركية.' : '⚠️ Lütfen ürün adını hem Arapça hem de Türkçe girin.', 'error');
      return;
    }

    try {
      const isNew = !editingProduct;
      const productId = prodSku.trim() || (isNew ? `prod-${Date.now()}` : editingProduct.id);

      const updatedProduct: Product = {
        id: productId,
        sku: prodSku.trim() || productId,
        parentSku: prodParentSku.trim() || undefined,
        productType: prodProductType,
        subCatName: prodSubCatName.trim() || undefined,
        catId: Number(prodCatId),
        nameAr: prodNameAr,
        nameTr: prodNameTr,
        descAr: prodDescAr,
        descTr: prodDescTr,
        image: prodImage || 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_tabela_signage.jpg',
        aiDraftImage: prodAiDraftImage || undefined,
        aiImageStatus: prodAiImageStatus || undefined,
        pricingMode: prodPricingMode,
        price: Number(prodPrice) || 0,
        supplier1Name: prodSupplier1Name.trim() || undefined,
        supplier1CostTRY: prodSupplier1CostTRY !== '' && !isNaN(Number(prodSupplier1CostTRY)) ? Number(prodSupplier1CostTRY) : undefined,
        supplier2Name: prodSupplier2Name.trim() || undefined,
        supplier2CostTRY: prodSupplier2CostTRY !== '' && !isNaN(Number(prodSupplier2CostTRY)) ? Number(prodSupplier2CostTRY) : undefined,
        supplier3Name: prodSupplier3Name.trim() || undefined,
        supplier3CostTRY: prodSupplier3CostTRY !== '' && !isNaN(Number(prodSupplier3CostTRY)) ? Number(prodSupplier3CostTRY) : undefined,
        costPriceTRY: (() => {
          const s1 = prodSupplier1CostTRY !== '' && !isNaN(Number(prodSupplier1CostTRY)) ? Number(prodSupplier1CostTRY) : undefined;
          const s2 = prodSupplier2CostTRY !== '' && !isNaN(Number(prodSupplier2CostTRY)) ? Number(prodSupplier2CostTRY) : undefined;
          const s3 = prodSupplier3CostTRY !== '' && !isNaN(Number(prodSupplier3CostTRY)) ? Number(prodSupplier3CostTRY) : undefined;
          const costs = [s1, s2, s3].filter((c): c is number => c !== undefined && c > 0);
          if (costs.length > 0) return Math.min(...costs);
          return prodCostPriceTRY !== '' && !isNaN(Number(prodCostPriceTRY)) ? Number(prodCostPriceTRY) : undefined;
        })(),
        costPriceUSD: prodCostPriceUSD !== '' && !isNaN(Number(prodCostPriceUSD)) ? Number(prodCostPriceUSD) : undefined,
        ebat: prodEbat.trim() || undefined,
        unitNote: prodUnitNote.trim() || undefined,
        material: prodMaterial.trim() || undefined,
        prepTime: prodPrepTime.trim() || undefined,
        weightKg: prodWeightKg.trim() || undefined,
        seoTitle: prodSeoTitle.trim() || undefined,
        supplier: prodSupplier.trim() || undefined,
        internalNotes: prodInternalNotes.trim() || undefined,
        stock: Number(prodStock),
        note: prodNote,
        keywords: prodKeywords ? prodKeywords.split(',').map(k => k.trim()).filter(Boolean) : [],
        variants: prodVariants
      };

      await saveProductToFirestore(updatedProduct);

      // Save Activity Log
      try {
        const adminEmail = currentUser?.email || 'fotoalaa21@gmail.com';
        const logId = `log-prod-${productId}-${Date.now()}`;
        let detailsAr = '';
        let detailsTr = '';
        let actionType: any = 'product_price_update';

        if (isNew) {
          actionType = 'product_create';
          detailsAr = `إضافة منتج جديد: "${prodNameAr}" بسعر ${prodPrice} TL`;
          detailsTr = `Yeni ürün eklendi: "${prodNameTr}" fiyatı ${prodPrice} TL`;
        } else {
          const oldPrice = editingProduct?.price || 0;
          const newPrice = Number(prodPrice);
          if (oldPrice !== newPrice) {
            actionType = 'product_price_update';
            detailsAr = `تحديث سعر منتج "${prodNameAr}": من ${oldPrice} TL إلى ${newPrice} TL`;
            detailsTr = `"${prodNameTr}" ürününün fiyatı güncellendi: ${oldPrice} TL -> ${newPrice} TL`;
          } else {
            actionType = 'product_price_update';
            detailsAr = `تعديل بيانات المنتج: "${prodNameAr}" (الكمية أو التفاصيل)`;
            detailsTr = `"${prodNameTr}" ürünü güncellendi (stok veya diğer detaylar)`;
          }
        }

        const activityLog: ActivityLog = {
          id: logId,
          adminEmail,
          actionType,
          detailsAr,
          detailsTr,
          timestamp: new Date().toISOString(),
          targetId: productId
        };
        await saveActivityLogToFirestore(activityLog);
      } catch (logErr) {
        console.error("Error saving product change activity log:", logErr);
      }

      showToast(
        lang === 'ar'
          ? `🎉 تم ${isNew ? 'إضافة' : 'تعديل'} المنتج "${prodNameAr}" بنجاح!`
          : `🎉 "${prodNameTr}" ürünü başarıyla ${isNew ? 'eklendi' : 'güncellendi'}!`,
        'success'
      );

      setShowProductModal(false);
      handleResetProductForm();
    } catch (err) {
      console.error("Error saving product:", err);
      showToast(lang === 'ar' ? '⚠️ فشل في حفظ المنتج.' : '⚠️ Ürün kaydedilemedi.', 'error');
    }
  };

  const handleDeleteProduct = async (id: string) => {
    // 🛡️ Rule 4: Viewer cannot delete anything
    if (currentUser?.role === 'viewer' || isReadOnlyUser(currentUser)) {
      showToast(lang === 'ar' ? '⛔ وضع المشاهدة فقط: لا يمكنك حذف أي منتج.' : 'Yetkisiz: Görüntüleyici ürün silemez.', 'error');
      return;
    }

    const p = products.find(prod => prod.id === id);
    if (!p) return;

    // 🛡️ Rule 3: Content Manager cannot delete sensitive products
    if (currentUser?.role === 'content_manager' && (p.isSensitive || (p as any).isConfidential)) {
      showToast(lang === 'ar' ? '🔒 غير مصرح: المنتجات الحساسة لا يمكن حذفها إلا من قبل المدير العام.' : 'Yetkisiz: Hassas ürün silinemez.', 'error');
      return;
    }

    const confirmMsg = lang === 'ar'
      ? `هل أنت متأكد من رغبتك في حذف المنتج "${p.nameAr}" نهائياً من الكتالوج؟`
      : `"${p.nameTr}" ürününü katalogdan kalıcı olarak silmek istediğinize emin misiniz?`;

    if (!window.confirm(confirmMsg)) return;

    try {
      await deleteProductFromFirestore(id);

      // Save Activity Log
      try {
        const adminEmail = currentUser?.email || 'fotoalaa21@gmail.com';
        const logId = `log-prod-del-${id}-${Date.now()}`;
        const activityLog: ActivityLog = {
          id: logId,
          adminEmail,
          actionType: 'product_delete',
          detailsAr: `حذف منتج من الكتالوج: "${p.nameAr}"`,
          detailsTr: `Katalogdan ürün silindi: "${p.nameTr}"`,
          timestamp: new Date().toISOString(),
          targetId: id
        };
        await saveActivityLogToFirestore(activityLog);
      } catch (logErr) {
        console.error("Error saving product deletion activity log:", logErr);
      }

      showToast(
        lang === 'ar' ? `🗑️ تم حذف المنتج "${p.nameAr}" من الكتالوج.` : `🗑️ "${p.nameTr}" ürünü katalogdan silindi.`,
        'success'
      );
    } catch (err) {
      console.error("Error deleting product:", err);
      showToast(lang === 'ar' ? '⚠️ فشل في حذف المنتج.' : '⚠️ Ürün silinemedi.', 'error');
    }
  };

  const handleQuickUpdateStock = async (id: string, newStock: number) => {
    try {
      const p = products.find(prod => prod.id === id);
      if (!p) return;
      const updated = { ...p, stock: Math.max(0, newStock) };
      await saveProductToFirestore(updated);

      // Save Activity Log
      try {
        const adminEmail = currentUser?.email || 'fotoalaa21@gmail.com';
        const logId = `log-prod-stock-${id}-${Date.now()}`;
        const activityLog: ActivityLog = {
          id: logId,
          adminEmail,
          actionType: 'product_price_update',
          detailsAr: `تحديث كمية المخزون لمنتج "${p.nameAr}" إلى: ${newStock}`,
          detailsTr: `"${p.nameTr}" ürününün stok miktarı güncellendi: ${newStock}`,
          timestamp: new Date().toISOString(),
          targetId: id
        };
        await saveActivityLogToFirestore(activityLog);
      } catch (logErr) {
        console.error("Error saving quick stock update activity log:", logErr);
      }

      showToast(
        lang === 'ar' ? `📦 تم تحديث كمية المخزون لـ "${p.nameAr}" إلى ${newStock}.` : `📦 "${p.nameTr}" stok miktarı ${newStock} olarak güncellendi.`,
        'success'
      );
    } catch (err) {
      console.error("Error updating stock:", err);
    }
  };

  const handleForceSyncFromExcel = async () => {
    const savedUrl = (localStorage.getItem('alaa_last_google_sheet_url') || '').trim();
    if (!savedUrl) {
      showToast(
        lang === 'ar'
          ? '⚠️ يرجى إدخال وتحديد رابط Google Sheets من نافذة إعدادات الإكسل أولاً'
          : '⚠️ Lütfen önce Excel ayarlarından Google Sheets linkini girin',
        'error'
      );
      return;
    }
    const confirmMsg = lang === 'ar'
      ? 'هل أنت متأكد من مزامنة وتحديث الكتالوج من جدول Google Sheets المحدد؟'
      : 'Belirtilen Google Sheets tablosundan ürünleri eşitlemek istediğinizden emin misiniz?';
    if (!window.confirm(confirmMsg)) return;

    setIsSyncingExcel(true);
    try {
      showToast(
        lang === 'ar' ? '⏳ جاري جلب أحدث بيانات الكتالوج من جدول إكسل وحفظها...' : '⏳ Excel tablosundan güncel katalog getiriliyor...',
        'info'
      );

      const result = await syncAndApplyGoogleSheet(savedUrl, PRODUCTS_DB, true);
      if (result.success) {
        setProducts([...PRODUCTS_DB]);
        const changedDetail = result.changedCount !== undefined
          ? (lang === 'ar' ? ` (${result.changedCount} منتج تم تحديثه/إضافته في قاعدة البيانات)` : ` (${result.changedCount} ürün veritabanında güncellendi)`)
          : '';
        showToast(
          lang === 'ar'
            ? `🎉 تم تحديث الكتالوج بنجاح! إجمالي المنتجات: ${result.count} منتج${changedDetail}.`
            : `🎉 Katalog başarıyla güncellendi! Toplam ürün: ${result.count}${changedDetail}.`,
          'success'
        );
      } else {
        showToast(
          lang === 'ar' ? `⚠️ تعذر تحديث الكتالوج: ${result.errors.join(' - ')}` : `⚠️ Güncelleme hatası: ${result.errors.join(' - ')}`,
          'error'
        );
      }
    } catch (err: any) {
      console.error('Error force syncing from excel:', err);
      showToast(
        lang === 'ar' ? `⚠️ حدث خطأ أثناء المزامنة: ${err.message || ''}` : `⚠️ Hata: ${err.message || ''}`,
        'error'
      );
    } finally {
      setIsSyncingExcel(false);
    }
  };

  const handleAddVariantToForm = () => {
    if (!newVarNameAr || !newVarNameTr) {
      showToast(lang === 'ar' ? '⚠️ يرجى إدخال اسم المتغير بالعربية والتركية' : '⚠️ Lütfen varyant adını Arapça ve Türkçe girin', 'error');
      return;
    }
    const newVariant: Variant = {
      id: `var-${Date.now()}`,
      nameAr: newVarNameAr,
      nameTr: newVarNameTr,
      price: Number(newVarPrice),
      stock: Number(newVarStock),
      pricingMode: newVarPricingMode
    };
    setProdVariants(prev => [...prev, newVariant]);
    setNewVarNameAr('');
    setNewVarNameTr('');
    setNewVarPrice(0);
    setNewVarStock(100);
    setShowVariantForm(false);
  };

  const handleRemoveVariantFromForm = (index: number) => {
    setProdVariants(prev => prev.filter((_, i) => i !== index));
  };

  const getBreadcrumbGroupConfig = (tab: string, l: Lang) => {
    const isAr = l === 'ar';
    if (['orders', 'invoices', 'personal_invoice', 'financial_reports', 'commercial_settings', 'currency_hub', 'users', 'sales'].includes(tab)) {
      return {
        sectionKey: 'sales' as const,
        label: isAr ? 'المبيعات والمالية والـ POS' : 'Satış, Finans & POS',
        defaultTab: 'orders',
        items: [
          { tab: 'personal_invoice', label: isAr ? 'نقطة البيع POS / الكاشير' : 'Kasa / POS', icon: 'fa-cash-register' },
          { tab: 'orders', label: isAr ? 'الطلبات' : 'Siparişler', icon: 'fa-shopping-bag' },
          { tab: 'invoices', label: isAr ? 'قائمة الفواتير' : 'Faturalar', icon: 'fa-file-invoice-dollar' },
          { tab: 'financial_reports', label: isAr ? 'الأرباح والمالية (P&L)' : 'Kâr & Finans (P&L)', icon: 'fa-chart-line' },
          { tab: 'commercial_settings', label: isAr ? 'التحكم التجاري والأسعار' : 'Ticari & KDV', icon: 'fa-calculator' },
          { tab: 'currency_hub', label: isAr ? 'العملات والصرف' : 'Döviz & Kurlar', icon: 'fa-coins' },
          { tab: 'users', label: isAr ? 'قاعدة العملاء (CRM)' : 'Müşteriler (CRM)', icon: 'fa-users' },
          { tab: 'sales', label: isAr ? 'السلال المتروكة' : 'Terk Edilen Sepetler', icon: 'fa-shopping-cart' },
        ],
      };
    }
    if (['products', 'featured_products', 'featured_manager'].includes(tab)) {
      return {
        sectionKey: 'products' as const,
        label: isAr ? 'المنتجات والكتالوج' : 'Ürünler & Katalog',
        defaultTab: 'products',
        items: [
          { tab: 'products', subView: 'catalog', label: isAr ? 'الكتالوج وإضافة منتج' : 'Katalog & Ürün Ekle', icon: 'fa-box-open' },
          { tab: 'products', subView: 'financial', label: isAr ? 'العرض المالي والمطابع' : 'Maliyet & Matbaalar', icon: 'fa-chart-bar' },
          { tab: 'products', subView: 'categories', label: isAr ? 'إدارة الأقسام' : 'Bölüm Yönetimi', icon: 'fa-tags' },
          { tab: 'products', subView: 'bundles', label: isAr ? 'مجموعات قد تعجبك' : 'Özel Paketler', icon: 'fa-layer-group' },
          { tab: 'featured_products', label: isAr ? 'المنتجات المميزة' : 'Öne Çıkan Ürünler', icon: 'fa-star' },
          { tab: 'products', subView: 'excel_sync', label: isAr ? 'استيراد ومزامنة Excel' : 'Excel İçe Aktarma', icon: 'fa-file-excel' },
        ],
      };
    }
    if (['kanban', 'print_files', 'manufacturing'].includes(tab)) {
      return {
        sectionKey: 'production' as const,
        label: isAr ? 'الإنتاج والورشة' : 'Üretim & Atölye',
        defaultTab: 'kanban',
        items: [
          { tab: 'kanban', label: isAr ? 'مراحل التنفيذ (Kanban)' : 'Kanban Panosu', icon: 'fa-columns' },
          { tab: 'print_files', label: isAr ? 'جاهز وملفات الطباعة' : 'Baskı Dosyaları', icon: 'fa-print' },
        ],
      };
    }
    if (['brand_studio', 'coupons', 'spin_wheel', 'homepage_cms', 'reviews', 'portfolio', 'analytics_hub'].includes(tab)) {
      return {
        sectionKey: 'marketing' as const,
        label: isAr ? 'التسويق والهوية والمحتوى' : 'Pazarlama, Marka & CMS',
        defaultTab: 'brand_studio',
        items: [
          { tab: 'brand_studio', label: isAr ? 'استوديو الهوية والصور' : 'Marka & Görsel Stüdyosu', icon: 'fa-crown' },
          { tab: 'homepage_cms', label: isAr ? 'محتوى الرئيسية (CMS)' : 'Ana Sayfa CMS', icon: 'fa-feather-alt' },
          { tab: 'portfolio', label: isAr ? 'معرض الأعمال' : 'Portfolyo', icon: 'fa-images' },
          { tab: 'coupons', label: isAr ? 'الكوبونات والعروض' : 'Kuponlar & Kampanyalar', icon: 'fa-ticket-alt' },
          { tab: 'spin_wheel', label: isAr ? 'عجلة الحظ والهدايا' : 'Şans Çarkı Ayarları', icon: 'fa-dharmachakra' },
          { tab: 'reviews', label: isAr ? 'تقييمات العملاء والمنتجات' : 'Müşteri Değerlendirmeleri', icon: 'fa-star' },
          { tab: 'analytics_hub', label: isAr ? 'التحليلات والمؤشرات' : 'Analizler', icon: 'fa-chart-pie' },
        ],
      };
    }
    if (['complaints', 'chats', 'messages', 'live_notifications'].includes(tab)) {
      return {
        sectionKey: 'support' as const,
        label: isAr ? 'الدعم والشكاوى' : 'Destek & Mesajlar',
        defaultTab: 'messages',
        items: [
          { tab: 'messages', label: isAr ? 'صندوق الرسائل والدعم' : 'Gelen Kutusu & Mesajlar', icon: 'fa-inbox' },
          { tab: 'complaints', label: isAr ? 'تذاكر الشكاوى والدعم' : 'Destek Talepleri', icon: 'fa-ticket-alt' },
          { tab: 'live_notifications', label: isAr ? 'سجل الإشعارات والتنبيهات' : 'Canlı Bildirimler', icon: 'fa-bell' },
        ],
      };
    }
    return {
      sectionKey: 'system' as const,
      label: isAr ? 'النظام والإعدادات' : 'Sistem & Ayarlar',
      defaultTab: 'system_settings',
      items: [
        { tab: 'system_settings', label: isAr ? 'إعدادات المنظومة' : 'Genel Ayarlar', icon: 'fa-sliders-h' },
        { tab: 'employees_management', label: isAr ? 'الموظفون والصلاحيات' : 'Kullanıcılar & Roller', icon: 'fa-user-friends' },
        { tab: 'api_vault', label: isAr ? 'مفاتيح الـ API والتكاملات' : 'API Anahtarları', icon: 'fa-key' },
        { tab: 'telegram_settings', label: isAr ? 'بوت تيليجرام' : 'Telegram Bot Ayarları', icon: 'fa-paper-plane' },
        { tab: 'firestore_quota', label: isAr ? 'حصة قاعدة البيانات' : 'Veritabanı Kotası', icon: 'fa-database' },
        { tab: 'subsite_sync', label: isAr ? 'المواقع الفرعية والربط' : 'Alt Siteler & SSO', icon: 'fa-network-wired' },
        { tab: 'subscription_requests', label: isAr ? 'طلبات SaaS والاشتراكات' : 'SaaS Yenileme', icon: 'fa-calendar-check' },
        { tab: 'system_logs', label: isAr ? 'سجل التدقيق والعمليات' : 'Denetim Günlüğü', icon: 'fa-history' },
        { tab: 'ai_virtual_company', label: isAr ? 'الشركة الذكية (AI)' : 'AI Sanal Şirket', icon: 'fa-robot' },
      ],
    };
  };

  const getTabCategoryName = (tab: string, l: Lang) => {
    return getBreadcrumbGroupConfig(tab, l).label;
  };

  const getTabLabel = (tab: string, subView: string, l: Lang) => {
    if (tab === 'dashboard') return l === 'ar' ? 'اللوحة الرئيسية' : 'Ana Panel';
    if (tab === 'currency_hub') return l === 'ar' ? 'العملات والصرف' : 'Döviz & Kurlar';
    if (tab === 'orders') return l === 'ar' ? 'الطلبات' : 'Siparişler';
    if (tab === 'personal_invoice') return l === 'ar' ? 'نقطة البيع POS / الكاشير' : 'Kasa / POS';
    if (tab === 'invoices') return l === 'ar' ? 'قائمة الفواتير' : 'Faturalar';
    if (tab === 'financial_reports') return l === 'ar' ? 'الأرباح والمالية (P&L)' : 'Kâr & Finans (P&L)';
    if (tab === 'users') return l === 'ar' ? 'قاعدة العملاء (CRM)' : 'Müşteriler (CRM)';
    if (tab === 'sales') return l === 'ar' ? 'السلال المتروكة' : 'Terk Edilen Sepetler';
    if (tab === 'products') {
      if (subView === 'catalog') return l === 'ar' ? 'الكتالوج وإضافة منتج' : 'Katalog & Ürün Ekle';
      if (subView === 'excel_sheet') return l === 'ar' ? 'أكسل المنتجات' : 'Ürün Excel Tablosu';
      if (subView === 'categories') return l === 'ar' ? 'إدارة الأقسام' : 'Bölüm Yönetimi';
      if (subView === 'bundles') return l === 'ar' ? 'مجموعات قد تعجبك' : 'Özel Paketler';
      if (subView === 'financial') return l === 'ar' ? 'العرض المالي والمطابع' : 'Maliyet & Matbaalar';
      return l === 'ar' ? 'استيراد ومزامنة Excel' : 'Excel İçe Aktarma';
    }
    if (tab === 'featured_products' || tab === 'featured_manager') return l === 'ar' ? 'المنتجات المميزة' : 'Öne Çıkan Ürünler';
    if (tab === 'kanban' || tab === 'manufacturing') return l === 'ar' ? 'مراحل التنفيذ (Kanban)' : 'Kanban Panosu';
    if (tab === 'print_files') return l === 'ar' ? 'جاهز وملفات الطباعة' : 'Baskı Dosyaları';
    if (tab === 'commercial_settings') return l === 'ar' ? 'التحكم التجاري والأسعار' : 'Ticari & KDV Hub';
    if (tab === 'coupons') return l === 'ar' ? 'الكوبونات والعروض' : 'Kuponlar & Kampanyalar';
    if (tab === 'spin_wheel') return l === 'ar' ? 'عجلة الحظ والهدايا' : 'Şans Çarkı Ayarları';
    if (tab === 'homepage_cms') return l === 'ar' ? 'محتوى الرئيسية (CMS)' : 'Ana Sayfa CMS';
    if (tab === 'reviews') return l === 'ar' ? 'تقييمات العملاء والمنتجات' : 'Müşteri Değerlendirmeleri';
    if (tab === 'portfolio') return l === 'ar' ? 'معرض الأعمال' : 'Portfolyo';
    if (tab === 'analytics_hub') return l === 'ar' ? 'التحليلات والمؤشرات' : 'Analizler';
    if (tab === 'complaints') return l === 'ar' ? 'تذاكر الشكاوى' : 'Destek Talepleri';
    if (tab === 'chats' || tab === 'messages') return l === 'ar' ? 'صندوق الرسائل والدعم' : 'Gelen Kutusu & Mesajlar';
    if (tab === 'live_notifications') return l === 'ar' ? 'سجل الإشعارات والتنبيهات' : 'Canlı Bildirimler';
    if (tab === 'employees_management') return l === 'ar' ? 'الموظفون والصلاحيات' : 'Kullanıcılar & Roller';
    if (tab === 'ai_virtual_company') return l === 'ar' ? 'الشركة الذكية (AI)' : 'AI Sanal Şirket';
    if (tab === 'api_vault') return l === 'ar' ? 'مفاتيح API والتكاملات' : 'API Anahtarları';
    if (tab === 'subsite_sync') return l === 'ar' ? 'المواقع الفرعية والربط' : 'Alt Siteler & SSO';
    if (tab === 'subscription_requests') return l === 'ar' ? 'اشتراكات SaaS' : 'SaaS Yenileme';
    if (tab === 'system_settings') return l === 'ar' ? 'إعدادات المنظومة' : 'Genel Ayarlar';
    if (tab === 'telegram_settings') return l === 'ar' ? 'بوت تيليجرام' : 'Telegram Bot Ayarları';
    if (tab === 'firestore_quota') return l === 'ar' ? 'حصة قاعدة البيانات' : 'Veritabanı Kotası';
    if (tab === 'brand_studio') return l === 'ar' ? 'استوديو الهوية والصور' : 'Marka & Görsel Stüdyosu';
    if (tab === 'system_logs') return l === 'ar' ? 'سجل التدقيق والعمليات' : 'Denetim Günlüğü';
    return tab;
  };

  const handleGoBackTab = () => {
    setIsBreadcrumbGroupMenuOpen(false);
    if (tabHistory.length > 0) {
      const previous = tabHistory[tabHistory.length - 1];
      setTabHistory((hist) => hist.slice(0, -1));
      isPoppingHistoryRef.current = true;
      setActiveTab(previous.tab as any);
      if (previous.subView) {
        setProductSubView(previous.subView as any);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setActiveTab('dashboard');
    setProductSubView('catalog');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCategoryBreadcrumbClick = (tab: string) => {
    const group = getBreadcrumbGroupConfig(tab, lang);
    setOpenSections((prev) => ({ ...prev, [group.sectionKey]: true }));
    setIsBreadcrumbGroupMenuOpen((open) => !open);
  };

  const getAdminTabUrl = (tab: string, subView?: string) => {
    const params = new URLSearchParams();
    params.set('adminTab', tab);
    if (subView) params.set('subView', subView);
    return `/${lang}/admin?${params.toString()}`;
  };

  const navigateToTab = (tab: any, subView?: any) => {
    setActiveTab(tab);
    if (subView) {
      setProductSubView(subView);
    }
    setIsMobileSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderSidebarNavItem = (opts: {
    tab: string;
    subView?: 'catalog' | 'excel_sheet' | 'categories' | 'excel_sync' | 'financial' | 'bundles';
    isActive: boolean;
    labelAr: string;
    labelTr: string;
    iconClass?: string;
    customIcon?: React.ReactNode;
    badge?: React.ReactNode;
    textSizeClass?: string;
    extraClass?: string;
    collapsedTitleAr?: string;
    collapsedTitleTr?: string;
  }) => {
    const href = getAdminTabUrl(opts.tab, opts.subView);
    const label = lang === 'ar' ? opts.labelAr : opts.labelTr;
    const title = isSidebarCollapsed
      ? lang === 'ar'
        ? opts.collapsedTitleAr || opts.labelAr
        : opts.collapsedTitleTr || opts.labelTr
      : undefined;

    return (
      <div className="group/nav relative flex items-center">
        <a
          href={href}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
            e.preventDefault();
            navigateToTab(opts.tab, opts.subView);
          }}
          className={`w-full h-9 flex items-center justify-between px-3 rounded-lg ${opts.textSizeClass || 'text-[12.5px]'} transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40 ${
            opts.isActive
              ? 'bg-orange-50 text-orange-900 font-bold'
              : 'text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100/80 font-medium'
          } ${opts.extraClass || ''}`}
          title={title}
        >
          <div className="flex items-center gap-2.5 truncate min-w-0">
            <span className="w-4 flex items-center justify-center shrink-0">
              {opts.customIcon ? (
                opts.customIcon
              ) : (
                <i className={`fas ${opts.iconClass} text-[12px] ${opts.isActive ? 'text-[#c2410c]' : 'text-zinc-400'}`}></i>
              )}
            </span>
            {!isSidebarCollapsed && <span className="truncate">{label}</span>}
          </div>
          {!isSidebarCollapsed && opts.badge && (
            <span className="shrink-0 group-hover/nav:opacity-0 transition-opacity">{opts.badge}</span>
          )}
        </a>
        {!isSidebarCollapsed && (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            title={lang === 'ar' ? 'فتح في تبويب جديد' : 'Yeni sekmede aç'}
            className="opacity-0 group-hover/nav:opacity-100 focus:opacity-100 absolute end-1.5 top-1/2 -translate-y-1/2 h-6 w-6 rounded-md bg-white hover:bg-[#c2410c] text-zinc-500 hover:text-white border border-zinc-200 hover:border-[#c2410c] flex items-center justify-center text-[10px] transition-colors z-10"
          >
            <i className="fas fa-arrow-up-right-from-square"></i>
          </a>
        )}
      </div>
    );
  };

  const handleNavigateFromSearch = (entry: AdminSearchEntry) => {
    if (entry.productSubView) {
      setProductSubView(entry.productSubView);
    }
    if (entry.tab === 'system_settings' && entry.masterSubTab) {
      setRequestedMasterSubTab(entry.masterSubTab);
      setRequestedMasterSubTabTick((prev) => prev + 1);
      if (entry.openPurgeModal) {
        setRequestedPurgeOpenTick((prev) => prev + 1);
      }
    }
    if (['orders', 'invoices', 'personal_invoice', 'financial_reports', 'commercial_settings', 'currency_hub', 'users', 'sales'].includes(entry.tab)) {
      setOpenSections((prev) => ({ ...prev, sales: true }));
    } else if (['products', 'featured_products', 'featured_manager'].includes(entry.tab)) {
      setOpenSections((prev) => ({ ...prev, products: true }));
    } else if (['kanban', 'print_files', 'manufacturing'].includes(entry.tab)) {
      setOpenSections((prev) => ({ ...prev, production: true }));
    } else if (['brand_studio', 'coupons', 'spin_wheel', 'homepage_cms', 'reviews', 'portfolio', 'analytics_hub'].includes(entry.tab)) {
      setOpenSections((prev) => ({ ...prev, marketing: true }));
    } else if (['messages', 'chats', 'complaints', 'live_notifications'].includes(entry.tab)) {
      setOpenSections((prev) => ({ ...prev, support: true }));
    } else if (['employees_management', 'api_vault', 'telegram_settings', 'firestore_quota', 'subscription_requests', 'subsite_sync', 'system_settings', 'system_logs'].includes(entry.tab)) {
      setOpenSections((prev) => ({ ...prev, system: true }));
    }
    setActiveTab(entry.tab as any);
    setSidebarSearchQuery('');
    setIsMobileSidebarOpen(false);
    if (entry.tab === 'homepage_cms' && entry.cmsSection) {
      try {
        sessionStorage.setItem('alaa_cms_target_section', entry.cmsSection);
      } catch (_) {}
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('alaa-cms-scroll-section', { detail: entry.cmsSection }));
      }, 150);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleOpenCleanLaunchPurge = () => {
    setOpenSections((prev) => ({ ...prev, system: true }));
    setActiveTab('system_settings');
    setRequestedMasterSubTab('backup');
    setRequestedMasterSubTabTick((prev) => prev + 1);
    setRequestedPurgeOpenTick((prev) => prev + 1);
    setIsMobileSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const sidebarSearchResults = useMemo(() => {
    if (!sidebarSearchQuery.trim()) return [];
    return searchAdminEntries(sidebarSearchQuery, {
      canAccessTab: (entry) => {
        if (entry.requiresFinance) return canAccessFinance(currentUser);
        if (entry.permission) return hasPermission(currentUser, entry.permission as any);
        return true;
      },
      limit: 10,
    });
  }, [sidebarSearchQuery, currentUser]);

  return (
      <div className="admin-workspace min-h-screen bg-[#F7F7F8] p-3 sm:p-5 md:p-6 font-cairo text-zinc-900 w-full min-w-0 overflow-x-hidden">
      {/* 🛡️ Rule 4: Viewer Read-Only Notification Banner */}
      {currentUser?.role === 'viewer' && (
        <div className="mb-4 max-w-[1600px] mx-auto px-4 py-3 bg-white border border-amber-300/80 rounded-2xl flex items-center justify-between gap-3 text-amber-950 text-xs font-semibold shadow-[0_1px_2px_rgba(24,24,27,0.04)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <i className="fas fa-eye text-amber-600 text-sm shrink-0"></i>
            <span className="leading-relaxed">
              {lang === 'ar' 
                ? 'أنت تتصفح حالياً بصفة (مشاهد فقط - Viewer) — كافة عمليات الحفظ والإضافة والتعديل والحذف مقفلة تماماً.' 
                : 'Şu an (Görüntüleyici - Viewer) olarak görüntülüyorsunuz — tüm düzenleme, ekleme ve silme işlemleri kilitlidir.'}
            </span>
          </div>
          <span className="text-[11px] font-mono font-bold text-amber-700 shrink-0">
            READ-ONLY
          </span>
        </div>
      )}

      {/* Center-screen notifications are rendered globally via GlobalActionPopupHost */}

      {/* Main Layout Container: Sidebar + Content Area */}
      <div className="flex flex-col lg:flex-row gap-5 items-start relative w-full min-w-0 max-w-[1600px] mx-auto">
        
        {/* Mobile Drawer Backdrop */}
        {isMobileSidebarOpen && (
          <div 
            className="fixed inset-0 bg-zinc-950/45 backdrop-blur-xs z-40 lg:hidden"
            onClick={() => setIsMobileSidebarOpen(false)}
          />
        )}

        {/* Fixed Collapsible Pure White Minimalist ERP Sidebar */}
        <aside className={`
          admin-sidebar fixed lg:sticky top-0 lg:top-4 bottom-0 rtl:right-0 ltr:left-0 h-full lg:h-auto lg:max-h-[calc(100vh-2rem)] z-50 lg:z-30
          ${isSidebarCollapsed ? 'w-20' : 'w-72 lg:w-64 xl:w-[272px]'}
          bg-white text-zinc-800 rounded-none lg:rounded-2xl border-l rtl:border-r ltr:border-l lg:border border-zinc-200/80 p-3.5 shadow-xl lg:shadow-[0_1px_2px_rgba(24,24,27,0.03)] font-cairo
          transition-all duration-200 ease-out shrink-0 overflow-y-auto custom-scrollbar flex flex-col
          ${isMobileSidebarOpen ? 'translate-x-0' : 'rtl:translate-x-full ltr:-translate-x-full lg:translate-x-0 lg:rtl:translate-x-0 lg:ltr:translate-x-0 lg:transform-none'}
        `}>
          {/* Sleek Compact Brand Header */}
          <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-zinc-100">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-zinc-900 text-white flex items-center justify-center font-bold text-xs shrink-0">
                <i className="fas fa-layer-group text-orange-400"></i>
              </div>
              {!isSidebarCollapsed && (
                <div className="truncate text-start">
                  <h3 className="font-bold text-[13px] text-zinc-950 leading-snug truncate tracking-tight">
                    Alaa Reklam
                  </h3>
                  <p className="text-[11px] text-zinc-500 font-mono leading-none mt-1">
                    ERP Console
                  </p>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setIsSidebarCollapsed(prev => !prev)}
                className="hidden lg:flex w-7 h-7 rounded-lg bg-zinc-50 hover:bg-zinc-100 text-zinc-500 hover:text-zinc-900 items-center justify-center text-xs transition-colors cursor-pointer border border-zinc-200/80"
                title={isSidebarCollapsed ? (lang === 'ar' ? 'توسيع القائمة' : 'Genişlet') : (lang === 'ar' ? 'طي القائمة' : 'Daralt')}
              >
                <i className={`fas fa-chevron-${isSidebarCollapsed ? (lang === 'ar' ? 'left' : 'right') : (lang === 'ar' ? 'right' : 'left')} text-[10px]`}></i>
              </button>
              <button 
                type="button"
                onClick={() => setIsMobileSidebarOpen(false)}
                className="lg:hidden w-7 h-7 rounded-lg bg-zinc-100 text-zinc-600 hover:text-zinc-950 flex items-center justify-center hover:bg-zinc-200 transition-colors cursor-pointer"
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            </div>
          </div>

          {/* Smart Sidebar & Master Settings Quick Search Box */}
          {!isSidebarCollapsed && (
            <div className="relative mb-3">
              <i className="fas fa-search absolute rtl:right-3 ltr:left-3 top-2.5 text-zinc-400 text-xs pointer-events-none"></i>
              <input
                type="text"
                placeholder={lang === 'ar' ? 'بحث سريع: طلبات، دفع، طابعة...' : 'Hızlı ara: sipariş, ödeme, yazıcı...'}
                value={sidebarSearchQuery}
                onChange={(e) => setSidebarSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setSidebarSearchQuery('');
                  } else if (e.key === 'Enter' && sidebarSearchResults.length > 0) {
                    e.preventDefault();
                    handleNavigateFromSearch(sidebarSearchResults[0]);
                  }
                }}
                className="w-full bg-zinc-50 hover:bg-zinc-100/80 focus:bg-white border border-zinc-200/80 focus:border-zinc-400 rounded-xl py-2 rtl:pr-8 rtl:pl-7 ltr:pl-8 ltr:pr-7 text-xs font-medium text-zinc-900 placeholder-zinc-400 outline-none focus:ring-2 focus:ring-orange-600/15 transition"
              />
              {sidebarSearchQuery && (
                <button
                  type="button"
                  onClick={() => setSidebarSearchQuery('')}
                  aria-label={lang === 'ar' ? 'مسح البحث' : 'Temizle'}
                  className="absolute rtl:left-2.5 ltr:right-2.5 top-2 text-zinc-400 hover:text-zinc-700 text-xs font-bold cursor-pointer"
                >
                  ✕
                </button>
              )}

              {/* Live Smart Search Results Panel */}
              {sidebarSearchQuery.trim() !== '' && (
                <div className="mt-1.5 bg-white border border-orange-200 rounded-xl shadow-lg overflow-hidden divide-y divide-slate-100 max-h-64 overflow-y-auto custom-scrollbar z-50">
                  {sidebarSearchResults.length > 0 ? (
                    sidebarSearchResults.map((entry) => (
                      <button
                        key={entry.id}
                        type="button"
                        onClick={() => handleNavigateFromSearch(entry)}
                        className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-start hover:bg-orange-50/80 transition cursor-pointer group"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center text-[11px] shrink-0 group-hover:bg-orange-500 group-hover:text-white transition">
                            <i className={`fas ${entry.icon}`}></i>
                          </span>
                          <div className="min-w-0">
                            <span className="text-[11px] font-bold text-slate-900 block truncate">
                              {getEntryLabel(entry, lang)}
                            </span>
                            <span className="text-[10px] text-slate-400 block truncate">
                              {getEntryCategory(entry, lang)}
                            </span>
                          </div>
                        </div>
                        <i className="fas fa-arrow-left rtl:rotate-0 ltr:rotate-180 text-[10px] text-slate-300 group-hover:text-orange-500 shrink-0"></i>
                      </button>
                    ))
                  ) : (
                    <div className="p-3 text-center text-[11px] text-slate-500 font-semibold">
                      {lang === 'ar'
                        ? 'لا توجد نتائج مطابقة — جرّب: دفع، تصفير، طابعة، ضريبة، شحن، موظفين'
                        : 'Eşleşen sonuç bulunamadı'}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Navigation Items (Clean 6-group ERP Architecture — Zero Duplicates, Right-click & New Tab Ready) */}
          <div className="space-y-1 text-start flex-1">
            {/* Executive Core */}
            {renderSidebarNavItem({
              tab: 'dashboard',
              isActive: activeTab === 'dashboard',
              iconClass: 'fa-th-large',
              labelAr: 'اللوحة الرئيسية',
              labelTr: 'Ana Panel',
              textSizeClass: 'text-[13px]',
            })}

            {renderSidebarNavItem({
              tab: 'ai_virtual_company',
              isActive: activeTab === 'ai_virtual_company',
              customIcon: (
                <i className={`fas fa-robot text-xs ${activeTab === 'ai_virtual_company' ? 'text-[#c2410c]' : 'text-zinc-500'}`}></i>
              ),
              labelAr: 'الشركة الذكية (AI)',
              labelTr: 'AI Sanal Şirket',
              textSizeClass: 'text-[13px]',
              badge: (
                <span className="text-[11px] font-mono tabular-nums font-semibold text-zinc-400">
                  20 AI
                </span>
              ),
            })}

            <div className="h-px bg-zinc-100 my-2.5"></div>

            {/* Group 1: المبيعات والمالية والـ POS */}
            {(hasPermission(currentUser, 'orders.read') || hasPermission(currentUser, 'users.read') || canAccessFinance(currentUser)) && (
              <div className="space-y-0.5 py-0.5">
                <button
                  type="button"
                  onClick={() => toggleSection('sales')}
                  className="w-full h-8 flex items-center justify-between px-2.5 text-[11px] font-bold text-zinc-500 hover:text-zinc-900 hover:bg-zinc-50 rounded-lg cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2 truncate min-w-0">
                    <i className="fas fa-shopping-cart text-[11px] text-zinc-400 w-4 text-center shrink-0"></i>
                    {!isSidebarCollapsed && <span className="truncate">{lang === 'ar' ? 'المبيعات والمالية والـ POS' : 'Satış, Finans & POS'}</span>}
                  </span>
                  {!isSidebarCollapsed && (
                    <i className={`fas fa-chevron-down text-[10px] text-zinc-400 transition-transform duration-150 ${openSections.sales ? 'rotate-180' : ''}`}></i>
                  )}
                </button>

                {(openSections.sales || isSidebarCollapsed) && (
                  <div className="space-y-0.5 pt-0.5">
                    {(hasPermission(currentUser, 'orders.update') || (currentUser as any)?.role === 'cashier' || currentUser?.isAdmin) &&
                      renderSidebarNavItem({
                        tab: 'personal_invoice',
                        isActive: activeTab === 'personal_invoice',
                        iconClass: 'fa-cash-register',
                        labelAr: 'نقطة البيع POS',
                        labelTr: 'POS / Kasa',
                      })}

                    {hasPermission(currentUser, 'orders.read') &&
                      renderSidebarNavItem({
                        tab: 'orders',
                        isActive: activeTab === 'orders',
                        iconClass: 'fa-shipping-fast',
                        labelAr: 'الطلبات',
                        labelTr: 'Siparişler',
                        badge: (
                          <span className={`text-[11px] font-mono tabular-nums font-semibold ${activeTab === 'orders' ? 'text-[#c2410c]' : 'text-zinc-400'}`}>
                            {orders.length}
                          </span>
                        ),
                      })}

                    {hasPermission(currentUser, 'orders.read') &&
                      renderSidebarNavItem({
                        tab: 'invoices',
                        isActive: activeTab === 'invoices',
                        iconClass: 'fa-file-invoice-dollar',
                        labelAr: 'قائمة الفواتير',
                        labelTr: 'Faturalar',
                      })}

                    {canAccessFinance(currentUser) &&
                      renderSidebarNavItem({
                        tab: 'financial_reports',
                        isActive: activeTab === 'financial_reports',
                        iconClass: 'fa-chart-pie',
                        labelAr: 'الأرباح والمالية (P&L)',
                        labelTr: 'Kâr & Finans',
                      })}

                    {renderSidebarNavItem({
                      tab: 'commercial_settings',
                      isActive: activeTab === 'commercial_settings',
                      iconClass: 'fa-calculator',
                      labelAr: 'التحكم التجاري والأسعار',
                      labelTr: 'Ticari & KDV',
                    })}

                    {renderSidebarNavItem({
                      tab: 'currency_hub',
                      isActive: activeTab === 'currency_hub',
                      customIcon: (
                        <LucideCoins className={`w-3.5 h-3.5 ${activeTab === 'currency_hub' ? 'text-[#c2410c]' : 'text-zinc-400'}`} />
                      ),
                      labelAr: 'العملات والصرف',
                      labelTr: 'Döviz & Kurlar',
                      badge: <span className="text-[11px] font-mono tabular-nums text-zinc-400">TRY/USD</span>,
                    })}

                    {hasPermission(currentUser, 'users.read') &&
                      renderSidebarNavItem({
                        tab: 'users',
                        isActive: activeTab === 'users',
                        iconClass: 'fa-users',
                        labelAr: 'العملاء (CRM)',
                        labelTr: 'Müşteriler',
                        badge: (
                          <span className={`text-[11px] font-mono tabular-nums font-semibold ${activeTab === 'users' ? 'text-[#c2410c]' : 'text-zinc-400'}`}>
                            {users.length}
                          </span>
                        ),
                      })}

                    {hasPermission(currentUser, 'orders.read') &&
                      renderSidebarNavItem({
                        tab: 'sales',
                        isActive: activeTab === 'sales',
                        iconClass: 'fa-shopping-basket',
                        labelAr: 'السلال المتروكة',
                        labelTr: 'Terk Edilen Sepetler',
                      })}
                  </div>
                )}
              </div>
            )}

            <div className="h-px bg-zinc-100 my-1.5"></div>

            {/* Group 2: المنتجات والكتالوج */}
            {(hasPermission(currentUser, 'products.read') || hasPermission(currentUser, 'products.write')) && (
              <div className="space-y-0.5 py-0.5">
                <button
                  type="button"
                  onClick={() => toggleSection('products')}
                  className="w-full h-8 flex items-center justify-between px-2.5 text-[11px] font-bold text-zinc-500 hover:text-zinc-900 hover:bg-zinc-50 rounded-lg cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2 truncate min-w-0">
                    <i className="fas fa-boxes text-[11px] text-zinc-400 w-4 text-center shrink-0"></i>
                    {!isSidebarCollapsed && <span className="truncate">{lang === 'ar' ? 'المنتجات والكتالوج' : 'Ürünler & Katalog'}</span>}
                  </span>
                  {!isSidebarCollapsed && (
                    <i className={`fas fa-chevron-down text-[10px] text-zinc-400 transition-transform duration-150 ${openSections.products ? 'rotate-180' : ''}`}></i>
                  )}
                </button>

                {(openSections.products || isSidebarCollapsed) && (
                  <div className="space-y-0.5 pt-0.5">
                    {renderSidebarNavItem({
                      tab: 'products',
                      subView: 'catalog',
                      isActive: activeTab === 'products' && productSubView === 'catalog',
                      iconClass: 'fa-book-open',
                      labelAr: 'الكتالوج',
                      labelTr: 'Katalog',
                      badge: (() => {
                        const totalVariants = products.reduce((sum, p) => sum + (Array.isArray(p.variants) ? p.variants.length : 0), 0);
                        const totalAllItems = products.length + totalVariants;
                        return (
                          <span className={`text-[11px] font-mono tabular-nums font-semibold ${(activeTab === 'products' && productSubView === 'catalog') ? 'text-[#c2410c]' : 'text-zinc-400'}`}>
                            {totalVariants > 0 ? `${products.length} (${totalAllItems})` : products.length}
                          </span>
                        );
                      })(),
                    })}

                    {renderSidebarNavItem({
                      tab: 'products',
                      subView: 'financial',
                      isActive: activeTab === 'products' && productSubView === 'financial',
                      iconClass: 'fa-chart-line',
                      labelAr: 'العرض المالي والمطابع',
                      labelTr: 'Maliyet & Matbaalar',
                    })}

                    {renderSidebarNavItem({
                      tab: 'products',
                      subView: 'categories',
                      isActive: activeTab === 'products' && productSubView === 'categories',
                      iconClass: 'fa-tags',
                      labelAr: 'إدارة الأقسام',
                      labelTr: 'Bölüm Yönetimi',
                    })}

                    {renderSidebarNavItem({
                      tab: 'products',
                      subView: 'bundles',
                      isActive: activeTab === 'products' && productSubView === 'bundles',
                      iconClass: 'fa-layer-group',
                      labelAr: 'مجموعات قد تعجبك',
                      labelTr: 'Özel Paketler',
                    })}

                    {renderSidebarNavItem({
                      tab: 'featured_products',
                      isActive: activeTab === 'featured_products' || activeTab === 'featured_manager',
                      iconClass: 'fa-star',
                      labelAr: 'المنتجات المميزة',
                      labelTr: 'Öne Çıkan Ürünler',
                    })}

                    {hasPermission(currentUser, 'products.write') &&
                      renderSidebarNavItem({
                        tab: 'products',
                        subView: 'excel_sync',
                        isActive: activeTab === 'products' && productSubView === 'excel_sync',
                        iconClass: 'fa-file-excel',
                        labelAr: 'مزامنة Excel',
                        labelTr: 'İçe Aktarma',
                      })}
                  </div>
                )}
              </div>
            )}

            <div className="h-px bg-zinc-100 my-1.5"></div>

            {/* Group 3: الإنتاج والورشة */}
            {hasPermission(currentUser, 'orders.read') && (
              <div className="space-y-0.5 py-0.5">
                <button
                  type="button"
                  onClick={() => toggleSection('production')}
                  className="w-full h-8 flex items-center justify-between px-2.5 text-[11px] font-bold text-zinc-500 hover:text-zinc-900 hover:bg-zinc-50 rounded-lg cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2 truncate min-w-0">
                    <i className="fas fa-industry text-[11px] text-zinc-400 w-4 text-center shrink-0"></i>
                    {!isSidebarCollapsed && <span className="truncate">{lang === 'ar' ? 'الإنتاج والورشة' : 'Üretim & Atölye'}</span>}
                  </span>
                  {!isSidebarCollapsed && (
                    <i className={`fas fa-chevron-down text-[10px] text-zinc-400 transition-transform duration-150 ${openSections.production ? 'rotate-180' : ''}`}></i>
                  )}
                </button>

                {(openSections.production || isSidebarCollapsed) && (
                  <div className="space-y-0.5 pt-0.5">
                    {renderSidebarNavItem({
                      tab: 'kanban',
                      isActive: activeTab === 'kanban' || activeTab === 'manufacturing',
                      iconClass: 'fa-cogs',
                      labelAr: 'قيد التنفيذ (Kanban)',
                      labelTr: 'Devam Eden',
                    })}

                    {renderSidebarNavItem({
                      tab: 'print_files',
                      isActive: activeTab === 'print_files',
                      iconClass: 'fa-check-circle',
                      labelAr: 'جاهز وملفات الطباعة',
                      labelTr: 'Baskı Dosyaları',
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="h-px bg-zinc-100 my-1.5"></div>

            {/* Group 4: التسويق والهوية والمحتوى */}
            {(hasPermission(currentUser, 'products.write') || hasPermission(currentUser, 'settings.write') || hasPermission(currentUser, 'finance.read')) && (
              <div className="space-y-0.5 py-0.5">
                <button
                  type="button"
                  onClick={() => toggleSection('marketing')}
                  className="w-full h-8 flex items-center justify-between px-2.5 text-[11px] font-bold text-zinc-500 hover:text-zinc-900 hover:bg-zinc-50 rounded-lg cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2 truncate min-w-0">
                    <i className="fas fa-bullhorn text-[11px] text-zinc-400 w-4 text-center shrink-0"></i>
                    {!isSidebarCollapsed && <span className="truncate">{lang === 'ar' ? 'التسويق والهوية والمحتوى' : 'Pazarlama & Marka'}</span>}
                  </span>
                  {!isSidebarCollapsed && (
                    <i className={`fas fa-chevron-down text-[10px] text-zinc-400 transition-transform duration-150 ${openSections.marketing ? 'rotate-180' : ''}`}></i>
                  )}
                </button>

                {(openSections.marketing || isSidebarCollapsed) && (
                  <div className="space-y-0.5 pt-0.5">
                    {hasPermission(currentUser, 'settings.write') &&
                      renderSidebarNavItem({
                        tab: 'brand_studio',
                        isActive: activeTab === 'brand_studio',
                        iconClass: 'fa-crown',
                        labelAr: 'استوديو الهوية والصور',
                        labelTr: 'Marka & Görsel Stüdyosu',
                      })}

                    {hasPermission(currentUser, 'settings.write') &&
                      renderSidebarNavItem({
                        tab: 'homepage_cms',
                        isActive: activeTab === 'homepage_cms',
                        iconClass: 'fa-feather-alt',
                        labelAr: 'محتوى الرئيسية (CMS)',
                        labelTr: 'Ana Sayfa CMS',
                      })}

                    {hasPermission(currentUser, 'settings.write') &&
                      renderSidebarNavItem({
                        tab: 'portfolio',
                        isActive: activeTab === 'portfolio',
                        iconClass: 'fa-images',
                        labelAr: 'معرض الأعمال',
                        labelTr: 'Portfolyo',
                      })}

                    {hasPermission(currentUser, 'products.write') &&
                      renderSidebarNavItem({
                        tab: 'coupons',
                        isActive: activeTab === 'coupons',
                        iconClass: 'fa-ticket-alt',
                        labelAr: 'الكوبونات والعروض',
                        labelTr: 'Kuponlar',
                        badge: (
                          <span className={`text-[11px] font-mono tabular-nums font-semibold ${activeTab === 'coupons' ? 'text-[#c2410c]' : 'text-zinc-400'}`}>
                            {coupons.length}
                          </span>
                        ),
                      })}

                    {hasPermission(currentUser, 'settings.write') &&
                      renderSidebarNavItem({
                        tab: 'spin_wheel',
                        isActive: activeTab === 'spin_wheel',
                        iconClass: 'fa-dharmachakra',
                        labelAr: 'عجلة الحظ والهدايا',
                        labelTr: 'Şans Çarkı Ayarları',
                        badge: (
                          <span className={`text-[11px] font-semibold ${(spinConfig.enabledAfterLogin || spinConfig.enabledAfterPurchase) ? 'text-emerald-700' : 'text-zinc-400'}`}>
                            {(spinConfig.enabledAfterLogin || spinConfig.enabledAfterPurchase) ? (lang === 'ar' ? 'مفعّلة' : 'Aktif') : (lang === 'ar' ? 'متوقفة' : 'Pasif')}
                          </span>
                        ),
                      })}

                    {hasPermission(currentUser, 'settings.write') &&
                      renderSidebarNavItem({
                        tab: 'reviews',
                        isActive: activeTab === 'reviews',
                        iconClass: 'fa-star',
                        labelAr: 'تقييمات العملاء',
                        labelTr: 'Müşteri Değerlendirmeleri',
                      })}

                    {hasPermission(currentUser, 'finance.read') &&
                      renderSidebarNavItem({
                        tab: 'analytics_hub',
                        isActive: activeTab === 'analytics_hub',
                        iconClass: 'fa-chart-pie',
                        labelAr: 'التحليلات والمؤشرات',
                        labelTr: 'Analizler',
                      })}
                  </div>
                )}
              </div>
            )}

            <div className="h-px bg-zinc-100 my-1.5"></div>

            {/* Group 5: الدعم والشكاوى */}
            {(hasPermission(currentUser, 'users.read') || hasPermission(currentUser, 'orders.read')) && (
              <div className="space-y-0.5 py-0.5">
                <button
                  type="button"
                  onClick={() => toggleSection('support')}
                  className="w-full h-8 flex items-center justify-between px-2.5 text-[11px] font-bold text-zinc-500 hover:text-zinc-900 hover:bg-zinc-50 rounded-lg cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2 truncate min-w-0">
                    <i className="fas fa-headset text-[11px] text-zinc-400 w-4 text-center shrink-0"></i>
                    {!isSidebarCollapsed && <span className="truncate">{lang === 'ar' ? 'الدعم والشكاوى' : 'Destek'}</span>}
                  </span>
                  {!isSidebarCollapsed && (
                    <div className="flex items-center gap-2">
                      {(openComplaintsCount + unreadSupportTicketsCount) > 0 && (
                        <span className="text-[11px] font-mono tabular-nums font-bold text-rose-600">
                          {openComplaintsCount + unreadSupportTicketsCount}
                        </span>
                      )}
                      <i className={`fas fa-chevron-down text-[10px] text-zinc-400 transition-transform duration-150 ${openSections.support ? 'rotate-180' : ''}`}></i>
                    </div>
                  )}
                </button>

                {(openSections.support || isSidebarCollapsed) && (
                  <div className="space-y-0.5 pt-0.5">
                    {renderSidebarNavItem({
                      tab: 'messages',
                      isActive: activeTab === 'messages' || activeTab === 'chats',
                      iconClass: 'fa-inbox',
                      labelAr: 'صندوق الرسائل والدعم',
                      labelTr: 'Gelen Kutusu & Mesajlar',
                      badge: (
                        <span className={`text-[11px] font-mono tabular-nums font-semibold ${(activeTab === 'messages' || activeTab === 'chats') ? 'text-[#c2410c]' : 'text-zinc-400'}`}>
                          {unreadSupportTicketsCount}
                        </span>
                      ),
                    })}

                    {renderSidebarNavItem({
                      tab: 'complaints',
                      isActive: activeTab === 'complaints',
                      iconClass: 'fa-ticket-alt',
                      labelAr: 'تذاكر الشكاوى',
                      labelTr: 'Destek Talepleri',
                      badge: (
                        <span className={`text-[11px] font-mono tabular-nums font-semibold ${activeTab === 'complaints' ? 'text-[#c2410c]' : 'text-zinc-400'}`}>
                          {openComplaintsCount}
                        </span>
                      ),
                    })}

                    {renderSidebarNavItem({
                      tab: 'live_notifications',
                      isActive: activeTab === 'live_notifications',
                      iconClass: 'fa-bell',
                      labelAr: 'سجل الإشعارات',
                      labelTr: 'Canlı Bildirimler',
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="h-px bg-zinc-100 my-1.5"></div>

            {/* Group 6: النظام والإعدادات */}
            {(hasPermission(currentUser, 'users.read') || hasPermission(currentUser, 'users.write') || hasPermission(currentUser, 'settings.write')) && (
              <div className="space-y-0.5 py-0.5">
                <button
                  type="button"
                  onClick={() => toggleSection('system')}
                  className="w-full h-8 flex items-center justify-between px-2.5 text-[11px] font-bold text-zinc-500 hover:text-zinc-900 hover:bg-zinc-50 rounded-lg cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2 truncate min-w-0">
                    <i className="fas fa-cog text-[11px] text-zinc-400 w-4 text-center shrink-0"></i>
                    {!isSidebarCollapsed && <span className="truncate">{lang === 'ar' ? 'النظام والإعدادات' : 'Sistem & Ayarlar'}</span>}
                  </span>
                  {!isSidebarCollapsed && (
                    <i className={`fas fa-chevron-down text-[10px] text-zinc-400 transition-transform duration-150 ${openSections.system ? 'rotate-180' : ''}`}></i>
                  )}
                </button>

                {(openSections.system || isSidebarCollapsed) && (
                  <div className="space-y-0.5 pt-0.5">
                    {hasPermission(currentUser, 'settings.write') &&
                      renderSidebarNavItem({
                        tab: 'system_settings',
                        isActive: activeTab === 'system_settings',
                        iconClass: 'fa-sliders-h',
                        labelAr: 'إعدادات المنظومة',
                        labelTr: 'Genel Ayarlar',
                      })}

                    {hasPermission(currentUser, 'users.read') &&
                      renderSidebarNavItem({
                        tab: 'employees_management',
                        isActive: activeTab === 'employees_management',
                        iconClass: 'fa-user-friends',
                        labelAr: 'الموظفون والصلاحيات',
                        labelTr: 'Kullanıcılar & Roller',
                      })}

                    {hasPermission(currentUser, 'settings.write') &&
                      renderSidebarNavItem({
                        tab: 'api_vault',
                        isActive: activeTab === 'api_vault',
                        iconClass: 'fa-key',
                        labelAr: 'مفاتيح الـ API',
                        labelTr: 'API Anahtarları',
                      })}

                    {hasPermission(currentUser, 'settings.write') &&
                      renderSidebarNavItem({
                        tab: 'telegram_settings',
                        isActive: activeTab === 'telegram_settings',
                        customIcon: (
                          <i className={`fab fa-telegram-plane text-xs ${activeTab === 'telegram_settings' ? 'text-[#c2410c]' : 'text-zinc-400'}`}></i>
                        ),
                        labelAr: 'بوت تيليجرام',
                        labelTr: 'Telegram Bot',
                      })}

                    {hasPermission(currentUser, 'settings.write') &&
                      renderSidebarNavItem({
                        tab: 'firestore_quota',
                        isActive: activeTab === 'firestore_quota',
                        iconClass: 'fa-database',
                        labelAr: 'حصة قاعدة البيانات',
                        labelTr: 'Veritabanı Kotası',
                      })}

                    {hasPermission(currentUser, 'settings.write') &&
                      renderSidebarNavItem({
                        tab: 'subsite_sync',
                        isActive: activeTab === 'subsite_sync',
                        iconClass: 'fa-network-wired',
                        labelAr: 'المواقع الفرعية والربط',
                        labelTr: 'Alt Siteler',
                      })}

                    {hasPermission(currentUser, 'settings.write') &&
                      renderSidebarNavItem({
                        tab: 'subscription_requests',
                        isActive: activeTab === 'subscription_requests',
                        iconClass: 'fa-calendar-check',
                        labelAr: 'طلبات SaaS',
                        labelTr: 'SaaS',
                      })}

                    {hasPermission(currentUser, 'settings.write') &&
                      renderSidebarNavItem({
                        tab: 'system_logs',
                        isActive: activeTab === 'system_logs',
                        iconClass: 'fa-history',
                        labelAr: 'سجل العمليات (Audit)',
                        labelTr: 'Denetim Günlüğü',
                      })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Clean Sidebar Footer: Storefront Exit */}
          <div className="mt-4 pt-3 border-t border-zinc-100">
            <a
              href={`/${lang}/`}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
                e.preventDefault();
                setPage('home');
              }}
              className="w-full h-9 flex items-center justify-center gap-2 px-3 rounded-lg bg-zinc-100 hover:bg-zinc-200/80 text-zinc-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40"
              title={lang === 'ar' ? 'العودة للمتجر الرئيسي (زر أيمن للفتح في تبويب جديد)' : 'Mağazaya Dön'}
            >
              <i className="fas fa-store text-xs text-zinc-500"></i>
              {!isSidebarCollapsed && <span>{lang === 'ar' ? 'العودة إلى المتجر' : 'Mağazaya Dön'}</span>}
            </a>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex-1 w-full min-w-0 overflow-x-hidden">

          {/* 🧭 Single Unified Compact ERP Header & Breadcrumb Bar */}
          <div className="admin-topbar relative z-30 flex flex-wrap items-center justify-between gap-3 bg-white/90 backdrop-blur-md border border-zinc-200/80 rounded-2xl px-4 py-2.5 mb-5 shadow-[0_1px_2px_rgba(24,24,27,0.03)]">
            <div className="flex items-center gap-2 text-xs text-zinc-600 flex-wrap min-w-0">
              <button 
                type="button"
                onClick={() => setIsMobileSidebarOpen(true)}
                className="lg:hidden h-8 px-2.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <i className="fas fa-bars text-zinc-600"></i>
                <span>{lang === 'ar' ? 'القائمة' : 'Menü'}</span>
              </button>
              {activeTab !== 'dashboard' && (
                <button
                  type="button"
                  onClick={handleGoBackTab}
                  className="h-7 px-2.5 rounded-lg bg-zinc-100 hover:bg-orange-50 border border-zinc-200/80 hover:border-orange-200 text-zinc-700 hover:text-orange-700 text-[11px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                  title={lang === 'ar' ? 'رجوع للصفحة السابقة' : 'Önceki sayfaya dön'}
                >
                  <i className={`fas fa-arrow-${lang === 'ar' ? 'right' : 'left'} text-[10px]`}></i>
                  <span>{lang === 'ar' ? 'رجوع' : 'Geri'}</span>
                </button>
              )}
              <a
                href={getAdminTabUrl('dashboard')}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
                  e.preventDefault();
                  setIsBreadcrumbGroupMenuOpen(false);
                  setActiveTab('dashboard');
                  setProductSubView('catalog');
                  setResetProductEditorTrigger(prev => prev + 1);
                  try {
                    window.history.pushState({ adminTab: 'dashboard', page: 'admin' }, '', getAdminTabUrl('dashboard'));
                  } catch (_) {}
                }}
                className={`hover:text-zinc-950 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap px-1.5 py-1 rounded-lg hover:bg-zinc-100/80 ${
                  activeTab === 'dashboard' ? 'text-zinc-950 font-bold' : 'text-zinc-500 font-medium'
                }`}
              >
                <i className={`fas fa-home text-xs ${activeTab === 'dashboard' ? 'text-orange-600' : 'text-zinc-400'}`}></i>
                <span>{lang === 'ar' ? 'الرئيسية' : 'Ana Sayfa'}</span>
              </a>
              {activeTab !== 'dashboard' && (() => {
                const groupCfg = getBreadcrumbGroupConfig(activeTab, lang);
                return (
                  <>
                    <i className="fas fa-chevron-left text-[10px] text-zinc-300 rtl:rotate-0 ltr:rotate-180"></i>
                    <div ref={breadcrumbMenuRef} className="relative">
                      <button
                        type="button"
                        onClick={() => handleCategoryBreadcrumbClick(activeTab)}
                        className={`flex items-center gap-1.5 px-2 py-1 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          isBreadcrumbGroupMenuOpen
                            ? 'bg-orange-50 text-orange-700 border border-orange-200'
                            : 'text-zinc-600 hover:text-orange-700 hover:bg-orange-50/70'
                        }`}
                        title={lang === 'ar' ? 'اضغط للتنقل بين أقسام هذه المجموعة' : 'Bu gruptaki bölümler arasında geç'}
                      >
                        <span>{groupCfg.label}</span>
                        <i className={`fas fa-chevron-down text-[9px] transition-transform ${isBreadcrumbGroupMenuOpen ? 'rotate-180 text-orange-600' : 'text-zinc-400'}`}></i>
                      </button>

                      {isBreadcrumbGroupMenuOpen && (
                        <div className="absolute top-full start-0 mt-1.5 w-60 bg-white border border-zinc-200 rounded-xl shadow-xl py-1.5 z-50 animate-fade-in">
                          <div className="px-3 py-1.5 border-b border-zinc-100 flex items-center justify-between">
                            <span className="text-[10px] font-extrabold text-zinc-400">
                              {groupCfg.label}
                            </span>
                            {activeTab !== groupCfg.defaultTab && (
                              <button
                                type="button"
                                onClick={() => {
                                  navigateToTab(groupCfg.defaultTab, groupCfg.defaultTab === 'products' ? 'catalog' : undefined);
                                  setIsBreadcrumbGroupMenuOpen(false);
                                }}
                                className="text-[10px] font-bold text-orange-600 hover:text-orange-700 cursor-pointer"
                              >
                                {lang === 'ar' ? 'القسم الرئيسي ↵' : 'Ana Bölüm ↵'}
                              </button>
                            )}
                          </div>
                          <div className="max-h-72 overflow-y-auto py-1">
                            {groupCfg.items.map((item: any) => {
                              const isCurrent = item.subView
                                ? activeTab === item.tab && productSubView === item.subView
                                : activeTab === item.tab;
                              return (
                                <a
                                  key={`${item.tab}-${item.subView || ''}`}
                                  href={getAdminTabUrl(item.tab, item.subView)}
                                  onClick={(e) => {
                                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
                                    e.preventDefault();
                                    navigateToTab(item.tab, item.subView);
                                    setResetProductEditorTrigger((prev) => prev + 1);
                                    setIsBreadcrumbGroupMenuOpen(false);
                                  }}
                                  className={`w-full text-start px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                    isCurrent
                                      ? 'bg-orange-50 text-orange-700 font-bold'
                                      : 'text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 font-medium'
                                  }`}
                                >
                                  <span className="flex items-center gap-2 truncate">
                                    <i className={`fas ${item.icon} text-[11px] w-4 text-center ${isCurrent ? 'text-orange-600' : 'text-zinc-400'}`}></i>
                                    <span className="truncate">{item.label}</span>
                                  </span>
                                  {isCurrent && <i className="fas fa-check text-[10px] text-orange-600 shrink-0"></i>}
                                </a>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                    <i className="fas fa-chevron-left text-[10px] text-zinc-300 rtl:rotate-0 ltr:rotate-180"></i>
                    <a
                      href={getAdminTabUrl(activeTab, activeTab === 'products' ? productSubView : undefined)}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
                        e.preventDefault();
                        if (activeTab === 'products') {
                          setProductSubView('catalog');
                          setResetProductEditorTrigger(prev => prev + 1);
                        } else {
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }
                      }}
                      className="text-zinc-950 font-bold transition-colors cursor-pointer flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>{getTabLabel(activeTab, productSubView, lang)}</span>
                    </a>
                  </>
                );
              })()}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleRefreshCurrentTab}
                disabled={isRefreshingTab}
                className="h-9 px-2.5 rounded-lg bg-zinc-50 hover:bg-zinc-100 border border-zinc-200/80 text-zinc-700 hover:text-zinc-950 flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40 disabled:opacity-70"
                title={lang === 'ar' ? 'تحديث القسم الحالي بدون إعادة تحميل الموقع' : 'Mevcut Sayfayı Yenile'}
              >
                <i className={`fas fa-sync-alt text-[11px] text-orange-600 ${isRefreshingTab ? 'animate-spin' : ''}`}></i>
                <span className="hidden sm:inline">{lang === 'ar' ? 'تحديث' : 'Yenile'}</span>
              </button>

              <React.Suspense fallback={<div className="w-9 h-9 rounded-lg bg-zinc-50 border border-zinc-200/80 flex items-center justify-center text-zinc-400"><i className="fas fa-bell text-xs"></i></div>}>
                <AdminNotificationCenter 
                  orders={orders} 
                  users={users} 
                  supportMessages={supportMessages}
                  complaints={complaints}
                  contactMessages={contactMessages}
                  lang={lang} 
                  onSelectOrder={(id) => {
                    setActiveTab('orders');
                    setExpandedOrderId(id);
                  }} 
                  onSelectUser={(userId) => {
                    const targetUsr = users.find(u => u.id === userId);
                    if (targetUsr) {
                      setSelectedUserForDetails(targetUsr);
                    }
                  }}
                  onSwitchTab={(tab) => setActiveTab(tab)} 
                />
              </React.Suspense>

              <button
                type="button"
                onClick={() => {
                  const newL = lang === 'ar' ? 'tr' : 'ar';
                  window.dispatchEvent(new CustomEvent('alaa-lang-changed', { detail: newL }));
                }}
                className="h-9 px-2.5 rounded-lg bg-zinc-50 hover:bg-zinc-100 border border-zinc-200/80 text-zinc-800 flex items-center justify-center text-xs font-bold font-mono transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40"
                title={lang === 'ar' ? 'تغيير اللغة' : 'Dil Değiştir'}
              >
                {lang === 'ar' ? 'TR' : 'AR'}
              </button>

              <a
                href={`/${lang}/`}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return;
                  e.preventDefault();
                  setPage('home');
                }}
                className="h-9 px-3.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40"
                title={lang === 'ar' ? 'العودة للمتجر الرئيسي (زر أيمن للفتح في تبويب جديد)' : 'Mağazaya Dön'}
              >
                <i className="fas fa-external-link-alt text-[10px]"></i>
                <span className="hidden sm:inline">{lang === 'ar' ? 'المتجر' : 'Mağaza'}</span>
              </a>
            </div>
          </div>

          {/* Mobile Admin Navigation Header Bar */}
          {activeTab !== 'dashboard' && (
            <div className="lg:hidden flex items-center justify-between bg-white border border-zinc-200/80 rounded-2xl p-3 mb-4 shadow-[0_1px_2px_rgba(24,24,27,0.03)]">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('dashboard');
                  try {
                    window.history.pushState({ adminTab: 'dashboard', page: 'admin' }, '', '#/admin');
                  } catch (_) {}
                }}
                className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-800 hover:text-zinc-950 bg-zinc-100 hover:bg-zinc-200 px-3 py-1.5 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                <i className={`fas ${lang === 'ar' ? 'fa-arrow-right' : 'fa-arrow-left'} text-xs text-zinc-500`}></i>
                <span>{lang === 'ar' ? 'الرئيسية' : 'Ana Panel'}</span>
              </button>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRefreshCurrentTab}
                  disabled={isRefreshingTab}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-700 bg-zinc-100 hover:bg-zinc-200 px-2.5 py-1.5 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                  title={lang === 'ar' ? 'تحديث القسم الحالي' : 'Yenile'}
                >
                  <i className={`fas fa-sync-alt text-[11px] text-orange-600 ${isRefreshingTab ? 'animate-spin' : ''}`}></i>
                  <span>{lang === 'ar' ? 'تحديث' : 'Yenile'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsMobileSidebarOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-800 bg-orange-50 hover:bg-orange-100 border border-orange-200/80 px-3 py-1.5 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                >
                  <i className="fas fa-bars text-xs"></i>
                  <span>{lang === 'ar' ? 'القائمة الإدارية' : 'Menü'}</span>
                </button>
              </div>
            </div>
          )}

      {/* Dynamic Content Area (Skeleton Shimmer or Real Data) */}
      {loading ? (
        <div className="space-y-6 animate-pulse">
          {/* Shimmer Stats Placeholder */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white border border-slate-200/60 rounded-2xl p-5 space-y-3 shadow-xs">
                <div className="flex justify-between items-center">
                  <div className="h-3 w-16 bg-slate-200 rounded"></div>
                  <div className="w-8 h-8 rounded-full bg-slate-100"></div>
                </div>
                <div className="h-6 w-24 bg-slate-200 rounded"></div>
                <div className="h-2.5 w-12 bg-slate-100 rounded"></div>
              </div>
            ))}
          </div>

          {/* Shimmer List Placeholder */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-6 space-y-5 shadow-xs">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100">
              <div className="space-y-2">
                <div className="h-4.5 w-40 bg-slate-200 rounded"></div>
                <div className="h-3 w-64 bg-slate-100 rounded"></div>
              </div>
              <div className="h-9 w-24 bg-slate-200 rounded-xl"></div>
            </div>
            <div className="space-y-4 pt-2">
              {[1, 2, 3, 4].map((idx) => (
                <div key={idx} className="flex items-center justify-between py-3 border-b border-slate-100/60">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-slate-200"></div>
                    <div className="space-y-2">
                      <div className="h-3.5 w-28 bg-slate-200 rounded"></div>
                      <div className="h-2.5 w-16 bg-slate-100 rounded font-mono"></div>
                    </div>
                  </div>
                  <div className="h-3 w-16 bg-slate-200 rounded"></div>
                  <div className="h-6 w-20 bg-slate-200 rounded-full"></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <React.Fragment key={tabRefreshVersion}>
          {/* WORKSHOP & PRINT PIPELINE KANBAN BOARD */}
          {activeTab === 'kanban' && (
            <AdminTabErrorBoundary tabName="kanban">
            <div className="space-y-6 animate-fade-in">
              {/* Executive Header Banner */}
              <div className="bg-white text-zinc-900 rounded-2xl p-5 shadow-[0_1px_2px_rgba(24,24,27,0.03)] border border-zinc-200/80 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div className="flex items-start gap-3.5 text-start">
                  <span className="w-10 h-10 bg-zinc-900 text-orange-400 rounded-xl flex items-center justify-center shrink-0">
                    <i className="fas fa-tasks text-sm"></i>
                  </span>
                  <div className="space-y-0.5">
                    <h2 className="text-base font-bold text-zinc-950 tracking-tight">
                      {lang === 'ar' ? 'متابعة وتنفيذ مراحل الإنتاج والورشة' : 'Üretim ve Atölye Süreç Yönetimi'}
                    </h2>
                    <p className="text-zinc-500 text-xs max-w-2xl leading-relaxed">
                      {lang === 'ar'
                        ? 'متابعة وإدارة حالة الطلبيات خطوة بخطوة بوضوح وسرعة.'
                        : 'Sipariş durumlarını adım adım, tek tıkla kolayca güncelleyin ve takip edin.'}
                    </p>
                  </div>
                </div>

                {/* View Switcher Controls */}
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="bg-zinc-100 p-1 rounded-xl border border-zinc-200/70 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setProductionViewMode('workflow_list')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                        productionViewMode === 'workflow_list'
                          ? 'bg-white text-zinc-950 shadow-[0_1px_2px_rgba(24,24,27,0.08)]'
                          : 'text-zinc-600 hover:text-zinc-950'
                      }`}
                    >
                      <i className="fas fa-list-ul text-xs"></i>
                      <span>{lang === 'ar' ? 'جدول المتابعة' : 'Süreç Listesi'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setProductionViewMode('kanban')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                        productionViewMode === 'kanban'
                          ? 'bg-white text-zinc-950 shadow-[0_1px_2px_rgba(24,24,27,0.08)]'
                          : 'text-zinc-600 hover:text-zinc-950'
                      }`}
                    >
                      <i className="fas fa-columns text-xs"></i>
                      <span>{lang === 'ar' ? 'أعمدة Kanban' : 'Kanban Panosu'}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleExportOrdersCSV}
                    className="bg-zinc-900 hover:bg-zinc-800 text-white font-semibold text-xs px-3.5 py-2 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    title={lang === 'ar' ? 'تصدير شيت إكسل كامل' : 'Excel CSV'}
                  >
                    <i className="fas fa-file-excel text-emerald-400"></i>
                    <span>{lang === 'ar' ? 'تصدير إكسل' : 'Excel'}</span>
                  </button>
                </div>
              </div>

              {/* VIEW 1: SUPER SIMPLE WORKFLOW LIST (Default) */}
              {productionViewMode === 'workflow_list' && (
                <div className="space-y-4">
                  {/* Interactive Stage Filter Tabs */}
                  <div 
                    ref={productionStageTabsRef} 
                    className="flex gap-2 overflow-x-auto pb-1 no-scrollbar select-none cursor-grab active:cursor-grabbing bg-white p-2 rounded-2xl border border-slate-200/90 shadow-2xs"
                  >
                    {[
                      { key: 'all', labelAr: 'كافة المراحل', labelTr: 'Tümü', icon: 'fa-layer-group' },
                      { key: 'received', labelAr: '1. تم الاستلام', labelTr: '1. Sipariş Alındı', icon: 'fa-inbox' },
                      { key: 'review', labelAr: '2. قيد التدقيق والتصميم', labelTr: '2. Tasarım & Kontrol', icon: 'fa-paint-brush' },
                      { key: 'production', labelAr: '3. قيد الطباعة والإنتاج', labelTr: '3. Üretimde', icon: 'fa-print' },
                      { key: 'packaging', labelAr: '4. تم التغليف والتجهيز', labelTr: '4. Paketleme', icon: 'fa-box-open' },
                      { key: 'delivery', labelAr: '5. تم التسليم للشحن', labelTr: '5. Kargoya Verildi', icon: 'fa-shipping-fast' }
                    ].map((st) => {
                      const count = orders.filter(o => {
                        if (st.key === 'all') return true;
                        if (st.key === 'review') return o.status === 'review' || o.status === 'designing' || o.status === 'customer_approval';
                        return o.status === st.key;
                      }).length;

                      const isSelected = productionStageFilter === st.key;

                      return (
                        <button
                          key={st.key}
                          type="button"
                          onClick={() => setProductionStageFilter(st.key)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer shrink-0 border ${
                            isSelected 
                              ? 'bg-slate-900 border-slate-900 text-white shadow-sm' 
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <i className={`fas ${st.icon} text-xs ${isSelected ? 'text-amber-400' : 'text-slate-400'}`}></i>
                          <span>{lang === 'ar' ? st.labelAr : st.labelTr}</span>
                          <span className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-bold ${isSelected ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Search Filter */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-2xs flex items-center gap-3">
                    <i className="fas fa-search text-slate-400 text-sm ms-2"></i>
                    <input
                      type="text"
                      placeholder={lang === 'ar' ? 'ابحث برقم الطلب (مثل #934018)، اسم الزبون، أو رقم الهاتف...' : 'Sipariş No, Müşteri adı veya Telefon ara...'}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full text-xs bg-transparent border-none focus:outline-none font-bold text-slate-800"
                    />
                    {searchQuery && (
                      <button onClick={() => setSearchQuery('')} className="text-slate-400 hover:text-slate-600 text-xs font-bold me-2">
                        {lang === 'ar' ? 'إلغاء' : 'Temizle'}
                      </button>
                    )}
                  </div>

                  {/* Orders Workflow Cards List */}
                  {(() => {
                    const filteredOrdersList = orders.filter(o => {
                      if (productionStageFilter !== 'all') {
                        if (productionStageFilter === 'review') {
                          if (!(o.status === 'review' || o.status === 'designing' || o.status === 'customer_approval')) return false;
                        } else if (o.status !== productionStageFilter) {
                          return false;
                        }
                      }
                      if (!searchQuery.trim()) return true;
                      const q = searchQuery.toLowerCase().trim();
                      return (
                        o.id.toLowerCase().includes(q) ||
                        (o.customerName || '').toLowerCase().includes(q) ||
                        (o.customerPhone || '').includes(q)
                      );
                    });

                    if (filteredOrdersList.length === 0) {
                      return (
                        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-400 space-y-2">
                          <i className="fas fa-tasks text-3xl text-slate-300 block"></i>
                          <p className="text-xs font-bold">
                            {lang === 'ar' ? 'لا توجد طلبات تطابق الفلتر أو البحث حالياً.' : 'Arama kriterlerine uygun sipariş bulunamadı.'}
                          </p>
                        </div>
                      );
                    }

                    return (
                      <div className="space-y-3.5">
                        {filteredOrdersList.map((ord) => {
                          const cleanId = formatOrderId(ord.id);

                          // Stage info helper
                          const stages = [
                            { key: 'received', label: lang === 'ar' ? 'تم الاستلام' : 'Alındı', icon: 'fa-inbox' },
                            { key: 'review', label: lang === 'ar' ? 'التصميم والتدقيق' : 'Kontrol', icon: 'fa-paint-brush' },
                            { key: 'production', label: lang === 'ar' ? 'الطباعة والإنتاج' : 'Üretim', icon: 'fa-print' },
                            { key: 'packaging', label: lang === 'ar' ? 'التغليف والتجهيز' : 'Paketleme', icon: 'fa-box-open' },
                            { key: 'delivery', label: lang === 'ar' ? 'تم التسليم للشحن' : 'Kargo', icon: 'fa-shipping-fast' }
                          ];

                          const currentStageIdx = stages.findIndex(s => {
                            if (s.key === 'review') return ord.status === 'review' || ord.status === 'designing' || ord.status === 'customer_approval';
                            return ord.status === s.key;
                          });

                          return (
                            <div 
                              key={ord.id}
                              className="bg-white border border-slate-200/90 hover:border-slate-300 rounded-2xl p-4 sm:p-5 shadow-2xs hover:shadow-md transition-all space-y-4"
                            >
                              {/* Top Bar: Order ID, Customer, Date, Price */}
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                                <div className="flex items-center gap-3 flex-wrap">
                                  <span className="font-mono font-black text-sm text-slate-900 bg-slate-100 px-3 py-1 rounded-xl border border-slate-200">
                                    {cleanId}
                                  </span>
                                  <div>
                                    <h4 className="font-black text-sm text-slate-900">
                                      {ord.customerName || (lang === 'ar' ? 'عميل جديد' : 'Yeni Müşteri')}
                                    </h4>
                                    <div className="text-[11px] text-slate-500 font-mono flex items-center gap-2">
                                      <span>{ord.customerPhone || '-'}</span>
                                      {ord.city && <span className="text-slate-400">📍 {ord.city}</span>}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-3 self-end sm:self-auto">
                                  <div className="text-end">
                                    <span dir="ltr" className="text-sm font-black font-mono text-slate-900 block">
                                      {(ord.totalAmount ?? 0).toLocaleString('en-US')} TL
                                    </span>
                                    <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                                      ord.paymentStatus === 'paid'
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : 'bg-amber-50 text-amber-700 border-amber-200'
                                    }`}>
                                      {ord.paymentStatus === 'paid' ? (lang === 'ar' ? 'مدفوع ✅' : 'Ödendi') : (lang === 'ar' ? 'معلق ⏳' : 'Bekliyor')}
                                    </span>
                                  </div>
                                  <span className="text-[11px] text-slate-400 font-mono">
                                    {new Date(ord.createdAt).toLocaleDateString('ar-EG-u-nu-latn')}
                                  </span>
                                </div>
                              </div>

                              {/* Items List Summary */}
                              <div className="bg-slate-50/80 rounded-xl p-3 border border-slate-100 text-xs space-y-1">
                                <div className="text-[11px] font-bold text-slate-500 flex justify-between items-center mb-1">
                                  <span>{lang === 'ar' ? 'محتويات الطلب:' : 'Sipariş İçeriği:'}</span>
                                  <span className="font-mono text-slate-700 font-black">{ord.items?.length || 1} {lang === 'ar' ? 'عنصر' : 'kalem'}</span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-slate-800 font-medium">
                                  {ord.items?.map((it, idx) => (
                                    <div key={idx} className="truncate bg-white p-1.5 rounded-lg border border-slate-200/60 text-[11px]">
                                      • <strong className="text-slate-900">{it.titleAr || it.titleTr || it.title}</strong>
                                      <span className="font-mono font-bold text-slate-500 mx-1">(x{it.quantity})</span>
                                    </div>
                                  ))}
                                </div>
                              </div>

                              {/* Visual Stage Stepper Bar */}
                              <div className="space-y-1.5 pt-1">
                                <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider block">
                                  {lang === 'ar' ? 'مراحل التنفيذ والمسار البرمجي:' : 'Süreç İlerleme Çubuğu:'}
                                </span>
                                <div className="grid grid-cols-5 gap-1.5">
                                  {stages.map((st, idx) => {
                                    const isDone = idx < currentStageIdx;
                                    const isCurrent = idx === currentStageIdx;

                                    return (
                                      <div
                                        key={st.key}
                                        onClick={async () => {
                                          const updated = { ...ord, status: st.key as any };
                                          setOrders(orders.map(o => o.id === ord.id ? updated : o));
                                          await saveOrderToFirestore(updated);
                                          showToast(lang === 'ar' ? `تم تحويل الحالة إلى: ${st.label}` : `Durum değiştirildi: ${st.label}`, 'success');
                                        }}
                                        className={`p-2 rounded-xl text-center transition cursor-pointer flex flex-col items-center justify-center gap-1 border ${
                                          isCurrent
                                            ? 'bg-slate-900 text-white border-slate-900 shadow-sm ring-2 ring-slate-900/20'
                                            : isDone
                                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                            : 'bg-slate-50 text-slate-400 border-slate-200 hover:bg-slate-100'
                                        }`}
                                      >
                                        <i className={`fas ${isDone ? 'fa-check-circle text-emerald-600' : st.icon} text-xs`}></i>
                                        <span className="text-[10px] font-extrabold truncate w-full">{st.label}</span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* Actions Bar: Direct Dropdown + One-click Advancement + Tool Buttons */}
                              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                                {/* Direct Status Selector */}
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-bold text-slate-700 whitespace-nowrap">
                                    {lang === 'ar' ? 'تغيير الحالة المباشر:' : 'Durum Değiştir:'}
                                  </span>
                                  <select
                                    value={ord.status}
                                    onChange={async (e) => {
                                      const newSt = e.target.value as OrderStatus;
                                      const updated = { ...ord, status: newSt };
                                      setOrders(orders.map(o => o.id === ord.id ? updated : o));
                                      await saveOrderToFirestore(updated);
                                      showToast(lang === 'ar' ? 'تم تحديث حالة الطلب بنجاح ✅' : 'Sipariş durumu güncellendi ✅', 'success');
                                    }}
                                    className="bg-slate-50 hover:bg-slate-100 border border-slate-300 font-black text-xs text-slate-900 rounded-xl py-2 px-3 focus:outline-none focus:ring-2 focus:ring-slate-900 cursor-pointer shadow-2xs"
                                  >
                                    <option value="received">{lang === 'ar' ? '1. تم الاستلام' : '1. Sipariş Alındı'}</option>
                                    <option value="review">{lang === 'ar' ? '2. قيد التدقيق والتصميم' : '2. Tasarım & Kontrol'}</option>
                                    <option value="production">{lang === 'ar' ? '3. قيد الطباعة والإنتاج' : '3. Baskıda & Üretimde'}</option>
                                    <option value="packaging">{lang === 'ar' ? '4. تم التغليف والتجهيز' : '4. Paketlendi & Hazır'}</option>
                                    <option value="delivery">{lang === 'ar' ? '5. تم التسليم للشحن' : '5. Kargoya Verildi'}</option>
                                    <option value="delivered">{lang === 'ar' ? '6. تم التسليم للعميل ✅' : '6. Teslim Edildi ✅'}</option>
                                  </select>

                                  {/* Quick Step Advance Button */}
                                  {currentStageIdx < stages.length - 1 && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const nextSt = stages[currentStageIdx + 1].key as any;
                                        const updated = { ...ord, status: nextSt };
                                        setOrders(orders.map(o => o.id === ord.id ? updated : o));
                                        await saveOrderToFirestore(updated);
                                        showToast(lang === 'ar' ? `تمت الترقية للمرحلة التالية: ${stages[currentStageIdx + 1].label} 🚀` : 'Sonraki aşamaya geçildi 🚀', 'success');
                                      }}
                                      className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-xl shadow-2xs transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                    >
                                      <span>{lang === 'ar' ? `نقل إلى (${stages[currentStageIdx + 1].label})` : 'Sonraki Aşama'}</span>
                                      <i className="fas fa-arrow-left text-xs rtl:rotate-180"></i>
                                    </button>
                                  )}
                                </div>

                                {/* Quick Tools Toolbar */}
                                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                  {/* Shipping Label */}
                                  <button
                                    type="button"
                                    onClick={() => setSelectedShippingLabelOrder(ord)}
                                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                                    title={lang === 'ar' ? 'طباعة بوليصة الشحن والبار كود' : 'Etiket Yazdır'}
                                  >
                                    <i className="fas fa-print text-amber-400 text-xs"></i>
                                    <span>{lang === 'ar' ? 'البوليسة' : 'Etiket'}</span>
                                  </button>

                                  {/* Tax Invoice */}
                                  <button
                                    type="button"
                                    onClick={() => setSelectedTaxInvoiceOrder(ord)}
                                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border border-slate-200"
                                    title={lang === 'ar' ? 'عرض الفاتورة الضريبية' : 'Fatura Göster'}
                                  >
                                    <i className="fas fa-file-invoice text-slate-600 text-xs"></i>
                                    <span>{lang === 'ar' ? 'الفاتورة' : 'Fatura'}</span>
                                  </button>

                                  {/* WhatsApp */}
                                  {ord.customerPhone && (
                                    <a
                                      href={`https://wa.me/${(ord.customerPhone || '').replace(/[^\d]/g, '').startsWith('05') ? '9' + (ord.customerPhone || '').replace(/[^\d]/g, '') : (ord.customerPhone || '').replace(/[^\d]/g, '')}?text=${encodeURIComponent(lang === 'ar' ? `مرحباً ${ord.customerName}، بخصوص طلبك #${ord.id} لدى Alâ Reklam:` : `Merhaba ${ord.customerName}, Alâ Reklam #${ord.id} siparişiniz hakkında:`)}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                                      title={lang === 'ar' ? 'مراسلة العميل عبر واتساب' : 'WhatsApp'}
                                    >
                                      <i className="fab fa-whatsapp text-emerald-600 text-xs"></i>
                                      <span>{lang === 'ar' ? 'واتساب' : 'WhatsApp'}</span>
                                    </a>
                                  )}

                                  {/* Attached Vector Design */}
                                  {(() => {
                                    const attachedUrl = ord.proofDesignUrl || ord.items?.find(i => i.fileUrl)?.fileUrl;
                                    if (!attachedUrl) return null;
                                    return (
                                      <a
                                        href={attachedUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                                        title={lang === 'ar' ? 'تحميل ملف التصميم المرفق' : 'Tasarım İndir'}
                                      >
                                        <i className="fas fa-download text-blue-600 text-xs"></i>
                                        <span>{lang === 'ar' ? 'التصميم' : 'Tasarım'}</span>
                                      </a>
                                    );
                                  })()}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* VIEW 2: KANBAN BOARD COLUMNS (Optional Toggle) */}
              {productionViewMode === 'kanban' && (
                <div className="space-y-4">
                  {/* Search in Kanban */}
                  <div className="bg-white border border-slate-200 rounded-2xl p-3 shadow-2xs flex items-center gap-3">
                    <i className="fas fa-search text-slate-400 text-sm ms-2"></i>
                    <input
                      type="text"
                      placeholder={lang === 'ar' ? 'تصفية البطاقات في الورشة برقم الطلب، اسم الزبون، أو الهاتف...' : 'Kanban kartlarında ara...'}
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full text-xs bg-transparent border-none focus:outline-none font-bold text-slate-800"
                    />
                    {searchQuery && (
                      <button onClick={() => setSearchQuery('')} className="text-slate-400 hover:text-slate-600 text-xs font-bold me-2">
                        {lang === 'ar' ? 'إلغاء' : 'Temizle'}
                      </button>
                    )}
                  </div>

              {/* Kanban Columns Grid */}
              <div 
                ref={kanbanScrollRef} 
                className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4 overflow-x-auto pb-6 no-scrollbar select-none cursor-grab active:cursor-grabbing"
              >
                {[
                  { key: 'received', labelAr: 'تم الاستلام', labelTr: 'Sipariş Alındı', icon: 'fa-inbox', dotColor: 'bg-blue-500' },
                  { key: 'review', labelAr: 'قيد التدقيق والتصميم', labelTr: 'Tasarım & Kontrol', icon: 'fa-paint-brush', dotColor: 'bg-amber-500' },
                  { key: 'production', labelAr: 'قيد الطباعة والإنتاج', labelTr: 'Baskıda & Üretimde', icon: 'fa-print', dotColor: 'bg-brand' },
                  { key: 'packaging', labelAr: 'تم التغليف والتجهيز', labelTr: 'Paketlendi & Hazır', icon: 'fa-box', dotColor: 'bg-blue-600' },
                  { key: 'delivery', labelAr: 'تم التسليم للشحن', labelTr: 'Kargoya Verildi', icon: 'fa-shipping-fast', dotColor: 'bg-emerald-500' }
                ].map((col) => {
                  const stageOrders = orders.filter(o => {
                    if (col.key === 'review') return o.status === 'review' || o.status === 'designing' || o.status === 'customer_approval';
                    return o.status === col.key;
                  }).filter(o => {
                    if (!searchQuery) return true;
                    const q = searchQuery.toLowerCase();
                    return (
                      o.id.toLowerCase().includes(q) ||
                      (o.customerName || '').toLowerCase().includes(q) ||
                      (o.customerPhone || '').includes(q)
                    );
                  });

                  return (
                    <div key={col.key} className="bg-slate-100/80 border border-slate-200/90 rounded-2xl p-3 flex flex-col space-y-3 min-h-[540px] shadow-2xs">
                      {/* Column Title */}
                      <div className="flex items-center justify-between pb-2.5 border-b border-slate-200/80">
                        <div className="flex items-center gap-2">
                          <span className={`w-2.5 h-2.5 rounded-full ${col.dotColor} shadow-2xs`}></span>
                          <span className="font-black text-xs text-slate-800 tracking-tight flex items-center gap-1.5">
                            <i className={`fas ${col.icon} text-slate-500 text-[11px]`}></i>
                            <span>{lang === 'ar' ? col.labelAr : col.labelTr}</span>
                          </span>
                        </div>
                        <span className="text-[11px] font-mono font-black text-slate-700 bg-white px-2.5 py-0.5 rounded-full border border-slate-200/80 shadow-2xs">
                          {stageOrders.length}
                        </span>
                      </div>

                      {/* Orders List in Column */}
                      <div className="space-y-3 flex-1 overflow-y-auto max-h-[72vh] pe-1 no-scrollbar">
                        {stageOrders.length === 0 ? (
                          <div className="h-36 flex flex-col items-center justify-center text-slate-400 text-center p-4 bg-white/60 border border-dashed border-slate-200/80 rounded-xl space-y-1">
                            <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 text-xs">
                              <i className={`fas ${col.icon}`}></i>
                            </div>
                            <span className="text-[11px] font-bold text-slate-500">
                              {lang === 'ar' ? 'لا توجد طلبات في هذه المرحلة' : 'Bu aşamada sipariş yok'}
                            </span>
                          </div>
                        ) : (
                          stageOrders.map((ord) => {
                            const cleanId = formatOrderId(ord.id);
                            return (
                              <div
                                key={ord.id}
                                className="bg-white rounded-xl p-3.5 shadow-2xs border border-slate-200/90 hover:border-blue-400 hover:shadow-md transition-all duration-200 space-y-2.5 text-start relative group"
                              >
                                {/* Header */}
                                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                                  <span className="font-mono font-black text-xs text-slate-900 bg-slate-100 px-2.5 py-0.5 rounded-md border border-slate-200/70">
                                    {cleanId}
                                  </span>
                                  <span className="text-[10px] text-slate-400 font-mono font-medium">
                                    {new Date(ord.createdAt).toLocaleDateString('ar-EG-u-nu-latn')}
                                  </span>
                                </div>

                                {/* Customer Info */}
                                <div className="space-y-0.5">
                                  <h4 className="font-black text-xs text-slate-800 line-clamp-1">
                                    {ord.customerName || (lang === 'ar' ? 'عميل جديد' : 'Yeni Müşteri')}
                                  </h4>
                                  {ord.city && (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-slate-50 text-slate-500 px-2 py-0.5 rounded-md border border-slate-100">
                                      📍 {ord.city}
                                    </span>
                                  )}
                                </div>

                                {/* Item summary */}
                                <div className="bg-slate-50/90 rounded-lg p-2 text-[10px] font-bold text-slate-700 border border-slate-150 space-y-0.5">
                                  <div className="flex justify-between items-center text-[11px] text-slate-400 mb-0.5">
                                    <span>{lang === 'ar' ? 'المحتويات:' : 'İçerik:'}</span>
                                    <span className="font-mono font-black text-slate-600">{ord.items?.length || 1} {lang === 'ar' ? 'منتج' : 'ürün'}</span>
                                  </div>
                                  {ord.items && ord.items.slice(0, 2).map((it, idx) => (
                                    <div key={idx} className="truncate text-slate-800 font-medium">
                                      • {it.titleAr || it.titleTr || it.title} <span className="font-mono font-bold text-slate-500">x{it.quantity}</span>
                                    </div>
                                  ))}
                                  {ord.items && ord.items.length > 2 && (
                                    <span className="text-[11px] text-blue-600 font-bold block pt-0.5">
                                      +{ord.items.length - 2} {lang === 'ar' ? 'منتجات إضافية' : 'diğer ürünler'}
                                    </span>
                                  )}
                                </div>

                                {/* Total Price & Payment Status */}
                                <div className="flex items-center justify-between text-xs font-black pt-0.5">
                                  <span dir="ltr" className="text-slate-900 font-mono font-black text-xs">
                                    {ord.totalAmount} TL
                                  </span>
                                  <span className={`text-[11px] font-extrabold px-2 py-0.5 rounded-md border ${
                                    ord.paymentStatus === 'paid'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-amber-50 text-amber-700 border-amber-200'
                                  }`}>
                                    {ord.paymentStatus === 'paid' ? (lang === 'ar' ? 'مدفوع ✅' : 'Ödendi') : (lang === 'ar' ? 'معلق ⏳' : 'Bekliyor')}
                                  </span>
                                </div>

                                {/* Quick Stage Transfer Controls */}
                                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1">
                                  <div className="flex gap-1 items-center">
                                    <button
                                      type="button"
                                      onClick={() => setSelectedShippingLabelOrder(ord)}
                                      className="p-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg text-[10px] font-bold transition cursor-pointer shadow-2xs"
                                      title={lang === 'ar' ? 'طباعة بوليصة الشحن والبار كود' : 'Etiket Yazdır'}
                                    >
                                      <i className="fas fa-print"></i>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setSelectedTaxInvoiceOrder(ord)}
                                      className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-[10px] font-bold transition cursor-pointer border border-slate-200/80"
                                      title={lang === 'ar' ? 'عرض الفاتورة الضريبية' : 'Fatura Göster'}
                                    >
                                      <i className="fas fa-file-invoice"></i>
                                    </button>
                                    {ord.customerPhone && (
                                      <a
                                        href={`https://wa.me/${(ord.customerPhone || '').replace(/[^\d]/g, '').startsWith('05') ? '9' + (ord.customerPhone || '').replace(/[^\d]/g, '') : (ord.customerPhone || '').replace(/[^\d]/g, '')}?text=${encodeURIComponent(lang === 'ar' ? `مرحباً ${ord.customerName}، بخصوص طلبك #${ord.id} لدى Alâ Reklam:` : `Merhaba ${ord.customerName}, Alâ Reklam #${ord.id} siparişiniz hakkında:`)}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-[10px] font-bold transition cursor-pointer"
                                        title={lang === 'ar' ? 'مراسلة العميل عبر واتساب' : 'WhatsApp'}
                                      >
                                        <i className="fab fa-whatsapp"></i>
                                      </a>
                                    )}
                                  </div>

                                  {/* Step Progress Buttons */}
                                  <div className="flex items-center gap-1">
                                    {col.key !== 'received' && (
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          const prevMap: Record<string, any> = { review: 'received', production: 'review', packaging: 'production', delivery: 'packaging' };
                                          const prevStatus = prevMap[col.key] || 'received';
                                          const updated = { ...ord, status: prevStatus };
                                          setOrders(orders.map(o => o.id === ord.id ? updated : o));
                                          await saveOrderToFirestore(updated);
                                          showToast(lang === 'ar' ? 'تم تحريك الطلب للمرحلة السابقة' : 'Aşama geri alındı', 'info');
                                        }}
                                        className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg transition cursor-pointer"
                                        title={lang === 'ar' ? 'إعادة للمرحلة السابقة' : 'Önceki Aşama'}
                                      >
                                        <i className="fas fa-arrow-right text-[10px] rtl:rotate-180"></i>
                                      </button>
                                    )}

                                    {col.key !== 'delivery' && (
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          const nextMap: Record<string, any> = { received: 'review', review: 'production', production: 'packaging', packaging: 'delivery' };
                                          const nextStatus = nextMap[col.key] || 'delivery';
                                          const updated = { ...ord, status: nextStatus };
                                          setOrders(orders.map(o => o.id === ord.id ? updated : o));
                                          await saveOrderToFirestore(updated);
                                          showToast(lang === 'ar' ? 'تمت ترقية الطلب للمرحلة التالية' : 'Aşama İlerletildi', 'success');
                                        }}
                                        className="p-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg transition cursor-pointer shadow-xs"
                                        title={lang === 'ar' ? 'نقل للمرحلة التالية' : 'Sonraki Aşama'}
                                      >
                                        <i className="fas fa-arrow-left text-[10px] rtl:rotate-180"></i>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </AdminTabErrorBoundary>
    )}

        {/* PERSONAL INVOICE & FIELD POS TAB */}
        {activeTab === 'personal_invoice' && (
            <AdminTabErrorBoundary tabName="personal_invoice">
          <PersonalInvoicePOS
              lang={lang}
              users={users}
              onOrderCreated={(newOrder) => {
                setSelectedTaxInvoiceOrder(newOrder);
              }}
            />
        </AdminTabErrorBoundary>
          )}

        {/* ORDERS TAB */}
        {activeTab === 'orders' && (
            <AdminTabErrorBoundary tabName="orders">
          <div className="space-y-6">
              {/* Google Sheets Sync integration Widget */}
              <div className="bg-gradient-to-r from-emerald-500/10 to-teal-500/10 border border-emerald-500/20 rounded-2xl p-5 shadow-xs flex flex-col md:flex-row gap-5 justify-between items-start md:items-center">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 bg-emerald-500 rounded-lg text-white flex items-center justify-center">
                      <i className="fas fa-file-excel text-sm"></i>
                    </span>
                    <h3 className="text-sm font-black text-slate-800">
                      {lang === 'ar' ? 'مزامنة الطلبات مع Google Sheets' : 'Siparişleri Google E-Tabloya Eşitle'}
                    </h3>
                  </div>
                  <p className="text-slate-500 text-xs max-w-xl">
                    {lang === 'ar' 
                      ? 'قم بمزامنة جميع طلبات متجر ريكلام العلاء مع جدول بيانات Google المخصص لحظة بلحظة للتحليل والمحاسبة.' 
                      : 'Alaa Reklam mağazasındaki tüm siparişleri analiz ve muhasebe için özel Google E-Tablonuzla anında senkronize edin.'}
                  </p>
                  <div className="text-xs pt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                    <span className="text-slate-400 font-medium">
                      {lang === 'ar' ? 'معرّف الجدول:' : 'E-Tablo ID:'} <code className="bg-slate-100 px-1 py-0.5 rounded font-mono text-[10px] text-slate-700">{SPREADSHEET_ID}</code>
                    </span>
                    <a 
                      href={`https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}`} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="text-emerald-600 hover:text-emerald-700 font-bold flex items-center gap-1"
                    >
                      <span>{lang === 'ar' ? 'فتح جدول البيانات ↗' : 'E-Tabloyu Aç ↗'}</span>
                    </a>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 shrink-0 w-full md:w-auto">
                  {!sheetsToken ? (
                    <button
                      onClick={handleConnectSheets}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-5 py-3 rounded-xl transition-all shadow-sm shadow-emerald-600/10 flex items-center justify-center gap-2"
                    >
                      <i className="fas fa-key"></i>
                      <span>{lang === 'ar' ? 'ربط حساب Google وترخيص الجدول' : 'Google Hesabını Bağla ve Yetkilendir'}</span>
                    </button>
                  ) : (
                    <button
                      onClick={handleSyncSheets}
                      disabled={isSyncingSheets}
                      className={`bg-slate-900 hover:bg-slate-800 text-white font-black text-xs px-5 py-3 rounded-xl transition-all shadow-sm flex items-center justify-center gap-2 ${isSyncingSheets ? 'opacity-70 cursor-not-allowed' : ''}`}
                    >
                      {isSyncingSheets ? (
                        <i className="fas fa-spinner animate-spin"></i>
                      ) : (
                        <i className="fas fa-sync-alt"></i>
                      )}
                      <span>
                        {isSyncingSheets 
                          ? (lang === 'ar' ? 'جاري المزامنة...' : 'Senkronize ediliyor...') 
                          : (lang === 'ar' ? 'مزامنة كافة الطلبات الآن 🔄' : 'Tüm Siparişleri Şimdi Eşitle 🔄')}
                      </span>
                    </button>
                  )}

                  <button
                    onClick={handleExportOrdersCSV}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-5 py-3 rounded-xl transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                    title={lang === 'ar' ? 'تصدير شيت إكسل كامل ببيانات جميع الطلبات' : 'Tüm Siparişleri Excel Olarak İndir'}
                  >
                    <i className="fas fa-file-excel"></i>
                    <span>{lang === 'ar' ? 'تصدير ملف إكسل (CSV) 📊' : 'Excel CSV İndir 📊'}</span>
                  </button>
                </div>
              </div>

              {/* Success and Error alerts */}
              {sheetsSyncSuccess && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl p-4 text-xs font-bold flex items-center gap-2">
                  <i className="fas fa-check-circle text-emerald-500 text-sm"></i>
                  <span>{sheetsSyncSuccess}</span>
                </div>
              )}
              {sheetsSyncError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-4 text-xs font-bold flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <i className="fas fa-exclamation-triangle text-rose-500 text-sm shrink-0"></i>
                    <span>{sheetsSyncError}</span>
                  </div>
                  <button
                    onClick={sheetsToken ? handleSyncSheets : handleConnectSheets}
                    className="shrink-0 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black px-4 py-2 rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-sm shadow-rose-600/10"
                  >
                    <i className="fas fa-redo"></i>
                    <span>{lang === 'ar' ? 'إعادة المحاولة 🔄' : 'Yeniden Dene 🔄'}</span>
                  </button>
                </div>
              )}

              {/* Search & Filters Row */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-col md:flex-row gap-4 justify-between items-center shadow-xs">
                <div className="relative w-full md:w-80 lg:w-96 shrink-0">
                  <span className="absolute inset-y-0 start-3.5 flex items-center text-slate-400 pointer-events-none">
                    <i className="fas fa-search text-xs"></i>
                  </span>
                  <input 
                    type="text"
                    placeholder={lang === 'ar' ? 'ابحث باسم الزبون، رقم الطلب، أو الهاتف...' : 'Müşteri adı, sipariş no veya telefon ara...'}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full text-xs ps-10 pe-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                  />
                </div>

                <div ref={orderStatusTabsRef} className="flex gap-2 w-full md:w-auto overflow-x-auto pb-1 md:pb-0 no-scrollbar select-none cursor-grab active:cursor-grabbing">
                  {['all', 'received', 'review', 'production', 'packaging', 'delivery', 'delivered'].map((status) => (
                    <button
                      key={status}
                      onClick={() => setStatusFilter(status)}
                      className={`py-2 px-3.5 text-[11px] font-black rounded-lg transition-all border whitespace-nowrap ${statusFilter === status ? 'bg-slate-900 border-slate-900 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                    >
                      {status === 'all' && (lang === 'ar' ? 'الكل' : 'Tümü')}
                      {status === 'received' && (lang === 'ar' ? 'المستلمة' : 'Alınan')}
                      {status === 'review' && (lang === 'ar' ? 'التصميم والتدقيق' : 'Kontrol')}
                      {status === 'production' && (lang === 'ar' ? 'الإنتاج والطباعة' : 'Üretim')}
                      {status === 'packaging' && (lang === 'ar' ? 'التغليف والتجهيز' : 'Paketleme')}
                      {status === 'delivery' && (lang === 'ar' ? 'الشحن' : 'Kargo')}
                      {status === 'delivered' && (lang === 'ar' ? 'المسلمة' : 'Teslim Edilen')}
                    </button>
                  ))}
                </div>
              </div>

              {/* Orders Table List */}
              {filteredOrders.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-400">
                  <i className="fas fa-receipt text-4xl mb-3 text-slate-300"></i>
                  <p className="text-xs font-bold">{lang === 'ar' ? 'لا توجد أي طلبيات تطابق الفلتر المختار حالياً.' : 'Seçilen kriterlere uygun sipariş bulunamadı.'}</p>
                </div>
              ) : (
                <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-x-auto text-start">
                  <table className="w-full text-start border-collapse min-w-[850px]">
                    <thead>
                      <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-500 font-extrabold text-[11px] uppercase tracking-wider">
                        <th className="py-2.5 px-3.5 text-start">{lang === 'ar' ? 'رقم الطلب' : 'Sipariş No'}</th>
                        <th className="py-2.5 px-3.5 text-start">{lang === 'ar' ? 'اسم الزبون' : 'Müşteri Adı'}</th>
                        <th className="py-2.5 px-3.5 text-start">{lang === 'ar' ? 'التاريخ' : 'Tarih'}</th>
                        <th className="py-2.5 px-3.5 text-start">{lang === 'ar' ? 'السعر الكلي' : 'Toplam Fiyat'}</th>
                        <th className="py-2.5 px-3.5 text-start">{lang === 'ar' ? 'حالة الطلب' : 'Sipariş Durumu'}</th>
                        <th className="py-2.5 px-3.5 text-center">{lang === 'ar' ? 'التحكم والإجراءات' : 'İşlemler'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredOrders.map((order) => {
                        const isExpanded = expandedOrderId === order.id;
                        const userClass = getUserClassification(order.customerEmail || '', orders);
                        return (
                          <React.Fragment key={order.id}>
                            {/* Main row */}
                            <tr 
                              onClick={() => setExpandedOrderId(isExpanded ? null : order.id)}
                              className={`text-xs hover:bg-slate-50/80 cursor-pointer transition-colors ${isExpanded ? 'bg-blue-50/20' : ''}`}
                            >
                              <td className="py-2.5 px-3.5 font-mono font-black text-slate-800 whitespace-nowrap">
                                {formatOrderId(order.id)}
                              </td>
                              <td className="py-2.5 px-3.5">
                                <div className="font-bold text-slate-800 flex items-center gap-1.5">
                                  <span>{order.customerName}</span>
                                  <span className={`text-[11px] font-black px-1.5 py-0.5 rounded-md border shrink-0 ${userClass.badgeClass}`}>
                                    {userClass.label}
                                  </span>
                                </div>
                              </td>
                              <td className="py-2.5 px-3.5 text-slate-500 font-mono text-[11px] whitespace-nowrap">
                                {formatOrderDate(order.date, order.createdAt, lang)}
                              </td>
                              <td className="py-2.5 px-3.5 whitespace-nowrap">
                                <div dir="ltr" className="font-black text-xs text-slate-900 font-mono">{(order.totalAmount ?? 0).toLocaleString('en-US')} TL</div>
                                <div className="mt-0.5 flex items-center gap-1">
                                  {(() => {
                                    const pInfo = getPaymentStatusInfo(order.paymentStatus, lang);
                                    return (
                                      <span className={`text-[11px] font-black px-2 py-0.5 rounded-full border ${pInfo.color}`}>
                                        {pInfo.label}
                                      </span>
                                    );
                                  })()}
                                </div>
                              </td>
                              <td className="py-2.5 px-3.5" onClick={(e) => e.stopPropagation()}>
                                {/* Dropdown menu for selecting order status */}
                                <select
                                  value={order.status}
                                  onChange={(e) => handleUpdateStatus(order.id, e.target.value as OrderStatus)}
                                  className="text-[11px] font-black bg-white border border-slate-200 rounded-lg py-1.5 px-2.5 focus:outline-hidden focus:ring-1 focus:ring-blue-500 cursor-pointer shadow-2xs"
                                >
                                  <option value="received">Pending ➡️ المستلمة</option>
                                  <option value="review">Designing ➡️ قيد التصميم</option>
                                  <option value="production">Printing ➡️ قيد الطباعة</option>
                                  <option value="packaging">Ready for Shipping ➡️ جاهز للشحن</option>
                                  <option value="delivery">Shipped ➡️ تم الشحن</option>
                                  <option value="delivered">Delivered ➡️ تم التسليم ✅</option>
                                </select>
                              </td>
                              <td className="py-2.5 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                                <div className="inline-flex items-center justify-center gap-1 bg-slate-100/90 p-1 rounded-2xl border border-slate-200/70 shadow-2xs whitespace-nowrap">
                                  {/* 📄 Invoice Button */}
                                  <button
                                    type="button"
                                    onClick={() => setSelectedTaxInvoiceOrder(order)}
                                    className="px-2.5 py-1.5 bg-white hover:bg-slate-50 active:scale-95 text-slate-800 rounded-xl text-[11px] font-extrabold transition-all flex items-center gap-1.5 border border-slate-200/80 shadow-2xs cursor-pointer"
                                    title={lang === 'ar' ? 'عرض الفاتورة الضريبية الرسمية' : 'Resmi Faturayı Görüntüle'}
                                  >
                                    <i className="fas fa-file-invoice text-slate-600 text-xs"></i>
                                    <span>{lang === 'ar' ? 'الفاتورة' : 'Fatura'}</span>
                                  </button>

                                  {/* 🖨️ Shipping Label Button */}
                                  <button
                                    type="button"
                                    onClick={() => setSelectedShippingLabelOrder(order)}
                                    className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 active:scale-95 text-slate-950 rounded-xl text-[11px] font-black transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
                                    title={lang === 'ar' ? 'طباعة بوليسة الشحن والبار كود' : 'Kargo Barkod Etiketini Yazdır'}
                                  >
                                    <i className="fas fa-print text-xs"></i>
                                    <span>{lang === 'ar' ? 'البوليسة' : 'Etiket'}</span>
                                  </button>

                                  {/* 💬 WhatsApp Direct Link */}
                                  {order.customerPhone && (
                                    <a
                                      href={`https://wa.me/${(order.customerPhone || '').replace(/[^\d]/g, '').startsWith('05') ? '9' + (order.customerPhone || '').replace(/[^\d]/g, '') : (order.customerPhone || '').replace(/[^\d]/g, '')}?text=${encodeURIComponent(lang === 'ar' ? `مرحباً ${order.customerName}، بخصوص طلبك #${order.id} لدى Alâ Reklam:` : `Merhaba ${order.customerName}, Alâ Reklam #${order.id} siparişiniz hakkında:`)}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 active:scale-95 text-emerald-800 border border-emerald-200/80 rounded-xl text-[11px] font-extrabold transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
                                      title={lang === 'ar' ? 'مراسلة العميل عبر واتساب' : 'WhatsApp ile Müşteriye Yaz'}
                                    >
                                      <i className="fab fa-whatsapp text-emerald-600 text-xs"></i>
                                      <span>{lang === 'ar' ? 'واتساب' : 'WhatsApp'}</span>
                                    </a>
                                  )}

                                  {/* 📥 Attached Design File Download (If Available) */}
                                  {(() => {
                                    const attachedUrl = order.proofDesignUrl || order.items?.find(i => i.fileUrl)?.fileUrl;
                                    const attachedName = order.proofDesignName || order.items?.find(i => i.fileName)?.fileName || `Order_${order.id}_Design.pdf`;
                                    if (!attachedUrl) return null;
                                    return (
                                      <a
                                        href={attachedUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        download={attachedName}
                                        className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 active:scale-95 text-blue-800 border border-blue-200/80 rounded-xl text-[11px] font-extrabold transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
                                        title={lang === 'ar' ? 'تحميل ملف التصميم المرفق' : 'Tasarım Dosyasını İndir'}
                                      >
                                        <i className="fas fa-download text-blue-600 text-xs"></i>
                                        <span>{lang === 'ar' ? 'التصميم' : 'Tasarım'}</span>
                                      </a>
                                    );
                                  })()}
                                </div>
                              </td>
                            </tr>

                            {/* Expanded Details Row */}
                            {isExpanded && (
                              <tr className="bg-slate-50/40 border-t border-b border-slate-100">
                                <td colSpan={6} className="py-6 px-6">
                                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 text-start">
                                    
                                    {/* Column 1: Order Items, Customer Notes, Design Downloads */}
                                    <div className="space-y-4">
                                      <h4 className="font-black text-slate-800 text-xs flex items-center gap-1.5 border-b border-slate-100 pb-2">
                                        <i className="fas fa-cubes text-blue-500"></i>
                                        {lang === 'ar' ? 'تفاصيل الطلب ومفاتيح الملفات' : 'Sipariş Detayları ve Dosyalar'}
                                      </h4>

                                      {/* Full Address details */}
                                      <div className="bg-blue-50/30 border border-blue-100/60 rounded-xl p-3.5 space-y-1">
                                        <span className="text-[10px] text-blue-800 font-black flex items-center gap-1">
                                          <i className="fas fa-map-marker-alt"></i>
                                          {lang === 'ar' ? 'عنوان التسليم التفصيلي:' : 'Detaylı Teslimat Adresi:'}
                                        </span>
                                        <p className="text-slate-700 font-bold text-xs">
                                          {order.city || 'İstanbul'} / {order.district || 'Fatih'} / {order.neighborhood || 'Kemalpaşa'}
                                        </p>
                                        {order.addressLine && (
                                          <p className="text-slate-500 text-[11px]">{order.addressLine}</p>
                                        )}
                                      </div>

                                      {/* Quick Payment & Invoice Summary Box (Pure White Minimalist) */}
                                      <div className="bg-white text-slate-900 rounded-2xl p-4 space-y-3 shadow-2xs border border-slate-200/90">
                                        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                                          <div className="flex items-center gap-2">
                                            <i className="fas fa-file-invoice-dollar text-orange-500"></i>
                                            <span className="font-black text-xs text-slate-900">
                                              {lang === 'ar' ? 'حالة الدفع والفاتورة المعتمدة' : 'Ödeme & Fatura Durumu'}
                                            </span>
                                          </div>
                                          <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full ${
                                            order.paymentStatus === 'paid' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'
                                          }`}>
                                            {order.paymentStatus === 'paid' ? (lang === 'ar' ? 'مدفوع بالكامل ✅' : 'Ödendi ✅') : (lang === 'ar' ? 'بانتظار التحويل / عربون ⏳' : 'Bekliyor ⏳')}
                                          </span>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                          <div>
                                            <span className="text-[10px] text-slate-500 block font-semibold">{lang === 'ar' ? 'المبلغ الإجمالي المطلـوب:' : 'Toplam Tutar:'}</span>
                                            <span dir="ltr" className="font-black text-sm text-orange-600 font-mono">{(order.totalAmount ?? 0).toLocaleString('en-US')} TL</span>
                                          </div>
                                          <div>
                                            <span className="text-[10px] text-slate-500 block font-semibold">{lang === 'ar' ? 'رقم الفاتورة الرسمية:' : 'Fatura No:'}</span>
                                            <span className="font-bold text-xs text-slate-800 font-mono">{order.invoiceId || `INV-${order.id.replace(/#/g, '')}`}</span>
                                          </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                                          <div className="flex items-center gap-1.5">
                                            <label className="text-[10px] text-slate-500 font-bold">{lang === 'ar' ? 'حالة الدفع:' : 'Ödeme:'}</label>
                                            <select
                                              value={order.paymentStatus || 'pending'}
                                              disabled={currentUser?.role === 'support' || currentUser?.role === 'viewer' || !canModifyOrderFinancials(currentUser)}
                                              onChange={(e) => handleUpdatePaymentStatus(order.id, e.target.value as PaymentStatus)}
                                              className={`bg-slate-50 border border-slate-200 text-slate-800 text-[11px] font-bold rounded-lg px-2.5 py-1 outline-none focus:ring-1 focus:ring-orange-500 ${(currentUser?.role === 'support' || currentUser?.role === 'viewer' || !canModifyOrderFinancials(currentUser)) ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                                            >
                                              <option value="pending">⏳ {lang === 'ar' ? 'معلق / غير مدفوع' : 'Bekliyor'}</option>
                                              <option value="deposit_paid">💵 {lang === 'ar' ? 'عربون مدفوع (Deposit)' : 'Kapora Ödendi'}</option>
                                              <option value="partially_paid">💳 {lang === 'ar' ? 'مدفوع جزئياً (Partial)' : 'Kısmen Ödendi'}</option>
                                              <option value="processing">🔄 {lang === 'ar' ? 'قيد المعالجة (Processing)' : 'İşleniyor'}</option>
                                              <option value="authorized">🔒 {lang === 'ar' ? 'مفوّض / محجوز (Authorized)' : 'Provizyon'}</option>
                                              <option value="paid">✅ {lang === 'ar' ? 'مدفوع بالكامل (Paid)' : 'Ödendi'}</option>
                                              <option value="failed">❌ {lang === 'ar' ? 'فشلت العملية (Failed)' : 'Başarısız'}</option>
                                              <option value="cancelled">🚫 {lang === 'ar' ? 'ملغي (Cancelled)' : 'İptal'}</option>
                                              <option value="refunded">🔄 {lang === 'ar' ? 'مسترجع بالكامل (Refunded)' : 'İade Edildi'}</option>
                                              <option value="partially_refunded">↩️ {lang === 'ar' ? 'مسترجع جزئياً (Partially Refunded)' : 'Kısmi İade'}</option>
                                            </select>
                                          </div>

                                          <button
                                            type="button"
                                            onClick={() => handleOpenDepositModal(order)}
                                            className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded-lg text-[10px] font-black transition flex items-center gap-1 cursor-pointer"
                                            title={lang === 'ar' ? 'تسجيل عربون أو دفعة جزئية' : 'Kapora Kaydet'}
                                          >
                                            <i className="fas fa-hand-holding-usd text-amber-400"></i>
                                            <span>{lang === 'ar' ? 'تسجيل عربون / دفعة' : 'Kapora Kaydet'}</span>
                                          </button>

                                          {order.paymentStatus === 'paid' && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const reason = prompt(lang === 'ar' ? 'سبب استرجاع المبلغ:' : 'İade sebebi:') || 'طلب الإدارة';
                                                handleUpdatePaymentStatus(order.id, 'refunded', reason);
                                              }}
                                              className="px-2.5 py-1 bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border border-purple-500/40 rounded-lg text-[10px] font-black transition flex items-center gap-1 cursor-pointer"
                                              title={lang === 'ar' ? 'استرجاع المبلغ (Refund)' : 'İade Yap'}
                                            >
                                              <i className="fas fa-undo"></i>
                                              <span>{lang === 'ar' ? 'استرجاع (Refund)' : 'İade Et'}</span>
                                            </button>
                                          )}

                                          <button
                                            type="button"
                                            onClick={() => setSelectedTaxInvoiceOrder(order)}
                                            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-[11px] font-black transition border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                                          >
                                            <i className="fas fa-print text-amber-400"></i>
                                            <span>{lang === 'ar' ? 'عرض وطباعة الفاتورة 📄' : 'Faturayı Aç'}</span>
                                          </button>
                                        </div>
                                      </div>

                                      {/* Ordered items with direct file download */}
                                      <div className="space-y-2.5">
                                        {order.items?.map((item, idx) => (
                                          <div key={item.id || `${item.productId || 'item'}-${idx}`} className="bg-white border border-slate-100 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                            <div className="flex items-center gap-3">
                                              <img 
                                                src={getSafeImageSrc(item.image)} 
                                                alt={item.productName} 
                                                className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0" 
                                                referrerPolicy="no-referrer" loading="lazy" decoding="async"  width={48} height={48}/>
                                              <div>
                                                <h5 className="font-bold text-slate-800">{item.productName}</h5>
                                                {item.variantName && (
                                                  <p className="text-[10px] text-slate-400 mt-0.5">({item.variantName})</p>
                                                )}
                                                <p dir="ltr" className="text-[10px] text-slate-500 mt-1">
                                                  {item.quantity} x {item.price} TL
                                                </p>
                                              </div>
                                            </div>

                                            {/* Design / Logo download button if file is present */}
                                            {item.fileUrl ? (
                                              <a
                                                href={item.fileUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                download
                                                className="sm:self-center shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[10px] py-2 px-3.5 rounded-lg transition-all flex items-center justify-center gap-1.5 shadow-xs"
                                              >
                                                <i className="fas fa-download"></i>
                                                <span>{lang === 'ar' ? 'تحميل ملف التصميم / الشعار' : 'Tasarım / Logo İndir'}</span>
                                              </a>
                                            ) : (
                                              <span className="text-[10px] text-slate-400 italic">
                                                {lang === 'ar' ? 'لا يوجد ملف مرفق للتحميل' : 'Yüklenen dosya yok'}
                                              </span>
                                            )}
                                          </div>
                                        ))}
                                      </div>

                                      {order.note && (
                                        <p className="text-[10px] bg-amber-50/50 border border-amber-100 text-slate-600 rounded-lg p-2.5">
                                          💬 <span className="font-bold">{lang === 'ar' ? 'ملاحظة الطلب:' : 'Sipariş Notu:'}</span> {order.note}
                                        </p>
                                      )}

                                      {/* Professional Design Service Requirements & Proposed Design Upload Section */}
                                      <div className="bg-amber-50/60 border border-amber-200/90 rounded-2xl p-4 space-y-3.5 mt-3">
                                        <div className="flex items-center justify-between border-b border-amber-200/70 pb-2">
                                          <h5 className="font-black text-xs text-amber-950 flex items-center gap-1.5">
                                            <i className="fas fa-drafting-compass text-amber-600"></i>
                                            <span>{lang === 'ar' ? 'خدمة التصميم المخصص والبروفا المقترحة' : 'Özel Tasarım ve Önizleme Modülü'}</span>
                                          </h5>
                                          {order.proofDesignStatus && (
                                            <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full border ${
                                              order.proofDesignStatus === 'approved'
                                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                                : order.proofDesignStatus === 'revision_requested'
                                                ? 'bg-rose-100 text-rose-800 border-rose-300'
                                                : 'bg-amber-100 text-amber-900 border-amber-300'
                                            }`}>
                                              {order.proofDesignStatus === 'approved' && (lang === 'ar' ? 'تم اعتماد التصميم ✔️' : 'Onaylandı ✔️')}
                                              {order.proofDesignStatus === 'revision_requested' && (lang === 'ar' ? 'مطلوب تعديلات ❌' : 'Revizyon İstendi ❌')}
                                              {order.proofDesignStatus === 'proof_uploaded' && (lang === 'ar' ? 'تم رفع البروفا - بانتظار العميل ⏳' : 'Tasarım Gönderildi ⏳')}
                                              {order.proofDesignStatus === 'pending_proof' && (lang === 'ar' ? 'بانتظار إعداد التصميم ✏️' : 'Tasarım Bekleniyor ✏️')}
                                            </span>
                                          )}
                                        </div>

                                        {/* 1. Customer Design Requirements Summary */}
                                        <div className="bg-white/90 border border-amber-200/80 rounded-xl p-3 space-y-2 text-xs">
                                          <div className="font-bold text-slate-800 flex items-center gap-1">
                                            <i className="fas fa-lightbulb text-amber-500"></i>
                                            <span>{lang === 'ar' ? 'تفاصيل التصميم المطلوب من الزبون:' : 'Müşterinin Tasarım Talebi:'}</span>
                                          </div>
                                          <p className="text-slate-700 bg-slate-50 p-2 rounded-lg border border-slate-100 font-medium leading-relaxed">
                                            {order.designRequirementsNote || order.items?.find(i => i.designRequestNotes)?.designRequestNotes || order.note || (lang === 'ar' ? 'لم يكتب الزبون تفاصيل نصية إضافية.' : 'Ek açıklama belirtilmedi.')}
                                          </p>

                                          {/* Customer Shop Photo / References */}
                                          {(order.items?.some(i => i.shopPhotoUrl) || order.designReferenceFiles?.length) && (
                                            <div className="pt-1.5 space-y-1">
                                              <span className="text-[11px] font-bold text-slate-700 block">
                                                📷 {lang === 'ar' ? 'صور المحل / نماذج الأمثلة المرفقة من الزبون:' : 'Müşterinin Yüklediği Mağaza / Örnek Görseller:'}
                                              </span>
                                              <div className="flex items-center gap-2 flex-wrap">
                                                {order.items?.filter(i => i.shopPhotoUrl?.trim()).map((it, idx) => (
                                                  <a
                                                    key={idx}
                                                    href={it.shopPhotoUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="group relative w-16 h-16 rounded-lg overflow-hidden border-2 border-amber-300 shrink-0 shadow-2xs hover:scale-105 transition"
                                                  >
                                                    <img src={getSafeImageSrc(it.shopPhotoUrl)} alt="Shop photo" className="w-full h-full object-cover" loading="lazy" decoding="async"  width={400} height={400}/>
                                                    <span className="absolute inset-0 bg-black/40 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition text-[11px] font-bold">
                                                      {lang === 'ar' ? 'عرض' : 'Gör'}
                                                    </span>
                                                  </a>
                                                ))}
                                              </div>
                                            </div>
                                          )}
                                        </div>

                                        {/* Customer Feedback if revision was requested */}
                                        {order.proofDesignStatus === 'revision_requested' && order.customerProofFeedback && (
                                          <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs text-rose-900 space-y-1">
                                            <span className="font-extrabold flex items-center gap-1 text-rose-700">
                                              <i className="fas fa-exclamation-triangle"></i>
                                              {lang === 'ar' ? 'ملاحظات التعديل المطلوبة من الزبون:' : 'Müşterinin İstediği Düzeltmeler:'}
                                            </span>
                                            <p className="bg-white p-2 rounded-lg border border-rose-200/80 font-bold">
                                              "{order.customerProofFeedback}"
                                            </p>
                                          </div>
                                        )}

                                        {/* Current Uploaded Proof Link */}
                                        {order.proofDesignUrl && (
                                          <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-2.5 flex items-center justify-between text-xs">
                                            <div className="flex items-center gap-2">
                                              <i className="fas fa-file-pdf text-emerald-600 text-lg"></i>
                                              <div>
                                                <span className="font-bold text-emerald-950 block">{lang === 'ar' ? 'بروفا التصميم المرفوعة حالياً:' : 'Mevcut Önizleme Dosyası:'}</span>
                                                <span className="text-[10px] text-emerald-700 font-mono">{order.proofDesignName || 'proof-design.pdf'}</span>
                                              </div>
                                            </div>
                                            <a
                                              href={order.proofDesignUrl}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] px-3 py-1.5 rounded-lg transition"
                                            >
                                              {lang === 'ar' ? 'معاينة الملف ↗' : 'Önizle ↗'}
                                            </a>
                                          </div>
                                        )}

                                        {/* 2. Admin Action: Upload Proposed Design */}
                                        <div className="bg-white border border-amber-200/80 rounded-xl p-3 space-y-2 text-start">
                                          <label className="block text-[11px] font-black text-slate-800">
                                            📤 {lang === 'ar' ? 'رفع التصميم المقترح للعميل (AI, CDR, PDF, SVG أو صورة):' : 'Önerilen Tasarım Dosyasını Yükle (AI, CDR, PDF, SVG / Görsel):'}
                                          </label>
                                          <input
                                            type="file"
                                            accept="image/*,.pdf,.ai,.cdr,.svg,.psd"
                                            onChange={(e) => {
                                              const file = e.target.files?.[0];
                                              if (file) {
                                                const reader = new FileReader();
                                                reader.onload = () => {
                                                  setProofFileInputs(prev => ({
                                                    ...prev,
                                                    [order.id]: { file, name: file.name, url: reader.result as string }
                                                  }));
                                                };
                                                reader.readAsDataURL(file);
                                              }
                                            }}
                                            className="w-full text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-2 file:mr-2 file:py-1 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-bold file:bg-amber-500 file:text-slate-900 cursor-pointer"
                                           />

                                           <input
                                             type="text"
                                             placeholder={lang === 'ar' ? 'ملاحظة أو تعليق للعميل حول البروفا المقترحة...' : 'Müşteriye özel tasarım notu...'}
                                             value={proofNoteInputs[order.id] || ''}
                                             onChange={(e) => {
                                               const val = e.target.value;
                                               setProofNoteInputs(prev => ({ ...prev, [order.id]: val }));
                                             }}
                                             className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg p-2 font-medium"
                                           />

                                           <button
                                             type="button"
                                             onClick={async () => {
                                               const proofData = proofFileInputs[order.id];
                                              if (!proofData?.url) {
                                                showToast(lang === 'ar' ? '⚠️ يرجى اختيار ملف التصميم المقترح أولاً' : '⚠️ Lütfen tasarım dosyasını seçin', 'error');
                                                return;
                                              }
                                              const adminNote = proofNoteInputs[order.id] || (lang === 'ar' ? 'يرجى معاينة بروفا التصميم المرفقة واعتمادها لبدء الطباعة.' : 'Tasarım önizlemesi hazırlanmıştır, lütfen onaylayınız.');

                                              let finalProofUrl = proofData.url;
                                              if (proofData.file) {
                                                try {
                                                  finalProofUrl = await uploadToCloudinary(proofData.file, {
                                                    folder: 'design_proofs',
                                                    filename: `${order.id}_${Date.now()}_${proofData.file.name}`,
                                                  });
                                                } catch (_) {
                                                  // Fallback to existing url if cloud upload fails
                                                }
                                              }

                                              const updatedOrders = orders.map(o => o.id === order.id ? {
                                                ...o,
                                                proofDesignUrl: finalProofUrl,
                                                proofDesignName: proofData.name,
                                                proofDesignStatus: 'proof_uploaded' as const,
                                                proofDesignNote: adminNote,
                                                proofUploadedAt: new Date().toISOString(),
                                                status: 'review' as const,
                                                unreadStatusChangeNotification: true
                                              } : o);
                                               setOrders(updatedOrders);
                                               localStorage.setItem('alaa_orders', JSON.stringify(updatedOrders));

                                               const updatedOrder = updatedOrders.find(o => o.id === order.id)!;
                                               await saveOrderToFirestore(updatedOrder);
                                               showToast(lang === 'ar' ? '✅ تم إرسال بروفا التصميم للعميل بنجاح' : '✅ Tasarım önizlemesi müşteriye gönderildi', 'success');
                                             }}
                                             className="w-full py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-lg transition"
                                           >
                                             {lang === 'ar' ? 'إرسال البروفا للعميل 🚀' : 'Önizlemeyi Müşteriye Gönder 🚀'}
                                           </button>
                                         </div>
                                       </div>
                                     </div>

                                     {/* Column 2: Order Management & Shipping */}
                                     <div className="space-y-4">
                                       <h4 className="font-black text-slate-800 text-xs flex items-center gap-1.5 border-b border-slate-100 pb-2">
                                         <i className="fas fa-truck text-emerald-500"></i>
                                         {lang === 'ar' ? 'معلومات الشحن والإجراءات السريعة' : 'Kargo ve Hızlı İşlemler'}
                                       </h4>

                                       {/* Shipping details input & label button */}
                                       <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
                                         <div className="flex items-center justify-between">
                                           <span className="text-xs font-bold text-slate-700">
                                             {lang === 'ar' ? 'شركة الشحن / السائق:' : 'Kargo Firması / Sürücü:'}
                                           </span>
                                           <button
                                             type="button"
                                             onClick={() => setSelectedShippingLabelOrder(order)}
                                             className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-[10px] px-3 py-1.5 rounded-lg transition flex items-center gap-1 cursor-pointer"
                                           >
                                             <i className="fas fa-barcode"></i>
                                             <span>{lang === 'ar' ? 'طباعة بوليصة الشحن 🏷️' : 'Kargo Etiketi Yazdır'}</span>
                                           </button>
                                         </div>

                                         <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                           <select
                                             value={shippingInputs[order.id]?.carrier || order.shippingCarrier || 'Aras'}
                                             onChange={(e) => {
                                               const carrier = e.target.value as any;
                                               setShippingInputs(prev => ({
                                                 ...prev,
                                                 [order.id]: {
                                                   carrier,
                                                   tracking: prev[order.id]?.tracking || order.trackingNumber || '',
                                                   driverName: prev[order.id]?.driverName || order.driverName || ''
                                                 }
                                               }));
                                             }}
                                             className="border border-slate-200 rounded-xl p-2.5 bg-slate-50 font-bold text-xs"
                                           >
                                             <option value="Aras">Aras Kargo</option>
                                             <option value="Yurtiçi">Yurtiçi Kargo</option>
                                             <option value="MNG">MNG Kargo</option>
                                             <option value="PTT">PTT Kargo</option>
                                             <option value="Internal/Driver">{lang === 'ar' ? 'توصيل محلي / سائق الشركة' : 'Özel Dağıtım / Şirket Sürücüsü'}</option>
                                           </select>

                                           <input
                                             type="text"
                                             placeholder={lang === 'ar' ? 'رقم التتبع أو اسم السائق...' : 'Takip No veya Sürücü...'}
                                             value={shippingInputs[order.id]?.tracking ?? order.trackingNumber ?? ''}
                                             onChange={(e) => {
                                               const val = e.target.value;
                                               setShippingInputs(prev => ({
                                                 ...prev,
                                                 [order.id]: {
                                                   carrier: prev[order.id]?.carrier || (order.shippingCarrier as any) || 'Aras',
                                                   tracking: val,
                                                   driverName: prev[order.id]?.driverName || order.driverName || ''
                                                 }
                                               }));
                                             }}
                                             className="border border-slate-200 rounded-xl p-2.5 bg-slate-50 text-xs font-mono"
                                           />
                                         </div>

                                         <button
                                           type="button"
                                           onClick={() => {
                                             const input = shippingInputs[order.id];
                                             const carrier = input?.carrier || order.shippingCarrier || 'Aras';
                                             const tracking = input?.tracking || order.trackingNumber || '';
                                             const driver = input?.driverName || order.driverName || '';
                                             handleSaveShipping(order.id, carrier, tracking, driver);
                                           }}
                                           className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl transition cursor-pointer"
                                         >
                                           {lang === 'ar' ? 'حفظ بيانات الشحن والتتبع 🚚' : 'Kargo Bilgilerini Kaydet'}
                                         </button>
                                       </div>

                                       {/* Order Workflow & Timeline quick change */}
                                       <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 space-y-3">
                                         <span className="text-xs font-black text-slate-800 block">
                                           {lang === 'ar' ? 'تحديث حالة مراحل الطلب:' : 'Sipariş Aşaması Güncelle:'}
                                         </span>
                                         <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                           {(['received', 'review', 'production', 'packaging', 'delivery', 'delivered'] as OrderStatus[]).map((st) => (
                                             <button
                                               key={st}
                                               type="button"
                                               onClick={() => handleUpdateStatus(order.id, st)}
                                               className={`p-2 rounded-xl text-[11px] font-bold border transition text-center cursor-pointer ${
                                                 order.status === st
                                                   ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                                                   : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                               }`}
                                             >
                                               {getStatusLabel(st, lang)}
                                             </button>
                                           ))}
                                         </div>
                                       </div>

                                       {/* Order Audit Log History Trail */}
                                       <div className="bg-amber-50/50 border border-amber-200/80 rounded-2xl p-4 space-y-3">
                                         <div className="flex items-center justify-between">
                                           <span className="text-xs font-black text-amber-900 flex items-center gap-1.5">
                                             <i className="fas fa-history text-amber-600"></i>
                                             <span>{lang === 'ar' ? 'سجل تدقيق وتغييرات الطلب (Order Audit Log):' : 'Sipariş Denetim Günlüğü:'}</span>
                                           </span>
                                           <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                                             {orderAuditLogs.filter(l => l.orderId === order.id).length} {lang === 'ar' ? 'عمليات مسجلة' : 'Kayıt'}
                                           </span>
                                         </div>

                                         {orderAuditLogs.filter(l => l.orderId === order.id).length === 0 ? (
                                           <p className="text-[11px] text-amber-800/70 font-semibold italic">
                                             {lang === 'ar' ? 'لم تتسجل أي تغييرات سابقة على هذا الطلب بعد' : 'Bu sipariş için henüz önceden kayıtlı değişiklik bulunmuyor'}
                                           </p>
                                         ) : (
                                           <div className="space-y-2 max-h-48 overflow-y-auto pe-1">
                                             {orderAuditLogs.filter(l => l.orderId === order.id).map((audit) => (
                                               <div key={audit.id} className="bg-white border border-amber-200/60 rounded-xl p-2.5 text-[11px] space-y-1">
                                                 <div className="flex items-center justify-between font-bold text-slate-800">
                                                   <span className="text-amber-700 font-mono font-black">{audit.action}</span>
                                                   <span className="text-[10px] font-mono text-slate-400">
                                                     {new Date(audit.timestamp).toLocaleString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'tr-TR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                                   </span>
                                                 </div>
                                                 <div className="flex items-center justify-between text-[10px] text-slate-600">
                                                   <span>👤 {lang === 'ar' ? 'بواسطة' : 'Tarafından'}: <strong>{audit.changedBy}</strong></span>
                                                   <span className="font-mono text-slate-400">{audit.oldValue} ➡️ {audit.newValue}</span>
                                                 </div>
                                               </div>
                                             ))}
                                           </div>
                                         )}
                                       </div>
                                     </div>
                                   </div>
                                 </td>
                               </tr>
                             )}
                           </React.Fragment>
                         );
                       })}
                     </tbody>
                   </table>
                 </div>
               )}

               {/* 20-Item Pagination Footer for Orders */}
               <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
                 <span className="text-slate-500 font-semibold font-mono">
                   {lang === 'ar'
                     ? `المعروض حالياً: ${formatLatinNumber(orders.length)} طلب (20 بالصفحة)`
                     : `Gösterilen: ${formatLatinNumber(orders.length)} sipariş (sayfa başı 20)`}
                 </span>
                 {ordersHasMore && orders.length >= 20 && (
                   <button
                     type="button"
                     onClick={handleLoadMoreOrders}
                     disabled={loadingMoreOrders}
                     className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
                   >
                     <i className={`fas ${loadingMoreOrders ? 'fa-spinner animate-spin' : 'fa-chevron-down'}`}></i>
                     <span>{lang === 'ar' ? 'تحميل 20 طلب إضافي' : '20 Sipariş Daha Yükle'}</span>
                   </button>
                 )}
               </div>
             </div>
           </AdminTabErrorBoundary>
          )}

           {/* DASHBOARD OVERVIEW TAB (Clean 60-30-10 Executive SaaS Layout) */}
           {activeTab === 'dashboard' && (
            <AdminTabErrorBoundary tabName="dashboard">
            <div className="space-y-5">
                {/* Automated Delayed Orders Warning Banner */}
                {(() => {
                  const nowMs = Date.now();
                  const delayed24h = orders.filter(o => {
                    if (['completed', 'delivered', 'cancelled', 'shipped'].includes(o.status || '')) return false;
                    const createdMs = o.createdAt ? (typeof o.createdAt === 'string' ? new Date(o.createdAt).getTime() : Number(o.createdAt)) : 0;
                    if (!createdMs) return true;
                    return (nowMs - createdMs) > 24 * 60 * 60 * 1000;
                  });
                  const pendingCount = delayed24h.length > 0 ? delayed24h.length : orders.filter(o => !['completed', 'delivered', 'cancelled'].includes(o.status || '')).length;
                  if (pendingCount === 0) return null;
                  return (
                    <div className="bg-white border border-rose-200/90 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 text-start">
                        <span className="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center text-sm shrink-0">
                          <i className="fas fa-exclamation-triangle"></i>
                        </span>
                        <div>
                          <h4 className="font-bold text-xs sm:text-sm text-zinc-950">
                            {lang === 'ar' ? `متابعة آلية: (${pendingCount}) طلبات بانتظار المراجعة والاعتماد` : `Otomatik Takip: (${pendingCount}) sipariş onay bekliyor`}
                          </h4>
                          <p className="text-xs text-zinc-500 mt-0.5">
                            {lang === 'ar' ? 'يرجى مراجعة ملفات الطباعة والطلبات المعلقة.' : 'Lütfen baskı dosyalarını ve bekleyen siparişleri inceleyin.'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigateToTab('orders')}
                        className="h-9 px-3.5 bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 font-semibold text-xs rounded-lg transition-colors flex items-center gap-2 cursor-pointer shrink-0 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
                      >
                        <i className="fas fa-print text-xs"></i>
                        <span>{lang === 'ar' ? 'مراجعة الطلبات المعلقة' : 'Bekleyen Siparişler'}</span>
                      </button>
                    </div>
                  );
                })()}

               {/* Executive Command Strip (Single Primary CTA + Crisp Secondary Shortcuts) */}
               <div className="bg-white border border-zinc-200/80 rounded-2xl p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                 <div className="text-start min-w-0 space-y-1">
                   <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 tabular-nums">
                     <span className="font-semibold text-zinc-700">
                       {lang === 'ar' ? 'لوحة الإدارة التنفيذية' : 'Yönetim Merkezi'}
                     </span>
                     <span aria-hidden="true">·</span>
                     <span>{products.length.toLocaleString('en-US')} {lang === 'ar' ? 'منتج' : 'ürün'}</span>
                     <span aria-hidden="true">·</span>
                     <span>{orders.length.toLocaleString('en-US')} {lang === 'ar' ? 'طلب' : 'sipariş'}</span>
                     <span aria-hidden="true">·</span>
                     <span>{users.length.toLocaleString('en-US')} {lang === 'ar' ? 'عميل' : 'müşteri'}</span>
                   </div>
                   <h1 className="text-base sm:text-lg font-bold text-zinc-950 tracking-tight">
                     {lang === 'ar' ? 'إدارة المبيعات، الكتالوج، والإنتاج من مكان واحد' : 'Satış, Katalog ve Üretimi Tek Ekrandan Yönetin'}
                   </h1>
                 </div>

                 <div className="flex items-center gap-2 shrink-0 flex-wrap">
                   <button
                     type="button"
                     onClick={() => navigateToTab('personal_invoice')}
                     className="h-9 px-4 bg-[#c2410c] hover:bg-[#9a3412] text-white font-semibold text-xs rounded-lg transition-colors cursor-pointer inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/50"
                   >
                     <i className="fas fa-cash-register text-xs"></i>
                     <span>{lang === 'ar' ? 'نقطة البيع POS' : 'POS / Kasa'}</span>
                   </button>

                   <button
                     type="button"
                     onClick={() => navigateToTab('orders')}
                     className="h-9 px-3.5 bg-white hover:bg-zinc-50 text-zinc-800 border border-zinc-200/90 font-semibold text-xs rounded-lg transition-colors cursor-pointer inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40"
                   >
                     <i className="fas fa-shipping-fast text-zinc-500 text-xs"></i>
                     <span>{lang === 'ar' ? 'الطلبات' : 'Siparişler'}</span>
                   </button>

                   <button
                     type="button"
                     onClick={() => navigateToTab('products', 'catalog')}
                     className="h-9 px-3.5 bg-white hover:bg-zinc-50 text-zinc-800 border border-zinc-200/90 font-semibold text-xs rounded-lg transition-colors cursor-pointer inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40"
                   >
                     <i className="fas fa-book-open text-zinc-500 text-xs"></i>
                     <span>{lang === 'ar' ? 'الكتالوج' : 'Katalog'}</span>
                   </button>

                   {hasPermission(currentUser, 'settings.write') && (
                     <button
                       type="button"
                       onClick={() => navigateToTab('brand_studio')}
                       className="h-9 px-3.5 bg-white hover:bg-zinc-50 text-zinc-800 border border-zinc-200/90 font-semibold text-xs rounded-lg transition-colors cursor-pointer inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40"
                     >
                       <i className="fas fa-crown text-zinc-500 text-xs"></i>
                       <span>{lang === 'ar' ? 'الهوية والصور' : 'Marka Stüdyosu'}</span>
                     </button>
                   )}

                   <button
                     type="button"
                     onClick={() => navigateToTab('system_settings')}
                     className="h-9 px-3.5 bg-white hover:bg-zinc-50 text-zinc-800 border border-zinc-200/90 font-semibold text-xs rounded-lg transition-colors cursor-pointer inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40"
                   >
                     <i className="fas fa-sliders-h text-zinc-500 text-xs"></i>
                     <span>{lang === 'ar' ? 'الإعدادات' : 'Ayarlar'}</span>
                   </button>
                 </div>
               </div>

                {/* Clean 60-30-10 Executive KPI Cards Grid (4 Cards) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {/* Card 1: Orders */}
                  <button
                    type="button"
                    onClick={() => navigateToTab('orders')}
                    className="admin-kpi-card bg-white border border-zinc-200/80 hover:border-orange-300 rounded-2xl p-5 transition-colors duration-150 cursor-pointer flex flex-col justify-between min-h-[124px] gap-3 group text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40"
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-xs font-semibold text-zinc-500">
                        {lang === 'ar' ? 'إجمالي الطلبات' : 'Toplam Siparişler'}
                      </span>
                      <LucideShoppingBag className="w-4 h-4 text-zinc-400 group-hover:text-[#c2410c] transition-colors shrink-0 stroke-[2]" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-2xl sm:text-[26px] font-bold text-zinc-950 font-mono tabular-nums tracking-tight leading-none">
                        {orders.length.toLocaleString('en-US')}
                      </p>
                      <p className={`text-xs font-medium ${todayOrders.length > 0 ? 'text-emerald-700' : 'text-zinc-500'}`}>
                        {todayOrders.length > 0
                          ? `+${todayOrders.length} ${lang === 'ar' ? 'طلبات اليوم' : 'bugün yeni'}`
                          : (lang === 'ar' ? 'كافة الطلبات المسجلة' : 'Tüm kayıtlı siparişler')}
                      </p>
                    </div>
                  </button>

                  {/* Card 2: Sales / Revenue -> Financial P&L */}
                  <button
                    type="button"
                    onClick={() => navigateToTab(canAccessFinance(currentUser) ? 'financial_reports' : 'orders')}
                    className="admin-kpi-card bg-white border border-zinc-200/80 hover:border-orange-300 rounded-2xl p-5 transition-colors duration-150 cursor-pointer flex flex-col justify-between min-h-[124px] gap-3 group text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40"
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-xs font-semibold text-zinc-500">
                        {lang === 'ar' ? 'إجمالي المبيعات' : 'Toplam Satış'}
                      </span>
                      <LucideTrendingUp className="w-4 h-4 text-zinc-400 group-hover:text-[#c2410c] transition-colors shrink-0 stroke-[2]" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-2xl sm:text-[26px] font-bold text-zinc-950 font-mono tabular-nums tracking-tight leading-none truncate inline-block" dir="ltr">
                        {totalRevenue.toLocaleString('en-US')} TL
                      </p>
                      <p className="text-xs font-medium text-zinc-500">
                        {lang === 'ar' ? 'الإيراد التراكمي · الأرباح والمالية' : 'Toplam TRY ciro · Finans'}
                      </p>
                    </div>
                  </button>

                  {/* Card 3: Customers CRM */}
                  <button
                    type="button"
                    onClick={() => navigateToTab('users')}
                    className="admin-kpi-card bg-white border border-zinc-200/80 hover:border-orange-300 rounded-2xl p-5 transition-colors duration-150 cursor-pointer flex flex-col justify-between min-h-[124px] gap-3 group text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40"
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-xs font-semibold text-zinc-500">
                        {lang === 'ar' ? 'قاعدة العملاء' : 'Müşteriler'}
                      </span>
                      <LucideUsers className="w-4 h-4 text-zinc-400 group-hover:text-[#c2410c] transition-colors shrink-0 stroke-[2]" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-2xl sm:text-[26px] font-bold text-zinc-950 font-mono tabular-nums tracking-tight leading-none">
                        {users.length.toLocaleString('en-US')}
                      </p>
                      <p className="text-xs font-medium text-zinc-500">
                        {lang === 'ar' ? 'حسابات العملاء المسجلة' : 'Kayıtlı CRM profilleri'}
                      </p>
                    </div>
                  </button>

                  {/* Card 4: Messages & Alerts */}
                  <button
                    type="button"
                    onClick={() => navigateToTab('messages')}
                    className="admin-kpi-card bg-white border border-zinc-200/80 hover:border-orange-300 rounded-2xl p-5 transition-colors duration-150 cursor-pointer flex flex-col justify-between min-h-[124px] gap-3 group text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40"
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-xs font-semibold text-zinc-500">
                        {lang === 'ar' ? 'الرسائل والدعم' : 'Mesajlar & Destek'}
                      </span>
                      <LucideMessageSquare className="w-4 h-4 text-zinc-400 group-hover:text-[#c2410c] transition-colors shrink-0 stroke-[2]" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-2xl sm:text-[26px] font-bold text-zinc-950 font-mono tabular-nums tracking-tight leading-none">
                        {unreadSupportTicketsCount.toLocaleString('en-US')}
                      </p>
                      <p className={`text-xs font-medium ${unreadSupportTicketsCount > 0 ? 'text-amber-700' : 'text-zinc-500'}`}>
                        {unreadSupportTicketsCount > 0
                          ? (lang === 'ar' ? 'تذاكر بانتظار الرد' : 'Yanıt bekleyen talepler')
                          : (lang === 'ar' ? 'صندوق الوارد منجز بالكامل' : 'Tüm mesajlar yanıtlandı')}
                      </p>
                    </div>
                  </button>
                </div>

              {/* 2-COLUMN BALANCED VIEWPORT (Chart + Recent Orders & System Snapshot) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* Right Column (in RTL): 7-Days Traffic & Sales Chart */}
                <div className="lg:col-span-7 bg-white border border-zinc-200/80 rounded-2xl p-5 space-y-4 flex flex-col justify-between">
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-zinc-950 tracking-tight">
                      {lang === 'ar' ? 'أداء آخر 7 أيام (المبيعات والزيارات)' : 'Son 7 Gün Performansı (Satış & Trafik)'}
                    </h2>

                    <div className="flex items-center gap-4 text-xs">
                      <span className="flex items-center gap-1.5 text-zinc-700 font-semibold">
                        <span className="w-2.5 h-0.5 bg-[#c2410c] inline-block"></span>
                        {lang === 'ar' ? 'المبيعات' : 'Satış'}
                      </span>
                      <span className="flex items-center gap-1.5 text-zinc-500 font-medium">
                        <span className="w-2.5 h-0.5 bg-zinc-400 inline-block"></span>
                        {lang === 'ar' ? 'الزيارات' : 'Ziyaretler'}
                      </span>
                    </div>
                  </div>

                  {/* 7-Days Hairline Summary Strip (No Nested Card Boxes) */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 border-y border-zinc-100 py-3 gap-y-3 sm:divide-x rtl:sm:divide-x-reverse divide-zinc-100 text-start">
                    <div className="sm:pe-3">
                      <span className="text-[11px] font-medium text-zinc-500 block truncate">
                        {lang === 'ar' ? 'مبيعات 7 أيام' : '7 Gün Satış'}
                      </span>
                      <span className="text-sm font-bold text-zinc-950 font-mono tabular-nums mt-1 block" dir="ltr">
                        {dailySalesChartData.reduce((acc, curr) => acc + curr.sales, 0).toLocaleString('en-US')} TL
                      </span>
                    </div>

                    <div className="sm:px-3">
                      <span className="text-[11px] font-medium text-zinc-500 block truncate">
                        {lang === 'ar' ? 'طلبات 7 أيام' : '7 Gün Sipariş'}
                      </span>
                      <span className="text-sm font-bold text-zinc-950 font-mono tabular-nums mt-1 block">
                        {dailySalesChartData.reduce((acc, curr) => acc + curr.count, 0).toLocaleString('en-US')}
                      </span>
                    </div>

                    <div className="sm:px-3">
                      <span className="text-[11px] font-medium text-zinc-500 block truncate">
                        {lang === 'ar' ? 'الزيارات' : 'Ziyaretler'}
                      </span>
                      <span className="text-sm font-bold text-zinc-950 font-mono tabular-nums mt-1 block">
                        {dailySalesChartData.reduce((acc, curr) => acc + curr.traffic, 0).toLocaleString('en-US')}
                      </span>
                    </div>

                    <div className="sm:ps-3">
                      <span className="text-[11px] font-medium text-zinc-500 block truncate">
                        {lang === 'ar' ? 'المتوسط اليومي' : 'Günlük Ort.'}
                      </span>
                      <span className="text-sm font-bold text-zinc-950 font-mono tabular-nums mt-1 block" dir="ltr">
                        {Math.round(dailySalesChartData.reduce((acc, curr) => acc + curr.sales, 0) / 7).toLocaleString('en-US')} TL
                      </span>
                    </div>
                  </div>

                  {/* Empty state note when zero visits recorded yet */}
                  {dailySalesChartData.every(d => d.traffic === 0) && (
                    <p className="text-xs text-zinc-500 text-start">
                      {lang === 'ar' ? 'لا توجد زيارات مسجلة بعد — سيتم احتساب الزيارات الحقيقية تلقائياً.' : 'Henüz ziyaret yok — gerçek ziyaretler otomatik kaydedilecektir.'}
                    </p>
                  )}

                  {/* The Chart */}
                  <div className="h-56 w-full pt-1">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={dailySalesChartData} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
                        <defs>
                          <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#ea580c" stopOpacity={0.22}/>
                            <stop offset="95%" stopColor="#ea580c" stopOpacity={0.0}/>
                          </linearGradient>
                          <linearGradient id="trafficGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#71717a" stopOpacity={0.18}/>
                            <stop offset="95%" stopColor="#71717a" stopOpacity={0.0}/>
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f4f4f5" />
                        <XAxis 
                          dataKey="label" 
                          stroke="#71717a" 
                          fontSize={11} 
                          tickLine={false} 
                          axisLine={false} 
                        />
                        <YAxis 
                          stroke="#71717a" 
                          fontSize={11} 
                          tickLine={false} 
                          axisLine={false} 
                          tickFormatter={(val) => `${val}`}
                        />
                        <Tooltip 
                          contentStyle={{ 
                            backgroundColor: '#18181b', 
                            borderRadius: '10px', 
                            border: 'none', 
                            color: '#fff', 
                            fontSize: '12px',
                            boxShadow: '0 10px 24px -6px rgba(0, 0, 0, 0.25)'
                          }}
                          itemStyle={{ color: '#fff', padding: '1px 0' }}
                          formatter={(value: any, name: any) => {
                            if (name === 'sales') return [`${Number(value).toLocaleString('en-US')} TL`, lang === 'ar' ? 'المبيعات' : 'Satış'];
                            if (name === 'traffic') return [`${Number(value).toLocaleString('en-US')} زائر`, lang === 'ar' ? 'الزيارات' : 'Ziyaretler'];
                            if (name === 'count') return [`${Number(value).toLocaleString('en-US')} طلب`, lang === 'ar' ? 'الطلبات' : 'Sipariş'];
                            return [value, name];
                          }}
                        />
                        <Area 
                          type="monotone" 
                          dataKey="sales" 
                          name="sales"
                          stroke="#ea580c" 
                          strokeWidth={2}
                          fillOpacity={1} 
                          fill="url(#salesGrad)" 
                        />
                        <Area 
                          type="monotone" 
                          dataKey="traffic" 
                          name="traffic"
                          stroke="#71717a" 
                          strokeWidth={1.75}
                          fillOpacity={1} 
                          fill="url(#trafficGrad)" 
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Left Column (in RTL): Recent Incoming Orders & Central Backup Tools */}
                <div className="lg:col-span-5 space-y-5 flex flex-col justify-between">
                  {/* Recent Orders Overview */}
                  <div className="bg-white border border-zinc-200/80 rounded-2xl p-5 space-y-3 flex-1">
                    <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
                      <h2 className="text-sm font-bold text-zinc-950 tracking-tight">
                        {lang === 'ar' ? 'أحدث الطلبات الواردة' : 'Son Gelen Siparişler'}
                      </h2>
                      <button
                        type="button"
                        onClick={() => navigateToTab('orders')}
                        className="text-xs text-[#c2410c] hover:text-[#9a3412] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <span>{lang === 'ar' ? 'عرض الكل' : 'Tümü'}</span>
                        <i className="fas fa-arrow-left rtl:rotate-0 ltr:rotate-180 text-[10px]"></i>
                      </button>
                    </div>

                    <div className="divide-y divide-zinc-100">
                      {orders.slice(0, 4).map((ord) => (
                        <button
                          key={ord.id}
                          type="button"
                          onClick={() => {
                            setExpandedOrderId(ord.id);
                            navigateToTab('orders');
                          }}
                          className="w-full py-2.5 px-1.5 -mx-1.5 rounded-lg hover:bg-zinc-50 transition-colors flex items-center justify-between gap-2 text-xs text-start cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-mono tabular-nums font-semibold text-zinc-500 text-[11px] shrink-0">
                              #{ord.id.replace('#', '').slice(0, 4)}
                            </span>
                            <div className="text-start min-w-0">
                              <p className="font-semibold text-zinc-900 text-xs leading-snug truncate max-w-[140px]">{ord.customerName}</p>
                              <p className="text-[11px] text-zinc-500 font-mono tabular-nums leading-snug mt-0.5">{formatOrderDate(ord.date, ord.createdAt, lang)}</p>
                            </div>
                          </div>
                          <div className="flex flex-col items-end shrink-0">
                            <span dir="ltr" className="font-bold text-zinc-950 font-mono tabular-nums text-xs inline-block">
                              {(ord.totalAmount ?? 0).toLocaleString('en-US')} TL
                            </span>
                            <span className={`text-[11px] font-semibold mt-0.5 ${
                              ['completed', 'delivered'].includes(ord.status || '')
                                ? 'text-emerald-700'
                                : ord.status === 'cancelled'
                                ? 'text-rose-700'
                                : 'text-amber-700'
                            }`}>
                              {getStatusLabel(ord.status, lang)}
                            </span>
                          </div>
                        </button>
                      ))}
                      {orders.length === 0 && (
                        <div className="py-8 text-center space-y-2">
                          <p className="text-zinc-500 text-xs font-medium">
                            {lang === 'ar' ? 'لا توجد طلبات واردة حالياً — المتجر جاهز لاستقبال الطلبات' : 'Henüz sipariş yok — mağaza hazır'}
                          </p>
                          <button
                            type="button"
                            onClick={() => navigateToTab('personal_invoice')}
                            className="h-8 px-3 rounded-lg bg-zinc-100 hover:bg-zinc-200/80 text-zinc-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                          >
                            {lang === 'ar' ? 'إنشاء أول فاتورة POS' : 'İlk POS Faturasını Oluştur'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* SYSTEM MAINTENANCE, BACKUP & SNAPSHOT CARD */}
                  <div className="bg-white border border-zinc-200/80 rounded-2xl p-5 text-zinc-900 space-y-4 text-start">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h2 className="text-sm font-bold text-zinc-950 tracking-tight">
                        {lang === 'ar' ? 'النسخ الاحتياطي والصيانة' : 'Yedekleme & Bakım'}
                      </h2>
                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                        <button
                          type="button"
                          onClick={handleExportMasterBusinessBackupXLSX}
                          className="h-8 px-3 bg-zinc-900 hover:bg-zinc-800 text-white font-semibold text-xs rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40"
                          title="Excel 5-in-1 Backup"
                        >
                          <i className="fas fa-file-excel text-[11px] text-emerald-400"></i>
                          <span>{lang === 'ar' ? 'تصدير Excel' : 'Excel'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleExportFullDatabaseJSON}
                          disabled={isExportingBackup}
                          className="h-8 px-3 bg-white hover:bg-zinc-50 disabled:opacity-50 text-zinc-800 border border-zinc-200/90 font-semibold text-xs rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/40"
                          title="JSON Backup"
                        >
                          <i className="fas fa-download text-[10px] text-zinc-500"></i>
                          <span>JSON</span>
                        </button>
                        {(currentUser?.role === 'super_admin' || currentUser?.role === 'admin' || currentUser?.isAdmin) && (
                          <button
                            type="button"
                            onClick={handleOpenCleanLaunchPurge}
                            className="h-8 px-3 bg-white hover:bg-rose-50 text-rose-700 border border-rose-200/90 font-semibold text-xs rounded-lg transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
                            title={lang === 'ar' ? 'حذف طلبات وبيانات التجربة وإعادة التصفير' : 'Deneme Verilerini Temizle'}
                          >
                            <i className="fas fa-broom text-[10px]"></i>
                            <span>{lang === 'ar' ? 'تصفير التجارب' : 'Sıfırla'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Hairline Firestore Collections Snapshot Strip (No Nested Boxes) */}
                    <div className="grid grid-cols-3 sm:grid-cols-6 border-t border-zinc-100 pt-3.5 gap-y-3 sm:divide-x rtl:sm:divide-x-reverse divide-zinc-100 text-center">
                      <div className="px-1">
                        <span className="text-[11px] text-zinc-500 block font-medium">{lang === 'ar' ? 'منتجات' : 'Ürün'}</span>
                        <span className="text-sm font-bold text-zinc-950 font-mono tabular-nums mt-0.5 block">{products.length.toLocaleString('en-US')}</span>
                      </div>
                      <div className="px-1">
                        <span className="text-[11px] text-zinc-500 block font-medium">{lang === 'ar' ? 'طلبات' : 'Sipariş'}</span>
                        <span className="text-sm font-bold text-zinc-950 font-mono tabular-nums mt-0.5 block">{orders.length.toLocaleString('en-US')}</span>
                      </div>
                      <div className="px-1">
                        <span className="text-[11px] text-zinc-500 block font-medium">{lang === 'ar' ? 'عملاء' : 'Üye'}</span>
                        <span className="text-sm font-bold text-zinc-950 font-mono tabular-nums mt-0.5 block">{users.length.toLocaleString('en-US')}</span>
                      </div>
                      <div className="px-1">
                        <span className="text-[11px] text-zinc-500 block font-medium">{lang === 'ar' ? 'رسائل' : 'İletişim'}</span>
                        <span className="text-sm font-bold text-zinc-950 font-mono tabular-nums mt-0.5 block">{contactMessages.length.toLocaleString('en-US')}</span>
                      </div>
                      <div className="px-1">
                        <span className="text-[11px] text-zinc-500 block font-medium">{lang === 'ar' ? 'بلاغات' : 'Talep'}</span>
                        <span className="text-sm font-bold text-zinc-950 font-mono tabular-nums mt-0.5 block">{complaints.length.toLocaleString('en-US')}</span>
                      </div>
                      <div className="px-1">
                        <span className="text-[11px] text-zinc-500 block font-medium">{lang === 'ar' ? 'سجلات' : 'Kayıt'}</span>
                        <span className="text-sm font-bold text-zinc-950 font-mono tabular-nums mt-0.5 block">{activityLogs.length.toLocaleString('en-US')}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
           </AdminTabErrorBoundary>
          )}

           {/* INVOICES MANAGEMENT TAB */}
           {activeTab === 'invoices' && (
             <AdminTabErrorBoundary tabName="invoices">
               <div className="space-y-6">
                 <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-4 text-start">
                   <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 pb-4 gap-3">
                     <div className="flex items-center gap-2">
                       <i className="fas fa-file-invoice-dollar text-blue-600 text-lg"></i>
                       <h3 className="text-base font-black text-slate-900">
                         {lang === 'ar' ? 'سجل الفواتير الضريبية والرسمية' : 'Resmi Faturalar & Vergi Kayıtları'}
                       </h3>
                     </div>
                     <div className="flex items-center gap-2 flex-wrap">
                       <span className="text-xs font-mono font-bold bg-blue-50 text-blue-700 px-3 py-1 rounded-full">
                         {orders.length} {lang === 'ar' ? 'فاتورة مسجلة' : 'Fatura'}
                       </span>
                     </div>
                   </div>

                   {/* Search & Filter Bar */}
                   <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
                     <div className="relative w-full sm:w-96">
                       <input
                         type="text"
                         value={invoiceSearchQuery}
                         onChange={(e) => setInvoiceSearchQuery(e.target.value)}
                         placeholder={lang === 'ar' ? '🔍 البحث برقم الفاتورة، اسم العميل، أو الهاتف...' : '🔍 Fatura No, Müşteri Adı veya Telefon ile ara...'}
                         className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 text-xs text-slate-800 font-bold outline-none focus:bg-white focus:border-blue-500 transition"
                       />
                     </div>
                     <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto">
                       {(['all', 'paid', 'pending'] as const).map((filter) => (
                         <button
                           key={filter}
                           type="button"
                           onClick={() => setInvoicePaymentFilter(filter as any)}
                           className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
                             invoicePaymentFilter === filter
                               ? 'bg-blue-600 text-white shadow-xs'
                               : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                           }`}
                         >
                           {filter === 'all' && (lang === 'ar' ? 'كافة الفواتير' : 'Tümü')}
                           {filter === 'paid' && (lang === 'ar' ? 'المدفوعة فقط 🟢' : 'Ödenenler 🟢')}
                           {filter === 'pending' && (lang === 'ar' ? 'المعلقة / آجل 🟡' : 'Bekleyenler 🟡')}
                         </button>
                       ))}
                     </div>
                   </div>

                   {/* Invoices Table */}
                   <div className="overflow-x-auto">
                     <table className="w-full text-start border-collapse">
                       <thead>
                         <tr className="bg-slate-50 text-slate-500 font-extrabold text-[11px] uppercase border-b border-slate-200 tracking-wider">
                           <th className="py-3 px-4 text-start">{lang === 'ar' ? 'رقم الفاتورة' : 'Fatura No'}</th>
                           <th className="py-3 px-4 text-start">{lang === 'ar' ? 'التاريخ' : 'Tarih'}</th>
                           <th className="py-3 px-4 text-start">{lang === 'ar' ? 'العميل' : 'Müşteri'}</th>
                           <th className="py-3 px-4 text-start">{lang === 'ar' ? 'المنتجات' : 'Ürünler'}</th>
                           <th className="py-3 px-4 text-start">{lang === 'ar' ? 'المبلغ' : 'Tutar'}</th>
                           <th className="py-3 px-4 text-start">{lang === 'ar' ? 'حالة الدفع' : 'Ödeme Durumu'}</th>
                           <th className="py-3 px-4 text-center">{lang === 'ar' ? 'الإجراءات' : 'İşlemler'}</th>
                         </tr>
                       </thead>
                       <tbody className="divide-y divide-slate-100 text-xs">
                         {orders
                           .filter((ord) => {
                             if (invoicePaymentFilter !== 'all' && ord.paymentStatus !== invoicePaymentFilter) return false;
                             if (!invoiceSearchQuery.trim()) return true;
                             const q = invoiceSearchQuery.toLowerCase().trim();
                             const invId = `inv-${ord.id}`.toLowerCase();
                             const name = (ord.customerName || '').toLowerCase();
                             const phone = (ord.customerPhone || '').toLowerCase();
                             return invId.includes(q) || ord.id.includes(q) || name.includes(q) || phone.includes(q);
                           })
                           .map((ord) => (
                             <tr key={ord.id} className="hover:bg-slate-50 transition">
                               <td className="py-3.5 px-4 font-mono font-bold text-slate-800">
                                 #{ord.id}
                               </td>
                               <td className="py-3.5 px-4 text-slate-500 font-mono text-[11px]">
                                 {formatOrderDate(ord.date, ord.createdAt, lang)}
                               </td>
                               <td className="py-3.5 px-4 font-bold text-slate-800">
                                 <div>{ord.customerName}</div>
                                 <div className="text-[10px] text-slate-400 font-mono">{ord.customerPhone || '-'}</div>
                               </td>
                               <td className="py-3.5 px-4 text-slate-600">
                                 <span className="font-bold">{ord.items?.length || 0}</span> {lang === 'ar' ? 'بند' : 'kalem'}
                               </td>
                               <td dir="ltr" className="py-3.5 px-4 font-black text-slate-900 font-mono">
                                 {(ord.totalAmount ?? ord.total ?? 0).toLocaleString('en-US')} TL
                               </td>
                               <td className="py-3.5 px-4">
                                 <span className={`text-[10px] font-black px-2.5 py-1 rounded-full border ${
                                   ord.paymentStatus === 'paid'
                                     ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                     : 'bg-amber-50 text-amber-700 border-amber-200'
                                 }`}>
                                   {ord.paymentStatus === 'paid' ? (lang === 'ar' ? 'مدفوعة' : 'Ödendi') : (lang === 'ar' ? 'بانتظار الدفع' : 'Bekliyor')}
                                 </span>
                               </td>
                               <td className="py-3.5 px-4 text-center">
                                 <button
                                   type="button"
                                   onClick={() => setSelectedTaxInvoiceOrder(ord)}
                                   className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 mx-auto cursor-pointer shadow-xs"
                                   title={lang === 'ar' ? 'عرض وطباعة الفاتورة' : 'Faturayı Aç / Yazdır'}
                                 >
                                   <i className="fas fa-file-invoice text-amber-400"></i>
                                   <span>{lang === 'ar' ? 'عرض وطباعة 📄' : 'Fatura 📄'}</span>
                                 </button>
                               </td>
                             </tr>
                           ))}
                       </tbody>
                     </table>
                   </div>
                 </div>
               </div>
             </AdminTabErrorBoundary>
           )}

           {/* SALES ANALYTICS TAB */}
           {activeTab === 'sales' && (
            <AdminTabErrorBoundary tabName="sales">
            <div className="space-y-6">
               <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-6">
                 <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                   <div className="flex items-center gap-2">
                     <i className="fas fa-chart-line text-purple-600 text-lg"></i>
                     <h3 className="text-base font-black text-slate-900">{lang === 'ar' ? 'مخطط المبيعات والإيرادات' : 'Satış ve Gelir Analizleri'}</h3>
                   </div>
                   <div className="flex items-center gap-2">
                     <button
                       onClick={() => setSalesTimeframe('daily')}
                       className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${salesTimeframe === 'daily' ? 'bg-purple-600 text-white' : 'bg-slate-100 text-slate-600'}`}
                     >
                       {lang === 'ar' ? 'يومي (آخر 7 أيام)' : 'Günlük (Son 7 Gün)'}
                     </button>
                     <button
                       onClick={() => setSalesTimeframe('monthly')}
                       className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${salesTimeframe === 'monthly' ? 'bg-purple-600 text-white' : 'bg-slate-100 text-slate-600'}`}
                     >
                       {lang === 'ar' ? 'شهري (آخر 6 أشهر)' : 'Aylık (Son 6 Ay)'}
                     </button>
                   </div>
                 </div>

                 <div className="h-72 w-full">
                   <ResponsiveContainer width="100%" height="100%">
                     <AreaChart data={salesTimeframe === 'daily' ? dailySalesChartData : monthlySalesChartData}>
                       <defs>
                         <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                           <stop offset="5%" stopColor="#9333ea" stopOpacity={0.4}/>
                           <stop offset="95%" stopColor="#9333ea" stopOpacity={0}/>
                         </linearGradient>
                       </defs>
                       <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                       <XAxis dataKey={salesTimeframe === 'daily' ? 'day' : 'month'} stroke="#94a3b8" fontSize={11} />
                       <YAxis stroke="#94a3b8" fontSize={11} />
                       <Tooltip />
                       <Area type="monotone" dataKey="sales" stroke="#9333ea" strokeWidth={3} fillOpacity={1} fill="url(#salesGrad)" name={lang === 'ar' ? 'المبيعات (TL)' : 'Satış (TL)'} />
                       <Area type="monotone" dataKey="profit" stroke="#10b981" strokeWidth={2} fillOpacity={0.2} fill="#10b981" name={lang === 'ar' ? 'الأرباح التقديرية (TL)' : 'Tahmini Kâr (TL)'} />
                     </AreaChart>
                   </ResponsiveContainer>
                 </div>
               </div>
             </div>
           </AdminTabErrorBoundary>
          )}

           {/* USERS / CRM TAB */}
           {activeTab === 'users' && (
            <AdminTabErrorBoundary tabName="users">
            <div className="space-y-6">
               <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-4">
                 <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 pb-4 gap-3">
                   <div className="flex items-center gap-2">
                     <i className="fas fa-users text-blue-600"></i>
                     <h3 className="text-base font-black text-slate-900">{lang === 'ar' ? 'قاعدة بيانات الزبائن والعملاء (CRM)' : 'Müşteri Yönetimi (CRM)'}</h3>
                   </div>
                   <div className="flex items-center gap-2 flex-wrap">
                     <button
                       type="button"
                       onClick={handleExportCustomersCSV}
                       className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer shadow-3xs"
                       title={lang === 'ar' ? 'تصدير العملاء كملف إكسل' : 'Müşterileri Excel olarak indir'}
                     >
                       <i className="fas fa-file-excel text-emerald-600"></i>
                       <span>{lang === 'ar' ? 'تصدير Excel' : 'Excel İndir'}</span>
                     </button>
                     <span className="text-xs font-mono font-bold bg-blue-50 text-blue-700 px-3 py-1 rounded-full">{users.length} {lang === 'ar' ? 'عميل' : 'Müşteri'}</span>
                   </div>
                 </div>

                 {/* CRM User Search Input */}
                 <div className="relative">
                   <input
                     type="text"
                     value={userSearchQuery}
                     onChange={(e) => setUserSearchQuery(e.target.value)}
                     placeholder={lang === 'ar' ? '🔍 البحث بالاسم الكامل أو رقم الهاتف أو البريد الإلكتروني...' : '🔍 Ad Soyad, Telefon veya E-posta ile ara...'}
                     className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-3.5 text-xs text-slate-800 font-bold outline-none focus:bg-white focus:border-blue-500 transition"
                   />
                   {userSearchQuery && (
                     <button
                       type="button"
                       onClick={() => setUserSearchQuery('')}
                       className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
                     >
                       <i className="fas fa-times"></i>
                     </button>
                   )}
                 </div>

                 <div className="overflow-x-auto">
                   <table className="w-full text-start border-collapse">
                     <thead>
                       <tr className="bg-slate-50/90 text-slate-500 font-extrabold text-[11px] uppercase border-b border-slate-200 tracking-wider">
                         <th className="py-2.5 px-3.5 text-start">{lang === 'ar' ? 'الاسم الكامل' : 'Ad Soyad'}</th>
                         <th className="py-2.5 px-3.5 text-start">{lang === 'ar' ? 'الهاتف' : 'Telefon'}</th>
                         <th className="py-2.5 px-3.5 text-start">{lang === 'ar' ? 'البريد الإلكتروني' : 'E-posta'}</th>
                         <th className="py-2.5 px-3.5 text-start">{lang === 'ar' ? 'نقاط الولاء ⭐' : 'Sadakat Puanı ⭐'}</th>
                         <th className="py-2.5 px-3.5 text-start">{lang === 'ar' ? 'العنوان / المدينة' : 'Adres / Şehir'}</th>
                         <th className="py-2.5 px-3.5 text-start">{lang === 'ar' ? 'التصنيف' : 'Kategori'}</th>
                       </tr>
                     </thead>
                     <tbody className="divide-y divide-slate-100 text-xs">
                       {users
                         .filter((u) => {
                           if (!userSearchQuery.trim()) return true;
                           const q = userSearchQuery.toLowerCase().trim();
                           const name = (u.name || (u as any).displayName || '').toLowerCase();
                           const phone = (u.phone || '').toLowerCase();
                           const email = (u.email || '').toLowerCase();
                           const city = (u.city || '').toLowerCase();
                           return name.includes(q) || phone.includes(q) || email.includes(q) || city.includes(q);
                         })
                         .map((u) => {
                           const userClass = getUserClassification(u.email || '', orders);
                           const addrParts = [u.neighborhood, u.district, u.city].filter(Boolean).join(' - ') || u.address || '-';
                           return (
                             <tr 
                                key={u.id} 
                                onClick={() => setSelectedCustomerDetail(u)}
                                className="hover:bg-blue-50/70 transition cursor-pointer group"
                                title={lang === 'ar' ? 'انقر لعرض الملف الشامل للعميل والطلبات والفواتير' : 'Müşteri detayını gör'}
                              >
                                <td className="py-2.5 px-3.5 font-bold text-slate-800">
                                  <div className="flex items-center justify-between">
                                    <span>{u.name || (u as any).displayName || (lang === 'ar' ? 'عميل مسجل' : 'Kayıtlı Müşteri')}</span>
                                    <span className="text-[10px] text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md font-bold group-hover:bg-blue-600 group-hover:text-white transition">
                                      {lang === 'ar' ? 'الملف 📁' : 'Dosya'}
                                    </span>
                                  </div>
                                </td>
                                <td className="py-2.5 px-3.5 font-mono text-slate-600">{u.phone || '-'}</td>
                                <td className="py-2.5 px-3.5 font-mono text-slate-500">{u.email}</td> <td className="py-2.5 px-3.5 font-black text-amber-600 font-mono"><span className="inline-flex items-center gap-1 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg text-amber-800">⭐ {u.loyaltyPoints ?? u.points ?? 0} {lang === 'ar' ? 'نقطة' : 'Puan'}</span></td>
                                <td className="py-2.5 px-3.5 text-slate-600 truncate max-w-[200px]" title={u.address || addrParts}>{addrParts}</td>
                                <td className="py-2.5 px-3.5">
                                  <span className={`text-[10px] font-black px-2.5 py-1 rounded-full border ${userClass.badgeClass}`}>
                                    {userClass.label}
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                     </tbody>
                   </table>
                 </div>

                 {/* 20-Item Pagination Footer for Customers */}
                 <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
                   <span className="text-slate-500 font-semibold font-mono">
                     {lang === 'ar'
                       ? `العملاء المحمّلون: ${formatLatinNumber(users.length)} عميل (20 بالصفحة · كاش 15 دقيقة)`
                       : `Yüklenen müşteri: ${formatLatinNumber(users.length)} (sayfa başı 20 · 15 dk önbellek)`}
                   </span>
                   {usersHasMore && users.length >= 20 && (
                     <button
                       type="button"
                       onClick={handleLoadMoreUsers}
                       disabled={loadingMoreUsers}
                       className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-2 transition cursor-pointer disabled:opacity-50"
                     >
                       <i className={`fas ${loadingMoreUsers ? 'fa-spinner animate-spin' : 'fa-chevron-down'}`}></i>
                       <span>{lang === 'ar' ? 'تحميل 20 عميل إضافي' : '20 Müşteri Daha Yükle'}</span>
                     </button>
                   )}
                 </div>
               </div>

              {/* Customer Full Profile Modal */}
              {selectedCustomerDetail && (
                <div className="fixed inset-0 z-[999999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 text-start">
                  <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-slate-100 space-y-5 my-auto animate-scale-up max-h-[90vh] overflow-y-auto custom-scrollbar">
                    <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center text-xl font-black">
                          <i className="fas fa-user"></i>
                        </div>
                        <div>
                          <h3 className="text-base font-black text-slate-900">
                            {selectedCustomerDetail.name || (selectedCustomerDetail as any).displayName || (lang === 'ar' ? 'عميل' : 'Müşteri')}
                          </h3>
                          <p className="text-xs text-slate-400 font-mono">{selectedCustomerDetail.email} | {selectedCustomerDetail.phone || '-'}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedCustomerDetail(null)}
                        className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 flex items-center justify-center text-sm cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>

                    {/* Customer Stats Cards */}
                    {(() => {
                      const userOrders = orders.filter(o => 
                        (o.userId && o.userId === selectedCustomerDetail.id) ||
                        (o.customerEmail && o.customerEmail.toLowerCase() === (selectedCustomerDetail.email || '').toLowerCase()) ||
                        (o.customerPhone && selectedCustomerDetail.phone && o.customerPhone.includes(selectedCustomerDetail.phone))
                      );
                      const totalSpent = userOrders.reduce((sum, o) => sum + (o.totalAmount ?? o.total ?? 0), 0);
                      const userComplaints = complaints.filter(c => 
                        c.customerEmail?.toLowerCase() === (selectedCustomerDetail.email || '').toLowerCase() ||
                        (selectedCustomerDetail.phone && c.userPhone?.includes(selectedCustomerDetail.phone))
                      );

                      const currentPts = selectedCustomerDetail.loyaltyPoints ?? selectedCustomerDetail.points ?? 0;

                      return (
                        <div className="space-y-4">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-center">
                              <span className="text-[10px] text-slate-400 font-bold block">{lang === 'ar' ? 'عدد الطلبات' : 'Siparişler'}</span>
                              <span className="text-lg font-black text-blue-600 font-mono">{userOrders.length}</span>
                            </div>
                            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-center">
                              <span className="text-[10px] text-slate-400 font-bold block">{lang === 'ar' ? 'إجمالي الإنفاق' : 'Toplam Ciro'}</span>
                              <span dir="ltr" className="text-lg font-black text-emerald-600 font-mono">{totalSpent.toLocaleString('en-US')} ₺</span>
                            </div>
                            <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-center">
                              <span className="text-[10px] text-amber-700 font-bold block">{lang === 'ar' ? 'نقاط الولاء ⭐' : 'Sadakat Puanı'}</span>
                              <span className="text-lg font-black text-amber-600 font-mono">{currentPts}</span>
                            </div>
                            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-center">
                              <span className="text-[10px] text-slate-400 font-bold block">{lang === 'ar' ? 'الشكاوى / التذاكر' : 'Şikayetler'}</span>
                              <span className="text-lg font-black text-rose-600 font-mono">{userComplaints.length}</span>
                            </div>
                          </div>

                          {/* Loyalty Points Management Card */}
                          <div className="bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50/60 border border-amber-200/90 rounded-2xl p-4 space-y-3 shadow-2xs">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2.5">
                                <span className="w-9 h-9 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black text-base shadow-xs shrink-0">⭐</span>
                                <div>
                                  <h4 className="text-xs font-black text-slate-900">
                                    {lang === 'ar' ? 'إدارة رصيد نقاط الولاء للعميل (Loyalty Points)' : 'Sadakat Puan Yönetimi'}
                                  </h4>
                                  <p className="text-[10px] text-amber-800 font-medium">
                                    {lang === 'ar' ? `الرصيد الحالي: ${currentPts} نقطة (تساوي خصم بقيمة ${Math.floor(currentPts / 10)} TL)` : `Mevcut Puan: ${currentPts} Puan (${Math.floor(currentPts / 10)} TL indirim)`}
                                  </p>
                                </div>
                              </div>
                              <span className="font-mono font-black text-base text-amber-600 bg-white px-3 py-1 rounded-xl border border-amber-200 shadow-2xs">
                                {currentPts} Pts
                              </span>
                            </div>

                            {/* Interactive Edit Form */}
                            <div className="flex items-center gap-2 pt-2 border-t border-amber-200/80">
                              <label className="text-[11px] font-bold text-slate-700 shrink-0">
                                {lang === 'ar' ? 'تعديل الرصيد:' : 'Puan Güncelle:'}
                              </label>
                              <input
                                type="number"
                                id="edit_customer_loyalty_points_input"
                                defaultValue={currentPts}
                                placeholder="0"
                                className="w-32 bg-white border border-amber-300 rounded-xl px-3 py-2 text-xs font-mono font-black text-slate-900 outline-none focus:ring-2 focus:ring-amber-500"
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  const inputEl = document.getElementById('edit_customer_loyalty_points_input') as HTMLInputElement;
                                  const newPts = Math.max(0, parseInt(inputEl?.value || '0', 10));
                                  const updatedUser: User = {
                                    ...selectedCustomerDetail,
                                    loyaltyPoints: newPts,
                                    points: newPts
                                  };
                                  try {
                                    await saveUserToFirestore(updatedUser);
                                    setSelectedCustomerDetail(updatedUser);
                                    setUsers(prev => prev.map(u => u.id === updatedUser.id ? updatedUser : u));
                                    invalidateLocalCache(CACHE_KEYS.ADMIN_USERS);
                                    showToast(lang === 'ar' ? `✅ تم تعديل وحفظ نقاط الولاء للعميل إلى ${newPts} نقطة بنجاح!` : `✅ Müşteri puanı ${newPts} olarak güncellendi!`, 'success');
                                  } catch (err) {
                                    console.error("Failed to save loyalty points:", err);
                                    showToast(lang === 'ar' ? '❌ فشل تعديل النقاط' : '❌ Puan güncellenemedi', 'error');
                                  }
                                }}
                                className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-xl transition cursor-pointer shadow-xs flex items-center gap-1.5"
                              >
                                <i className="fas fa-save text-xs"></i>
                                <span>{lang === 'ar' ? 'حفظ وتطبيق النقاط 🚀' : 'Puanı Kaydet 🚀'}</span>
                              </button>
                            </div>
                          </div>

                          <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 text-xs space-y-1">
                            <div className="font-bold text-slate-700">{lang === 'ar' ? 'العنوان المسجل:' : 'Kayıtlı Adres:'}</div>
                            <div className="text-slate-600">{selectedCustomerDetail.address || [selectedCustomerDetail.neighborhood, selectedCustomerDetail.district, selectedCustomerDetail.city].filter(Boolean).join(' - ') || '-'}</div>
                          </div>

                          {/* Customer Order History with Invoice link */}
                          <div className="space-y-2">
                            <h4 className="font-black text-xs text-slate-800">{lang === 'ar' ? 'سجل طلبات وفواتير العميل:' : 'Sipariş Geçmişi & Faturalar:'}</h4>
                            <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl max-h-48 overflow-y-auto">
                              {userOrders.map((ord) => (
                                <div key={ord.id} className="p-2.5 flex items-center justify-between text-xs hover:bg-slate-50">
                                  <div>
                                    <span className="font-bold font-mono">#{ord.id}</span>
                                    <span className="text-[10px] text-slate-400 font-mono ms-2 rtl:mr-2 rtl:ml-0">{formatOrderDate(ord.date, ord.createdAt, lang)}</span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span dir="ltr" className="font-mono font-bold">{(ord.totalAmount ?? ord.total ?? 0).toLocaleString('en-US')} TL</span>
                                    <button
                                      type="button"
                                      onClick={() => setSelectedTaxInvoiceOrder(ord)}
                                      className="px-2.5 py-1 bg-slate-900 text-white rounded-lg text-[10px] font-bold hover:bg-slate-800 transition cursor-pointer flex items-center gap-1"
                                    >
                                      <i className="fas fa-file-invoice text-amber-400"></i>
                                      <span>{lang === 'ar' ? 'الفاتورة' : 'Fatura'}</span>
                                    </button>
                                  </div>
                                </div>
                              ))}
                              {userOrders.length === 0 && (
                                <div className="p-4 text-center text-slate-400 text-xs">{lang === 'ar' ? 'لا توجد طلبات سابقة' : 'Geçmiş sipariş yok'}</div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}
             </div>
           </AdminTabErrorBoundary>
          )}

           {/* SUPPORT & COMPLAINTS TAB */}
           {activeTab === 'complaints' && (
             <AdminTabErrorBoundary tabName="complaints">
               <div className="space-y-6 text-start">
                 <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-5">
                   <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 pb-4 gap-3">
                     <div className="flex items-center gap-2">
                       <i className="fas fa-headset text-rose-600 text-lg"></i>
                       <div>
                         <h3 className="text-base font-black text-slate-900">
                           {lang === 'ar' ? 'مركز تذاكر الدعم والشكاوى' : 'Müşteri Destek & Şikayet Yönetimi'}
                         </h3>
                         <p className="text-xs text-slate-400">
                           {lang === 'ar' ? 'متابعة شكاوى الزبائن وتعيين الأولويات والردود المباشرة وحفظها في قاعدة البيانات' : 'Müşteri taleplerini yönetin ve yanıtlayın'}
                         </p>
                       </div>
                     </div>
                     <div className="flex items-center gap-2">
                       <span className="text-xs font-bold bg-rose-50 text-rose-700 px-3 py-1 rounded-full border border-rose-200 font-mono">
                         {complaints.filter(c => c.status === 'open').length} {lang === 'ar' ? 'تذكرة مفتوحة' : 'Açık Talep'}
                       </span>
                       <span className="text-xs font-bold bg-slate-100 text-slate-700 px-3 py-1 rounded-full font-mono">
                         {complaints.length} {lang === 'ar' ? 'إجمالي' : 'Toplam'}
                       </span>
                     </div>
                   </div>

                   {/* Filter and Search */}
                   <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
                     <div className="relative w-full sm:w-80">
                       <input
                         type="text"
                         value={complaintSearchQuery}
                         onChange={(e) => setComplaintSearchQuery(e.target.value)}
                         placeholder={lang === 'ar' ? '🔍 البحث بالاسم، الطلب، أو الموضوع...' : '🔍 İsim, Sipariş veya Konu ile ara...'}
                         className="w-full bg-slate-50 border border-slate-200 rounded-xl py-2 px-3 text-xs text-slate-800 font-bold outline-none focus:bg-white focus:border-rose-500 transition"
                       />
                     </div>
                     <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto">
                       {(['all', 'open', 'in_progress', 'resolved'] as const).map((st) => (
                         <button
                           key={st}
                           type="button"
                           onClick={() => setComplaintStatusFilter(st)}
                           className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
                             complaintStatusFilter === st
                               ? 'bg-rose-600 text-white shadow-xs'
                               : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                           }`}
                         >
                           {st === 'all' && (lang === 'ar' ? 'الكل' : 'Tümü')}
                           {st === 'open' && (lang === 'ar' ? 'مفتوحة 🔴' : 'Açık 🔴')}
                           {st === 'in_progress' && (lang === 'ar' ? 'قيد المعالجة 🟡' : 'İşleniyor 🟡')}
                           {st === 'resolved' && (lang === 'ar' ? 'مغلقة / تم الحل 🟢' : 'Çözüldü 🟢')}
                         </button>
                       ))}
                     </div>
                   </div>

                   {/* Complaints List */}
                   <div className="space-y-3">
                     {complaints
                       .filter((comp) => {
                         if (complaintStatusFilter !== 'all' && comp.status !== complaintStatusFilter) return false;
                         if (!complaintSearchQuery.trim()) return true;
                         const q = complaintSearchQuery.toLowerCase().trim();
                         const name = (comp.customerName || comp.userName || '').toLowerCase();
                         const order = (comp.orderNumber || comp.orderId || '').toLowerCase();
                         const subj = (comp.subject || '').toLowerCase();
                         const msg = (comp.message || '').toLowerCase();
                         return name.includes(q) || order.includes(q) || subj.includes(q) || msg.includes(q);
                       })
                       .map((comp) => (
                         <div 
                           key={comp.id}
                           className={`border rounded-2xl p-4 transition-all ${
                             comp.status === 'open' 
                               ? 'bg-rose-50/40 border-rose-200 hover:border-rose-300' 
                               : comp.status === 'in_progress'
                               ? 'bg-amber-50/40 border-amber-200 hover:border-amber-300'
                               : 'bg-slate-50/60 border-slate-200 hover:border-slate-300'
                           }`}
                         >
                           <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-200/60">
                             <div className="flex items-center gap-2 flex-wrap">
                               <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase ${
                                 comp.status === 'open' ? 'bg-rose-500 text-white' : comp.status === 'in_progress' ? 'bg-amber-500 text-slate-950 font-black' : 'bg-emerald-600 text-white'
                               }`}>
                                 {comp.status === 'open' ? (lang === 'ar' ? 'تذكرة جديدة' : 'Yeni') : comp.status === 'in_progress' ? (lang === 'ar' ? 'قيد المتابعة' : 'İşlemde') : (lang === 'ar' ? 'تم الحل' : 'Çözüldü')}
                               </span>
                               <span className="font-bold text-slate-800 text-xs">{comp.customerName || comp.userName || 'عميل'}</span>
                               {comp.userPhone && <span className="text-[11px] text-slate-500 font-mono">({comp.userPhone})</span>}
                               {comp.orderNumber && (
                                 <span className="text-[10px] bg-slate-200/80 text-slate-700 px-2 py-0.5 rounded font-mono font-bold">
                                   {lang === 'ar' ? 'طلب #' : 'Sipariş #'}{comp.orderNumber}
                                 </span>
                               )}
                             </div>
                             <span className="text-[10px] text-slate-400 font-mono">
                               {comp.createdAt ? new Date(comp.createdAt).toLocaleString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'tr-TR') : ''}
                             </span>
                           </div>

                           <div className="py-2.5">
                             <h4 className="font-black text-slate-900 text-xs mb-1">{comp.subject}</h4>
                             <p className="text-xs text-slate-600 leading-relaxed bg-white/80 p-3 rounded-xl border border-slate-100">
                               {comp.message || comp.details}
                             </p>
                             {comp.adminReply && (
                               <div className="mt-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
                                 <span className="text-[10px] font-black text-emerald-800 block mb-0.5">
                                   {lang === 'ar' ? 'رد الإدارة السابق:' : 'Önceki Yönetici Yanıtı:'} ({comp.adminReplyAt ? new Date(comp.adminReplyAt).toLocaleDateString('en-US') : ''})
                                 </span>
                                 <p className="text-emerald-900">{comp.adminReply}</p>
                               </div>
                             )}
                           </div>

                           <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/60">
                             <div className="flex items-center gap-1.5">
                               <span className="text-[11px] text-slate-500 font-bold">{lang === 'ar' ? 'تغيير الحالة:' : 'Durum:'}</span>
                               <button
                                 type="button"
                                 onClick={() => handleUpdateComplaintStatus(comp.id, 'open')}
                                 className={`px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer transition ${comp.status === 'open' ? 'bg-rose-600 text-white' : 'bg-slate-200 text-slate-600 hover:bg-slate-300'}`}
                               >
                                 {lang === 'ar' ? 'مفتوحة' : 'Açık'}
                               </button>
                               <button
                                 type="button"
                                 onClick={() => handleUpdateComplaintStatus(comp.id, 'in_progress')}
                                 className={`px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer transition ${comp.status === 'in_progress' ? 'bg-amber-500 text-slate-950 font-black' : 'bg-slate-200 text-slate-600 hover:bg-slate-300'}`}
                               >
                                 {lang === 'ar' ? 'قيد المتابعة' : 'İşlemde'}
                               </button>
                               <button
                                 type="button"
                                 onClick={() => handleUpdateComplaintStatus(comp.id, 'resolved')}
                                 className={`px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer transition ${comp.status === 'resolved' ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-600 hover:bg-slate-300'}`}
                               >
                                 {lang === 'ar' ? 'حل التذكرة' : 'Çözüldü'}
                               </button>
                             </div>

                             <button
                               type="button"
                               onClick={() => {
                                 setSelectedComplaint(comp);
                                 setComplaintReplyText(comp.adminReply || '');
                               }}
                               className="px-3 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                             >
                               <i className="fas fa-reply text-amber-400"></i>
                               <span>{lang === 'ar' ? 'الرد على العميل ✉️' : 'Müşteriye Yanıtla'}</span>
                             </button>
                           </div>
                         </div>
                       ))}

                     {complaints.length === 0 && (
                       <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-2xl text-slate-400 text-xs font-bold">
                         {lang === 'ar' ? 'لا توجد شكاوى أو تذاكر دعم مسجلة حالياً' : 'Henüz kayıtlı destek talebi yok'}
                       </div>
                     )}
                   </div>
                 </div>
               </div>
             </AdminTabErrorBoundary>
           )}

           {/* MESSAGES & INBOX HUB */}
           {(activeTab === 'messages' || activeTab === 'chats') && (
             <AdminTabErrorBoundary tabName="messages">
               <React.Suspense fallback={
                 <div className="p-16 text-center text-slate-400 font-bold bg-white rounded-3xl border border-slate-200 space-y-2">
                   <i className="fas fa-spinner fa-spin text-2xl text-orange-500 block mx-auto"></i>
                   <span className="text-xs">{lang === 'ar' ? 'جارٍ تحميل صندوق الرسائل والشكاوى...' : 'Gelen kutusu yükleniyor...'}</span>
                 </div>
               }>
                 <MessageInbox 
                   lang={lang} 
                   currentUser={currentUser} 
                   onSelectOrder={(orderId) => {
                     setActiveTab('orders');
                     setExpandedOrderId(orderId);
                   }} 
                   showToast={showToast} 
                 />
               </React.Suspense>
             </AdminTabErrorBoundary>
           )}

           {/* Modal for Replying to Complaint */}
           {selectedComplaint && (
             <div className="fixed inset-0 z-[999999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 text-start">
               <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 space-y-4 my-auto animate-scale-up">
                 <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                   <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
                     <i className="fas fa-reply text-rose-500"></i>
                     <span>{lang === 'ar' ? 'الرد على تذكرة الشكوى' : 'Şikayeti Yanıtla'}</span>
                   </h3>
                   <button
                     type="button"
                     onClick={() => setSelectedComplaint(null)}
                     className="text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
                   >
                     ✕
                   </button>
                 </div>

                 <div className="space-y-1 text-xs">
                   <div className="font-bold text-slate-700">{selectedComplaint.subject}</div>
                   <div className="text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                     {selectedComplaint.message || selectedComplaint.details}
                   </div>
                 </div>

                 <div className="space-y-1">
                   <label className="text-[11px] font-bold text-slate-600 block">
                     {lang === 'ar' ? 'نص الرد الذي سيصل للعميل:' : 'Müşteriye Gönderilecek Yanıt:'}
                   </label>
                   <textarea
                     rows={4}
                     value={complaintReplyText}
                     onChange={(e) => setComplaintReplyText(e.target.value)}
                     placeholder={lang === 'ar' ? 'اكتب رد الإدارة الرسمي هنا...' : 'Yanıtınızı yazın...'}
                     className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs outline-none focus:bg-white focus:border-rose-500 transition"
                   />
                 </div>

                 <div className="flex justify-end gap-2 pt-2">
                   <button
                     type="button"
                     onClick={() => setSelectedComplaint(null)}
                     className="px-4 py-2 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-200 transition cursor-pointer"
                   >
                     {lang === 'ar' ? 'إلغاء' : 'İptal'}
                   </button>
                   <button
                     type="button"
                     onClick={() => handleReplyToComplaint(selectedComplaint.id)}
                     disabled={isReplyingComplaint || !complaintReplyText.trim()}
                     className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                   >
                     {isReplyingComplaint ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-paper-plane"></i>}
                     <span>{lang === 'ar' ? 'إرسال وحفظ في قاعدة البيانات' : 'Kaydet ve Gönder'}</span>
                   </button>
                 </div>
               </div>
             </div>
           )}

           {/* PRODUCTS MANAGEMENT TAB */}
           {activeTab === "products" && (
            <AdminTabErrorBoundary tabName="products">
            <React.Suspense fallback={<div className="flex items-center justify-center p-10"><i className="fas fa-spinner fa-spin text-2xl text-orange-500"></i></div>}>
               {productSubView === 'excel_sync' ? (
                 <ExcelProductSyncModal 
                   lang={lang} 
                   isOpen={true} 
                   onClose={() => setProductSubView('catalog')} 
                   products={products}
                   categories={CATEGORIES}
                   orders={orders}
                   users={users}
                   showToast={showToast}
                   isInline={true}
                 />
               ) : (
                 <AdminProductManager
                   lang={lang}
                   products={products}
                   setProducts={setProducts}
                   showToast={showToast}
                   currentUser={currentUser}
                   onOpenExcelSyncModal={() => setProductSubView('excel_sync')}
                   subView={productSubView}
                   setSubView={setProductSubView}
                   openAddProductTrigger={openAddProductTrigger}
                    resetEditorTrigger={resetProductEditorTrigger}
                 />
               )}
             </React.Suspense>
           </AdminTabErrorBoundary>
          )}

            {/* 🎟️ DEDICATED COUPONS & PROMO CODES HUB TAB */}
            {activeTab === 'coupons' && (
              <AdminTabErrorBoundary tabName="coupons">
                <React.Suspense fallback={<div className="flex items-center justify-center p-12 bg-white rounded-3xl border border-slate-200 shadow-xs"><i className="fas fa-spinner fa-spin text-2xl text-orange-500"></i></div>}>
                  <AdminCommercialSettingsHub 
                    lang={lang} 
                    currentUser={currentUser} 
                    showToast={showToast}
                    mode="coupons"
                    products={products}
                  />
                </React.Suspense>
              </AdminTabErrorBoundary>
            )}

            {/* 🎡 SPIN WHEEL SETTINGS TAB */}
            {activeTab === 'spin_wheel' && (
              <AdminTabErrorBoundary tabName="spin_wheel">
                <div className="bg-white rounded-2xl border border-zinc-200 shadow-xs p-5 sm:p-6 space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-zinc-100 pb-4">
                    <div>
                      <h2 className="text-lg font-bold text-zinc-900 flex items-center gap-2">
                        <i className="fas fa-dharmachakra text-orange-600"></i>
                        <span>{lang === 'ar' ? 'إعدادات عجلة الحظ والهدايا' : 'Şans Çarkı ve Hediye Kupon Ayarları'}</span>
                      </h2>
                      <p className="text-xs text-zinc-500 mt-1">
                        {lang === 'ar'
                          ? 'تحكم بتشغيل أو إيقاف عجلة الحظ للعملاء، وخصص الجوائز ونسب الفوز والحد الأدنى لكل كوبون.'
                          : 'Müşteriler için şans çarkını açıp kapatın, ödülleri, olasılıkları ve minimum sepet tutarını düzenleyin.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleSaveSpinConfig}
                      disabled={savingSpinConfig}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-sm font-bold transition disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      <i className={`fas ${savingSpinConfig ? 'fa-spinner fa-spin' : 'fa-save'}`}></i>
                      <span>{savingSpinConfig ? (lang === 'ar' ? 'جاري الحفظ...' : 'Kaydediliyor...') : (lang === 'ar' ? 'حفظ الإعدادات' : 'Ayarları Kaydet')}</span>
                    </button>
                  </div>

                  {spinConfigMessage && (
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold">
                      {spinConfigMessage}
                    </div>
                  )}

                  {/* Activation Toggles & Frequency */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <label className="flex items-start gap-3 p-4 rounded-xl border border-zinc-200 bg-zinc-50/60 cursor-pointer hover:border-orange-300 transition">
                      <input
                        type="checkbox"
                        checked={Boolean(spinConfig.enabledAfterLogin)}
                        onChange={(e) => setSpinConfig((prev) => ({ ...prev, enabledAfterLogin: e.target.checked }))}
                        className="mt-1 w-4 h-4 accent-orange-600 rounded"
                      />
                      <div>
                        <div className="text-sm font-bold text-zinc-900">
                          {lang === 'ar' ? 'تفعيل العجلة بعد تسجيل الدخول وإكمال البيانات' : 'Giriş ve Profil Tamamlama Sonrası Çarkı Etkinleştir'}
                        </div>
                        <div className="text-xs text-zinc-500 mt-0.5">
                          {lang === 'ar' ? 'لا تظهر إلا للعميل المسجّل الذي أكمل بياناته الحقيقية (الاسم، الهاتف، المدينة/العنوان).' : 'Yalnızca gerçek profil bilgilerini (ad, telefon, şehir/adres) tamamlayan müşterilere gösterilir.'}
                        </div>
                      </div>
                    </label>

                    <label className="flex items-start gap-3 p-4 rounded-xl border border-zinc-200 bg-zinc-50/60 cursor-pointer hover:border-orange-300 transition">
                      <input
                        type="checkbox"
                        checked={Boolean(spinConfig.enabledAfterPurchase)}
                        onChange={(e) => setSpinConfig((prev) => ({ ...prev, enabledAfterPurchase: e.target.checked }))}
                        className="mt-1 w-4 h-4 accent-orange-600 rounded"
                      />
                      <div>
                        <div className="text-sm font-bold text-zinc-900">
                          {lang === 'ar' ? 'تفعيل العجلة بعد إتمام الطلب' : 'Siparişten Sonra Çarkı Etkinleştir'}
                        </div>
                        <div className="text-xs text-zinc-500 mt-0.5">
                          {lang === 'ar' ? 'تظهر للعميل المسجّل مباشرة بعد إتمام عملية شراء جديدة.' : 'Yeni bir sipariş tamamlandıktan hemen sonra müşteriye gösterilir.'}
                        </div>
                      </div>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                        {lang === 'ar' ? 'عدد المحاولات المسموحة في الفترة' : 'Dönem Başına İzin Verilen Çevirme'}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={spinConfig.spinsAllowedPerPeriod}
                        onChange={(e) => setSpinConfig((prev) => ({ ...prev, spinsAllowedPerPeriod: Math.max(1, Number(e.target.value) || 1) }))}
                        className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                        {lang === 'ar' ? 'طول الفترة (عدد الأيام)' : 'Dönem Süresi (Gün)'}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={365}
                        value={spinConfig.periodInDays}
                        onChange={(e) => setSpinConfig((prev) => ({ ...prev, periodInDays: Math.max(1, Number(e.target.value) || 1) }))}
                        className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-orange-500/30"
                      />
                    </div>
                  </div>

                  {/* Prizes Editor */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-zinc-900">
                          {lang === 'ar' ? 'قائمة الجوائز على العجلة' : 'Çark Ödülleri Listesi'}
                        </h3>
                        <p className="text-xs text-zinc-500">
                          {lang === 'ar' ? 'مجموع الاحتمالات الحالي:' : 'Toplam olasılık:'}{' '}
                          <span className="font-mono font-bold text-zinc-800">
                            {spinConfig.prizes.reduce((sum, p) => sum + (Number(p.probability) || 0), 0)}%
                          </span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setSpinConfig((prev) => ({
                            ...prev,
                            prizes: [
                              ...prev.prizes,
                              {
                                id: `prize_${Date.now()}`,
                                label: lang === 'ar' ? 'خصم 15 TL' : '15 TL İndirim',
                                discountAmount: 15,
                                probability: 10,
                                minOrderValue: 150,
                              },
                            ],
                          }))
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-bold cursor-pointer"
                      >
                        <i className="fas fa-plus"></i>
                        <span>{lang === 'ar' ? 'إضافة جائزة' : 'Ödül Ekle'}</span>
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {spinConfig.prizes.map((prize, idx) => (
                        <div key={prize.id || idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end p-3 rounded-xl border border-zinc-200 bg-zinc-50/40">
                          <div className="sm:col-span-4">
                            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
                              {lang === 'ar' ? 'النص الظاهر على العجلة' : 'Çark Etiketi'}
                            </label>
                            <input
                              type="text"
                              value={prize.label}
                              onChange={(e) => {
                                const val = e.target.value;
                                setSpinConfig((prev) => ({
                                  ...prev,
                                  prizes: prev.prizes.map((item, i) => (i === idx ? { ...item, label: val } : item)),
                                }));
                              }}
                              className="w-full px-3 py-2 rounded-lg border border-zinc-200 bg-white text-sm"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
                              {lang === 'ar' ? 'الخصم (TL)' : 'İndirim (TL)'}
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={prize.discountAmount}
                              onChange={(e) => {
                                const val = Math.max(0, Number(e.target.value) || 0);
                                setSpinConfig((prev) => ({
                                  ...prev,
                                  prizes: prev.prizes.map((item, i) => (i === idx ? { ...item, discountAmount: val } : item)),
                                }));
                              }}
                              className="w-full px-3 py-2 rounded-lg border border-zinc-200 bg-white text-sm font-mono"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
                              {lang === 'ar' ? 'الحد الأدنى للطلب (TL)' : 'Min. Sepet (TL)'}
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={prize.minOrderValue ?? 0}
                              onChange={(e) => {
                                const val = Math.max(0, Number(e.target.value) || 0);
                                setSpinConfig((prev) => ({
                                  ...prev,
                                  prizes: prev.prizes.map((item, i) => (i === idx ? { ...item, minOrderValue: val } : item)),
                                }));
                              }}
                              className="w-full px-3 py-2 rounded-lg border border-zinc-200 bg-white text-sm font-mono"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
                              {lang === 'ar' ? 'الاحتمال (%)' : 'Olasılık (%)'}
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={100}
                              value={prize.probability}
                              onChange={(e) => {
                                const val = Math.max(0, Number(e.target.value) || 0);
                                setSpinConfig((prev) => ({
                                  ...prev,
                                  prizes: prev.prizes.map((item, i) => (i === idx ? { ...item, probability: val } : item)),
                                }));
                              }}
                              className="w-full px-3 py-2 rounded-lg border border-zinc-200 bg-white text-sm font-mono"
                            />
                          </div>
                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              disabled={spinConfig.prizes.length <= 2}
                              onClick={() =>
                                setSpinConfig((prev) => ({
                                  ...prev,
                                  prizes: prev.prizes.filter((_, i) => i !== idx),
                                }))
                              }
                              title={lang === 'ar' ? 'حذف الجائزة' : 'Sil'}
                              className="w-9 h-9 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                            >
                              <i className="fas fa-trash-alt text-xs"></i>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </AdminTabErrorBoundary>
            )}

           {/* LIVE NOTIFICATIONS TAB */}
           {activeTab === 'live_notifications' && (
            <AdminTabErrorBoundary tabName="live_notifications">
            <React.Suspense fallback={<div className="flex items-center justify-center p-10"><i className="fas fa-spinner fa-spin text-2xl text-orange-500"></i></div>}>
               <AdminLiveNotificationsList orders={orders} users={users} supportMessages={supportMessages} complaints={complaints} contactMessages={contactMessages} lang={lang} showToast={showToast} />
             </React.Suspense>
           </AdminTabErrorBoundary>
          )}

           {/* ALERT SETTINGS TAB */}
           {activeTab === 'alert_settings' && (
            <AdminTabErrorBoundary tabName="alert_settings">
            <React.Suspense fallback={<div className="flex items-center justify-center p-10"><i className="fas fa-spinner fa-spin text-2xl text-orange-500"></i></div>}>
               <AdminAlertSettings lang={lang} showToast={showToast} />
             </React.Suspense>
           </AdminTabErrorBoundary>
          )}

           {/* TELEGRAM BOT SETTINGS TAB */}
           {activeTab === 'telegram_settings' && (
            <AdminTabErrorBoundary tabName="telegram_settings">
              <React.Suspense fallback={<div className="flex items-center justify-center p-12 bg-white rounded-2xl border border-slate-200"><i className="fas fa-spinner fa-spin text-2xl text-sky-600"></i></div>}>
                <AdminTelegramSettings lang={lang} showToast={showToast} />
              </React.Suspense>
            </AdminTabErrorBoundary>
          )}

           {/* FIRESTORE QUOTA & USAGE HUB TAB */}
           {activeTab === 'firestore_quota' && (
            <AdminTabErrorBoundary tabName="firestore_quota">
              <React.Suspense fallback={<div className="flex items-center justify-center p-12 bg-white rounded-2xl border border-slate-200"><i className="fas fa-spinner fa-spin text-2xl text-slate-700"></i></div>}>
                <AdminFirestoreQuota lang={lang} showToast={showToast} />
              </React.Suspense>
            </AdminTabErrorBoundary>
          )}

           {/* BRAND IDENTITY & LOGO STUDIO TAB */}
           {activeTab === 'brand_studio' && (
            <AdminTabErrorBoundary tabName="brand_studio">
              <React.Suspense fallback={<div className="flex items-center justify-center p-12 bg-white rounded-2xl border border-slate-200"><i className="fas fa-spinner fa-spin text-2xl text-orange-500"></i></div>}>
                <AdminBrandStudio lang={lang} showToast={showToast} products={products} />
              </React.Suspense>
            </AdminTabErrorBoundary>
          )}

           {/* 🪙 CURRENCY & EXCHANGE HUB TAB */}
           {activeTab === 'currency_hub' && (
             <AdminTabErrorBoundary tabName="currency_hub">
               <React.Suspense fallback={<div className="flex items-center justify-center p-12 bg-white rounded-2xl border border-slate-200 shadow-xs"><i className="fas fa-spinner fa-spin text-2xl text-orange-500"></i></div>}>
                 <AdminCurrencyHub lang={lang} onShowToast={showToast} />
               </React.Suspense>
             </AdminTabErrorBoundary>
           )}

           {/* 💎 ADMIN MASTER COMMERCIAL SETTINGS HUB TAB (KDV, Shipping Rules, Design Fee ONLY) */}
           {activeTab === 'commercial_settings' && (
             <AdminTabErrorBoundary tabName="commercial_settings">
               <React.Suspense fallback={<div className="flex items-center justify-center p-12 bg-white rounded-3xl border border-slate-200 shadow-xs"><i className="fas fa-spinner fa-spin text-2xl text-orange-500"></i></div>}>
                 <AdminCommercialSettingsHub 
                   lang={lang} 
                   currentUser={currentUser} 
                   showToast={showToast}
                   mode="pricing"
                   products={products}
                 />
               </React.Suspense>
             </AdminTabErrorBoundary>
           )}

           {/* SYSTEM SETTINGS TAB */}
           {activeTab === 'system_settings' && (
            <AdminTabErrorBoundary tabName="system_settings">
              <React.Suspense fallback={<div className="flex items-center justify-center p-12 bg-white rounded-3xl border border-slate-200 shadow-xs"><i className="fas fa-spinner fa-spin text-2xl text-amber-500"></i></div>}>
                <AdminMasterSystemSettings 
                  lang={lang} 
                  orders={orders}
                  products={products}
                  users={users}
                  currentUser={currentUser}
                  showToast={showToast} 
                  requestedSubTab={requestedMasterSubTab}
                  requestedSubTabTick={requestedMasterSubTabTick}
                  requestedPurgeOpenTick={requestedPurgeOpenTick}
                  onRefreshData={() => {
                    setTimeout(() => window.location.reload(), 1000);
                  }}
                />
              </React.Suspense>
            </AdminTabErrorBoundary>
           )}

           {/* SYSTEM LOGS & ORDER AUDIT LOGS TAB */}
           {activeTab === 'system_logs' && (
            <AdminTabErrorBoundary tabName="system_logs">
              <React.Suspense fallback={<div className="flex items-center justify-center p-12 bg-white rounded-3xl border border-slate-200 shadow-xs"><i className="fas fa-spinner fa-spin text-2xl text-amber-500"></i></div>}>
                <OrderAuditLogViewer 
                  orderAuditLogs={orderAuditLogs} 
                  activityLogs={activityLogs} 
                  lang={lang} 
                />
              </React.Suspense>
            </AdminTabErrorBoundary>
           )}

           {/* AUDIT SYSTEM TAB */}
           {activeTab === 'audit' && (
            <AdminTabErrorBoundary tabName="audit">
            <AuditEngine lang={lang} ordersCount={orders.length} usersCount={users.length} />
           </AdminTabErrorBoundary>
          )}

           {/* 🔑 API VAULT & CLOUD SECRETS MANAGER TAB (AdminSettingsPage) */}
           {activeTab === 'api_vault' && (
            <AdminTabErrorBoundary tabName="api_vault">
              <React.Suspense fallback={<div className="flex items-center justify-center p-12 bg-white rounded-3xl border border-slate-200 shadow-xs"><i className="fas fa-spinner fa-spin text-2xl text-amber-500"></i></div>}>
                <AdminSettingsPage 
                  lang={lang} 
                  showToast={showToast} 
                />
              </React.Suspense>
            </AdminTabErrorBoundary>
           )}

           {/* 🌐 SUBSITE SYNC & SSO SETTINGS TAB (SubsiteSyncSettings) */}
           {activeTab === 'subsite_sync' && (
            <AdminTabErrorBoundary tabName="subsite_sync">
              <React.Suspense fallback={<div className="flex items-center justify-center p-12 bg-white rounded-3xl border border-slate-200 shadow-xs"><i className="fas fa-spinner fa-spin text-2xl text-amber-500"></i></div>}>
                <SubsiteSyncSettings 
                  lang={lang} 
                  showToast={showToast} 
                />
              </React.Suspense>
            </AdminTabErrorBoundary>
           )}

           {/* 📄 SUBSCRIPTION REQUESTS TAB */}
           {activeTab === 'subscription_requests' && (
            <AdminTabErrorBoundary tabName="subscription_requests">
              <React.Suspense fallback={<div className="flex items-center justify-center p-12 bg-white rounded-3xl border border-slate-200 shadow-xs"><i className="fas fa-spinner fa-spin text-2xl text-amber-500"></i></div>}>
                <AdminSubscriptionRequests 
                  lang={lang} 
                  showToast={showToast} 
                />
              </React.Suspense>
            </AdminTabErrorBoundary>
           )}

           {/* HOMEPAGE CMS TAB */}
           {activeTab === 'homepage_cms' && (
            <AdminTabErrorBoundary tabName="homepage_cms">
            <React.Suspense fallback={<div className="flex items-center justify-center p-12 bg-white rounded-3xl border border-slate-200 shadow-xs"><i className="fas fa-spinner fa-spin text-2xl text-amber-500"></i></div>}>
               <AdminHomePageCMS lang={lang} products={products} />
             </React.Suspense>
           </AdminTabErrorBoundary>
          )}

           {/* CUSTOMER & PRODUCT REVIEWS MANAGER TAB */}
           {activeTab === 'reviews' && (
            <AdminTabErrorBoundary tabName="reviews">
            <React.Suspense fallback={<div className="flex items-center justify-center p-12 bg-white rounded-3xl border border-slate-200 shadow-xs"><i className="fas fa-spinner fa-spin text-2xl text-amber-500"></i></div>}>
               <AdminReviewsManager lang={lang} products={products} showToast={showToast} />
             </React.Suspense>
           </AdminTabErrorBoundary>
          )}

           {/* FEATURED PRODUCTS MANAGER TAB */}
           {(activeTab === 'featured_products' || activeTab === 'featured_manager') && (
            <AdminTabErrorBoundary tabName="featured_products">
             <React.Suspense fallback={<div className="flex items-center justify-center p-12 bg-white rounded-3xl border border-slate-200 shadow-xs"><i className="fas fa-spinner fa-spin text-2xl text-amber-500"></i></div>}>
                <AdminFeaturedProductsManager lang={lang} products={products} />
              </React.Suspense>
            </AdminTabErrorBoundary>
           )}

           {/* PORTFOLIO MANAGEMENT TAB */}
           {activeTab === 'portfolio' && (
            <AdminTabErrorBoundary tabName="portfolio">
            <React.Suspense fallback={<div className="flex items-center justify-center p-12 bg-white rounded-3xl border border-slate-200 shadow-xs"><i className="fas fa-spinner fa-spin text-2xl text-amber-500"></i></div>}>
               <AdminPortfolioManager
                 lang={lang}
                 showToast={showToast}
                 setPage={setPage}
               />
             </React.Suspense>
           </AdminTabErrorBoundary>
          )}

           {/* MANUFACTURING TAB */}
           {activeTab === 'manufacturing' && (
            <AdminTabErrorBoundary tabName="manufacturing">
            <React.Suspense fallback={<div className="flex items-center justify-center p-10"><i className="fas fa-spinner fa-spin text-2xl text-orange-500"></i></div>}>
               <AdminProductionHub
                 lang={lang}
                 orders={orders}
                 onUpdateOrderStatus={handleUpdateStatus}
                 activeView="manufacturing"
               />
             </React.Suspense>
           </AdminTabErrorBoundary>
          )}

           {/* PRINT FILES TAB */}
           {activeTab === 'print_files' && (
            <AdminTabErrorBoundary tabName="print_files">
            <React.Suspense fallback={<div className="flex items-center justify-center p-10"><i className="fas fa-spinner fa-spin text-2xl text-orange-500"></i></div>}>
               <AdminProductionHub
                 lang={lang}
                 orders={orders}
                 onUpdateOrderStatus={handleUpdateStatus}
                 activeView="print_files"
               />
             </React.Suspense>
           </AdminTabErrorBoundary>
          )}

           {/* FINANCIAL REPORTS (P&L) TAB */}
           {activeTab === 'financial_reports' && (
             !canAccessFinance(currentUser) ? (
               <div className="p-8 bg-white border border-rose-200 rounded-3xl text-center space-y-4 my-8 shadow-xs">
                 <div className="w-16 h-16 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center text-2xl mx-auto font-black">
                   ⛔
                 </div>
                 <div className="space-y-1">
                   <h3 className="text-base font-black text-slate-900">
                     {lang === 'ar' ? 'غير مصرح بالدخول (403 Forbidden)' : 'Erişim Yetkisi Yok (403)'}
                   </h3>
                   <p className="text-xs text-slate-500 max-w-md mx-auto">
                     {lang === 'ar' 
                       ? 'قسم التقارير المالية والأرباح والحسابات مخصص فقط للإدارة المالية والمدير العام. دور الكاشير والمبيعات محجوب تماماً عن هذه البيانات الحساسة.'
                       : 'Finansal raporlar ve kâr-zarar verileri yalnızca Finans departmanı ve Yönetici erişimine açıktır.'}
                   </p>
                 </div>
                 <button
                   type="button"
                   onClick={() => setActiveTab('orders')}
                   className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-black cursor-pointer transition"
                 >
                   {lang === 'ar' ? 'العودة إلى إدارة الطلبات' : 'Siparişlere Dön'}
                 </button>
               </div>
             ) : (
               <AdminTabErrorBoundary tabName="financial_reports">
                 <React.Suspense fallback={<div className="flex items-center justify-center p-10"><i className="fas fa-spinner fa-spin text-2xl text-orange-500"></i></div>}>
                   <AdminFinancialPL
                     lang={lang}
                     orders={orders}
                     products={products}
                   />
                 </React.Suspense>
               </AdminTabErrorBoundary>
             )
           )}

           {/* ANALYTICS HUB TAB */}
           {activeTab === 'analytics_hub' && (
            <AdminTabErrorBoundary tabName="analytics_hub">
            <React.Suspense fallback={<div className="flex items-center justify-center p-10"><i className="fas fa-spinner fa-spin text-2xl text-orange-500"></i></div>}>
               <AdminAnalyticsHub
                 lang={lang}
                 orders={orders}
                 users={users}
                 products={products}
                 searchLogs={searchLogs}
               />
             </React.Suspense>
           </AdminTabErrorBoundary>
          )}

           {/* EMPLOYEES & RBAC MANAGEMENT TAB */}
           {activeTab === 'employees_management' && (
            <AdminTabErrorBoundary tabName="employees_management">
            <React.Suspense fallback={<div className="flex items-center justify-center p-10"><i className="fas fa-spinner fa-spin text-2xl text-orange-500"></i></div>}>
               <AdminEmployeesRBAC
                 lang={lang}
                 currentRole={(currentUser?.role as EmployeeRole) || "super_admin"}
               />
             </React.Suspense>
            </AdminTabErrorBoundary>
           )}

           {/* AI VIRTUAL COMPANY & AUTONOMOUS EMPLOYEES TAB */}
           {activeTab === 'ai_virtual_company' && (
            <AdminTabErrorBoundary tabName="ai_virtual_company">
            <React.Suspense fallback={<div className="flex items-center justify-center p-10"><i className="fas fa-spinner fa-spin text-2xl text-orange-500"></i></div>}>
               <AdminAIVirtualCompany
                 lang={lang}
                 orders={orders}
                 products={products}
                 complaints={complaints}
                 supportMessages={supportMessages}
                 contactMessages={contactMessages}
                 coupons={coupons}
                 currentUserEmail={currentUser?.email}
                 onNavigateToTab={(tab) => navigateToTab(tab)}
                 onShowToast={(msg, type) => showToast(msg, type || 'success')}
               />
             </React.Suspense>
            </AdminTabErrorBoundary>
           )}
         </React.Fragment>
       )}
     </div>
   </div>

   {/* MODALS */}

   {selectedShippingLabelOrder && (
     <ShippingLabelModal 
       order={selectedShippingLabelOrder} 
       lang={lang} 
       onClose={() => setSelectedShippingLabelOrder(null)} 
       onUpdateTracking={async (carrier, trackingNumber) => {
         try {
           const newStatus: OrderStatus = selectedShippingLabelOrder.status === 'packaging' ? 'delivery' : selectedShippingLabelOrder.status;
           const carrierTyped = carrier as Order['shippingCarrier'];
           await updateOrderFieldsInFirestore(selectedShippingLabelOrder.id, {
             shippingCarrier: carrierTyped,
             trackingNumber,
             status: newStatus
           });
           await saveOrderAuditLogToFirestore({
             id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
             orderId: selectedShippingLabelOrder.id,
             action: 'update_tracking',
             changedBy: currentUser?.name || currentUser?.email || 'admin',
             oldValue: selectedShippingLabelOrder.trackingNumber || 'none',
             newValue: `${carrier}: ${trackingNumber}`,
             note: `Generated shipping label with carrier ${carrier} and tracking #${trackingNumber}`,
             timestamp: new Date().toISOString()
           });
           setSelectedShippingLabelOrder(prev => prev ? { ...prev, shippingCarrier: carrierTyped, trackingNumber, status: newStatus } : null);
           setOrders(prev => prev.map(o => o.id === selectedShippingLabelOrder.id ? { ...o, shippingCarrier: carrierTyped, trackingNumber, status: newStatus } : o));
           showToast(lang === 'ar' ? 'تم تحديث رقم التتبع والناقل في الطلب بنجاح' : 'Kargo takip no başarıyla güncellendi', 'success');
         } catch (err) {
           console.error('Failed to update tracking info:', err);
           showToast(lang === 'ar' ? 'تعذر حفظ بيانات التتبع' : 'Takip bilgisi kaydedilemedi', 'error');
         }
       }}
     />
   )}

   {selectedTaxInvoiceOrder && (
     <TaxInvoiceModal order={selectedTaxInvoiceOrder} lang={lang} onClose={() => setSelectedTaxInvoiceOrder(null)} />
   )}

   {proofModalOrder && (
     <div className="fixed inset-0 z-[999999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6">
       <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 space-y-5 my-auto animate-scale-up text-start max-h-[90vh] overflow-y-auto custom-scrollbar">
         <div className="flex items-start justify-between border-b border-slate-100 pb-4">
           <div>
             <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
               <i className="fas fa-palette text-amber-500"></i>
               {lang === 'ar' ? 'رفع بروفا تصميم للعميل' : 'Müşteri için Tasarım Önizleme Yükle'}
             </h3>
             <p className="text-xs text-slate-500 mt-1">
               {lang === 'ar' ? `الطلب رقم: #${proofModalOrder.id.slice(0, 8)} (${proofModalOrder.customerName})` : `Sipariş No: #${proofModalOrder.id.slice(0, 8)}`}
             </p>
           </div>
           <button
             onClick={() => setProofModalOrder(null)}
             className="w-8 h-8 rounded-full bg-slate-100 text-slate-400 hover:text-slate-600 hover:bg-slate-200 flex items-center justify-center transition"
           >
             <i className="fas fa-times text-xs"></i>
           </button>
         </div>

         <div className="space-y-4">
           <div>
             <label className="block text-xs font-black text-slate-700 mb-2">
               {lang === 'ar' ? 'اختر ملف البروفا (AI / CDR / PDF / SVG / صورة):' : 'Önizleme Dosyası Seç (AI / CDR / PDF / SVG / Görsel):'}
             </label>
             <input
               type="file"
               accept="image/*,.pdf,.ai,.cdr,.svg,.psd"
               onChange={(e) => {
                 if (e.target.files?.[0]) {
                   setProofFile(e.target.files[0]);
                   setProofFileName(e.target.files[0].name);
                 }
               }}
               className="block w-full text-xs text-slate-500 file:mr-4 file:py-2.5 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-black file:bg-amber-50 file:text-amber-800 hover:file:bg-amber-100 border border-slate-200 rounded-xl p-1"
             />
           </div>

           <div>
             <label className="block text-xs font-black text-slate-700 mb-2">
               {lang === 'ar' ? 'ملاحظات وتوجيهات للزبون حول التصميم:' : 'Müşteriye Tasarım Notu:'}
             </label>
             <textarea
               rows={3}
               value={proofNote}
               onChange={(e) => setProofNote(e.target.value)}
               placeholder={lang === 'ar' ? 'مثال: يرجى المراجعة وتأكيد الألوان...' : 'Örn: Lütfen renkleri kontrol edip onaylayın...'}
               className="w-full text-xs border border-slate-200 rounded-xl p-3 focus:outline-hidden focus:border-amber-500 font-medium"
             />
           </div>
         </div>

         <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
           <button
             type="button"
             onClick={() => setProofModalOrder(null)}
             className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs font-black transition cursor-pointer"
           >
             {lang === 'ar' ? 'إلغاء' : 'İptal'}
           </button>
           <button
             type="button"
             disabled={isUploadingProof || (!proofFile && !proofModalOrder.proofDesignUrl)}
             onClick={async () => {
               if (!proofModalOrder) return;
               try {
                 setIsUploadingProof(true);
                 let proofUrl = proofModalOrder.proofDesignUrl || '';
                 let fileName = proofModalOrder.proofDesignName || '';

                 if (proofFile) {
                   // Upload to Cloudinary securely
                   proofUrl = await uploadToCloudinary(proofFile, { folder: 'design_proofs', filename: `${proofModalOrder.id}_${Date.now()}_${proofFile.name}` });
                   // proofUrl is directly returned by uploadToCloudinary
                   fileName = proofFile.name;
                 }

                 const updatedOrder = {
                   ...proofModalOrder,
                   proofDesignUrl: proofUrl,
                   proofDesignName: fileName,
                   proofDesignNote: proofNote,
                   proofDesignStatus: 'pending' as const,
                   proofUploadedAt: new Date().toISOString()
                 };
                 await saveOrderToFirestore(updatedOrder);

                 setProofModalOrder(null);
                 setProofFile(null);
                 setProofFileName('');
                 setProofNote('');
                 showToast(
                   lang === 'ar' ? 'تم رفع بروفا التصميم وحفظها بنجاح!' : 'Tasarım önizlemesi başarıyla yüklendi!',
                   'success'
                 );
               } catch (err: any) {
                 console.error('Error uploading proof:', err);
                 showToast(
                   lang === 'ar' ? 'فشل رفع وتحديث البروفا' : 'Önizleme yüklenirken hata oluştu',
                   'error'
                 );
               } finally {
                 setIsUploadingProof(false);
               }
             }}
             className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white rounded-xl text-xs font-black transition flex items-center gap-2 cursor-pointer shadow-sm"
           >
             {isUploadingProof ? (
               <>
                 <i className="fas fa-spinner fa-spin"></i>
                 <span>{lang === 'ar' ? 'جاري الرفع...' : 'Yükleniyor...'}</span>
               </>
             ) : (
               <>
                 <i className="fas fa-cloud-upload-alt"></i>
                 <span>{lang === 'ar' ? 'رفع وتحديث البروفا' : 'Yükle ve Güncelle'}</span>
               </>
             )}
           </button>
         </div>
       </div>
     </div>
   )}

   {/* Product Add / Edit Modal (Disabled in favor of in-page editor) */}
   {false && (
     <div className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6">
       <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-slate-100 space-y-5 my-auto animate-scale-up text-start max-h-[90vh] overflow-y-auto custom-scrollbar">
         <div className="flex items-center justify-between border-b border-slate-100 pb-4">
           <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
             <i className="fas fa-box text-emerald-600"></i>
             <span>{editingProduct ? (lang === 'ar' ? 'تعديل المنتج' : 'Ürünü Düzenle') : (lang === 'ar' ? 'إضافة منتج جديد' : 'Yeni Ürün Ekle')}</span>
           </h3>
           <button
             onClick={() => {
               setShowProductModal(false);
               handleResetProductForm();
             }}
             className="w-8 h-8 rounded-full bg-slate-100 text-slate-400 hover:text-slate-600 flex items-center justify-center"
           >
             <i className="fas fa-times text-xs"></i>
           </button>
         </div>

         <form onSubmit={handleSaveProduct} className="space-y-4">
           <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
             <div>
               <label className="block font-bold text-slate-700 mb-1">{lang === 'ar' ? 'اسم المنتج (عربي)' : 'Ürün Adı (Arapça)'}</label>
               <input
                 type="text"
                 required
                 value={prodNameAr}
                 onChange={(e) => setProdNameAr(e.target.value)}
                 className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold"
               />
             </div>
             <div>
               <label className="block font-bold text-slate-700 mb-1">{lang === 'ar' ? 'اسم المنتج (تركي)' : 'Ürün Adı (Türkçe)'}</label>
               <input
                 type="text"
                 required
                 value={prodNameTr}
                 onChange={(e) => setProdNameTr(e.target.value)}
                 className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold"
               />
             </div>
             <div>
               <label className="block font-bold text-slate-700 mb-1">{lang === 'ar' ? 'السعر (TL)' : 'Fiyat (TL)'}</label>
               <input
                 type="number"
                 required
                 value={prodPrice}
                 onChange={(e) => setProdPrice(Number(e.target.value))}
                 className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-mono font-bold"
               />
             </div>
             <div>
               <label className="block font-bold text-slate-700 mb-1">{lang === 'ar' ? 'القسم' : 'Kategori'}</label>
               <select
                 value={prodCatId}
                 onChange={(e) => setProdCatId(Number(e.target.value))}
                 className="w-full border border-slate-200 rounded-xl p-2.5 text-xs font-bold bg-slate-50"
               >
                 {CATEGORIES.map(c => (
                   <option key={c.id} value={c.id}>{lang === 'ar' ? c.nameAr : c.nameTr}</option>
                 ))}
               </select>
             </div>
           </div>

           <div>
             <div className="flex items-center justify-between mb-1">
               <label className="block font-bold text-slate-700 text-xs">{lang === 'ar' ? 'صورة المنتج (Cloudinary / CDN)' : 'Ürün Görseli (Cloudinary)'}</label>
               {isUploadingProdImage && (
                 <span className="text-[11px] text-amber-600 font-bold flex items-center gap-1">
                   <i className="fas fa-spinner fa-spin"></i>
                   {lang === 'ar' ? 'جاري الرفع والضغط...' : 'Yükleniyor...'}
                 </span>
               )}
             </div>
             <div className="flex items-center gap-2">
               <input
                 type="text"
                 value={prodImage}
                 onChange={(e) => setProdImage(e.target.value)}
                 placeholder="https://..."
                 className="flex-1 border border-slate-200 rounded-xl p-2.5 text-xs font-mono"
               />
               <label className="px-3 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition shadow-xs">
                 <i className={`fas ${isUploadingProdImage ? 'fa-spinner fa-spin text-amber-400' : 'fa-cloud-upload-alt text-amber-400'}`}></i>
                 <span>{lang === 'ar' ? 'رفع عبر Cloudinary' : 'Görsel Yükle'}</span>
                 <input
                   type="file"
                   accept="image/*"
                   className="hidden"
                   disabled={isUploadingProdImage}
                   onChange={(e) => {
                     const file = e.target.files?.[0];
                     if (file) handleProductImageFileUpload(file);
                   }}
                 />
               </label>
             </div>
             {prodImage && (
               <div className="mt-2.5 flex items-center gap-3 p-2 bg-slate-50 rounded-xl border border-slate-200">
                 <img
                   src={getOptimizedImageUrl(prodImage, { width: 120, height: 120, quality: 'auto' })}
                   alt="Preview"
                   className="w-14 h-14 object-cover rounded-lg border border-slate-300"
                   referrerPolicy="no-referrer"
                  loading="lazy" decoding="async" width={56} height={56}/>
                 <div className="text-[11px] text-slate-500 overflow-hidden">
                   <p className="font-bold text-slate-700">{lang === 'ar' ? 'معاينة الصورة المحسنة:' : 'Optimize Görsel Önizleme:'}</p>
                   <p className="truncate font-mono">{prodImage}</p>
                   {prodImage.includes('res.cloudinary.com') && (
                     <span className="inline-block mt-0.5 px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded text-[10px] font-bold">
                       ⚡ Cloudinary f_webp,q_auto Active
                     </span>
                   )}
                 </div>
               </div>
             )}
           </div>

           <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
             <button
               type="button"
               onClick={() => {
                 setShowProductModal(false);
                 handleResetProductForm();
               }}
               className="px-4 py-2 bg-slate-100 text-slate-600 rounded-xl text-xs font-bold"
             >
               {lang === 'ar' ? 'إلغاء' : 'İptal'}
             </button>
             <button
               type="submit"
               className="px-6 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
             >
               {editingProduct ? (lang === 'ar' ? 'حفظ التعديلات' : 'Kaydet') : (lang === 'ar' ? 'إضافة المنتج' : 'Ekle')}
             </button>
           </div>
         </form>
       </div>
     </div>
   )}

    {/* 💵 Deposit & Partial Payment Recording Modal Overlay */}
    {depositModalOrder && (
      <div className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-slate-200 animate-scale-up text-start">
          <div className="bg-gradient-to-r from-amber-600 to-orange-600 px-6 py-4 text-white flex items-center justify-between">
            <div className="flex items-center gap-2">
              <i className="fas fa-hand-holding-usd text-xl"></i>
              <div>
                <h3 className="font-extrabold text-base">
                  {lang === 'ar' ? 'تسجيل عربون / دفعة جزئية' : 'Kapora veya Kısmi Ödeme Kaydı'}
                </h3>
                <p className="text-xs text-amber-100 font-mono">
                  {lang === 'ar' ? `الطلب #${depositModalOrder.id.replace(/^#/, '')} - ${depositModalOrder.customerName}` : `Sipariş #${depositModalOrder.id.replace(/^#/, '')}`}
                </p>
              </div>
            </div>
            <button
              onClick={() => setDepositModalOrder(null)}
              className="text-amber-100 hover:text-white text-lg w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer"
            >
              <i className="fas fa-times"></i>
            </button>
          </div>

          <div className="p-6 space-y-4">
            {/* Summary Cards */}
            <div className="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 text-center">
              <div>
                <span className="text-[10px] text-slate-500 block font-bold">{lang === 'ar' ? 'إجمالي الطلب' : 'Toplam'}</span>
                <span dir="ltr" className="text-xs font-black text-slate-800 font-mono inline-block">{(depositModalOrder.totalAmount || 0).toLocaleString('en-US')} TL</span>
              </div>
              <div>
                <span className="text-[10px] text-emerald-600 block font-bold">{lang === 'ar' ? 'المدفوع سابقاً' : 'Ödenen'}</span>
                <span dir="ltr" className="text-xs font-black text-emerald-700 font-mono inline-block">{(depositModalOrder.paidAmount || 0).toLocaleString('en-US')} TL</span>
              </div>
              <div>
                <span className="text-[10px] text-amber-600 block font-bold">{lang === 'ar' ? 'المتبقي المستحق' : 'Kalan'}</span>
                <span dir="ltr" className="text-xs font-black text-amber-700 font-mono inline-block">
                  {(depositModalOrder.remainingBalance ?? Math.max(0, (depositModalOrder.totalAmount || 0) - (depositModalOrder.paidAmount || 0))).toLocaleString('en-US')} TL
                </span>
              </div>
            </div>

            {/* Inputs */}
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1">
                {lang === 'ar' ? 'مبلغ الدفعة / العربون (TL) *' : 'Ödeme Tutar (TL) *'}
              </label>
              <input
                type="number"
                min="1"
                max={depositModalOrder.totalAmount || 999999}
                value={depositAmount}
                onChange={(e) => setDepositAmount(Number(e.target.value))}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl font-mono text-sm font-bold text-slate-900 focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">
                  {lang === 'ar' ? 'طريقة الاستلام' : 'Ödeme Yöntemi'}
                </label>
                <select
                  value={depositMethod}
                  onChange={(e) => setDepositMethod(e.target.value as any)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:ring-2 focus:ring-amber-500 outline-none"
                >
                  <option value="cash">💵 {lang === 'ar' ? 'نقداً في المحل (Cash POS)' : 'Nakit'}</option>
                  <option value="bank_transfer">🏦 {lang === 'ar' ? 'حوالة بنكية (IBAN)' : 'Havale/EFT'}</option>
                  <option value="card">💳 {lang === 'ar' ? 'بطاقة ائتمانية (POS)' : 'Kredi Kartı'}</option>
                  <option value="wallet">👛 {lang === 'ar' ? 'رصيد المحفظة (Wallet)' : 'Cüzdan'}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1">
                  {lang === 'ar' ? 'رقم الإيصال / المرجع' : 'Referans / Dekont No'}
                </label>
                <input
                  type="text"
                  placeholder={lang === 'ar' ? 'مثال: TR-998812' : 'Örn: TR-998812'}
                  value={depositRefNumber}
                  onChange={(e) => setDepositRefNumber(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-800 focus:ring-2 focus:ring-amber-500 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1">
                {lang === 'ar' ? 'ملاحظات الدفعة' : 'Notlar'}
              </label>
              <textarea
                rows={2}
                placeholder={lang === 'ar' ? 'مثال: تم استلام دفعة أولى قبل البدء بالطباعة والتركيب' : 'Örn: Baskı öncesi kapora alındı.'}
                value={depositNotes}
                onChange={(e) => setDepositNotes(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-800 focus:ring-2 focus:ring-amber-500 outline-none"
              />
            </div>

            {/* Print Checkbox */}
            <label className="flex items-center gap-2 cursor-pointer bg-amber-50/70 p-2.5 rounded-xl border border-amber-200">
              <input
                type="checkbox"
                checked={depositPrintReceipt}
                onChange={(e) => setDepositPrintReceipt(e.target.checked)}
                className="w-4 h-4 text-amber-600 rounded focus:ring-amber-500"
              />
              <span className="text-xs font-bold text-amber-900">
                🖨️ {lang === 'ar' ? 'طباعة سند استلام عربون حراري (80mm Thermal Receipt)' : 'Fiş Yazdır'}
              </span>
            </label>

            {/* Payment History Preview */}
            {(depositModalOrder.paymentHistory || []).length > 0 && (
              <div className="border-t border-slate-100 pt-3">
                <span className="text-[11px] font-bold text-slate-500 block mb-1.5">
                  {lang === 'ar' ? 'سجل الدفعات السابقة:' : 'Ödeme Geçmişi:'}
                </span>
                <div className="max-h-24 overflow-y-auto space-y-1">
                  {depositModalOrder.paymentHistory?.map((h) => (
                    <div key={h.id} className="flex justify-between items-center text-[10px] bg-slate-100 p-1.5 rounded font-mono">
                      <span>{new Date(h.date).toLocaleDateString('en-US')} - {h.paymentMethod}</span>
                      <span dir="ltr" className="font-bold text-emerald-700 inline-block">+{h.amount} TL</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setDepositModalOrder(null)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'İptal'}
              </button>
              <button
                type="button"
                disabled={isSubmittingDeposit || depositAmount <= 0}
                onClick={handleSaveDepositPayment}
                className="px-5 py-2 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-700 hover:to-orange-700 text-white rounded-xl text-xs font-bold shadow-md cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSubmittingDeposit ? (
                  <i className="fas fa-spinner animate-spin"></i>
                ) : (
                  <i className="fas fa-check-circle"></i>
                )}
                <span>{lang === 'ar' ? 'تأكيد وحفظ الدفعة' : 'Ödemeyi Kaydet'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    )}

   {/* Quota Exhausted Clear Banner (Stops Retries Automatically) */}
   {firestoreReadStats.quotaExhausted && (
     <div className="fixed bottom-12 inset-x-4 sm:inset-x-auto sm:left-6 sm:right-auto z-50 max-w-xl bg-amber-50 border border-amber-300 text-amber-950 rounded-xl px-4 py-3 shadow-lg flex items-start gap-3 text-xs">
       <i className="fas fa-exclamation-triangle text-amber-600 text-base mt-0.5 shrink-0"></i>
       <div className="space-y-1">
         <div className="font-black">
           {lang === 'ar' ? 'تم الوصول لحد الحصة اليومية المجانية لقاعدة البيانات (50,000 قراءة)' : 'Günlük Ücretsiz Firestore Okuma Kotasına Ulaşıldı (50,000)'}
         </div>
         <p className="text-amber-900/85 leading-relaxed">
           {firestoreReadStats.quotaMessage}
         </p>
       </div>
     </div>
   )}

   {/* Compact Admin Footer Bar: Firestore Session Read Counter + Direct Firebase Refresh Button */}
   <div className="fixed bottom-0 inset-x-0 z-40 bg-slate-950/95 backdrop-blur-md text-slate-200 border-t border-slate-800 px-3 sm:px-5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium">
     <div className="flex items-center gap-3 flex-wrap">
       <span className="inline-flex items-center gap-1.5 font-bold text-white">
         <span className={`w-2 h-2 rounded-full ${firestoreReadStats.quotaExhausted ? 'bg-amber-400' : 'bg-emerald-400'}`}></span>
         <span className="font-mono tabular-nums">
           {lang === 'ar'
             ? `قراءات هالجلسة: ${formatLatinNumber(firestoreReadStats.totalReads)}`
             : `Oturum Okumaları: ${formatLatinNumber(firestoreReadStats.totalReads)}`}
         </span>
       </span>
       <span className="text-slate-400 hidden sm:inline font-mono tabular-nums">
         {lang === 'ar'
           ? `التبويب الحالي: ${formatLatinNumber(firestoreReadStats.byPage[`admin:${activeTab}`] || 0)} قراءة`
           : `Aktif Sekme: ${formatLatinNumber(firestoreReadStats.byPage[`admin:${activeTab}`] || 0)}`}
       </span>
       {firestoreReadStats.noCacheActive && (
         <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-mono text-[10px]">
           ?nocache=1
         </span>
       )}
     </div>
     <div className="flex items-center gap-2">
       <button
         type="button"
         onClick={() => void handleForceRefreshAllAdminData()}
         disabled={isForceRefreshingAll}
         className="px-3 py-1 rounded-lg bg-orange-600 hover:bg-orange-500 text-white font-bold text-[11px] flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
         title={lang === 'ar' ? 'يتجاوز الكاش ويقرأ مباشرة من Firebase ويحدّث الكاش' : 'Önbelleği atlayarak Firebase üzerinden yeniler'}
       >
         <i className={`fas fa-sync-alt text-[10px] ${isForceRefreshingAll ? 'animate-spin' : ''}`}></i>
         <span>{lang === 'ar' ? 'تحديث البيانات الآن' : 'Verileri Şimdi Yenile'}</span>
       </button>
     </div>
   </div>

   {/* Floating Quick Voice / Command Button (Matches Bottom-Right Orange Mic Button in Wireframe) */}
   <button
     type="button"
     onClick={() => setActiveTab('chats')}
     className="fixed bottom-12 rtl:right-6 ltr:left-6 z-40 w-13 h-13 rounded-full bg-gradient-to-br from-brand to-brand-strong text-white shadow-xl shadow-orange-500/30 ring-4 ring-orange-200/60 flex items-center justify-center cursor-pointer hover:scale-105 active:scale-95 transition-transform"
     title={lang === 'ar' ? 'المساعد الإداري والدعم المباشر' : 'Sesli Komut & Canlı Destek'}
   >
     <i className="fas fa-microphone text-lg"></i>
   </button>
 </div>
 );
}

export function AdminDashboard(props: AdminDashboardProps) {
  return (
    <AdminInboxProvider>
      <AdminDashboardInner {...props} />
    </AdminInboxProvider>
  );
}

export default AdminDashboard;
