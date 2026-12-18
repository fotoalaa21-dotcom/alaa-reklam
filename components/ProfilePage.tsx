import React, { useState, useEffect, useRef, useMemo } from 'react';
import { formatOrderId } from '../utils/orderUtils';
const defaultPrintFallbackImg = 'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/alaa_reklam/site_assets/portfolio-offset-print.png';
import { auth } from '../firebase';
import { authFetch } from '../utils/authFetch';
import { Lang, Order, OrderStatus, CartItem, PaymentStatus, User, TokenizedPaymentMethod, SupportMessage, Complaint } from '../types';
import { ALL_COUNTRIES, getCountryByPhoneOrCode, TURKEY_CITIES, CityData, DistrictData, NeighborhoodData, getCountryDisplayName, getCityDisplayName, getDistrictDisplayName, matchLocationHierarchy, buildGoogleFormattedAddress } from '../locations_data';
import { getNeighborhoodsForDistrict, matchNeighborhood, getNeighborhoodDisplayName } from '../neighborhoods_data';
import { InternationalPhoneInput } from './InternationalPhoneInput';
import UnifiedAddressForm, { UnifiedAddressData } from './UnifiedAddressForm';
import { CONTACT_INFO, PRODUCTS_DB } from '../constants';
import { useCompanyProfile } from '../utils/companyProfile';
import { 
  saveUserToFirestore, 
  updateOrderFieldsInFirestore,
  getOrdersFromFirestore,
  deleteOrderFromFirestore, 
  listenToOrders,
  listenToUserOrders,
  syncUserOrdersFromFirestore,
  listenToUsers,
  signUpWithAuth,
  signInWithAuth,
  resetPasswordWithAuth,
  signOutUser,
  clearLocalSessionCache,
  deleteCurrentUserAccount,
  updateUserPasswordInAuth,
  signInWithGoogleAuth,
  getGoogleAuthErrorMessage,
  saveSupportMessage,
  listenToSupportMessages,
  listenToPromoNotifications,
  deletePromoNotification,
  clearAllPromoNotifications,
  uploadFileToStorage,
  submitComplaint,
  listenToUserComplaints
} from '../firebaseService';
import { requestFCMPermission, sendOfferFCMNotification } from '../fcm';
import { getProductDefaultImage } from '../utils/productImageHelper';
import { playStatusUpdateSound } from '../utils/sound';
import { checkRateLimit, resetRateLimit, LOGIN_RATE_LIMIT_CONFIG } from '../utils/rateLimiter';
import { triggerSignupSuccessModal, setSignupPendingState } from '../utils/actionPopup';

const LiveTrackingMap = React.lazy(() => import('./LiveTrackingMap'));
const TaxInvoiceModal = React.lazy(() => import('./TaxInvoiceModal').then(m => ({ default: m.TaxInvoiceModal })));
const CouponsPage = React.lazy(() => import('./CouponsPage').then(m => ({ default: m.CouponsPage })));

const getGoogleMapsKey = () => {
  return (
    (typeof process !== 'undefined' && (process.env.GOOGLE_MAPS_PLATFORM_KEY || process.env.GOOGLE_MAPS_PLATFORM_API_KEY)) ||
    (import.meta as any).env?.VITE_GOOGLE_MAPS_PLATFORM_API_KEY ||
    (import.meta as any).env?.VITE_GOOGLE_MAPS_PLATFORM_KEY ||
    (globalThis as any).GOOGLE_MAPS_PLATFORM_KEY ||
    ''
  );
};

import { DEFAULT_COUPONS } from '../src/data/defaultCoupons';
import { Coupon } from '../types';
import { useCurrency } from '../CurrencyContext';
import { applyPageTranslation } from '../translations';

interface ProfilePageProps {
  lang: Lang;
  setLang?: (l: Lang) => void;
  setPage: (p: string) => void;
  currentUser: User | null;
  setCurrentUser: (u: User | null) => void;
  onLoginSuccess?: (user: User) => void;
  favorites?: string[];
  toggleFavorite?: (id: string) => void;
  addToCart?: (item: any) => void;
  coupons?: Coupon[];
  onAddCouponCode?: (code: string) => boolean | Promise<boolean>;
  onNavigateToShop?: (coupon?: Coupon) => void;
}

// In production configuration, no dummy/mock users are pre-populated
const INITIAL_MOCK_USERS: User[] = [];

const INITIAL_MOCK_ORDERS: Order[] = [];

const STATUS_STAGES = [
  { key: 'received', labelAr: 'استلام الطلب 📥', labelTr: 'Sipariş Alındı 📥', icon: 'fa-file-invoice', color: 'text-blue-600 bg-blue-50 border-blue-200' },
  { key: 'review', labelAr: 'البدء بالتصميم 🎨', labelTr: 'Tasarım Başladı 🎨', icon: 'fa-palette', color: 'text-amber-600 bg-amber-50 border-amber-200' },
  { key: 'production', labelAr: 'طباعة وقص 🖨️', labelTr: 'Baskı & Kesim 🖨️', icon: 'fa-print', color: 'text-brand bg-brand-soft border-brand-border' },
  { key: 'packaging', labelAr: 'التجهيز النهائي 🛠️', labelTr: 'Son Hazırlık 🛠️', icon: 'fa-box', color: 'text-amber-600 bg-amber-50 border-amber-200' },
  { key: 'delivery', labelAr: 'جاري التوصيل 🚚', labelTr: 'Kurye Dağıtımda 🚚', icon: 'fa-truck', color: 'text-blue-600 bg-blue-50 border-blue-200' },
  { key: 'delivered', labelAr: 'تم التسليم 🏡', labelTr: 'Teslim Edildi 🏡', icon: 'fa-check-circle', color: 'text-emerald-600 bg-emerald-50 border-emerald-200' },
];

// Simplified Customer-Facing 3-Stage UI Display Mapping
const CUSTOMER_STATUS_STAGES = [
  { key: 'processing', labelAr: 'قيد التجهيز 🛠️', labelTr: 'Hazırlanıyor 🛠️', icon: 'fa-cogs', color: 'text-amber-700 bg-amber-50 border-amber-200', progressPercent: 33 },
  { key: 'shipping', labelAr: 'قيد الشحن 🚚', labelTr: 'Kargoda 🚚', icon: 'fa-truck-fast', color: 'text-blue-700 bg-blue-50 border-blue-200', progressPercent: 66 },
  { key: 'delivered', labelAr: 'تم التسليم 🏡', labelTr: 'Teslim Edildi 🏡', icon: 'fa-check-circle', color: 'text-emerald-700 bg-emerald-50 border-emerald-200', progressPercent: 100 },
];

const getCustomerStageIndex = (status?: string): number => {
  if (!status) return 0;
  const s = status.toLowerCase();
  if (['delivery', 'shipped', 'in_delivery', 'kargo', 'kargoda', 'shipping'].includes(s)) return 1;
  if (['delivered', 'completed', 'teslim'].includes(s)) return 2;
  return 0; // received, review, production, packaging, etc.
};

const getCustomerStage = (status?: string) => {
  const idx = getCustomerStageIndex(status);
  return CUSTOMER_STATUS_STAGES[idx] || CUSTOMER_STATUS_STAGES[0];
};

const sanitizeOrder = (o: Order): Order => {
  let amt = Number(o.totalAmount);
  if (isNaN(amt) || !isFinite(amt) || amt > 10000000 || amt <= 0) {
    if (o.items && o.items.length > 0) {
      amt = o.items.reduce((sum, item) => sum + ((Number(item.price) || 0) * (Number(item.quantity) || 1)), 0);
    }
    if (isNaN(amt) || amt <= 0 || amt > 10000000) {
      amt = 1200;
    }
  }
  return { ...o, totalAmount: amt };
};

const formatDateArTr = (dateStr: string | undefined | null, currentLang: Lang) => {
  if (!dateStr || typeof dateStr !== 'string' || dateStr.trim() === '') {
    const now = new Date();
    return `${now.getDate()}/${now.getMonth() + 1}/${now.getFullYear()}`;
  }
  try {
    const monthsAr = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    const monthsTr = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return dateStr;
    const day = date.getDate();
    const monthIdx = date.getMonth();
    const year = date.getFullYear();
    if (currentLang === 'ar') {
      return `${day} ${monthsAr[monthIdx]} ${year}`;
    } else {
      return `${day} ${monthsTr[monthIdx]} ${year}`;
    }
  } catch (e) {
    return dateStr;
  }
};

interface DistrictDataLocal {
  tr: string;
  ar: string;
}

interface CityDataLocal {
  tr: string;
  ar: string;
  districts: DistrictDataLocal[];
}

const TURKEY_CITIES_OLD: CityDataLocal[] = [
  {
    tr: 'İstanbul',
    ar: 'إسطنبول',
    districts: [
      { tr: 'Fatih', ar: 'الفاتح' },
      { tr: 'Esenyurt', ar: 'إيسنيورت' },
      { tr: 'Şişli', ar: 'شيشلي' },
      { tr: 'Kadıköy', ar: 'كاديكوي' },
      { tr: 'Başakşehir', ar: 'باشاك شهير' },
      { tr: 'Beylikdüzü', ar: 'بيليك دوزو' },
      { tr: 'Zeytinburnu', ar: 'زيتون بورنو' },
      { tr: 'Avcılar', ar: 'أفجيلار' },
      { tr: 'Bağcılar', ar: 'باغجيلار' },
      { tr: 'Pendik', ar: 'بينديك' },
      { tr: 'Ümraniye', ar: 'أومرانية' },
      { tr: 'Kağıthane', ar: 'كاغيت هانة' },
      { tr: 'Bakırköy', ar: 'باكيركوي' },
      { tr: 'Sarıyer', ar: 'ساريير' },
      { tr: 'Eyüpsultan', ar: 'أيوب سلطان' },
      { tr: 'Üsküdar', ar: 'أوسكودار' }
    ]
  },
  {
    tr: 'Mersin',
    ar: 'ميرسين',
    districts: [
      { tr: 'Akdeniz', ar: 'أكدينيز' },
      { tr: 'Toroslar', ar: 'طوروسلار' },
      { tr: 'Yenişehir', ar: 'ينيشهير' },
      { tr: 'Mezitli', ar: 'ميزيتلي' },
      { tr: 'Tarsus', ar: 'طرسوس' },
      { tr: 'Silifke', ar: 'سيليفكي' },
      { tr: 'Anamur', ar: 'أنامور' },
      { tr: 'Erdemli', ar: 'إردمبي' }
    ]
  },
  {
    tr: 'Ankara',
    ar: 'أنقرة',
    districts: [
      { tr: 'Çankaya', ar: 'شانكايا' },
      { tr: 'Keçiören', ar: 'كيشيوران' },
      { tr: 'Yenimahalle', ar: 'يني محلة' },
      { tr: 'Mamak', ar: 'ماماك' },
      { tr: 'Etimesgut', ar: 'إتيمسغوت' },
      { tr: 'Sincan', ar: 'سينجان' },
      { tr: 'Altındağ', ar: 'التنداغ' }
    ]
  },
  {
    tr: 'Hatay',
    ar: 'هاتاي',
    districts: [
      { tr: 'Antakya', ar: 'أنطاكيا' },
      { tr: 'İskenderun', ar: 'إسكندرون' },
      { tr: 'Defne', ar: 'دفنة' },
      { tr: 'Samandağ', ar: 'سامانداغ' },
      { tr: 'Reyhanlı', ar: 'ريحانلي' },
      { tr: 'Kırıkhan', ar: 'قرقخان' }
    ]
  },
  {
    tr: 'Gaziantep',
    ar: 'غازي عنتاب',
    districts: [
      { tr: 'Şahinbey', ar: 'شاهين بيه' },
      { tr: 'Şehitkamil', ar: 'شهيد كامل' },
      { tr: 'Nizip', ar: 'نيزيب' },
      { tr: 'Oğuzeli', ar: 'أوغوزالي' }
    ]
  },
  {
    tr: 'İzmir',
    ar: 'إزمير',
    districts: [
      { tr: 'Konak', ar: 'كوناك' },
      { tr: 'Bornova', ar: 'بورنوفا' },
      { tr: 'Karşıyaka', ar: 'كارشيياكا' },
      { tr: 'Buca', ar: 'بوجا' },
      { tr: 'Çiğli', ar: 'شيغلي' },
      { tr: 'Balçova', ar: 'بالتشوفا' },
      { tr: 'Gaziemir', ar: 'غازي أمير' }
    ]
  },
  {
    tr: 'Bursa',
    ar: 'بورصة',
    districts: [
      { tr: 'Osmangazi', ar: 'عثمان غازي' },
      { tr: 'Nilüfer', ar: 'نيلوفر' },
      { tr: 'Yıldırım', ar: 'يلدريم' },
      { tr: 'İnegöl', ar: 'إينغول' },
      { tr: 'Gemlik', ar: 'غمليك' },
      { tr: 'Mudanya', ar: 'مودانيا' }
    ]
  },
  {
    tr: 'Antalya',
    ar: 'أنطاليا',
    districts: [
      { tr: 'Muratpaşa', ar: 'مراد باشا' },
      { tr: 'Kepez', ar: 'كيبيز' },
      { tr: 'Konyaaltı', ar: 'كونيا التي' },
      { tr: 'Alanya', ar: 'ألانيا' },
      { tr: 'Manavgat', ar: 'مانافغات' },
      { tr: 'Serik', ar: 'سيريك' }
    ]
  },
  {
    tr: 'Adana',
    ar: 'أضنة',
    districts: [
      { tr: 'Seyhan', ar: 'سيحان' },
      { tr: 'Çukurova', ar: 'جوكوروفا' },
      { tr: 'Yüreğir', ar: 'يوريغير' },
      { tr: 'Sarıçam', ar: 'ساريشام' },
      { tr: 'Ceyhan', ar: 'جيهان' }
    ]
  },
  {
    tr: 'Konya',
    ar: 'قونية',
    districts: [
      { tr: 'Selçuklu', ar: 'سلجوقلو' },
      { tr: 'Meram', ar: 'مرام' },
      { tr: 'Karatay', ar: 'كاراتاي' }
    ]
  },
  {
    tr: 'Kocaeli',
    ar: 'كوجالي',
    districts: [
      { tr: 'İzmit', ar: 'إزميت' },
      { tr: 'Gebze', ar: 'غيبزي' },
      { tr: 'Darıca', ar: 'داريجا' },
      { tr: 'Kartepe', ar: 'كارتابي' }
    ]
  },
  {
    tr: 'Sakarya',
    ar: 'سقاريا',
    districts: [
      { tr: 'Adapazarı', ar: 'أدابازاري' },
      { tr: 'Serdivan', ar: 'سيرديفان' },
      { tr: 'Erenler', ar: 'إرينلر' }
    ]
  }
];

const normalizeForSearch = (str: string) => {
  if (!str) return '';
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/[أإآا]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .trim();
};

export const ProfilePage: React.FC<ProfilePageProps> = ({ 
  lang, 
  setLang,
  setPage, 
  currentUser, 
  setCurrentUser,
  onLoginSuccess,
  favorites = [],
  toggleFavorite,
  addToCart,
  coupons,
  onAddCouponCode,
  onNavigateToShop
}) => {
  const company = useCompanyProfile();
  // 🧡 Dynamic Simplified Mode State
  const [isSimplifiedMode, setIsSimplifiedMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('alaa_simplified_mode');
      return saved !== 'false';
    } catch (_) {
      return true;
    }
  });

  const toggleSimplifiedMode = () => {
    const nextVal = !isSimplifiedMode;
    setIsSimplifiedMode(nextVal);
    localStorage.setItem('alaa_simplified_mode', String(nextVal));
    window.dispatchEvent(new CustomEvent('simplified-mode-changed', { detail: { active: nextVal } }));
  };

  const getInitialActiveTab = () => {
    try {
      const target = sessionStorage.getItem('alaa_target_profile_tab');
      if (target) {
        sessionStorage.removeItem('alaa_target_profile_tab');
        return target;
      }
      const hash = window.location.hash;
      if (hash && hash.startsWith('#/profile/')) {
        const tab = hash.replace('#/profile/', '').trim();
        if (tab && tab !== 'orders' && tab !== 'menu') return tab;
      }
    } catch (_) {}
    return 'orders';
  };

  const initialTabFromStorage = getInitialActiveTab();
  const { currency, setCurrency, usdToTry, eurToTry, isLive, visibleCurrencies } = useCurrency();

  const [mobileActiveView, setMobileActiveView] = useState<'menu' | string>('menu');

  // Global States
  const [orders, setOrders] = useState<Order[]>([]);
  const prevOrdersSnapshotRef = useRef<Order[]>([]);
  const processingSupportMsgIdsRef = useRef<Set<string>>(new Set());
  const [users, setUsers] = useState<User[]>([]);

  // Revision Feedback State for Proof Design
  const [revisionInputOrderId, setRevisionInputOrderId] = useState<string | null>(null);
  const [revisionNotesInput, setRevisionNotesInput] = useState<string>('');

  // Authentication UI States
  const [authTab, setAuthTab] = useState<'login' | 'signup' | 'forgot'>('login');
  const [loginIdentifier, setLoginIdentifier] = useState(''); // Email or Phone
  const [loginPassword, setLoginPassword] = useState('');
  const [signupName, setSignupName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPhone, setSignupPhone] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupAddress, setSignupAddress] = useState('');
  const [signupCity, setSignupCity] = useState('');
  const [signupDistrict, setSignupDistrict] = useState('');
  const [signupCitySearch, setSignupCitySearch] = useState('');
  const [signupDistrictSearch, setSignupDistrictSearch] = useState('');
  const [signupCityDropdownOpen, setSignupCityDropdownOpen] = useState(false);
  const [signupDistrictDropdownOpen, setSignupDistrictDropdownOpen] = useState(false);
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [isAuthLoading, setIsAuthLoading] = useState(false);

  // Handle Google Sign In
  const handleGoogleSignIn = async () => {
    setAuthError('');
    setAuthSuccess('');
    setIsAuthLoading(true);
    try {
      const loggedUser = await signInWithGoogleAuth();
      setCurrentUser(loggedUser);
      try {
        localStorage.setItem('alaa_logged_in_user', JSON.stringify(loggedUser));
      } catch (_) {}
      try {
        sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(loggedUser));
      } catch (_) {}
      window.dispatchEvent(new Event('alaa-user-changed'));
      
      const welcomeAr = `مرحباً بك ${loggedUser.name}! تم تسجيل الدخول بواسطة Google بنجاح.`;
      const welcomeTr = `Hoş geldiniz ${loggedUser.name}! Google ile başarıyla giriş yapıldı.`;
      setAuthSuccess(lang === 'ar' ? welcomeAr : welcomeTr);

      addToast(
        `👤 تم تسجيل الدخول عبر Google باسم: ${loggedUser.name}`,
        `👤 Google ile giriş yapıldı: ${loggedUser.name}`
      );
      onLoginSuccess?.(loggedUser);
    } catch (err: any) {
      console.error(err);
      if (err?.code !== 'auth/popup-closed-by-user' && err?.code !== 'auth/cancelled-popup-request') {
        setAuthError(getGoogleAuthErrorMessage(err, lang));
      }
    } finally {
      setIsAuthLoading(false);
    }
  };

  // Marketing Emails Opt-in / Unsubscribe Toggle State
  const [marketingEmailsEnabled, setMarketingEmailsEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('alaa_marketing_emails_opt_out') !== '1';
    } catch {
      return true;
    }
  });
  const [isTogglingMarketingEmails, setIsTogglingMarketingEmails] = useState(false);

  const handleToggleMarketingEmails = async () => {
    const nextState = !marketingEmailsEnabled;
    setMarketingEmailsEnabled(nextState);
    setIsTogglingMarketingEmails(true);
    try {
      localStorage.setItem('alaa_marketing_emails_opt_out', nextState ? '0' : '1');
      await authFetch('/api/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: currentUser?.email || '',
          subscribed: nextState,
          action: nextState ? 'resubscribe' : 'unsubscribe',
        }),
      });
      addToast(
        nextState
          ? '✅ تم تفعيل استلام العروض والبريد التسويقي بنجاح'
          : '🔕 تم إلغاء الاشتراك من رسائل العروض التسويقية بنجاح',
        nextState
          ? '✅ Kampanya ve pazarlama e-postaları etkinleştirildi'
          : '🔕 Pazarlama e-postası aboneliğiniz iptal edildi'
      );
    } catch (err) {
      console.error('Failed to update marketing email preference:', err);
    } finally {
      setIsTogglingMarketingEmails(false);
    }
  };

  // Search States (Anonymous tracking)
  const [trackingId, setTrackingId] = useState('');
  const [searchedOrder, setSearchedOrder] = useState<Order | null>(null);
  const [searchError, setSearchError] = useState('');
  
  // Selected Order for Live Tracking Tab
  const [selectedTrackingOrderId, setSelectedTrackingOrderId] = useState('');
  const [telegramBotUsername, setTelegramBotUsername] = useState<string>('');

  useEffect(() => {
    fetch('/api/telegram-bot-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.enabled && typeof d?.botUsername === 'string') {
          setTelegramBotUsername(d.botUsername.trim());
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const userOrders = orders.filter(o => {
      if (!currentUser) return false;
      if ((o.userId && o.userId === currentUser.id) || ((o as any).uid && (o as any).uid === currentUser.id)) {
        return true;
      }
      const userEmail = currentUser.email?.toLowerCase() || '';
      const userPhone = currentUser.phone || '';
      const userName = currentUser.name?.toLowerCase() || '';
      return (
        (userEmail && o.customerEmail && o.customerEmail.toLowerCase() === userEmail) ||
        (userPhone && o.customerPhone && o.customerPhone === userPhone) ||
        (userName && o.customerName && o.customerName.toLowerCase() === userName)
      );
    });
    if (userOrders.length > 0 && !selectedTrackingOrderId) {
      setSelectedTrackingOrderId(userOrders[0].id);
    }
  }, [orders, currentUser, selectedTrackingOrderId]);

  // Check if current user is manager/admin/seller
  const isManagerOrAdmin = Boolean(
    currentUser?.isAdmin ||
    (currentUser?.role && ['super_admin', 'sales', 'production', 'finance', 'support', 'content_manager', 'warehouse', 'seller', 'admin'].includes(currentUser.role))
  );

  // Admin Panel states
  const [isAdminMode, setIsAdminMode] = useState(false);
  const [adminSearchQuery, setAdminSearchQuery] = useState('');

  // Invoice & Order Detail states
  const [activeInvoiceOrder, setActiveInvoiceOrder] = useState<Order | null>(null);
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<Order | null>(null);
  const [viewingOrderItems, setViewingOrderItems] = useState<Order | null>(null);
  const [showContractsModal, setShowContractsModal] = useState(false);
  const [activeContractTab, setActiveContractTab] = useState<'terms' | 'preliminary' | 'sales'>('terms');

  // Tab and form states for the new customer dashboard (matching screenshots)
  const [dashboardTab, setDashboardTab] = useState<'orders' | 'tracking' | 'favorites' | 'profile' | 'saved-cards' | 'password' | 'support' | 'faq' | 'ai-chat' | 'transactions' | 'payments' | 'notifications' | 'reviews' | 'buy-again' | 'notification-preferences' | 'legal-documents' | 'complaints' | 'coupons' | 'sales-consultant'>(() => {
    if (initialTabFromStorage) {
      return initialTabFromStorage as any;
    }
    return 'orders';
  });

  // Complaint system states
  const [userComplaints, setUserComplaints] = useState<Complaint[]>([]);
  const [complaintModalOrder, setComplaintModalOrder] = useState<Order | null>(null);
  const [complaintSubject, setComplaintSubject] = useState('');
  const [complaintMessage, setComplaintMessage] = useState('');
  const [isSubmittingComplaint, setIsSubmittingComplaint] = useState(false);
  const [complaintError, setComplaintError] = useState<string | null>(null);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [copiedTrackingId, setCopiedTrackingId] = useState<string | null>(null);

  // Account Deletion Modal States
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteAccountPassword, setDeleteAccountPassword] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);

  useEffect(() => {
    const handleSwitchTab = (e: any) => {
      if (e.detail) setDashboardTab(e.detail);
    };
    window.addEventListener('alaa-switch-profile-tab', handleSwitchTab);
    return () => window.removeEventListener('alaa-switch-profile-tab', handleSwitchTab);
  }, []);

  useEffect(() => {
    const identifier = currentUser?.id || currentUser?.email;
    if (!identifier) return;
    const unsubscribe = listenToUserComplaints(identifier, (data) => {
      setUserComplaints(data);
    });
    return () => unsubscribe();
  }, [currentUser?.id, currentUser?.email]);

  // Filter states for personal orders list
  const [orderStatusTab, setOrderStatusTab] = useState<'all' | 'processing' | 'shipped' | 'cancelled'>('all');
  const [orderDateFilter, setOrderDateFilter] = useState<'all' | '30days' | '6months' | '12months'>('all');
  const [orderSearchQuery, setOrderSearchQuery] = useState('');

  // Notification Preferences States
  const [notifPrefEmail, setNotifPrefEmail] = useState(true);
  const [notifPrefSms, setNotifPrefSms] = useState(true);
  const [notifPrefPhone, setNotifPrefPhone] = useState(false);
  const [notifPrefWhatsapp, setNotifPrefWhatsapp] = useState(true);

  // Legal Documents Tab State (null means showing document list grid)
  const [selectedLegalDoc, setSelectedLegalDoc] = useState<'privacy' | 'terms' | 'sales' | 'pre' | 'return' | 'kvkk' | 'delivery' | null>(null);

  // Sales Consultant States
  const [isSalesConsultantOpen, setIsSalesConsultantOpen] = useState(false);
  const [salesOperationId] = useState(() => 'Ref: #AR-' + Date.now().toString().slice(-4));
  const [salesMessages, setSalesMessages] = useState<Array<{ id: string; sender: 'user' | 'agent'; text: string; time: string }>>(() => [
    {
      id: '1',
      sender: 'agent',
      text:
        lang === 'ar'
          ? 'مرحباً بك في خدمة مستشار المبيعات المباشر من علاء ريكلام 🎧\nأنا هنا لمساعدتك في تحديد تفاصيل المطبوعات والتصاميم وحساب أسعار وتكاليف الكميات فوراً.'
          : lang === 'en'
            ? 'Welcome to Alaa Reklam Direct Sales Advisory 🎧\nI am here to help you with print specifications, custom designs, and instant volume quotes.'
            : 'Alaa Reklam Canlı Satış Danışmanlığına hoş geldiniz 🎧\nBaskı ve tabela özellikleri, tasarım detayları ve anlık adet fiyatlandırması için size yardımcı olabilirim.',
      time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const [salesInputText, setSalesInputText] = useState('');
  const [isSalesReplying, setIsSalesReplying] = useState(false);

  // Localized Tab Titles for Header & Mobile Breadcrumbs
  const getTabTitle = (tab: string): string => {
    if (tab === 'orders') return lang === 'ar' ? 'طلبياتي 📦' : 'Siparişlerim 📦';
    if (tab === 'account-settings') return lang === 'ar' ? 'إعدادات الحساب ⚙️' : 'Hesap Ayarlarım ⚙️';
    if (tab === 'profile') return lang === 'ar' ? 'بياناتي الشخصية والعضوية 👤' : 'Üyelik Bilgilerim 👤';
    if (tab === 'password') return lang === 'ar' ? 'تغيير كلمة المرور 🔒' : 'Şifre Değiştir 🔒';
    if (tab === 'notifications') return lang === 'ar' ? 'الإشعارات وتحديثات الطلبات 🔔' : 'Bildirimler ve Güncellemeler 🔔';
    if (tab === 'notification-preferences') return lang === 'ar' ? 'تفضيلات الإشعارات 🔔' : 'İletişim Tercihlerim 🔔';
    if (tab === 'payments' || tab === 'saved-cards') return lang === 'ar' ? 'خيارات الدفع والبطاقات 💳' : 'Ödeme Seçeneklerim 💳';
    if (tab === 'legal-documents') return lang === 'ar' ? 'العقود والوثائق القانونية 📄' : 'Üyelik Sözleşmelerim 📄';
    if (tab === 'tracking') return lang === 'ar' ? 'تتبع الشحنة المباشر 🚚' : 'Canlı Kargo Takibi 🚚';
    if (tab === 'favorites') return lang === 'ar' ? 'قائمة المفضلة ❤️' : 'Favorilerim ❤️';
    if (tab === 'support') return lang === 'ar' ? 'صندوق الرسائل 💬' : 'Mesaj Kutusu 💬';
    if (tab === 'complaints') return lang === 'ar' ? 'شكاواي وبلاغاتي 📢' : 'Şikayetlerim 📢';
    if (tab === 'ai-chat') return lang === 'ar' ? 'مستشار المبيعات ✨' : 'Alâ Satış Danışmanı ✨';
    if (tab === 'coupons') return lang === 'ar' ? 'الكوبونات وقسائم الخصم 🎁' : 'Kuponlarım 🎁';
    if (tab === 'reviews') return lang === 'ar' ? 'تقييماتي وتجاربي ⭐' : 'Değerlendirmelerim ⭐';
    if (tab === 'buy-again') return lang === 'ar' ? 'إعادة الشراء السريعة 🔁' : 'Tekrar Satın Al 🔁';
    return lang === 'ar' ? 'حسابي' : 'Hesabım';
  };

  // Mobile Back Navigation Handler (Goes back up one level in menu hierarchy)
  const handleMobileBack = () => {
    if (selectedOrderDetail) {
      setSelectedOrderDetail(null);
      return;
    }
    const settingsSubTabs = ['profile', 'password', 'notification-preferences', 'payments', 'legal-documents', 'saved-cards'];
    if (settingsSubTabs.includes(mobileActiveView)) {
      setMobileActiveView('account-settings');
      try {
        localStorage.setItem('alaa_active_dashboard_tab', 'account-settings');
      } catch (_) {}
      window.history.pushState({ isProfileSubView: true, profileTab: 'account-settings', page: 'profile' }, '', '#/profile/account-settings');
    } else {
      setDashboardTab('orders');
      setMobileActiveView('menu');
      try {
        localStorage.setItem('alaa_active_dashboard_tab', 'menu');
      } catch (_) {}
      window.history.pushState({ isProfileSubView: false, profileTab: 'menu', page: 'profile' }, '', '#/profile');
    }
  };

  const navigateToTab = (tab: string) => {
    if (tab === 'account-settings') {
      setMobileActiveView('account-settings');
    } else if (tab === 'menu') {
      setDashboardTab('orders');
      setMobileActiveView('menu');
    } else {
      setDashboardTab(tab as any);
      setMobileActiveView(tab);
    }
    if (tab === 'sales-consultant') {
      setIsSalesConsultantOpen(true);
    }
    const targetHash = tab === 'menu' ? '#/profile' : `#/profile/${tab}`;
    try {
      localStorage.setItem('alaa_active_dashboard_tab', tab);
    } catch (_) {}
    if (window.location.hash !== targetHash) {
      window.history.pushState({ isProfileSubView: tab !== 'menu', profileTab: tab, page: 'profile' }, '', targetHash);
    }
  };

  useEffect(() => {
    const view = mobileActiveView || 'menu';
    const title = view !== 'menu' ? getTabTitle(view) : '';
    window.dispatchEvent(new CustomEvent('alaa-profile-view-changed', { detail: { view, title } }));
  }, [mobileActiveView, dashboardTab, lang]);

  useEffect(() => {
    const handleProfileBackEvent = () => {
      if (selectedOrderDetail) {
        setSelectedOrderDetail(null);
      } else if (mobileActiveView && mobileActiveView !== 'menu') {
        handleMobileBack();
      } else {
        setPage('home');
      }
    };
    window.addEventListener('alaa-profile-mobile-back', handleProfileBackEvent);
    return () => window.removeEventListener('alaa-profile-mobile-back', handleProfileBackEvent);
  }, [mobileActiveView, selectedOrderDetail, setPage]);

  useEffect(() => {
    const handleSwitchTab = (e: any) => {
      const tabName = typeof e.detail === 'string' ? e.detail : e.detail?.tab;
      if (tabName) {
        if (tabName === 'account-settings') {
          setMobileActiveView('account-settings');
        } else if (tabName === 'menu') {
          setDashboardTab('orders');
          setMobileActiveView('menu');
        } else {
          setDashboardTab(tabName as any);
          setMobileActiveView(tabName);
        }
      }
    };
    window.addEventListener('alaa-switch-profile-tab', handleSwitchTab);

    const handleHashCheck = () => {
      const hash = window.location.hash;
      if (hash === '#/profile' || hash === '' || hash === '#/' || hash === '#profile') {
        const targetTab = sessionStorage.getItem('alaa_target_profile_tab') || localStorage.getItem('alaa_active_dashboard_tab');
        if (targetTab && targetTab !== 'menu') {
          sessionStorage.removeItem('alaa_target_profile_tab');
          setDashboardTab(targetTab as any);
          setMobileActiveView(targetTab);
        } else {
          setDashboardTab('orders');
          setMobileActiveView('menu');
          setSelectedOrderDetail(null);
        }
      } else if (hash.startsWith('#/profile/')) {
        const tab = hash.replace('#/profile/', '').trim();
        if (tab) {
          if (tab.startsWith('orders/')) {
            const oId = tab.replace('orders/', '').trim();
            setDashboardTab('orders');
            setMobileActiveView('orders');
            const found = orders.find(o => String(o.id) === oId || String(o.invoiceId) === oId || String(o.id).replace('#ALAA-', '').replace('#', '') === oId);
            if (found) {
              setSelectedOrderDetail(found);
            }
          } else if (tab === 'account-settings') {
            setMobileActiveView('account-settings');
            setSelectedOrderDetail(null);
          } else if (tab === 'menu') {
            setDashboardTab('orders');
            setMobileActiveView('menu');
            setSelectedOrderDetail(null);
          } else {
            setDashboardTab(tab as any);
            setMobileActiveView(tab);
            setSelectedOrderDetail(null);
          }
        }
      } else if (hash === '#/orders') {
        setDashboardTab('orders');
        setMobileActiveView('orders');
        setSelectedOrderDetail(null);
      } else if (hash === '#/settings') {
        setDashboardTab('profile');
        setMobileActiveView('profile');
        setSelectedOrderDetail(null);
      } else if (hash === '#/reviews') {
        setDashboardTab('reviews');
        setMobileActiveView('reviews');
        setSelectedOrderDetail(null);
      } else if (hash === '#/buy-again') {
        setDashboardTab('buy-again');
        setMobileActiveView('buy-again');
        setSelectedOrderDetail(null);
      }
    };
    handleHashCheck();
    window.addEventListener('hashchange', handleHashCheck);
    window.addEventListener('popstate', handleHashCheck);

    return () => {
      window.removeEventListener('alaa-switch-profile-tab', handleSwitchTab);
      window.removeEventListener('hashchange', handleHashCheck);
      window.removeEventListener('popstate', handleHashCheck);
    };
  }, [orders]);

  const [paymentMethods, setPaymentMethods] = useState<TokenizedPaymentMethod[]>([]);

  // AI Chat Tab states
  const [aiChatMessages, setAiChatMessages] = useState<any[]>(() => [
    {
      id: 'welcome',
      role: 'model',
      text: lang === 'ar'
        ? 'أهلاً بك في شركة العلاء للدعاية والإعلان! ✨ أنا الأستاذ علاء - مستشار المبيعات، متواجد لمساعدتك في أي استشارة أو اختيار المطبوعات واللوحات لمشروعك. ما الذي يمكنني مساعدتك به اليوم؟'
        : 'Alâ Şirketi Satış Danışmanlığına hoş geldiniz! ✨ Ben Alâ Bey, 7/24 hizmetinizdeyim. Tablolar, baskı kalitesi, fiyat tahminleri veya sipariş takibi konularında size destek olabilirim. Bugün size nasıl yardımcı olabilirim?'
    }
  ]);
  const [aiChatInput, setAiChatInput] = useState('');
  const [aiChatIsTyping, setAiChatIsTyping] = useState(false);
  const aiChatEndRef = useRef<HTMLDivElement>(null);

  // Scroll to bottom of AI Chat when messages change
  useEffect(() => {
    if (aiChatEndRef.current) {
      aiChatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [aiChatMessages]);

  const handleSendAiChatMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!aiChatInput.trim() || aiChatIsTyping) return;

    const userText = aiChatInput.trim();
    setAiChatInput('');
    
    // Add user message to state
    const userMsg = { id: Date.now().toString(), role: 'user', text: userText };
    setAiChatMessages(prev => [...prev, userMsg]);
    setAiChatIsTyping(true);

    try {

      // Construct a high-context prompt
      const conversationContext = aiChatMessages.map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.text}`).join('\n');
      const prompt = `You are "Alâ Assistant" (مساعِد العلاء), the elite 24/7 AI printer consultant & customer support chatbot for "Alâ Company" (شركة العلاء) in Turkey.
The company specializes in custom acrylic neon signs (لوحات نيون), premium canvas wall arts (لوحات جدارية), and high-resolution industrial roll printing (مطبوعات رول).
The user logged in is named: ${currentUser?.name || 'Guest'}.
Language preference: ${lang === 'ar' ? 'Arabic' : 'Turkish'}.

Here is the conversation history:
${conversationContext}

User's latest message: "${userText}"

Provide a friendly, highly intelligent, precise, and professional customer support response in the requested language (${lang === 'ar' ? 'Arabic' : 'Turkish'}). Keep it concise, helpful, and formatted with clean paragraphs or friendly bullet points. Assist with sizes, prices, ship times (2-4 days in Turkey), and custom neon signs.`;

      const res = await fetch("/api/ai-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt })
      });

      const data = await res.json();
      const replyText = data.text || 'Sorry, I could not generate a response. Please try again.';
      setAiChatMessages(prev => [...prev, { id: Date.now().toString(), role: 'model', text: replyText }]);
    } catch (err) {
      console.error(err);
      const errReply = lang === 'ar' ? 'عذراً، حدث خطأ أثناء الاتصال بالخادم الذكي. يرجى إعادة المحاولة.' : 'Üzgünüm, bir hata oluştu. Lütfen tekrar deneyin.';
      setAiChatMessages(prev => [...prev, { id: Date.now().toString(), role: 'model', text: errReply }]);
    } finally {
      setAiChatIsTyping(false);
    }
  };

  // Support Inbox States
  const [supportMessages, setSupportMessages] = useState<SupportMessage[]>([]);
  const [newSupportMsg, setNewSupportMsg] = useState('');
  const [isSendingSupportMsg, setIsSendingSupportMsg] = useState(false);

  // Promotional Notifications States
  const [activePromos, setActivePromos] = useState<any[]>([]);
  const [dismissedNotifications, setDismissedNotifications] = useState<string[]>(() => {
    const saved = localStorage.getItem('alaa_dismissed_notifications');
    return saved ? JSON.parse(saved) : [];
  });

  const [profileName, setProfileName] = useState('');
  const [profileLastName, setProfileLastName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileAddress, setProfileAddress] = useState('');
  const [profileNeighborhood, setProfileNeighborhood] = useState('');
  const [profileStreet, setProfileStreet] = useState('');
  const [profileBuildingNo, setProfileBuildingNo] = useState('');
  const [profileDoorNo, setProfileDoorNo] = useState('');
  const [profileInvoiceType, setProfileInvoiceType] = useState<'individual' | 'commercial'>('individual');
  const [profileCity, setProfileCity] = useState('');
  const [profileRegion, setProfileRegion] = useState('');
  const [profileDistrict, setProfileDistrict] = useState('');
  const [profileIndustry, setProfileIndustry] = useState('');
  const [profileNotificationsEnabled, setProfileNotificationsEnabled] = useState(true);
  const [profileSuccess, setProfileSuccess] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileGeoLoading, setProfileGeoLoading] = useState(false);
  const [selectedCountryCode, setSelectedCountryCode] = useState<string>('');
  const activeCountry = getCountryByPhoneOrCode(selectedCountryCode || profilePhone || '+90');
  const activeCitiesList = activeCountry.cities;

  const [citySearch, setCitySearch] = useState('');
  const [districtSearch, setDistrictSearch] = useState('');
  const [neighborhoodSearch, setNeighborhoodSearch] = useState('');
  const [cityDropdownOpen, setCityDropdownOpen] = useState(false);
  const [districtDropdownOpen, setDistrictDropdownOpen] = useState(false);
  const [neighborhoodDropdownOpen, setNeighborhoodDropdownOpen] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  // 5-Star Rating & Smart Notifications State Definitions
  const [ratingOrder, setRatingOrder] = useState<Order | null>(null);
  const [ratingStars, setRatingStars] = useState<number>(5);
  const [ratingComment, setRatingComment] = useState<string>('');
  const [userNotifications, setUserNotifications] = useState<{ id: string; titleAr: string; titleTr: string; bodyAr: string; bodyTr: string; date: string; read: boolean; orderId: string }[]>(() => {
    try {
      const cached = localStorage.getItem('alaa_user_notifications');
      return cached ? JSON.parse(cached) : [];
    } catch (_) {
      return [];
    }
  });
  const [showUserNotifications, setShowUserNotifications] = useState(false);

  useEffect(() => {
    localStorage.setItem('alaa_user_notifications', JSON.stringify(userNotifications));
  }, [userNotifications]);

  const handleMarkUserNotificationRead = (notifId: string) => {
    setUserNotifications(prev => prev.map(n => n.id === notifId ? { ...n, read: true } : n));
  };

  const handleMarkAllUserNotificationsRead = () => {
    setUserNotifications(prev => prev.map(n => ({ ...n, read: true })));
  };

  const profileAddressInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const GOOGLE_MAPS_KEY = getGoogleMapsKey();
    if (!GOOGLE_MAPS_KEY || dashboardTab !== 'profile' || !profileAddressInputRef.current) return;

    let autocompleteInstance: any = null;

    const initAutocomplete = () => {
      try {
        const autocompleteInput = profileAddressInputRef.current;
        if (!autocompleteInput) return;

        autocompleteInstance = new (window as any).google.maps.places.Autocomplete(autocompleteInput, {
          types: ['address'],
          componentRestrictions: { country: 'TR' },
        });

        autocompleteInstance.addListener('place_changed', () => {
          const place = autocompleteInstance.getPlace();
          if (place && place.address_components) {
            const comp = place.address_components;
            let detectedCity = '';
            let detectedDistrict = '';
            let detectedNeighborhood = '';
            let detectedStreet = '';
            let detectedBuildingNo = '';

            for (const c of comp) {
              if (c.types.includes('administrative_area_level_1')) {
                detectedCity = c.long_name;
              }
              if (c.types.includes('administrative_area_level_2') || c.types.includes('sublocality_level_1')) {
                detectedDistrict = c.long_name;
              }
              if (c.types.includes('neighborhood') || c.types.includes('sublocality_level_2') || c.types.includes('sublocality_level_3')) {
                detectedNeighborhood = c.long_name;
              }
              if (c.types.includes('route')) {
                detectedStreet = c.long_name;
              }
              if (c.types.includes('street_number')) {
                detectedBuildingNo = c.long_name;
              }
            }

            const roadDetails = [detectedStreet, detectedBuildingNo].filter(Boolean).join(", ");
            setProfileAddress(roadDetails || place.formatted_address || autocompleteInput.value);

            const normCity = normalizeForSearch(detectedCity);
            const matchedCityObj = TURKEY_CITIES.find(
              c => normalizeForSearch(c.tr) === normCity ||
                   normalizeForSearch(c.ar) === normCity ||
                   normCity.includes(normalizeForSearch(c.tr)) ||
                   normalizeForSearch(c.tr).includes(normCity)
            );

            if (matchedCityObj) {
              setProfileCity(matchedCityObj.tr);
              setCitySearch(lang === 'ar' ? `${matchedCityObj.ar} (${matchedCityObj.tr})` : `${matchedCityObj.tr} (${matchedCityObj.ar})`);
              
              const normDist = normalizeForSearch(detectedDistrict);
              const matchedDistObj = matchedCityObj.districts.find(
                d => normalizeForSearch(d.tr) === normDist ||
                     normalizeForSearch(d.ar) === normDist ||
                     normDist.includes(normalizeForSearch(d.tr)) ||
                     normalizeForSearch(d.tr).includes(normDist)
              );
              if (matchedDistObj) {
                setProfileDistrict(matchedDistObj.tr);
                setDistrictSearch(lang === 'ar' ? `${matchedDistObj.ar} (${matchedDistObj.tr})` : `${matchedDistObj.tr} (${matchedDistObj.ar})`);
                
                if (matchedDistObj.neighborhoods) {
                  const normNeigh = normalizeForSearch(detectedNeighborhood);
                  const matchedNeighObj = matchedDistObj.neighborhoods.find(
                    n => normalizeForSearch(n.tr) === normNeigh ||
                         normalizeForSearch(n.ar) === normNeigh ||
                         normNeigh.includes(normalizeForSearch(n.tr)) ||
                         normalizeForSearch(n.tr).includes(normNeigh)
                  );
                  if (matchedNeighObj) {
                    setProfileNeighborhood(matchedNeighObj.tr);
                    setNeighborhoodSearch(lang === 'ar' ? `${matchedNeighObj.ar} (${matchedNeighObj.tr})` : `${matchedNeighObj.tr} (${matchedNeighObj.ar})`);
                  } else {
                    setProfileNeighborhood(detectedNeighborhood);
                    setNeighborhoodSearch(detectedNeighborhood);
                  }
                }
              } else {
                setProfileDistrict(detectedDistrict);
                setDistrictSearch(detectedDistrict);
              }
            }
          }
        });
      } catch (err) {
        console.error("Error initializing Google Places Autocomplete:", err);
      }
    };

    if ((window as any).google && (window as any).google.maps && (window as any).google.maps.places) {
      initAutocomplete();
    } else {
      const scriptId = 'google-maps-autocomplete-script';
      let script = document.getElementById(scriptId) as HTMLScriptElement;
      if (!script) {
        script = document.createElement('script');
        script.id = scriptId;
        script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_KEY}&libraries=places`;
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }
      script.addEventListener('load', initAutocomplete);
      return () => {
        script.removeEventListener('load', initAutocomplete);
      };
    }
  }, [dashboardTab]);

  // Custom Confirmation Modal State & Profile Error
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    titleAr: string;
    titleTr: string;
    messageAr: string;
    messageTr: string;
    onConfirm: () => void;
  } | null>(null);
  const [profileError, setProfileError] = useState('');
  const [validationErrors, setValidationErrors] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (currentUser) {
      setProfileName(currentUser.name || '');
      setProfileLastName(currentUser.lastName || '');
      setProfileEmail(currentUser.email || '');
      setProfilePhone(currentUser.phone || '');
      
      // Clean up any previously concatenated address parts to prevent repetition loops
      const rawAddr = currentUser.address || '';
      const cleanAddr = rawAddr.includes(' | ') ? rawAddr.split(' | ')[0] : rawAddr;
      setProfileAddress(cleanAddr);
      
      setProfileNeighborhood(currentUser.neighborhood || '');
      setProfileStreet(currentUser.street || '');
      setProfileBuildingNo(currentUser.buildingNo || '');
      setProfileDoorNo(currentUser.doorNo || '');
      setProfileInvoiceType(currentUser.invoiceType || 'individual');
      
      const rawCity = currentUser.city || '';
      setProfileCity(rawCity);
      setProfileRegion(currentUser.region || '');
      const rawDist = currentUser.district || '';
      setProfileDistrict(rawDist);

      setProfileIndustry(currentUser.industry || '');
      setProfileNotificationsEnabled(currentUser.notificationsEnabled !== false);

      // Populate bilingual search fields
      const rawNeigh = currentUser.neighborhood || '';
      const matchedCity = activeCitiesList.find(
        c => c.tr.toLowerCase() === rawCity.toLowerCase() || 
             c.ar === rawCity ||
             (c.en && c.en.toLowerCase() === rawCity.toLowerCase())
      );
      if (matchedCity) {
        setCitySearch(getCityDisplayName(matchedCity, activeCountry.code, lang));
        
        const matchedDist = matchedCity.districts.find(
          d => d.tr.toLowerCase() === rawDist.toLowerCase() || 
               d.ar === rawDist ||
               (d.en && d.en.toLowerCase() === rawDist.toLowerCase())
        );
        if (matchedDist) {
          setDistrictSearch(getDistrictDisplayName(matchedDist, activeCountry.code, lang));
          
          if (matchedDist.neighborhoods) {
            const matchedNeigh = matchedDist.neighborhoods.find(
              n => n.tr.toLowerCase() === rawNeigh.toLowerCase() || 
                   n.ar === rawNeigh ||
                   (n.en && n.en.toLowerCase() === rawNeigh.toLowerCase())
            );
            if (matchedNeigh) {
              setNeighborhoodSearch(lang === 'ar' ? (matchedNeigh.ar || matchedNeigh.tr) : matchedNeigh.tr);
            } else {
              setNeighborhoodSearch(rawNeigh);
            }
          } else {
            setNeighborhoodSearch(rawNeigh);
          }
        } else {
          setDistrictSearch(rawDist);
          setNeighborhoodSearch(rawNeigh);
        }
      } else {
        setCitySearch(rawCity);
        setDistrictSearch(rawDist);
        setNeighborhoodSearch(rawNeigh);
      }
    }
  }, [currentUser, lang]);

  const handleSelectCity = (city: CityData) => {
    const displayName = getCityDisplayName(city, activeCountry.code, lang);
    setProfileCity(displayName);
    setCitySearch(displayName);
    setCityDropdownOpen(false);
    
    // Auto fill region if empty
    if (!profileRegion) {
      setProfileRegion(displayName);
    }
    
    // Reset district & neighborhood
    setProfileDistrict('');
    setDistrictSearch('');
    setProfileNeighborhood('');
    setNeighborhoodSearch('');
  };

  const handleSelectDistrict = (dist: DistrictData) => {
    const displayName = getDistrictDisplayName(dist, activeCountry.code, lang);
    setProfileDistrict(displayName);
    setDistrictSearch(displayName);
    setDistrictDropdownOpen(false);
    
    // Reset neighborhood
    setProfileNeighborhood('');
    setNeighborhoodSearch('');
  };

  const handleSelectNeighborhood = (neigh: NeighborhoodData) => {
    const displayName = lang === 'ar' ? (neigh.ar || neigh.tr) : (neigh.tr || neigh.en || neigh.ar);
    setProfileNeighborhood(displayName);
    setNeighborhoodSearch(displayName);
    setNeighborhoodDropdownOpen(false);
  };

  // Filtered Cities list based on input
  const filteredCities = activeCitiesList.filter(city => {
    const q = normalizeForSearch(citySearch);
    if (!q) return true;
    return (
      normalizeForSearch(city.tr).includes(q) ||
      normalizeForSearch(city.ar).includes(q) ||
      (city.native && normalizeForSearch(city.native).includes(q)) ||
      (city.en && normalizeForSearch(city.en).includes(q))
    );
  });

  // Get current city object to filter its districts
  const selectedCityObj = activeCitiesList.find(c => {
    const canonicalMatch = 
      normalizeForSearch(c.tr) === normalizeForSearch(profileCity) || 
      normalizeForSearch(c.ar) === normalizeForSearch(profileCity) ||
      (c.native && normalizeForSearch(c.native) === normalizeForSearch(profileCity)) ||
      (c.en && normalizeForSearch(c.en) === normalizeForSearch(profileCity));
    if (canonicalMatch) return true;
    
    const q = normalizeForSearch(citySearch);
    return (
      q.includes(normalizeForSearch(c.tr)) || 
      q.includes(normalizeForSearch(c.ar)) || 
      (c.native && q.includes(normalizeForSearch(c.native))) ||
      (c.en && q.includes(normalizeForSearch(c.en))) ||
      normalizeForSearch(c.tr).includes(q) || 
      normalizeForSearch(c.ar).includes(q) ||
      (c.native && normalizeForSearch(c.native).includes(q)) ||
      (c.en && normalizeForSearch(c.en).includes(q))
    );
  });

  // Filtered Districts based on input
  const filteredDistricts = selectedCityObj 
    ? selectedCityObj.districts.filter(dist => {
        const q = normalizeForSearch(districtSearch);
        if (!q) return true;
        return (
          normalizeForSearch(dist.tr).includes(q) ||
          normalizeForSearch(dist.ar).includes(q) ||
          (dist.native && normalizeForSearch(dist.native).includes(q)) ||
          (dist.en && normalizeForSearch(dist.en).includes(q))
        );
      })
    : [];

  const selectedDistObj = selectedCityObj
    ? selectedCityObj.districts.find(d => {
        const canonicalMatch = 
          normalizeForSearch(d.tr) === normalizeForSearch(profileDistrict) || 
          normalizeForSearch(d.ar) === normalizeForSearch(profileDistrict) ||
          (d.native && normalizeForSearch(d.native) === normalizeForSearch(profileDistrict)) ||
          (d.en && normalizeForSearch(d.en) === normalizeForSearch(profileDistrict));
        if (canonicalMatch) return true;
        
        const q = normalizeForSearch(districtSearch);
        return (
          q.includes(normalizeForSearch(d.tr)) || 
          q.includes(normalizeForSearch(d.ar)) || 
          (d.native && q.includes(normalizeForSearch(d.native))) ||
          (d.en && q.includes(normalizeForSearch(d.en))) ||
          normalizeForSearch(d.tr).includes(q) || 
          normalizeForSearch(d.ar).includes(q) ||
          (d.native && normalizeForSearch(d.native).includes(q)) ||
          (d.en && normalizeForSearch(d.en).includes(q))
        );
      })
    : null;

  const resolvedNeighborhoods = getNeighborhoodsForDistrict(
    profileCity,
    profileDistrict,
    activeCountry.code,
    lang
  );

  const filteredNeighborhoods = (
    selectedDistObj && selectedDistObj.neighborhoods && selectedDistObj.neighborhoods.length > 0
      ? selectedDistObj.neighborhoods
      : resolvedNeighborhoods
  ).filter(n => {
    const q = normalizeForSearch(neighborhoodSearch);
    if (!q) return true;
    return (
      normalizeForSearch(n.tr).includes(q) ||
      normalizeForSearch(n.ar).includes(q)
    );
  });

  // Toast notifications for real-time order / payment status simulation
  const [notifications, setNotifications] = useState<{ id: string; textAr: string; textTr: string }[]>([]);

  // Setup real-time Firestore listeners
  useEffect(() => {
    // Seed local profile state with currentUser (avoids 120-doc users listener on profile visits)
    let unsubUsers = () => {};
    if (currentUser) {
      setUsers((prev) => (prev.length > 0 ? prev : [currentUser]));
    }

    let unsubOrders = () => {};
    const handleOrdersReceived = (updatedOrders: Order[]) => {
      const sanitized = updatedOrders.map(sanitizeOrder);
      
      // Detect status or proof changes for current user
      if (prevOrdersSnapshotRef.current.length > 0) {
        sanitized.forEach(newOrder => {
          const oldOrder = prevOrdersSnapshotRef.current.find(o => o.id === newOrder.id);
          if (oldOrder) {
            // Status change detection
            if (oldOrder.status !== newOrder.status) {
              playStatusUpdateSound();
              addToast(
                `📦 تم تحديث حالة طلبك #${newOrder.id.slice(0, 6)}!`,
                `📦 Sipariş durumunuz #${newOrder.id.slice(0, 6)} güncellendi!`
              );
            }
            // Proof design upload detection
            if (!oldOrder.proofDesignUrl && newOrder.proofDesignUrl) {
              playStatusUpdateSound();
              addToast(
                `🎨 تم رفع بروفا تصميم جديدة لطلبك #${newOrder.id.slice(0, 6)}! يمكنك معاينتها واعتمادها الآن.`,
                `🎨 Siparişiniz #${newOrder.id.slice(0, 6)} için yeni tasarım önizlemesi yüklendi!`
              );
            }
          }
        });
      }

      prevOrdersSnapshotRef.current = sanitized;
      setOrders(sanitized);
    };

    if (currentUser?.isAdmin) {
      unsubOrders = listenToOrders(handleOrdersReceived);
    } else if (currentUser?.id) {
      unsubOrders = listenToUserOrders(currentUser.id, handleOrdersReceived);
      // Silent cross-device order history claim & refresh once per browser session
      const claimSessionKey = `alaa_orders_claimed_${currentUser.id}`;
      let alreadyClaimed = false;
      try {
        alreadyClaimed = sessionStorage.getItem(claimSessionKey) === '1';
      } catch {}
      if (!alreadyClaimed) {
        try { sessionStorage.setItem(claimSessionKey, '1'); } catch {}
        void syncUserOrdersFromFirestore(currentUser.id)
          .then(({ orders: syncedOrders }) => {
            if (syncedOrders.length > 0) {
              handleOrdersReceived(syncedOrders);
            }
          })
          .catch(() => {});
      }
    }

    // Security cleanup: Remove legacy cached cards and orders
    try {
      localStorage.removeItem('alaa_saved_cards_v3');
      localStorage.removeItem('alaa_orders');
    } catch (_) {}
    setPaymentMethods([]);

    return () => {
      unsubUsers();
      unsubOrders();
    };
  }, [currentUser?.id, currentUser?.isAdmin]);

  // Smart Real-time Status Change Detection & Notifications
  useEffect(() => {
    if (!currentUser || orders.length === 0) return;

    const myOrders = orders.filter(o =>
      (o.userId && o.userId === currentUser.id) ||
      ((o as any).uid && (o as any).uid === currentUser.id) ||
      (currentUser.phone && o.customerPhone === currentUser.phone) ||
      (currentUser.email && o.customerEmail?.toLowerCase() === currentUser.email.toLowerCase())
    );

    if (myOrders.length === 0) {
      prevOrdersSnapshotRef.current = [];
      return;
    }

    // If we have previous snapshot, compare the statuses
    if (prevOrdersSnapshotRef.current.length > 0) {
      myOrders.forEach((liveOrder) => {
        const prevOrder = prevOrdersSnapshotRef.current.find(o => o.id === liveOrder.id);
        
        // Real-time Driver Arrival Detection
        if (prevOrder && liveOrder.driverArrived && !prevOrder.driverArrived) {
          const arrTitleAr = `📍 السائق خارج المنزل بانتظارك! [${liveOrder.id}]`;
          const arrTitleTr = `📍 Kurye Kapıda Sizi Bekliyor! [${liveOrder.id}]`;
          const arrBodyAr = `وصل كابتن التوصيل إلى موقعك وهو متواجد بالخارج الآن بانتظارك لتسليم طلبك رقم ${liveOrder.id}. يرجى الخروج للاستلام!`;
          const arrBodyTr = `${liveOrder.id} numaralı siparişiniz için kuryemiz kapıya ulaştı ve sizi bekliyor. Lütfen teslim almak için kapıya çıkın!`;

          const newArrNotif = {
            id: `notif-${Date.now()}-${liveOrder.id}-arrived`,
            titleAr: arrTitleAr,
            titleTr: arrTitleTr,
            bodyAr: arrBodyAr,
            bodyTr: arrBodyTr,
            date: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
            read: false,
            orderId: liveOrder.id
          };

          setUserNotifications(prev => [newArrNotif, ...prev]);

          addToast(
            `🔔 ${arrTitleAr}`,
            `🔔 ${arrTitleTr}`
          );
        }

        if (prevOrder && prevOrder.status !== liveOrder.status) {
          // Found a live status change! Define custom titles & bodies for specific milestones (Confirmation, Completion, Delivery)
          let titleAr = '';
          let titleTr = '';
          let bodyAr = '';
          let bodyTr = '';

          if (liveOrder.status === 'review' || liveOrder.status === 'production') {
            // Milestone 1: Confirmation
            titleAr = `✅ تم تأكيد طلبك وبدء المعالجة! [${liveOrder.id}]`;
            titleTr = `✅ Siparişiniz Onaylandı ve İşleme Alındı! [${liveOrder.id}]`;
            bodyAr = `تم تأكيد طلبك رقم ${liveOrder.id} بنجاح. فريق التصميم والإنتاج بدأ العمل عليه الآن!`;
            bodyTr = `${liveOrder.id} numaralı siparişiniz başarıyla onaylandı. Tasarım ve üretim ekibimiz çalışmalara başladı!`;
          } else if (liveOrder.status === 'packaging' || liveOrder.status === 'delivered') {
            // Milestone 2: Completion
            titleAr = `🎉 تم إنجاز طلبك بنجاح! [${liveOrder.id}]`;
            titleTr = `🎉 Siparişiniz Tamamlandı! [${liveOrder.id}]`;
            bodyAr = `خبر رائع! تم إنجاز وتجهيز طلبك رقم ${liveOrder.id} بالكامل وبجودة عالية. شكراً لتعاملك مع مطبعة علاء!`;
            bodyTr = `Harika haber! ${liveOrder.id} numaralı siparişiniz başarıyla tamamlandı ve hazırlandı. Alaa Reklam'ı tercih ettiğiniz için teşekkürler!`;
          } else if (liveOrder.status === 'delivery') {
            // Milestone 3: Delivery
            titleAr = `🚚 طلبك في طريقه للتوصيل الآن! [${liveOrder.id}]`;
            titleTr = `🚚 Siparişiniz Kuryede! [${liveOrder.id}]`;
            bodyAr = `تم تسليم طلبك رقم ${liveOrder.id} لمندوب التوصيل وهو في الطريق إليك الآن. يرجى إبقاء الهاتف متاحاً!`;
            bodyTr = `${liveOrder.id} numaralı siparişiniz kuryeye teslim edildi ve dağıtıma çıktı. Lütfen telefonunuzu açık tutun!`;
          } else {
            // Fallback for other status transitions
            const stageLabelAr = STATUS_STAGES.find(s => s.key === liveOrder.status)?.labelAr || liveOrder.status;
            const stageLabelTr = STATUS_STAGES.find(s => s.key === liveOrder.status)?.labelTr || liveOrder.status;
            titleAr = `🚨 تحديث لحالة الطلب [${liveOrder.id}]`;
            titleTr = `🚨 Sipariş Durum Güncellemesi [${liveOrder.id}]`;
            bodyAr = `انتقل طلبك الآن إلى مرحلة [${stageLabelAr}].`;
            bodyTr = `Siparişiniz yeni aşamaya geçti: [${stageLabelTr}].`;
          }

          const newNotif = {
            id: `notif-${Date.now()}-${liveOrder.id}-${liveOrder.status}`,
            titleAr,
            titleTr,
            bodyAr,
            bodyTr,
            date: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
            read: false,
            orderId: liveOrder.id
          };

          setUserNotifications(prev => [newNotif, ...prev]);

          addToast(
            `🔔 ${titleAr}`,
            `🔔 ${titleTr}`
          );
        }
      });
    }

    // Save current personal orders as snapshot reference
    prevOrdersSnapshotRef.current = myOrders;
  }, [orders, currentUser]);

  // Check for auto-open invoice when orders change
  useEffect(() => {
    if (orders.length > 0) {
      const autoOpenId = localStorage.getItem('alaa_auto_open_invoice');
      if (autoOpenId) {
        const found = orders.find(o => o.id === autoOpenId);
        if (found) {
          setActiveInvoiceOrder(found);
          localStorage.removeItem('alaa_auto_open_invoice');
        }
      }
    }
  }, [orders]);

  const isTestNotification = (p: any) => {
    if (!p) return true;
    const title = ((p.titleAr || '') + (p.titleTr || '') + (p.title || '')).toLowerCase();
    const body = ((p.bodyAr || '') + (p.bodyTr || '') + (p.body || '')).toLowerCase();
    return title.includes('fcm test') ||
           title.includes('اختبار إشعار') ||
           title.includes('إشعار تجريبي') ||
           body.includes('fcm test') ||
           body.includes('إشعار تجريبي') ||
           body.includes('مطبعة علاء ريكلام للتأكد');
  };

  // Promotions listener
  useEffect(() => {
    const unsubscribe = listenToPromoNotifications((promos) => {
      const active = promos.filter(p => {
        if (isTestNotification(p)) return false;
        const isScheduled = !p.scheduledTime || (new Date(p.scheduledTime) <= new Date());
        const isUserAdmin = Boolean(currentUser?.isAdmin || currentUser?.role === 'admin' || currentUser?.role === 'super_admin');
        const matchesUser = !p.targetUserEmail || (currentUser && p.targetUserEmail.toLowerCase() === currentUser.email?.toLowerCase()) || isUserAdmin;
        return isScheduled && matchesUser;
      });
      setActivePromos(active);
    });
    return () => unsubscribe();
  }, [currentUser]);

  // Profile Notifications Search & Filter States
  const [notifSearchQuery, setNotifSearchQuery] = useState('');
  const [notifFilter, setNotifFilter] = useState<'all' | 'orders' | 'promos'>('all');
  const [isConfirmingClearAllNotifs, setIsConfirmingClearAllNotifs] = useState(false);
  const [isClearingNotifs, setIsClearingNotifs] = useState(false);

  const profileVisiblePromos = useMemo(() => {
    let list = activePromos.filter(p => !isTestNotification(p) && !dismissedNotifications.includes(p.id));
    
    // Category filtering
    if (notifFilter === 'orders') {
      list = list.filter(p => p.id?.startsWith('status-') || p.id?.startsWith('ship-') || p.titleAr?.includes('طلب') || p.orderId);
    } else if (notifFilter === 'promos') {
      list = list.filter(p => !(p.id?.startsWith('status-') || p.id?.startsWith('ship-') || p.titleAr?.includes('طلب') || p.orderId));
    }

    if (!notifSearchQuery.trim()) return list;

    const q = notifSearchQuery.trim().toLowerCase();
    return list.filter(p => {
      const tAr = (p.titleAr || '').toLowerCase();
      const tTr = (p.titleTr || '').toLowerCase();
      const bAr = (p.bodyAr || '').toLowerCase();
      const bTr = (p.bodyTr || '').toLowerCase();
      const coupon = (p.couponCode || p.discountCode || '').toLowerCase();
      const idStr = (p.id || '').toLowerCase();
      return tAr.includes(q) || tTr.includes(q) || bAr.includes(q) || bTr.includes(q) || coupon.includes(q) || idStr.includes(q);
    });
  }, [activePromos, dismissedNotifications, notifFilter, notifSearchQuery]);

  const handleDeleteNotificationInProfile = async (promoId: string) => {
    const updated = Array.from(new Set([...dismissedNotifications, promoId]));
    setDismissedNotifications(updated);
    localStorage.setItem('alaa_dismissed_notifications', JSON.stringify(updated));
    setActivePromos(prev => prev.filter(p => p.id !== promoId));

    if (currentUser?.isAdmin || currentUser?.role === 'admin' || currentUser?.role === 'super_admin') {
      try {
        await deletePromoNotification(promoId);
      } catch (err) {
        console.error("Error deleting promo notification from firestore:", err);
      }
    }
  };

  const handleClearAllNotificationsInProfile = async () => {
    setIsClearingNotifs(true);
    try {
      const currentIds = activePromos.map(p => p.id);
      const updated = Array.from(new Set([...dismissedNotifications, ...currentIds]));
      setDismissedNotifications(updated);
      localStorage.setItem('alaa_dismissed_notifications', JSON.stringify(updated));
      setActivePromos([]);
      setIsConfirmingClearAllNotifs(false);

      if ((currentUser?.isAdmin || currentUser?.role === 'admin' || currentUser?.role === 'super_admin') && currentIds.length > 0) {
        await clearAllPromoNotifications(currentIds);
      }
    } catch (err) {
      console.error("Error clearing notifications:", err);
    } finally {
      setIsClearingNotifs(false);
    }
  };

  // Support messages listener & auto-mark-read
  useEffect(() => {
    if (!currentUser) {
      setSupportMessages([]);
      return;
    }

    const unsubscribe = listenToSupportMessages(currentUser.id, (msgs) => {
      setSupportMessages(msgs);
    });

    return () => unsubscribe();
  }, [currentUser?.id]);

  // Mark messages as read when on support tab
  useEffect(() => {
    if (dashboardTab === 'support' && currentUser && supportMessages.length > 0) {
      const unreadMsgs = supportMessages.filter(
        (m) => m.recipientId === currentUser.id && m.read === false && !processingSupportMsgIdsRef.current.has(m.id)
      );
      if (unreadMsgs.length > 0) {
        unreadMsgs.forEach((msg) => {
          processingSupportMsgIdsRef.current.add(msg.id);
          saveSupportMessage({ ...msg, read: true }).catch((err) => {
            console.error("Error marking support msg read:", err);
            processingSupportMsgIdsRef.current.delete(msg.id);
          });
        });
      }
    }
  }, [dashboardTab, currentUser, supportMessages]);

  const handleSendSupportMsgFromDashboard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSupportMsg.trim() || !currentUser) return;

    setIsSendingSupportMsg(true);
    const msg: SupportMessage = {
      id: `support-msg-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      userId: currentUser.id,
      senderId: currentUser.id,
      senderName: currentUser.name || (currentUser.email ? currentUser.email.split('@')[0] : 'User'),
      recipientId: 'admin',
      text: newSupportMsg.trim(),
      timestamp: new Date().toISOString(),
      read: false
    };

    try {
      await saveSupportMessage(msg);
      setNewSupportMsg('');
    } catch (err) {
      console.error("Error sending support message:", err);
    } finally {
      setIsSendingSupportMsg(false);
    }
  };

  // Helper: Trigger visual toast notification
  const addToast = (textAr: string, textTr: string) => {
    const newToast = { id: Date.now().toString(), textAr, textTr };
    setNotifications(prev => [newToast, ...prev].slice(0, 5));
    // Auto remove after 5 seconds
    setTimeout(() => {
      setNotifications(prev => prev.filter(t => t.id !== newToast.id));
    }, 6000);
  };

  // Handle Login Action
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setIsAuthLoading(true);

    const identifier = loginIdentifier.trim().toLowerCase();
    const password = loginPassword.trim();

    if (!identifier || !password) {
      setAuthError(lang === 'ar' ? 'يرجى إدخال الحقول المطلوبة' : 'Lütfen gerekli alanları doldurunuz');
      setIsAuthLoading(false);
      return;
    }

    // Resolve email
    let email = identifier;
    if (!identifier.includes('@')) {
      const matchedLocal = users.find(u => u.phone === identifier);
      if (matchedLocal) {
        email = matchedLocal.email;
      }
    }

    // 🛡️ Security Rate Limiting & Brute-Force Protection Check
    const rateStatus = checkRateLimit(email || identifier, LOGIN_RATE_LIMIT_CONFIG, lang);
    if (!rateStatus.allowed) {
      setAuthError(rateStatus.errorMessage);
      setIsAuthLoading(false);
      return;
    }

    try {
      // Attempt Firebase login
      const loggedUser = await signInWithAuth(email, password);
      // Reset rate limit on successful authentication
      resetRateLimit(email || identifier, LOGIN_RATE_LIMIT_CONFIG.actionName);

      setCurrentUser(loggedUser);
      localStorage.setItem('alaa_logged_in_user', JSON.stringify(loggedUser));
      sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(loggedUser));
      window.dispatchEvent(new Event('alaa-user-changed'));

      const welcomeAr = `أهلاً بك مجدداً ${loggedUser.name}! تم تسجيل الدخول إلى حسابك بنجاح.`;
      const welcomeTr = `Tekrar hoş geldiniz ${loggedUser.name}! Hesabınıza başarıyla giriş yapıldı.`;
      setAuthSuccess(lang === 'ar' ? welcomeAr : welcomeTr);
      setLoginPassword('');
      setLoginIdentifier('');

      addToast(
        `👤 تم تسجيل الدخول باسم: ${loggedUser.name}`,
        `👤 Giriş yapıldı: ${loggedUser.name}`
      );
      onLoginSuccess?.(loggedUser);
    } catch (err: any) {
      console.error(err);
      let errorMsg = lang === 'ar' 
        ? 'خطأ في البريد الإلكتروني أو كلمة المرور. يرجى التحقق من المدخلات.' 
        : 'E-posta veya şifre hatalı. Lütfen bilgilerinizi kontrol edin.';
      if (err?.code === 'auth/wrong-password' || err?.code === 'auth/invalid-credential') {
        errorMsg = lang === 'ar' ? 'كلمة المرور غير صحيحة.' : 'Şifre hatalı.';
      } else if (err?.code === 'auth/user-not-found') {
        errorMsg = lang === 'ar' ? 'المستخدم غير موجود.' : 'Kullanıcı bulunamadı.';
      }
      setAuthError(errorMsg);
    } finally {
      setIsAuthLoading(false);
    }
  };

  const handleSignupAutofillLocation = () => {
    if (!navigator.geolocation) {
      setAuthError(lang === 'ar' ? "⚠️ متصفحك لا يدعم تحديد الموقع الجغرافي." : "⚠️ Tarayıcınız konum tespitini desteklemiyor.");
      return;
    }

    setIsAuthLoading(true);
    setAuthError("");

    const GOOGLE_MAPS_KEY = getGoogleMapsKey();

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        try {
          if (GOOGLE_MAPS_KEY) {
            // Load Google Maps script dynamically and perform Geocoding
            await new Promise<void>((resolve, reject) => {
              if ((window as any).google && (window as any).google.maps) {
                resolve();
                return;
              }
              const script = document.createElement('script');
              script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_KEY}&libraries=places`;
              script.async = true;
              script.defer = true;
              script.onload = () => resolve();
              script.onerror = (e) => reject(e);
              document.head.appendChild(script);
            });

            const geocoder = new (window as any).google.maps.Geocoder();
            geocoder.geocode({ location: { lat: latitude, lng: longitude } }, async (results, status) => {
              if (status === 'OK' && results && results[0]) {
                const comp = results[0].address_components;
                let detectedCity = '';
                let detectedDistrict = '';
                let detectedStreet = '';
                let detectedBuildingNo = '';

                for (const c of comp) {
                  if (c.types.includes('administrative_area_level_1')) {
                    detectedCity = c.long_name;
                  }
                  if (c.types.includes('administrative_area_level_2') || c.types.includes('sublocality_level_1')) {
                    detectedDistrict = c.long_name;
                  }
                  if (c.types.includes('route')) {
                    detectedStreet = c.long_name;
                  }
                  if (c.types.includes('street_number')) {
                    detectedBuildingNo = c.long_name;
                  }
                }

                const normCity = normalizeForSearch(detectedCity);
                const matchedCityObj = TURKEY_CITIES.find(
                  c => normalizeForSearch(c.tr) === normCity ||
                       normalizeForSearch(c.ar) === normCity ||
                       normCity.includes(normalizeForSearch(c.tr)) ||
                       normalizeForSearch(c.tr).includes(normCity)
                );

                if (matchedCityObj) {
                  setSignupCity(matchedCityObj.tr);
                  setSignupCitySearch(lang === 'ar' ? `${matchedCityObj.ar} (${matchedCityObj.tr})` : `${matchedCityObj.tr} (${matchedCityObj.ar})`);
                  
                  const normDist = normalizeForSearch(detectedDistrict);
                  const matchedDistObj = matchedCityObj.districts.find(
                    d => normalizeForSearch(d.tr) === normDist ||
                         normalizeForSearch(d.ar) === normDist ||
                         normDist.includes(normalizeForSearch(d.tr)) ||
                         normalizeForSearch(d.tr).includes(normDist)
                  );
                  if (matchedDistObj) {
                    setSignupDistrict(matchedDistObj.tr);
                    setSignupDistrictSearch(lang === 'ar' ? `${matchedDistObj.ar} (${matchedDistObj.tr})` : `${matchedDistObj.tr} (${matchedDistObj.ar})`);
                  } else {
                    setSignupDistrict(detectedDistrict);
                    setSignupDistrictSearch(detectedDistrict);
                  }
                } else {
                  setSignupCity(detectedCity);
                  setSignupCitySearch(detectedCity);
                  setSignupDistrict(detectedDistrict);
                  setSignupDistrictSearch(detectedDistrict);
                }

                let roadDetails = [detectedStreet, detectedBuildingNo].filter(Boolean).join(", ");
                setSignupAddress(roadDetails || results[0].formatted_address || "");
                setIsAuthLoading(false);
              } else {
                console.warn("Google Geocoding failed, falling back to Nominatim OSM API:", status);
                (window as any).googleMapsAuthError = true;
                try {
                  const response = await fetch(
                    `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&accept-language=${lang === 'ar' ? 'ar' : 'tr'}`
                  );
                  if (!response.ok) throw new Error("Failed to fetch address from Nominatim");
                  
                  const data = await response.json();
                  if (data && data.address) {
                    const addr = data.address;
                    const detectedCity = addr.province || addr.city || addr.state || addr.town || "";
                    const detectedDistrict = addr.county || addr.district || addr.city_district || addr.suburb || addr.town || addr.village || "";
                    
                    const normCity = normalizeForSearch(detectedCity);
                    const matchedCityObj = TURKEY_CITIES.find(
                      c => normalizeForSearch(c.tr) === normCity ||
                           normalizeForSearch(c.ar) === normCity ||
                           normCity.includes(normalizeForSearch(c.tr)) ||
                           normalizeForSearch(c.tr).includes(normCity)
                    );

                    if (matchedCityObj) {
                      setSignupCity(matchedCityObj.tr);
                      setSignupCitySearch(lang === 'ar' ? `${matchedCityObj.ar} (${matchedCityObj.tr})` : `${matchedCityObj.tr} (${matchedCityObj.ar})`);
                      
                      const normDist = normalizeForSearch(detectedDistrict);
                      const matchedDistObj = matchedCityObj.districts.find(
                        d => normalizeForSearch(d.tr) === normDist ||
                             normalizeForSearch(d.ar) === normDist ||
                             normDist.includes(normalizeForSearch(d.tr)) ||
                             normalizeForSearch(d.tr).includes(normDist)
                      );
                      if (matchedDistObj) {
                        setSignupDistrict(matchedDistObj.tr);
                        setSignupDistrictSearch(lang === 'ar' ? `${matchedDistObj.ar} (${matchedDistObj.tr})` : `${matchedDistObj.tr} (${matchedDistObj.ar})`);
                      } else {
                        setSignupDistrict(detectedDistrict);
                        setSignupDistrictSearch(detectedDistrict);
                      }
                    } else {
                      setSignupCity(detectedCity);
                      setSignupCitySearch(detectedCity);
                      setSignupDistrict(detectedDistrict);
                      setSignupDistrictSearch(detectedDistrict);
                    }
                    
                    const roadDetails = [
                      addr.road,
                      addr.suburb || addr.neighbourhood,
                      addr.postcode
                    ].filter(Boolean).join(", ");
                    
                    setSignupAddress(roadDetails || data.display_name || "");
                  } else {
                    setSignupAddress(`GPS: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
                  }
                } catch (osmErr) {
                  console.error("Nominatim fallback failed:", osmErr);
                  setAuthError(lang === 'ar' ? "⚠️ فشل جلب تفاصيل العنوان." : "⚠️ Konum detayları alınamadı.");
                } finally {
                  setIsAuthLoading(false);
                }
              }
            });
          } else {
            // Fallback to Nominatim OSM API if no Google Maps API key
            const response = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&accept-language=${lang === 'ar' ? 'ar' : 'tr'}`
            );
            if (!response.ok) throw new Error("Failed to fetch address from Nominatim");
            
            const data = await response.json();
            if (data && data.address) {
              const addr = data.address;
              const detectedCity = addr.province || addr.city || addr.state || addr.town || "";
              const detectedDistrict = addr.county || addr.district || addr.city_district || addr.suburb || addr.town || addr.village || "";
              
              const normCity = normalizeForSearch(detectedCity);
              const matchedCityObj = TURKEY_CITIES.find(
                c => normalizeForSearch(c.tr) === normCity ||
                     normalizeForSearch(c.ar) === normCity ||
                     normCity.includes(normalizeForSearch(c.tr)) ||
                     normalizeForSearch(c.tr).includes(normCity)
              );

              if (matchedCityObj) {
                setSignupCity(matchedCityObj.tr);
                setSignupCitySearch(lang === 'ar' ? `${matchedCityObj.ar} (${matchedCityObj.tr})` : `${matchedCityObj.tr} (${matchedCityObj.ar})`);
                
                const normDist = normalizeForSearch(detectedDistrict);
                const matchedDistObj = matchedCityObj.districts.find(
                  d => normalizeForSearch(d.tr) === normDist ||
                       normalizeForSearch(d.ar) === normDist ||
                       normDist.includes(normalizeForSearch(d.tr)) ||
                       normalizeForSearch(d.tr).includes(normDist)
                );
                if (matchedDistObj) {
                  setSignupDistrict(matchedDistObj.tr);
                  setSignupDistrictSearch(lang === 'ar' ? `${matchedDistObj.ar} (${matchedDistObj.tr})` : `${matchedDistObj.tr} (${matchedDistObj.ar})`);
                } else {
                  setSignupDistrict(detectedDistrict);
                  setSignupDistrictSearch(detectedDistrict);
                }
              } else {
                setSignupCity(detectedCity);
                setSignupCitySearch(detectedCity);
                setSignupDistrict(detectedDistrict);
                setSignupDistrictSearch(detectedDistrict);
              }
              
              const roadDetails = [
                addr.road,
                addr.suburb || addr.neighbourhood,
                addr.postcode
              ].filter(Boolean).join(", ");
              
              setSignupAddress(roadDetails || data.display_name || "");
            } else {
              setSignupAddress(`GPS: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
            }
            setIsAuthLoading(false);
          }
        } catch (err) {
          console.error(err);
          setAuthError(lang === 'ar' ? "⚠️ فشل جلب تفاصيل العنوان من الإحداثيات." : "⚠️ Konum detayları alınamadı.");
          setIsAuthLoading(false);
        }
      },
      (error) => {
        console.error("Profile signup geolocation error:", error);
        setIsAuthLoading(false);
        let errorMsg = lang === 'ar' 
          ? "⚠️ تم رفض الإذن بالوصول للموقع أو تعذر التحديد." 
          : "⚠️ Konum izni reddedildi veya konum alınamadı.";
        if (error.code === error.PERMISSION_DENIED) {
          errorMsg = lang === 'ar' ? "⚠️ تم رفض إذن تحديد الموقع. يرجى تفعيل الـ GPS وإعطاء الإذن للمتصفح." : "⚠️ Konum izni reddedildi. Lütfen tarayıcıdan izin verin.";
        } else if (error.code === error.TIMEOUT) {
          errorMsg = lang === 'ar' ? "⚠️ انتهت مهلة التقاط الـ GPS (10 ثواني)." : "⚠️ Konum tespit zaman aşımına uğradı.";
        }
        setAuthError(errorMsg);
      },
      {
        enableHighAccuracy: true, // هذا الخيار يجبر المتصفح على استخدام الـ GPS أو أبراج التغطية بدقة عالية
        timeout: 10000,           // وقت الانتظار بالأجزاء من الثانية
        maximumAge: 0             // عدم استخدام موقع قديم مخزن في الكاش
      }
    );
  };

  const handleProfileAutofillLocation = () => {
    if (!navigator.geolocation) {
      setProfileError(lang === 'ar' ? "⚠️ متصفحك لا يدعم تحديد الموقع الجغرافي." : "⚠️ Tarayıcınız konum tespitini desteklemiyor.");
      return;
    }

    setProfileGeoLoading(true);
    setProfileError('');
    setProfileSuccess('');

    const GOOGLE_MAPS_KEY = getGoogleMapsKey();

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        try {
          if (GOOGLE_MAPS_KEY) {
            // Load Google Maps script dynamically and perform Geocoding
            await new Promise<void>((resolve, reject) => {
              if ((window as any).google && (window as any).google.maps) {
                resolve();
                return;
              }
              const script = document.createElement('script');
              script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_KEY}&libraries=places`;
              script.async = true;
              script.defer = true;
              script.onload = () => resolve();
              script.onerror = (e) => reject(e);
              document.head.appendChild(script);
            });

            const geocoder = new (window as any).google.maps.Geocoder();
            geocoder.geocode({ location: { lat: latitude, lng: longitude } }, async (results, status) => {
              if (status === 'OK' && results && results.length > 0) {
                let detectedCity = '';
                let detectedDistrict = '';
                let detectedNeighborhood = '';
                let detectedStreet = '';
                let detectedBuildingNo = '';
                let detectedPostalCode = '';
                let detectedCountryCode = '';

                // Search through all result components for complete precision
                for (const res of results) {
                  for (const c of res.address_components) {
                    if (c.types.includes('country') && !detectedCountryCode) {
                      detectedCountryCode = c.short_name.toUpperCase();
                    }
                    if (c.types.includes('administrative_area_level_1') && !detectedCity) {
                      detectedCity = c.long_name;
                    }
                    if ((c.types.includes('administrative_area_level_2') || c.types.includes('locality')) && !detectedDistrict) {
                      detectedDistrict = c.long_name;
                    }
                    if (
                      (c.types.includes('neighborhood') ||
                        c.types.includes('sublocality') ||
                        c.types.includes('sublocality_level_1') ||
                        c.types.includes('sublocality_level_2') ||
                        c.types.includes('sublocality_level_3') ||
                        c.types.includes('administrative_area_level_3') ||
                        c.types.includes('administrative_area_level_4')) &&
                      !detectedNeighborhood
                    ) {
                      if (c.long_name !== detectedDistrict && c.long_name !== detectedCity) {
                        detectedNeighborhood = c.long_name;
                      }
                    }
                    if (c.types.includes('route') && !detectedStreet) {
                      detectedStreet = c.long_name;
                    }
                    if (c.types.includes('street_number') && !detectedBuildingNo) {
                      detectedBuildingNo = c.long_name;
                    }
                    if (c.types.includes('postal_code') && !detectedPostalCode) {
                      detectedPostalCode = c.long_name;
                    }
                  }
                }

                const matched = matchLocationHierarchy({
                  country_code: detectedCountryCode,
                  province: detectedCity,
                  district: detectedDistrict,
                  neighbourhood: detectedNeighborhood,
                  road: detectedStreet,
                  house_number: detectedBuildingNo,
                  postcode: detectedPostalCode,
                  display_name: results[0].formatted_address
                });

                if (matched.countryCode) {
                  setSelectedCountryCode(matched.countryCode);
                }

                if (matched.cityObj) {
                  setProfileCity(matched.cityObj.tr);
                  const cityDisp = getCityDisplayName(matched.cityObj, matched.countryCode, lang);
                  setCitySearch(cityDisp);
                  setProfileRegion(cityDisp);
                } else if (matched.city) {
                  setProfileCity(matched.city);
                  setCitySearch(matched.city);
                  setProfileRegion(matched.city);
                }

                let finalNeighborhood = '';
                if (matched.districtObj) {
                  setProfileDistrict(matched.districtObj.tr);
                  const distDisp = getDistrictDisplayName(matched.districtObj, matched.countryCode, lang);
                  setDistrictSearch(distDisp);

                  const neighs = getNeighborhoodsForDistrict(
                    matched.cityObj ? matched.cityObj.tr : matched.city,
                    matched.districtObj.tr,
                    matched.countryCode,
                    lang
                  );
                  const matchedNeigh = matchNeighborhood(matched.rawNeighborhood || detectedNeighborhood, neighs);
                  if (matchedNeigh) {
                    finalNeighborhood = matchedNeigh.tr;
                    setProfileNeighborhood(matchedNeigh.tr);
                    setNeighborhoodSearch(getNeighborhoodDisplayName(matchedNeigh, matched.countryCode, lang));
                  } else if (matched.rawNeighborhood || detectedNeighborhood) {
                    const rawN = (matched.rawNeighborhood || detectedNeighborhood).trim();
                    finalNeighborhood = rawN.toLowerCase().includes('mah') ? rawN : `${rawN} Mah.`;
                    setProfileNeighborhood(finalNeighborhood);
                    setNeighborhoodSearch(finalNeighborhood);
                  }
                } else if (matched.district) {
                  setProfileDistrict(matched.district);
                  setDistrictSearch(matched.district);
                  if (matched.rawNeighborhood || detectedNeighborhood) {
                    const rawN = (matched.rawNeighborhood || detectedNeighborhood).trim();
                    finalNeighborhood = rawN.toLowerCase().includes('mah') ? rawN : `${rawN} Mah.`;
                    setProfileNeighborhood(finalNeighborhood);
                    setNeighborhoodSearch(finalNeighborhood);
                  }
                }

                const finalAddress = buildGoogleFormattedAddress({
                  neighborhood: finalNeighborhood || matched.rawNeighborhood || detectedNeighborhood,
                  street: detectedStreet,
                  buildingNo: detectedBuildingNo,
                  postalCode: detectedPostalCode || matched.rawPostalCode,
                  district: matched.districtObj ? matched.districtObj.tr : (matched.district || detectedDistrict),
                  city: matched.cityObj ? matched.cityObj.tr : (matched.city || detectedCity),
                  rawFormattedAddress: results[0].formatted_address
                });

                setProfileAddress(finalAddress);
                setProfileSuccess(lang === 'ar' ? "📍 تم تحديد موقعك الجغرافي وتعبئة تفاصيل العنوان بدقة!" : "📍 Konumunuz başarıyla belirlendi ve adres detayları dolduruldu!");
                setProfileGeoLoading(false);
              } else {
                console.warn("Google Geocoding failed, falling back to Nominatim OSM API:", status);
                (window as any).googleMapsAuthError = true;
                try {
                  const response = await fetch(
                    `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&accept-language=tr,en`,
                    { headers: { 'User-Agent': 'AlaaReklamApp/1.0' } }
                  );
                  if (!response.ok) throw new Error("Failed to fetch address from Nominatim");
                  
                  const data = await response.json();
                  if (data && data.address) {
                    const addr = data.address;
                    const matched = matchLocationHierarchy({
                      ...addr,
                      display_name: data.display_name
                    });

                    if (matched.countryCode) {
                      setSelectedCountryCode(matched.countryCode);
                    }

                    if (matched.cityObj) {
                      setProfileCity(matched.cityObj.tr);
                      const cityDisp = getCityDisplayName(matched.cityObj, matched.countryCode, lang);
                      setCitySearch(cityDisp);
                      setProfileRegion(cityDisp);
                    } else if (matched.city) {
                      setProfileCity(matched.city);
                      setCitySearch(matched.city);
                      setProfileRegion(matched.city);
                    }

                    let finalNeighOsm = '';
                    if (matched.districtObj) {
                      setProfileDistrict(matched.districtObj.tr);
                      const distDisp = getDistrictDisplayName(matched.districtObj, matched.countryCode, lang);
                      setDistrictSearch(distDisp);

                      const neighs = getNeighborhoodsForDistrict(
                        matched.cityObj ? matched.cityObj.tr : matched.city,
                        matched.districtObj.tr,
                        matched.countryCode,
                        lang
                      );
                      const matchedNeigh = matchNeighborhood(matched.rawNeighborhood, neighs);
                      if (matchedNeigh) {
                        finalNeighOsm = matchedNeigh.tr;
                        setProfileNeighborhood(matchedNeigh.tr);
                        setNeighborhoodSearch(getNeighborhoodDisplayName(matchedNeigh, matched.countryCode, lang));
                      } else if (matched.rawNeighborhood) {
                        const rawN = matched.rawNeighborhood.trim();
                        finalNeighOsm = rawN.toLowerCase().includes('mah') ? rawN : `${rawN} Mah.`;
                        setProfileNeighborhood(finalNeighOsm);
                        setNeighborhoodSearch(finalNeighOsm);
                      }
                    } else if (matched.district) {
                      setProfileDistrict(matched.district);
                      setDistrictSearch(matched.district);
                      if (matched.rawNeighborhood) {
                        const rawN = matched.rawNeighborhood.trim();
                        finalNeighOsm = rawN.toLowerCase().includes('mah') ? rawN : `${rawN} Mah.`;
                        setProfileNeighborhood(finalNeighOsm);
                        setNeighborhoodSearch(finalNeighOsm);
                      }
                    }

                    const finalOsmAddress = buildGoogleFormattedAddress({
                      neighborhood: finalNeighOsm || matched.rawNeighborhood,
                      street: addr.road || addr.street,
                      buildingNo: addr.house_number,
                      postalCode: addr.postcode || matched.rawPostalCode,
                      district: matched.districtObj ? matched.districtObj.tr : (matched.district || addr.county || addr.suburb),
                      city: matched.cityObj ? matched.cityObj.tr : (matched.city || addr.state || addr.province),
                      rawFormattedAddress: data.display_name
                    });

                    setProfileAddress(finalOsmAddress || `GPS: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
                    setProfileSuccess(lang === 'ar' ? "📍 تم تحديد موقعك الجغرافي وتعبئة تفاصيل العنوان بدقة!" : "📍 Konumunuz başarıyla belirlendi ve adres detayları dolduruldu!");
                  } else {
                    setProfileAddress(`GPS: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
                  }
                } catch (osmErr) {
                  console.error("Nominatim fallback failed:", osmErr);
                  setProfileError(lang === 'ar' ? "⚠️ فشل جلب تفاصيل العنوان." : "⚠️ Konum detayları alınamadı.");
                } finally {
                  setProfileGeoLoading(false);
                }
              }
            });
          } else {
            // Fallback to Nominatim OSM API if no Google Maps API key
            const response = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&accept-language=tr,en`,
              { headers: { 'User-Agent': 'AlaaReklamApp/1.0' } }
            );
            if (!response.ok) throw new Error("Failed to fetch address from Nominatim");
            
            const data = await response.json();
            if (data && data.address) {
              const addr = data.address;
              const matched = matchLocationHierarchy({
                ...addr,
                display_name: data.display_name
              });

              if (matched.countryCode) {
                setSelectedCountryCode(matched.countryCode);
              }

              if (matched.cityObj) {
                setProfileCity(matched.cityObj.tr);
                const cityDisp = getCityDisplayName(matched.cityObj, matched.countryCode, lang);
                setCitySearch(cityDisp);
                setProfileRegion(cityDisp);
              } else if (matched.city) {
                setProfileCity(matched.city);
                setCitySearch(matched.city);
                setProfileRegion(matched.city);
              }

              let finalNeighOsm2 = '';
              if (matched.districtObj) {
                setProfileDistrict(matched.districtObj.tr);
                const distDisp = getDistrictDisplayName(matched.districtObj, matched.countryCode, lang);
                setDistrictSearch(distDisp);

                const neighs = getNeighborhoodsForDistrict(
                  matched.cityObj ? matched.cityObj.tr : matched.city,
                  matched.districtObj.tr,
                  matched.countryCode,
                  lang
                );
                const matchedNeigh = matchNeighborhood(matched.rawNeighborhood, neighs);
                if (matchedNeigh) {
                  finalNeighOsm2 = matchedNeigh.tr;
                  setProfileNeighborhood(matchedNeigh.tr);
                  setNeighborhoodSearch(getNeighborhoodDisplayName(matchedNeigh, matched.countryCode, lang));
                } else if (matched.rawNeighborhood) {
                  const rawN = matched.rawNeighborhood.trim();
                  finalNeighOsm2 = rawN.toLowerCase().includes('mah') ? rawN : `${rawN} Mah.`;
                  setProfileNeighborhood(finalNeighOsm2);
                  setNeighborhoodSearch(finalNeighOsm2);
                }
              } else if (matched.district) {
                setProfileDistrict(matched.district);
                setDistrictSearch(matched.district);
                if (matched.rawNeighborhood) {
                  const rawN = matched.rawNeighborhood.trim();
                  finalNeighOsm2 = rawN.toLowerCase().includes('mah') ? rawN : `${rawN} Mah.`;
                  setProfileNeighborhood(finalNeighOsm2);
                  setNeighborhoodSearch(finalNeighOsm2);
                }
              }

              const finalOsmAddress2 = buildGoogleFormattedAddress({
                neighborhood: finalNeighOsm2 || matched.rawNeighborhood,
                street: addr.road || addr.street,
                buildingNo: addr.house_number,
                postalCode: addr.postcode || matched.rawPostalCode,
                district: matched.districtObj ? matched.districtObj.tr : (matched.district || addr.county || addr.suburb),
                city: matched.cityObj ? matched.cityObj.tr : (matched.city || addr.state || addr.province),
                rawFormattedAddress: data.display_name
              });

              setProfileAddress(finalOsmAddress2 || `GPS: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
              setProfileSuccess(lang === 'ar' ? "📍 تم تحديد موقعك الجغرافي وتعبئة تفاصيل العنوان بدقة!" : "📍 Konumunuz başarıyla belirlendi ve adres detayları dolduruldu!");
            } else {
              setProfileAddress(`GPS: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
            }
            setProfileGeoLoading(false);
          }
        } catch (err) {
          console.error(err);
          setProfileError(lang === 'ar' ? "⚠️ فشل جلب تفاصيل العنوان من الإحداثيات." : "⚠️ Konum detayları alınamadı.");
          setProfileGeoLoading(false);
        }
      },
      (error) => {
        console.error("Profile autofill geolocation error:", error);
        setProfileGeoLoading(false);
        let errorMsg = lang === 'ar' 
          ? "⚠️ تم رفض الإذن بالوصول للموقع أو تعذر التحديد." 
          : "⚠️ Konum izni reddedildi veya konum alınamadı.";
        if (error.code === error.PERMISSION_DENIED) {
          errorMsg = lang === 'ar' ? "⚠️ تم رفض إذن تحديد الموقع. يرجى تفعيل الـ GPS وإعطاء الإذن للمتصفح." : "⚠️ Konum izni reddedildi. Lütfen tarayıcıdan izin verin.";
        } else if (error.code === error.TIMEOUT) {
          errorMsg = lang === 'ar' ? "⚠️ انتهت مهلة التقاط الـ GPS (10 ثواني)." : "⚠️ Konum tespit zaman aşımına uğradı.";
        }
        setProfileError(errorMsg);
      },
      {
        enableHighAccuracy: true, // هذا الخيار يجبر المتصفح على استخدام الـ GPS أو أبراج التغطية بدقة عالية
        timeout: 10000,           // وقت الانتظار بالأجزاء من الثانية
        maximumAge: 0             // عدم استخدام موقع قديم مخزن في الكاش
      }
    );
  };

  // Handle Signup Action
  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setIsAuthLoading(true);

    if (!signupName.trim() || !signupEmail.trim() || !signupPhone.trim() || !signupPassword.trim()) {
      setAuthError(lang === 'ar' ? 'يرجى ملء جميع الحقول المطلوبة' : 'Lütfen tüm alanları doldurunuz');
      setIsAuthLoading(false);
      return;
    }

    try {
      setSignupPendingState(true);
      // Call Firebase Auth sign up
      const newUser = await signUpWithAuth(
        signupName.trim(),
        signupEmail.trim().toLowerCase(),
        signupPhone.trim(),
        signupPassword.trim(),
        "",
        "",
        ""
      );

      // Sign in automatically
      setCurrentUser(newUser);
      localStorage.setItem('alaa_logged_in_user', JSON.stringify(newUser));
      sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(newUser));
      window.dispatchEvent(new Event('alaa-user-changed'));

      const welcomeSignupAr = `تهانينا ومرحباً بك في عائلتنا ${newUser.name}! تم إنشاء حسابك الجديد وتسجيل الدخول بنجاح.`;
      const welcomeSignupTr = `Tebrikler ve ailemize hoş geldiniz ${newUser.name}! Yeni hesabınız oluşturuldu ve giriş yapıldı.`;
      setAuthSuccess(lang === 'ar' ? welcomeSignupAr : welcomeSignupTr);

      // Clear signup state
      setSignupName('');
      setSignupEmail('');
      setSignupPhone('');
      setSignupPassword('');
      setSignupAddress('');
      setSignupCity('');
      setSignupDistrict('');
      setSignupCitySearch('');
      setSignupDistrictSearch('');

      // Trigger celebratory welcome modal + 3-second confetti burst
      triggerSignupSuccessModal();
      onLoginSuccess?.(newUser);
    } catch (err: any) {
      console.error(err);
      let errorMsg = lang === 'ar' ? 'حدث خطأ أثناء إنشاء الحساب. يرجى المحاولة مجدداً.' : 'Hesap oluşturulurken bir hata oluştu. Lütfen tekrar deneyin.';
      if (err?.code === 'auth/email-already-in-use') {
        errorMsg = lang === 'ar' ? 'البريد الإلكتروني مسجل بالفعل.' : 'Bu e-posta adresi zaten kullanımda.';
      } else if (err?.code === 'auth/weak-password') {
        errorMsg = lang === 'ar' ? 'كلمة المرور ضعيفة جداً (يجب أن تكون 6 أحرف على الأقل).' : 'Şifre çok zayıf (en az 6 karakter olmalıdır).';
      } else if (err?.code === 'auth/invalid-email') {
        errorMsg = lang === 'ar' ? 'البريد الإلكتروني غير صالح.' : 'Geçersiz e-posta adresi.';
      }
      setAuthError(errorMsg);
    } finally {
      setSignupPendingState(false);
      setIsAuthLoading(false);
    }
  };

  // Handle Forgot Password Action
  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setIsAuthLoading(true);

    const target = forgotIdentifier.trim().toLowerCase();
    if (!target) {
      setIsAuthLoading(false);
      return;
    }

    try {
      await resetPasswordWithAuth(target);
      const resetMsgAr = `✓ تم إرسال رابط إعادة تعيين كلمة المرور بنجاح إلى: ${target}. يرجى التحقق من صندوق الوارد.`;
      const resetMsgTr = `✓ Şifre sıfırlama bağlantısı başarıyla ${target} adresine gönderildi. Lütfen gelen kutunuzu kontrol edin.`;
      setAuthSuccess(lang === 'ar' ? resetMsgAr : resetMsgTr);
      setForgotIdentifier('');
    } catch (err: any) {
      console.error(err);
      let errorMsg = lang === 'ar'
        ? 'فشل إرسال رابط إعادة التعيين. تأكد من صحة البريد الإلكتروني.'
        : 'Şifre sıfırlama bağlantısı gönderilemedi. E-posta adresinin doğru olduğundan emin olun.';
      if (err?.code === 'auth/user-not-found') {
        errorMsg = lang === 'ar' ? 'المستخدم غير موجود.' : 'Kullanıcı bulunamadı.';
      }
      setAuthError(errorMsg);
    } finally {
      setIsAuthLoading(false);
    }
  };

  // Handle Logout
  const handleLogout = async () => {
    try {
      await signOutUser();
    } catch (err) {
      console.error("Error signing out:", err);
    }
    setAuthSuccess('');
    setAuthError('');
    setAuthTab('login');
    setCurrentUser(null);
    clearLocalSessionCache();
    setSearchedOrder(null);
    window.dispatchEvent(new Event('alaa-user-changed'));
    addToast(
      '🔒 تم تسجيل الخروج بنجاح. نراك قريباً!',
      '🔒 Başarıyla çıkış yapıldı. Tekrar görüşmek üzere!'
    );
    setPage('home');
  };

  // Handle Permanent Account Deletion
  const handleConfirmDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteAccountError(null);
    const normalizedConfirm = deleteConfirmText.trim().toUpperCase();
    if (normalizedConfirm !== 'DELETE' && deleteConfirmText.trim() !== 'حذف' && normalizedConfirm !== 'SIL' && normalizedConfirm !== 'SİL') {
      setDeleteAccountError(
        lang === 'ar'
          ? 'يرجى كتابة كلمة "حذف" أو "DELETE" لتأكيد حذف الحساب نهائياً.'
          : 'Kalıcı silme işlemini onaylamak için lütfen "SİL" veya "DELETE" yazınız.'
      );
      return;
    }

    setIsDeletingAccount(true);
    try {
      await deleteCurrentUserAccount(deleteAccountPassword.trim() || undefined);
      setShowDeleteAccountModal(false);
      setDeleteConfirmText('');
      setDeleteAccountPassword('');
      setAuthSuccess('');
      setAuthError('');
      setAuthTab('login');
      setCurrentUser(null);
      setSearchedOrder(null);
      window.dispatchEvent(new Event('alaa-user-changed'));
      addToast(
        '🗑️ تم حذف حسابك وبياناتك الشخصية بنجاح.',
        '🗑️ Hesabınız ve kişisel verileriniz kalıcı olarak silindi.'
      );
      setPage('home');
    } catch (err: any) {
      if (err?.message === 'STAFF_ACCOUNT_PROTECTED') {
        setDeleteAccountError(
          lang === 'ar'
            ? 'لا يمكن حذف حسابات الموظفين والإدارة ذاتياً. يرجى التواصل مع المدير العام.'
            : 'Personel ve yönetici hesapları kendi kendine silinemez. Lütfen Süper Yönetici ile iletişime geçin.'
        );
      } else if (err?.code === 'auth/wrong-password' || err?.code === 'auth/invalid-credential') {
        setDeleteAccountError(
          lang === 'ar'
            ? 'كلمة المرور غير صحيحة. يرجى التحقق والمحاولة مرة أخرى.'
            : 'Şifre hatalı. Lütfen kontrol edip tekrar deneyin.'
        );
      } else if (err?.code === 'auth/requires-recent-login') {
        setDeleteAccountError(
          lang === 'ar'
            ? 'لدواعي أمنية، يرجى تسجيل الخروج ثم تسجيل الدخول مجدداً أو إدخال كلمة المرور الحالية لإتمام الحذف.'
            : 'Güvenlik nedeniyle lütfen çıkış yapıp tekrar giriş yapın veya mevcut şifrenizi girerek tekrar deneyin.'
        );
      } else {
        setDeleteAccountError(
          lang === 'ar'
            ? 'تعذّر إتمام حذف الحساب حالياً. يرجى المحاولة مرة أخرى.'
            : 'Hesap silme işlemi şu anda tamamlanamadı. Lütfen tekrar deneyin.'
        );
      }
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const handleSaveRating = async () => {
    if (!ratingOrder) return;
    
    try {
      const updatedOrder = {
        ...ratingOrder,
        rating: ratingStars,
        reviewText: ratingComment,
        ratingSubmittedAt: new Date().toISOString()
      };
      
      // Update local orders state
      const updatedOrders = orders.map(o => o.id === ratingOrder.id ? updatedOrder : o);
      setOrders(updatedOrders);
      localStorage.setItem('alaa_orders', JSON.stringify(updatedOrders));
      
      // Save directly to Firestore in the background
      await updateOrderFieldsInFirestore(ratingOrder.id, {
        rating: ratingStars,
        reviewText: ratingComment,
        ratingSubmittedAt: updatedOrder.ratingSubmittedAt
      });
      
      addToast(
        `🎉 شكراً جزيلاً لتقييمك! تم حفظ تقييمك (${ratingStars} نجوم) بنجاح.`,
        `🎉 Değerlendirmeniz için teşekkürler! (${ratingStars} yıldız) başarıyla kaydedildi.`
      );
      
      setRatingOrder(null);
      setRatingComment('');
    } catch (err) {
      console.error("Failed to save order rating:", err);
      addToast(
        `❌ عذراً، فشل حفظ التقييم. يرجى المحاولة مجدداً.`,
        `❌ Değerlendirme kaydedilemedi. Lütfen tekrar deneyin.`
      );
    }
  };

  // Handle Profile Picture upload and conversion to base64 Data URL (Modified to use Firebase Storage with unique UUID filenames)
  const handleProfilePicChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && currentUser) {
      addToast(
        '🔄 جاري رفع الصورة الشخصية...',
        '🔄 Profil resmi yükleniyor...'
      );
      try {
        const fileExtension = file.name.split('.').pop() || '';
        // Generate unique UUID for filename
        const uuid = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
          const r = Math.random() * 16 | 0;
          const v = c === 'x' ? r : (r & 0x3 | 0x8);
          return v.toString(16);
        });
        const uniqueFileName = `${uuid}.${fileExtension}`;
        
        // Upload to Firebase Storage
        const downloadUrl = await uploadFileToStorage(file, `users/${currentUser.id}`, uniqueFileName);
        
        const updatedUser = {
          ...currentUser,
          photoUrl: downloadUrl
        };
        setCurrentUser(updatedUser);
        const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
        setUsers(updatedUsers);
        await saveUserToFirestore(updatedUser);
        localStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
        sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
        localStorage.setItem('alaa_users', JSON.stringify(updatedUsers));
        addToast(
          '🟢 تم تحديث الصورة الشخصية بنجاح!',
          '🟢 Profil resmi başarıyla güncellendi!'
        );
      } catch (err) {
        console.error("Error uploading profile pic to storage:", err);
        addToast(
          '❌ فشل رفع الصورة الشخصية.',
          '❌ Profil resmi yüklenemedi.'
        );
      }
    }
  };

  // Handle Update Profile settings
  const handleUpdateProfile = async (e?: React.FormEvent) => {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
    setProfileSuccess('');
    setProfileError('');
    setValidationErrors({});
    if (!currentUser) return;

    const name = profileName.trim();
    const email = profileEmail.trim().toLowerCase();
    const phone = profilePhone.trim();

    const errors: Record<string, boolean> = {};
    if (!name) errors.name = true;
    if (!email) errors.email = true;
    if (!phone) errors.phone = true;

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      setProfileError(lang === 'ar' 
        ? '⚠️ يرجى ملء الحقول المطلوبة (الاسم، البريد الإلكتروني، ورقم الهاتف) لحفظ الملف الشخصي!' 
        : '⚠️ Profilinizi kaydetmek için lütfen zorunlu alanları (Ad, E-posta, Telefon) doldurunuz!');
      return;
    }

    // Check if email or phone is already taken by another user
    const emailTaken = users.some(u => u.id !== currentUser.id && u.email.toLowerCase() === email);
    const phoneTaken = users.some(u => u.id !== currentUser.id && u.phone === phone);

    if (emailTaken) {
      setProfileError(lang === 'ar' ? 'البريد الإلكتروني هذا مستخدم بالفعل من قبل شخص آخر' : 'Bu e-posta adresi başka bir kullanıcı tarafından kullanılıyor');
      return;
    }
    if (phoneTaken) {
      setProfileError(lang === 'ar' ? 'رقم الهاتف هذا مستخدم بالفعل من قبل شخص آخر' : 'Bu telefon numarası başka bir kullanıcı tarafından kullanılıyor');
      return;
    }

    // If new password is provided, validate and update
    if (newPassword.trim()) {
      if (newPassword.trim().length < 6) {
        setProfileError(lang === 'ar' ? 'كلمة المرور الجديدة يجب أن لا تقل عن 6 أحرف' : 'Yeni şifre en az 6 karakter olmalıdır');
        return;
      }
      try {
        await updateUserPasswordInAuth(newPassword.trim());
      } catch (pErr: any) {
        console.warn('Password update error:', pErr);
      }
    }

    const updatedUser: User = {
      ...currentUser,
      name: profileName.trim(),
      lastName: '',
      email: profileEmail.trim().toLowerCase(),
      phone: profilePhone.trim(),
      city: profileCity.trim(),
      district: profileDistrict.trim(),
      neighborhood: profileNeighborhood.trim(),
      street: profileStreet?.trim() || '',
      buildingNo: profileBuildingNo?.trim() || '',
      doorNo: profileDoorNo?.trim() || '',
      address: profileAddress.trim(),
      photoUrl: '',
      notificationsEnabled: profileNotificationsEnabled
    };

    setIsSavingProfile(true);
    try {
      // 🔒 Strictly await Firestore persistence first (P1)
      await saveUserToFirestore(updatedUser);

      // Update state & cache only after confirmed save
      setCurrentUser(updatedUser);
      
      // Update users array
      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);

      // Save to localStorage & sessionStorage
      localStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
      sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
      localStorage.setItem('alaa_users', JSON.stringify(updatedUsers));
      window.dispatchEvent(new Event('alaa-user-changed'));

      // Show success message ONLY after verified save
      setProfileSuccess(
        lang === 'ar' 
          ? '✓ تم حفظ وتحديث معلومات ملفك الشخصي بنجاح!' 
          : '✓ Profil bilgileriniz başarıyla kaydedildi ve güncellendi!'
      );

      addToast(
        `⚙️ تم تحديث وحفظ الملف الشخصي: ${name}`,
        `⚙️ Profil başarıyla güncellendi: ${name}`
      );

      // Auto clear success message after 4 seconds
      setTimeout(() => {
        setProfileSuccess('');
      }, 4000);
    } catch (err: any) {
      console.error("Error saving updated profile to Firestore:", err);
      setProfileError(
        lang === 'ar'
          ? '❌ فشل حفظ التغييرات في قاعدة البيانات. يرجى التحقق من اتصال الإنترنت والمحاولة مجدداً.'
          : '❌ Değişiklikler veritabanına kaydedilemedi. Lütfen bağlantınızı kontrol edip tekrar deneyin.'
      );
      addToast(
        '❌ فشل حفظ تعديلات الملف الشخصي.',
        '❌ Profil güncellemeleri kaydedilemedi.'
      );
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Handle Update Password
  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (!currentUser) return;

    // Guard against Google Auth users trying to update password
    const isGoogleUser = auth.currentUser?.providerData.some(p => p.providerId === 'google.com');
    if (isGoogleUser) {
      setPasswordError(
        lang === 'ar'
          ? '⚠️ الحسابات المسجلة عبر Google لا يمكنها تغيير كلمة المرور من هنا. يرجى إدارتها عبر حساب Google الخاص بك.'
          : '⚠️ Google ile giriş yapan kullanıcılar şifrelerini buradan değiştiremez. Lütfen Google Hesabınızdan yönetin.'
      );
      return;
    }

    const currentPw = currentPassword.trim();
    const newPw = newPassword.trim();
    const confirmPw = confirmPassword.trim();

    if (!currentPw || !newPw || !confirmPw) {
      setPasswordError(lang === 'ar' ? 'يرجى ملء كافة حقول كلمة المرور' : 'Lütfen tüm şifre alanlarını doldurun');
      return;
    }

    if (newPw.length < 6) {
      setPasswordError(lang === 'ar' ? 'يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل' : 'Yeni şifre en az 6 karakter olmalıdır');
      return;
    }

    if (newPw !== confirmPw) {
      setPasswordError(lang === 'ar' ? 'كلمة المرور الجديدة وتأكيدها غير متطابقين' : 'Yeni şifreler uyuşmuyor');
      return;
    }

    setIsAuthLoading(true);

    try {
      // Update in Firebase Auth
      await updateUserPasswordInAuth(newPw, currentPw);

      const updatedUser = {
        ...currentUser,
        password: newPw
      };

      // Update state
      setCurrentUser(updatedUser);

      // Update users array
      const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
      setUsers(updatedUsers);

      // Save to Firestore and await
      await saveUserToFirestore(updatedUser);

      // Save to localStorage & sessionStorage
      localStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
      sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
      localStorage.setItem('alaa_users', JSON.stringify(updatedUsers));

      // Clear password fields
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');

      setPasswordSuccess(
        lang === 'ar'
          ? '✓ تم تغيير كلمة المرور بنجاح! تم تأمين حسابك الآن.'
          : '✓ Şifreniz başarıyla değiştirildi! Hesabınız güvenli.'
      );

      addToast(
        '🔐 تم تحديث كلمة المرور الخاصة بك بنجاح',
        '🔐 Şifreniz başarıyla güncellendi'
      );
    } catch (err: any) {
      console.error("Password update error:", err);
      const isRecentLoginError = err?.code === 'auth/requires-recent-login' || String(err).includes('requires-recent-login');
      const isWrongPassword = err?.code === 'auth/wrong-password' || err?.code === 'auth/invalid-credential' || String(err).includes('wrong-password') || String(err).includes('invalid-credential');
      
      if (isWrongPassword) {
        setPasswordError(
          lang === 'ar'
            ? '⚠️ كلمة المرور الحالية غير صحيحة.'
            : '⚠️ Mevcut şifre yanlış.'
        );
      } else if (isRecentLoginError) {
        setPasswordError(
          lang === 'ar'
            ? '⚠️ لدواعي أمنية، تتطلب هذه العملية تسجيل دخول حديث. يرجى تسجيل الخروج ثم تسجيل الدخول مرة أخرى فوراً وحاول تعديل كلمة المرور.'
            : '⚠️ Güvenlik nedeniyle bu işlem yakın zamanda giriş yapmış olmanızı gerektirir. Lütfen çıkış yapıp tekrar giriş yapın ve şifrenizi hemen güncelleyin.'
        );
      } else {
        const errorMsg = err?.message || String(err);
        setPasswordError(
          lang === 'ar'
            ? `⚠️ فشل تحديث كلمة المرور: ${errorMsg}`
            : `⚠️ Şifre güncellenemedi: ${errorMsg}`
        );
      }
    } finally {
      setIsAuthLoading(false);
    }

    // Auto clear success message after 4 seconds
    setTimeout(() => {
      setPasswordSuccess('');
    }, 4000);
  };

  // Handle Delete Tokenized Payment Method via Server API
  const handleDeletePaymentMethod = (tokenId: string) => {
    setConfirmModal({
      isOpen: true,
      titleAr: 'حذف وسيلة الدفع المحفوظة',
      titleTr: 'Kayıtlı Ödeme Yöntemini Sil',
      messageAr: 'هل أنت متأكد من رغبتك في حذف وسيلة الدفع هذه من حسابك بشكل نهائي؟',
      messageTr: 'Bu kayıtlı ödeme yöntemini hesabınızdan kalıcı olarak silmek istediğinizden emin misiniz?',
      onConfirm: async () => {
        try {
          await authFetch(`/api/payments/methods/${encodeURIComponent(tokenId)}`, { method: 'DELETE' });
          setPaymentMethods(prev => prev.filter(m => m.id !== tokenId));
          addToast('🗑️ تم حذف وسيلة الدفع بنجاح!', '🗑️ Ödeme yöntemi başarıyla silindi!');
        } catch {
          addToast('❌ تعذر حذف وسيلة الدفع', '❌ Ödeme yöntemi silinemedi');
        }
      }
    });
  };

  // Handle printing of invoice
  const handlePrintInvoice = () => {
    // Direct print call on the main window.
    // It is fully styled with the @media print CSS embedded inside the invoice area.
    window.print();
  };

  // Generate and download highly stylized, professional accounting tax invoice PDF using jsPDF
  const handleDownloadInvoicePDF = async (order: Order) => {
    if (!order) return;
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      // Top Header Banner
      doc.setFillColor(32, 58, 84); // Navy #18181b
      doc.rect(0, 0, 210, 40, 'F');

      // Title & Branding Text
      doc.setTextColor(255, 255, 255);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(22);
      doc.text("ALAA REKLAM VE BASKI", 15, 18);
      
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(10);
      doc.text("Mersin, Turkey | Premium Advertising & Printing Services", 15, 25);
      doc.text(`Web: www.alaareklam.com | Phone: ${CONTACT_INFO.phone}`, 15, 31);

      // Tax Invoice Badge in Banner
      doc.setFillColor(245, 158, 11); // Amber #f59e0b
      doc.rect(150, 10, 45, 20, 'F');
      doc.setTextColor(0, 0, 0);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(11);
      doc.text("TAX INVOICE", 153, 17);
      doc.setFontSize(8);
      doc.text(order.invoiceId || `INV-${String(order.id || '').replace(/[^\d]/g, '')}`, 153, 25);

      // Section: Invoice Metadata details
      doc.setTextColor(32, 58, 84);
      doc.setFontSize(12);
      doc.setFont("Helvetica", "bold");
      doc.text("INVOICE DETAILS", 15, 52);
      doc.setDrawColor(32, 58, 84);
      doc.setLineWidth(0.5);
      doc.line(15, 54, 195, 54);

      doc.setTextColor(71, 85, 105);
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(9);
      doc.text(`Invoice ID: ${order.invoiceId || 'INV-' + String(order.id || '').replace('#', '')}`, 15, 61);
      doc.text(`Date of Issue: ${order.date}`, 15, 66);
      doc.text(`Associated Order: ${order.id}`, 15, 71);
      
      const paymentStatusText = order.paymentStatus === 'paid' ? 'PAID / OUTSTANDING: 0 TL' : 'PENDING PAYMENT';
      if (order.paymentStatus === 'paid') {
        doc.setTextColor(22, 163, 74); // Green
      } else {
        doc.setTextColor(217, 119, 6); // Amber
      }
      doc.setFont("Helvetica", "bold");
      doc.text(`Payment Status: ${paymentStatusText.toUpperCase()}`, 15, 76);

      // Section: Bill To Client details
      doc.setTextColor(32, 58, 84);
      doc.setFontSize(12);
      doc.setFont("Helvetica", "bold");
      doc.text("BILL TO CUSTOMER", 115, 52);

      doc.setTextColor(71, 85, 105);
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(9);
      
      const cleanPDFStr = (str: string) => {
        if (!str) return '';
        return str
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "") // remove arabic/turkish accents
          .replace(/[^a-zA-Z0-9\s\-\.\,\:\#\(\)\/]/g, ""); // strip non-ascii
      };
      
      doc.setFont("Helvetica", "bold");
      doc.text(`${cleanPDFStr(order.customerName)}`, 115, 61);
      doc.setFont("Helvetica", "normal");
      doc.text(`Phone: ${cleanPDFStr(order.customerPhone)}`, 115, 66);
      doc.text(`Email: ${cleanPDFStr(order.customerEmail || 'customer@alaareklam.com')}`, 115, 71);

      // Section: Items Table
      doc.setTextColor(32, 58, 84);
      doc.setFontSize(12);
      doc.setFont("Helvetica", "bold");
      doc.text("BILLABLE ITEMS", 15, 90);
      doc.line(15, 92, 195, 92);

      // Table Header row
      doc.setFillColor(241, 245, 249); // slate-100
      doc.rect(15, 95, 180, 8, 'F');
      doc.setTextColor(71, 85, 105);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(8);
      doc.text("ITEM / SERVICE DESCRIPTION", 17, 100);
      doc.text("QTY", 125, 100);
      doc.text("UNIT PRICE", 145, 100);
      doc.text("TOTAL (TL)", 175, 100);

      // Table Body rows
      let currentY = 107;
      doc.setFont("Helvetica", "normal");
      doc.setFontSize(8);
      
      order.items.forEach((item, index) => {
        // Draw zebra highlights
        if (index % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(15, currentY - 4, 180, 6, 'F');
        }
        
        doc.setTextColor(15, 23, 42);
        const nameCleaned = cleanPDFStr(item.productName);
        const variantCleaned = item.variantName ? ` - ${cleanPDFStr(item.variantName)}` : '';
        const fullDesc = (nameCleaned + variantCleaned).substring(0, 50);
        
        doc.text(fullDesc, 17, currentY);
        doc.text(item.quantity.toString(), 125, currentY);
        
        const unitPrice = item.price || (order.totalAmount ? Math.round(order.totalAmount / item.quantity) : 0);
        doc.text(`${(unitPrice || 0).toLocaleString('tr-TR')} TL`, 145, currentY);
        
        const itemTotal = (item.quantity * (item.price || 0)) || order.totalAmount || 0;
        doc.text(`${(itemTotal || 0).toLocaleString('tr-TR')} TL`, 175, currentY);

        currentY += 6;
      });

      // Totals calculations
      currentY += 5;
      doc.setDrawColor(226, 232, 240);
      doc.line(15, currentY, 195, currentY);
      currentY += 6;

      const subtotal = Math.round(order.totalAmount / 1.20);
      const taxAmount = order.totalAmount - subtotal;

      doc.setTextColor(71, 85, 105);
      doc.text("Subtotal (excl. VAT):", 120, currentY);
      doc.text(`${(subtotal || 0).toLocaleString('tr-TR')} TL`, 175, currentY);
      currentY += 5;

      doc.text("VAT / KDV (20%):", 120, currentY);
      doc.text(`${(taxAmount || 0).toLocaleString('tr-TR')} TL`, 175, currentY);
      currentY += 6;

      doc.setDrawColor(32, 58, 84);
      doc.line(120, currentY - 2, 195, currentY - 2);

      doc.setTextColor(32, 58, 84);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(10);
      doc.text("Total Invoice Amount:", 120, currentY + 2);
      doc.text(`${(order.totalAmount || 0).toLocaleString('tr-TR')} TL`, 175, currentY + 2);

      // Stamp and Signature
      currentY += 25;
      doc.setDrawColor(203, 213, 225);
      doc.rect(15, currentY, 80, 28);
      doc.setTextColor(100, 116, 139);
      doc.setFont("Helvetica", "italic");
      doc.setFontSize(7);
      doc.text("Official Alaa Reklam Digital Signature Block", 18, currentY + 5);
      doc.text("ALAA REKLAM VE BASKI TIC. LTD. STI.", 18, currentY + 12);
      doc.text(`Authorized on ${order.date}`, 18, currentY + 18);
      doc.text(`By CEO Alaa Al-Ali`, 18, currentY + 24);

      // Stamp circle
      doc.setDrawColor(37, 99, 235); // Blue seal
      doc.setLineWidth(0.4);
      doc.circle(150, currentY + 14, 12);
      doc.setTextColor(37, 99, 235);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(6);
      doc.text("ALAA REKLAM", 140, currentY + 13);
      doc.text("OFFICIAL SEAL", 139, currentY + 16);

      // Save PDF Document
      doc.save(`Invoice-${order.invoiceId || order.id.replace('#', '')}.pdf`);

      addToast(
        `📄 تم تحميل الفاتورة بصيغة PDF بنجاح للمستندات المحاسبية!`,
        `📄 Muhasebe dökümü için PDF faturası başarıyla indirildi!`
      );
    } catch (error) {
      console.error("PDF Generation failed:", error);
      addToast(
        `❌ عذراً، فشل تصدير ملف الـ PDF. يرجى المحاولة مجدداً.`,
        `❌ PDF faturası oluşturulamadı. Lütfen tekrar deneyin.`
      );
    }
  };

  // Generate and download full customer Order History PDF
  const handleDownloadOrderHistoryPDF = () => {};
  const handleDownloadOrderHistoryPDF_legacy = async () => {
    if (!myPersonalOrders || myPersonalOrders.length === 0) {
      addToast(
        `⚠️ لا توجد طلبات مسجلة لتحميل السجل.`,
        `⚠️ İndirilecek kayıtlı sipariş bulunamadı.`
      );
      return;
    }

    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const cleanPDFStr = (str: string) => {
        if (!str) return '';
        return str
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-zA-Z0-9\s\-\.\,\:\#\(\)\/]/g, "");
      };

      const customerName = currentUser ? `${currentUser.name || ''} ${currentUser.lastName || ''}`.trim() : 'Customer';
      const customerEmail = currentUser?.email || '';
      const customerPhone = currentUser?.phone || 'Not provided';

      // Header Banner
      doc.setFillColor(32, 58, 84); // Navy #18181b
      doc.rect(0, 0, 210, 42, 'F');

      // Title & Branding Text
      doc.setTextColor(255, 255, 255);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(20);
      doc.text("ALAA REKLAM VE BASKI", 15, 18);

      doc.setFont("Helvetica", "normal");
      doc.setFontSize(9);
      doc.text("Customer Order History Statement | Statement of Account", 15, 25);
      doc.text(`Phone: ${CONTACT_INFO.phone} | Web: www.alaareklam.com`, 15, 31);
      doc.text(`Export Date: ${new Date().toLocaleDateString('tr-TR')}`, 15, 37);

      // Statement Badge in Banner
      doc.setFillColor(37, 99, 235); // Blue
      doc.rect(145, 10, 50, 22, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(10);
      doc.text("ORDER HISTORY", 148, 18);
      doc.setFontSize(8);
      doc.text(`${myPersonalOrders.length} ORDERS TOTAL`, 148, 25);

      // Customer Info Section
      doc.setTextColor(32, 58, 84);
      doc.setFontSize(11);
      doc.setFont("Helvetica", "bold");
      doc.text("ACCOUNT & CUSTOMER SUMMARY", 15, 52);
      doc.setDrawColor(32, 58, 84);
      doc.setLineWidth(0.5);
      doc.line(15, 54, 195, 54);

      doc.setFillColor(248, 250, 252);
      doc.rect(15, 57, 180, 22, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.rect(15, 57, 180, 22);

      doc.setTextColor(51, 65, 85);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(9);
      doc.text(`Customer Name: ${cleanPDFStr(customerName)}`, 18, 64);
      doc.text(`Email Address: ${cleanPDFStr(customerEmail)}`, 18, 70);
      doc.text(`Phone Number: ${cleanPDFStr(customerPhone)}`, 18, 76);

      const totalSpentVal = myPersonalOrders.reduce((acc, o) => acc + (o.totalAmount || 0), 0);
      doc.text(`Total Orders: ${myPersonalOrders.length}`, 115, 64);
      doc.text(`Total Spent: ${totalSpentVal.toLocaleString('tr-TR')} TL`, 115, 70);
      doc.text(`Active Orders: ${myPersonalOrders.filter(o => o.status !== 'delivered').length}`, 115, 76);

      // Order Breakdown Section
      let currentY = 88;

      doc.setTextColor(32, 58, 84);
      doc.setFontSize(11);
      doc.setFont("Helvetica", "bold");
      doc.text("DETAILED ORDERS LOG", 15, currentY);
      currentY += 2;
      doc.line(15, currentY, 195, currentY);
      currentY += 6;

      myPersonalOrders.forEach((order) => {
        // Page overflow check
        if (currentY > 245) {
          doc.addPage();
          currentY = 20;
        }

        // Order Box Header
        doc.setFillColor(241, 245, 249);
        doc.rect(15, currentY, 180, 8, 'F');
        doc.setDrawColor(203, 213, 225);
        doc.rect(15, currentY, 180, 8);

        doc.setTextColor(30, 41, 59);
        doc.setFont("Helvetica", "bold");
        doc.setFontSize(8);
        doc.text(`ORDER #${cleanPDFStr(order.id)}`, 18, currentY + 5);
        doc.setFont("Helvetica", "normal");
        doc.text(`Date: ${order.date}`, 80, currentY + 5);
        doc.text(`Status: ${cleanPDFStr(order.status?.toUpperCase() || 'PROCESSING')}`, 125, currentY + 5);
        doc.setFont("Helvetica", "bold");
        doc.text(`Total: ${(order.totalAmount || 0).toLocaleString('tr-TR')} TL`, 165, currentY + 5);

        currentY += 10;

        // Items inside this order
        if (order.items && order.items.length > 0) {
          order.items.forEach((item, itemIdx) => {
            if (currentY > 265) {
              doc.addPage();
              currentY = 20;
            }

            doc.setFont("Helvetica", "normal");
            doc.setFontSize(8);
            doc.setTextColor(71, 85, 105);

            const nameClean = cleanPDFStr(item.productName || 'Custom Printing');
            const variantClean = item.variantName ? ` (${cleanPDFStr(item.variantName)})` : '';
            const desc = `${itemIdx + 1}. ${nameClean}${variantClean}`.substring(0, 55);

            doc.text(desc, 22, currentY);
            doc.text(`Qty: ${item.quantity}`, 130, currentY);

            const itemTotal = (item.quantity * (item.price || 0)) || order.totalAmount || 0;
            doc.text(`${(itemTotal || 0).toLocaleString('tr-TR')} TL`, 165, currentY);

            currentY += 5;
          });
        } else {
          doc.setFont("Helvetica", "italic");
          doc.setFontSize(8);
          doc.setTextColor(100, 116, 139);
          doc.text("Standard Advertising & Printing Services Order", 22, currentY);
          currentY += 5;
        }

        currentY += 4;
      });

      // Footer
      if (currentY > 250) {
        doc.addPage();
        currentY = 20;
      }
      currentY += 6;
      doc.setDrawColor(203, 213, 225);
      doc.line(15, currentY, 195, currentY);
      currentY += 6;

      doc.setTextColor(100, 116, 139);
      doc.setFont("Helvetica", "italic");
      doc.setFontSize(8);
      doc.text("Thank you for choosing Alaa Reklam & Printing Services. Support: info@alaareklam.com", 15, currentY);

      doc.save(`Order-History-${cleanPDFStr(currentUser?.name || 'Customer')}-${new Date().toISOString().slice(0, 10)}.pdf`);

      addToast(
        `📄 تم تحميل سجل كافة الطلبات السابقة بصيغة PDF بنجاح!`,
        `📄 Tüm geçmiş sipariş dökümünüz PDF olarak indirildi!`
      );
    } catch (error) {
      console.error("Order history PDF generation failed:", error);
      addToast(
        `❌ عذراً، تعذر تصدير سجل الطلبات بصيغة PDF.`,
        `❌ Sipariş geçmişi PDF olarak indirilemedi.`
      );
    }
  };

  // Handle confirming and viewing invoice directly in platform
  const handleShareInvoiceWhatsApp = (order: Order) => {
    // 1. Mark order as confirmed in state and localStorage
    const updatedOrders = orders.map(o => {
      if (o.id === order.id) {
        return { ...o, confirmed: true };
      }
      return o;
    });
    setOrders(updatedOrders);
    localStorage.setItem('alaa_orders', JSON.stringify(updatedOrders));

    // Save to Firestore
    updateOrderFieldsInFirestore(order.id, { confirmed: true }).catch(err => console.error("Error saving confirmed order to Firestore:", err));

    // Update active invoice order view so it reflects confirmation immediately
    if (activeInvoiceOrder && activeInvoiceOrder.id === order.id) {
      setActiveInvoiceOrder({ ...activeInvoiceOrder, confirmed: true });
    }
    if (searchedOrder && searchedOrder.id === order.id) {
      setSearchedOrder({ ...searchedOrder, confirmed: true });
    }

    // Notify any listening components
    window.dispatchEvent(new Event('order-placed'));

    const isAr = lang === 'ar';
    addToast(
      isAr ? `✅ تم تأكيد الفاتورة والطلب (${order.id}) بنجاح في المنصة!` : `✅ Sipariş (${order.id}) başarıyla platformda onaylandı!`,
      isAr ? `✅ تم تأكيد الفاتورة والطلب (${order.id}) بنجاح في المنصة!` : `✅ Sipariş (${order.id}) başarıyla platformda onaylandı!`
    );
  };

  // Handle confirming all pending/unconfirmed orders at once directly in platform
  const handleConfirmAllOrders = () => {
    const unconfirmed = myPersonalOrders.filter(o => !o.confirmed);
    if (unconfirmed.length === 0) return;

    // Mark all unconfirmed orders as confirmed in state and localStorage
    const updatedOrders = orders.map(o => {
      const isUnconfirmedMyOrder = unconfirmed.some(un => un.id === o.id);
      if (isUnconfirmedMyOrder) {
        return { ...o, confirmed: true };
      }
      return o;
    });
    setOrders(updatedOrders);
    localStorage.setItem('alaa_orders', JSON.stringify(updatedOrders));

    // Save to Firestore in a bulk-like manner
    unconfirmed.forEach((o) => {
      updateOrderFieldsInFirestore(o.id, { confirmed: true }).catch(err => console.error("Error bulk confirming order in Firestore:", err));
    });

    // If any active invoice is open, update it
    if (activeInvoiceOrder) {
      const isActiveUnconfirmed = unconfirmed.some(un => un.id === activeInvoiceOrder.id);
      if (isActiveUnconfirmed) {
        setActiveInvoiceOrder({ ...activeInvoiceOrder, confirmed: true });
      }
    }
    if (searchedOrder) {
      const isSearchedUnconfirmed = unconfirmed.some(un => un.id === searchedOrder.id);
      if (isSearchedUnconfirmed) {
        setSearchedOrder({ ...searchedOrder, confirmed: true });
      }
    }

    // Notify any listening components
    window.dispatchEvent(new Event('order-placed'));

    const isAr = lang === 'ar';
    addToast(
      isAr ? `✅ تم تأكيد جميع الطلبات المعلقة (${unconfirmed.length}) في المنصة!` : `✅ Tüm askıdaki siparişler platformda onaylandı!`,
      isAr ? `✅ تم تأكيد جميع الطلبات المعلقة (${unconfirmed.length}) في المنصة!` : `✅ Tüm askıdaki siparişler platformda onaylandı!`
    );
  };

  // Quick select order to view in stepper tracking
  const handleSelectOrder = (order: Order) => {
    setSelectedTrackingOrderId(order.id);
    setDashboardTab('tracking');
  };

  // Admin: Update order status
  const handleUpdateStatus = (orderId: string, newStatus: OrderStatus) => {
    const updatedOrders = orders.map(o => {
      if (o.id === orderId) {
        // Trigger simulated notifications
        const stage = STATUS_STAGES.find(s => s.key === newStatus);
        const stageLabelAr = stage ? stage.labelAr : newStatus;
        const stageLabelTr = stage ? stage.labelTr : newStatus;
        
        addToast(
          `🔔 تم تحديث حالة طلبك ${orderId} إلى: [${stageLabelAr}]`,
          `🔔 ${orderId} numaralı sipariş durumunuz güncellendi: [${stageLabelTr}]`
        );

        const updatedOrder = { ...o, status: newStatus };
        // Save update to Firestore
        updateOrderFieldsInFirestore(orderId, { status: newStatus }).catch(err => console.error("Error updating order status in Firestore:", err));

        return updatedOrder;
      }
      return o;
    });

    setOrders(updatedOrders);
    localStorage.setItem('alaa_orders', JSON.stringify(updatedOrders));
    window.dispatchEvent(new Event('order-placed'));

    if (searchedOrder && searchedOrder.id === orderId) {
      setSearchedOrder({ ...searchedOrder, status: newStatus });
    }
  };

  // Admin: Update payment status via authoritative backend API
  const handleUpdatePaymentStatus = async (orderId: string, newPaymentStatus: PaymentStatus) => {
    try {
      const cleanOrderId = orderId.replace('#', '').trim();
      const res = await authFetch(`/api/admin/orders/${cleanOrderId}/payment-status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentStatus: newPaymentStatus })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'فشل تحديث حالة الدفع في السيرفر');
      }

      const payAr = newPaymentStatus === 'paid' ? 'مدفوعة ✅' : newPaymentStatus === 'refunded' ? 'مسترجعة 🔄' : 'قيد الانتظار ⏳';
      const payTr = newPaymentStatus === 'paid' ? 'Ödendi ✅' : newPaymentStatus === 'refunded' ? 'İade Edildi 🔄' : 'Beklemede ⏳';

      addToast(
        `🧾 تحديث الفاتورة ${orderId}: حالة الدفع أصبحت [${payAr}]`,
        `🧾 Fatura güncelleme ${orderId}: Ödeme durumu [${payTr}] olarak değişti`
      );

      const updatedOrders = orders.map(o => (o.id === orderId ? { ...o, paymentStatus: newPaymentStatus } : o));
      setOrders(updatedOrders);
      localStorage.setItem('alaa_orders', JSON.stringify(updatedOrders));
      window.dispatchEvent(new Event('order-placed'));

      if (searchedOrder && searchedOrder.id === orderId) {
        setSearchedOrder({ ...searchedOrder, paymentStatus: newPaymentStatus });
      }
    } catch (err: any) {
      console.error("Error updating payment status via server API:", err);
      addToast(`❌ ${err.message || 'حدث خطأ أثناء التحديث'}`, `❌ Güncelleme hatası`);
    }
  };

  // Admin: Delete order
  const handleDeleteOrder = (orderId: string) => {
    setConfirmModal({
      isOpen: true,
      titleAr: 'حذف الطلب نهائياً',
      titleTr: 'Siparişi Kalıcı Olarak Sil',
      messageAr: `هل أنت متأكد من حذف الطلب رقم ${orderId} نهائياً؟ لا يمكن التراجع عن هذا الإجراء بعد تنفيذه.`,
      messageTr: `${orderId} numaralı siparişi sistemden kalıcı olarak silmek istediğinize emin misiniz? Bu işlem geri alınamaz.`,
      onConfirm: () => {
        const updatedOrders = orders.filter(o => o.id !== orderId);
        setOrders(updatedOrders);
        localStorage.setItem('alaa_orders', JSON.stringify(updatedOrders));
        
        // Delete from Firestore
        deleteOrderFromFirestore(orderId).catch(err => console.error("Error deleting order from Firestore:", err));

        window.dispatchEvent(new Event('order-placed'));
        if (searchedOrder && searchedOrder.id === orderId) {
          setSearchedOrder(null);
        }
        if (activeInvoiceOrder && activeInvoiceOrder.id === orderId) {
          setActiveInvoiceOrder(null);
        }
        addToast(
          `🗑️ تم حذف الطلب ${orderId} بنجاح!`,
          `🗑️ ${orderId} numaralı sipariş başarıyla silindi!`
        );
      }
    });
  };

  // Helpers
  const getStatusIndex = (currentStatus: OrderStatus) => {
    return STATUS_STAGES.findIndex(stage => stage.key === currentStatus);
  };

  const activeIndex = searchedOrder ? getStatusIndex(searchedOrder.status) : 0;

  // Filter admin orders safely
  const filteredAdminOrders = (Array.isArray(orders) ? orders : []).filter(o => {
    if (!o) return false;
    const query = (adminSearchQuery || '').toLowerCase();
    const idStr = String(o.id || '').toLowerCase();
    const nameStr = String(o.customerName || '').toLowerCase();
    const phoneStr = String(o.customerPhone || '');
    const emailStr = String(o.customerEmail || '').toLowerCase();
    return idStr.includes(query) || nameStr.includes(query) || phoneStr.includes(query) || emailStr.includes(query);
  });

  // Get orders belonging strictly to the logged-in user (match userId/uid primarily, fallback for legacy orders)
  const myPersonalOrders = (currentUser && Array.isArray(orders)) ? orders.filter(o => {
    if (!o) return false;
    if ((o.userId && o.userId === currentUser.id) || ((o as any).uid && (o as any).uid === currentUser.id)) return true;
    
    const userEmail = currentUser.email ? currentUser.email.toLowerCase().trim() : '';
    const userPhoneDigits = currentUser.phone ? currentUser.phone.replace(/\D/g, '') : '';
    const userName = currentUser.name ? currentUser.name.toLowerCase().trim() : '';

    const oEmail = o.customerEmail ? o.customerEmail.toLowerCase().trim() : '';
    const oPhoneDigits = o.customerPhone ? o.customerPhone.replace(/\D/g, '') : '';
    const oName = o.customerName ? o.customerName.toLowerCase().trim() : '';

    const matchEmail = Boolean(userEmail && oEmail && oEmail === userEmail);
    const matchPhone = Boolean(
      userPhoneDigits && oPhoneDigits && (
        userPhoneDigits === oPhoneDigits ||
        userPhoneDigits.endsWith(oPhoneDigits) ||
        oPhoneDigits.endsWith(userPhoneDigits)
      )
    );
    const matchName = Boolean(userName && oName && (userName === oName || oName.includes(userName) || userName.includes(oName)));

    return matchEmail || matchPhone || matchName;
  }) : [];

  // Calculate stats for logged in customer
  const totalSpent = myPersonalOrders.reduce((sum, o) => sum + (Number(o?.totalAmount) || 0), 0);
  const activeOrdersCount = myPersonalOrders.filter(o => o && o.status !== 'delivered').length;
  const pendingInvoicesCount = myPersonalOrders.filter(o => o && o.paymentStatus === 'pending').length;

  // Route legacy dashboard tabs to consolidated ones
  useEffect(() => {
    if (dashboardTab === 'transactions') {
      setDashboardTab('orders');
    } else if (dashboardTab === 'saved-cards') {
      setDashboardTab('payments');
    }
  }, [dashboardTab]);

  // Set default active order to track when profile loaded
  useEffect(() => {
    if (currentUser && myPersonalOrders.length > 0 && !searchedOrder) {
      setSearchedOrder(myPersonalOrders[0]);
    }
  }, [currentUser, orders, searchedOrder]);

  const getStatusBadge = (status: OrderStatus | string) => {
    const stage = getCustomerStage(status);
    return (
      <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${stage.color} inline-flex items-center gap-1.5 whitespace-nowrap`}>
        <i className={`fas ${stage.icon} text-[10px]`}></i>
        <span>{lang === 'ar' ? stage.labelAr : stage.labelTr}</span>
      </span>
    );
  };

  const getPaymentStatusBadge = (payStatus: PaymentStatus) => {
    if (payStatus === 'paid') {
      return (
        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold border bg-emerald-50 text-emerald-700 border-emerald-200 inline-flex items-center gap-1">
          <i className="fas fa-check-circle text-[10px]"></i>
          <span>{lang === 'ar' ? 'مدفوعة ✅' : 'Ödendi ✅'}</span>
        </span>
      );
    }
    return (
      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold border bg-amber-50 text-amber-700 border-amber-200 inline-flex items-center gap-1">
        <i className="fas fa-hourglass-half text-[10px] animate-spin"></i>
        <span>{lang === 'ar' ? 'بانتظار الدفع ⏳' : 'Ödeme Bekliyor ⏳'}</span>
      </span>
    );
  };

  const handleClearAllOrders = async () => {
    if (window.confirm(lang === 'ar' ? 'هل أنت متأكد من تفريغ وحذف كافة الطلبات للبدء من جديد؟' : 'Tüm siparişleri silmek istediğinizden emin misiniz?')) {
      setOrders([]);
      localStorage.removeItem('alaa_orders');
      try {
        const allOrd = await getOrdersFromFirestore();
        for (const ord of allOrd) {
          if (ord.id) {
            await deleteOrderFromFirestore(ord.id).catch(err => console.error(err));
          }
        }
      } catch (e) {
        console.error("Error deleting firestore orders:", e);
      }
      addToast(
        lang === 'ar' ? 'تم تفريغ وحذف كافة الطلبات بنجاح 🗑️' : 'Tüm siparişler silindi 🗑️',
        'Success'
      );
    }
  };

  const getConfirmationStatusBadge = (confirmed?: boolean) => {
    return (
      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold border bg-emerald-50 text-emerald-700 border-emerald-200 inline-flex items-center gap-1">
        <i className="fas fa-check-circle text-[10px]"></i>
        <span>{lang === 'ar' ? 'طلب مؤكد 🟢' : 'Sipariş Onaylandı 🟢'}</span>
      </span>
    );
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-2.5 sm:px-4 md:px-6 pt-2 md:pt-4 pb-2 md:pb-6 font-sans relative text-start profile-page-container">
      
      {profileError && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[9999] bg-rose-950/95 text-white text-xs font-black px-5 py-3.5 rounded-2xl shadow-2xl flex items-center gap-2.5 border border-rose-500/30 backdrop-blur-md animate-slide-up w-full max-w-xs ring-4 ring-rose-500/10">
          <i className="fas fa-exclamation-circle text-rose-400 text-sm animate-pulse shrink-0"></i>
          <span className="flex-1">{profileError}</span>
        </div>
      )}

      {/* Toast Notification Container */}
      <div className="fixed bottom-5 left-5 z-[5000] space-y-2 max-w-sm pointer-events-none">
        {notifications.map(t => (
          <div key={t.id} className="bg-slate-900 text-white rounded-2xl p-4 shadow-2xl border border-slate-700 flex gap-3 items-start animate-slide-in-right pointer-events-auto">
            <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
              <i className="fas fa-bell"></i>
            </div>
            <div>
              <p className="text-xs font-black leading-relaxed">{lang === 'ar' ? t.textAr : t.textTr}</p>
              <span className="text-[11px] text-slate-400 mt-0.5 block font-mono">{lang === 'ar' ? 'نظام الإشعارات الفوري' : 'Canlı Bildirim Sistemi'}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Main Header Controls (Admin Mode Switcher Only if in Admin Mode) */}
      {isAdminMode && (
        <div className="flex justify-end items-center gap-4 mb-6 border-b border-slate-50 pb-4">
          <button 
            onClick={() => setIsAdminMode(false)}
            className="px-4 py-2.5 rounded-xl text-xs font-black transition-all bg-slate-900 text-white border border-slate-900 flex items-center gap-2 cursor-pointer"
          >
            <i className="fas fa-arrow-right text-emerald-400"></i>
            <span>{lang === 'ar' ? 'لوحة الحساب' : 'Hesabım'}</span>
          </button>
        </div>
      )}

      {/* Main Content Layout */}
      {isAdminMode ? (
        <div className="space-y-6 animate-fade-in">
          
          <div className="bg-gradient-to-br from-slate-900 to-slate-950 text-white p-5 rounded-3xl shadow-xl flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border border-slate-800">
            <div>
              <h2 className="font-black text-lg flex items-center gap-2 text-orange-400">
                <i className="fas fa-laptop-code"></i>
                {lang === 'ar' ? 'لوحة التحكم بالمبيعات والفواتير (محاكاة التاجر)' : 'Satış ve Fatura Yönetim Paneli (Yönetici)'}
              </h2>
              <p className="text-slate-400 text-xs mt-1 leading-normal max-w-xl">
                {lang === 'ar' 
                  ? 'بصفتك مديراً للمتجر، يمكنك هنا محاكاة دورة حياة أي طلب وفاتورته. قم بتحديث حالة الطباعة أو حالة الدفع لتظهر فوراً في لوحة العميل، أو أرسل تنبيهاً مباشراً عبر واتساب.'
                  : 'Yönetici panelinden siparişlerin baskı ve faturaların ödeme durumlarını güncelleyebilirsiniz. Güncellemeler anında müşteri paneline yansır.'}
              </p>
            </div>
            
            <div className="flex flex-wrap gap-2 shrink-0">
              <button 
                onClick={() => {
                  window.dispatchEvent(new Event('order-placed'));
                  addToast(
                    lang === 'ar' ? '🔄 تم تحديث قائمة الطلبات الحقيقية' : '🔄 Gerçek sipariş listesi güncellendi',
                    ''
                  );
                }}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold px-4 py-2.5 rounded-xl border border-slate-700/60 transition flex items-center gap-1.5 cursor-pointer"
              >
                <i className="fas fa-sync-alt"></i>
                {lang === 'ar' ? 'تحديث الطلبات' : 'Siparişleri Yenile'}
              </button>
            </div>
          </div>

          {/* Orders & Invoices Master Table */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200/60 flex flex-col sm:flex-row gap-3 items-center justify-between">
              <div className="relative w-full sm:max-w-xs">
                <input 
                  type="text" 
                  value={adminSearchQuery}
                  onChange={(e) => setAdminSearchQuery(e.target.value)}
                  placeholder={lang === 'ar' ? 'ابحث باسم الزبون، الهاتف، البريد أو رقم الطلب...' : 'Müşteri, e-posta, tel veya sipariş no ile ara...'}
                  className="w-full bg-white text-xs rounded-xl border border-slate-200 p-2.5 ps-8 focus:border-blue-600 focus:ring-1 focus:ring-blue-600 outline-none transition"
                />
                <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
              </div>
              <span className="text-xs font-bold text-slate-400">
                {lang === 'ar' ? `إجمالي الفواتير والطلبات: ${filteredAdminOrders.length}` : `Toplam Fatura & Sipariş: ${filteredAdminOrders.length}`}
              </span>
            </div>

            {filteredAdminOrders.length === 0 ? (
              <div className="p-12 text-center text-slate-400">
                <i className="fas fa-folder-open text-5xl mb-3 opacity-30"></i>
                <p className="text-sm font-medium">{lang === 'ar' ? 'لا توجد نتائج تطابق معايير البحث.' : 'Arama kriterlerine uygun fatura bulunamadı.'}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-slate-600 text-[10px] font-black uppercase tracking-wider border-b border-slate-200 text-start">
                      <th className="p-4 text-start">{lang === 'ar' ? 'الفاتورة وتاريخها' : 'Fatura ID & Tarih'}</th>
                      <th className="p-4 text-start">{lang === 'ar' ? 'رقم الطلب' : 'Sipariş No'}</th>
                      <th className="p-4 text-start">{lang === 'ar' ? 'بيانات الزبون' : 'Müşteri Bilgileri'}</th>
                      <th className="p-4 text-start">{lang === 'ar' ? 'تفاصيل المطبوعات' : 'Detaylar & Ürünler'}</th>
                      <th className="p-4 text-start">{lang === 'ar' ? 'إجمالي الحساب' : 'Tutar'}</th>
                      <th className="p-4 text-start">{lang === 'ar' ? 'حالة السداد' : 'Ödeme'}</th>
                      <th className="p-4 text-start">{lang === 'ar' ? 'حالة الإنتاج والتسليم' : 'Baskı/Teslimat'}</th>
                      <th className="p-4 text-center">{lang === 'ar' ? 'إجراءات وتنبيهات' : 'İşlemler & Bildirim'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAdminOrders.map((order) => (
                      <tr key={order.id} className="hover:bg-slate-50/70 transition-colors">
                        {/* Invoice & Date */}
                        <td className="p-4 font-mono">
                          <div className="font-black text-slate-900">{order.invoiceId || `INV-${String(order.id || '').replace(/[^\d]/g, '')}`}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">{order.date}</div>
                        </td>

                        {/* Order ID */}
                        <td className="p-4 font-mono font-bold text-slate-800">
                          {order.id}
                        </td>

                        {/* Customer Info */}
                        <td className="p-4">
                          <div className="font-bold text-slate-800">{order.customerName}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5 font-mono">{order.customerPhone}</div>
                          <div className="text-[10px] text-blue-600/70 truncate max-w-[130px] font-mono">{order.customerEmail || 'guest@example.com'}</div>
                        </td>

                        {/* Items list */}
                        <td className="p-4 max-w-xs">
                          <div className="space-y-1">
                            {order.items?.map((item, idx) => (
                              <div key={idx} className="flex items-center gap-1.5 text-[10px] text-slate-600">
                                <span className="bg-slate-100 text-slate-600 font-bold px-1 rounded text-[11px]">x{item.quantity}</span>
                                <span className="truncate">{item.productName}</span>
                              </div>
                            ))}
                          </div>
                        </td>

                        {/* Total Tutar */}
                        <td className="p-4 font-mono font-black text-slate-900 text-xs">
                          <span dir="ltr" className="inline-block">{order.totalAmount} TL</span>
                        </td>

                        {/* Payment status switcher */}
                        <td className="p-4">
                          <select
                            value={order.paymentStatus || 'pending'}
                            onChange={(e) => handleUpdatePaymentStatus(order.id, e.target.value as PaymentStatus)}
                            className={`p-1.5 rounded-lg text-[10px] font-black border transition outline-none cursor-pointer ${
                              order.paymentStatus === 'paid'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            <option value="pending">{lang === 'ar' ? 'قيد الانتظار ⏳' : 'Ödeme Bekliyor'}</option>
                            <option value="paid">{lang === 'ar' ? 'مدفوعة ✅' : 'Ödendi'}</option>
                          </select>
                        </td>

                        {/* Production status switcher */}
                        <td className="p-4">
                          <select
                            value={order.status}
                            onChange={(e) => handleUpdateStatus(order.id, e.target.value as OrderStatus)}
                            className="bg-white border border-slate-200 text-[10px] font-bold rounded-lg p-1.5 outline-none focus:border-blue-500 transition shadow-sm w-full"
                          >
                            {STATUS_STAGES.map((stage) => (
                              <option key={stage.key} value={stage.key}>
                                {lang === 'ar' ? stage.labelAr : stage.labelTr}
                              </option>
                            ))}
                          </select>
                        </td>

                        {/* Action buttons */}
                        <td className="p-4 text-center">
                          <div className="flex justify-center gap-1">
                            {/* Manual Admin Confirm */}
                            {!order.confirmed && (
                              <button
                                onClick={() => {
                                  const updatedOrders = orders.map(o => o.id === order.id ? { ...o, confirmed: true } : o);
                                  setOrders(updatedOrders);
                                  localStorage.setItem('alaa_orders', JSON.stringify(updatedOrders));
                                  window.dispatchEvent(new Event('order-placed'));
                                  addToast(
                                    `🟢 تم تأكيد الطلب ${order.id} يدوياً بنجاح!`,
                                    `🟢 ${order.id} nolu sipariş yönetim panelinden onaylandı!`
                                  );
                                }}
                                title={lang === 'ar' ? 'تأكيد الطلب يدوياً' : 'Siparişi El ile Onayla'}
                                className="bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-600 p-2 rounded-lg border border-emerald-100 transition animate-pulse"
                              >
                                <i className="fas fa-check"></i>
                              </button>
                            )}

                            {/* View printable Invoice */}
                            <button
                              onClick={() => setActiveInvoiceOrder(order)}
                              title={lang === 'ar' ? 'عرض الفاتورة / طباعة' : 'Faturayı Görüntüle / Yazdır'}
                              className="bg-blue-50 hover:bg-blue-600 hover:text-white text-blue-600 p-2 rounded-lg border border-blue-100 transition"
                            >
                              <i className="fas fa-file-invoice"></i>
                            </button>

                            {/* Platform Alert trigger */}
                            <button
                              type="button"
                              onClick={() => {
                                const msg = lang === 'ar'
                                  ? `أهلاً ${order.customerName}، تم تحديث حالة الطلب رقم ${order.id}. حالة السداد: [${order.paymentStatus === 'paid' ? 'تم الدفع ✅' : 'بانتظار الدفع ⏳'}].`
                                  : `Merhaba ${order.customerName}, ${order.id} numaralı siparişinizin durumu güncellendi.`;
                                navigator.clipboard.writeText(msg);
                                addToast(
                                  lang === 'ar' ? '📋 تم نسخ نص التنبيه للمنصة!' : '📋 Bildirim metni kopyalandı!',
                                  lang === 'ar' ? '📋 تم نسخ نص التنبيه للمنصة!' : '📋 Bildirim metni kopyalandı!'
                                );
                              }}
                              title={lang === 'ar' ? 'نسخ تنبيه تحديث الطلب للمنصة' : 'Sipariş Bildirimi Kopyala'}
                              className="bg-amber-50 hover:bg-amber-500 hover:text-white text-amber-600 p-2 rounded-lg border border-amber-100 transition"
                            >
                              <i className="fas fa-bell"></i>
                            </button>

                            {/* Delete order */}
                            <button
                              onClick={() => handleDeleteOrder(order.id)}
                              title={lang === 'ar' ? 'حذف الطلب نهائياً' : 'Siparişi Sil'}
                              className="bg-red-50 hover:bg-red-600 hover:text-white text-red-600 p-2 rounded-lg border border-red-100 transition"
                            >
                              <i className="fas fa-trash-alt"></i>
                            </button>
                          </div>
                        </td>

                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

        </div>
      ) : (
        <div className="space-y-4 animate-fade-in pt-0">
          
          {!currentUser ? (
            <div className="pt-2 pb-8 max-w-2xl mx-auto space-y-4 animate-fade-in">
              {/* Header section */}
              <div className="text-center">
                <h2 className="text-3xl font-black text-slate-900 tracking-tight">
                  {authTab === 'login' && (lang === 'ar' ? 'تسجيل الدخول' : 'Giriş Yap')}
                  {authTab === 'signup' && (lang === 'ar' ? 'إنشاء حساب جديد' : 'Hesap Oluştur')}
                  {authTab === 'forgot' && (lang === 'ar' ? 'استرجاع كلمة المرور' : 'Şifremi Unuttum')}
                </h2>
              </div>

              {/* Centered White Card Container */}
              <div className="bg-white rounded-3xl border border-slate-200/95 shadow-sm p-8 md:p-10 space-y-6">
                
                {/* Auth Feedback Alerts */}
                {authError && (
                  <div className="p-3.5 bg-red-50 border border-red-100 rounded-xl text-red-600 text-xs leading-relaxed">
                    <i className="fas fa-exclamation-circle ms-1.5 font-bold"></i>
                    {authError}
                  </div>
                )}
                {authSuccess && (
                  <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-950 text-xs leading-relaxed font-bold shadow-sm space-y-3 animate-fade-in">
                    <div className="flex items-center gap-2 text-emerald-700 font-black text-sm">
                      <i className="fas fa-check-circle text-base"></i>
                      <span>{lang === 'ar' ? 'العملية تمت بنجاح! 🎉' : 'İşlem Başarıyla Tamamlandı! 🎉'}</span>
                    </div>
                    <p className="text-slate-700 text-xs font-normal">
                      {authSuccess}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        id="inline-auth-go-home-btn"
                        onClick={() => setPage('home')}
                        className="bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-xs px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <i className="fas fa-home text-xs"></i>
                        <span>{lang === 'ar' ? 'الانتقال للرئيسية' : 'Ana Sayfaya Git'}</span>
                      </button>
                      <button
                        type="button"
                        id="inline-auth-continue-shopping-btn"
                        onClick={() => setPage('shop')}
                        className="bg-orange-500 hover:bg-orange-600 active:scale-95 text-white font-black text-xs px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <i className="fas fa-shopping-bag text-xs"></i>
                        <span>{lang === 'ar' ? 'استكمال التسوق' : 'Alışverişe Devam Et'}</span>
                      </button>
                      {authTab === 'forgot' && (
                        <button
                          type="button"
                          onClick={() => {
                            setAuthTab('login');
                            setAuthSuccess('');
                            setAuthError('');
                          }}
                          className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs px-3 py-2 rounded-xl transition cursor-pointer"
                        >
                          {lang === 'ar' ? 'العودة لتسجيل الدخول' : 'Girişe Dön'}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* 1. LOGIN FORM */}
                {authTab === 'login' && (
                  <form onSubmit={handleLogin} className="space-y-5">
                    <div>
                      <label className="block text-slate-700 font-bold mb-1.5 text-xs md:text-sm text-start">
                        {lang === 'ar' ? 'البريد الإلكتروني' : 'E-posta Adresi'}
                      </label>
                      <input
                        type="text"
                        required
                        dir="ltr"
                        placeholder={lang === 'ar' ? 'البريد الإلكتروني' : 'E-posta Adresi'}
                        value={loginIdentifier}
                        onChange={(e) => setLoginIdentifier(e.target.value)}
                        className={`w-full bg-white text-xs md:text-sm rounded-lg border border-slate-200 p-3 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition text-left ${lang === 'ar' ? 'placeholder:text-start' : 'placeholder:text-left'}`}
                      />
                    </div>

                    <div>
                      <label className="block text-slate-700 font-bold mb-1.5 text-xs md:text-sm text-start">
                        {lang === 'ar' ? 'كلمة المرور' : 'Şifre'}
                      </label>
                      <input
                        type="password"
                        required
                        dir="ltr"
                        placeholder={lang === 'ar' ? 'كلمة المرور' : 'Şifre'}
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        className={`w-full bg-white text-xs md:text-sm rounded-lg border border-slate-200 p-3 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition text-left ${lang === 'ar' ? 'placeholder:text-start' : 'placeholder:text-left'}`}
                      />
                    </div>

                    {/* Forgot Password Link on the bottom-left */}
                    <div className="flex justify-start">
                      <button
                        type="button"
                        onClick={() => { setAuthTab('forgot'); setAuthError(''); setAuthSuccess(''); }}
                        className="text-xs text-slate-500 hover:text-orange-500 hover:underline transition font-bold"
                      >
                        {lang === 'ar' ? 'نسيت كلمة المرور' : 'Şifremi Unuttum'}
                      </button>
                    </div>

                    {/* Solid Single Focal Submit Button (Highly Prominent) */}
                    <div className="pt-2">
                      <button
                        type="submit"
                        disabled={isAuthLoading}
                        className="w-full bg-slate-900 hover:bg-slate-900 text-white font-extrabold py-3.5 px-6 rounded-xl transition text-center text-xs md:text-sm shadow-md hover:shadow-lg active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {isAuthLoading ? (
                          <>
                            <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                            </svg>
                            <span>{lang === 'ar' ? 'جاري التحميل...' : 'Yükleniyor...'}</span>
                          </>
                        ) : (
                          lang === 'ar' ? 'تسجيل الدخول' : 'Giriş Yap'
                        )}
                      </button>
                    </div>

                    {/* Secondary Subtle Call-To-Action to Create Account (Zero Button-Confusion) */}
                    <div className="text-center pt-2 pb-1 bg-slate-50/50 rounded-2xl border border-slate-100 p-3">
                      <span className="text-xs text-slate-500 font-medium">
                        {lang === 'ar' ? 'ليس لديك حساب بعد؟ ' : 'Henüz hesabınız yok mu? '}
                      </span>
                      <button
                        type="button"
                        onClick={() => { setAuthTab('signup'); setAuthError(''); setAuthSuccess(''); }}
                        className="text-xs text-emerald-600 hover:text-emerald-700 font-black hover:underline transition cursor-pointer"
                      >
                        {lang === 'ar' ? 'إنشاء حساب جديد (سجل الآن) 💡' : 'Yeni Hesap Oluştur 💡'}
                      </button>
                    </div>

                    {/* Divider */}
                    <div className="relative flex py-1 items-center">
                      <div className="flex-grow border-t border-slate-200"></div>
                      <span className="flex-shrink mx-4 text-slate-400 text-[11px] font-bold uppercase">{lang === 'ar' ? 'أو سجل عبر' : 'Veya ile giriş yap'}</span>
                      <div className="flex-grow border-t border-slate-200"></div>
                    </div>

                    {/* Google Login Button */}
                    <button
                      type="button"
                      disabled={isAuthLoading}
                      onClick={handleGoogleSignIn}
                      className="w-full bg-white hover:bg-slate-50 text-slate-700 font-bold py-3.5 px-4 rounded-xl border border-slate-200 hover:border-slate-300 transition text-center text-xs md:text-sm shadow-xs flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none">
                        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05"/>
                        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335"/>
                      </svg>
                      <span>{lang === 'ar' ? 'الدخول بواسطة Google' : lang === 'en' ? 'Sign in with Google' : 'Google ile Giriş Yap'}</span>
                    </button>
                  </form>
                )}

                {/* 2. SIGNUP FORM */}
                {authTab === 'signup' && (
                  <form onSubmit={handleSignup} className="space-y-4">
                    <div>
                      <label className="block text-slate-700 font-bold mb-1.5 text-xs md:text-sm text-start">
                        {lang === 'ar' ? 'الاسم بالكامل' : 'Adı Soyadı'}
                      </label>
                      <input
                        type="text"
                        required
                        placeholder=""
                        value={signupName}
                        onChange={(e) => setSignupName(e.target.value)}
                        className="w-full bg-white text-xs md:text-sm rounded-lg border border-slate-200 p-3 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-700 font-bold mb-1.5 text-xs md:text-sm text-start">
                        {lang === 'ar' ? 'رقم الهاتف (للتواصل)' : 'Telefon Numarası'}
                      </label>
                      <InternationalPhoneInput
                        value={signupPhone}
                        onChange={setSignupPhone}
                        lang={lang}
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-slate-700 font-bold mb-1.5 text-xs md:text-sm text-start">
                        {lang === 'ar' ? 'البريد الإلكتروني' : 'E-posta Adresi'}
                      </label>
                      <input
                        type="email"
                        required
                        dir="ltr"
                        placeholder=""
                        value={signupEmail}
                        onChange={(e) => setSignupEmail(e.target.value)}
                        className="w-full bg-white text-xs md:text-sm rounded-lg border border-slate-200 p-3 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition text-left placeholder:text-left"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-700 font-bold mb-1.5 text-xs md:text-sm text-start">
                        {lang === 'ar' ? 'إنشاء كلمة المرور' : 'Yeni Şifre'}
                      </label>
                      <input
                        type="password"
                        required
                        dir="ltr"
                        minLength={6}
                        placeholder="••••••••"
                        value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        className="w-full bg-white text-xs md:text-sm rounded-lg border border-slate-200 p-3 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition text-left placeholder:text-left"
                      />
                    </div>

                    {/* Solid Single Focal Submit Button (Highly Prominent) */}
                    <div className="pt-2">
                      <button
                        type="submit"
                        disabled={isAuthLoading}
                        className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold py-3.5 px-6 rounded-xl transition text-center text-xs md:text-sm shadow-md hover:shadow-lg active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {isAuthLoading ? (
                          <>
                            <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                            </svg>
                            <span>{lang === 'ar' ? 'جاري التسجيل...' : 'Kaydediliyor...'}</span>
                          </>
                        ) : (
                          lang === 'ar' ? 'سجل الحساب' : 'Kayıt Ol'
                        )}
                      </button>
                    </div>

                    {/* Secondary Subtle Call-To-Action to Log In instead */}
                    <div className="text-center pt-2 pb-1 bg-slate-50/50 rounded-2xl border border-slate-100 p-3">
                      <span className="text-xs text-slate-500 font-medium">
                        {lang === 'ar' ? 'لديك حساب بالفعل؟ ' : 'Zaten hesabınız var mı? '}
                      </span>
                      <button
                        type="button"
                        onClick={() => { setAuthTab('login'); setAuthError(''); setAuthSuccess(''); }}
                        className="text-xs text-slate-900 hover:text-slate-900 font-black hover:underline transition cursor-pointer"
                      >
                        {lang === 'ar' ? 'تسجيل الدخول الآن 🔑' : 'Giriş Yap 🔑'}
                      </button>
                    </div>
                  </form>
                )}

                {/* 3. FORGOT PASSWORD */}
                {authTab === 'forgot' && (
                  <form onSubmit={handleForgotPassword} className="space-y-4">
                    <div>
                      <label className="block text-slate-700 font-bold mb-1.5 text-xs md:text-sm text-start">
                        {lang === 'ar' ? 'البريد الإلكتروني أو رقم الهاتف' : 'E-posta veya Telefon'}
                      </label>
                      <input
                        type="text"
                        required
                        dir="ltr"
                        placeholder="your.email@example.com"
                        value={forgotIdentifier}
                        onChange={(e) => setForgotIdentifier(e.target.value)}
                        className="w-full bg-white text-xs md:text-sm rounded-lg border border-slate-200 p-3 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition text-left placeholder:text-left"
                      />
                    </div>

                    <p className="text-[10px] text-slate-400 leading-normal text-start">
                      {lang === 'ar'
                        ? 'سنقوم بإرسال رابط فوري مخصص لإعادة تعيين كلمة مرورك عبر البريد أو الهاتف.'
                        : 'Şifrenizi sıfırlamanız için kayıtlı e-posta adresinize veya telefonunuza sıfırlama bağlantısı göndereceğiz.'}
                    </p>

                    <div className="flex flex-row gap-4 pt-4">
                      <button
                        type="button"
                        onClick={() => { setAuthTab('login'); setAuthError(''); setAuthSuccess(''); }}
                        className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold py-3 px-6 rounded-lg transition text-center text-xs md:text-sm"
                      >
                        {lang === 'ar' ? 'تراجع' : 'Vazgeç'}
                      </button>

                      <button
                        type="submit"
                        className="flex-1 bg-slate-900 hover:bg-slate-900 text-white font-bold py-3 px-6 rounded-lg transition text-center text-xs md:text-sm"
                      >
                        {lang === 'ar' ? 'استعادة كلمة المرور' : 'Şifreyi Sıfırla'}
                      </button>
                    </div>
                  </form>
                )}

              </div>



            </div>

            ) : (
            <div className="animate-fade-in max-w-7xl mx-auto w-full pt-0">

              {/* ==================== MOBILE VIEW (ONLY WHEN IN MENU OR ACCOUNT-SETTINGS) ==================== */}
              {(mobileActiveView === 'menu' || mobileActiveView === 'account-settings') && (
              <div className="block md:hidden space-y-2.5 font-sans text-start">

                {/* 3. MAIN PROFILE MENU */}
                {mobileActiveView === 'menu' && (
                  <div className="space-y-2.5">

                    {/* A. Language & Currency Switcher Grid (Side-by-Side 2-Column Tiles) */}
                    <div className="grid grid-cols-2 gap-2">
                      {/* 1. Language Switcher Tile */}
                      <div 
                        className="bg-white hover:bg-slate-50/80 border border-slate-200/90 rounded-2xl p-2.5 flex items-center justify-between gap-1.5 transition cursor-pointer shadow-2xs active:scale-[0.98] group min-w-0"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <div className="w-7 h-7 rounded-xl bg-orange-50 border border-orange-100 text-orange-600 flex items-center justify-center text-xs font-black shrink-0">
                            <i className="fas fa-language text-xs"></i>
                          </div>
                          <span className="text-[11px] font-extrabold text-slate-800 truncate">
                            {lang === 'ar' ? 'اللغة' : lang === 'en' ? 'Language' : 'Dil'}
                          </span>
                        </div>
                        <div className="bg-slate-100 hover:bg-slate-200/70 border border-slate-200/80 rounded-xl px-2 py-1 flex items-center shrink-0">
                          <select
                            value={lang}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              const newLang = e.target.value as Lang;
                              if (setLang) setLang(newLang);
                              localStorage.setItem('alaa_lang', newLang);
                              applyPageTranslation(newLang);
                            }}
                            className="bg-transparent border-none text-[11px] font-black text-slate-800 focus:outline-none cursor-pointer p-0"
                          >
                            <option value="ar">العربية (AR)</option>
                            <option value="en">English (EN)</option>
                            <option value="tr">Türkçe (TR)</option>
                          </select>
                        </div>
                      </div>

                      {/* 2. Currency Switcher Tile */}
                      <div 
                        onClick={() => {
                          const available = (['TRY', 'USD', 'EUR', 'SYP'] as const).filter(c => c === 'TRY' || Boolean(visibleCurrencies?.[c]));
                          const idx = available.indexOf(currency);
                          const nextCurr = available[(idx + 1) % available.length] || 'TRY';
                          setCurrency(nextCurr);
                          localStorage.setItem('alaa_currency', nextCurr);
                        }}
                        className="bg-white hover:bg-slate-50/80 border border-slate-200/90 rounded-2xl p-2.5 flex items-center justify-between gap-1.5 transition cursor-pointer shadow-2xs active:scale-[0.98] group min-w-0"
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <div className="w-7 h-7 rounded-xl bg-amber-50 border border-amber-100 text-amber-600 flex items-center justify-center text-xs font-black shrink-0">
                            <i className="fas fa-coins text-xs"></i>
                          </div>
                          <span className="text-[11px] font-extrabold text-slate-800 truncate">
                            {lang === 'ar' ? 'العملة' : 'Birim'}
                          </span>
                        </div>
                        <div className="bg-slate-100 hover:bg-slate-200/70 border border-slate-200/80 rounded-xl px-2 py-1 flex items-center shrink-0">
                          <select
                            value={currency}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              setCurrency(e.target.value as any);
                              localStorage.setItem('alaa_currency', e.target.value);
                            }}
                            className="bg-transparent border-none text-[11px] font-black text-slate-800 focus:outline-none cursor-pointer p-0"
                          >
                            <option value="TRY">₺ TRY</option>
                            {visibleCurrencies?.USD && <option value="USD">$ USD</option>}
                            {visibleCurrencies?.EUR && <option value="EUR">€ EUR</option>}
                            {visibleCurrencies?.SYP && <option value="SYP">ل.س SYP</option>}
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* B. Top 4 Quick Feature Cards Grid (4 Columns) */}
                    <div className="grid grid-cols-4 gap-1.5 bg-white rounded-2xl p-2.5 border border-slate-200/90 shadow-2xs">
                      {/* 1. أسئلتي */}
                      <button
                        type="button"
                        onClick={() => navigateToTab('support')}
                        className="flex flex-col items-center justify-center py-1.5 px-1 rounded-xl hover:bg-slate-50 transition cursor-pointer text-center group"
                      >
                        <div className="w-9 h-9 rounded-xl bg-orange-50 border border-orange-100/80 text-orange-600 flex items-center justify-center text-sm mb-1 group-hover:scale-105 transition">
                          <i className="far fa-envelope"></i>
                        </div>
                        <span className="text-[10px] font-extrabold text-slate-800 leading-snug truncate max-w-full">
                          {lang === 'ar' ? 'أسئلتي' : 'Sorularım'}
                        </span>
                      </button>

                      {/* 2. مساعد Alâ */}
                      <button
                        type="button"
                        onClick={() => navigateToTab('ai-chat')}
                        className="flex flex-col items-center justify-center py-1.5 px-1 rounded-xl hover:bg-slate-50 transition cursor-pointer text-center group"
                      >
                        <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-100/80 text-amber-600 flex items-center justify-center text-sm mb-1 group-hover:scale-105 transition">
                          <i className="fas fa-robot"></i>
                        </div>
                        <span className="text-[10px] font-extrabold text-slate-800 leading-snug truncate max-w-full">
                          {lang === 'ar' ? 'مساعد علاء' : 'Asistan'}
                        </span>
                      </button>

                      {/* 3. كوبوناتي أو لوحة الإدارة للمدير */}
                      {isManagerOrAdmin ? (
                        <button
                          type="button"
                          onClick={() => setPage('admin')}
                          className="flex flex-col items-center justify-center py-1.5 px-1 rounded-xl hover:bg-amber-50 transition cursor-pointer text-center group"
                        >
                          <div className="w-9 h-9 rounded-xl bg-amber-100/90 border border-amber-200/80 text-amber-700 flex items-center justify-center text-sm mb-1 group-hover:scale-105 transition">
                            <i className="fas fa-crown text-amber-600"></i>
                          </div>
                          <span className="text-[10px] font-extrabold text-amber-900 leading-snug truncate max-w-full">
                            {lang === 'ar' ? 'لوحة الإدارة' : 'Yönetim'}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => navigateToTab('coupons')}
                          className="flex flex-col items-center justify-center py-1.5 px-1 rounded-xl hover:bg-slate-50 transition cursor-pointer text-center group"
                        >
                          <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-100/80 text-rose-600 flex items-center justify-center text-sm mb-1 group-hover:scale-105 transition">
                            <i className="fas fa-ticket-alt"></i>
                          </div>
                          <span className="text-[10px] font-extrabold text-slate-800 leading-snug truncate max-w-full">
                            {lang === 'ar' ? 'كوبوناتي' : 'Kuponlarım'}
                          </span>
                        </button>
                      )}

                      {/* 4. مستشار المبيعات */}
                      <button
                        type="button"
                        onClick={() => {
                          setIsSalesConsultantOpen(true);
                          navigateToTab('sales-consultant');
                        }}
                        className="flex flex-col items-center justify-center py-1.5 px-1 rounded-xl hover:bg-slate-50 transition cursor-pointer text-center group"
                      >
                        <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-100/80 text-emerald-600 flex items-center justify-center text-sm mb-1 group-hover:scale-105 transition relative">
                          <i className="fas fa-headset"></i>
                          <span className="absolute -top-0.5 -right-0.5 bg-emerald-500 w-2 h-2 rounded-full ring-2 ring-white animate-pulse"></span>
                        </div>
                        <span className="text-[10px] font-extrabold text-slate-800 leading-snug truncate max-w-full">
                          {lang === 'ar' ? 'مستشار المبيعات' : 'Danışman'}
                        </span>
                      </button>
                    </div>

                    {/* C. Middle 2-Column Action Tiles */}
                    <div className="grid grid-cols-2 gap-2">
                      {/* 1. طلبياتي (الكل) */}
                      <button
                        type="button"
                        onClick={() => {
                          setOrderStatusTab('all');
                          navigateToTab('orders');
                        }}
                        className="bg-white hover:bg-slate-50 border border-slate-200/90 rounded-2xl p-2.5 flex items-center justify-between transition cursor-pointer shadow-2xs group"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-xl bg-orange-50 border border-orange-100 text-orange-600 flex items-center justify-center text-xs font-black relative shrink-0">
                            <i className="fas fa-box"></i>
                            {myPersonalOrders.length > 0 && (
                              <span className="absolute -top-1 -right-1 bg-orange-600 text-white text-[10px] font-black w-4 h-4 rounded-full flex items-center justify-center font-mono ring-2 ring-white">
                                {myPersonalOrders.length}
                              </span>
                            )}
                          </div>
                          <span className="font-extrabold text-xs text-slate-800 truncate">
                            {lang === 'ar' ? 'جميع الطلبات' : 'Tüm Siparişler'}
                          </span>
                        </div>
                        <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-400 group-hover:text-orange-600 transition`}></i>
                      </button>

                      {/* 2. قيد التجهيز */}
                      <button
                        type="button"
                        onClick={() => {
                          setOrderStatusTab('processing');
                          navigateToTab('orders');
                        }}
                        className="bg-white hover:bg-slate-50 border border-slate-200/90 rounded-2xl p-2.5 flex items-center justify-between transition cursor-pointer shadow-2xs group"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-100 text-amber-600 flex items-center justify-center text-xs font-black relative shrink-0">
                            <i className="fas fa-cogs"></i>
                            {myPersonalOrders.filter(o => getCustomerStageIndex(o.status) === 0 && o.status !== 'cancelled').length > 0 && (
                              <span className="absolute -top-1 -right-1 bg-amber-600 text-white text-[10px] font-black w-4 h-4 rounded-full flex items-center justify-center font-mono ring-2 ring-white">
                                {myPersonalOrders.filter(o => getCustomerStageIndex(o.status) === 0 && o.status !== 'cancelled').length}
                              </span>
                            )}
                          </div>
                          <span className="font-extrabold text-xs text-slate-800 truncate">
                            {lang === 'ar' ? 'قيد التجهيز' : 'Hazırlanıyor'}
                          </span>
                        </div>
                        <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-400 group-hover:text-amber-600 transition`}></i>
                      </button>

                      {/* 3. قيد الشحن */}
                      <button
                        type="button"
                        onClick={() => {
                          setOrderStatusTab('shipped');
                          navigateToTab('orders');
                        }}
                        className="bg-white hover:bg-slate-50 border border-slate-200/90 rounded-2xl p-2.5 flex items-center justify-between transition cursor-pointer shadow-2xs group"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center text-xs font-black relative shrink-0">
                            <i className="fas fa-truck-fast"></i>
                            {myPersonalOrders.filter(o => getCustomerStageIndex(o.status) === 1).length > 0 && (
                              <span className="absolute -top-1 -right-1 bg-blue-600 text-white text-[10px] font-black w-4 h-4 rounded-full flex items-center justify-center font-mono ring-2 ring-white">
                                {myPersonalOrders.filter(o => getCustomerStageIndex(o.status) === 1).length}
                              </span>
                            )}
                          </div>
                          <span className="font-extrabold text-xs text-slate-800 truncate">
                            {lang === 'ar' ? 'قيد الشحن' : 'Kargoda'}
                          </span>
                        </div>
                        <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-400 group-hover:text-blue-600 transition`}></i>
                      </button>

                      {/* 4. تتبع الشحنات المباشر */}
                      <button
                        type="button"
                        onClick={() => navigateToTab('tracking')}
                        className="bg-white hover:bg-slate-50 border border-slate-200/90 rounded-2xl p-2.5 flex items-center justify-between transition cursor-pointer shadow-2xs group"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-xl bg-teal-50 border border-teal-100 text-teal-600 flex items-center justify-center text-xs font-black shrink-0">
                            <i className="fas fa-map-marker-alt"></i>
                          </div>
                          <span className="font-extrabold text-xs text-slate-800 truncate">
                            {lang === 'ar' ? 'تتبع الشحنات' : 'Kargo Takibi'}
                          </span>
                        </div>
                        <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-400 group-hover:text-teal-600 transition`}></i>
                      </button>
                    </div>

                    {/* D. Promotional Banner Card (Paylaş Kazan / شارك واربح) */}
                    <div className="bg-gradient-to-r from-rose-500 via-orange-500 to-amber-500 rounded-2xl p-3 text-white shadow-sm flex items-center justify-between gap-2.5 relative overflow-hidden">
                      <div className="min-w-0 space-y-0.5 relative z-10">
                        <span className="inline-block bg-white/20 text-white font-black text-[10px] px-2 py-0.5 rounded-md uppercase tracking-wider">
                          Paylaş Kazan / شارك واربح
                        </span>
                        <h3 className="font-black text-xs sm:text-sm leading-snug">
                          {lang === 'ar' ? 'شارك المطبوعات واكسب خصومات 10%!' : 'Baskı Ürünlerini Paylaş, %10 Kazan!'}
                        </h3>
                        <p className="text-[10px] text-white/90 leading-snug line-clamp-1">
                          {lang === 'ar' ? 'أرسل رابط المتجر لأصدقائك واحصل على مكافأة عند أول طلب لهم.' : 'Arkadaşlarına davet gönder, ilk siparişte indirim kazan.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(window.location.origin);
                          addToast('📋 تم نسخ رابط المشاركة بنجاح!', '📋 Paylaşım bağlantısı kopyalandı!');
                        }}
                        className="bg-white text-orange-600 hover:bg-orange-50 font-black text-[11px] px-3 py-1.5 rounded-xl transition cursor-pointer shrink-0 shadow-xs active:scale-95"
                      >
                        {lang === 'ar' ? 'مشاركة' : 'Paylaş'}
                      </button>
                    </div>

                    {/* E. NOTIFICATION & PREFERENCES SECTION */}
                    <div className="bg-white rounded-2xl border border-slate-200/90 p-3 shadow-2xs space-y-1.5">
                      <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                        <h3 className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5">
                          <i className="far fa-bell text-orange-500"></i>
                          <span>{lang === 'ar' ? 'التنبيهات وتفضيلات الإشعارات' : 'Bildirim ve Tercihler'}</span>
                        </h3>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {/* 1. Notification Preferences */}
                        <div 
                          onClick={() => navigateToTab('notification-preferences')}
                          className="py-2 flex items-center justify-between text-xs cursor-pointer hover:bg-slate-50 px-1.5 rounded-xl transition"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-lg bg-orange-50 border border-orange-100 text-orange-600 flex items-center justify-center text-xs shrink-0">
                              <i className="fas fa-sliders-h"></i>
                            </span>
                            <div>
                              <span className="font-bold text-slate-800 block leading-snug">
                                {lang === 'ar' ? 'تفضيلات الإشعارات' : 'Bildirim Tercihlerim'}
                              </span>
                              <span className="text-[10px] text-slate-400 block font-normal">
                                {lang === 'ar' ? 'البريد، SMS، الواتساب، الهاتف' : 'E-posta, SMS, WhatsApp'}
                              </span>
                            </div>
                          </div>
                          <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                        </div>

                        {/* 2. Promotions & Coupons Or Admin Panel */}
                        {isManagerOrAdmin ? (
                          <div 
                            onClick={() => setPage('admin')}
                            className="py-2 flex items-center justify-between text-xs cursor-pointer hover:bg-amber-50 px-1.5 rounded-xl transition"
                          >
                            <div className="flex items-center gap-2.5">
                              <span className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center text-xs shrink-0">
                                <i className="fas fa-crown"></i>
                              </span>
                              <span className="font-extrabold text-amber-950">
                                {lang === 'ar' ? 'لوحة التحكم والطلبات (الإدارة 👑)' : 'Yönetim Paneli (Admin 👑)'}
                              </span>
                            </div>
                            <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-amber-500`}></i>
                          </div>
                        ) : (
                          <div 
                            onClick={() => navigateToTab('coupons')}
                            className="py-2 flex items-center justify-between text-xs cursor-pointer hover:bg-slate-50 px-1.5 rounded-xl transition"
                          >
                            <div className="flex items-center gap-2.5">
                              <span className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-100 text-amber-600 flex items-center justify-center text-xs shrink-0">
                                <i className="fas fa-ticket-alt"></i>
                              </span>
                              <span className="font-bold text-slate-800">
                                {lang === 'ar' ? 'العروض الحصرية والكوبونات' : 'Kuponlarım ve Fırsatlar'}
                              </span>
                            </div>
                            <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* F. SERVICES & ACCOUNT SETTINGS SECTION */}
                    <div className="bg-white rounded-2xl border border-slate-200/90 p-3 shadow-2xs space-y-1.5">
                      <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                        <h3 className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5">
                          <i className="fas fa-user-gear text-indigo-500"></i>
                          <span>{lang === 'ar' ? 'إعدادات الحساب والخدمات' : 'Hesap ve Hizmet Ayarları'}</span>
                        </h3>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {/* 1. Live Order Tracking */}
                        <div 
                          onClick={() => navigateToTab('tracking')}
                          className="py-2 flex items-center justify-between text-xs cursor-pointer hover:bg-slate-50 px-1.5 rounded-xl transition"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-lg bg-teal-50 border border-teal-100 text-teal-600 flex items-center justify-center text-xs shrink-0">
                              <i className="fas fa-truck-fast"></i>
                            </span>
                            <span className="font-bold text-slate-800">
                              {lang === 'ar' ? 'تتبع الشحنة المباشر بالرمز' : 'Canlı Kargo Takibi'}
                            </span>
                          </div>
                          <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                        </div>

                        {/* 2. Account & Address Settings */}
                        <div 
                          onClick={() => navigateToTab('profile')}
                          className="py-2 flex items-center justify-between text-xs cursor-pointer hover:bg-slate-50 px-1.5 rounded-xl transition"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center text-xs shrink-0">
                              <i className="fas fa-user-cog"></i>
                            </span>
                            <span className="font-bold text-slate-800">
                              {lang === 'ar' ? 'إعدادات الحساب والعناوين' : 'Hesap ve Adres Ayarları'}
                            </span>
                          </div>
                          <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                        </div>

                        {/* 3. Saved Cards & Invoices */}
                        <div 
                          onClick={() => navigateToTab('payments')}
                          className="py-2 flex items-center justify-between text-xs cursor-pointer hover:bg-slate-50 px-1.5 rounded-xl transition"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-lg bg-purple-50 border border-purple-100 text-purple-600 flex items-center justify-center text-xs shrink-0">
                              <i className="fas fa-credit-card"></i>
                            </span>
                            <span className="font-bold text-slate-800">
                              {lang === 'ar' ? 'بطاقاتي المحفوظة والفواتير' : 'Kayıtlı Kartlarım ve Faturalar'}
                            </span>
                          </div>
                          <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                        </div>

                        {/* 4. Favorites */}
                        <div 
                          onClick={() => navigateToTab('favorites')}
                          className="py-2 flex items-center justify-between text-xs cursor-pointer hover:bg-slate-50 px-1.5 rounded-xl transition"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-lg bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center text-xs shrink-0">
                              <i className="fas fa-heart"></i>
                            </span>
                            <span className="font-bold text-slate-800">
                              {lang === 'ar' ? 'المفضلة والمحفوظات' : 'Favorilerim'}
                            </span>
                          </div>
                          <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                        </div>
                      </div>
                    </div>

                    {/* G. LEGAL DOCUMENTS & AGREEMENTS SECTION */}
                    <div className="bg-white rounded-2xl border border-slate-200/90 p-3 shadow-2xs space-y-1.5">
                      <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                        <h3 className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5">
                          <i className="fas fa-file-shield text-blue-600"></i>
                          <span>{lang === 'ar' ? 'الوثائق القانونية والشروط' : 'Yasal Belgeler ve Sözleşmeler'}</span>
                        </h3>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {/* 1. Distance Sales Contract */}
                        <div 
                          onClick={() => { setSelectedLegalDoc('sales'); navigateToTab('legal-documents'); }}
                          className="py-2 flex items-center justify-between text-xs cursor-pointer hover:bg-slate-50 px-1.5 rounded-xl transition"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center text-xs shrink-0">
                              <i className="fas fa-file-contract"></i>
                            </span>
                            <span className="font-bold text-slate-800">
                              {lang === 'ar' ? 'عقد البيع عن بُعد (Mesafeli Sözleşme)' : 'Mesafeli Satış Sözleşmesi'}
                            </span>
                          </div>
                          <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                        </div>

                        {/* 2. Privacy Policy & KVKK */}
                        <div 
                          onClick={() => { setSelectedLegalDoc('privacy'); navigateToTab('legal-documents'); }}
                          className="py-2 flex items-center justify-between text-xs cursor-pointer hover:bg-slate-50 px-1.5 rounded-xl transition"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center text-xs shrink-0">
                              <i className="fas fa-user-shield"></i>
                            </span>
                            <span className="font-bold text-slate-800">
                              {lang === 'ar' ? 'سياسة الخصوصية وحماية البيانات KVKK' : 'KVKK Aydınlatma Metni'}
                            </span>
                          </div>
                          <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                        </div>

                        {/* 3. Return & Refund Policy */}
                        <div 
                          onClick={() => { setSelectedLegalDoc('return'); navigateToTab('legal-documents'); }}
                          className="py-2 flex items-center justify-between text-xs cursor-pointer hover:bg-slate-50 px-1.5 rounded-xl transition"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-lg bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center text-xs shrink-0">
                              <i className="fas fa-arrow-rotate-left"></i>
                            </span>
                            <span className="font-bold text-slate-800">
                              {lang === 'ar' ? 'سياسة الإرجاع والاستبدال' : 'İade ve Değişim Koşulları'}
                            </span>
                          </div>
                          <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                        </div>

                        {/* 4. Terms of Use */}
                        <div 
                          onClick={() => { setSelectedLegalDoc('terms'); navigateToTab('legal-documents'); }}
                          className="py-2 flex items-center justify-between text-xs cursor-pointer hover:bg-slate-50 px-1.5 rounded-xl transition"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center text-xs shrink-0">
                              <i className="fas fa-scale-balanced"></i>
                            </span>
                            <span className="font-bold text-slate-800">
                              {lang === 'ar' ? 'شروط الاستخدام والخدمة' : 'Kullanım Koşulları'}
                            </span>
                          </div>
                          <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                        </div>
                      </div>
                    </div>

                    {/* H. QUICK LINKS & DIRECT SUPPORT SECTION */}
                    <div className="bg-white rounded-2xl border border-slate-200/90 p-3 shadow-2xs space-y-1.5">
                      <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                        <h3 className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5">
                          <i className="fas fa-link text-emerald-500"></i>
                          <span>{lang === 'ar' ? 'روابط سريعة والدعم المباشر' : 'Hızlı Bağlantılar ve Destek'}</span>
                        </h3>
                      </div>

                      <div className="divide-y divide-slate-100">
                        {/* 1. Help Center & FAQ */}
                        <div 
                          onClick={() => navigateToTab('support')}
                          className="py-2 flex items-center justify-between text-xs cursor-pointer hover:bg-slate-50 px-1.5 rounded-xl transition"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-100 text-amber-600 flex items-center justify-center text-xs shrink-0">
                              <i className="fas fa-headset"></i>
                            </span>
                            <span className="font-bold text-slate-800">
                              {lang === 'ar' ? 'مركز المساعدة والأسئلة الشائعة' : 'Yardım Merkezi ve SSS'}
                            </span>
                          </div>
                          <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                        </div>

                        {/* 2. Bank Accounts & IBAN */}
                        <div 
                          onClick={() => navigateToTab('payments')}
                          className="py-2 flex items-center justify-between text-xs cursor-pointer hover:bg-slate-50 px-1.5 rounded-xl transition"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-100 text-emerald-600 flex items-center justify-center text-xs shrink-0">
                              <i className="fas fa-building-columns"></i>
                            </span>
                            <span className="font-bold text-slate-800">
                              {lang === 'ar' ? 'حساباتنا البنكية ورقم الآيبان (IBAN)' : 'Banka Hesaplarımız'}
                            </span>
                          </div>
                          <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                        </div>

                        {/* 3. Direct Internal Live Support */}
                        <div 
                          onClick={() => navigateToTab('chat')}
                          className="py-2 flex items-center justify-between text-xs cursor-pointer hover:bg-blue-50/50 px-1.5 rounded-xl transition"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center text-xs shadow-xs shrink-0">
                              <i className="fas fa-headset"></i>
                            </span>
                            <div>
                              <span className="font-extrabold text-slate-800 block leading-snug">
                                {lang === 'ar' ? 'نظام المحادثة والدعم الفني المباشر' : 'Canlı Destek & İletişim'}
                              </span>
                              <span className="text-[10px] text-blue-600 font-extrabold block">
                                {lang === 'ar' ? 'دعم فوري ومتابعة لطلباتك 💬' : '7/24 Anlık Destek'}
                              </span>
                            </div>
                          </div>
                          <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                        </div>

                        {/* 4. About Us & Smart AI Assistant */}
                        <div 
                          onClick={() => navigateToTab('ai-chat')}
                          className="py-2 flex items-center justify-between text-xs cursor-pointer hover:bg-slate-50 px-1.5 rounded-xl transition"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center text-xs shrink-0">
                              <i className="fas fa-robot"></i>
                            </span>
                            <span className="font-bold text-slate-800">
                              {lang === 'ar' ? 'عن مطبعة علاء ريكلام والخدمات ✨' : 'Alâ Reklam Hakkında'}
                            </span>
                          </div>
                          <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                        </div>
                      </div>
                    </div>

                    {/* I. LOGOUT BUTTON */}
                    <div>
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full py-2.5 px-3.5 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-600 font-black text-xs flex items-center justify-between transition cursor-pointer border border-rose-200/60 shadow-2xs active:scale-98"
                      >
                        <div className="flex items-center gap-2">
                          <i className="fas fa-sign-out-alt text-rose-500 text-xs"></i>
                          <span>{lang === 'ar' ? 'تسجيل الخروج من الحساب' : 'Çıkış Yap'}</span>
                        </div>
                        <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-rose-400`}></i>
                      </button>
                    </div>

                  </div>
                )}

                {/* 4. HESAP AYARLARIM (MOBILE SETTINGS VIEW - UNIFIED WITHOUT DUPLICATE BACK BUTTON) */}
                {mobileActiveView === 'account-settings' && (
                  <div className="space-y-2.5 animate-fade-in">
                    
                    {/* Compact User Account Card */}
                    <div className="bg-white border border-slate-200/90 rounded-2xl p-3 shadow-2xs flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-2xl bg-orange-50 border border-orange-200/80 text-orange-600 font-black text-sm flex items-center justify-center shrink-0">
                          {currentUser.photoUrl?.trim() ? (
                            <img src={currentUser.photoUrl.trim()} alt={currentUser.name} className="w-full h-full object-cover rounded-2xl" referrerPolicy="no-referrer" loading="lazy" decoding="async"  width={400} height={400}/>
                          ) : (
                            currentUser.name ? currentUser.name.slice(0, 1).toUpperCase() : 'A'
                          )}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-black text-xs text-slate-900 truncate">
                            {currentUser.name} {currentUser.lastName || ''}
                          </h3>
                          {currentUser.email && (
                            <p className="text-[11px] text-slate-400 font-medium truncate dir-ltr text-start">
                              {currentUser.email}
                            </p>
                          )}
                        </div>
                      </div>
                      <span className="bg-orange-50 text-orange-700 border border-orange-200/80 px-2.5 py-1 rounded-xl text-[10px] font-black shrink-0 flex items-center gap-1">
                        <i className="fas fa-cog text-orange-500"></i>
                        <span>{lang === 'ar' ? 'إعدادات الحساب' : 'Hesap Ayarları'}</span>
                      </span>
                    </div>

                    {/* Mobile Settings Items */}
                    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-2 divide-y divide-slate-100">
                      
                      {/* 1. بياناتي الشخصية والعضوية */}
                      <div 
                        onClick={() => navigateToTab('profile')}
                        className="p-2.5 flex items-center justify-between cursor-pointer hover:bg-slate-50/80 rounded-xl transition"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-xl bg-orange-50 border border-orange-100 text-orange-600 flex items-center justify-center text-xs shrink-0">
                            <i className="far fa-user"></i>
                          </span>
                          <div>
                            <span className="text-xs font-extrabold text-slate-800 block">
                              {lang === 'ar' ? 'بياناتي الشخصية والعضوية' : 'Üyelik Bilgilerim'}
                            </span>
                            <span className="text-[10px] text-slate-400 block">
                              {lang === 'ar' ? 'الاسم، رقم الهاتف، وعنوان الشحن' : 'Ad, telefon ve teslimat adresi'}
                            </span>
                          </div>
                        </div>
                        <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                      </div>

                      {/* 2. تغيير كلمة المرور */}
                      <div 
                        onClick={() => navigateToTab('password')}
                        className="p-2.5 flex items-center justify-between cursor-pointer hover:bg-slate-50/80 rounded-xl transition"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-100 text-amber-600 flex items-center justify-center text-xs shrink-0">
                            <i className="fas fa-lock"></i>
                          </span>
                          <div>
                            <span className="text-xs font-extrabold text-slate-800 block">
                              {lang === 'ar' ? 'تغيير كلمة المرور' : 'Şifre Değişikliği'}
                            </span>
                            <span className="text-[10px] text-slate-400 block">
                              {lang === 'ar' ? 'تحديث كلمة المرور وحماية الحساب' : 'Hesap güvenliği ve şifre yenileme'}
                            </span>
                          </div>
                        </div>
                        <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                      </div>

                      {/* 3. تفضيلات الإشعارات والتواصل */}
                      <div 
                        onClick={() => navigateToTab('notification-preferences')}
                        className="p-2.5 flex items-center justify-between cursor-pointer hover:bg-slate-50/80 rounded-xl transition"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center text-xs shrink-0">
                            <i className="far fa-bell"></i>
                          </span>
                          <div>
                            <span className="text-xs font-extrabold text-slate-800 block">
                              {lang === 'ar' ? 'تفضيلات الإشعارات والتواصل' : 'İletişim Tercihlerim'}
                            </span>
                            <span className="text-[10px] text-slate-400 block">
                              {lang === 'ar' ? 'إشعارات البريد، الرسائل والمنصة' : 'E-posta, SMS ve anlık bildirimler'}
                            </span>
                          </div>
                        </div>
                        <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                      </div>

                      {/* 4. خيارات الدفع والبطاقات */}
                      <div 
                        onClick={() => navigateToTab('payments')}
                        className="p-2.5 flex items-center justify-between cursor-pointer hover:bg-slate-50/80 rounded-xl transition"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-xl bg-purple-50 border border-purple-100 text-purple-600 flex items-center justify-center text-xs shrink-0">
                            <i className="far fa-credit-card"></i>
                          </span>
                          <div>
                            <span className="text-xs font-extrabold text-slate-800 block">
                              {lang === 'ar' ? 'خيارات الدفع والبطاقات' : 'Ödeme Seçeneklerim'}
                            </span>
                            <span className="text-[10px] text-slate-400 block">
                              {lang === 'ar' ? 'البطاقات المحفوظة وأرشيف الفواتير' : 'Kayıtlı kartlar ve fatura arşivi'}
                            </span>
                          </div>
                        </div>
                        <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                      </div>

                      {/* 5. العقود والوثائق القانونية */}
                      <div 
                        onClick={() => navigateToTab('legal-documents')}
                        className="p-2.5 flex items-center justify-between cursor-pointer hover:bg-slate-50/80 rounded-xl transition"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-xl bg-teal-50 border border-teal-100 text-teal-600 flex items-center justify-center text-xs shrink-0">
                            <i className="far fa-file-alt"></i>
                          </span>
                          <div>
                            <span className="text-xs font-extrabold text-slate-800 block">
                              {lang === 'ar' ? 'العقود والوثائق القانونية' : 'Üyelik Sözleşmelerim'}
                            </span>
                            <span className="text-[10px] text-slate-400 block">
                              {lang === 'ar' ? 'الشروط، الخصوصية، وعقود البيع' : 'KVKK, gizlilik ve satış sözleşmeleri'}
                            </span>
                          </div>
                        </div>
                        <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[11px] text-slate-300`}></i>
                      </div>

                    </div>

                    {/* Logout Button */}
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full py-2.5 px-3.5 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-600 font-black text-xs flex items-center justify-between transition cursor-pointer border border-rose-200/60 shadow-2xs"
                    >
                      <span className="font-extrabold">{lang === 'ar' ? 'تسجيل الخروج' : 'Çıkış Yap'}</span>
                      <i className="fas fa-sign-out-alt text-rose-500 text-xs"></i>
                    </button>

                    {/* Delete Account Button (Mobile Account Settings) */}
                    {!(currentUser.isAdmin || (currentUser.role && ['super_admin', 'admin', 'sales', 'production', 'finance', 'support', 'content_manager', 'warehouse', 'accountant', 'cashier', 'designer', 'marketing'].includes(currentUser.role))) && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteAccountError(null);
                          setDeleteConfirmText('');
                          setDeleteAccountPassword('');
                          setShowDeleteAccountModal(true);
                        }}
                        className="w-full py-2.5 px-3.5 rounded-2xl bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-700 font-bold text-xs flex items-center justify-between transition cursor-pointer border border-slate-200 hover:border-rose-200"
                      >
                        <span>{lang === 'ar' ? 'حذف الحساب نهائياً' : 'Hesabı Kalıcı Olarak Sil'}</span>
                        <i className="fas fa-trash-alt text-rose-500 text-xs"></i>
                      </button>
                    )}

                  </div>
                )}
              </div>
              )}

          {/* DESKTOP & MOBILE CONTENT VIEW CONTAINER */}
          <div className="flex flex-col md:flex-row md:gap-5 lg:gap-6 md:items-start w-full">
            {/* Left/Start Fixed Vertical Sidebar Menu (Tablet & Desktop) */}
            <div className="hidden md:block md:w-56 lg:w-64 xl:w-72 shrink-0 bg-white border border-slate-50 rounded-2xl p-3.5 lg:p-4 space-y-4 text-start sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto scrollbar-none shadow-2xs">
              
              {/* Sidebar Header: User Avatar & Info */}
              <div className="p-3 bg-slate-50/80 rounded-xl border border-slate-100 flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-orange-50 text-orange-600 font-black text-sm flex items-center justify-center shrink-0 border border-orange-200 shadow-2xs">
                  {currentUser.photoUrl?.trim() ? (
                    <img src={currentUser.photoUrl.trim()} alt={currentUser.name} className="w-full h-full object-cover rounded-full" referrerPolicy="no-referrer" loading="lazy" decoding="async"  width={400} height={400}/>
                  ) : (
                    currentUser.name ? currentUser.name.slice(0, 1).toUpperCase() : 'A'
                  )}
                </div>
                <div className="min-w-0 text-start flex-1">
                  <h3 className="font-extrabold text-xs text-slate-900 truncate">
                    {currentUser.name} {currentUser.lastName || ''}
                  </h3>
                  {currentUser.email && (
                    <p className="text-[11px] text-slate-500 font-medium truncate dir-ltr text-start">
                      {currentUser.email}
                    </p>
                  )}
                  {currentUser.isAdmin || (currentUser.role && ['super_admin', 'sales', 'production', 'finance', 'support', 'content_manager', 'warehouse'].includes(currentUser.role)) ? (
                    <span className="bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 mt-1">
                      <i className="fas fa-crown text-[11px] text-amber-600"></i>
                      <span>{lang === 'ar' ? 'مدير النظام 👑' : 'Yönetici 👑'}</span>
                    </span>
                  ) : currentUser.isWhiteSeller ? (
                    <span className="bg-brand-soft text-brand-strong border border-brand-border px-2 py-0.5 rounded-full text-[11px] font-extrabold inline-flex items-center gap-1 mt-1">
                      <i className="fas fa-star text-[11px] text-brand"></i>
                      <span>{lang === 'ar' ? 'تاجر مميز ⭐' : 'VIP Satıcı ⭐'}</span>
                    </span>
                  ) : (
                    <span className="bg-slate-100 text-slate-700 border border-slate-200 px-2 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 mt-1">
                      <i className="fas fa-user-check text-[11px] text-slate-500"></i>
                      <span>{lang === 'ar' ? 'عضوية معتمدة' : 'Onaylı Üyelik'}</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Sidebar Navigation */}
              <nav className="space-y-4">

                {/* Group 1: الطلبات والشحنات */}
                <div>
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-wider px-2 mb-1">
                    {lang === 'ar' ? 'الطلبات والشحنات' : 'Sipariş & Takip'}
                  </h4>
                  <div className="space-y-1">
                    {/* طلبياتي */}
                    <button
                      type="button"
                      onClick={() => navigateToTab('orders')}
                      className={`w-full p-2.5 rounded-xl flex items-center justify-between text-xs transition cursor-pointer ${
                        dashboardTab === 'orders'
                          ? 'bg-orange-500 text-white font-extrabold shadow-md shadow-orange-500/20'
                          : 'hover:bg-slate-50 text-slate-700 font-bold'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <i className={`fas fa-box-open text-sm w-5 text-center ${dashboardTab === 'orders' ? 'text-white' : 'text-slate-400'}`}></i>
                        <span>{lang === 'ar' ? 'طلبياتي' : 'Siparişlerim'}</span>
                      </div>
                      {myPersonalOrders.length > 0 && (
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full font-mono ${
                          dashboardTab === 'orders' ? 'bg-white/20 text-white' : 'bg-orange-100 text-orange-700'
                        }`}>
                          {myPersonalOrders.length}
                        </span>
                      )}
                    </button>

                    {/* التتبع المباشر */}
                    <button
                      type="button"
                      onClick={() => navigateToTab('tracking')}
                      className={`w-full p-2.5 rounded-xl flex items-center justify-between text-xs transition cursor-pointer ${
                        dashboardTab === 'tracking'
                          ? 'bg-orange-500 text-white font-extrabold shadow-md shadow-orange-500/20'
                          : 'hover:bg-slate-50 text-slate-700 font-bold'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <i className={`fas fa-map-marker-alt text-sm w-5 text-center ${dashboardTab === 'tracking' ? 'text-white' : 'text-slate-400'}`}></i>
                        <span>{lang === 'ar' ? 'تتبع الشحنة المباشر' : 'Canlı Sipariş Takibi'}</span>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Group 2: المفضلة والعروض */}
                <div>
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-wider px-2 mb-1">
                    {lang === 'ar' ? 'المفضلة والعروض' : 'Favoriler & Fırsatlar'}
                  </h4>
                  <div className="space-y-1">
                    {/* المفضلة */}
                    <button
                      type="button"
                      onClick={() => navigateToTab('favorites')}
                      className={`w-full p-2.5 rounded-xl flex items-center justify-between text-xs transition cursor-pointer ${
                        dashboardTab === 'favorites'
                          ? 'bg-orange-500 text-white font-extrabold shadow-md shadow-orange-500/20'
                          : 'hover:bg-slate-50 text-slate-700 font-bold'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <i className={`fas fa-heart text-sm w-5 text-center ${dashboardTab === 'favorites' ? 'text-white' : 'text-slate-400'}`}></i>
                        <span>{lang === 'ar' ? 'المفضلة والمحفوظات' : 'Favorilerim'}</span>
                      </div>
                    </button>

                    {/* الإشعارات وتحديثات الطلبات */}
                    <button
                      type="button"
                      onClick={() => navigateToTab('notifications')}
                      className={`w-full p-2.5 rounded-xl flex items-center justify-between text-xs transition cursor-pointer ${
                        dashboardTab === 'notifications'
                          ? 'bg-orange-500 text-white font-extrabold shadow-md shadow-orange-500/20'
                          : 'hover:bg-slate-50 text-slate-700 font-bold'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <i className={`fas fa-bell text-sm w-5 text-center ${dashboardTab === 'notifications' ? 'text-white' : 'text-slate-400'}`}></i>
                        <span>{lang === 'ar' ? 'الإشعارات وتحديثات الطلبات' : 'Bildirimler'}</span>
                      </div>
                      {profileVisiblePromos.length > 0 && (
                        <span className={`text-[11px] font-black px-1.5 py-0.5 rounded-full ${
                          dashboardTab === 'notifications' ? 'bg-white text-orange-600' : 'bg-orange-100 text-orange-800'
                        }`}>
                          {profileVisiblePromos.length}
                        </span>
                      )}
                    </button>

                    {/* الكوبونات */}
                    <button
                      type="button"
                      onClick={() => navigateToTab('coupons')}
                      className={`w-full p-2.5 rounded-xl flex items-center justify-between text-xs transition cursor-pointer ${
                        dashboardTab === 'coupons'
                          ? 'bg-orange-500 text-white font-extrabold shadow-md shadow-orange-500/20'
                          : 'hover:bg-slate-50 text-slate-700 font-bold'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <i className={`fas fa-ticket-alt text-sm w-5 text-center ${dashboardTab === 'coupons' ? 'text-white' : 'text-slate-400'}`}></i>
                        <span>{lang === 'ar' ? 'الكوبونات والعروض' : 'Kuponlar ve Fırsatlar'}</span>
                      </div>
                    </button>

                    {/* نقاط الولاء */}
                    <button
                      type="button"
                      onClick={() => navigateToTab('loyalty')}
                      className={`w-full p-2.5 rounded-xl flex items-center justify-between text-xs transition cursor-pointer ${
                        (dashboardTab as string) === 'loyalty'
                          ? 'bg-amber-500 text-white font-extrabold shadow-md shadow-amber-500/20'
                          : 'hover:bg-amber-50/60 text-amber-900 font-bold'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <i className={`fas fa-gift text-sm w-5 text-center ${(dashboardTab as string) === 'loyalty' ? 'text-white' : 'text-amber-500'}`}></i>
                        <span>{lang === 'ar' ? 'النقاط والخصومات 🎁' : 'Sadakat Puanları 🎁'}</span>
                      </div>
                      <span className={`text-[10px] font-mono font-black px-2 py-0.5 rounded-full ${
                        (dashboardTab as string) === 'loyalty' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'
                      }`}>
                        {currentUser?.loyaltyPoints ?? 0} pts
                      </span>
                    </button>
                  </div>
                </div>

                {/* Group 3: عناصر الإعدادات (Settings Group) */}
                <div>
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-wider px-2 mb-1">
                    {lang === 'ar' ? 'إعدادات الحساب' : 'Hesap Ayarları'}
                  </h4>
                  <div className="space-y-1">
                    {/* 1. بياناتي الشخصية والعضوية */}
                    <button
                      type="button"
                      onClick={() => navigateToTab('profile')}
                      className={`w-full p-2.5 rounded-xl flex items-center justify-between text-xs transition cursor-pointer ${
                        dashboardTab === 'profile'
                          ? 'bg-orange-500 text-white font-extrabold shadow-md shadow-orange-500/20'
                          : 'hover:bg-slate-50 text-slate-700 font-bold'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <i className={`far fa-user text-sm w-5 text-center ${dashboardTab === 'profile' ? 'text-white' : 'text-slate-400'}`}></i>
                        <span>{lang === 'ar' ? 'بياناتي الشخصية والعضوية' : 'Üyelik Bilgilerim'}</span>
                      </div>
                    </button>

                    {/* 2. تغيير كلمة المرور */}
                    <button
                      type="button"
                      onClick={() => navigateToTab('password')}
                      className={`w-full p-2.5 rounded-xl flex items-center justify-between text-xs transition cursor-pointer ${
                        dashboardTab === 'password'
                          ? 'bg-orange-500 text-white font-extrabold shadow-md shadow-orange-500/20'
                          : 'hover:bg-slate-50 text-slate-700 font-bold'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <i className={`fas fa-lock text-sm w-5 text-center ${dashboardTab === 'password' ? 'text-white' : 'text-slate-400'}`}></i>
                        <span>{lang === 'ar' ? 'تغيير كلمة المرور' : 'Şifre Değişikliği'}</span>
                      </div>
                    </button>

                    {/* 3. تفضيلات الإشعارات والتواصل */}
                    <button
                      type="button"
                      onClick={() => navigateToTab('notification-preferences')}
                      className={`w-full p-2.5 rounded-xl flex items-center justify-between text-xs transition cursor-pointer ${
                        dashboardTab === 'notification-preferences'
                          ? 'bg-orange-500 text-white font-extrabold shadow-md shadow-orange-500/20'
                          : 'hover:bg-slate-50 text-slate-700 font-bold'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <i className={`far fa-bell text-sm w-5 text-center ${dashboardTab === 'notification-preferences' ? 'text-white' : 'text-slate-400'}`}></i>
                        <span>{lang === 'ar' ? 'تفضيلات الإشعارات والتواصل' : 'İletişim Tercihlerim'}</span>
                      </div>
                    </button>

                    {/* 4. خيارات الدفع والبطاقات */}
                    <button
                      type="button"
                      onClick={() => navigateToTab('payments')}
                      className={`w-full p-2.5 rounded-xl flex items-center justify-between text-xs transition cursor-pointer ${
                        dashboardTab === 'payments'
                          ? 'bg-orange-500 text-white font-extrabold shadow-md shadow-orange-500/20'
                          : 'hover:bg-slate-50 text-slate-700 font-bold'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <i className={`far fa-credit-card text-sm w-5 text-center ${dashboardTab === 'payments' ? 'text-white' : 'text-slate-400'}`}></i>
                        <span>{lang === 'ar' ? 'خيارات الدفع والبطاقات' : 'Ödeme Seçeneklerim'}</span>
                      </div>
                    </button>

                    {/* 5. العقود والوثائق القانونية */}
                    <button
                      type="button"
                      onClick={() => navigateToTab('legal-documents')}
                      className={`w-full p-2.5 rounded-xl flex items-center justify-between text-xs transition cursor-pointer ${
                        dashboardTab === 'legal-documents'
                          ? 'bg-orange-500 text-white font-extrabold shadow-md shadow-orange-500/20'
                          : 'hover:bg-slate-50 text-slate-700 font-bold'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <i className={`far fa-file-alt text-sm w-5 text-center ${dashboardTab === 'legal-documents' ? 'text-white' : 'text-slate-400'}`}></i>
                        <span>{lang === 'ar' ? 'العقود والوثائق القانونية' : 'Üyelik Sözleşmelerim'}</span>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Group 4: الدعم والاستشارات */}
                <div>
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-wider px-2 mb-1">
                    {lang === 'ar' ? 'الدعم والمساعدة' : 'Destek & Yardım'}
                  </h4>
                  <div className="space-y-1">
                    {/* صندوق الرسائل */}
                    <button
                      type="button"
                      onClick={() => navigateToTab('support')}
                      className={`w-full p-2.5 rounded-xl flex items-center justify-between text-xs transition cursor-pointer ${
                        dashboardTab === 'support'
                          ? 'bg-orange-500 text-white font-extrabold shadow-md shadow-orange-500/20'
                          : 'hover:bg-slate-50 text-slate-700 font-bold'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <i className={`fas fa-comments text-sm w-5 text-center ${dashboardTab === 'support' ? 'text-white' : 'text-slate-400'}`}></i>
                        <span>{lang === 'ar' ? 'صندوق الرسائل' : 'Mesaj Kutusu'}</span>
                      </div>
                      {supportMessages.filter(m => m.recipientId === currentUser?.id && !m.read).length > 0 ? (
                        <span className="text-[10px] font-black px-2 py-0.5 rounded-full font-mono bg-red-500 text-white animate-pulse">
                          {supportMessages.filter(m => m.recipientId === currentUser?.id && !m.read).length}
                        </span>
                      ) : supportMessages.length > 0 ? (
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full font-mono ${
                          dashboardTab === 'support' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                        }`}>
                          {supportMessages.length}
                        </span>
                      ) : null}
                    </button>

                    {/* شكاواي وبلاغاتي */}
                    <button
                      type="button"
                      onClick={() => navigateToTab('complaints')}
                      className={`w-full p-2.5 rounded-xl flex items-center justify-between text-xs transition cursor-pointer ${
                        dashboardTab === 'complaints'
                          ? 'bg-red-600 text-white font-extrabold shadow-md shadow-red-500/20'
                          : 'hover:bg-slate-50 text-slate-700 font-bold'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <i className={`fas fa-exclamation-circle text-sm w-5 text-center ${dashboardTab === 'complaints' ? 'text-white' : 'text-slate-400'}`}></i>
                        <span>{lang === 'ar' ? 'شكاواي وبلاغاتي' : 'Şikayetlerim'}</span>
                      </div>
                      {userComplaints.length > 0 && (
                        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full font-mono ${
                          dashboardTab === 'complaints' ? 'bg-white/20 text-white' : 'bg-red-100 text-red-700'
                        }`}>
                          {userComplaints.length}
                        </span>
                      )}
                    </button>

                    {/* مستشار المبيعات */}
                    <button
                      type="button"
                      onClick={() => navigateToTab('ai-chat')}
                      className={`w-full p-2.5 rounded-xl flex items-center justify-between text-xs transition cursor-pointer ${
                        dashboardTab === 'ai-chat'
                          ? 'bg-orange-500 text-white font-extrabold shadow-md shadow-orange-500/20'
                          : 'hover:bg-slate-50 text-slate-700 font-bold'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <i className={`fas fa-robot text-sm w-5 text-center ${dashboardTab === 'ai-chat' ? 'text-white' : 'text-slate-400'}`}></i>
                        <span>{lang === 'ar' ? 'مستشار المبيعات الأستاذ علاء ✨' : 'Alâ Satış Danışmanı ✨'}</span>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Group 5: أدوات التاجر والمدير (تظهر فقط للمدير أو التاجر المصرح له) */}
                {isManagerOrAdmin && (
                  <div className="pt-2 border-t border-slate-100">
                    <h4 className="text-[10px] font-black text-amber-600 uppercase tracking-wider px-2 mb-1">
                      {lang === 'ar' ? 'أدوات التاجر والمدير' : 'Yönetim & Satıcı Araçları'}
                    </h4>
                    <div className="space-y-1">
                      <button
                        type="button"
                        onClick={() => setPage('admin')}
                        className="w-full p-2.5 rounded-xl flex items-center justify-between text-xs bg-amber-50 hover:bg-amber-100 text-amber-900 font-extrabold border border-amber-200/80 transition cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5">
                          <i className="fas fa-crown text-amber-500 text-sm w-5 text-center"></i>
                          <span>{lang === 'ar' ? 'لوحة التاجر والإدارة 👑' : 'Yönetim Paneli 👑'}</span>
                        </div>
                        <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[10px]`}></i>
                      </button>
                    </div>
                  </div>
                )}

              </nav>

              {/* Footer controls: Language, Currency & Logout */}
              <div className="pt-3 border-t border-slate-100 space-y-1.5">
                {/* Currency Switcher */}
                <div className="w-full p-2 rounded-xl flex items-center justify-between text-xs hover:bg-slate-50 text-slate-600 font-bold transition">
                  <div className="flex items-center gap-2">
                    <i className="fas fa-coins text-amber-500 text-xs w-5 text-center"></i>
                    <span>{lang === 'ar' ? 'العملة' : 'Para Birimi'}</span>
                  </div>
                  <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                    {(['TRY', 'USD', 'EUR', 'SYP'] as const)
                      .filter((curr) => curr === 'TRY' || Boolean(visibleCurrencies?.[curr]))
                      .map((curr) => (
                      <button
                        key={curr}
                        type="button"
                        onClick={() => setCurrency(curr)}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-black transition cursor-pointer ${
                          currency === curr
                            ? 'bg-orange-500 text-white shadow-2xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {curr}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Language Switcher */}
                <button
                  type="button"
                  onClick={() => {
                    const newLang = lang === 'ar' ? 'en' : lang === 'en' ? 'tr' : 'ar';
                    if (setLang) setLang(newLang);
                    localStorage.setItem('alaa_lang', newLang);
                  }}
                  className="w-full p-2 rounded-xl flex items-center justify-between text-xs hover:bg-slate-50 text-slate-600 font-bold transition cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <i className="fas fa-globe text-blue-500 text-xs w-5 text-center"></i>
                    <span>{lang === 'ar' ? 'تغيير اللغة' : lang === 'en' ? 'Language' : 'Dil Değiştir'}</span>
                  </div>
                  <span className="text-[10px] font-bold text-orange-600 bg-orange-50 px-2 py-0.5 rounded-full border border-orange-200 uppercase">
                    {lang}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full p-2 rounded-xl flex items-center gap-2 text-xs text-rose-600 hover:bg-rose-50 font-extrabold transition cursor-pointer"
                >
                  <i className="fas fa-sign-out-alt text-rose-500 text-xs w-5 text-center"></i>
                  <span>{lang === 'ar' ? 'تسجيل الخروج' : 'Çıkış Yap'}</span>
                </button>
              </div>

            </div>

            {/* Right Canvas: Content Area (Visible on Desktop always, on Mobile when mobileActiveView is not 'menu' or 'account-settings') */}
             <div className={`flex-1 min-w-0 overflow-x-hidden bg-transparent border-0 p-0 shadow-none md:bg-white md:border md:border-slate-50 md:rounded-2xl md:p-5 lg:p-6 min-h-0 md:min-h-[500px] text-start md:shadow-2xs ${(mobileActiveView === 'menu' || mobileActiveView === 'account-settings') ? 'hidden md:block' : 'block'}`}>

              {/* 1. ORDERS / OVERVIEW TAB PANEL */}
              {(dashboardTab === 'orders' || dashboardTab === 'buy-again' || dashboardTab === 'reviews') && (
                <div className="space-y-6 animate-fade-in text-start">
                  
                  {/* Active Promotions & Announcements (Merged from Notifications Tab) */}
                  {activePromos.filter(p => !isTestNotification(p) && !dismissedNotifications.includes(p.id)).length > 0 && (
                    <div className="bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-red-500/10 border border-orange-200/50 rounded-2xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 animate-fade-in">
                      <div className="flex gap-3 items-center min-w-0">
                        <div className="w-10 h-10 bg-orange-500 text-white flex items-center justify-center rounded-xl text-lg shrink-0 animate-bounce-slow">
                          <i className="fas fa-gift"></i>
                        </div>
                        <div className="text-start min-w-0">
                          <h4 className="font-extrabold text-xs md:text-sm text-slate-800 flex items-center gap-1.5 flex-wrap">
                            <span>{lang === 'ar' ? 'عرض حصري نشط ومستمر حالياً! 🔥' : 'Aktif Özel Kampanyamız! 🔥'}</span>
                            {activePromos.filter(p => !isTestNotification(p) && !dismissedNotifications.includes(p.id))[0].discountCode && (
                              <span className="bg-orange-500 text-white text-[11px] font-black px-1.5 py-0.5 rounded-full uppercase shrink-0 font-mono tracking-wider">
                                {activePromos.filter(p => !isTestNotification(p) && !dismissedNotifications.includes(p.id))[0].discountCode}
                              </span>
                            )}
                          </h4>
                          <p className="text-[11px] text-slate-500 leading-normal line-clamp-1 mt-0.5">
                            {lang === 'ar' 
                              ? `${activePromos.filter(p => !isTestNotification(p) && !dismissedNotifications.includes(p.id))[0].titleAr} - ${activePromos.filter(p => !isTestNotification(p) && !dismissedNotifications.includes(p.id))[0].bodyAr}`
                              : `${activePromos.filter(p => !isTestNotification(p) && !dismissedNotifications.includes(p.id))[0].titleTr} - ${activePromos.filter(p => !isTestNotification(p) && !dismissedNotifications.includes(p.id))[0].bodyTr}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 self-end md:self-auto shrink-0 w-full md:w-auto">
                        {activePromos.filter(p => !isTestNotification(p) && !dismissedNotifications.includes(p.id))[0].discountCode && (
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(activePromos.filter(p => !isTestNotification(p) && !dismissedNotifications.includes(p.id))[0].discountCode);
                              const id = 'toast_' + Date.now();
                              setNotifications(prev => [...prev, { id, textAr: 'تم نسخ كوبون الخصم بنجاح! 🎉', textTr: 'Kupon kodu kopyalandı! 🎉' }]);
                              setTimeout(() => {
                                setNotifications(prev => prev.filter(t => t.id !== id));
                              }, 4000);
                            }}
                            className="flex-1 md:flex-none bg-orange-500 hover:bg-orange-600 text-white text-[10px] font-extrabold px-3 py-2 rounded-xl transition flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
                          >
                            <i className="fas fa-copy"></i>
                            <span>{lang === 'ar' ? 'نسخ الكوبون' : 'Kopyala'}</span>
                          </button>
                        )}
                        <button
                          onClick={() => {
                            const updated = [...dismissedNotifications, ...activePromos.map(p => p.id)];
                            setDismissedNotifications(updated);
                            localStorage.setItem('alaa_dismissed_notifications', JSON.stringify(updated));
                          }}
                          className="bg-slate-100 hover:bg-slate-200 text-slate-500 text-[10px] font-bold p-2 px-2.5 rounded-xl transition cursor-pointer"
                          title={lang === 'ar' ? 'إخفاء' : 'Gizle'}
                        >
                          <i className="fas fa-times"></i>
                        </button>
                      </div>
                    </div>
                  )}
                    
                    {/* Main Content Area: Deep Dive OR Card List */}
                    {selectedOrderDetail ? (
                      <div className="space-y-5 text-start animate-fade-in">
                        
                        {/* Top Navigation Back Action */}
                        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3">
                          <button
                            type="button"
                            onClick={() => setSelectedOrderDetail(null)}
                            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition flex items-center justify-center cursor-pointer"
                            title={lang === 'ar' ? 'إغلاق التفاصيل' : 'Kapat'}
                          >
                            <i className="fas fa-times text-xs"></i>
                          </button>
                          
                          <span className="text-xs text-slate-400 font-mono font-bold">
                            {lang === 'ar' ? 'تفاصيل الطلب' : 'Sipariş Detayı'} #{selectedOrderDetail.id}
                          </span>
                        </div>

                        {/* 1. Header Banner & Actions */}
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 md:p-5 shadow-2xs space-y-3">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-mono font-black text-slate-900 text-base md:text-lg">
                                  {lang === 'ar' ? 'رقم التسليم:' : 'Sipariş No:'} <span className="text-orange-600">{selectedOrderDetail.id}</span>
                                </h3>
                                {getConfirmationStatusBadge(selectedOrderDetail.confirmed)}
                              </div>
                              <p className="text-xs text-slate-400 font-medium mt-1">
                                {lang === 'ar' ? 'تاريخ الطلب:' : 'Sipariş Tarihi:'} {formatDateArTr(selectedOrderDetail.date, lang)}
                              </p>
                            </div>

                            <div className="flex items-center gap-2 flex-wrap self-start sm:self-center">
                              <button
                                type="button"
                                onClick={() => setActiveInvoiceOrder(selectedOrderDetail)}
                                className="bg-orange-500 hover:bg-orange-600 active:scale-95 text-white font-extrabold text-xs px-4 py-2.5 rounded-xl transition flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                              >
                                <i className="fas fa-file-invoice text-xs"></i>
                                <span>{lang === 'ar' ? 'عرض الفاتورة 📄' : 'Faturayı Görüntüle 📄'}</span>
                              </button>

                              {['delivery', 'delivered'].includes(selectedOrderDetail.status) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setComplaintModalOrder(selectedOrderDetail);
                                    setComplaintSubject('');
                                    setComplaintMessage('');
                                  }}
                                  className="bg-red-50 hover:bg-red-100 text-red-700 font-extrabold text-xs px-4 py-2.5 rounded-xl border border-red-200 transition flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                                >
                                  <i className="fas fa-exclamation-triangle text-xs text-red-600"></i>
                                  <span>{lang === 'ar' ? 'تقديم شكوى ⚠️' : 'Şikayet Oluştur ⚠️'}</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Tracking Number Callout (if available) */}
                          {selectedOrderDetail.trackingNumber && (
                            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex items-center gap-3">
                                <i className="fas fa-barcode text-amber-600 text-xl shrink-0"></i>
                                <div>
                                  <span className="text-[10px] text-slate-500 font-bold uppercase block">
                                    {lang === 'ar' ? 'رقم تتبع الشحنة الحصري:' : 'Kargo Takip Numarası:'}
                                  </span>
                                  <strong className="text-amber-900 font-mono font-black text-sm">{selectedOrderDetail.trackingNumber}</strong>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  if (selectedOrderDetail.trackingNumber) {
                                    navigator.clipboard.writeText(selectedOrderDetail.trackingNumber);
                                    setCopiedTrackingId(selectedOrderDetail.id);
                                    setTimeout(() => setCopiedTrackingId(null), 2000);
                                  }
                                }}
                                className="bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-xs px-3.5 py-1.5 rounded-lg transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs self-start sm:self-auto"
                              >
                                <i className={`fas ${copiedTrackingId === selectedOrderDetail.id ? 'fa-check' : 'fa-copy'} text-xs`}></i>
                                <span>{copiedTrackingId === selectedOrderDetail.id ? (lang === 'ar' ? 'تم النسخ ✅' : 'Kopyalandı ✅') : (lang === 'ar' ? 'نسخ رقم التتبع' : 'Kopyala')}</span>
                              </button>
                            </div>
                          )}

                          {/* Estimated Dates Summary Strip */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
                            <div className="bg-orange-50/60 border border-orange-100 rounded-xl p-3 flex items-center gap-3">
                              <i className="fas fa-truck text-orange-500 text-base shrink-0"></i>
                              <div>
                                <span className="text-[10px] text-slate-400 font-bold uppercase block">{lang === 'ar' ? 'تاريخ التسليم المتوقع:' : 'Tahmini Teslimat:'}</span>
                                <strong className="text-slate-800 font-black">{formatDateArTr(selectedOrderDetail.date, lang)}</strong>
                              </div>
                            </div>

                            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3 flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3">
                                <i className="fas fa-shipping-fast text-slate-500 text-base shrink-0"></i>
                                <div>
                                  <span className="text-[10px] text-slate-400 font-bold uppercase block">{lang === 'ar' ? 'شركة الشحن:' : 'Kargo Firması:'}</span>
                                  <strong className="text-slate-800 font-black">Yurtiçi Kargo / Aras</strong>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  addToast(
                                    `🚚 الشحنة رقم TR-${selectedOrderDetail.id} في الطريق بين المراكز اللوجستية`,
                                    `🚚 ${selectedOrderDetail.id} nolu kargonuz yolda`
                                  );
                                }}
                                className="bg-orange-500 hover:bg-orange-600 active:scale-95 text-white font-black text-xs px-4 py-2.5 rounded-xl transition flex items-center justify-center gap-1.5 shadow-xs cursor-pointer self-start sm:self-center"
                              >
                                <i className="fas fa-search-location text-xs"></i>
                                <span>{lang === 'ar' ? 'أين حمولتي؟ 🚚' : 'Kargom Nerede? 🚚'}</span>
                              </button>
                            </div>
                          </div>

                          {/* Visual Order Status Tracker Stepper in Details View */}
                          {(() => {
                            const hasCustomFile = Boolean(selectedOrderDetail.items?.some(item => item.fileUrl || item.customDesignUrl || item.designFileUrl));

                            const stepperStages = hasCustomFile ? [
                              { key: 'received', labelAr: 'تم استلام الطلب', labelTr: 'Sipariş Alındı', icon: 'fa-file-invoice' },
                              { key: 'review', labelAr: 'التصميم', labelTr: 'Tasarım', icon: 'fa-palette' },
                              { key: 'production', labelAr: 'التجهيز والطباعة', labelTr: 'Baskı & Hazırlık', icon: 'fa-print' },
                              { key: 'delivery', labelAr: 'الشحن', labelTr: 'Kargo', icon: 'fa-truck' },
                              { key: 'delivered', labelAr: 'التسليم', labelTr: 'Teslim Edildi', icon: 'fa-check-circle' }
                            ] : [
                              { key: 'received', labelAr: 'تم استلام الطلب', labelTr: 'Sipariş Alındı', icon: 'fa-file-invoice' },
                              { key: 'production', labelAr: 'التجهيز والطباعة', labelTr: 'Baskı & Hazırlık', icon: 'fa-print' },
                              { key: 'delivery', labelAr: 'الشحن', labelTr: 'Kargo', icon: 'fa-truck' },
                              { key: 'delivered', labelAr: 'التسليم', labelTr: 'Teslim Edildi', icon: 'fa-check-circle' }
                            ];

                            const getStepperCurrentIdx = (status: string, hasFile: boolean) => {
                              const s = status || 'received';
                              if (hasFile) {
                                if (s === 'delivered') return 4;
                                if (s === 'delivery' || s === 'packaging') return 3;
                                if (s === 'production') return 2;
                                if (s === 'review') return 1;
                                return 0;
                              } else {
                                if (s === 'delivered') return 3;
                                if (s === 'delivery' || s === 'packaging') return 2;
                                if (s === 'production' || s === 'review') return 1;
                                return 0;
                              }
                            };

                            const currentStepIdx = getStepperCurrentIdx(selectedOrderDetail.status, hasCustomFile);
                            const maxStepIdx = stepperStages.length - 1;
                            const progressPercent = Math.min(100, Math.round((currentStepIdx / maxStepIdx) * 100));

                            return (
                              <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-4 md:p-5 my-3 text-start">
                                <h4 className="font-black text-xs text-slate-800 uppercase tracking-wider mb-3 flex items-center justify-between">
                                  <span className="flex items-center gap-2">
                                    <i className="fas fa-route text-orange-500"></i>
                                    {lang === 'ar' ? 'متبع حالة الطلب الفوري:' : 'Sipariş Durumu Takibi:'}
                                  </span>
                                  <span className="text-[10px] bg-amber-100 text-amber-800 font-black px-2.5 py-0.5 rounded-full font-mono">
                                    {lang === 'ar' ? getCustomerStage(selectedOrderDetail.status).labelAr : getCustomerStage(selectedOrderDetail.status).labelTr}
                                  </span>
                                </h4>
                                
                                <div className="flex items-center justify-between relative max-w-3xl mx-auto px-2 pt-2 pb-1">
                                  {/* Track Background Line */}
                                  <div className="absolute top-6 left-6 right-6 h-1 bg-slate-200 rounded-full z-0" />
                                  <div 
                                    className="absolute top-6 rtl:right-6 ltr:left-6 h-1 bg-gradient-to-r from-amber-500 via-blue-500 to-emerald-500 rounded-full z-0 transition-all duration-500" 
                                    style={{ width: `${progressPercent}%` }}
                                  />

                                  {stepperStages.map((stage, sIdx) => {
                                    const isPassed = sIdx < currentStepIdx;
                                    const isCurrent = sIdx === currentStepIdx;

                                    return (
                                      <div key={stage.key} className="flex flex-col items-center relative z-10 space-y-1.5 text-center">
                                        <div className={`w-9 h-9 md:w-10 md:h-10 rounded-full flex items-center justify-center text-xs md:text-sm font-black transition-all duration-300 shadow-2xs ${
                                          isPassed 
                                            ? 'bg-emerald-600 text-white ring-4 ring-emerald-100' 
                                            : isCurrent 
                                            ? 'bg-amber-500 text-white ring-4 ring-amber-100 scale-110 animate-bounce' 
                                            : 'bg-white text-slate-400 border-2 border-slate-200'
                                        }`}>
                                          <i className={`fas ${isPassed ? 'fa-check' : stage.icon}`}></i>
                                        </div>
                                        <span className={`text-[10px] md:text-[11px] max-w-[90px] leading-snug ${
                                          isCurrent ? 'font-black text-amber-600' : isPassed ? 'font-extrabold text-slate-800' : 'font-medium text-slate-400'
                                        }`}>
                                          {lang === 'ar' ? stage.labelAr : stage.labelTr}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })()}
                        </div>

                        {/* 4. Grouped Order Items List */}
                        <div className="bg-white border border-slate-200 rounded-2xl p-4 md:p-5 shadow-2xs space-y-4">
                          <h4 className="font-black text-xs text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-2.5 flex justify-between items-center">
                            <span>{lang === 'ar' ? 'محتويات و تفاصيل المنتجات:' : 'Sipariş Edilen Ürünler:'}</span>
                            <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-mono">
                              {selectedOrderDetail.items?.length || 1} {lang === 'ar' ? 'عنصر' : 'Ürün'}
                            </span>
                          </h4>

                          <div className="divide-y divide-slate-100">
                            {selectedOrderDetail.items?.map((item, idx) => (
                              <div key={idx} className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                                <div className="flex items-center gap-3.5 min-w-0">
                                  <div className="w-16 h-16 md:w-20 md:h-20 rounded-xl border border-slate-200 overflow-hidden bg-slate-50 shrink-0 flex items-center justify-center p-1">
                                    <img 
                                      src={item.image || defaultPrintFallbackImg} 
                                      alt={item.productName}
                                      className="w-full h-full object-cover rounded-lg"
                                      loading="lazy"
                                      decoding="async"
                                      width={80}
                                      height={80}
                                      onError={(e) => {
                                        (e.target as HTMLElement).setAttribute('src', defaultPrintFallbackImg);
                                      }}
                                    />
                                  </div>

                                  <div className="space-y-1 text-start">
                                    <h5 className="font-black text-slate-800 text-xs md:text-sm leading-snug line-clamp-2">
                                      {item.productName}
                                    </h5>
                                    
                                    <div className="flex items-center gap-2 text-[11px] text-slate-500 font-medium flex-wrap">
                                      <span className="bg-slate-100 px-2 py-0.5 rounded text-slate-700 font-mono font-bold">
                                        {lang === 'ar' ? 'الكمية:' : 'Miktar:'} {item.quantity || 1}
                                      </span>
                                      {item.variantName && (
                                        <span className="bg-orange-50 text-orange-700 border border-orange-200/60 px-2 py-0.5 rounded font-bold">
                                          {item.variantName}
                                        </span>
                                      )}
                                    </div>

                                    {item.note && (
                                      <p className="text-[10px] text-slate-400 italic">
                                        {lang === 'ar' ? 'ملاحظة:' : 'Not:'} {item.note}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                <div className="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto gap-2 shrink-0 border-t sm:border-t-0 border-slate-100 pt-2 sm:pt-0">
                                  <span dir="ltr" className="font-mono font-black text-orange-600 text-sm md:text-base inline-block">
                                    {(item.price || 0).toLocaleString('en-US')} ₺
                                  </span>

                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4 animate-fade-in text-start">
                            {/* Date Filter Dropdown */}
                            <div className="w-full sm:w-auto shrink-0">
                              <select
                                value={orderDateFilter}
                                onChange={(e) => setOrderDateFilter(e.target.value as any)}
                                className="w-full sm:w-auto bg-white border border-slate-200/90 text-slate-700 font-extrabold text-xs rounded-xl px-3 py-2 outline-none focus:border-orange-500 transition cursor-pointer"
                              >
                                <option value="all">{lang === 'ar' ? '📅 جميع التواريخ' : '📅 Tüm Tarihler'}</option>
                                <option value="30days">{lang === 'ar' ? 'آخر 30 يوم' : 'Son 30 Gün'}</option>
                                <option value="6months">{lang === 'ar' ? 'آخر 6 أشهر' : 'Son 6 Ay'}</option>
                                <option value="12months">{lang === 'ar' ? 'آخر 12 شهر' : 'Son 12 Ay'}</option>
                              </select>
                            </div>

                          {/* Status Tabs Row */}
                          <div className="flex items-center gap-2 text-xs font-bold overflow-x-auto scrollbar-none pt-0.5">
                            <button
                              type="button"
                              onClick={() => setOrderStatusTab('all')}
                              className={`px-3.5 py-1.5 rounded-xl transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
                                orderStatusTab === 'all'
                                  ? 'bg-orange-600 text-white shadow-2xs font-black'
                                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200'
                              }`}
                            >
                              <i className="fas fa-list text-[10px]"></i>
                              <span>{lang === 'ar' ? 'الكل' : 'Tümü'}</span>
                              <span className={`text-[11px] px-1.5 py-0.2 rounded-full font-mono ${orderStatusTab === 'all' ? 'bg-white/30 text-white' : 'bg-slate-200 text-slate-700'}`}>
                                {myPersonalOrders.length}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setOrderStatusTab('processing')}
                              className={`px-3.5 py-1.5 rounded-xl transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
                                orderStatusTab === 'processing'
                                  ? 'bg-amber-500 text-white shadow-2xs font-black'
                                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200'
                              }`}
                            >
                              <i className="fas fa-cogs text-[10px]"></i>
                              <span>{lang === 'ar' ? 'قيد المعالجة' : 'İşlenenler'}</span>
                              <span className={`text-[11px] px-1.5 py-0.2 rounded-full font-mono ${orderStatusTab === 'processing' ? 'bg-white/30 text-white' : 'bg-slate-200 text-slate-700'}`}>
                                {myPersonalOrders.filter(o => o.status !== 'cancelled' && o.status !== 'delivered').length}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setOrderStatusTab('cancelled')}
                              className={`px-3.5 py-1.5 rounded-xl transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
                                orderStatusTab === 'cancelled'
                                  ? 'bg-red-600 text-white shadow-2xs font-black'
                                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200'
                              }`}
                            >
                              <i className="fas fa-ban text-[10px]"></i>
                              <span>{lang === 'ar' ? 'ملغاة' : 'İptal Edilenler'}</span>
                              <span className={`text-[11px] px-1.5 py-0.2 rounded-full font-mono ${orderStatusTab === 'cancelled' ? 'bg-white/30 text-white' : 'bg-slate-200 text-slate-700'}`}>
                                {myPersonalOrders.filter(o => o.status === 'cancelled').length}
                              </span>
                            </button>
                          </div>

                        {/* Orders List */}
                        <div className="p-4 space-y-4">
                          {myPersonalOrders.length === 0 ? (
                            <div className="text-center py-12 text-slate-400 space-y-3">
                              <i className="fas fa-box-open text-4xl text-slate-300"></i>
                              <p className="text-xs font-bold text-slate-600">
                                {lang === 'ar' ? 'لا توجد لديك طلبات حتى الآن' : 'Henüz siparişiniz bulunmamaktadır'}
                              </p>
                            </div>
                          ) : (
                            myPersonalOrders.map((order) => (
                              <div key={order.id} className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-3 hover:border-orange-300 transition text-start">
                                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2 border-b border-slate-100 pb-2.5">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono font-black text-xs text-slate-800">{order.id}</span>
                                    <span className="text-[10px] text-slate-400 font-mono">{formatDateArTr(order.date, lang)}</span>
                                  </div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span dir="ltr" className="font-mono font-black text-orange-600 text-xs">{order.totalAmount} ₺</span>
                                    {telegramBotUsername && (
                                      <a
                                        href={`https://t.me/${encodeURIComponent(telegramBotUsername)}?start=${encodeURIComponent(order.id)}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 font-bold text-[11px] px-2.5 py-1 rounded-lg transition flex items-center gap-1 cursor-pointer"
                                        title={lang === 'ar' ? 'استلام تحديثات هذا الطلب فوراً عبر بوت تيليجرام' : 'Telegram üzerinden anlık sipariş bildirimi al'}
                                      >
                                        <i className="fab fa-telegram-plane text-xs"></i>
                                        <span>{lang === 'ar' ? 'إشعارات تيليجرام' : 'Telegram Takip'}</span>
                                      </a>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setSelectedOrderDetail(order)}
                                      className="bg-slate-100 hover:bg-orange-50 hover:text-orange-600 text-slate-700 font-bold text-[11px] px-2.5 py-1 rounded-lg transition cursor-pointer"
                                    >
                                      {lang === 'ar' ? 'التفاصيل' : 'Detaylar'}
                                    </button>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-1">
                                  {order.items?.map((item, idx) => (
                                    <div key={idx} className="flex items-center gap-2 shrink-0 bg-slate-50 p-1.5 rounded-lg border border-slate-150">
                                      <img
                                        src={item.image || defaultPrintFallbackImg}
                                        alt={item.productName}
                                        className="w-8 h-8 object-cover rounded" loading="lazy" decoding="async"  width={32} height={32}/>
                                      <span className="text-[10px] font-bold text-slate-700 truncate max-w-[100px]">{item.productName}</span>
                                    </div>
                                  ))}
                                </div>

                                {order.proofDesignUrl && /^https?:\/\//i.test(order.proofDesignUrl.trim()) && (
                                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-bold text-amber-900">
                                      {lang === 'ar' ? '🎨 بروفا التصميم بانتظار اعتمادك:' : '🎨 Tasarım Onayınızı Bekliyor:'}
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <a
                                        href={order.proofDesignUrl.trim()}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] py-1 px-2.5 rounded-lg"
                                      >
                                        {lang === 'ar' ? 'معاينة البروفا' : 'Tasarımı Gör'}
                                      </a>
                                      {order.proofDesignStatus !== 'approved' && (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            const updated = orders.map(o => o.id === order.id ? { ...o, proofDesignStatus: 'approved' as const } : o);
                                            setOrders(updated);
                                            localStorage.setItem('alaa_orders', JSON.stringify(updated));
                                            await updateOrderFieldsInFirestore(order.id, { proofDesignStatus: 'approved' });
                                            playStatusUpdateSound();
                                            addToast('🎉 تم اعتماد بروفا التصميم بنجاح!', '🎉 Tasarım onaylandı!');
                                          }}
                                          className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[10px] py-1 px-2.5 rounded-lg"
                                        >
                                          {lang === 'ar' ? 'اعتماد ✔️' : 'Onayla ✔️'}
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* 2. TRANSACTIONS / STEPPER TRACKING TAB PANEL */}
                {dashboardTab === 'transactions' && (
                  <div className="space-y-6 animate-fade-in text-start">
                    {searchedOrder ? (
                      <div id="stepper-tracking-view" className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden animate-fade-in text-start">
                        {/* Stepper Header */}
                        <div className="p-5 bg-slate-900 text-white flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                          <div>
                            <span className="bg-amber-400 text-slate-900 text-[11px] font-black px-2 py-0.5 rounded uppercase">
                              {lang === 'ar' ? 'مسار تتبع الطلب النشط' : 'AKTİF SİPARİŞ CANLI TAKİBİ'}
                            </span>
                            <h3 className="text-base font-black font-mono mt-1 flex items-center gap-2">
                              <span>{searchedOrder.id}</span>
                              <span className="text-xs bg-white/10 px-2.5 py-0.5 rounded-full text-slate-300">
                                {formatDateArTr(searchedOrder.date, lang)}
                              </span>
                            </h3>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setActiveInvoiceOrder(searchedOrder)}
                              className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                            >
                              <i className="fas fa-file-invoice"></i>
                              <span>{lang === 'ar' ? 'عرض الفاتورة الضريبية 🧾' : 'Faturayı Görüntüle 🧾'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setSearchedOrder(null)}
                              className="bg-slate-800 text-slate-400 hover:text-white p-2 rounded-xl text-xs transition cursor-pointer"
                            >
                              <i className="fas fa-times"></i>
                            </button>
                          </div>
                        </div>

                        {/* Timeline */}
                        <div className="p-6 bg-slate-50/50 space-y-4 text-start">
                          <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider">
                            {lang === 'ar' ? 'تاريخ التحديثات المباشرة للطلب' : 'Sipariş Süreç Detayları'}
                          </h4>
                          <div className="space-y-4 relative border-r border-slate-200 pe-5">
                            {CUSTOMER_STATUS_STAGES.map((stage, idx) => {
                              const activeIdx = getCustomerStageIndex(searchedOrder.status);
                              const isPastOrCurrent = idx <= activeIdx;
                              if (!isPastOrCurrent) return null;

                              return (
                                <div key={stage.key} className="relative flex gap-4 text-xs text-start">
                                  <div className="absolute right-0 translate-x-1/2 w-2 h-2 bg-slate-900 rounded-full mt-1.5" />
                                  <div className="flex-1">
                                    <span className="font-bold text-slate-800 block">
                                      {lang === 'ar' ? stage.labelAr : stage.labelTr}
                                    </span>
                                    <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                                      {idx === 0 && (lang === 'ar' ? 'طلبك في أيدٍ أمينة! جارٍ مراجعة التصميم، الطباعة والتجهيز النهائي للتغليف.' : 'Siparişiniz hazırlanıyor: Tasarım kontrolü, baskı ve paketleme işlemleri yürütülüyor.')}
                                      {idx === 1 && (lang === 'ar' ? 'خرجت الشحنة! طلبك الآن مع مندوب التوصيل أو شركة الشحن وفي طريقه إليك.' : 'Kuryemiz teslimat veya kargo için yola çıkmıştır.')}
                                      {idx === 2 && (lang === 'ar' ? 'تم تسليم الطلب بنجاح! شكراً لثقتكم بمطبعة علاء ريكلام. ✓' : 'Siparişiniz başarıyla teslim edilmiştir! ✓')}
                                    </p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-4">
                        <div className="w-16 h-16 bg-blue-50 text-slate-900 flex items-center justify-center rounded-full mx-auto text-2xl">
                          <i className="fas fa-route"></i>
                        </div>
                        <div>
                          <h3 className="font-black text-slate-800 text-sm">
                            {lang === 'ar' ? 'لم تقم بتحديد طلب لتتبعه حالياً' : 'Takip Edilecek Sipariş Seçilmedi'}
                          </h3>
                          <p className="text-slate-400 text-xs mt-1 max-w-md mx-auto">
                            {lang === 'ar' 
                              ? 'يرجى الانتقال للوحة التحكم والضغط على زر "التفاصيل" بجانب أي طلب نشط لمشاهدة جميع خطوات الإنتاج بدقة.'
                              : 'Üretim ve baskı aşamalarını izlemek için Panelim sekmesinden siparişinizin yanındaki "Detaylar" butonuna tıklayın.'}
                          </p>
                        </div>
                        {myPersonalOrders.length > 0 && (
                          <div className="max-w-md mx-auto border-t border-slate-100 pt-4 text-start space-y-2">
                            <span className="text-[10px] uppercase font-bold text-slate-400">{lang === 'ar' ? 'أو اختر أحد طلباتك النشطة مباشرة:' : 'Veya aktif siparişlerinizden birini seçin:'}</span>
                            <div className="space-y-1.5">
                              {myPersonalOrders.slice(0, 3).map(o => (
                                <button
                                  key={o.id}
                                  onClick={() => handleSelectOrder(o)}
                                  className="w-full bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-slate-900 p-2.5 rounded-xl border border-slate-100 transition text-xs font-mono font-bold flex justify-between items-center"
                                >
                                  <span>{o.id} - {formatDateArTr(o.date, lang)}</span>
                                  <i className="fas fa-chevron-left text-[10px]"></i>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                  </div>
                )}

                {/* 2.5. COUPONS WALLET TAB PANEL */}
                {dashboardTab === 'coupons' && (
                  <CouponsPage
                    lang={lang}
                    coupons={coupons || []}
                    onAddCouponCode={onAddCouponCode}
                    onNavigateToShop={(coupon) => {
                      if (onNavigateToShop) {
                        onNavigateToShop(coupon);
                      } else {
                        setPage('shop');
                      }
                    }}
                  />
                )}

                {/* 2.6. NOTIFICATIONS & ORDER UPDATES (ISOLATED VIEW) */}
                {dashboardTab === 'notifications' && currentUser && (
                  <div className="bg-white rounded-3xl border border-slate-200/95 shadow-sm p-4 sm:p-6 space-y-5 animate-fade-in text-start">
                    {/* Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-orange-50 border border-orange-100 text-orange-600 flex items-center justify-center text-lg shrink-0 shadow-2xs">
                          <i className="fas fa-bell"></i>
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm sm:text-base font-black text-slate-900">
                              {lang === 'ar' ? 'مركز الإشعارات وتحديثات الطلبات' : 'Sipariş Bildirimleri & Duyurular'}
                            </h3>
                            {profileVisiblePromos.length > 0 && (
                              <span className="bg-orange-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full font-mono">
                                {profileVisiblePromos.length}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {lang === 'ar' 
                              ? 'تابع أحدث إشعارات حالات طلباتك، أرقام التتبع، والعروض الحصرية المخصصة لك في مكان واحد.' 
                              : 'Sipariş süreçleri, kargo takip numaraları ve size özel kampanyalar.'}
                          </p>
                        </div>
                      </div>

                      {/* Header Actions: Clear (Single click: مسح) */}
                      {profileVisiblePromos.length > 0 && (
                        <button
                          type="button"
                          onClick={handleClearAllNotificationsInProfile}
                          disabled={isClearingNotifs}
                          className="px-3 py-1.5 bg-slate-50 hover:bg-red-50 text-slate-500 hover:text-red-600 text-xs font-bold rounded-xl border border-slate-200/80 transition flex items-center gap-1.5 cursor-pointer active:scale-95 shrink-0 disabled:opacity-50"
                          title={lang === 'ar' ? 'مسح' : 'Temizle'}
                        >
                          <i className="far fa-trash-alt text-xs"></i>
                          <span>{isClearingNotifs ? '...' : (lang === 'ar' ? 'مسح' : 'Temizle')}</span>
                        </button>
                      )}
                    </div>

                    {/* Search & Filter Controls */}
                    <div className="space-y-4">
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                        {/* Search Bar */}
                        <div className="relative flex-1">
                          <i className="fas fa-search absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none rtl:right-3.5 rtl:left-auto"></i>
                          <input
                            type="text"
                            value={notifSearchQuery}
                            onChange={(e) => setNotifSearchQuery(e.target.value)}
                            placeholder={lang === 'ar' ? 'ابحث برقم الطلب (مثل 934018)، أو النص، أو كود الخصم...' : 'Sipariş no, metin veya kupon kodu ile ara...'}
                            className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl pe-9 ps-8 py-2.5 focus:bg-white focus:border-orange-500 focus:outline-none transition shadow-2xs placeholder:text-slate-400"
                          />
                          {notifSearchQuery && (
                            <button
                              type="button"
                              onClick={() => setNotifSearchQuery('')}
                              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs p-1"
                            >
                              <i className="fas fa-times-circle"></i>
                            </button>
                          )}
                        </div>

                        {/* Filter Chips */}
                        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 shrink-0">
                          <button
                            type="button"
                            onClick={() => setNotifFilter('all')}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
                              notifFilter === 'all'
                                ? 'bg-orange-500 text-white shadow-xs'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {lang === 'ar' ? 'الكل' : 'Tümü'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setNotifFilter('orders')}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
                              notifFilter === 'orders'
                                ? 'bg-orange-500 text-white shadow-xs'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            <i className="fas fa-box text-[10px]"></i>
                            <span>{lang === 'ar' ? 'الطلبات' : 'Siparişler'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setNotifFilter('promos')}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
                              notifFilter === 'promos'
                                ? 'bg-orange-500 text-white shadow-xs'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            <i className="fas fa-gift text-[10px]"></i>
                            <span>{lang === 'ar' ? 'العروض' : 'Kampanyalar'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Notifications Cards Grid / List */}
                      <div className="space-y-3 pt-1">
                        {profileVisiblePromos.length === 0 ? (
                          <div className="text-center py-16 px-4 bg-slate-50/50 rounded-2xl border border-dashed border-slate-200 space-y-3">
                            <div className="w-16 h-16 rounded-full bg-slate-100 text-slate-300 flex items-center justify-center mx-auto text-2xl">
                              <i className="far fa-bell-slash"></i>
                            </div>
                            <div>
                              <h4 className="text-sm font-black text-slate-700">
                                {notifSearchQuery.trim()
                                  ? (lang === 'ar' ? `لا توجد إشعارات تطابق بحثك: "${notifSearchQuery}"` : `"${notifSearchQuery}" ile eşleşen bildirim bulunamadı`)
                                  : (lang === 'ar' ? 'لا توجد إشعارات حالياً' : 'Henüz bir bildiriminiz yok')}
                              </h4>
                              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                                {lang === 'ar'
                                  ? 'أي تحديث جديد لطلبياتك أو عروض مميزة ستصلك هنا مباشرة مع إشعار صوتي وفوري.'
                                  : 'Siparişlerinizin yeni durumları ve özel teklifler anında bu alanda listelenecektir.'}
                              </p>
                            </div>
                          </div>
                        ) : (
                          profileVisiblePromos.map((promo) => {
                            const isOrder = promo.id?.startsWith('status-') || promo.id?.startsWith('ship-') || promo.titleAr?.includes('طلب') || promo.orderId;
                            const isShip = promo.id?.startsWith('ship-');
                            const orderMatch = (promo.titleAr || '').match(/#(\w+)/) || (promo.bodyAr || '').match(/\((\w+)\)/);
                            const extractedOrderId = promo.orderId || (orderMatch ? orderMatch[1] : null);

                            return (
                              <div
                                key={promo.id}
                                className={`p-4 rounded-2xl border transition-all flex flex-col gap-3 ${
                                  isShip
                                    ? 'bg-sky-50/30 border-sky-200/70 hover:border-sky-300'
                                    : isOrder
                                      ? 'bg-amber-50/30 border-amber-200/70 hover:border-amber-300'
                                      : 'bg-orange-50/20 border-orange-200/70 hover:border-orange-300'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div className="flex items-start gap-3 min-w-0">
                                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-sm shrink-0 shadow-2xs ${
                                      isShip
                                        ? 'bg-sky-100 text-sky-600'
                                        : isOrder
                                          ? 'bg-amber-100 text-amber-600'
                                          : 'bg-orange-100 text-orange-600'
                                    }`}>
                                      <i className={isShip ? 'fas fa-truck' : isOrder ? 'fas fa-box-open' : 'fas fa-gift'}></i>
                                    </div>
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <h4 className="text-xs sm:text-sm font-black text-slate-800 leading-snug">
                                          {lang === 'ar' ? promo.titleAr : (promo.titleTr || promo.titleAr)}
                                        </h4>
                                        {promo.scheduledTime && (
                                          <span className="text-[10px] text-slate-400 font-mono">
                                            {new Date(promo.scheduledTime).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-xs text-slate-600 mt-1 leading-relaxed whitespace-pre-line">
                                        {lang === 'ar' ? promo.bodyAr : (promo.bodyTr || promo.bodyAr)}
                                      </p>
                                    </div>
                                  </div>

                                  {/* Delete Single Notification */}
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteNotificationInProfile(promo.id)}
                                    className="w-8 h-8 rounded-xl bg-white hover:bg-red-50 text-slate-400 hover:text-red-600 border border-slate-200/80 hover:border-red-200 transition flex items-center justify-center shrink-0 cursor-pointer shadow-2xs"
                                    title={lang === 'ar' ? 'حذف هذا الإشعار' : 'Bu Bildirimi Sil'}
                                  >
                                    <i className="far fa-trash-alt text-xs"></i>
                                  </button>
                                </div>

                                {/* Footer Action Links */}
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/50">
                                  {isOrder ? (
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (extractedOrderId) {
                                            setSelectedOrderDetail(extractedOrderId);
                                          }
                                          navigateToTab('orders');
                                        }}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-black transition cursor-pointer shadow-xs active:scale-95"
                                      >
                                        <i className="fas fa-bell text-[11px]"></i>
                                        <span>{lang === 'ar' ? 'عرض الإشعار' : 'Bildirimi Gör'}</span>
                                      </button>
                                    </div>
                                  ) : (promo.couponCode || promo.discountCode) ? (
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono font-black text-xs bg-white px-2.5 py-1 rounded-lg border border-orange-200 text-orange-600 shadow-2xs">
                                        {promo.couponCode || promo.discountCode}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const code = promo.couponCode || promo.discountCode;
                                          navigator.clipboard.writeText(code);
                                          const id = 'toast_' + Date.now();
                                          setNotifications(prev => [...prev, { id, textAr: 'تم نسخ كود الخصم بنجاح! 🎉', textTr: 'Kupon kodu kopyalandı! 🎉' }]);
                                          setTimeout(() => {
                                            setNotifications(prev => prev.filter(t => t.id !== id));
                                          }, 4000);
                                        }}
                                        className="px-2.5 py-1 bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold rounded-lg transition cursor-pointer"
                                      >
                                        <i className="fas fa-copy text-[10px]"></i>
                                        <span className="ms-1 rtl:mr-1">{lang === 'ar' ? 'نسخ' : 'Kopyala'}</span>
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="text-[11px] text-slate-400 font-medium">
                                      {lang === 'ar' ? 'إشعار نظام علاء ريكلام' : 'Alaa Reklam Sistem Bildirimi'}
                                    </span>
                                  )}

                                  <span className="text-[10px] text-slate-400 font-medium">
                                    {promo.scheduledTime ? new Date(promo.scheduledTime).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : ''}
                                  </span>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* 2.7. DIRECT MESSAGES & SUPPORT INBOX (ISOLATED VIEW) */}
                {(dashboardTab === 'support' || dashboardTab === 'faq') && currentUser && (
                  <div className="bg-white rounded-3xl border border-slate-200/95 shadow-sm p-4 sm:p-6 space-y-4 animate-fade-in text-start flex flex-col h-[580px]">
                    {/* Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4 shrink-0">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-blue-50 border border-blue-100 text-blue-600 flex items-center justify-center text-lg shrink-0 shadow-2xs">
                          <i className="fas fa-comments"></i>
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm sm:text-base font-black text-slate-900">
                              {lang === 'ar' ? 'صندوق الرسائل والمحادثة المباشرة' : 'Mesaj Kutusu & Canlı Destek'}
                            </h3>
                            {supportMessages.length > 0 && (
                              <span className="bg-blue-100 text-blue-800 text-[10px] font-black px-2 py-0.5 rounded-full font-mono">
                                {supportMessages.length}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            {lang === 'ar' 
                              ? 'محادثة فورية مباشرة مع قسم المبيعات والمطبعة للإجابة عن كافة استفساراتك.' 
                              : 'Satış ve üretim ekibimizle anında canlı mesajlaşma ve destek.'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-100 text-emerald-800 shrink-0 self-start sm:self-auto">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                        <span className="text-xs font-bold">{lang === 'ar' ? 'فريق خدمة العملاء متصل الآن' : 'Destek Ekibi Çevrimiçi'}</span>
                      </div>
                    </div>

                    {/* Chat Messages Log */}
                    <div className="flex-1 overflow-y-auto space-y-4 pe-2 text-start min-h-0 py-2">
                      {supportMessages.length === 0 ? (
                        <div className="text-center py-20 text-slate-400 space-y-3">
                          <div className="w-16 h-16 bg-slate-50 text-slate-300 rounded-full flex items-center justify-center mx-auto border border-dashed border-slate-200">
                            <i className="fas fa-comments text-2xl"></i>
                          </div>
                          <p className="text-xs font-bold text-slate-600">{lang === 'ar' ? 'أهلاً بك في صندوق الرسائل والدعم المباشر!' : 'Canlı desteğe hoş geldiniz!'}</p>
                          <p className="text-[11px] text-slate-400 max-w-xs mx-auto leading-normal">{lang === 'ar' ? 'أرسل لنا أي استفسار بخصوص منتجاتنا، الأسعار، أو تفاصيل طلباتك وسنجيبك فوراً.' : 'Ürünlerimiz, fiyatlar veya siparişleriniz hakkında dilediğinizi yazın, anında cevaplayalım.'}</p>
                        </div>
                      ) : (
                        supportMessages.map((msg) => {
                          const isMe = msg.senderId === currentUser.id;
                          return (
                            <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} space-y-1 max-w-[85%] ${isMe ? 'ml-auto' : 'mr-auto'}`}>
                              <span className="text-[11px] font-black text-slate-400 px-1">
                                {isMe ? (lang === 'ar' ? 'أنت' : 'Sen') : (lang === 'ar' ? 'الدعم الفني' : 'Destek Ekibi')}
                              </span>
                              <div className={`rounded-2xl px-4 py-2.5 text-xs leading-relaxed shadow-xs ${isMe ? 'bg-slate-900 text-white rounded-tr-none' : 'bg-slate-100 text-slate-800 rounded-tl-none'}`}>
                                {msg.text}
                              </div>
                              <span className="text-[11px] text-slate-400 font-mono px-1">
                                {new Date(msg.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - {new Date(msg.timestamp).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Chat Input Form */}
                    <form onSubmit={handleSendSupportMsgFromDashboard} className="flex gap-2 pt-3 border-t border-slate-100 shrink-0">
                      <input
                        type="text"
                        required
                        value={newSupportMsg}
                        onChange={(e) => setNewSupportMsg(e.target.value)}
                        placeholder={lang === 'ar' ? 'اكتب رسالتك أو استفسارك هنا بوضوح...' : 'Mesajınızı buraya yazın...'}
                        className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 outline-none focus:border-blue-600 focus:bg-white transition text-xs text-slate-800"
                        disabled={isSendingSupportMsg}
                      />
                      <button
                        type="submit"
                        disabled={isSendingSupportMsg}
                        className="bg-blue-600 hover:bg-blue-700 text-white px-5 h-11 rounded-xl flex items-center justify-center gap-2 transition active:scale-95 disabled:opacity-50 shrink-0 cursor-pointer shadow-xs text-xs font-bold"
                      >
                        {isSendingSupportMsg ? (
                          <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                        ) : (
                          <>
                            <span>{lang === 'ar' ? 'إرسال' : 'Gönder'}</span>
                            <i className="fas fa-paper-plane text-xs"></i>
                          </>
                        )}
                      </button>
                    </form>
                  </div>
                )}

                {/* 3. PROFILE SETTINGS TAB PANEL */}
                {dashboardTab === 'profile' && (
                  <div className="bg-white rounded-2xl md:rounded-3xl border border-slate-200/90 shadow-xs p-3.5 sm:p-6 space-y-3 animate-fade-in text-start">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-8 h-8 rounded-xl bg-orange-50 border border-orange-100 text-orange-600 flex items-center justify-center text-xs shrink-0">
                          <i className="far fa-user"></i>
                        </span>
                        <div className="min-w-0">
                          <h3 className="font-black text-slate-900 text-xs sm:text-base truncate">{lang === 'ar' ? 'بياناتي الشخصية والعناوين' : 'Hesap ve Profil Ayarları'}</h3>
                          <p className="text-slate-400 text-[10px] sm:text-xs truncate">{lang === 'ar' ? 'تعديل بياناتك الشخصية وعناوين شحن فواتيرك' : 'Kişisel bilgilerinizi ve fatura adresinizi güncelleyin.'}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => navigateToTab('password')}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-orange-50 hover:bg-orange-100 text-orange-600 border border-orange-200/80 rounded-xl text-[11px] font-bold transition cursor-pointer shrink-0 active:scale-95"
                        title={lang === 'ar' ? 'تغيير كلمة المرور' : 'Şifre Değiştir'}
                      >
                        <i className="fas fa-lock text-[10px] text-orange-500"></i>
                        <span>{lang === 'ar' ? 'تغيير كلمة المرور' : 'Şifre Değiştir'}</span>
                      </button>
                    </div>

                    <div className="pt-0.5">
                      <UnifiedAddressForm
                        values={{
                          fullName: profileName,
                          phone: profilePhone,
                          email: profileEmail,
                          countryCode: selectedCountryCode || 'TR',
                          city: profileCity,
                          district: profileDistrict,
                          neighborhood: profileNeighborhood,
                          street: profileStreet,
                          buildingNo: profileBuildingNo,
                          doorNo: profileDoorNo,
                          fullAddress: profileAddress
                        }}
                        onChange={(updated) => {
                          setProfileName(updated.fullName);
                          setProfileLastName('');
                          setProfilePhone(updated.phone);
                          if (updated.email) setProfileEmail(updated.email);
                          if (updated.countryCode) setSelectedCountryCode(updated.countryCode);
                          setProfileCity(updated.city);
                          setProfileDistrict(updated.district);
                          setProfileNeighborhood(updated.neighborhood);
                          setProfileStreet(updated.street || '');
                          setProfileBuildingNo(updated.buildingNo || '');
                          setProfileDoorNo(updated.doorNo || '');
                          setProfileAddress(updated.fullAddress);
                        }}
                        lang={lang}
                        showEmail={true}
                        isEmailReadOnly={false}
                        showSaveButton={true}
                        saveButtonText={lang === 'ar' ? 'حفظ التغييرات 💾' : 'Bilgileri Kaydet 💾'}
                        onSave={handleUpdateProfile}
                        isLoading={isSavingProfile}
                      />

                      {profileSuccess && (
                        <div className="mt-4 p-3.5 bg-emerald-50 border border-emerald-100 rounded-xl text-emerald-800 text-xs font-bold animate-fade-in flex items-start gap-2">
                          <i className="fas fa-check-circle text-emerald-600 text-sm shrink-0 mt-0.5"></i>
                          <div>{profileSuccess}</div>
                        </div>
                      )}

                      {profileError && (
                        <div className="mt-4 p-3.5 bg-rose-50 border border-rose-100 rounded-xl text-rose-800 text-xs font-bold animate-shake flex items-start gap-2">
                          <i className="fas fa-exclamation-circle text-rose-600 text-sm shrink-0 mt-0.5"></i>
                          <div>{profileError}</div>
                        </div>
                      )}
                    </div>

                    {/* Marketing Emails Opt-in / Unsubscribe Toggle */}
                    <div className="mt-6 pt-5 border-t border-slate-200/80">
                      <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 text-start">
                          <h4 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5 leading-snug">
                            <i className="fas fa-envelope-open-text text-orange-600 text-xs"></i>
                            <span>{lang === 'ar' ? 'استلام العروض والبريد التسويقي' : 'Kampanya ve Pazarlama E-postaları'}</span>
                          </h4>
                          <p className="text-[11px] text-slate-600 leading-relaxed max-w-xl">
                            {lang === 'ar'
                              ? 'يمكنك تفعيل أو إلغاء اشتراكك في رسائل العروض الترويجية في أي وقت (إشعارات الطلبات والفواتير الأساسية تبقى مفعلة).'
                              : 'Promosyon ve indirim e-postaları aboneliğinizi istediğiniz زمان açıp kapatabilirsiniz.'}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={isTogglingMarketingEmails}
                          onClick={handleToggleMarketingEmails}
                          className={`shrink-0 px-4 py-2.5 rounded-xl font-bold text-xs transition cursor-pointer inline-flex items-center justify-center gap-1.5 border ${
                            marketingEmailsEnabled
                              ? 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                          }`}
                        >
                          <i className={`fas ${marketingEmailsEnabled ? 'fa-bell-slash text-rose-500' : 'fa-bell'} text-[11px]`}></i>
                          <span>
                            {marketingEmailsEnabled
                              ? (lang === 'ar' ? 'إلغاء الاشتراك (Unsubscribe)' : 'Aboneliği İptal Et')
                              : (lang === 'ar' ? 'إعادة تفعيل الاشتراك' : 'Aboneliği Etkinleştir')}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Account Deletion Danger Zone */}
                    <div className="mt-4 pt-4 border-t border-slate-200/80">
                      <div className="bg-rose-50/70 border border-rose-200/80 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 text-start">
                          <h4 className="text-xs sm:text-sm font-black text-rose-900 flex items-center gap-1.5">
                            <i className="fas fa-user-slash text-rose-600 text-xs"></i>
                            <span>{lang === 'ar' ? 'إدارة الحساب — حذف الحساب نهائياً' : 'Hesap Yönetimi — Hesabı Kalıcı Olarak Sil'}</span>
                          </h4>
                          <p className="text-[11px] text-rose-800/80 leading-relaxed max-w-xl">
                            {currentUser.isAdmin || (currentUser.role && ['super_admin', 'admin', 'sales', 'production', 'finance', 'support', 'content_manager', 'warehouse', 'accountant', 'cashier', 'designer', 'marketing'].includes(currentUser.role))
                              ? (lang === 'ar'
                                  ? 'حسابات الإدارة والموظفين محمية من الحذف الذاتي. لإغلاق الحساب يرجى التواصل مع المدير العام.'
                                  : 'Yönetici ve personel hesapları kendi kendine silmeye karşı korumalıdır.')
                              : (lang === 'ar'
                                  ? 'سيؤدي هذا الإجراء إلى حذف حسابك، ملفك الشخصي، السلة، والمفضلة نهائياً ولا يمكن التراجع عنه.'
                                  : 'Bu işlem hesabınızı, profilinizi, sepetinizi ve favorilerinizi kalıcı olarak siler ve geri alınamaz.')}
                          </p>
                        </div>
                        {!(currentUser.isAdmin || (currentUser.role && ['super_admin', 'admin', 'sales', 'production', 'finance', 'support', 'content_manager', 'warehouse', 'accountant', 'cashier', 'designer', 'marketing'].includes(currentUser.role))) && (
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteAccountError(null);
                              setDeleteConfirmText('');
                              setDeleteAccountPassword('');
                              setShowDeleteAccountModal(true);
                            }}
                            className="shrink-0 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs transition cursor-pointer shadow-2xs inline-flex items-center justify-center gap-1.5"
                          >
                            <i className="fas fa-trash-alt text-[11px]"></i>
                            <span>{lang === 'ar' ? 'حذف حسابي' : 'Hesabımı Sil'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* 4. PAYMENTS & INVOICES TAB PANEL */}
                {dashboardTab === 'payments' && (
                  <div className="animate-fade-in text-start">
                    
                    {/* Tax Invoice Archive List (Full Width) */}
                    <div className="w-full bg-white rounded-3xl border border-slate-200/95 shadow-sm p-6 space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <h3 className="font-black text-slate-800 text-base flex items-center gap-2">
                          <i className="fas fa-file-invoice-dollar text-orange-500"></i>
                          <span>{lang === 'ar' ? 'الفواتير' : 'Faturalar'}</span>
                        </h3>
                      </div>

                      {myPersonalOrders.length === 0 ? (
                        <div className="p-8 text-center text-slate-400 text-xs">
                          {lang === 'ar' ? 'لم تصدر أي فاتورة لحسابك بعد.' : 'Henüz adınıza düzenlenmiş fatura bulunmamaktadır.'}
                        </div>
                      ) : (
                        <div className="space-y-2.5 text-start">
                          {myPersonalOrders.map((order) => (
                            <div 
                              key={order.id}
                              className="p-3.5 bg-slate-50/70 border border-slate-100 rounded-2xl flex justify-between items-center hover:bg-slate-50 transition"
                            >
                              <div className="space-y-1">
                                <span className="font-mono text-xs font-black block text-slate-800">
                                  {order.invoiceId || `INV-${String(order.id || '').replace('#', '')}`}
                                </span>
                                <span className="text-[10px] text-slate-400 font-mono">
                                  {formatDateArTr(order.date, lang)} | {(order.totalAmount || 0).toLocaleString('en-US')} ₺
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                                  order.confirmed ? 'bg-emerald-50 text-emerald-600 border border-emerald-150' : 'bg-rose-50 text-rose-600 border border-rose-150'
                                }`}>
                                  {order.confirmed ? (lang === 'ar' ? 'مؤكد 🟢' : 'Onaylandı 🟢') : (lang === 'ar' ? 'معلق ⚠️' : 'Onaysız ⚠️')}
                                </span>
                                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                                  order.paymentStatus === 'paid' ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'
                                }`}>
                                  {order.paymentStatus === 'paid' ? (lang === 'ar' ? 'مدفوعة' : 'Ödendi') : (lang === 'ar' ? 'معلقة' : 'Bekliyor')}
                                </span>
                                <button
                                  onClick={() => setActiveInvoiceOrder(order)}
                                  className="bg-slate-900 hover:bg-slate-900 text-white font-bold text-[10px] px-3 py-1.5 rounded-lg transition"
                                >
                                  {lang === 'ar' ? 'استعراض الفاتورة 🧾' : 'Fatura Göster 🧾'}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                  </div>
                )}

                {/* LOYALTY POINTS TAB PANEL */}
                {(dashboardTab as string) === 'loyalty' && (
                  <div className="space-y-6 animate-fade-in text-start">
                    {/* Loyalty Hero Banner */}
                    <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
                      <div className="absolute top-0 right-0 translate-x-1/3 -translate-y-1/3 w-72 h-72 bg-white/10 rounded-full blur-2xl pointer-events-none"></div>
                      
                      <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6">
                        <div className="space-y-2 text-center md:text-start">
                          <div className="inline-flex items-center gap-2 bg-white/20 backdrop-blur-md px-3.5 py-1 rounded-full text-xs font-bold text-amber-100 border border-white/20">
                            <span>🎁</span>
                            <span>{lang === 'ar' ? 'نظام مكافآت ونقاط الولاء' : 'Sadakat Puan Sistemi'}</span>
                          </div>
                          <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
                            {lang === 'ar' ? 'رصيد نقاط الولاء الخاصة بك' : 'Sadakat Puan Bakiyeniz'}
                          </h2>
                          <p className="text-amber-100 text-xs sm:text-sm max-w-md">
                            {lang === 'ar'
                              ? 'اكسب 5% نقاط ولاء استرداد نقدي مع كل طلب مطبوعات، واستبدلها فوراً بخصومات مالية في السلة أو عند الدفع!'
                              : 'Her baskı siparişinizde %5 sadakat puanı kazanın, sepette veya ödeme adımında anında indirime dönüştürün!'}
                          </p>
                        </div>

                        <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-2xl p-5 text-center min-w-[200px] shadow-inner">
                          <p className="text-amber-100 text-[11px] font-bold uppercase tracking-wider">
                            {lang === 'ar' ? 'إجمالي النقاط النشطة' : 'Toplanan Aktif Puan'}
                          </p>
                          <p className="text-4xl font-black font-mono my-1 tracking-tight">
                            {currentUser?.loyaltyPoints ?? 0} <span className="text-lg">pts</span>
                          </p>
                          <div className="bg-white text-orange-600 font-extrabold text-xs py-1 px-3 rounded-full inline-block mt-1 shadow-xs">
                            {(currentUser?.loyaltyPoints ?? 0) === 0
                              ? (lang === 'ar' ? 'لا توجد نقاط بعد 🎁' : 'Henüz puan yok 🎁')
                              : (lang === 'ar' 
                                  ? `تساوي خصم ${Math.floor((currentUser?.loyaltyPoints ?? 0) / 10)} TL 💰`
                                  : `${Math.floor((currentUser?.loyaltyPoints ?? 0) / 10)} TL İndirime Değer 💰`)}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Loyalty Tier Progress & Benefits Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="bg-white rounded-2xl p-5 border border-slate-200/95 shadow-2xs space-y-3">
                        <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold text-lg">
                          🥉
                        </div>
                        <h4 className="font-extrabold text-slate-900 text-sm">
                          {lang === 'ar' ? 'العضوية البرونزية' : 'Bronz Üye'}
                        </h4>
                        <p className="text-xs text-slate-500">
                          {lang === 'ar' ? 'عند التسجيل والطلب الأول (0 - 100 نقطة). استرداد 5% نقاط.' : 'Kayıt ve ilk siparişte. %5 puan iadesi.'}
                        </p>
                      </div>

                      <div className="bg-white rounded-2xl p-5 border border-slate-200/95 shadow-2xs space-y-3">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center font-bold text-lg">
                          🥈
                        </div>
                        <h4 className="font-extrabold text-slate-900 text-sm">
                          {lang === 'ar' ? 'العضوية الفضية' : 'Gümüş Üye'}
                        </h4>
                        <p className="text-xs text-slate-500">
                          {lang === 'ar' ? 'من 100 إلى 500 نقطة. استرداد 7% نقاط + شحن مجاني دائم.' : '100 - 500 puan arası. %7 puan + ücretsiz kargo.'}
                        </p>
                      </div>

                      <div className="bg-white rounded-2xl p-5 border border-slate-200/95 shadow-2xs space-y-3">
                        <div className="w-10 h-10 rounded-xl bg-yellow-100 text-yellow-700 flex items-center justify-center font-bold text-lg">
                          🥇
                        </div>
                        <h4 className="font-extrabold text-slate-900 text-sm">
                          {lang === 'ar' ? 'العضوية الذهبية VIP' : 'Altın VIP Üye'}
                        </h4>
                        <p className="text-xs text-slate-500">
                          {lang === 'ar' ? 'أكثر من 500 نقطة. استرداد 10% نقاط + أولوية الطباعة والتجهيز السريع.' : '500+ puan. %10 puan + öncelikli baskı.'}
                        </p>
                      </div>
                    </div>

                    {/* How to Earn Points Section */}
                    <div className="bg-white rounded-3xl p-6 border border-slate-200/95 shadow-xs space-y-4">
                      <h3 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                        <i className="fas fa-coins text-amber-500"></i>
                        <span>{lang === 'ar' ? 'كيف تجمع وتكسب المزيد من النقاط؟' : 'Nasıl Daha Fazla Puan Kazanırsınız?'}</span>
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="flex gap-3 items-start p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                          <div className="w-8 h-8 rounded-lg bg-orange-100 text-orange-600 flex items-center justify-center font-bold shrink-0">
                            <i className="fas fa-shopping-bag text-xs"></i>
                          </div>
                          <div>
                            <h5 className="font-bold text-slate-800 text-xs">{lang === 'ar' ? 'شراء المطبوعات والتصاميم' : 'Sipariş Verin'}</h5>
                            <p className="text-[11px] text-slate-500 mt-0.5">{lang === 'ar' ? 'احصل على 5% استرداد نقدي كنقاط فور كل طلب.' : 'Her siparişte %5 sadakat puanı kazanın.'}</p>
                          </div>
                        </div>
                        <div className="flex gap-3 items-start p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
                          <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center font-bold shrink-0">
                            <i className="fas fa-star text-xs"></i>
                          </div>
                          <div>
                            <h5 className="font-bold text-slate-800 text-xs">{lang === 'ar' ? 'تقييم طلباتك بعد الاستلام' : 'Siparişi Değerlendirin'}</h5>
                            <p className="text-[11px] text-slate-500 mt-0.5">{lang === 'ar' ? 'احصل على 20 نقطة مجانية لكل تقييم منتج.' : 'Değerlendirme başına +20 puan.'}</p>
                          </div>
                        </div>
                      </div>

                      <div className="pt-2 text-center">
                        <button
                          type="button"
                          onClick={() => setPage('shop')}
                          className="bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-black text-xs px-6 py-3 rounded-2xl shadow-md transition cursor-pointer active:scale-95 inline-flex items-center gap-2"
                        >
                          <i className="fas fa-shopping-cart"></i>
                          <span>{lang === 'ar' ? 'تصفح المتجر واكسب نقاطاً الآن 🛍️' : 'Mağazayı Gezin ve Puan Kazanın 🛍️'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* SAVED CARDS TAB PANEL (DISABLED UNTIL CERTIFIED PSP IS CONNECTED) */}
                {dashboardTab === 'saved-cards' && (
                  <div className="bg-white rounded-3xl border border-slate-200 p-8 text-center space-y-3 animate-fade-in">
                    <i className="fas fa-university text-3xl text-orange-500"></i>
                    <h3 className="font-black text-slate-900 text-sm">
                      {lang === 'ar' ? 'الدفع متاح حالياً عبر الحوالة البنكية أو Western Union' : 'Ödemeler şu anda Banka Havalesi / EFT veya Western Union ile yapılmaktadır'}
                    </h3>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      {lang === 'ar'
                        ? 'حرصاً على أعلى معايير الأمان المالي، لا نقوم بتخزين أي بطاقات بنكية في المتصفح أو قاعدة البيانات.'
                        : 'Finansal güvenliğiniz için tarayıcıda veya veritabanında hiçbir kart bilgisi saklanmamaktadır.'}
                    </p>
                  </div>
                )}

                {/* 5. CHANGE PASSWORD TAB PANEL */}
                {dashboardTab === 'password' && (
                  <div className="bg-white rounded-3xl border border-slate-200/95 shadow-sm p-6 md:p-8 space-y-6 animate-fade-in text-start">
                    <div>
                      <h3 className="font-black text-slate-800 text-base">{lang === 'ar' ? 'تغيير كلمة المرور' : 'Şifremi Değiştir'}</h3>
                      <p className="text-slate-400 text-xs mt-1">{lang === 'ar' ? 'احمِ حسابك عبر إنشاء كلمة مرور قوية وجديدة.' : 'Hesap güvenliğiniz için düzenli olarak şifrenizi yenileyin.'}</p>
                    </div>

                    {passwordError && (
                      <div className="p-3.5 bg-red-50 border border-red-100 rounded-xl text-red-600 text-xs leading-relaxed font-bold">
                        <i className="fas fa-exclamation-circle ms-1.5"></i>
                        {passwordError}
                      </div>
                    )}
                    {passwordSuccess && (
                      <div className="p-3.5 bg-emerald-50 border border-emerald-100 rounded-xl text-emerald-700 text-xs leading-relaxed font-bold">
                        <i className="fas fa-check-circle ms-1.5"></i>
                        {passwordSuccess}
                      </div>
                    )}

                    <form onSubmit={handleUpdatePassword} className="space-y-4">
                      <div>
                        <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                          {lang === 'ar' ? 'كلمة المرور الحالية:' : 'Mevcut Şifre:'}
                        </label>
                        <div className="relative">
                          <input
                            type={showCurrentPassword ? "text" : "password"}
                            required
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3.5 ltr:pr-10 rtl:pl-10 outline-none focus:border-blue-600 transition"
                            placeholder="••••••••"
                          />
                          <button
                            type="button"
                            onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                            className="absolute ltr:right-3 rtl:left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition p-1 cursor-pointer"
                            title={showCurrentPassword ? (lang === 'ar' ? 'إخفاء كلمة المرور' : 'Şifreyi Gizle') : (lang === 'ar' ? 'إظهار كلمة المرور' : 'Şifreyi Göster')}
                          >
                            <i className={`fas ${showCurrentPassword ? 'fa-eye-slash' : 'fa-eye'} text-sm`}></i>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                            {lang === 'ar' ? 'كلمة المرور الجديدة:' : 'Yeni Şifre:'}
                          </label>
                          <div className="relative">
                            <input
                              type={showNewPassword ? "text" : "password"}
                              required
                              minLength={6}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3.5 ltr:pr-10 rtl:pl-10 outline-none focus:border-blue-600 transition"
                              placeholder="••••••••"
                            />
                            <button
                              type="button"
                              onClick={() => setShowNewPassword(!showNewPassword)}
                              className="absolute ltr:right-3 rtl:left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition p-1 cursor-pointer"
                              title={showNewPassword ? (lang === 'ar' ? 'إخفاء كلمة المرور' : 'Şifreyi Gizle') : (lang === 'ar' ? 'إظهار كلمة المرور' : 'Şifreyi Göster')}
                            >
                              <i className={`fas ${showNewPassword ? 'fa-eye-slash' : 'fa-eye'} text-sm`}></i>
                            </button>
                          </div>
                        </div>
                        <div>
                          <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                            {lang === 'ar' ? 'تأكيد كلمة المرور الجديدة:' : 'Yeni Şifre (Tekrar):'}
                          </label>
                          <div className="relative">
                            <input
                              type={showConfirmPassword ? "text" : "password"}
                              required
                              minLength={6}
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3.5 ltr:pr-10 rtl:pl-10 outline-none focus:border-blue-600 transition"
                              placeholder="••••••••"
                            />
                            <button
                              type="button"
                              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                              className="absolute ltr:right-3 rtl:left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition p-1 cursor-pointer"
                              title={showConfirmPassword ? (lang === 'ar' ? 'إخفاء كلمة المرور' : 'Şifreyi Gizle') : (lang === 'ar' ? 'إظهار كلمة المرور' : 'Şifreyi Göster')}
                            >
                              <i className={`fas ${showConfirmPassword ? 'fa-eye-slash' : 'fa-eye'} text-sm`}></i>
                            </button>
                          </div>
                        </div>
                      </div>

                      <button
                        type="submit"
                        className="bg-slate-900 hover:bg-slate-900 text-white font-black text-xs px-6 py-3 rounded-xl transition"
                      >
                        {lang === 'ar' ? 'تحديث كلمة المرور 🔐' : 'Şifreyi Güncelle 🔐'}
                      </button>
                    </form>
                  </div>
                )}

                {/* 6. LIVE TRACKING TAB PANEL */}
                {dashboardTab === 'tracking' && (
                  <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 md:p-8 space-y-6 animate-fade-in text-start">
                    <div>
                      <h3 className="font-black text-slate-800 text-base">{lang === 'ar' ? 'حالة الطلب والمتابعة المباشرة 🗺️' : 'Sipariş Durumu & Canlı Takip 🗺️'}</h3>
                      <p className="text-slate-400 text-xs mt-1">{lang === 'ar' ? 'تتبع مراحل تصميم وإنتاج وشحن مطبوعاتك خطوة بخطوة وبدقة متناهية.' : 'Siparişlerinizin tasarım, baskı, üretim ve sevkiyat aşamalarını canlı izleyin.'}</p>
                    </div>

                    {myPersonalOrders.length === 0 ? (
                      <div className="text-center py-10 space-y-4">
                        <div className="w-16 h-16 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
                          <i className="fas fa-route text-2xl"></i>
                        </div>
                        <p className="text-slate-500 text-xs">{lang === 'ar' ? 'ليس لديك أي طلبات سابقة لتتبعها.' : 'Takip edilecek herhangi bir siparişiniz bulunmamaktadır.'}</p>
                        <button onClick={() => setPage('shop')} className="bg-orange-500 hover:bg-orange-600 text-white text-xs font-black px-5 py-2.5 rounded-xl transition">
                          {lang === 'ar' ? 'ابدأ طلبك الأول الآن 🛍️' : 'İlk Siparişi Başlat 🛍️'}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-6">
                        {/* Selector for Orders if user has multiple orders */}
                        {myPersonalOrders.length > 1 && (
                          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 bg-slate-50 p-4 rounded-2xl border border-slate-200/60">
                            <div>
                              <span className="text-[10px] text-slate-400 font-bold block mb-1">{lang === 'ar' ? 'اختر الطلب الذي ترغب بتتبعه:' : 'Takip etmek istediğiniz siparişi seçin:'}</span>
                              <span className="text-xs font-bold text-slate-700">{lang === 'ar' ? `لديك ${myPersonalOrders.length} طلبات متاحة` : `${myPersonalOrders.length} siparişiniz mevcut`}</span>
                            </div>
                            <select
                              value={selectedTrackingOrderId}
                              onChange={(e) => setSelectedTrackingOrderId(e.target.value)}
                              className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-200 cursor-pointer"
                            >
                              {myPersonalOrders.map((order) => (
                                <option key={order.id} value={order.id}>
                                  {lang === 'ar' ? `طلب #${order.id.slice(0, 8)}... (${order.date})` : `Sipariş #${order.id.slice(0, 8)}... (${order.date})`}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        {/* Timeline for Selected Order */}
                        {(() => {
                          const order = myPersonalOrders.find(o => o.id === selectedTrackingOrderId) || myPersonalOrders[0];
                          if (!order) return null;

                          // Map order status to timeline steps
                          const statuses: { key: string; labelAr: string; labelTr: string; descAr: string; descTr: string; icon: string }[] = [
                            { key: 'received', labelAr: 'قيد المراجعة', labelTr: 'Sipariş Alındı / İncelemede', descAr: 'وصلنا طلبك بنجاح وجاري المراجعة والتدقيق الفني', descTr: 'Siparişiniz sisteme ulaştı, teknik inceleme bekleniyor', icon: 'fa-file-invoice' },
                            { key: 'review', labelAr: 'في التصميم', labelTr: 'Tasarım Aşamasında', descAr: 'مهندسونا يراجعون جودة الملفات والأبعاد بدقة ويجهزون التصميم', descTr: 'Grafikerler kontrol ve tasarım dosyalarınızı hazırlıyor', icon: 'fa-palette' },
                            { key: 'production', labelAr: 'جاري الطباعة والإنتاج', labelTr: 'Baskı & Üretimde', descAr: 'تم نقل تصميمك إلى ماكينات الطباعة والقص الحديثة للإنتاج الفوري', descTr: 'Tasarımınız son teknoloji baskı makinelerimizde üretiliyor', icon: 'fa-print' },
                            { key: 'packaging', labelAr: 'جاهز للشحن (التغليف)', labelTr: 'Kargoya Hazır / Paketleme', descAr: 'تم الانتهاء وجاري تغليف طلبك بأرقى معايير الأمان لحمايته أثناء الشحن', descTr: 'Ürünleriniz darbelere karşı dayanıklı ambalajlarla paketleniyor', icon: 'fa-box' },
                            { key: 'delivery', labelAr: 'جاري التوصيل والشحن', labelTr: 'Kargo / Dağıtımda', descAr: 'تم تسليم الشحنة لشركة التوصيل وهي في طريقها إلى عنوانك المسجل', descTr: 'Siparişiniz kuryeye teslim edildi, adresinize geliyor', icon: 'fa-truck' },
                            { key: 'delivered', labelAr: 'تم التسليم بنجاح', labelTr: 'Teslim Edildi', descAr: 'تم استلام الطلب وتركيبه، شكراً لثقتكم بنا! ✓', descTr: 'Siparişiniz başarıyla teslim edildi ve tamamlandı! ✓', icon: 'fa-home' },
                          ];

                          const currentStatusIndex = statuses.findIndex(s => s.key === order.status);
                          
                          return (
                            <div className="space-y-6">
                              
                              {/* Order Metadata summary card */}
                              <div className="bg-gradient-to-r from-slate-50 to-slate-100 rounded-2xl border border-slate-200/80 p-5 flex flex-wrap items-center justify-between gap-4">
                                <div>
                                  <span className="text-[10px] text-slate-400 font-bold block">{lang === 'ar' ? 'رقم تتبع الشحنة:' : 'Takip Numarası:'}</span>
                                  <span className="text-xs font-extrabold text-slate-800 font-mono">{order.id}</span>
                                </div>
                                <div>
                                  <span className="text-[10px] text-slate-400 font-bold block">{lang === 'ar' ? 'تاريخ الإنشاء:' : 'Oluşturma Tarihi:'}</span>
                                  <span className="text-xs font-extrabold text-slate-800">{order.date}</span>
                                </div>
                                <div>
                                  <span className="text-[10px] text-slate-400 font-bold block">{lang === 'ar' ? 'قيمة الفاتورة:' : 'Fatura Tutarı:'}</span>
                                  <span dir="ltr" className="text-xs font-black text-orange-600">{order.totalAmount} TL</span>
                                </div>
                                <div>
                                  <span className="text-[10px] text-slate-400 font-bold block mb-1">{lang === 'ar' ? 'الحالة المباشرة 🟢:' : 'Canlı Durum 🟢:'}</span>
                                  <span className={`inline-flex items-center gap-1.5 text-[11px] font-black px-3 py-1 rounded-full animate-pulse border ${
                                    order.status === 'delivered' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                                    order.status === 'delivery' ? 'bg-blue-50 text-blue-700 border-blue-200' :
                                    order.status === 'packaging' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                                    order.status === 'production' ? 'bg-brand-soft text-brand-strong border-brand-border' :
                                    order.status === 'review' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                                    'bg-blue-50 text-blue-700 border-blue-200'
                                  }`}>
                                    <span className="w-1.5 h-1.5 rounded-full bg-current animate-ping"></span>
                                    <span>
                                      {lang === 'ar' ? (
                                        order.status === 'received' ? 'قيد المراجعة' :
                                        order.status === 'review' ? 'في التصميم' :
                                        order.status === 'production' ? 'جاري الطباعة والإنتاج' :
                                        order.status === 'packaging' ? 'جاهز للشحن (التغليف)' :
                                        order.status === 'delivery' ? 'جاري التوصيل والشحن' :
                                        order.status === 'delivered' ? 'تم التسليم بنجاح' : order.status
                                      ) : (
                                        order.status === 'received' ? 'Sipariş Alındı / İncelemede' :
                                        order.status === 'review' ? 'Tasarım Aşamasında' :
                                        order.status === 'production' ? 'Baskı & Üretimde' :
                                        order.status === 'packaging' ? 'Kargoya Hazır / Paketleme' :
                                        order.status === 'delivery' ? 'Kargo / Dağıtımda' :
                                        order.status === 'delivered' ? 'Teslim Edildi' : order.status
                                      )}
                                    </span>
                                  </span>
                                </div>
                                <div>
                                  <span className="text-[10px] text-slate-400 font-bold block">{lang === 'ar' ? 'تحديث تلقائي:' : 'Otomatik Güncelleme:'}</span>
                                  <span className="text-[10px] font-black text-emerald-600 flex items-center gap-1">
                                    <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-ping"></span>
                                    {lang === 'ar' ? 'مباشر الآن' : 'Canlı Aktif'}
                                  </span>
                                </div>
                              </div>

                              {/* 🌟 3-Stage Highly Attractive Visual Progress Bar (Order Tracking) */}
                              {(() => {
                                // Define the 3 major shipment path stages requested
                                const trackingStages = [
                                  {
                                    id: 0,
                                    key: 'processing',
                                    labelAr: 'قيد المعالجة',
                                    labelTr: 'İşleniyor / Hazırlanıyor',
                                    descAr: 'طلبك في معامل علاء ريكلام: يتم تصميمه، طباعته وتغليفه بأعلى معايير الجودة.',
                                    descTr: 'Siparişiniz atölyemizde: Tasarlanıyor, basılıyor ve özenle paketleniyor.',
                                    icon: 'fa-gears',
                                    activeColor: 'from-amber-500 to-orange-500',
                                    glowBg: 'bg-amber-500/10',
                                    borderColor: 'border-amber-200'
                                  },
                                  {
                                    id: 1,
                                    key: 'in_transit',
                                    labelAr: 'في الطريق',
                                    labelTr: 'Yolda / Dağıtımda',
                                    descAr: 'خرجت الشحنة! طلبك الآن مع كابتن التوصيل الداخلي أو شركة الشحن وهو في طريقه إليك.',
                                    descTr: 'Kargo yola çıktı! Siparişiniz kuryemizde veya kargo firmasında, adresinize ulaştırılıyor.',
                                    icon: 'fa-truck-fast',
                                    activeColor: 'from-blue-500 to-indigo-600',
                                    glowBg: 'bg-blue-500/10',
                                    borderColor: 'border-blue-200'
                                  },
                                  {
                                    id: 2,
                                    key: 'delivered',
                                    labelAr: 'تم التسليم',
                                    labelTr: 'Teslim Edildi',
                                    descAr: 'تم تسليم الطلب وتأكيد الاستلام بنجاح. سعداء بخدمتكم وتجميل أعمالكم!',
                                    descTr: 'Sipariş teslim edildi ve onaylandı. Size hizmet vermekten ve işinizi güzelleştirmekten mutluyuz!',
                                    icon: 'fa-circle-check',
                                    activeColor: 'from-emerald-500 to-teal-600',
                                    glowBg: 'bg-emerald-500/10',
                                    borderColor: 'border-emerald-200'
                                  }
                                ];

                                // Map order status to one of the 3 stages
                                let activeStageIndex = 0; // Processing (received, review, production, packaging)
                                if (order.status === 'delivery') {
                                  activeStageIndex = 1; // In transit
                                } else if (order.status === 'delivered') {
                                  activeStageIndex = 2; // Delivered
                                }

                                // Percentage width for the progress bar fill
                                const progressPercentage = activeStageIndex === 0 ? 15 : activeStageIndex === 1 ? 60 : 100;

                                return (
                                  <div className="bg-white rounded-3xl border border-slate-100 p-6 shadow-sm space-y-6 relative overflow-hidden animate-fade-in">
                                    {/* Accent background decoration */}
                                    <div className="absolute top-0 right-0 w-32 h-32 bg-slate-50 rounded-full blur-2xl -z-10 opacity-60"></div>
                                    
                                    {/* Header */}
                                    <div className="flex justify-between items-center border-b border-slate-100 pb-4">
                                      <div className="flex items-center gap-2.5">
                                        <div className="w-8 h-8 rounded-xl bg-orange-500/10 text-orange-600 flex items-center justify-center">
                                          <i className="fas fa-route text-sm animate-pulse"></i>
                                        </div>
                                        <div className="text-start">
                                          <h4 className="text-xs font-black text-slate-800">
                                            {lang === 'ar' ? 'تتبع مسار الشحنة المباشر' : 'Canlı Kargo Takip Hattı'}
                                          </h4>
                                          <p className="text-[10px] text-slate-400 font-bold mt-0.5">
                                            {lang === 'ar' ? 'تحديث فوري لمراحل التوصيل' : 'Anlık teslimat aşamaları güncellenmektedir'}
                                          </p>
                                        </div>
                                      </div>
                                      <div className="bg-slate-50 text-slate-600 border border-slate-100 px-3 py-1 rounded-xl text-[10px] font-black font-mono">
                                        {progressPercentage}% {lang === 'ar' ? 'مكتمل' : 'Tamamlandı'}
                                      </div>
                                    </div>

                                    {/* 3-Step Visual Progress Bar */}
                                    <div className="relative pt-6 pb-2 px-1">
                                      {/* Outer track bar background */}
                                      <div className="absolute left-6 right-6 top-[42px] h-2 bg-slate-100 rounded-full z-0"></div>
                                      
                                      {/* Animated colored filled bar */}
                                      <div 
                                        className="absolute left-6 top-[42px] h-2 bg-gradient-to-r from-orange-500 via-blue-500 to-emerald-500 rounded-full z-0 transition-all duration-1000 ease-out"
                                        style={{ width: `calc(${progressPercentage}% - 12px)` }}
                                      ></div>

                                      {/* Steps Row */}
                                      <div className="flex justify-between items-center relative z-10">
                                        {trackingStages.map((stage) => {
                                          const isCompleted = stage.id < activeStageIndex;
                                          const isActive = stage.id === activeStageIndex;
                                          const isPending = stage.id > activeStageIndex;

                                          return (
                                            <div key={stage.id} className="flex flex-col items-center flex-1">
                                              {/* Node circle */}
                                              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all duration-500 border ${
                                                isActive 
                                                  ? `bg-gradient-to-br ${stage.activeColor} text-white shadow-lg ring-4 ring-slate-100 scale-110 border-transparent` 
                                                  : isCompleted 
                                                    ? 'bg-emerald-500 text-white border-transparent shadow-xs' 
                                                    : 'bg-white text-slate-300 border-slate-200 hover:border-slate-300 shadow-2xs'
                                              }`}>
                                                {isCompleted ? (
                                                  <i className="fas fa-check text-xs font-black"></i>
                                                ) : (
                                                  <i className={`fas ${stage.icon} text-sm ${isActive ? 'animate-bounce' : ''}`}></i>
                                                )}
                                              </div>

                                              {/* Step label */}
                                              <span className={`text-xs font-black mt-3 text-center transition-colors duration-300 ${
                                                isActive 
                                                  ? 'text-slate-800 font-extrabold scale-105' 
                                                  : isCompleted 
                                                    ? 'text-emerald-600' 
                                                    : 'text-slate-400'
                                              }`}>
                                                {lang === 'ar' ? stage.labelAr : stage.labelTr}
                                              </span>

                                              {/* Step Badge state */}
                                              <span className={`text-[11px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full mt-1.5 border transition-all duration-300 ${
                                                isActive 
                                                  ? 'bg-orange-50 text-orange-600 border-orange-100 animate-pulse' 
                                                  : isCompleted 
                                                    ? 'bg-emerald-50 text-emerald-600 border-emerald-100' 
                                                    : 'bg-slate-50 text-slate-400 border-slate-100'
                                              }`}>
                                                {isActive 
                                                  ? (lang === 'ar' ? 'نشط الآن' : 'Aktif') 
                                                  : isCompleted 
                                                    ? (lang === 'ar' ? 'مكتمل' : 'Tamamlandı') 
                                                    : (lang === 'ar' ? 'قيد الانتظار' : 'Bekliyor')
                                                }
                                              </span>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>

                                 {/* Live Driver Tracking Map for Local Deliveries */}
                                 {(order.shippingCarrier === 'Internal' || order.shippingCarrier === 'Internal/Driver' || order.shippingCarrier === 'Driver') ? (
                                   <div className="mt-4">
                                     <LiveTrackingMap order={order} lang={lang} />
                                   </div>
                                 ) : null}

                              </div>
                              );
                            })()}
                              {/* Fast communication button */}
                              <div className="flex justify-end pt-2">
                                <button
                                  type="button"
                                  onClick={() => setDashboardTab('support')}
                                  className="bg-slate-900 hover:bg-slate-900 text-white text-xs font-black py-3 px-5 rounded-xl transition flex items-center gap-2"
                                >
                                  <i className="fas fa-comments text-amber-400"></i>
                                  <span>{lang === 'ar' ? 'هل لديك استفسار؟ تواصل مع المهندس المسؤول 💬' : 'Sorunuz mu var? Sorumlu Mühendisle Görüşün 💬'}</span>
                                </button>
                              </div>

                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                )}

                {/* 7. FAVORITES TAB PANEL */}
                {dashboardTab === 'favorites' && (
                  <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 md:p-8 space-y-6 animate-fade-in text-start">
                    <div>
                      <h3 className="font-black text-slate-800 text-base">{lang === 'ar' ? 'المفضّلات والمحفوظات ❤️' : 'Beğendiğim Ürünler ❤️'}</h3>
                      <p className="text-slate-400 text-xs mt-1">{lang === 'ar' ? 'منتجاتك ولوحاتك المفضلة التي قمت بحفظها للطلب اللاحق بلمسة واحدة.' : 'Daha sonra kolayca sipariş vermek için favorilerinize eklediğiniz ürünler.'}</p>
                    </div>

                    {(() => {
                      const favoritedProducts = PRODUCTS_DB.filter(p => favorites.includes(p.id));
                      if (favoritedProducts.length === 0) {
                        return (
                          <div className="text-center py-14 space-y-4">
                            <div className="w-16 h-16 rounded-full bg-rose-50 flex items-center justify-center mx-auto text-rose-500 shadow-inner">
                              <i className="fas fa-heart text-2xl animate-pulse"></i>
                            </div>
                            <h4 className="font-black text-slate-800 text-base">{lang === 'ar' ? 'المس القلب' : 'Kalbe Dokunun'}</h4>
                            <p className="text-slate-500 text-xs leading-relaxed max-w-md mx-auto">{lang === 'ar' ? 'احتفظ بكل ما يعجبك في مكان واحد؛ وتلقَّ إشعارات عن أيّ خصومات على مفضلاتك.' : 'Beğendiğiniz tüm ürünleri tek bir yerde saklayın; favorilerinizdeki indirimlerden anında haberdar olun.'}</p>
                            <button onClick={() => setPage('shop')} className="bg-brand hover:bg-orange-600 text-white text-xs font-black px-6 py-3 rounded-xl transition cursor-pointer shadow-md">
                              {lang === 'ar' ? 'متابعة التسوّق' : 'Alışverişe Devam Et'}
                            </button>
                          </div>
                        );
                      }

                      return (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {favoritedProducts.map((p) => (
                            <div 
                              key={p.id} 
                              className="border border-slate-200/90 hover:border-orange-500/60 bg-white rounded-3xl p-3.5 flex gap-3.5 transition duration-300 relative group shadow-xs hover:shadow-md items-center"
                            >
                              {/* Favorite Heart Button */}
                              <button
                                type="button"
                                onClick={() => toggleFavorite && toggleFavorite(p.id)}
                                className="absolute top-3 left-3 w-8 h-8 bg-white/95 backdrop-blur-md rounded-full flex items-center justify-center text-rose-500 border border-slate-200 hover:scale-110 active:scale-90 transition shadow-xs z-10 cursor-pointer"
                                title={lang === 'ar' ? 'إزالة من المفضلة' : 'Favorilerden Kaldır'}
                              >
                                <i className="fas fa-heart text-xs"></i>
                              </button>

                              {/* Image Section - Square 1:1 with badges */}
                              <div className="w-24 h-24 sm:w-28 sm:h-28 bg-slate-100 rounded-2xl overflow-hidden shrink-0 border border-slate-200/80 relative flex items-center justify-center">
                                <img src={getProductDefaultImage(p)} alt={p.nameAr} className="w-full h-full object-cover group-hover:scale-105 transition duration-500" referrerPolicy="no-referrer" loading="lazy" decoding="async"  width={400} height={400}/>
                                <span className="absolute bottom-1 right-1 bg-amber-500 text-slate-950 font-black text-[11px] px-1.5 py-0.5 rounded-md shadow-2xs">
                                  {lang === 'ar' ? 'توصيل سريع ⚡' : 'Hızlı Kargo ⚡'}
                                </span>
                              </div>

                              {/* Details Column - Image 3 Layout Match */}
                              <div className="flex flex-col justify-between items-start flex-grow min-w-0 pe-1">
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">
                                      ALÂ REKLAM
                                    </span>
                                    <span className="w-1 h-1 rounded-full bg-slate-300"></span>
                                    <span className="text-[10px] font-bold text-emerald-600">
                                      {lang === 'ar' ? 'متوفر بالمخزون' : 'Stokta Var'}
                                    </span>
                                  </div>

                                  <h4 className="text-xs font-black text-slate-900 line-clamp-1 mt-0.5">
                                    {lang === 'ar' ? p.nameAr : p.nameTr}
                                  </h4>

                                  <p className="text-[10px] text-slate-500 font-semibold line-clamp-1 mt-0.5">
                                    {lang === 'ar' ? p.descAr : p.descTr}
                                  </p>

                                  {/* Delivery Badge */}
                                  <div className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-600 bg-orange-50 px-2 py-0.5 rounded-md border border-orange-200/60 mt-1.5">
                                    <i className="fas fa-truck text-[11px]"></i>
                                    <span>{lang === 'ar' ? '🚚 يتوفر خيار التسليم السريع!' : '🚚 Hızlı teslimat seçeneği!'}</span>
                                  </div>
                                </div>

                                {/* Price and Action Buttons Row */}
                                <div className="flex justify-between items-center w-full mt-3 gap-2">
                                  <div dir="ltr" className="text-start">
                                    <span className="text-[10px] text-slate-400 line-through font-mono block leading-none">
                                      {(p.price * 1.25).toFixed(0)} TL
                                    </span>
                                    <span className="text-sm font-black text-slate-900 font-mono leading-snug block">
                                      {p.price} TL
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setPage('product-detail')}
                                      className="border border-slate-200 hover:bg-slate-50 text-slate-700 text-[10px] font-black px-2.5 py-1.5 rounded-xl transition cursor-pointer"
                                    >
                                      {lang === 'ar' ? 'تفاصيل' : 'Detay'}
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (addToCart) {
                                          addToCart({
                                            id: p.id,
                                            nameAr: p.nameAr,
                                            nameTr: p.nameTr,
                                            price: p.price,
                                            image: p.image,
                                            quantity: 1,
                                            options: {}
                                          });
                                          addToast(
                                            `🛒 تم إضافة "${p.nameAr}" بنجاح إلى سلتك.`,
                                            `🛒 "${p.nameTr}" başarıyla sepetinize eklendi.`
                                          );
                                        }
                                      }}
                                      className="bg-orange-500 hover:bg-orange-600 text-white text-[10px] font-black px-3 py-1.5 rounded-xl transition shadow-sm shadow-orange-500/20 active:scale-95 cursor-pointer flex items-center gap-1"
                                    >
                                      <i className="fas fa-shopping-cart text-[11px]"></i>
                                      <span>{lang === 'ar' ? 'إضافة للسلة' : 'Sepete Ekle'}</span>
                                    </button>
                                  </div>
                                </div>

                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                )}



                {/* 9. AI CHAT ASSISTANT PANEL */}
                {dashboardTab === 'ai-chat' && (
                  <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-6 md:p-8 space-y-6 animate-fade-in text-start flex flex-col h-[650px]">
                    <div>
                      <h3 className="font-black text-slate-800 text-base">{lang === 'ar' ? 'اسأل مستشار المبيعات الأستاذ علاء ✨' : 'Alâ Satış Danışmanı ✨'}</h3>
                      <p className="text-slate-400 text-xs mt-1">{lang === 'ar' ? 'مستشارك الشخصي الفوري على مدار الساعة للرد على استفسارات الأسعار والمقاسات والتصميم.' : 'Fiyatlandırma, ölçüler ve tasarımlar hakkında 7/24 anında bilgi alın.'}</p>
                    </div>

                    {/* Chat Area Container */}
                    <div className="flex-grow border border-slate-150 rounded-2xl bg-slate-50/40 overflow-y-auto p-4 space-y-4 flex flex-col">
                      {aiChatMessages.map((msg) => {
                        const isUser = msg.role === 'user';
                        return (
                          <div
                            key={msg.id}
                            className={`flex gap-3 max-w-[85%] ${isUser ? 'self-end flex-row-reverse' : 'self-start'}`}
                          >
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-2xs ${
                              isUser 
                                ? 'bg-orange-500 text-white' 
                                : 'bg-indigo-600 text-white'
                            }`}>
                              <i className={`fas ${isUser ? 'fa-user' : 'fa-magic text-xs'} text-xs`}></i>
                            </div>
                            <div className={`p-4.5 rounded-2xl text-xs leading-relaxed ${
                              isUser 
                                ? 'bg-brand text-white rounded-tr-none font-bold' 
                                : 'bg-white border border-slate-150 text-slate-800 rounded-tl-none font-medium'
                            }`}>
                              <p className="whitespace-pre-line">{msg.text}</p>
                            </div>
                          </div>
                        );
                      })}
                      {aiChatIsTyping && (
                        <div className="flex gap-3 max-w-[80%] self-start">
                          <div className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
                            <i className="fas fa-magic text-xs"></i>
                          </div>
                          <div className="bg-white border border-slate-150 p-4 rounded-2xl rounded-tl-none flex items-center gap-1.5 py-3">
                            <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></span>
                            <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></span>
                            <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></span>
                          </div>
                        </div>
                      )}
                      <div ref={aiChatEndRef} />
                    </div>

                    {/* Input bar */}
                    <form onSubmit={handleSendAiChatMessage} className="flex gap-2.5 items-center">
                      <input
                        type="text"
                        value={aiChatInput}
                        onChange={(e) => setAiChatInput(e.target.value)}
                        disabled={aiChatIsTyping}
                        placeholder={lang === 'ar' ? 'اكتب سؤالك هنا بخصوص اللوحات النيون أو المطبوعات...' : 'Neon tabela veya baskılar hakkında sorunuzu buraya yazın...'}
                        className="flex-grow bg-slate-50 border border-slate-200/90 rounded-xl p-3.5 text-xs outline-none focus:bg-white focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 transition disabled:opacity-50"
                      />
                      <button
                        type="submit"
                        disabled={aiChatIsTyping || !aiChatInput.trim()}
                        className="bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white w-12 h-12 rounded-xl flex items-center justify-center transition shrink-0 shadow-md disabled:shadow-none cursor-pointer"
                      >
                        <i className="fas fa-paper-plane text-sm"></i>
                      </button>
                    </form>
                  </div>
                )}

                {/* ==================== 10. NOTIFICATION PREFERENCES TAB ==================== */}
                {dashboardTab === 'notification-preferences' && (
                  <div className="space-y-6 animate-fade-in text-start">
                    <div className="bg-white rounded-3xl border border-slate-200/90 p-5 md:p-6 shadow-xs space-y-6">
                      
                      {/* Header */}
                      <div className="border-b border-slate-100 pb-4 flex items-center justify-between">
                        <div>
                          <h3 className="font-extrabold text-base text-slate-800 flex items-center gap-2">
                            <i className="far fa-bell text-orange-500"></i>
                            <span>{lang === 'ar' ? 'تفضيلات الإشعارات' : 'Bildirim Tercihlerim'}</span>
                          </h3>
                        </div>
                      </div>

                      {/* Notification Categories */}
                      <div className="space-y-4">
                        
                        {/* 1. Email */}
                        <div className="p-4 rounded-2xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 transition space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="bg-orange-50 text-orange-600 font-extrabold text-xs px-3 py-1 rounded-full border border-orange-200/80">
                              {lang === 'ar' ? 'البريد الإلكتروني' : 'E-posta'}
                            </span>
                            <label className="relative inline-flex items-center cursor-pointer">
                              <input
                                type="checkbox"
                                checked={notifPrefEmail}
                                onChange={(e) => setNotifPrefEmail(e.target.checked)}
                                className="sr-only peer"
                              />
                              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-500"></div>
                            </label>
                          </div>
                          <p className="text-xs text-slate-600 leading-relaxed font-medium">
                            {lang === 'ar'
                              ? 'أرغب في استلام رسائل بريد إلكترونية حول الحملات الترويجية وإعلانات البوتيك التي قد أكون مهتماً بها.'
                              : 'İlgilenebileceğim kampanyalar ve özel duyurular hakkında e-posta almak istiyorum.'}
                          </p>
                        </div>

                        {/* 2. SMS */}
                        <div className="p-4 rounded-2xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 transition space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="bg-orange-50 text-orange-600 font-extrabold text-xs px-3 py-1 rounded-full border border-orange-200/80">
                              {lang === 'ar' ? 'الرسائل القصيرة' : 'SMS'}
                            </span>
                            <label className="relative inline-flex items-center cursor-pointer">
                              <input
                                type="checkbox"
                                checked={notifPrefSms}
                                onChange={(e) => setNotifPrefSms(e.target.checked)}
                                className="sr-only peer"
                              />
                              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-500"></div>
                            </label>
                          </div>
                          <p className="text-xs text-slate-600 leading-relaxed font-medium">
                            {lang === 'ar'
                              ? 'أرغب في تلقي رسائل قصيرة (SMS) حول الحملات الترويجية ومتابعة الشحنات التي قد أهتم بها.'
                              : 'İlgilenebileceğim kampanyalar ve kargo güncellemeleri hakkında SMS almak istiyorum.'}
                          </p>
                        </div>

                        {/* 3. Platform Notifications */}
                        <div className="p-4 rounded-2xl border border-slate-100 bg-slate-50/50 hover:bg-slate-50 transition space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="bg-amber-50 text-amber-700 font-extrabold text-xs px-3 py-1 rounded-full border border-amber-200/80 flex items-center gap-1.5">
                              <i className="fas fa-bell text-amber-500"></i>
                              <span>{lang === 'ar' ? 'إشعارات المنصة الفورية' : 'Platform Anlık Bildirimleri'}</span>
                            </span>
                            <label className="relative inline-flex items-center cursor-pointer">
                              <input
                                type="checkbox"
                                checked={notifPrefWhatsapp}
                                onChange={(e) => setNotifPrefWhatsapp(e.target.checked)}
                                className="sr-only peer"
                              />
                              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                            </label>
                          </div>
                          <p className="text-xs text-slate-600 leading-relaxed font-medium">
                            {lang === 'ar'
                              ? 'استمتع بمتابعة فورية ومباشرة لحالة طلباتك، مرحلة التصميم، والتجهيز، والشحن لحظة بلحظة داخل المنصة.'
                              : 'Siparişlerinizin durumunu, tasarım ve baskı aşamalarını platform üzerinden anlık olarak takip edin.'}
                          </p>
                        </div>

                      </div>

                      {/* Bottom Action Button */}
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            addToast(
                              lang === 'ar' ? 'تم التحديث بنجاح! 🔔' : 'Başarıyla güncellendi! 🔔',
                              lang === 'ar' ? 'تم التحديث بنجاح! 🔔' : 'Başarıyla güncellendi! 🔔'
                            );
                          }}
                          className="w-full bg-brand hover:bg-brand-strong text-white font-extrabold py-3.5 px-4 rounded-2xl shadow-md transition text-sm cursor-pointer active:scale-98 text-center"
                        >
                          <span>{lang === 'ar' ? 'تحديث' : 'Güncelle'}</span>
                        </button>
                      </div>

                    </div>
                  </div>
                )}

                {/* ==================== 11. LEGAL DOCUMENTS TAB ==================== */}
                {dashboardTab === 'legal-documents' && (
                  <div className="space-y-6 animate-fade-in text-start">
                    <div className="bg-white rounded-3xl border border-slate-200/90 p-5 md:p-6 shadow-xs space-y-6">
                      
                      {/* Header */}
                      <div className="border-b border-slate-100 pb-4 flex items-center justify-between gap-3">
                        <div>
                          <h3 className="font-extrabold text-base text-slate-800 flex items-center gap-2">
                            <i className="fas fa-file-contract text-blue-600"></i>
                            <span>{lang === 'ar' ? 'الوثائق القانونية والشروط' : 'Yasal Belgeler ve Sözleşmeler'}</span>
                          </h3>
                          <p className="text-xs text-slate-500 mt-1">
                            {lang === 'ar' ? 'انقر على أي وثيقة لقراءتها بشكل معزول ومستقل:' : 'Aşağıdaki belgelerden birini seçerek detaylıca okuyabilirsiniz:'}
                          </p>
                        </div>

                        {selectedLegalDoc !== null && (
                          <button
                            type="button"
                            onClick={() => setSelectedLegalDoc(null)}
                            className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-3 py-1.5 rounded-xl text-xs transition flex items-center gap-1.5 shrink-0 cursor-pointer"
                          >
                            <i className={`fas ${lang === 'ar' ? 'fa-arrow-right' : 'fa-arrow-left'}`}></i>
                            <span>{lang === 'ar' ? 'جميع الوثائق' : 'Tüm Belgeler'}</span>
                          </button>
                        )}
                      </div>

                      {/* If no specific doc selected, show Grid List of isolated documents */}
                      {selectedLegalDoc === null ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {[
                            { key: 'privacy', icon: 'fas fa-user-shield', titleAr: 'سياسة الخصوصية', titleTr: 'Gizlilik Politikası', descAr: 'حماية وحفظ بيانات المستخدمين وتشفير المعلومات', descTr: 'Kullanıcı verilerinin korunması ve gizlilik hakları' },
                            { key: 'terms', icon: 'fas fa-scale-balanced', titleAr: 'شروط الاستخدام والخدمة', titleTr: 'Kullanım Koşulları', descAr: 'احكام استخدام المنصة والتصاميم والملفات', descTr: 'Site kullanım kuralları ve fikri mülkiyet' },
                            { key: 'sales', icon: 'fas fa-file-contract', titleAr: 'عقد البيع عن بُعد', titleTr: 'Mesafeli Satış Sözleşmesi', descAr: 'حقوق والتزامات البائع والمشتري واستثناءات الاسترجاع', descTr: 'Mesafeli satış hakları ve cayma hakkı esasları' },
                            { key: 'pre', icon: 'fas fa-info-circle', titleAr: 'نموذج المعلومات الأولية', titleTr: 'Ön Bilgilendirme Formu', descAr: 'بيانات الشركة التجارية والضرائب وطرق الدفع', descTr: 'Firma bilgileri, vergi no ve ödeme detayları' },
                            { key: 'return', icon: 'fas fa-undo-alt', titleAr: 'سياسة الإرجاع والضمان', titleTr: 'İade ve İptal Şartları', descAr: 'شروط المطبوعات المخصصة وتفاوت الألوان والتعويض', descTr: 'Özel üretim iade şartları ve renk toleransı' },
                            { key: 'kvkk', icon: 'fas fa-shield-alt', titleAr: 'حماية البيانات الشخصية (KVKK)', titleTr: 'KVKK Aydınlatma Metni', descAr: 'معالجة البيانات وفق القانون التركي رقم 6698', descTr: '6698 sayılı kanun uyarınca veri işleme esasları' },
                            { key: 'delivery', icon: 'fas fa-truck', titleAr: 'سياسة الشحن والتسليم', titleTr: 'Teslimat ve Kargo', descAr: 'إجراءات الشحن وحصر التلف وإثبات المحاضر الرسمية', descTr: 'Kargo teslimat şartları ve hasar tespit prosedürü' },
                          ].map((doc) => (
                            <button
                              key={doc.key}
                              type="button"
                              onClick={() => setPage(`legal-${doc.key}`)}
                              className="bg-slate-50 hover:bg-blue-50/80 border border-slate-200/90 hover:border-blue-300 rounded-2xl p-4 text-start transition-all cursor-pointer group shadow-2xs flex items-start gap-3.5"
                            >
                              <div className="w-10 h-10 bg-white border border-slate-200 group-hover:border-blue-400 group-hover:bg-blue-600 group-hover:text-white rounded-xl flex items-center justify-center text-slate-700 text-sm shrink-0 transition-colors shadow-2xs">
                                <i className={doc.icon}></i>
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center justify-between gap-1">
                                  <h4 className="font-extrabold text-xs md:text-sm text-slate-800 group-hover:text-slate-900 transition-colors">
                                    {lang === 'ar' ? doc.titleAr : doc.titleTr}
                                  </h4>
                                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 group-hover:translate-x-[-2px] transition-transform shrink-0">
                                    <span>{lang === 'ar' ? 'عرض الصفحة' : 'Sayfayı Aç'}</span>
                                    <i className={`fas ${lang === 'ar' ? 'fa-arrow-left' : 'fa-arrow-right'} text-[11px]`}></i>
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                                  {lang === 'ar' ? doc.descAr : doc.descTr}
                                </p>
                              </div>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="space-y-6 animate-fade-in bg-slate-50/70 rounded-2xl p-4 md:p-6 border border-slate-200/90 text-xs text-slate-700 leading-relaxed font-sans">
                          
                          {/* Selected Document Header */}
                          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                            <div className="flex items-center gap-2.5">
                              <span className="w-8 h-8 rounded-xl bg-blue-100 text-blue-800 flex items-center justify-center text-xs font-bold">
                                <i className="fas fa-file-alt"></i>
                              </span>
                              <h4 className="font-black text-sm md:text-base text-slate-900">
                                {selectedLegalDoc === 'privacy' && (lang === 'ar' ? 'سياسة الخصوصية وحماية البيانات' : 'Gizlilik Politikası')}
                                {selectedLegalDoc === 'terms' && (lang === 'ar' ? 'شروط وأحكام الاستخدام والخدمة' : 'Kullanım Koşulları')}
                                {selectedLegalDoc === 'sales' && (lang === 'ar' ? 'عقد البيع عن بُعد (Mesafeli Satış Sözleşmesi)' : 'Mesafeli Satış Sözleşmesi')}
                                {selectedLegalDoc === 'pre' && (lang === 'ar' ? 'نموذج المعلومات الأولية (Ön Bilgilendirme Formu)' : 'Ön Bilgilendirme Formu')}
                                {selectedLegalDoc === 'return' && (lang === 'ar' ? 'سياسة الإرجاع والضمان للمطبوعات' : 'İade ve الإبتال Şartları')}
                                {selectedLegalDoc === 'kvkk' && (lang === 'ar' ? 'إشعار حماية البيانات الشخصية (KVKK)' : 'KVKK Aydınlatma Metni')}
                                {selectedLegalDoc === 'delivery' && (lang === 'ar' ? 'سياسة الشحن والتسليم' : 'Teslimat ve Kargo Politikası')}
                              </h4>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedLegalDoc(null)}
                              className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition"
                              title={lang === 'ar' ? 'إغلاق' : 'Kapat'}
                            >
                              <i className="fas fa-times text-xs"></i>
                            </button>
                          </div>

                          {/* Full Isolated Content */}
                          <div className="space-y-4 pt-1">
                            {selectedLegalDoc === 'privacy' && (
                              <div className="space-y-3">
                                <p><strong>1. البيانات المجمعة:</strong> نقوم بجمع الاسم الكامل، رقم الهاتف والواتساب، بريد التواصل الإلكتروني، عنوان التسليم، وتفاصيل الفاتورة الضريبية لغرض تنفيذ الطلبات وإعادة التواصل.</p>
                                <p><strong>2. كيفية استخدام البيانات:</strong> تجهيز المطبوعات، التواصل بشأن بروفا التصميم، إرسال إشعارات التجهيز والشحن، وإصدار الفواتير الرسمية.</p>
                                <p><strong>3. أمان وحماية البيانات:</strong> تُشفر جميع البيانات مع حماية SSL 256-bit، ولا نبيع أو نشارك البيانات مع أي أطراف تسويقية.</p>
                              </div>
                            )}

                            {selectedLegalDoc === 'terms' && (
                              <div className="space-y-3">
                                <p><strong>1. حقوق الملكية الفكرية:</strong> جميع التصاميم والشعارات والمحتوى البصري ملك حصري لمطبعة علاء ريكلام ولا يجوز استنساخها.</p>
                                <p><strong>2. مسؤولية الملفات المرفوعة:</strong> العميل مسؤول قانونياً وأخلاقياً عن كافة الشعارات والصور والملفات المرفوعة للطباعة وخلوها من انتهاك الملكية الفكرية.</p>
                                <p><strong>3. اعتماد التصاميم:</strong> يُعتبر اعتماد البروفا عبر الواتساب أو الموقع أمراً نهائياً يُحيل الطلب إلى خطوط الإنتاج المباشرة.</p>
                              </div>
                            )}

                            {selectedLegalDoc === 'sales' && (
                              <div className="space-y-3">
                                <p><strong>المادة 1 - الأطراف:</strong> هذا العقد مبرم بين البائع ALAA REKLAM MATBAA SANAYİ VE TİCARET والمشتري المسجل بالمنصة.</p>
                                <p><strong>المادة 2 - موضوع العقد:</strong> بيع وتوريد المنتجات المطبوعة والخدمات الإعلانية المحددة بالطلب.</p>
                                <p><strong>المادة 3 - استثناء حق التراجع:</strong> استناداً إلى المادة 15 من لائحة العقود عن بعد التركية، يُستثنى المستهلك من حق التراجع واسترجاع المبلغ في العقود المتعلقة بالمطبوعات والمنتجات المصنعة خصيصاً بناءً على طلب العميل.</p>
                                <p><strong>المادة 4 - التسليم والشحن:</strong> تسليم الطلبات لشركة الشحن خلال فترة لا تتجاوز 30 يوماً من تاريخ الاعتماد النهائي.</p>
                              </div>
                            )}

                            {selectedLegalDoc === 'pre' && (
                              <div className="space-y-3">
                                <p><strong>{lang === 'ar' ? 'بيانات البائع:' : 'Satıcı Bilgileri:'}</strong> {company.legalName} - {company.taxOffice} / V.No: {company.taxNumber}</p>
                                <p><strong>المواصفات والأسعار:</strong> تفاصيل المنتجات والكميات والأسعار موصوفة بالكامل بالطلب.</p>
                                <p><strong>الدفع والتجهيز:</strong> يتم البدء في إعداد القوالب والطباعة فور تأكيد اقتطاع أو تحويل المبلغ.</p>
                              </div>
                            )}

                            {selectedLegalDoc === 'return' && (
                              <div className="space-y-3">
                                <p><strong>1. تدقيق المعاينة:</strong> العميل مسؤول عن تدقيق كافة النصوص والأرقام بالمعاينة قبل الموافقة واعتماد الطباعة.</p>
                                <p><strong>2. تفاوت الألوان:</strong> تفاوت درجات الألوان بين الشاشات والأحبار الفعليه بنسبة تصل إلى 10% طبيعي ومعتمد صنعتياً.</p>
                                <p><strong>3. التعويض المجاني:</strong> في حال وجود عيب تقني مثبت من المطبعة، نلتزم بإعادة الطباعة والشحن مجاناً دون أي تكاليف إضافية.</p>
                              </div>
                            )}

                            {selectedLegalDoc === 'kvkk' && (
                              <div className="space-y-3">
                                <p>تتعهد الشركة بحماية البيانات وفقاً للقانون التركي رقم 6698 (KVKK). البيانات تُعالج فقط لإتمام الشراء وإصدار الفواتير والتسليم.</p>
                              </div>
                            )}

                            {selectedLegalDoc === 'delivery' && (
                              <div className="space-y-3">
                                <p><strong>1. التسليم والشحن:</strong> يتم شحن الطلبات عبر شركات الشحن التركية المعتمدة (Yurtiçi, MNG, Sürat, PTT).</p>
                                <p><strong>2. التعامل مع الطرود المتضررة:</strong> يُشترط تحرير محضر تلف رسمي (Hasar Tespit Tutanağı) بحضور مندوب الشحن لإعادة الطباعة والشحن مجاناً.</p>
                              </div>
                            )}
                          </div>

                        </div>
                      )}

                    </div>
                  </div>
                )}



                {/* ==================== 12. COMPLAINTS TAB ==================== */}
                {dashboardTab === 'complaints' && (
                  <div className="space-y-6 animate-fade-in text-start">
                    <div className="bg-white rounded-3xl border border-slate-200/90 p-5 md:p-6 shadow-xs space-y-6">
                      <div className="border-b border-slate-100 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <h3 className="font-extrabold text-base text-slate-800 flex items-center gap-2">
                            <i className="fas fa-exclamation-circle text-red-600"></i>
                            <span>{lang === 'ar' ? 'شكاواي وبلاغاتي' : 'Şikayetlerim'}</span>
                          </h3>
                          <p className="text-xs text-slate-500 mt-1">
                            {lang === 'ar' ? 'سجل الشكاوى المُقدمة ومتابعة الردود المباشرة من فريق الإدارة.' : 'Gönderilen şikayetleriniz ve yönetici yanıtları.'}
                          </p>
                        </div>
                      </div>

                      {userComplaints.length === 0 ? (
                        <div className="p-12 text-center text-slate-400 space-y-3">
                          <i className="fas fa-smile text-4xl text-emerald-400 block"></i>
                          <p className="text-xs font-bold text-slate-600">
                            {lang === 'ar' ? 'لا توجد أي شكاوى مسجلة بحسابك! يسعدنا تقديم أفضل خدمة لك دائماً.' : 'Hesabınızda kayıtlı şikayet bulunmamaktadır.'}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {lang === 'ar' ? 'يمكنك تقديم شكوى مباشرة عند عرض تفاصيل أي طلب في مرحلة الشحن أو التسليم.' : 'Sipariş detaylarından şikayet iletebilirsiniz.'}
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {userComplaints.map((comp) => (
                            <div key={comp.id} className="border border-slate-200 rounded-2xl p-4 md:p-5 space-y-3 bg-slate-50/50 hover:bg-slate-50 transition">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/60 pb-3">
                                <div className="space-y-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-mono text-xs font-black bg-slate-900 text-white px-2 py-0.5 rounded-md">
                                      {comp.id}
                                    </span>
                                    <span className="text-xs font-bold text-slate-700">
                                      {lang === 'ar' ? 'الطلب:' : 'Sipariş:'} <span className="font-mono font-black text-blue-600">#{comp.orderNumber}</span>
                                    </span>
                                    <span className={`text-[10px] font-black px-2.5 py-0.5 rounded-full ${
                                      comp.status === 'open' ? 'bg-red-100 text-red-700 border border-red-200' :
                                      comp.status === 'in_progress' ? 'bg-amber-100 text-amber-800 border border-amber-200' :
                                      'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                    }`}>
                                      {comp.status === 'open' ? (lang === 'ar' ? 'قيد الانتظار ⏳' : 'Beklemede') :
                                       comp.status === 'in_progress' ? (lang === 'ar' ? 'جاري المتابعة والحل 🛠️' : 'İşleniyor') :
                                       (lang === 'ar' ? 'تم الحل بنجاح ✅' : 'Çözüldü')}
                                    </span>
                                  </div>
                                  <span className="text-[10px] text-slate-400 font-mono block">
                                    {new Date(comp.createdAt).toLocaleString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'tr-TR')}
                                  </span>
                                </div>
                              </div>

                              <div className="space-y-1">
                                <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                                  <i className="fas fa-heading text-slate-400"></i>
                                  <span>{comp.subject}</span>
                                </h4>
                                <p className="text-xs text-slate-600 bg-white border border-slate-200 rounded-xl p-3 leading-relaxed whitespace-pre-wrap">
                                  {comp.message}
                                </p>
                              </div>

                              {/* Admin Response Box */}
                              <div className={`rounded-xl p-3.5 space-y-1 text-xs border ${
                                comp.adminReply ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-100 text-amber-800'
                              }`}>
                                <div className="flex items-center gap-1.5 font-black text-xs">
                                  <i className={`fas ${comp.adminReply ? 'fa-reply-all text-emerald-600' : 'fa-clock text-amber-600'}`}></i>
                                  <span>
                                    {comp.adminReply 
                                      ? (lang === 'ar' ? 'رد الإدارة على شكواك:' : 'Yönetici Yanıtı:')
                                      : (lang === 'ar' ? 'بانتظار رد ومراجعة الإدارة (سيصلك الإشعار والرد هنا)...' : 'Yönetici yanıtı bekleniyor...')}
                                  </span>
                                </div>
                                {comp.adminReply && (
                                  <>
                                    <p className="bg-white/80 border border-emerald-100 rounded-lg p-2.5 text-xs leading-relaxed text-slate-800 mt-1 whitespace-pre-wrap">
                                      {comp.adminReply}
                                    </p>
                                    {comp.adminReplyAt && (
                                      <span className="text-[10px] text-slate-400 font-mono block pt-1">
                                        {lang === 'ar' ? 'تاريخ الرد:' : 'Yanıt Tarihi:'} {new Date(comp.adminReplyAt).toLocaleString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'tr-TR')}
                                      </span>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

            </div>
          </div>
        </div>
      )}

      {/* ============================================================================== */}
      {/* ==================== 5-STAR SERVICE RATING MODAL ============================= */}
      {/* ============================================================================== */}
      {ratingOrder && (
        <div className="fixed inset-0 z-[999999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-2xl max-w-md w-full p-6 space-y-6 animate-scale-up text-start">
            <div className="flex justify-between items-center border-b pb-3 border-slate-100">
              <h3 className="font-black text-slate-800 text-sm md:text-base flex items-center gap-2">
                <i className="fas fa-star text-amber-500 animate-bounce"></i>
                <span>{lang === 'ar' ? 'تقييم تجربة الخدمة والمنتج' : 'Hizmet ve Ürün Değerlendirmesi'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setRatingOrder(null)}
                className="text-slate-400 hover:text-slate-600 transition"
              >
                <i className="fas fa-times text-sm"></i>
              </button>
            </div>

            <div className="space-y-4">
              <div className="bg-slate-50 rounded-2xl p-4 text-center border border-slate-100 space-y-2">
                <span className="text-[10px] uppercase tracking-wider text-slate-400 font-extrabold block">
                  {lang === 'ar' ? `الطلب رقم #${ratingOrder.id}` : `Sipariş #${ratingOrder.id}`}
                </span>
                <span className="text-xs text-slate-600 font-medium block">
                  {lang === 'ar' ? 'كيف كانت تجربتك العامة مع مطبعة علاء ريكلام؟' : 'Alaa Reklam ile genel deneyiminiz nasıldı?'}
                </span>
                
                {/* Star rating selector */}
                <div className="flex items-center justify-center gap-2.5 py-3">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRatingStars(star)}
                      className="text-2xl md:text-3xl focus:outline-none transition transform hover:scale-125 active:scale-95 duration-100"
                    >
                      <i className={`fas fa-star ${star <= ratingStars ? 'text-amber-400 drop-shadow-sm' : 'text-slate-200'}`}></i>
                    </button>
                  ))}
                </div>

                <span className="text-xs font-black text-amber-600 font-sans block">
                  {ratingStars === 5 && (lang === 'ar' ? 'ممتاز جداً وسريع! 🌟🌟🌟🌟🌟' : 'Harika ve Hızlı! 🌟🌟🌟🌟🌟')}
                  {ratingStars === 4 && (lang === 'ar' ? 'جيد جداً ومرضي! 👍🌟🌟🌟🌟' : 'Çok İyi ve Memnun Kaldım! 👍🌟🌟🌟🌟')}
                  {ratingStars === 3 && (lang === 'ar' ? 'جيد ومقبول. 👌🌟🌟🌟' : 'Ortalama, Fena Değil. 👌🌟🌟🌟')}
                  {ratingStars === 2 && (lang === 'ar' ? 'يحتاج إلى تحسين. ⚡🌟🌟' : 'Geliştirilmesi Gerekiyor. ⚡🌟🌟')}
                  {ratingStars === 1 && (lang === 'ar' ? 'سيء وغير مرضٍ. 💔🌟' : 'Çok Kötü, Memnun Kalmadım. 💔🌟')}
                </span>
              </div>

              {/* Review Input */}
              <div className="space-y-1.5">
                <label className="block text-slate-700 font-extrabold text-xs">
                  {lang === 'ar' ? 'اكتب تعليقك أو ملاحظاتك (اختياري):' : 'Yorum ve Görüşleriniz (İsteğe bağlı):'}
                </label>
                <textarea
                  value={ratingComment}
                  onChange={(e) => setRatingComment(e.target.value)}
                  placeholder={lang === 'ar' ? 'شاركنا برأيك لتحسين خدماتنا باستمرار...' : 'Hizmetlerimizi geliştirmemize yardımcı olmak için görüşlerinizi paylaşın...'}
                  maxLength={500}
                  rows={4}
                  className="w-full text-xs p-3.5 rounded-2xl border border-slate-200 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 outline-none transition resize-none font-sans"
                />
                <div className="text-[10px] text-slate-400 text-start font-mono">
                  {ratingComment.length}/500
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2.5 border-t pt-4 border-slate-100">
              <button
                type="button"
                onClick={() => setRatingOrder(null)}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-4 py-2.5 rounded-xl transition"
              >
                {lang === 'ar' ? 'إلغاء' : 'Vazgeç'}
              </button>
              <button
                type="button"
                onClick={handleSaveRating}
                className="bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-xs px-5 py-2.5 rounded-xl transition shadow-md flex items-center gap-1.5"
              >
                <i className="fas fa-check"></i>
                <span>{lang === 'ar' ? 'إرسال التقييم 🚀' : 'Değerlendirmeyi Gönder 🚀'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================================== */}
      {/* ==================== 2.5 VIEW PURCHASED PRODUCTS MODAL ======================== */}
      {/* ============================================================================== */}
      {viewingOrderItems && (
        <div className="fixed inset-0 z-[999999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full max-h-[85vh] overflow-y-auto border border-slate-200 animate-scale-up flex flex-col">
            <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/50 sticky top-0 z-10">
              <div className="text-start">
                <h4 className="font-black text-slate-800 text-sm flex items-center gap-2">
                  <i className="fas fa-boxes text-orange-500"></i>
                  <span>{lang === 'ar' ? 'تفاصيل المنتجات المشتراة' : 'Satın Alınan Ürün Detayları'}</span>
                </h4>
                <p className="text-[10px] text-slate-400 mt-0.5 font-mono text-start">
                  {lang === 'ar' ? `رقم الطلب: ${viewingOrderItems.id}` : `Sipariş No: ${viewingOrderItems.id}`}
                </p>
              </div>
              <button 
                type="button"
                onClick={() => setViewingOrderItems(null)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-700 transition flex items-center justify-center cursor-pointer"
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {/* 🌟 Visual Progress Bar (Timeline) based on current order status */}
              {(() => {
                const activeIndex = getCustomerStageIndex(viewingOrderItems.status);
                const activeStage = CUSTOMER_STATUS_STAGES[activeIndex];
                const progressWidth = activeIndex === 0 ? '33%' : activeIndex === 1 ? '66%' : '100%';
                
                return (
                  <div className="bg-slate-50/70 border border-slate-100 rounded-2xl p-4.5 space-y-4 text-start animate-fade-in">
                    <div className="flex items-center justify-between gap-2">
                      <h5 className="font-extrabold text-slate-800 text-xs flex items-center gap-1.5">
                        <i className="fas fa-route text-orange-500"></i>
                        <span>{lang === 'ar' ? 'حالة تجهيز الطلب المباشرة' : 'Canlı Sipariş Hazırlanma Durumu'}</span>
                      </h5>
                      <span className={`inline-flex items-center gap-1.5 text-[10px] font-black px-2.5 py-1 rounded-full border ${
                        activeIndex === 2 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200 animate-pulse'
                      }`}>
                        <span className="w-1.5 h-1.5 rounded-full bg-current animate-ping"></span>
                        <span>
                          {lang === 'ar' ? activeStage.labelAr : activeStage.labelTr}
                        </span>
                      </span>
                    </div>

                    {/* Stepper container */}
                    <div className="relative pt-4 pb-2 px-1">
                      {/* Background Line */}
                      <div className="absolute left-4 right-4 top-7 h-[3px] bg-slate-200 rounded-full z-0"></div>
                      
                      {/* Active Filled Line */}
                      <div 
                        className="absolute left-4 top-7 h-[3px] bg-gradient-to-r from-amber-500 via-blue-500 to-emerald-500 rounded-full z-0 transition-all duration-700 ease-out"
                        style={{
                          width: progressWidth,
                          right: lang === 'ar' ? '16px' : 'auto',
                          left: lang === 'tr' ? '16px' : 'auto'
                        }}
                      ></div>

                      {/* Step Nodes */}
                      <div className="flex justify-between items-center relative z-10">
                        {CUSTOMER_STATUS_STAGES.map((stage, idx) => {
                          const isCompleted = idx < activeIndex;
                          const isActive = idx === activeIndex;

                          return (
                            <div key={stage.key} className="flex flex-col items-center relative group">
                              {/* Node dot with icon */}
                              <div 
                                className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-all duration-300 shrink-0 transform group-hover:scale-105 ${
                                  isCompleted 
                                    ? 'bg-emerald-500 border-emerald-300 text-white shadow-emerald-500/10' 
                                    : isActive 
                                    ? 'bg-amber-500 border-amber-400 text-white scale-110 ring-4 ring-amber-500/10' 
                                    : 'bg-white border-slate-200 text-slate-400'
                                }`}
                                title={lang === 'ar' ? stage.labelAr : stage.labelTr}
                              >
                                {isCompleted ? (
                                  <i className="fas fa-check text-[11px]"></i>
                                ) : (
                                  <i className={`fas ${stage.icon} text-[11px] ${isActive ? 'text-amber-200 animate-pulse' : ''}`}></i>
                                )}
                              </div>

                              {/* Label */}
                              <span className={`text-[11px] font-black mt-2 text-center whitespace-nowrap block ${
                                isActive ? 'text-amber-600 font-extrabold' : isCompleted ? 'text-emerald-600' : 'text-slate-400'
                              }`}>
                                {lang === 'ar' ? stage.labelAr : stage.labelTr}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Step Description Detail */}
                    <div className="bg-white rounded-xl border border-slate-100 p-3.5 text-start">
                      <span className="text-[11px] text-slate-400 font-bold block uppercase tracking-wide">
                        {lang === 'ar' ? 'تفاصيل مرحلة التجهيز الحالية:' : 'Mevcut Hazırlanma Aşaması Açıklaması:'}
                      </span>
                      <p className="text-[11px] text-slate-700 font-semibold mt-1 leading-relaxed">
                        {activeIndex === 0 && (lang === 'ar' ? 'طلبك في أيدٍ أمينة! جارٍ مراجعة التصميم، الطباعة والتجهيز النهائي للتغليف.' : 'Siparişiniz güvenli ellerde! Tasarım kontrolü, baskı ve paketleme işlemleri yürütülüyor.')}
                        {activeIndex === 1 && (lang === 'ar' ? 'خرجت الشحنة! طلبك الآن مع مندوب التوصيل أو شركة الشحن وفي طريقه إليك.' : 'Siparişiniz yola çıktı! Kuryemizde veya kargo firmasında, adresinize geliyor.')}
                        {activeIndex === 2 && (lang === 'ar' ? 'تم تسليم الطلب بنجاح! شكراً لثقتكم بمطبعة علاء ريكلام. ✓' : 'Siparişiniz başarıyla teslim edildi! Alaa Reklam\'ı tercih ettiğiniz için teşekkür ederiz. ✓')}
                      </p>
                    </div>
                  </div>
                );
              })()}

              <div className="divide-y divide-slate-100 text-start">
                {viewingOrderItems.items?.map((item, idx) => (
                  <div key={item.id || idx} className="py-4 first:pt-0 last:pb-0 flex gap-4 items-start text-start">
                    <img 
                      src={item.image || defaultPrintFallbackImg} 
                      alt={item.productName} 
                      className="w-14 h-14 rounded-xl object-cover bg-slate-100 border border-slate-200/60 shrink-0"
                      referrerPolicy="no-referrer" loading="lazy" decoding="async"  width={56} height={56}/>
                    <div className="flex-1 min-w-0 space-y-1 text-start">
                      <h5 className="text-xs font-black text-slate-800 truncate text-start">
                        {item.productName}
                      </h5>
                      {item.variantName && (
                        <p className="text-[10px] text-slate-500 flex items-center gap-1 font-bold text-start">
                          <span className="bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded text-start">
                            {item.variantName}
                          </span>
                        </p>
                      )}
                      {(item.width || item.height) && (
                        <p className="text-[10px] text-slate-400 font-mono text-start">
                          {lang === 'ar' ? 'الأبعاد:' : 'Ölçüler:'} {item.width || '-'} × {item.height || '-'} سم
                        </p>
                      )}
                      {item.note && (
                        <p className="text-[10px] bg-amber-50 text-amber-800 p-2 rounded-lg border border-amber-100/60 leading-normal text-start">
                          <i className="fas fa-comment-alt text-[11px] me-1 text-amber-500"></i>
                          {item.note}
                        </p>
                      )}
                      {item.fileUrl && /^https?:\/\//i.test(item.fileUrl.trim()) && (
                        <div className="pt-1 text-start">
                          <a 
                            href={item.fileUrl.trim()} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-[11px] font-black text-indigo-600 bg-indigo-50 hover:bg-indigo-100 p-1.5 rounded-md transition text-start"
                          >
                            <i className="fas fa-download"></i>
                            <span>{lang === 'ar' ? 'عرض الملف المرفق 📂' : 'Ekli Dosyayı Görüntüle 📂'}</span>
                          </a>
                        </div>
                      )}
                    </div>
                    <div dir="ltr" className="text-end shrink-0 ps-2">
                      <span className="text-xs font-black text-slate-900 block font-mono text-end">
                        {((item.price || 0) * (item.quantity || 1)).toLocaleString('en-US')} ₺
                      </span>
                      <span className="text-[10px] text-slate-400 block font-mono mt-0.5 text-end">
                        {item.quantity} × {item.price} ₺
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Order total info box */}
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100 flex justify-between items-center text-start">
                <div className="text-start">
                  <span className="text-[10px] text-slate-400 font-bold block text-start">
                    {lang === 'ar' ? 'تاريخ الشراء:' : 'Satın Alma Tarihi:'}
                  </span>
                  <span className="text-xs font-bold text-slate-700 mt-0.5 block text-start">
                    {viewingOrderItems.date}
                  </span>
                </div>
                <div className="text-end">
                  <span className="text-[10px] text-slate-400 font-bold block text-end">
                    {lang === 'ar' ? 'إجمالي الفاتورة المدفوع:' : 'Ödenen Fatura Tutarı:'}
                  </span>
                  <span className="text-sm font-black text-orange-600 font-mono mt-0.5 block text-end">
                    {(viewingOrderItems.totalAmount || 0).toLocaleString('en-US')} ₺
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex justify-end">
              <button 
                type="button"
                onClick={() => setViewingOrderItems(null)}
                className="bg-slate-900 hover:bg-slate-900 text-white font-black text-xs px-5 py-2.5 rounded-xl transition shadow-xs cursor-pointer"
              >
                {lang === 'ar' ? 'إغلاق ✕' : 'Kapat ✕'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ⚠️ COMPLAINT SUBMISSION MODAL */}
      {complaintModalOrder && (
        <div className="fixed inset-0 z-[999999] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden flex flex-col border border-slate-200 animate-scale-up text-start">
            <div className="p-4 bg-slate-900 text-white flex justify-between items-center shrink-0">
              <h4 className="font-black text-xs uppercase tracking-wider text-red-400 flex items-center gap-1.5">
                <i className="fas fa-exclamation-triangle text-amber-400"></i>
                <span>{lang === 'ar' ? 'تقديم شكوى على الطلب' : 'Sipariş Şikayeti Oluştur'} #{complaintModalOrder.id}</span>
              </h4>
              <button
                onClick={() => setComplaintModalOrder(null)}
                className="text-slate-400 hover:text-white transition p-1 cursor-pointer"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!complaintSubject.trim() || !complaintMessage.trim()) {
                  setComplaintError(lang === 'ar' ? 'يرجى كتابة عنوان الشكوى والتفاصيل كاملة' : 'Lütfen konu ve detayları eksiksiz doldurun');
                  return;
                }
                setComplaintError(null);
                setIsSubmittingComplaint(true);
                try {
                  await submitComplaint({
                    userId: currentUser?.id || complaintModalOrder.userId || '',
                    orderId: complaintModalOrder.id,
                    orderNumber: complaintModalOrder.id.replace('#', ''),
                    customerEmail: currentUser?.email || complaintModalOrder.customerEmail || 'customer@alaareklam.com',
                    customerName: currentUser?.name || complaintModalOrder.customerName || 'عميل علاء ريكلام',
                    subject: complaintSubject.trim(),
                    message: complaintMessage.trim()
                  });
                  setProfileNotice(lang === 'ar' ? '✅ تم تقديم الشكوى بنجاح وسيتم الرد عليها من قبل الإدارة فوراً.' : '✅ Şikayetiniz başarıyla iletildi.');
                  setTimeout(() => setProfileNotice(null), 5000);
                  setComplaintModalOrder(null);
                  setComplaintSubject('');
                  setComplaintMessage('');
                  setDashboardTab('complaints');
                } catch (err) {
                  console.error('Error submitting complaint:', err);
                  setComplaintError(lang === 'ar' ? 'حدث خطأ أثناء إرسال الشكوى' : 'Şikayet iletilirken hata oluştu');
                } finally {
                  setIsSubmittingComplaint(false);
                }
              }}
              className="p-5 space-y-4"
            >
              {complaintError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-800 px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between gap-2">
                  <span>⚠️ {complaintError}</span>
                  <button type="button" onClick={() => setComplaintError(null)} className="text-rose-500 hover:text-rose-700 cursor-pointer">✕</button>
                </div>
              )}
              <div className="bg-red-50 border border-red-100 p-3 rounded-2xl space-y-1 text-xs text-red-800">
                <p className="font-bold flex items-center gap-1">
                  <i className="fas fa-info-circle text-red-600"></i>
                  <span>{lang === 'ar' ? 'فريق خدمة العملاء متواجد لمساعدتك لضمان رضاك التام 100%.' : 'Müşteri memnuniyet garantimiz altındasınız.'}</span>
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {lang === 'ar' ? 'موضوع الشكوى:' : 'Şikayet Konusu:'}
                </label>
                <input
                  type="text"
                  required
                  value={complaintSubject}
                  onChange={(e) => setComplaintSubject(e.target.value)}
                  placeholder={lang === 'ar' ? 'مثال: تأخير في التسليم / تلف في التغليف / خطأ في المقاس' : 'Örn: Teslimat gecikmesi / Hasarlı paket'}
                  className="w-full bg-slate-50 border border-slate-200 text-xs rounded-xl p-3 outline-none focus:border-red-500 font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {lang === 'ar' ? 'تفاصيل الشكوى:' : 'Şikayet Detayı:'}
                </label>
                <textarea
                  rows={4}
                  required
                  value={complaintMessage}
                  onChange={(e) => setComplaintMessage(e.target.value)}
                  placeholder={lang === 'ar' ? 'اشرح بالتفصيل المشكلة التي واجهتك...' : 'Şikayetinizi detaylıca açıklayın...'}
                  className="w-full bg-slate-50 border border-slate-200 text-xs rounded-xl p-3 outline-none focus:border-red-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setComplaintModalOrder(null)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-extrabold text-xs px-4 py-2 rounded-xl transition cursor-pointer"
                >
                  {lang === 'ar' ? 'إلغاء' : 'İptal'}
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingComplaint}
                  className="bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs px-5 py-2 rounded-xl transition flex items-center gap-2 cursor-pointer shadow-md disabled:opacity-50"
                >
                  {isSubmittingComplaint ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-paper-plane text-xs"></i>}
                  <span>{lang === 'ar' ? 'إرسال الشكوى ⚠️' : 'Şikayeti Gönder'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {profileNotice && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[999999] bg-emerald-600 text-white px-5 py-3 rounded-2xl shadow-2xl text-xs font-black flex items-center gap-2.5 animate-fade-in">
          <span>{profileNotice}</span>
          <button type="button" onClick={() => setProfileNotice(null)} className="text-white/80 hover:text-white cursor-pointer">✕</button>
        </div>
      )}

      {/* ============================================================================== */}
      {/* ==================== 3. STANDALONE ORDER DETAILS & INVOICE PAGE SCREEN ========= */}
      {/* ============================================================================== */}
      {/* 📄 TAX INVOICE MODAL (PDF / PRINTABLE E-ARŞİV FATURA) */}
      {/* ============================================================================== */}
      {activeInvoiceOrder && (
        <TaxInvoiceModal
          order={activeInvoiceOrder}
          lang={lang}
          onClose={() => setActiveInvoiceOrder(null)}
        />
      )}
            


      {/* ============================================================================== */}
      {/* ==================== LEGAL CONTRACTS & TERMS MODAL ============================ */}
      {/* ============================================================================== */}
      {showContractsModal && (
        <div className="fixed inset-0 z-[999999] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-3xl shadow-2xl max-w-2xl w-full overflow-hidden flex flex-col border border-slate-200 animate-scale-up text-start max-h-[85vh]">
            
            {/* Header */}
            <div className="p-4 bg-slate-900 text-white flex justify-between items-center shrink-0">
              <h4 className="font-black text-xs uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <i className="fas fa-file-contract text-sm"></i>
                <span>{lang === 'ar' ? 'العقود والشروط والأحكام (العقود القانونية)' : 'Sözleşmeler ve Yasal Metinler'}</span>
              </h4>
              <button
                onClick={() => setShowContractsModal(false)}
                className="text-slate-400 hover:text-white transition p-1 cursor-pointer"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            {/* Tabs matching Screenshot 1 */}
            <div className="flex border-b border-slate-200 bg-slate-50 shrink-0 overflow-x-auto text-xs font-bold">
              <button
                onClick={() => setActiveContractTab('terms')}
                className={`px-4 py-3 border-b-2 transition whitespace-nowrap cursor-pointer ${
                  activeContractTab === 'terms'
                    ? 'border-orange-500 text-orange-600 font-black bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'ar' ? 'الشروط والأحكام' : 'Şartlar ve Koşullar'}
              </button>
              <button
                onClick={() => setActiveContractTab('preliminary')}
                className={`px-4 py-3 border-b-2 transition whitespace-nowrap cursor-pointer ${
                  activeContractTab === 'preliminary'
                    ? 'border-orange-500 text-orange-600 font-black bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'ar' ? 'شروط المعلومات الأولية' : 'Ön Bilgilendirme Formu'}
              </button>
              <button
                onClick={() => setActiveContractTab('sales')}
                className={`px-4 py-3 border-b-2 transition whitespace-nowrap cursor-pointer ${
                  activeContractTab === 'sales'
                    ? 'border-orange-500 text-orange-600 font-black bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'ar' ? 'عقد المبيعات عن بعد' : 'Mesafeli Satış Sözleşmesi'}
              </button>
            </div>

            {/* Content Body */}
            <div className="p-6 overflow-y-auto space-y-4 text-xs text-slate-700 leading-relaxed font-sans select-text">
              {activeContractTab === 'terms' && (
                <div className="space-y-3">
                  <h5 className="font-black text-sm text-slate-900">1. الأحكام العامة واستخدام المنصة</h5>
                  <p>تخضع هذه المنصة الإلكترونية التابعة لشركة ALAA REKLAM VE MATBAA للقوانين والأنظمة المعمول بها في الجمهورية التركية، بما في ذلك قانون حماية المستهلك رقم 6502 وقانون التجارة الإلكترونية رقم 6563.</p>
                  
                  <h5 className="font-black text-sm text-slate-900 mt-3">2. مواصفات الخدمة والطباعة المخصصة</h5>
                  <p>جميع الطلبات المصممة بناءً على طلب العميل الشخصي (مثل اللوحات الإعلانية، الكروت الشخصية، المطبوعات المخصصة برقم أو اسم) تُعد منتجات استثنائية مصممة خصيصاً للمشتري بموجب المادة 15 من لائحة العقود عن بُعد.</p>

                  <h5 className="font-black text-sm text-slate-900 mt-3">3. حقوق العميل والضمان</h5>
                  <p>تضمن الشركة تقديم المنتجات بالدقة والأبعاد المتفق عليها. في حال وجود عيب مصنعي أو خطأ مطبعي ناتج عن البائع، يحق للعميل طلب إعادة الطباعة مجاناً أو التعويض المقبول.</p>
                </div>
              )}

              {activeContractTab === 'preliminary' && (
                <div className="space-y-3">
                  <h5 className="font-black text-sm text-slate-900">نموذج المعلومات الأولية (Ön Bilgilendirme Formu)</h5>
                  <p><strong>{lang === 'ar' ? 'البائع:' : 'Satıcı:'}</strong> {company.legalName} (VKN: {company.taxNumber})</p>
                  <p><strong>{lang === 'ar' ? 'العنوان:' : 'Adres:'}</strong> {lang === 'ar' ? company.addressAr : company.addressTr}</p>
                  <p><strong>المشتري:</strong> {activeInvoiceOrder?.customerName || 'المشتري المسجل'}</p>
                  <p><strong>الهاتف:</strong> {activeInvoiceOrder?.customerPhone || 'غير محدد'}</p>
                  <p><strong>إجمالي المبلغ الخاضع للسداد:</strong> {activeInvoiceOrder?.totalAmount || 0} TL</p>
                  <p className="mt-2 text-slate-500 italic">تم إرسال نسخة من هذا النموذج إلكترونياً إلى البريد الإلكتروني المعتمد للعميل وقت تأكيد عملية الدفع والتسليم.</p>
                </div>
              )}

              {activeContractTab === 'sales' && (
                <div className="space-y-3">
                  <h5 className="font-black text-sm text-slate-900">عقد البيع عن بُعد (Mesafeli Satış Sözleşmesi)</h5>
                  <p><strong>المادة 1 - الأطراف:</strong> تم إبرام هذا العقد بين البائع (ALAA REKLAM) والمشتري المذكورة بياناته في الفاتورة الضريبية رقم ({activeInvoiceOrder?.id}).</p>
                  <p><strong>المادة 2 - موضوع العقد:</strong> تحديد حقوق والتزامات الأطراف فيما يتعلق ببيع وتسيير المطبوعات والمنتجات الإعلانية المحددة في سلة المشتريات.</p>
                  <p><strong>المادة 3 - الشحن والتسليم:</strong> يتم تسليم المنتجات عبر شركة الشحن المعتمدة (Alaa Logistics) إلى عنوان التسليم المحدد خلال المدة المحددة للطباعة.</p>
                  <p><strong>المادة 4 - الاختصاص القضائي:</strong> تخضع أي نزاعات ناتجة عن تنفيذ هذا العقد لاختصاص لجنة تحكيم المستهلكين ومحاكم Mersin في الجمهورية التركية.</p>
                </div>
              )}
            </div>

            {/* Modal Footer matching Screenshot 1 (Orange button) */}
            <div className="p-4 bg-slate-50 border-t flex justify-end shrink-0">
              <button
                onClick={() => setShowContractsModal(false)}
                className="bg-orange-500 hover:bg-orange-600 active:scale-95 text-white font-black text-xs px-6 py-2.5 rounded-xl transition shadow-md cursor-pointer"
              >
                {lang === 'ar' ? 'حسناً' : 'Anladım'}
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ============================================================================== */}
      {/* ==================== 4. CUSTOM STYLED CONFIRMATION DIALOG MODAL ================ */}
      {/* ============================================================================== */}
      {confirmModal && confirmModal.isOpen && (
        <div className="fixed inset-0 z-[999999] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-3xl shadow-2xl max-w-md w-full border border-slate-150 p-6 space-y-6 animate-scale-up text-start">
            <div className="flex items-center gap-3 text-red-600">
              <div className="bg-red-50 p-2.5 rounded-2xl border border-red-100">
                <i className="fas fa-exclamation-triangle text-lg"></i>
              </div>
              <h4 className="font-black text-sm uppercase tracking-wider text-slate-800">
                {lang === 'ar' ? confirmModal.titleAr : confirmModal.titleTr}
              </h4>
            </div>

            <p className="text-slate-600 text-xs leading-relaxed font-semibold">
              {lang === 'ar' ? confirmModal.messageAr : confirmModal.messageTr}
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-4 py-2.5 rounded-xl transition cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'İptal'}
              </button>
              <button
                type="button"
                onClick={() => {
                  confirmModal.onConfirm();
                  setConfirmModal(null);
                }}
                className="bg-red-600 hover:bg-red-700 text-white font-black text-xs px-5 py-2.5 rounded-xl transition shadow-md shadow-red-900/10 cursor-pointer"
              >
                {lang === 'ar' ? 'تأكيد الإجراء' : 'Evet, Onayla'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================================== */}
      {/* ==================== 5. FULL-SCREEN SALES CONSULTANT INTERFACE ================ */}
      {/* ============================================================================== */}
      {(isSalesConsultantOpen || mobileActiveView === 'sales-consultant' || dashboardTab === 'sales-consultant') && (
        <div className="fixed inset-0 z-[999999] bg-white flex flex-col h-full w-full font-sans animate-in fade-in zoom-in-95 duration-200">
          {/* Header */}
          <div className="bg-slate-900 text-white px-4 py-3.5 flex items-center justify-between border-b border-slate-800 shrink-0 shadow-md">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center text-lg shadow-inner">
                <i className="fas fa-headset"></i>
              </div>
              <div>
                <h2 className="text-sm font-black text-white flex items-center gap-2">
                  <span>{lang === 'ar' ? 'مستشار المبيعات' : 'Satış Danışmanı'}</span>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                </h2>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-[10px] text-emerald-400 font-bold flex items-center gap-1">
                    <i className="fas fa-circle text-[6px]"></i> {lang === 'ar' ? 'متصل الآن' : 'Çevrimiçi'}
                  </span>
                  <span className="text-[10px] text-slate-400">• Alâ Sales Specialist</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setIsSalesConsultantOpen(false);
                if (mobileActiveView === 'sales-consultant') {
                  setMobileActiveView('menu');
                }
                if (dashboardTab === 'sales-consultant') {
                  setDashboardTab('orders');
                }
              }}
              className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition cursor-pointer"
              aria-label="Close"
            >
              <i className="fas fa-times text-sm"></i>
            </button>
          </div>

          {/* Operation ID Bar */}
          <div className="bg-amber-50/90 border-b border-amber-200/80 px-4 py-2.5 flex items-center justify-between shrink-0 shadow-2xs">
            <div className="flex items-center gap-2 min-w-0">
              <i className="fas fa-file-invoice text-amber-700 text-xs shrink-0"></i>
              <span className="text-xs font-black text-amber-950 truncate">
                {lang === 'ar' ? 'رقم العملية:' : 'İşlem Ref No:'}
              </span>
              <span className="bg-amber-200/90 text-amber-950 font-mono font-black text-xs px-2.5 py-0.5 rounded-lg border border-amber-300 shrink-0">
                {salesOperationId}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(salesOperationId);
                addToast(
                  lang === 'ar' ? `📋 تم نسخ رقم العملية (${salesOperationId})` : `📋 Ref no kopyalandı (${salesOperationId})`,
                  'info'
                );
              }}
              className="text-[10px] font-black text-amber-800 hover:text-amber-950 flex items-center gap-1 bg-white/80 px-2.5 py-1 rounded-md border border-amber-300 shadow-2xs shrink-0 cursor-pointer"
            >
              <i className="fas fa-copy text-[10px]"></i>
              <span>{lang === 'ar' ? 'نسخ' : 'Kopyala'}</span>
            </button>
          </div>

          {/* Quick Topics */}
          <div className="bg-slate-50 border-b border-slate-200/70 p-2.5 overflow-x-auto whitespace-nowrap scrollbar-none flex items-center gap-2 shrink-0">
            <span className="text-[10px] font-black text-slate-500 uppercase shrink-0">
              {lang === 'ar' ? 'مواضيع سريعة:' : 'Hızlı Konular:'}
            </span>
            {[
              { ar: 'طلب عرض سعر لكمية كبيرة 📊', tr: 'Toplu Fiyat Teklifi Al 📊' },
              { ar: 'استشارة أنواع ورك المطبوعات 📑', tr: 'Baskı Kağıdı Danışmanlığı 📑' },
              { ar: 'تجهيز هوية بصرية للمتجر 🏢', tr: 'Kurumsal Kimlik Tasarımı 🏢' },
              { ar: 'استفسار عن الطباعة والتغليف 📦', tr: 'Ambalaj ve Baskı Sorusu 📦' }
            ].map((chip, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  if (idx === 0) {
                    window.dispatchEvent(new CustomEvent('open-quote-builder'));
                  } else {
                    const topicText = lang === 'ar' ? chip.ar : chip.tr;
                    setSalesInputText(topicText);
                  }
                }}
                className="text-[11px] font-black bg-white hover:bg-amber-50 text-slate-700 hover:text-amber-900 border border-slate-200 hover:border-amber-300 px-3 py-1.5 rounded-full transition cursor-pointer shrink-0 shadow-2xs"
              >
                {lang === 'ar' ? chip.ar : chip.tr}
              </button>
            ))}
          </div>

          {/* Messages Container */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-slate-100/60">
            {/* Consultant Profile Intro Card */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs text-center max-w-md mx-auto space-y-2.5">
              <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-amber-500 via-orange-500 to-amber-600 text-white flex items-center justify-center text-xl font-black mx-auto shadow-md">
                <i className="fas fa-user-tie"></i>
              </div>
              <div>
                <h3 className="text-xs font-black text-slate-900">
                  {lang === 'ar' ? 'فريق مستشاري المبيعات والتصميم' : 'Satış ve Tasarım Danışmanlığı'}
                </h3>
                <p className="text-[11px] text-slate-500 font-medium">
                  {lang === 'ar' ? 'نساعدك في حساب التكاليف، اختيار المواد، وتصميم الهويات التجاريّة' : 'Baskı maliyetleri, malzeme seçimi ve kurumsal çözümler'}
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 text-[10px] bg-emerald-50 text-emerald-800 font-bold px-3 py-1 rounded-full border border-emerald-200/80">
                <i className="fas fa-shield-check text-emerald-600"></i>
                <span>{lang === 'ar' ? 'خدمة مبيعات موثقة مخصصة لك' : 'Kişiye Özel Danışmanlık'}</span>
              </div>
            </div>

            {/* Chat History */}
            {salesMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] sm:max-w-[75%] rounded-2xl p-3.5 text-xs leading-relaxed shadow-2xs ${
                    msg.sender === 'user'
                      ? 'bg-amber-500 text-slate-950 font-semibold rounded-br-xs'
                      : 'bg-white border border-slate-200 text-slate-800 rounded-bl-xs'
                  }`}
                >
                  {msg.sender === 'agent' && (
                    <div className="flex items-center gap-1.5 text-[10px] font-black text-amber-700 mb-1 border-b border-slate-100 pb-1">
                      <i className="fas fa-headset"></i>
                      <span>مستشار المبيعات</span>
                    </div>
                  )}
                  <p className="whitespace-pre-wrap">{msg.text}</p>
                  <div
                    className={`text-[11px] mt-1.5 font-mono text-end ${
                      msg.sender === 'user' ? 'text-slate-950/70 font-bold' : 'text-slate-400'
                    }`}
                  >
                    {msg.time}
                  </div>
                </div>
              </div>
            ))}

            {isSalesReplying && (
              <div className="flex justify-start">
                <div className="bg-white border border-slate-200 rounded-2xl p-3 text-xs text-slate-500 flex items-center gap-2 shadow-2xs">
                  <i className="fas fa-circle-notch fa-spin text-amber-500"></i>
                  <span>{lang === 'ar' ? 'مستشار المبيعات يكتب الآن...' : 'Danışman yazıyor...'}</span>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Chat Input Form */}
          <div className="bg-white border-t border-slate-200 p-3 shrink-0 space-y-2 shadow-lg">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!salesInputText.trim()) return;
                const userMsgText = salesInputText.trim();
                setSalesInputText('');

                const newMsg = {
                  id: Date.now().toString(),
                  sender: 'user' as const,
                  text: userMsgText,
                  time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
                };
                setSalesMessages(prev => [...prev, newMsg]);

                setIsSalesReplying(true);
                setTimeout(() => {
                  setIsSalesReplying(false);
                  setSalesMessages(prev => [
                    ...prev,
                    {
                      id: (Date.now() + 1).toString(),
                      sender: 'agent' as const,
                      text: lang === 'ar'
                        ? `أهلاً بك! تم استلام استفسارك وتسجيله تحت الرقم (${salesOperationId}).\nيقوم مستشار المبيعات حالياً بحساب التكلفة وإعداد أفضل الخيارات وسنتواصل معك فوراً!`
                        : `Talebiniz (${salesOperationId}) referansı ile alındı. Satış danışmanımız en kısa sürede fiyat ve seçeneklerle ilgili dönüş yapacaktır!`,
                      time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
                    }
                  ]);
                }, 1200);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={salesInputText}
                onChange={(e) => setSalesInputText(e.target.value)}
                placeholder={lang === 'ar' ? 'اكتب استفسارك لمستشار المبيعات هنا...' : 'Satış danışmanına sorunuzu yazın...'}
                className="flex-1 bg-slate-100 focus:bg-white border border-slate-200 focus:border-amber-500 text-xs font-medium rounded-xl px-3.5 py-2.5 focus:outline-none transition"
              />
              <button
                type="submit"
                disabled={!salesInputText.trim()}
                className="bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-xs px-4 py-2.5 rounded-xl transition flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <span>{lang === 'ar' ? 'إرسال' : 'Gönder'}</span>
                <i className="fas fa-paper-plane text-xs"></i>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Permanent Account Deletion Confirmation Modal (Accessible from both Mobile Settings & Desktop Profile) */}
      {showDeleteAccountModal && (
        <div className="fixed inset-0 z-[1200] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4 text-start animate-fade-in">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                  <i className="fas fa-exclamation-triangle text-base"></i>
                </span>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900">
                    {lang === 'ar' ? 'تأكيد حذف الحساب نهائياً' : 'Hesabı Kalıcı Silme Onayı'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {lang === 'ar' ? 'لا يمكن استرجاع الحساب بعد الحذف.' : 'Bu işlem geri alınamaz.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isDeletingAccount && setShowDeleteAccountModal(false)}
                className="w-8 h-8 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer"
                aria-label={lang === 'ar' ? 'إغلاق' : 'Kapat'}
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            </div>

            <form onSubmit={handleConfirmDeleteAccount} className="space-y-3.5">
              {auth.currentUser?.providerData?.some((p) => p.providerId === 'password') && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {lang === 'ar' ? 'كلمة المرور الحالية (للتحقق الأمني):' : 'Mevcut Şifreniz (Güvenlik Doğrulaması):'}
                  </label>
                  <input
                    type="password"
                    value={deleteAccountPassword}
                    onChange={(e) => setDeleteAccountPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs outline-none focus:border-rose-500"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {lang === 'ar'
                    ? 'اكتب كلمة "حذف" أو "DELETE" للمتابعة:'
                    : 'Devam etmek için "SİL" veya "DELETE" yazınız:'}
                </label>
                <input
                  type="text"
                  required
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder={lang === 'ar' ? 'حذف' : 'SİL'}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-bold outline-none focus:border-rose-500"
                />
              </div>

              {deleteAccountError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-bold">
                  {deleteAccountError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isDeletingAccount}
                  onClick={() => setShowDeleteAccountModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
                >
                  {lang === 'ar' ? 'إلغاء' : 'Vazgeç'}
                </button>
                <button
                  type="submit"
                  disabled={isDeletingAccount}
                  className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-black text-xs transition cursor-pointer inline-flex items-center gap-1.5"
                >
                  {isDeletingAccount ? (
                    <>
                      <i className="fas fa-spinner fa-spin text-xs"></i>
                      <span>{lang === 'ar' ? 'جارٍ الحذف...' : 'Siliniyor...'}</span>
                    </>
                  ) : (
                    <>
                      <i className="fas fa-trash-alt text-xs"></i>
                      <span>{lang === 'ar' ? 'تأكيد الحذف النهائي' : 'Kalıcı Olarak Sil'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
</div>
)}
</div>
);
};
export default React.memo(ProfilePage);