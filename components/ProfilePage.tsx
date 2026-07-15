import React, { useState, useEffect, useRef } from 'react';
import { jsPDF } from 'jspdf';
import { Lang, Order, OrderStatus, CartItem, PaymentStatus, User, SavedCard, SupportMessage } from '../types';
import { CONTACT_INFO } from '../constants';
import { 
  saveUserToFirestore, 
  saveOrderToFirestore, 
  deleteOrderFromFirestore, 
  saveCardToFirestore, 
  deleteCardFromFirestore,
  listenToOrders,
  listenToUsers,
  listenToCards,
  resetFirestoreDemoData,
  signUpWithAuth,
  signInWithAuth,
  resetPasswordWithAuth,
  signOutUser,
  updateUserPasswordInAuth,
  signInWithGoogleAuth,
  saveSupportMessage,
  listenToSupportMessages,
  listenToPromoNotifications
} from '../firebaseService';

interface ProfilePageProps {
  lang: Lang;
  setPage: (p: string) => void;
  currentUser: User | null;
  setCurrentUser: (u: User | null) => void;
}

// Pre-populate realistic mock accounts for instant, frictionless testing
const INITIAL_MOCK_USERS: User[] = [
  {
    id: 'user-1',
    name: 'علاء',
    email: 'fotoalaa21@gmail.com',
    phone: '05342119302',
    password: 'password123'
  },
  {
    id: 'user-2',
    name: 'Zeynep Şahin',
    email: 'zeynep.sahin@example.com',
    phone: '05553029103',
    password: 'password123'
  },
  {
    id: 'user-3',
    name: 'فاطمة العلي',
    email: 'fatima.ali@example.com',
    phone: '05391234567',
    password: 'password123'
  }
];

const INITIAL_MOCK_CARDS: SavedCard[] = [];

const INITIAL_MOCK_ORDERS: Order[] = [
  {
    id: '#ALAA-8274',
    customerName: 'علاء',
    customerPhone: '05342119302',
    customerEmail: 'fotoalaa21@gmail.com',
    date: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    status: 'delivery',
    paymentStatus: 'paid',
    totalAmount: 1450,
    note: 'يرجى طباعة الألوان بدقة عالية مع ورنيش بارز على الكرت',
    invoiceId: 'INV-8274',
    items: [
      {
        id: 'mock-item-1',
        productId: 'CYP',
        productName: 'كروت فيزيت ورقية فاخرة (Mat Paper)',
        variantName: 'ورق كوشيه 350 غرام - سيلوفان غير لامع',
        price: 450,
        quantity: 1000,
        image: 'https://placehold.co/300x200/1e3a8a/ffffff?text=Business+Cards',
        note: 'الاسم: علاء - المدير العام'
      },
      {
        id: 'mock-item-2',
        productId: 'ROLLUP',
        productName: 'رول اب ستاند ألومنيوم (Rollup Stand)',
        variantName: 'حجم 85x200 سم - طباعة ديجيتال عالية الدقة',
        price: 1000,
        quantity: 1,
        image: 'https://placehold.co/300x200/1e3a8a/ffffff?text=Rollup+Stand',
      }
    ]
  },
  {
    id: '#ALAA-1049',
    customerName: 'Zeynep Şahin',
    customerPhone: '05553029103',
    customerEmail: 'zeynep.sahin@example.com',
    date: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    status: 'production',
    paymentStatus: 'pending',
    totalAmount: 3800,
    note: 'لوحة مضيئة واجهة المحل قياس مخصص',
    invoiceId: 'INV-1049',
    items: [
      {
        id: 'mock-item-3',
        productId: 'NEON-CUST',
        productName: 'لوحات نيون مخصصة (Custom Neon)',
        variantName: 'أكريليك شفاف - إضاءة نيون سيليكون مرن 8 ملم',
        price: 3800,
        quantity: 1,
        width: 120,
        height: 60,
        image: 'https://placehold.co/300x200/1e3a8a/ffffff?text=Neon+Sign',
        note: 'كتابة الاسم: Sweet Cafe باللون الوردي والأبيض'
      }
    ]
  },
  {
    id: '#ALAA-4921',
    customerName: 'فاطمة العلي',
    customerPhone: '05391234567',
    customerEmail: 'fatima.ali@example.com',
    date: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    status: 'delivered',
    paymentStatus: 'paid',
    totalAmount: 650,
    note: 'ستيكرات لاصقة دائرية لعلب الحلويات',
    invoiceId: 'INV-4921',
    items: [
      {
        id: 'mock-item-4',
        productId: 'LBL-PAPER',
        productName: 'ستيكرات ورقية لاصقة (Paper Labels)',
        variantName: 'قص مخصص - مطفي مقاوم للرطوبة',
        price: 650,
        quantity: 500,
        image: 'https://placehold.co/300x200/1e3a8a/ffffff?text=Stickers',
      }
    ]
  }
];

const STATUS_STAGES = [
  { key: 'received', labelAr: 'استلام الطلب 📥', labelTr: 'Sipariş Alındı 📥', icon: 'fa-file-invoice', color: 'text-blue-500 bg-blue-50 border-blue-200' },
  { key: 'review', labelAr: 'البدء بالتصميم 🎨', labelTr: 'Tasarım Başladı 🎨', icon: 'fa-palette', color: 'text-purple-500 bg-purple-50 border-purple-200' },
  { key: 'production', labelAr: 'طباعة وقص 🖨️', labelTr: 'Baskı & Kesim 🖨️', icon: 'fa-print', color: 'text-amber-500 bg-amber-50 border-amber-200' },
  { key: 'packaging', labelAr: 'التجهيز النهائي 🛠️', labelTr: 'Son Hazırlık 🛠️', icon: 'fa-box', color: 'text-indigo-500 bg-indigo-50 border-indigo-200' },
  { key: 'delivery', labelAr: 'جاري التوصيل 🚚', labelTr: 'Kurye Dağıtımda 🚚', icon: 'fa-truck', color: 'text-orange-500 bg-orange-50 border-orange-200' },
  { key: 'delivered', labelAr: 'تم التسليم 🏡', labelTr: 'Teslim Edildi 🏡', icon: 'fa-check-circle', color: 'text-emerald-500 bg-emerald-50 border-emerald-200' },
];

const formatDateArTr = (dateStr: string, currentLang: Lang) => {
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

interface DistrictData {
  tr: string;
  ar: string;
}

interface CityData {
  tr: string;
  ar: string;
  districts: DistrictData[];
}

const TURKEY_CITIES: CityData[] = [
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
  setPage, 
  currentUser, 
  setCurrentUser 
}) => {
  // Global States
  const [orders, setOrders] = useState<Order[]>([]);
  const prevOrdersSnapshotRef = useRef<Order[]>([]);
  const processingSupportMsgIdsRef = useRef<Set<string>>(new Set());
  const [users, setUsers] = useState<User[]>([]);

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
      sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(loggedUser));
      window.dispatchEvent(new Event('alaa-user-changed'));
      setAuthSuccess(lang === 'ar' ? `مرحباً بك ${loggedUser.name}! تم تسجيل الدخول بواسطة Google بنجاح.` : `Hoş geldiniz ${loggedUser.name}! Google ile başarıyla giriş yapıldı.`);
      addToast(
        `👤 تم تسجيل الدخول عبر Google باسم: ${loggedUser.name}`,
        `👤 Google ile giriş yapıldı: ${loggedUser.name}`
      );
      setPage('home');
    } catch (err: any) {
      console.error(err);
      if (err?.code !== 'auth/popup-closed-by-user') {
        setAuthError(lang === 'ar' ? 'فشل تسجيل الدخول بواسطة Google. يرجى المحاولة لاحقاً.' : 'Google ile giriş başarısız. Lütfen tekrar deneyin.');
      }
    } finally {
      setIsAuthLoading(false);
    }
  };

  // Search States (Anonymous tracking)
  const [trackingId, setTrackingId] = useState('');
  const [searchedOrder, setSearchedOrder] = useState<Order | null>(null);
  const [searchError, setSearchError] = useState('');

  // Admin Panel states
  const [isAdminMode, setIsAdminMode] = useState(false);
  const [adminSearchQuery, setAdminSearchQuery] = useState('');

  // Invoice Modal states
  const [activeInvoiceOrder, setActiveInvoiceOrder] = useState<Order | null>(null);

  // Tab and form states for the new customer dashboard (matching screenshots)
  const [dashboardTab, setDashboardTab] = useState<'orders' | 'transactions' | 'profile' | 'payments' | 'password' | 'saved-cards' | 'support' | 'notifications'>(() => {
    try {
      const active = localStorage.getItem('alaa_active_dashboard_tab');
      if (active && ['orders', 'transactions', 'profile', 'payments', 'password', 'saved-cards', 'support', 'notifications'].includes(active)) {
        localStorage.removeItem('alaa_active_dashboard_tab');
        return active as any;
      }
    } catch (_) {}
    return 'orders';
  });
  const [savedCards, setSavedCards] = useState<SavedCard[]>([]);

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

  // States for Saved Card creation/edit modal
  const [isCardModalOpen, setIsCardModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<SavedCard | null>(null);
  const [cardHolder, setCardHolder] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [cardBankTr, setCardBankTr] = useState('');
  const [cardBankAr, setCardBankAr] = useState('');
  const [cardType, setCardType] = useState<'visa' | 'mastercard'>('visa');
  const [cardNicknameTr, setCardNicknameTr] = useState('');
  const [cardNicknameAr, setCardNicknameAr] = useState('');
  const [cardIsTrendyolPlus, setCardIsTrendyolPlus] = useState(false);

  const [profileName, setProfileName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileAddress, setProfileAddress] = useState('');
  const [profileCity, setProfileCity] = useState('');
  const [profileDistrict, setProfileDistrict] = useState('');
  const [profileIndustry, setProfileIndustry] = useState('');
  const [profileNotificationsEnabled, setProfileNotificationsEnabled] = useState(true);
  const [profileSuccess, setProfileSuccess] = useState('');
  const [profileGeoLoading, setProfileGeoLoading] = useState(false);
  const [citySearch, setCitySearch] = useState('');
  const [districtSearch, setDistrictSearch] = useState('');
  const [cityDropdownOpen, setCityDropdownOpen] = useState(false);
  const [districtDropdownOpen, setDistrictDropdownOpen] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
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

  useEffect(() => {
    if (currentUser) {
      setProfileName(currentUser.name || '');
      setProfileEmail(currentUser.email || '');
      setProfilePhone(currentUser.phone || '');
      setProfileAddress(currentUser.address || '');
      
      const rawCity = currentUser.city || '';
      setProfileCity(rawCity);
      const rawDist = currentUser.district || '';
      setProfileDistrict(rawDist);

      setProfileIndustry(currentUser.industry || '');
      setProfileNotificationsEnabled(currentUser.notificationsEnabled !== false);

      // Populate bilingual search fields
      const matchedCity = TURKEY_CITIES.find(c => c.tr.toLowerCase() === rawCity.toLowerCase() || c.ar === rawCity);
      if (matchedCity) {
        setCitySearch(lang === 'ar' ? `${matchedCity.ar} (${matchedCity.tr})` : `${matchedCity.tr} (${matchedCity.ar})`);
        
        const matchedDist = matchedCity.districts.find(d => d.tr.toLowerCase() === rawDist.toLowerCase() || d.ar === rawDist);
        if (matchedDist) {
          setDistrictSearch(lang === 'ar' ? `${matchedDist.ar} (${matchedDist.tr})` : `${matchedDist.tr} (${matchedDist.ar})`);
        } else {
          setDistrictSearch(rawDist);
        }
      } else {
        setCitySearch(rawCity);
        setDistrictSearch(rawDist);
      }
    }
  }, [currentUser, lang]);

  const handleSelectCity = (city: CityData) => {
    setProfileCity(city.tr);
    setCitySearch(lang === 'ar' ? `${city.ar} (${city.tr})` : `${city.tr} (${city.ar})`);
    setCityDropdownOpen(false);
    
    // Reset district
    setProfileDistrict('');
    setDistrictSearch('');
  };

  const handleSelectDistrict = (dist: DistrictData) => {
    setProfileDistrict(dist.tr);
    setDistrictSearch(lang === 'ar' ? `${dist.ar} (${dist.tr})` : `${dist.tr} (${dist.ar})`);
    setDistrictDropdownOpen(false);
  };

  // Filtered Cities list based on input
  const filteredCities = TURKEY_CITIES.filter(city => {
    const q = normalizeForSearch(citySearch);
    if (!q) return true;
    return (
      normalizeForSearch(city.tr).includes(q) ||
      normalizeForSearch(city.ar).includes(q)
    );
  });

  // Get current city object to filter its districts
  const selectedCityObj = TURKEY_CITIES.find(c => {
    const matchCanonical = c.tr.toLowerCase() === profileCity.toLowerCase() || c.ar === profileCity;
    if (matchCanonical) return true;
    
    const q = citySearch.toLowerCase();
    return q.includes(c.tr.toLowerCase()) || q.includes(c.ar);
  });

  // Filtered Districts based on input
  const filteredDistricts = selectedCityObj 
    ? selectedCityObj.districts.filter(dist => {
        const q = normalizeForSearch(districtSearch);
        if (!q) return true;
        return (
          normalizeForSearch(dist.tr).includes(q) ||
          normalizeForSearch(dist.ar).includes(q)
        );
      })
    : [];

  // Toast notifications for real-time order / payment status simulation
  const [notifications, setNotifications] = useState<{ id: string; textAr: string; textTr: string }[]>([]);

  // Load database structures on startup and setup real-time Firestore listeners
  useEffect(() => {
    try {
      // 1. Load active session locally
      const activeSession = sessionStorage.getItem('alaa_logged_in_user');
      if (activeSession) {
        setCurrentUser(JSON.parse(activeSession));
      }
    } catch (e) {
      console.error('Error loading active session:', e);
    }

    // 2. Setup real-time listeners for Firestore
    const unsubUsers = listenToUsers((updatedUsers) => {
      if (updatedUsers.length === 0) {
        // Seed database if empty
        INITIAL_MOCK_USERS.forEach((u) => {
          saveUserToFirestore(u).catch(err => console.error("Error seeding user:", err));
        });
      } else {
        setUsers(updatedUsers);
        localStorage.setItem('alaa_users', JSON.stringify(updatedUsers));
      }
    });

    const unsubOrders = listenToOrders((updatedOrders) => {
      if (updatedOrders.length === 0) {
        // Seed database if empty
        INITIAL_MOCK_ORDERS.forEach((o) => {
          saveOrderToFirestore(o).catch(err => console.error("Error seeding order:", err));
        });
      } else {
        setOrders(updatedOrders);
        localStorage.setItem('alaa_orders', JSON.stringify(updatedOrders));
      }
    });

    const unsubCards = listenToCards((updatedCards) => {
      setSavedCards(updatedCards);
      localStorage.setItem('alaa_saved_cards_v3', JSON.stringify(updatedCards));
    });

    return () => {
      unsubUsers();
      unsubOrders();
      unsubCards();
    };
  }, []);

  // Listen for newly placed orders from other components (like CartDrawer checkout)
  useEffect(() => {
    const handleOrdersUpdate = () => {
      try {
        const stored = localStorage.getItem('alaa_orders');
        if (stored) {
          const parsed = JSON.parse(stored);
          setOrders(parsed);
          // Update active search or active invoice
          if (searchedOrder) {
            const updated = parsed.find((o: Order) => o.id === searchedOrder.id);
            if (updated) setSearchedOrder(updated);
          }
          if (activeInvoiceOrder) {
            const updated = parsed.find((o: Order) => o.id === activeInvoiceOrder.id);
            if (updated) setActiveInvoiceOrder(updated);
          }
        }
      } catch (e) {
        console.error(e);
      }
    };

    window.addEventListener('storage', handleOrdersUpdate);
    window.addEventListener('order-placed', handleOrdersUpdate);
    return () => {
      window.removeEventListener('storage', handleOrdersUpdate);
      window.removeEventListener('order-placed', handleOrdersUpdate);
    };
  }, [searchedOrder, activeInvoiceOrder]);

  // Smart Real-time Status Change Detection & Notifications
  useEffect(() => {
    if (!currentUser || orders.length === 0) return;

    const myOrders = orders.filter(o => 
      o.customerPhone === currentUser.phone || 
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
            date: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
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

  // Promotions listener
  useEffect(() => {
    const unsubscribe = listenToPromoNotifications((promos) => {
      const active = promos.filter(p => new Date(p.scheduledTime) <= new Date());
      setActivePromos(active);
    });
    return () => unsubscribe();
  }, []);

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
  }, [currentUser]);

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
      senderId: currentUser.id,
      senderName: currentUser.name || currentUser.email.split('@')[0],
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

    try {
      // Attempt Firebase login
      const loggedUser = await signInWithAuth(email, password);
      setCurrentUser(loggedUser);
      sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(loggedUser));
      window.dispatchEvent(new Event('alaa-user-changed'));
      setAuthSuccess(lang === 'ar' ? `أهلاً بك مجدداً ${loggedUser.name}! تم تسجيل الدخول بنجاح.` : `Hoş geldiniz ${loggedUser.name}! Başarıyla giriş yapıldı.`);
      setLoginPassword('');
      setLoginIdentifier('');
      addToast(
        `👤 تم تسجيل الدخول باسم: ${loggedUser.name}`,
        `👤 Giriş yapıldı: ${loggedUser.name}`
      );
      setPage('home');
    } catch (err: any) {
      // If Firebase login fails, check if it's because the user does not exist but exists in our local INITIAL_MOCK_USERS list
      // In that case, we can auto-register them in Firebase Auth for seamless integration!
      const matchedMock = INITIAL_MOCK_USERS.find(u => u.email.toLowerCase() === email.toLowerCase() || u.phone === identifier);
      if (matchedMock && (password === 'password123' || password === matchedMock.password)) {
        try {
          // Register mock user in Firebase Auth automatically
          const newUser = await signUpWithAuth(matchedMock.name, matchedMock.email, matchedMock.phone, password || 'password123');
          // Add extra details from mock if any
          const enrichedUser = { ...matchedMock, ...newUser, id: newUser.id };
          await saveUserToFirestore(enrichedUser);
          
          setCurrentUser(enrichedUser);
          sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(enrichedUser));
          window.dispatchEvent(new Event('alaa-user-changed'));
          setAuthSuccess(lang === 'ar' ? `أهلاً بك مجدداً ${enrichedUser.name}! تم تسجيل الدخول بنجاح.` : `Hoş geldiniz ${enrichedUser.name}! Başarıyla giriş yapıldı.`);
          setLoginPassword('');
          setLoginIdentifier('');
          addToast(
            `👤 تم تسجيل الدخول باسم: ${enrichedUser.name}`,
            `👤 Giriş yapıldı: ${enrichedUser.name}`
          );
          setIsAuthLoading(false);
          setPage('home');
          return;
        } catch (signupErr) {
          console.error("Auto-registration of mock user failed:", signupErr);
        }
      }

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

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        try {
          const response = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&accept-language=${lang === 'ar' ? 'ar' : 'tr'}`
          );
          if (!response.ok) throw new Error("Failed to fetch address");
          
          const data = await response.json();
          if (data && data.address) {
            const addr = data.address;
            const detectedCity = addr.city || addr.province || addr.state || addr.town || "";
            const detectedDistrict = addr.suburb || addr.town || addr.district || addr.village || "";
            
            setSignupCity(detectedCity);
            setSignupCitySearch(detectedCity);
            setSignupDistrict(detectedDistrict);
            setSignupDistrictSearch(detectedDistrict);
            
            const roadDetails = [
              addr.road,
              addr.suburb || addr.neighbourhood,
              addr.town || addr.district,
              addr.postcode
            ].filter(Boolean).join(", ");
            
            setSignupAddress(roadDetails || data.display_name || "");
          } else {
            setSignupAddress(`GPS: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
          }
        } catch (err) {
          console.error(err);
          setAuthError(lang === 'ar' ? "⚠️ فشل جلب تفاصيل العنوان من الإحداثيات." : "⚠️ Konum detayları alınamadı.");
        } finally {
          setIsAuthLoading(false);
        }
      },
      (error) => {
        console.error(error);
        setIsAuthLoading(false);
        setAuthError(
          lang === 'ar' 
            ? "⚠️ تم رفض الإذن بالوصول للموقع أو تعذر التحديد." 
            : "⚠️ Konum izni reddedildi veya konum alınamadı."
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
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

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        try {
          const response = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&accept-language=${lang === 'ar' ? 'ar' : 'tr'}`
          );
          if (!response.ok) throw new Error("Failed to fetch address");
          
          const data = await response.json();
          if (data && data.address) {
            const addr = data.address;
            const detectedCity = addr.city || addr.province || addr.state || addr.town || "";
            const detectedDistrict = addr.suburb || addr.town || addr.district || addr.village || "";
            
            setProfileCity(detectedCity);
            setCitySearch(detectedCity);
            setProfileDistrict(detectedDistrict);
            setDistrictSearch(detectedDistrict);
            
            const roadDetails = [
              addr.road,
              addr.suburb || addr.neighbourhood,
              addr.town || addr.district,
              addr.postcode
            ].filter(Boolean).join(", ");
            
            setProfileAddress(roadDetails || data.display_name || "");
            setProfileSuccess(lang === 'ar' ? "📍 تم تحديد موقعك الجغرافي وتعبئة تفاصيل العنوان بنجاح!" : "📍 Konumunuz başarıyla belirlendi ve adres detayları dolduruldu!");
          } else {
            setProfileAddress(`GPS: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
          }
        } catch (err) {
          console.error(err);
          setProfileError(lang === 'ar' ? "⚠️ فشل جلب تفاصيل العنوان من الإحداثيات." : "⚠️ Konum detayları alınamadı.");
        } finally {
          setProfileGeoLoading(false);
        }
      },
      (error) => {
        console.error(error);
        setProfileGeoLoading(false);
        setProfileError(
          lang === 'ar' 
            ? "⚠️ تم رفض الإذن بالوصول للموقع أو تعذر التحديد." 
            : "⚠️ Konum izni reddedildi veya konum alınamadı."
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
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
      sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(newUser));
      window.dispatchEvent(new Event('alaa-user-changed'));
      setAuthSuccess(lang === 'ar' ? 'تهانينا! تم إنشاء حسابك وتسجيل الدخول بنجاح.' : 'Tebrikler! Hesabınız oluşturuldu ve giriş yapıldı.');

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

      addToast(
        `🎉 مرحباً بك في عائلتنا، ${newUser.name}!`,
        `🎉 Ailemize hoş geldiniz, ${newUser.name}!`
      );
      setPage('home');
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
      setAuthSuccess(
        lang === 'ar'
          ? `✓ تم إرسال رابط إعادة تعيين كلمة المرور بنجاح إلى: ${target}. يرجى التحقق من صندوق الوارد.`
          : `✓ Şifre sıfırlama bağlantısı başarıyla ${target} adresine gönderildi. Lütfen gelen kutunuzu kontrol edin.`
      );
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
    setCurrentUser(null);
    sessionStorage.removeItem('alaa_logged_in_user');
    setSearchedOrder(null);
    addToast(
      '🔒 تم تسجيل الخروج بنجاح. نراك قريباً!',
      '🔒 Başarıyla çıkış yapıldı. Tekrar görüşmek üzere!'
    );
  };

  const handleSaveRating = async () => {
    if (!ratingOrder) return;
    
    try {
      const updatedOrder = {
        ...ratingOrder,
        rating: ratingStars,
        reviewText: ratingComment
      };
      
      // Update local orders state
      const updatedOrders = orders.map(o => o.id === ratingOrder.id ? updatedOrder : o);
      setOrders(updatedOrders);
      localStorage.setItem('alaa_orders', JSON.stringify(updatedOrders));
      
      // Save directly to Firestore in the background
      await saveOrderToFirestore(updatedOrder);
      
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

  // Handle Update Profile settings
  const handleUpdateProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setProfileSuccess('');
    setProfileError('');
    if (!currentUser) return;

    const name = profileName.trim();
    const email = profileEmail.trim().toLowerCase();
    const phone = profilePhone.trim();

    if (!name || !email || !phone) {
      setProfileError(lang === 'ar' ? 'يرجى ملء جميع الحقول المطلوبة' : 'Lütfen tüm alanları doldurunuz');
      return;
    }

    if (!profileAddress.trim() || !profileCity.trim() || !profileDistrict.trim()) {
      setProfileError(lang === 'ar' 
        ? '⚠️ يرجى إضافة تفاصيل عنوان التسليم والشحن الكامل (المدينة والمقاطعة والعنوان التفصيلي) لحفظ ملفك الشخصي!' 
        : '⚠️ Profilinizi kaydetmek için lütfen tam teslimat adresinizi (Şehir, İlçe ve Adres detayları) doldurunuz!');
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

    const updatedUser = {
      ...currentUser,
      name,
      email,
      phone,
      address: profileAddress.trim(),
      city: profileCity.trim(),
      district: profileDistrict.trim(),
      industry: profileIndustry.trim(),
      notificationsEnabled: profileNotificationsEnabled
    };

    // Update state
    setCurrentUser(updatedUser);
    
    // Update users array
    const updatedUsers = users.map(u => u.id === currentUser.id ? updatedUser : u);
    setUsers(updatedUsers);

    // Save to Firestore
    saveUserToFirestore(updatedUser).catch(err => console.error("Error saving updated profile to Firestore:", err));

    // Save to sessionStorage
    sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
    localStorage.setItem('alaa_users', JSON.stringify(updatedUsers));

    // Show success message
    setProfileSuccess(
      lang === 'ar' 
        ? '✓ تم تحديث معلومات ملفك الشخصي بنجاح!' 
        : '✓ Profil bilgileriniz başarıyla güncellendi!'
    );

    addToast(
      `⚙️ تم تحديث الملف الشخصي: ${name}`,
      `⚙️ Profil güncellendi: ${name}`
    );

    // Auto clear success message after 4 seconds
    setTimeout(() => {
      setProfileSuccess('');
    }, 4000);
  };

  // Handle Update Password
  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (!currentUser) return;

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
      await updateUserPasswordInAuth(newPw);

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

      // Save to sessionStorage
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
      console.error(err);
      setPasswordError(
        lang === 'ar'
          ? '⚠️ فشل تحديث كلمة المرور في النظام. يرجى تسجيل الخروج ثم الدخول والمحاولة مجدداً.'
          : '⚠️ Şifre güncellenemedi. Lütfen çıkış yapıp tekrar deneyin.'
      );
    } finally {
      setIsAuthLoading(false);
    }

    // Auto clear success message after 4 seconds
    setTimeout(() => {
      setPasswordSuccess('');
    }, 4000);
  };

  // Open Card Modal for Creation or Edit
  const handleOpenCardModal = (card: SavedCard | null) => {
    setEditingCard(card);
    if (card) {
      setCardHolder(card.cardHolder);
      setCardNumber(card.cardNumber);
      setCardExpiry(card.expiry);
      setCardCvv(card.cvv);
      setCardBankTr(card.bankNameTr);
      setCardBankAr(card.bankNameAr);
      setCardType(card.cardType);
      setCardNicknameTr(card.nicknameTr || '');
      setCardNicknameAr(card.nicknameAr || '');
      setCardIsTrendyolPlus(card.isTrendyolPlus || false);
    } else {
      setCardHolder('');
      setCardNumber('');
      setCardExpiry('');
      setCardCvv('');
      setCardBankTr('');
      setCardBankAr('');
      setCardType('visa');
      setCardNicknameTr('');
      setCardNicknameAr('');
      setCardIsTrendyolPlus(false);
    }
    setIsCardModalOpen(true);
  };

  // Handle Save / Edit Card
  const handleSaveCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;

    if (!cardHolder.trim() || !cardNumber.trim() || !cardExpiry.trim() || !cardCvv.trim()) {
      addToast('⚠️ يرجى ملء كافة حقول البطاقة', '⚠️ Lütfen tüm kart alanlarını doldurun');
      return;
    }

    const formatCardNumber = cardNumber.trim();
    const cleanExpiry = cardExpiry.trim();
    const cleanCvv = cardCvv.trim();

    const cardToSave: SavedCard = {
      id: editingCard ? editingCard.id : `card-${Date.now()}`,
      userId: currentUser.id,
      cardHolder: cardHolder.trim(),
      cardNumber: formatCardNumber,
      expiry: cleanExpiry,
      cvv: cleanCvv,
      bankNameTr: cardType === 'visa' ? 'Visa' : 'MasterCard',
      bankNameAr: cardType === 'visa' ? 'فيزا' : 'ماستركارد',
      cardType: cardType,
      isTrendyolPlus: false,
      nicknameTr: cardType === 'visa' ? 'Visa Kartım' : 'MasterCard Kartım',
      nicknameAr: cardType === 'visa' ? 'بطاقة فيزا الخاصة بي' : 'بطاقة ماستركارد الخاصة بي'
    };

    let updatedCards: SavedCard[] = [];
    if (editingCard) {
      updatedCards = savedCards.map(c => c.id === editingCard.id ? cardToSave : c);
      addToast(
        `💳 تم تحديث بطاقتك بنجاح!`,
        `💳 Kartınız başarıyla güncellendi!`
      );
    } else {
      updatedCards = [...savedCards, cardToSave];
      addToast(
        `💳 تم حفظ بطاقة الدفع الجديدة بنجاح!`,
        `💳 Yeni ödeme kartı başarıyla kaydedildi!`
      );
    }

    // Save to Firestore
    saveCardToFirestore(cardToSave).catch(err => console.error("Error saving card to Firestore:", err));

    setSavedCards(updatedCards);
    localStorage.setItem('alaa_saved_cards_v3', JSON.stringify(updatedCards));
    setIsCardModalOpen(false);
    setEditingCard(null);
  };

  // Handle Delete Card
  const handleDeleteCard = (cardId: string) => {
    setConfirmModal({
      isOpen: true,
      titleAr: 'حذف بطاقة الدفع المحفوظة',
      titleTr: 'Kayıtlı Kartı Sil',
      messageAr: 'هل أنت متأكد من رغبتك في حذف بطاقة الدفع هذه من حسابك بشكل نهائي؟',
      messageTr: 'Bu kayıtlı ödeme kartını hesabınızdan kalıcı olarak silmek istediğinizden emin misiniz?',
      onConfirm: () => {
        const updated = savedCards.filter(c => c.id !== cardId);
        setSavedCards(updated);
        localStorage.setItem('alaa_saved_cards_v3', JSON.stringify(updated));

        // Delete from Firestore
        deleteCardFromFirestore(cardId).catch(err => console.error("Error deleting card from Firestore:", err));

        addToast(
          `🗑️ تم حذف بطاقة الدفع بنجاح!`,
          `🗑️ Ödeme kartı başarıyla silindi!`
        );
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
  const handleDownloadInvoicePDF = (order: Order) => {
    if (!order) return;
    try {
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      // Top Header Banner
      doc.setFillColor(32, 58, 84); // Navy #203a54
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
      doc.text(order.invoiceId || `INV-${order.id.replace('#ALAA-', '')}`, 153, 25);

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
      doc.text(`Invoice ID: ${order.invoiceId || 'INV-' + order.id.replace('#', '')}`, 15, 61);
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
        
        const unitPrice = item.price || Math.round(order.totalAmount / item.quantity);
        doc.text(`${unitPrice.toLocaleString('tr-TR')} TL`, 145, currentY);
        
        const itemTotal = (item.quantity * (item.price || 0)) || order.totalAmount;
        doc.text(`${itemTotal.toLocaleString('tr-TR')} TL`, 175, currentY);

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
      doc.text(`${subtotal.toLocaleString('tr-TR')} TL`, 175, currentY);
      currentY += 5;

      doc.text("VAT / KDV (20%):", 120, currentY);
      doc.text(`${taxAmount.toLocaleString('tr-TR')} TL`, 175, currentY);
      currentY += 6;

      doc.setDrawColor(32, 58, 84);
      doc.line(120, currentY - 2, 195, currentY - 2);

      doc.setTextColor(32, 58, 84);
      doc.setFont("Helvetica", "bold");
      doc.setFontSize(10);
      doc.text("Total Invoice Amount:", 120, currentY + 2);
      doc.text(`${order.totalAmount.toLocaleString('tr-TR')} TL`, 175, currentY + 2);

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

  // Handle sharing of the invoice via WhatsApp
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
    saveOrderToFirestore({ ...order, confirmed: true }).catch(err => console.error("Error saving confirmed order to Firestore:", err));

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
    let message = `🧾 ${isAr ? 'فاتورة طلب مؤكدة' : 'ONAYLANMIŞ SİPARİŞ FATURASI'}\n\n`;
    
    message += `📅 ${isAr ? 'التاريخ' : 'Tarih'}: ${order.date}\n`;
    message += `👤 ${isAr ? 'اسم الزبون' : 'Müşteri Adı'}: ${order.customerName}\n`;
    message += `📞 ${isAr ? 'رقم الهاتف' : 'Telefon Numarası'}: ${order.customerPhone}\n`;
    message += `🧾 ${isAr ? 'رقم الفاتورة' : 'Fatura No'}: ${order.invoiceId || `INV-${order.id.replace('#ALAA-', '')}`}\n`;
    message += `🧾 ${isAr ? 'رقم الطلب' : 'Sipariş No'}: ${order.id}\n\n`;

    message += `📋 ${isAr ? 'تفاصيل المنتجات' : 'Ürün Detayları'}:\n`;
    order.items.forEach((item, index) => {
        message += `${index + 1}. ${item.productName}\n`;
        if (item.variantName) {
            message += `- ${isAr ? 'النوع/المواصفات' : 'Tip/Model'}: ${item.variantName}\n`;
        }
        if (item.width && item.height) {
            message += `- ${isAr ? 'المقاس' : 'Ölçü'}: ${item.width} x ${item.height} cm\n`;
        } else if (item.area) {
            message += `- ${isAr ? 'المساحة' : 'Alan'}: ${item.area.toFixed(2)} m2\n`;
        }
        message += `- ${isAr ? 'الكمية' : 'Adet'}: ${item.quantity}\n`;
        message += `- ${isAr ? 'السعر' : 'Fiyat'}: ${item.price} TL\n`;
        if (item.note) {
            message += `- ${isAr ? 'ملاحظة' : 'Not'}: ${item.note}\n`;
        }
    });

    const kdvHaric = Math.round(order.totalAmount / 1.20);
    const kdvTutari = order.totalAmount - kdvHaric;
    message += `\n📦 ${isAr ? 'إجمالي عدد المواد' : 'Toplam Ürün'}: ${order.items.length}\n`;
    message += `💵 ${isAr ? 'المجموع بدون ضريبة' : 'KDV Hariç Tutar'}: ${kdvHaric} TL\n`;
    message += `📊 ${isAr ? 'ضريبة القيمة المضافة (%20 KDV)' : 'Katma Değer Vergisi (%20 KDV)'}: ${kdvTutari} TL\n`;
    message += `💰 ${isAr ? 'المجموع النهائي شامل الضريبة' : 'KDV Dahil Toplam'}: ${order.totalAmount} TL\n\n`;
    
    message += isAr 
        ? `مرحباً علاء ريكلام، لقد قمت بتأكيد طلبي والاطلاع على الفاتورة. يرجى البدء في التنفيذ.` 
        : `Merhaba Alaa Reklam, siparişimi onayladım ve faturamı görüntüledim. Lütfen işleme başlayın.`;

    const url = `https://api.whatsapp.com/send?phone=${CONTACT_INFO.whatsapp}&text=${encodeURIComponent(message)}`;
    try {
      window.open(url, '_blank');
    } catch (e) {
      console.error('WhatsApp popup blocked', e);
    }
  };

  // Handle confirming and sharing all pending/unconfirmed orders at once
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
      saveOrderToFirestore({ ...o, confirmed: true }).catch(err => console.error("Error bulk confirming order in Firestore:", err));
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

    // Build a single consolidated WhatsApp message for all unconfirmed orders
    const isAr = lang === 'ar';
    let message = `🧾 ${isAr ? 'تأكيد كافة الطلبات المعلقة دفعة واحدة' : 'TÜM ASKIYAKİ SİPARİŞLERİN TOPLU ONAYI'}\n\n`;
    message += `👤 ${isAr ? 'الزبون' : 'Müşteri'}: ${currentUser?.name || unconfirmed[0].customerName}\n`;
    message += `📞 ${isAr ? 'الهاتف' : 'Telefon'}: ${currentUser?.phone || unconfirmed[0].customerPhone}\n\n`;

    message += `📋 ${isAr ? 'تفاصيل الطلبات المؤكدة مجتمعة' : 'Onaylanan Toplu Siparişlerin Detayları'}:\n`;
    
    unconfirmed.forEach((order, idx) => {
      message += `🔹 ${isAr ? 'طلب رقم' : 'Sipariş No'}: ${order.id}\n`;
      message += `   - ${isAr ? 'القيمة' : 'Tutar'}: ${order.totalAmount.toLocaleString('tr-TR')} ₺\n`;
      if (order.items && order.items.length > 0) {
        order.items.forEach(item => {
          message += `   - • ${item.productName} (${item.quantity} ${isAr ? 'قطع' : 'adet'})\n`;
        });
      }
      message += `\n`;
    });

    const totalAll = unconfirmed.reduce((sum, o) => sum + o.totalAmount, 0);
    message += `💰 ${isAr ? 'الإجمالي العام لكافة الطلبات' : 'Tüm Siparişlerin Genel Toplamı'}: ${totalAll.toLocaleString('tr-TR')} ₺\n\n`;
    message += isAr 
      ? `مرحباً علاء ريكلام، لقد قمت بتأكيد هذه الطلبات مجتمعة وبانتظار بدء التجهيز والطباعة فوراً بموجب الفاتورة.` 
      : `Merhaba Alaa Reklam, bu siparişleri toplu olarak onayladım ve ödeme/baskı sırasına alınmasını rica ederim.`;

    const cleanPhone = CONTACT_INFO.whatsapp.replace(/\D/g, '');
    const url = `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(message)}`;
    try {
      window.open(url, '_blank');
    } catch (e) {
      console.error('WhatsApp popup blocked', e);
    }
  };

  // Quick select order to view in stepper tracking
  const handleSelectOrder = (order: Order) => {
    setTrackingId(order.id);
    setSearchedOrder(order);
    setSearchError('');
    setTimeout(() => {
      document.getElementById('stepper-tracking-view')?.scrollIntoView({ behavior: 'smooth' });
    }, 100);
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
        saveOrderToFirestore(updatedOrder).catch(err => console.error("Error updating order status in Firestore:", err));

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

  // Admin: Update payment status (Paid / Pending)
  const handleUpdatePaymentStatus = (orderId: string, newPaymentStatus: PaymentStatus) => {
    const updatedOrders = orders.map(o => {
      if (o.id === orderId) {
        const payAr = newPaymentStatus === 'paid' ? 'مدفوعة ✅' : 'قيد الانتظار ⏳';
        const payTr = newPaymentStatus === 'paid' ? 'Ödendi ✅' : 'Beklemede ⏳';

        addToast(
          `🧾 تحديث الفاتورة ${orderId}: حالة الدفع أصبحت [${payAr}]`,
          `🧾 Fatura güncelleme ${orderId}: Ödeme durumu [${payTr}] olarak değişti`
        );

        const updatedOrder = { ...o, paymentStatus: newPaymentStatus };
        // Save update to Firestore
        saveOrderToFirestore(updatedOrder).catch(err => console.error("Error updating order payment status in Firestore:", err));

        return updatedOrder;
      }
      return o;
    });

    setOrders(updatedOrders);
    localStorage.setItem('alaa_orders', JSON.stringify(updatedOrders));
    window.dispatchEvent(new Event('order-placed'));

    if (searchedOrder && searchedOrder.id === orderId) {
      setSearchedOrder({ ...searchedOrder, paymentStatus: newPaymentStatus });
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

  // Admin: Create simulated order
  const handleCreateSimulatedOrder = () => {
    const randomId = `#ALAA-${Math.floor(1000 + Math.random() * 9000)}`;
    const newSimOrder: Order = {
      id: randomId,
      customerName: lang === 'ar' ? 'زبون تجريبي جديد' : 'Yeni Demo Müşteri',
      customerPhone: '05300000000',
      customerEmail: currentUser ? currentUser.email : 'demo@example.com',
      date: new Date().toISOString().split('T')[0],
      status: 'received',
      paymentStatus: 'pending',
      totalAmount: 1200,
      note: 'طلب عينة تجريبية لمحاكاة النظام',
      invoiceId: `INV-${randomId.replace('#ALAA-', '')}`,
      items: [
        {
          id: `sim-item-${Date.now()}`,
          productId: 'CYML4',
          productName: 'بروشورات إعلانية فاخرة (Brochures)',
          variantName: 'ورق كوشيه 150 غرام - طباعة وجهين ملون',
          price: 1200,
          quantity: 1000,
          image: 'https://placehold.co/300x200/1e3a8a/ffffff?text=Brochures',
          note: 'تصميم تجاري جاهز'
        }
      ]
    };

    const updated = [newSimOrder, ...orders];
    setOrders(updated);
    localStorage.setItem('alaa_orders', JSON.stringify(updated));

    // Save to Firestore
    saveOrderToFirestore(newSimOrder).catch(err => console.error("Error saving simulated order to Firestore:", err));

    window.dispatchEvent(new Event('order-placed'));

    addToast(
      `🆕 تم إنشاء طلب تجريبي جديد بنجاح: ${randomId}`,
      `🆕 Yeni demo sipariş oluşturuldu: ${randomId}`
    );
  };

  // Admin: Reset database to default mock states
  const handleResetDemoData = () => {
    setConfirmModal({
      isOpen: true,
      titleAr: 'إعادة ضبط البيانات التجريبية',
      titleTr: 'Demo Verilerini Sıfırla',
      messageAr: 'هل تود استعادة الطلبات الافتراضية التجريبية وتصفير التعديلات المحلية الحالية؟',
      messageTr: 'Demo sipariş verilerini sıfırlamak istiyor musunuz? Yeni eklediğiniz siparişler silinecektir.',
      onConfirm: () => {
        localStorage.setItem('alaa_orders', JSON.stringify(INITIAL_MOCK_ORDERS));
        localStorage.setItem('alaa_users', JSON.stringify(INITIAL_MOCK_USERS));
        setOrders(INITIAL_MOCK_ORDERS);
        setUsers(INITIAL_MOCK_USERS);
        setSearchedOrder(null);
        setActiveInvoiceOrder(null);
        setSearchError('');

        // Reset Firestore
        resetFirestoreDemoData(INITIAL_MOCK_USERS, INITIAL_MOCK_ORDERS).catch(err => console.error("Error resetting Firestore demo data:", err));

        window.dispatchEvent(new Event('order-placed'));
        addToast(
          '🔄 تم تصفير قاعدة البيانات واستعادة قيم المحاكاة الافتراضية',
          '🔄 Veritabanı varsayılana sıfırlandı ve demo verileri geri yüklendi.'
        );
      }
    });
  };
  // Helpers
  const getStatusIndex = (currentStatus: OrderStatus) => {
    return STATUS_STAGES.findIndex(stage => stage.key === currentStatus);
  };

  const activeIndex = searchedOrder ? getStatusIndex(searchedOrder.status) : 0;

  // Filter admin orders
  const filteredAdminOrders = orders.filter(o => 
    o.id.toLowerCase().includes(adminSearchQuery.toLowerCase()) ||
    o.customerName.toLowerCase().includes(adminSearchQuery.toLowerCase()) ||
    o.customerPhone.includes(adminSearchQuery) ||
    (o.customerEmail && o.customerEmail.toLowerCase().includes(adminSearchQuery.toLowerCase()))
  );

  // Get orders belonging strictly to the logged-in user (match email or phone)
  const myPersonalOrders = orders.filter(o => {
    if (!currentUser) return [];
    const userEmail = currentUser.email.toLowerCase();
    const userPhone = currentUser.phone;
    return (
      (o.customerEmail && o.customerEmail.toLowerCase() === userEmail) ||
      o.customerPhone === userPhone ||
      o.customerName.toLowerCase() === currentUser.name.toLowerCase()
    );
  });

  // Calculate stats for logged in customer
  const totalSpent = myPersonalOrders.reduce((sum, o) => sum + o.totalAmount, 0);
  const activeOrdersCount = myPersonalOrders.filter(o => o.status !== 'delivered').length;
  const pendingInvoicesCount = myPersonalOrders.filter(o => o.paymentStatus === 'pending').length;

  // Route legacy dashboard tabs to consolidated ones
  useEffect(() => {
    if (dashboardTab === 'transactions' || dashboardTab === 'notifications') {
      setDashboardTab('orders');
    } else if (dashboardTab === 'password') {
      setDashboardTab('profile');
    } else if (dashboardTab === 'saved-cards') {
      setDashboardTab('payments');
    }
  }, [dashboardTab]);

  // Set default active order to track when profile loaded
  useEffect(() => {
    if (currentUser && myPersonalOrders.length > 0 && !searchedOrder) {
      setSearchedOrder(myPersonalOrders[0]);
    }
  }, [currentUser, myPersonalOrders, searchedOrder]);

  const getStatusBadge = (status: OrderStatus) => {
    const stage = STATUS_STAGES.find(s => s.key === status);
    if (!stage) return null;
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

  const getConfirmationStatusBadge = (confirmed?: boolean) => {
    if (confirmed) {
      return (
        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold border bg-emerald-50 text-emerald-700 border-emerald-200 inline-flex items-center gap-1">
          <i className="fas fa-check-circle text-[10px]"></i>
          <span>{lang === 'ar' ? 'مؤكد 🟢' : 'Onaylandı 🟢'}</span>
        </span>
      );
    }
    return (
      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold border bg-rose-50 text-rose-700 border-rose-200 inline-flex items-center gap-1 animate-pulse">
        <i className="fas fa-exclamation-circle text-[10px]"></i>
        <span>{lang === 'ar' ? 'بانتظار التأكيد ⚠️' : 'Onay Bekliyor ⚠️'}</span>
      </span>
    );
  };

  return (
    <div className="container mx-auto max-w-6xl px-4 py-8 font-sans relative">
      
      {/* Toast Notification Container */}
      <div className="fixed bottom-5 left-5 z-[5000] space-y-2 max-w-sm pointer-events-none">
        {notifications.map(t => (
          <div key={t.id} className="bg-slate-900 text-white rounded-2xl p-4 shadow-2xl border border-slate-700 flex gap-3 items-start animate-slide-in-right pointer-events-auto">
            <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
              <i className="fas fa-bell"></i>
            </div>
            <div>
              <p className="text-xs font-black leading-relaxed">{lang === 'ar' ? t.textAr : t.textTr}</p>
              <span className="text-[9px] text-slate-400 mt-0.5 block font-mono">{lang === 'ar' ? 'نظام الإشعارات الفوري' : 'Canlı Bildirim Sistemi'}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Main Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8 border-b pb-6">
        <div>
          <span className="text-xs font-bold text-amber-600 uppercase tracking-wider block mb-1">
            {lang === 'ar' ? 'تتبع طلبياتك' : 'MÜŞTERİ PORTALI & FATURA TAKİBİ'}
          </span>
          <h1 className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <i className="fas fa-file-invoice-dollar text-blue-900"></i>
            {lang === 'ar' ? 'نظام الفواتير وتتبع الطلبات المتكامل' : 'Sipariş Yönetimi & Fatura Sistemi'}
          </h1>
          <p className="text-slate-500 text-xs md:text-sm mt-1">
            {lang === 'ar' 
              ? 'سجل دخولك لتشاهد فواتيرك وتتابع طلباتك.' 
              : 'Hesabınıza giriş yaparak faturalarınızı yönetebilir, baskı ve montaj süreçlerini canlı izleyebilirsiniz.'}
          </p>
        </div>

        {/* Top controls: Admin switcher & Logout */}
        <div className="flex flex-wrap items-center gap-3 self-start md:self-auto">
          {currentUser && (
            <button 
              onClick={handleLogout}
              className="bg-red-50 hover:bg-red-100 text-red-600 text-xs font-black px-4 py-2.5 rounded-xl border border-red-200 transition-all flex items-center gap-2 shadow-sm"
            >
              <i className="fas fa-sign-out-alt"></i>
              <span>{lang === 'ar' ? 'تسجيل الخروج 👤' : 'Çıkış Yap 👤'}</span>
            </button>
          )}

          <button 
            onClick={() => setIsAdminMode(!isAdminMode)}
            className={`px-4 py-2.5 rounded-xl text-xs font-black transition-all duration-300 flex items-center gap-2 shadow-sm border ${
              isAdminMode 
                ? 'bg-slate-900 text-white border-slate-900 ring-4 ring-slate-950/10' 
                : 'bg-white text-slate-700 hover:text-slate-900 hover:bg-slate-50 border-slate-200'
            }`}
          >
            <i className={`fas ${isAdminMode ? 'fa-user-tie text-emerald-400' : 'fa-cog text-slate-400'}`}></i>
            <span>
              {isAdminMode 
                ? (lang === 'ar' ? 'الخروج من لوحة الإدارة 👤' : 'Yönetici Panelinden Çık 👤')
                : (lang === 'ar' ? 'محاكاة لوحة الإدارة والمبيعات ⚙️' : 'Yönetici & Satış Paneli (Simüle) ⚙️')}
            </span>
          </button>
        </div>
      </div>

      {/* Main Content Layout */}
      {isAdminMode ? (
        /* ============================================================================== */
        /* ==================== MERCHANT / ADMIN SIMULATOR PANEL ======================= */
        /* ============================================================================== */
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
                onClick={handleCreateSimulatedOrder}
                className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-4 py-2.5 rounded-xl transition flex items-center gap-1.5 shadow-md shadow-emerald-950/20"
              >
                <i className="fas fa-plus"></i>
                {lang === 'ar' ? 'إنشاء طلب وفاتورة تجريبية' : 'Demo Sipariş & Fatura Ekle'}
              </button>
              <button 
                onClick={handleResetDemoData}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold px-4 py-2.5 rounded-xl border border-slate-700/60 transition flex items-center gap-1.5"
              >
                <i className="fas fa-redo"></i>
                {lang === 'ar' ? 'إعادة ضبط المستودع' : 'Verileri Sıfırla'}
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
                  className="w-full bg-white text-xs rounded-xl border border-slate-200 p-2.5 pl-8 focus:border-blue-600 focus:ring-1 focus:ring-blue-600 outline-none transition"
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
                          <div className="font-black text-blue-900">{order.invoiceId || `INV-${order.id.replace('#ALAA-', '')}`}</div>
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
                                <span className="bg-slate-100 text-slate-600 font-bold px-1 rounded text-[9px]">x{item.quantity}</span>
                                <span className="truncate">{item.productName}</span>
                              </div>
                            ))}
                          </div>
                        </td>

                        {/* Total Tutar */}
                        <td className="p-4 font-mono font-black text-slate-900 text-xs">
                          {order.totalAmount} TL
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

                            {/* Alert WhatsApp trigger */}
                            <a
                              href={`https://api.whatsapp.com/send?phone=${order.customerPhone}&text=${encodeURIComponent(
                                lang === 'ar'
                                  ? `أهلاً ${order.customerName}، يسعدنا إعلامك بتحديث حالة فاتورتك رقم ${order.invoiceId || `INV-${order.id}`} لطلبك رقم ${order.id}. حالة السداد: [${order.paymentStatus === 'paid' ? 'تم الدفع ✅' : 'بانتظار الدفع ⏳'}]، وحالة التجهيز: [${STATUS_STAGES.find(s => s.key === order.status)?.labelAr}]. شكراً لتعاملك مع علاء ريكلام!`
                                  : `Merhaba ${order.customerName}, ${order.id} numaralı siparişinize ait ${order.invoiceId || `INV-${order.id}`} numaralı faturanız güncellenmiştir. Ödeme Durumu: [${order.paymentStatus === 'paid' ? 'Ödendi ✅' : 'Ödeme Bekliyor ⏳'}], Sipariş Aşaması: [${STATUS_STAGES.find(s => s.key === order.status)?.labelTr}]. Alaa Reklam'ı tercih ettiğiniz için teşekkür ederiz!`
                              )}`}
                              target="_blank"
                              rel="noreferrer"
                              title={lang === 'ar' ? 'إرسال تنبيه مخصص واتساب' : 'Müşteriye WhatsApp Bildirimi Gönder'}
                              className="bg-green-50 hover:bg-green-600 hover:text-white text-green-600 p-2 rounded-lg border border-green-100 transition"
                            >
                              <i className="fab fa-whatsapp"></i>
                            </a>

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
        /* ============================================================================== */
        /* ==================== CUSTOMER / CLIENT WORKFLOW ============================= */
        /* ============================================================================== */
        <div className="space-y-8 animate-fade-in">
          
          {!currentUser ? (
            /* ==================== 1. CUSTOMER PORTAL ENTRANCE: SCREENSHOT 2 LOGIN / SIGNUP ==================== */
            <div className="py-10 max-w-2xl mx-auto space-y-8 animate-fade-in">
              {/* Header section matching Screenshot 2 */}
              <div className="text-center">
                <h2 className="text-3xl font-black text-[#203a54] tracking-tight">
                  {authTab === 'login' && (lang === 'ar' ? 'تسجيل الدخول' : 'Giriş Yap')}
                  {authTab === 'signup' && (lang === 'ar' ? 'إنشاء حساب جديد' : 'Hesap Oluştur')}
                  {authTab === 'forgot' && (lang === 'ar' ? 'استرجاع كلمة المرور' : 'Şifremi Unuttum')}
                </h2>
                <p className="text-slate-400 text-xs md:text-sm mt-2">
                  {authTab === 'login' && (lang === 'ar' ? 'أهلاً بك مجدداً يا صديقنا! سجّل دخولك لتشاركنا متابعة تحفتك الإبداعية والاطلاع على طلباتك بكل حب وأمان 🤝💖' : 'Tekrar hoş geldiniz dostumuz! Yaratıcı siparişinizin her anını bizimle sevgiyle takip etmek için kolayca giriş yapın 🤝💖')}
                  {authTab === 'signup' && (lang === 'ar' ? 'انضم إلى عائلتنا الإبداعية اليوم! واستمتع بمتابعة دافئة خطوة بخطوة لكافة مراحل تصميم منتجاتك المطبوعة 🥰🚀' : 'Yaratıcı ailemize bugün katılın! Baskı ve tasarım süreçlerini adım adım samimiyetle izlemenin keyfini çıkarın 🥰🚀')}
                  {authTab === 'forgot' && (lang === 'ar' ? 'لا تقلق، سنساعدك على استعادة حسابك. أدخل بريدك الإلكتروني لإعادة تعيين كلمة المرور آمنًا وبسرعة.' : 'Endişelenmeyin, hesabınızı kurtarmanıza yardımcı olacağız. Güvenli şifre sıfırlama bağlantısı için e-postanızı girin.')}
                </p>
              </div>

              {/* Centered White Card Container */}
              <div className="bg-white rounded-3xl border border-slate-200/95 shadow-sm p-8 md:p-10 space-y-6">
                
                {/* Auth Feedback Alerts */}
                {authError && (
                  <div className="p-3.5 bg-red-50 border border-red-100 rounded-xl text-red-600 text-xs leading-relaxed">
                    <i className="fas fa-exclamation-circle ml-1.5 font-bold"></i>
                    {authError}
                  </div>
                )}
                {authSuccess && (
                  <div className="p-3.5 bg-emerald-50 border border-emerald-100 rounded-xl text-emerald-700 text-xs leading-relaxed font-bold">
                    <i className="fas fa-check-circle ml-1.5"></i>
                    {authSuccess}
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
                        placeholder={lang === 'ar' ? 'البريد الإلكتروني' : 'E-posta Adresi'}
                        value={loginIdentifier}
                        onChange={(e) => setLoginIdentifier(e.target.value)}
                        className="w-full bg-white text-xs md:text-sm rounded-lg border border-slate-200 p-3 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-700 font-bold mb-1.5 text-xs md:text-sm text-start">
                        {lang === 'ar' ? 'كلمة المرور' : 'Şifre'}
                      </label>
                      <input
                        type="password"
                        required
                        placeholder={lang === 'ar' ? 'كلمة المرور' : 'Şifre'}
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        className="w-full bg-white text-xs md:text-sm rounded-lg border border-slate-200 p-3 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition"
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

                    {/* Buttons Side by Side matching Screenshot 2 exactly */}
                    <div className="flex flex-row gap-4 pt-4">
                      {/* Left button: Register (Green) */}
                      <button
                        type="button"
                        disabled={isAuthLoading}
                        onClick={() => { setAuthTab('signup'); setAuthError(''); setAuthSuccess(''); }}
                        className="flex-1 bg-[#10a37f] hover:bg-[#0e8d6d] text-white font-bold py-3 px-6 rounded-lg transition text-center text-xs md:text-sm shadow-xs"
                      >
                        {lang === 'ar' ? 'سجل' : 'Kayıt Ol'}
                      </button>

                      {/* Right button: Login (Dark Blue) */}
                      <button
                        type="submit"
                        disabled={isAuthLoading}
                        className="flex-1 bg-[#203a54] hover:bg-[#152739] text-white font-bold py-3 px-6 rounded-lg transition text-center text-xs md:text-sm shadow-xs flex items-center justify-center gap-2"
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

                    {/* Divider */}
                    <div className="relative flex py-2 items-center">
                      <div className="flex-grow border-t border-slate-200"></div>
                      <span className="flex-shrink mx-4 text-slate-400 text-[11px] font-bold uppercase">{lang === 'ar' ? 'أو سجل عبر' : 'Veya ile giriş yap'}</span>
                      <div className="flex-grow border-t border-slate-200"></div>
                    </div>

                    {/* Google Login Button */}
                    <button
                      type="button"
                      disabled={isAuthLoading}
                      onClick={handleGoogleSignIn}
                      className="w-full bg-white hover:bg-slate-50 text-slate-700 font-bold py-3 px-6 rounded-lg border border-slate-200 hover:border-slate-300 transition text-center text-xs md:text-sm shadow-xs flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none">
                        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05"/>
                        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335"/>
                      </svg>
                      <span>{lang === 'ar' ? 'تسجيل الدخول بواسطة Google' : 'Google ile Giriş Yap'}</span>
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
                        placeholder={lang === 'ar' ? 'أحمد الجاسم' : 'Ahmet Yılmaz'}
                        value={signupName}
                        onChange={(e) => setSignupName(e.target.value)}
                        className="w-full bg-white text-xs md:text-sm rounded-lg border border-slate-200 p-3 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-700 font-bold mb-1.5 text-xs md:text-sm text-start">
                        {lang === 'ar' ? 'رقم الهاتف (للتواصل)' : 'Telefon Numarası'}
                      </label>
                      <input
                        type="tel"
                        required
                        placeholder="05342119302"
                        value={signupPhone}
                        onChange={(e) => setSignupPhone(e.target.value)}
                        className="w-full bg-white text-xs md:text-sm rounded-lg border border-slate-200 p-3 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-700 font-bold mb-1.5 text-xs md:text-sm text-start">
                        {lang === 'ar' ? 'البريد الإلكتروني' : 'E-posta Adresi'}
                      </label>
                      <input
                        type="email"
                        required
                        placeholder="your.email@example.com"
                        value={signupEmail}
                        onChange={(e) => setSignupEmail(e.target.value)}
                        className="w-full bg-white text-xs md:text-sm rounded-lg border border-slate-200 p-3 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-700 font-bold mb-1.5 text-xs md:text-sm text-start">
                        {lang === 'ar' ? 'إنشاء كلمة المرور' : 'Yeni Şifre'}
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        placeholder="••••••••"
                        value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        className="w-full bg-white text-xs md:text-sm rounded-lg border border-slate-200 p-3 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition"
                      />
                    </div>

                    <div className="flex flex-row gap-4 pt-4">
                      {/* Left: Login instead */}
                      <button
                        type="button"
                        disabled={isAuthLoading}
                        onClick={() => { setAuthTab('login'); setAuthError(''); setAuthSuccess(''); }}
                        className="flex-1 bg-[#203a54] hover:bg-[#152739] text-white font-bold py-3 px-6 rounded-lg transition text-center text-xs md:text-sm"
                      >
                        {lang === 'ar' ? 'تسجيل الدخول' : 'Giriş Yap'}
                      </button>

                      {/* Right: Submit Register */}
                      <button
                        type="submit"
                        disabled={isAuthLoading}
                        className="flex-1 bg-[#10a37f] hover:bg-[#0e8d6d] text-white font-bold py-3 px-6 rounded-lg transition text-center text-xs md:text-sm flex items-center justify-center gap-2"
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
                        placeholder="your.email@example.com"
                        value={forgotIdentifier}
                        onChange={(e) => setForgotIdentifier(e.target.value)}
                        className="w-full bg-white text-xs md:text-sm rounded-lg border border-slate-200 p-3 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition"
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
                        className="flex-1 bg-[#203a54] hover:bg-[#152739] text-white font-bold py-3 px-6 rounded-lg transition text-center text-xs md:text-sm"
                      >
                        {lang === 'ar' ? 'استعادة كلمة المرور' : 'Şifreyi Sıfırla'}
                      </button>
                    </div>
                  </form>
                )}

              </div>

              {/* Quick credentials helper */}
              <div className="text-center text-slate-400 text-[11px] max-w-md mx-auto bg-white/40 p-3 rounded-xl border border-slate-200/50">
                <span className="font-bold text-slate-600 block mb-1">💡 {lang === 'ar' ? 'حساب تجريبي للمعاينة الفورية:' : 'Hızlı Giriş İçin Test Hesabı:'}</span>
                {lang === 'ar' ? 'البريد الإلكتروني:' : 'E-posta:'} <strong className="text-slate-700 font-mono">ahmed.jassim@example.com</strong> | {lang === 'ar' ? 'الرمز:' : 'Şifre:'} <strong className="text-slate-700 font-mono">password123</strong>
              </div>

            </div>

            ) : (
            /* ==================== 2. LOGGED-IN CUSTOMER PORTAL ENHANCED MULTI-TAB PORTAL ==================== */
            <div className="space-y-6 animate-fade-in">
              {/* Dashboard Top Header Bar with Smart Notifications Bell */}
              <div className="flex justify-between items-center bg-white p-4 px-6 rounded-3xl border border-slate-200/90 shadow-xs">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 bg-[#203a54]/5 text-[#203a54] rounded-full flex items-center justify-center font-black">
                    <i className="fas fa-th-large text-sm"></i>
                  </div>
                  <div>
                    <h2 className="font-black text-slate-800 text-sm md:text-base">
                      {lang === 'ar' ? 'تتبع طلبياتك' : 'Müşteri Hizmet Portalı'}
                    </h2>
                    <p className="text-[10px] text-slate-400 font-medium">
                      {lang === 'ar' ? 'إدارة الطلبات، متابعة الإنتاج والتواصل المباشر' : 'Sipariş yönetimi, üretim takibi ve doğrudan iletişim'}
                    </p>
                  </div>
                </div>

                {/* Notifications Bell with Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowUserNotifications(!showUserNotifications)}
                    className="w-10 h-10 bg-slate-50 hover:bg-slate-100 text-slate-600 hover:text-slate-800 rounded-full flex items-center justify-center border border-slate-200 transition relative"
                  >
                    <i className="fas fa-bell text-sm"></i>
                    {userNotifications.filter(n => !n.read).length > 0 && (
                      <span className="absolute -top-1 -right-1 bg-red-500 text-white font-extrabold font-mono text-[9px] w-5 h-5 rounded-full flex items-center justify-center animate-bounce border-2 border-white">
                        {userNotifications.filter(n => !n.read).length}
                      </span>
                    )}
                  </button>

                  {/* Dropdown Box */}
                  {showUserNotifications && (
                    <div className="absolute right-0 mt-3 w-80 bg-white rounded-2xl border border-slate-200 shadow-2xl z-[5000] p-4 space-y-3.5 animate-scale-up">
                      <div className="flex justify-between items-center border-b pb-2 border-slate-100">
                        <span className="font-black text-slate-800 text-xs flex items-center gap-1.5">
                          <i className="fas fa-bell text-amber-500"></i>
                          {lang === 'ar' ? 'التنبيهات والإشعارات الذكية' : 'Akıllı Bildirimler'}
                        </span>
                        {userNotifications.length > 0 && (
                          <button
                            onClick={handleMarkAllUserNotificationsRead}
                            className="text-[10px] text-blue-600 hover:text-blue-800 font-bold"
                          >
                            {lang === 'ar' ? 'تحديد الكل كمقروء' : 'Hepsini Oku'}
                          </button>
                        )}
                      </div>

                      <div className="max-h-64 overflow-y-auto space-y-2.5">
                        {!userNotifications || userNotifications.length === 0 ? (
                          <div className="py-6 text-center text-slate-400 text-[11px] space-y-1">
                            <i className="far fa-bell-slash text-xl text-slate-300 block"></i>
                            <span>{lang === 'ar' ? 'لا توجد تنبيهات جديدة في حسابك حالياً.' : 'Şu anda yeni bir bildiriminiz bulunmuyor.'}</span>
                          </div>
                        ) : (
                          userNotifications.map((notif) => (
                            <div
                              key={notif.id}
                              onClick={() => {
                                handleMarkUserNotificationRead(notif.id);
                                const found = orders.find(o => o.id === notif.orderId);
                                if (found) {
                                  handleSelectOrder(found);
                                  setDashboardTab('orders');
                                }
                                setShowUserNotifications(false);
                              }}
                              className={`p-3 rounded-xl border transition cursor-pointer text-start space-y-1 ${notif.read ? 'bg-white border-slate-100 opacity-75' : 'bg-amber-50/40 border-amber-200/50 hover:bg-amber-50'}`}
                            >
                              <div className="flex justify-between items-center">
                                <span className="font-extrabold text-[11px] text-slate-800">
                                  {lang === 'ar' ? notif.titleAr : notif.titleTr}
                                </span>
                                <span className="text-[9px] text-slate-400 font-mono">{notif.date}</span>
                              </div>
                              <p className="text-[10px] text-slate-500 leading-relaxed font-medium">
                                {lang === 'ar' ? notif.bodyAr : notif.bodyTr}
                              </p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start text-start">
              
              {/* Left Column: Trendyol-style Customer Sidebar (3 Cols) */}
              <div className="lg:col-span-3 space-y-6">
                <div className="bg-white rounded-3xl border border-slate-200/95 shadow-xs p-6 space-y-6 text-center">
                  {/* User Head / Initials avatar */}
                  <div className="space-y-4">
                    <div className="w-24 h-24 rounded-full bg-[#203a54] flex items-center justify-center text-white text-3xl mx-auto shadow-md relative group border-4 border-slate-100">
                      <i className="far fa-user text-3xl"></i>
                      <div className="absolute bottom-0 right-0 w-6 h-6 bg-emerald-500 rounded-full border-2 border-white flex items-center justify-center" title="Online">
                        <div className="w-2 h-2 bg-white rounded-full animate-pulse"></div>
                      </div>
                    </div>
                    <div>
                      <h4 className="font-black text-slate-800 text-base">{currentUser.name}</h4>
                      <p className="text-[10px] text-slate-400 font-mono mt-1 break-all">{currentUser.email}</p>
                      <span className="inline-block bg-slate-100 text-slate-500 font-bold text-[9px] px-2 py-0.5 rounded-full mt-1.5 uppercase">
                        {lang === 'ar' ? 'عميل مفضل' : 'Seçkin Üye'}
                      </span>
                    </div>
                  </div>

                  {/* Vertical Menu Buttons */}
                  <div className="border-t border-slate-100 pt-5 text-start">
                    <ul className="space-y-1">
                      {[
                        { key: 'orders', labelAr: 'سجل الطلبات والمتابعة 📦', labelTr: 'Siparişlerim & Canlı Takip 📦', icon: 'fa-box' },
                        { key: 'profile', labelAr: 'الملف الشخصي والعنوان 👤', labelTr: 'Profilim & Adresim 👤', icon: 'fa-user' },
                        { key: 'payments', labelAr: 'الفواتير وبطاقات الدفع 💳', labelTr: 'Ödemeler & Kartlarım 💳', icon: 'fa-credit-card' },
                        { key: 'support', labelAr: 'الدعم المباشر والرسائل 💬', labelTr: 'Canlı Destek & Sohbet 💬', icon: 'fa-comments', badgeCount: supportMessages.filter(m => m.recipientId === currentUser?.id && m.read === false).length }
                      ].map((item) => {
                        const isActive = dashboardTab === item.key;
                        const itemBadgeCount = (item as any).badgeCount || 0;
                        return (
                          <li key={item.key}>
                            <button
                              type="button"
                              onClick={() => {
                                setDashboardTab(item.key as any);
                                setProfileSuccess('');
                                setPasswordSuccess('');
                                setPasswordError('');
                              }}
                              className={`w-full text-start px-4 py-2.5 rounded-xl text-xs font-black transition flex items-center justify-between ${
                                isActive 
                                  ? 'bg-[#203a54] text-white shadow-xs' 
                                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                              }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <i className={`fas ${item.icon} text-sm ${isActive ? 'text-amber-400' : 'text-slate-400'}`}></i>
                                <span>{lang === 'ar' ? item.labelAr : item.labelTr}</span>
                              </div>
                              {itemBadgeCount > 0 && (
                                <span className="bg-red-500 text-white text-[9px] font-black px-2 py-0.5 rounded-full shrink-0 animate-pulse">
                                  {itemBadgeCount}
                                </span>
                              )}
                            </button>
                          </li>
                        );
                      })}
                      {/* Logout Link */}
                      <li className="pt-2 border-t border-slate-100 mt-2">
                        <button
                          type="button"
                          onClick={handleLogout}
                          className="w-full text-start px-4 py-2.5 rounded-xl text-xs font-black text-red-600 hover:bg-red-50 transition flex items-center gap-2.5"
                        >
                          <i className="fas fa-sign-out-alt text-sm text-red-400"></i>
                          <span>{lang === 'ar' ? 'تسجيل الخروج' : 'Çıkış Yap'}</span>
                        </button>
                      </li>
                    </ul>
                  </div>
                </div>
              </div>

              {/* Right Column: Dynamic Tab Panels (9 Cols) */}
              <div className="lg:col-span-9 space-y-6">
                
                {/* 1. ORDERS / OVERVIEW TAB PANEL */}
                {dashboardTab === 'orders' && (
                  <div className="space-y-6 animate-fade-in text-start">
                    
                    {/* Human-Centric Personalized Welcome Banner & Recommendations */}
                    <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-100 rounded-3xl p-6 flex flex-col md:flex-row items-center justify-between gap-6 shadow-xs relative overflow-hidden animate-fade-in">
                      <div className="space-y-2 relative z-10">
                        <span className="text-blue-600 text-[10px] font-black uppercase tracking-wider bg-blue-100 px-2.5 py-1 rounded-full">
                          {lang === 'ar' ? 'اقتراحات مصممة خصيصاً لك ✨' : 'Sizin İçin Özel Öneriler ✨'}
                        </span>
                        <h3 className="text-slate-800 font-black text-lg">
                          {lang === 'ar' 
                            ? `يا أهلاً بك مجدداً يا ${currentUser.name}! نحن سعداء جداً بوجودك معنا اليوم ❤️`
                            : `Tekrar hoş geldin ${currentUser.name}! Bugün sizi aramızda gördüğümüz için çok mutluyuz ❤️`}
                        </h3>
                        <p className="text-slate-500 text-xs leading-relaxed max-w-xl">
                          {lang === 'ar'
                            ? (currentUser.industry 
                                ? `بناءً على نشاطك في مجال "${currentUser.industry}"، قمنا بتنظيم باقة من المطبوعات الأكثر ملاءمة لأعمالك لنوفر عليك الوقت والمجهود.`
                                : `نحن متحمسون لمساعدتك في إطلاق هويتك البصرية وتصميم مطبوعاتك بأرقى المواصفات المحلية والعالمية. تفقد اقتراحاتنا الذكية بالأسفل!`)
                            : (currentUser.industry
                                ? `"${currentUser.industry}" sektöründeki faaliyetlerinize özel en popüler ürünlerimizi sizin için listeledik.`
                                : `Markanızı bir üst seviyeye taşıyacak en kaliteli baskı çözümleri için hazırladığımız özel önerilere göz atın!`)}
                        </p>
                      </div>

                      <div className="flex gap-2.5 shrink-0 relative z-10 w-full md:w-auto">
                        <button 
                          onClick={() => setPage('shop')}
                          className="flex-grow md:flex-none bg-blue-600 hover:bg-blue-700 text-white text-xs font-black py-3 px-5 rounded-xl transition shadow-md active:scale-95"
                        >
                          {lang === 'ar' ? 'تصفح الاقتراحات الذكية 🛍️' : 'Akıllı Önerileri İncele 🛍️'}
                        </button>
                        <button 
                          onClick={() => setPage('ai-chat')}
                          className="flex-grow md:flex-none bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-black py-3 px-5 rounded-xl transition active:scale-95"
                        >
                          {lang === 'ar' ? 'استشر مساعد الذكاء الاصطناعي 🤖' : 'Yapay Zeka Asistanı 🤖'}
                        </button>
                      </div>
                      
                      <div className="absolute top-0 right-0 w-32 h-32 bg-blue-200/20 rounded-full blur-2xl"></div>
                    </div>

                    {/* Active Promotions & Announcements (Merged from Notifications Tab) */}
                    {activePromos.filter(p => !dismissedNotifications.includes(p.id)).length > 0 && (
                      <div className="bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-red-500/10 border border-orange-200/50 rounded-2xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 animate-fade-in">
                        <div className="flex gap-3 items-center min-w-0">
                          <div className="w-10 h-10 bg-orange-500 text-white flex items-center justify-center rounded-xl text-lg shrink-0 animate-bounce-slow">
                            <i className="fas fa-gift"></i>
                          </div>
                          <div className="text-start min-w-0">
                            <h4 className="font-extrabold text-xs md:text-sm text-slate-800 flex items-center gap-1.5 flex-wrap">
                              <span>{lang === 'ar' ? 'عرض حصري نشط ومستمر حالياً! 🔥' : 'Aktif Özel Kampanyamız! 🔥'}</span>
                              {activePromos.filter(p => !dismissedNotifications.includes(p.id))[0].discountCode && (
                                <span className="bg-orange-500 text-white text-[9px] font-black px-1.5 py-0.5 rounded-full uppercase shrink-0 font-mono tracking-wider">
                                  {activePromos.filter(p => !dismissedNotifications.includes(p.id))[0].discountCode}
                                </span>
                              )}
                            </h4>
                            <p className="text-[11px] text-slate-500 leading-normal line-clamp-1 mt-0.5">
                              {lang === 'ar' 
                                ? `${activePromos.filter(p => !dismissedNotifications.includes(p.id))[0].titleAr} - ${activePromos.filter(p => !dismissedNotifications.includes(p.id))[0].bodyAr}`
                                : `${activePromos.filter(p => !dismissedNotifications.includes(p.id))[0].titleTr} - ${activePromos.filter(p => !dismissedNotifications.includes(p.id))[0].bodyTr}`}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 self-end md:self-auto shrink-0 w-full md:w-auto">
                          {activePromos.filter(p => !dismissedNotifications.includes(p.id))[0].discountCode && (
                            <button
                              onClick={() => {
                                navigator.clipboard.writeText(activePromos.filter(p => !dismissedNotifications.includes(p.id))[0].discountCode);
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
                    
                    {/* Top Stats Cards Grid matching Screenshot 3 exactly */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      
                      {/* Orange Card (Active orders in production) */}
                      <div className="bg-[#ff9f67] text-white rounded-2xl p-5 shadow-xs space-y-1 relative overflow-hidden">
                        <div className="absolute right-2 bottom-1 text-white/10 text-5xl font-black">
                          <i className="fas fa-tasks"></i>
                        </div>
                        <span className="text-[10px] uppercase font-bold text-white/80 block text-right">
                          {lang === 'ar' ? 'الأوامر في العمل' : 'Aktif Süreçte'}
                        </span>
                        <strong className="text-2xl font-black block font-mono text-right">{activeOrdersCount}</strong>
                        <p className="text-[10px] text-white/90 text-right">
                          {lang === 'ar' ? 'قيد الإنتاج والطباعة' : 'Üretim devam ediyor'}
                        </p>
                      </div>

                      {/* Teal Card (Total registered orders) */}
                      <div className="bg-[#44d4b5] text-white rounded-2xl p-5 shadow-xs space-y-1 relative overflow-hidden">
                        <div className="absolute right-2 bottom-1 text-white/10 text-5xl font-black">
                          <i className="fas fa-folder-open"></i>
                        </div>
                        <span className="text-[10px] uppercase font-bold text-white/80 block text-right">
                          {lang === 'ar' ? 'إجمالي الطلبات' : 'Toplam Sipariş'}
                        </span>
                        <strong className="text-2xl font-black block font-mono text-right">{myPersonalOrders.length}</strong>
                        <p className="text-[10px] text-white/90 text-right">
                          {lang === 'ar' ? 'المسجلة في أرشيفك' : 'Arşivinizdeki kayıtlar'}
                        </p>
                      </div>

                      {/* Pink Card (Total shopping value) */}
                      <div className="bg-[#fc8297] text-white rounded-2xl p-5 shadow-xs space-y-1 relative overflow-hidden">
                        <div className="absolute right-2 bottom-1 text-white/10 text-5xl font-black">
                          <i className="fas fa-shopping-cart"></i>
                        </div>
                        <span className="text-[10px] uppercase font-bold text-white/80 block text-right">
                          {lang === 'ar' ? 'توتال تسوق' : 'Toplam Harcama'}
                        </span>
                        <strong className="text-2xl font-black block font-mono text-right">{totalSpent.toLocaleString('tr-TR')} ₺</strong>
                        <p className="text-[10px] text-white/90 text-right">
                          {lang === 'ar' ? 'قيمة الاستثمارات بالليرة' : 'Alışverişlerinizin toplamı'}
                        </p>
                      </div>

                      {/* Blue Card (Overall outstanding balance) */}
                      <div className="bg-[#6cb2eb] text-white rounded-2xl p-5 shadow-xs space-y-1 relative overflow-hidden">
                        <div className="absolute right-2 bottom-1 text-white/10 text-5xl font-black">
                          <i className="fas fa-balance-scale"></i>
                        </div>
                        <span className="text-[10px] uppercase font-bold text-white/80 block text-right">
                          {lang === 'ar' ? 'التوازن الإجمالي' : 'Kalan Ödeme'}
                        </span>
                        <strong className="text-2xl font-black block font-mono text-right">
                          {myPersonalOrders.filter(o => o.paymentStatus === 'pending').reduce((sum, o) => sum + o.totalAmount, 0).toLocaleString('tr-TR')} ₺
                        </strong>
                        <p className="text-[10px] text-white/90 text-right">
                          {lang === 'ar' ? 'قيمة الفواتير المعلقة' : 'Bekleyen bakiye tutarı'}
                        </p>
                      </div>

                    </div>

                    {/* Live Tracker (Merged from Transactions Tab) */}
                    {searchedOrder && (
                      <div id="stepper-tracking-view" className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden animate-fade-in text-start">
                        {/* Stepper Header */}
                        <div className="p-5 bg-[#203a54] text-white flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                          <div>
                            <span className="bg-amber-400 text-slate-900 text-[9px] font-black px-2 py-0.5 rounded uppercase font-mono tracking-wider">
                              {lang === 'ar' ? 'مسار تتبع الطلب المباشر 🚚' : 'SİPARİŞ CANLI TAKİBİ 🚚'}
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
                              onClick={() => setActiveInvoiceOrder(searchedOrder)}
                              className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                            >
                              <i className="fas fa-file-invoice"></i>
                              <span>{lang === 'ar' ? 'عرض الفاتورة الضريبية 🧾' : 'Faturayı Görüntüle 🧾'}</span>
                            </button>
                            <button
                              onClick={() => setSearchedOrder(null)}
                              className="bg-slate-800 text-slate-400 hover:text-white p-2 rounded-xl text-xs transition cursor-pointer"
                            >
                              <i className="fas fa-times"></i>
                            </button>
                          </div>
                        </div>

                        {/* Interactive Stepper Nodes */}
                        <div className="p-6 border-b border-slate-150 bg-gradient-to-b from-white to-slate-50/50">
                          <div className="relative flex flex-col md:flex-row justify-between items-start md:items-center gap-6 md:gap-2">
                            <div className="absolute top-[22px] right-[22px] left-[22px] h-[4px] bg-slate-200 hidden md:block rounded-full z-0" />
                            <div 
                              className="absolute top-[22px] h-[4px] bg-gradient-to-r from-blue-600 to-indigo-600 hidden md:block rounded-full z-0 transition-all duration-700 ease-out shadow-sm" 
                              style={{ 
                                width: `${(activeIndex / (STATUS_STAGES.length - 1)) * 92}%`,
                                right: lang === 'ar' ? '22px' : 'auto',
                                left: lang === 'tr' ? '22px' : 'auto'
                              }}
                            />

                            {STATUS_STAGES.map((stage, idx) => {
                              const isCompleted = idx < activeIndex;
                              const isActive = idx === activeIndex;

                              return (
                                <div key={stage.key} className="flex md:flex-col items-center md:text-center gap-4 md:gap-3 z-10 flex-1 w-full md:w-auto relative group">
                                  <div 
                                    className={`w-12 h-12 rounded-2xl flex items-center justify-center border-2 shadow-sm transition-all duration-300 shrink-0 transform group-hover:scale-105 ${
                                      isCompleted 
                                        ? 'bg-emerald-500 border-emerald-300 text-white shadow-emerald-500/10' 
                                        : isActive 
                                        ? 'bg-[#203a54] border-amber-400 text-white scale-110 ring-4 ring-blue-500/10 animate-bounce-slow' 
                                        : 'bg-white border-slate-200 text-slate-400'
                                    }`}
                                  >
                                    {isCompleted ? (
                                      <i className="fas fa-check text-sm animate-pulse-once"></i>
                                    ) : (
                                      <i className={`fas ${stage.icon} text-sm ${isActive ? 'text-amber-400' : ''}`}></i>
                                    )}
                                  </div>

                                  <div className="text-start md:text-center">
                                    <h4 className={`text-xs font-black leading-tight transition ${
                                      isActive ? 'text-[#203a54] font-black scale-105' : 'text-slate-500 font-bold'
                                    }`}>
                                      {lang === 'ar' ? stage.labelAr : stage.labelTr}
                                    </h4>
                                    <span className="text-[10px] text-slate-400 font-medium font-mono block mt-0.5 md:mt-1">
                                      {isActive ? (lang === 'ar' ? 'قيد التنفيذ' : 'İşlemde') : isCompleted ? (lang === 'ar' ? 'مكتمل ✓' : 'Tamamlandı ✓') : (lang === 'ar' ? 'مجدول' : 'Beklemede')}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Description Box */}
                        <div className="p-5 bg-slate-50 text-slate-600 border-t border-slate-100">
                          <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5 mb-2">
                            <i className="fas fa-info-circle text-blue-500"></i>
                            <span>{lang === 'ar' ? 'تفسير خطوة العمل الحالية:' : 'Güncel Aşama Detayı:'}</span>
                          </h4>
                          <p className="text-[11px] text-slate-500 leading-relaxed font-bold">
                            {searchedOrder.status === 'received' && (lang === 'ar' ? 'تم استلام طلبك ومراجعته وتأكيد الفاتورة الضريبية له بنجاح.' : 'Sipariş detayları alındı ve faturalandırma işlemi tamamlandı.')}
                            {searchedOrder.status === 'review' && (lang === 'ar' ? 'يقوم فريق التصميم بمراجعة المقاسات ودراسة خطوط الألوان للتنفيذ بدون أي أخطاء.' : 'Ölçüler ve tasarım şablonu baskı ekibimiz tarafından inceleniyor.')}
                            {searchedOrder.status === 'production' && (lang === 'ar' ? 'الطلب الآن قيد التصنيع والطباعة داخل خط الإنتاج والماكينات.' : 'Baskı makinelerimiz aktif üretime başladı.')}
                            {searchedOrder.status === 'packaging' && (lang === 'ar' ? 'تم الانتهاء من الإنتاج وجاري التغليف الآمن لحماية المطبوعات من أي ضرر.' : 'Baskı sonrası kesim ve koruyucu paketleme işlemi yapılıyor.')}
                            {searchedOrder.status === 'delivery' && (lang === 'ar' ? 'خرج الطلب مع مندوب التوصيل والتركيب للتوجه إلى موقعك.' : 'Kuryemiz teslimat veya montaj için yola çıkmıştır.')}
                            {searchedOrder.status === 'delivered' && (lang === 'ar' ? 'تم تسليم الطلب بنجاح وتركيبه النهائي! ✓' : 'Siparişiniz teslim edilmiş ve başarıyla tamamlanmıştır! ✓')}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Main Content Table Card */}
                    <div className="bg-white rounded-3xl border border-slate-200/95 shadow-sm overflow-hidden text-start">
                      <div className="p-6 border-b border-slate-100 flex flex-col sm:flex-row justify-between sm:items-center gap-4 bg-slate-50/50">
                        <div className="flex items-center gap-2">
                          <h3 className="font-black text-slate-800 text-sm flex items-center gap-2">
                            <i className="fas fa-list text-slate-400"></i>
                            <span>{lang === 'ar' ? 'آخر طلباتي المسجلة' : 'Son Siparişlerim'}</span>
                          </h3>
                          <span className="text-[10px] bg-slate-200 text-slate-600 font-bold px-2 py-0.5 rounded-full font-mono">
                            {myPersonalOrders.length} {lang === 'ar' ? 'طلبات' : 'Kayıt'}
                          </span>
                        </div>

                        {myPersonalOrders.filter(o => !o.confirmed).length > 0 && (
                          <button
                            onClick={handleConfirmAllOrders}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-[11px] px-3.5 py-2.5 rounded-xl transition flex items-center justify-center gap-1.5 shadow-sm hover:scale-[1.02] transform duration-150 self-start sm:self-center"
                          >
                            <i className="fab fa-whatsapp text-xs"></i>
                            <span>
                              {lang === 'ar' 
                                ? `تأكيد وإرسال كافة الطلبات المعلقة (${myPersonalOrders.filter(o => !o.confirmed).length}) دفعة واحدة 💬` 
                                : `Askıdaki Tüm Siparişleri Tek Seferde Onayla (${myPersonalOrders.filter(o => !o.confirmed).length}) 💬`
                              }
                            </span>
                          </button>
                        )}
                      </div>

                      {myPersonalOrders.length === 0 ? (
                        <div className="p-12 text-center text-slate-400 text-xs space-y-2">
                          <i className="fas fa-folder-open text-3xl text-slate-300 block"></i>
                          <span>{lang === 'ar' ? 'لا توجد طلبات مسجلة تحت حسابك الشخصي بعد.' : 'Hesabınızda kayıtlı herhangi bir sipariş bulunamadı.'}</span>
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="bg-slate-50 text-slate-500 border-b border-slate-100 font-bold uppercase tracking-wider">
                                <th className="p-4 text-start font-black">{lang === 'ar' ? 'رقم الطلب' : 'Sipariş No'}</th>
                                <th className="p-4 text-start font-black">{lang === 'ar' ? 'تاريخ الطلب' : 'Tarih'}</th>
                                <th className="p-4 text-start font-black">{lang === 'ar' ? 'مبلغ الطلب' : 'Tutar'}</th>
                                <th className="p-4 text-start font-black">{lang === 'ar' ? 'التأكيد والتحقق' : 'Onay Durumu'}</th>
                                <th className="p-4 text-start font-black">{lang === 'ar' ? 'حالة الدفع' : 'Ödeme Durumu'}</th>
                                <th className="p-4 text-start font-black">{lang === 'ar' ? 'المرحلة' : 'Süreç Aşaması'}</th>
                                <th className="p-4 text-center font-black">{lang === 'ar' ? 'العملية' : 'İşlem'}</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {myPersonalOrders.slice(0, 10).map((order) => {
                                const activeIdx = STATUS_STAGES.findIndex(s => s.key === order.status) + 1;
                                return (
                                  <tr key={order.id} className="hover:bg-slate-50/50 transition text-start">
                                    <td className="p-4 font-mono font-black text-slate-900">{order.id}</td>
                                    <td className="p-4 text-slate-500">{formatDateArTr(order.date, lang)}</td>
                                    <td className="p-4 font-bold text-slate-900 font-mono">{order.totalAmount.toLocaleString('tr-TR')} ₺</td>
                                    <td className="p-4">
                                      <div className="flex flex-col gap-1 items-start">
                                        {getConfirmationStatusBadge(order.confirmed)}
                                        {!order.confirmed && (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const updatedOrders = orders.map(o => o.id === order.id ? { ...o, confirmed: true } : o);
                                              setOrders(updatedOrders);
                                              localStorage.setItem('alaa_orders', JSON.stringify(updatedOrders));
                                              window.dispatchEvent(new Event('order-placed'));
                                              addToast(
                                                `🟢 تم تأكيد الطلب ${order.id} بنجاح!`,
                                                `🟢 ${order.id} nolu siparişiniz onaylandı!`
                                              );
                                            }}
                                            className="text-[10px] font-black text-emerald-600 hover:text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200 transition"
                                          >
                                            {lang === 'ar' ? 'تأكيد الطلب الآن ⚡' : 'Hemen Onayla ⚡'}
                                          </button>
                                        )}
                                      </div>
                                    </td>
                                    <td className="p-4">{getPaymentStatusBadge(order.paymentStatus || 'pending')}</td>
                                    <td className="p-4">
                                      <div className="flex items-center gap-1.5">
                                        {getStatusBadge(order.status)}
                                        <span className="text-[10px] text-slate-400 font-bold font-mono">
                                          ({activeIdx}/6)
                                        </span>
                                      </div>
                                    </td>
                                    <td className="p-4 text-center">
                                      <div className="flex items-center justify-center gap-1.5 flex-wrap">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            handleSelectOrder(order);
                                            setDashboardTab('orders');
                                            // Scroll to target view smooth
                                            setTimeout(() => {
                                              document.getElementById('stepper-tracking-view')?.scrollIntoView({ behavior: 'smooth' });
                                            }, 100);
                                          }}
                                          className="bg-[#203a54] hover:bg-[#152739] text-white text-[10px] font-black px-2.5 py-1.5 rounded-lg transition"
                                        >
                                          {lang === 'ar' ? 'تتبع مباشر 🚚' : 'Canlı Takip 🚚'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setActiveInvoiceOrder(order)}
                                          className="bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black px-2.5 py-1.5 rounded-lg transition flex items-center gap-1"
                                        >
                                          <span>{lang === 'ar' ? 'الفاتورة 🧾' : 'Fatura 🧾'}</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleDownloadInvoicePDF(order)}
                                          className="bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-black px-2.5 py-1.5 rounded-lg transition flex items-center gap-1"
                                          title={lang === 'ar' ? 'تحميل الفاتورة PDF' : 'PDF Faturayı İndir'}
                                        >
                                          <i className="fas fa-file-pdf"></i>
                                          <span>{lang === 'ar' ? 'تصدير فاتورة 📄' : 'Faturayı PDF İndir 📄'}</span>
                                        </button>
                                        
                                        {order.status === 'delivered' && (
                                          order.rating ? (
                                            <div className="text-[10px] font-black text-amber-500 flex items-center gap-0.5 bg-amber-50 px-2.5 py-1.5 rounded-lg border border-amber-200" title={order.reviewText}>
                                              <span>{order.rating}</span>
                                              <i className="fas fa-star text-amber-400"></i>
                                            </div>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setRatingOrder(order);
                                                setRatingStars(5);
                                                setRatingComment('');
                                              }}
                                              className="bg-amber-500 hover:bg-amber-600 text-white text-[10px] font-black px-2.5 py-1.5 rounded-lg transition flex items-center gap-1 shadow-xs hover:scale-[1.02] transform"
                                            >
                                              <i className="fas fa-star"></i>
                                              <span>{lang === 'ar' ? 'قيّم الخدمة 🌟' : 'Değerlendir 🌟'}</span>
                                            </button>
                                          )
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

                  </div>
                )}

                {/* 2. TRANSACTIONS / STEPPER TRACKING TAB PANEL */}
                {dashboardTab === 'transactions' && (
                  <div className="space-y-6 animate-fade-in text-start">
                    
                    {searchedOrder ? (
                      <div id="stepper-tracking-view" className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden animate-fade-in text-start">
                        {/* Stepper Header */}
                        <div className="p-5 bg-[#203a54] text-white flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                          <div>
                            <span className="bg-amber-400 text-slate-900 text-[9px] font-black px-2 py-0.5 rounded uppercase">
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
                              onClick={() => setActiveInvoiceOrder(searchedOrder)}
                              className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-3.5 py-2 rounded-xl transition flex items-center gap-1.5"
                            >
                              <i className="fas fa-file-invoice"></i>
                              <span>{lang === 'ar' ? 'عرض الفاتورة الضريبية 🧾' : 'Faturayı Görüntüle 🧾'}</span>
                            </button>
                            <button
                              onClick={() => setSearchedOrder(null)}
                              className="bg-slate-800 text-slate-400 hover:text-white p-2 rounded-xl text-xs transition"
                            >
                              <i className="fas fa-times"></i>
                            </button>
                          </div>
                        </div>

                        {/* Interactive Stepper Nodes */}
                        <div className="p-6 border-b border-slate-150 bg-gradient-to-b from-white to-slate-50/50">
                          <div className="relative flex flex-col md:flex-row justify-between items-start md:items-center gap-6 md:gap-2">
                            <div className="absolute top-[22px] right-[22px] left-[22px] h-[4px] bg-slate-200 hidden md:block rounded-full z-0" />
                            <div 
                              className="absolute top-[22px] h-[4px] bg-gradient-to-r from-blue-600 to-indigo-600 hidden md:block rounded-full z-0 transition-all duration-700 ease-out shadow-sm" 
                              style={{ 
                                width: `${(activeIndex / (STATUS_STAGES.length - 1)) * 92}%`,
                                right: lang === 'ar' ? '22px' : 'auto',
                                left: lang === 'tr' ? '22px' : 'auto'
                              }}
                            />

                            {STATUS_STAGES.map((stage, idx) => {
                              const isCompleted = idx < activeIndex;
                              const isActive = idx === activeIndex;

                              return (
                                <div key={stage.key} className="flex md:flex-col items-center md:text-center gap-4 md:gap-3 z-10 flex-1 w-full md:w-auto relative group">
                                  <div 
                                    className={`w-12 h-12 rounded-2xl flex items-center justify-center border-2 shadow-sm transition-all duration-300 shrink-0 transform group-hover:scale-105 ${
                                      isCompleted 
                                        ? 'bg-emerald-500 border-emerald-300 text-white shadow-emerald-500/10' 
                                        : isActive 
                                        ? 'bg-[#203a54] border-amber-400 text-white scale-110 ring-4 ring-blue-500/10 animate-bounce-slow' 
                                        : 'bg-white border-slate-200 text-slate-400'
                                    }`}
                                  >
                                    {isCompleted ? (
                                      <i className="fas fa-check text-sm animate-pulse-once"></i>
                                    ) : (
                                      <i className={`fas ${stage.icon} text-sm ${isActive ? 'text-amber-400' : ''}`}></i>
                                    )}
                                  </div>

                                  <div className="text-start md:text-center">
                                    <h4 className={`text-xs font-black leading-tight transition ${
                                      isActive ? 'text-blue-700 font-extrabold' : isCompleted ? 'text-slate-800' : 'text-slate-400'
                                    }`}>
                                      {lang === 'ar' ? stage.labelAr : stage.labelTr}
                                    </h4>
                                    <span className={`text-[9px] font-black uppercase tracking-wider block mt-1 px-2 py-0.5 rounded-full inline-block ${
                                      isCompleted 
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : isActive 
                                        ? 'bg-blue-100 text-blue-800 animate-pulse' 
                                        : 'bg-slate-100 text-slate-400'
                                    }`}>
                                      {isCompleted 
                                        ? (lang === 'ar' ? 'تمت ✓' : 'Tamamlandı ✓')
                                        : isActive 
                                        ? (lang === 'ar' ? 'قيد التنفيذ ⚡' : 'Aktif ⚡') 
                                        : (lang === 'ar' ? 'انتظار' : 'Beklemede')}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Order Timeline Log List */}
                        <div className="p-6 bg-slate-50/50 space-y-4 text-start">
                          <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider">
                            {lang === 'ar' ? 'تاريخ التحديثات التفصيلية للطلب' : 'Sipariş Süreç Detayları'}
                          </h4>
                          <div className="space-y-4 relative border-r border-slate-200 pr-5">
                            {STATUS_STAGES.map((stage, idx) => {
                              const isPastOrCurrent = idx <= activeIndex;
                              if (!isPastOrCurrent) return null;

                              return (
                                <div key={stage.key} className="relative flex gap-4 text-xs text-start">
                                  <div className="absolute right-0 translate-x-1/2 w-2 h-2 bg-[#203a54] rounded-full mt-1.5" />
                                  <div className="flex-1">
                                    <span className="font-bold text-slate-800 block">
                                      {lang === 'ar' ? stage.labelAr : stage.labelTr}
                                    </span>
                                    <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                                      {stage.key === 'received' && (lang === 'ar' ? 'تم استلام ملفات التصميم وإطلاق أمر الفاتورة المعتمدة بنجاح.' : 'Sipariş detayları alındı ve faturalandırma işlemi tamamlandı.')}
                                      {stage.key === 'review' && (lang === 'ar' ? 'قامت الإدارة بمراجعة المقاسات ودراسة خطوط الألوان للتنفيذ بدون أخطاء.' : 'Ölçüler ve tasarım şablonu baskı ekibimiz tarafından inceleniyor.')}
                                      {stage.key === 'production' && (lang === 'ar' ? 'الطلب الآن داخل الماكينات لطباعة اللوحة الإعلانية أو المطبوعات الورقية.' : 'Baskı makinelerimiz aktif üretime başladı.')}
                                      {stage.key === 'packaging' && (lang === 'ar' ? 'تم الانتهاء من القص ومباشرة التغليف الآمن لحماية اللوحة والورقيات.' : 'Baskı sonrası kesim ve koruyucu paketleme işlemi yapılıyor.')}
                                      {stage.key === 'delivery' && (lang === 'ar' ? 'خرج الطلب مع مندوب علاء ريكلام للتوصيل أو التركيب المباشر في المحل.' : 'Kuryemiz teslimat veya montaj için yola çıkmıştır.')}
                                      {stage.key === 'delivered' && (lang === 'ar' ? 'تم التسليم بنجاح مع رضا العميل والتركيب النهائي! ✓' : 'Siparişiniz teslim edilmiş ve başarıyla tamamlanmıştır! ✓')}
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
                        <div className="w-16 h-16 bg-blue-50 text-[#203a54] flex items-center justify-center rounded-full mx-auto text-2xl">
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
                                  className="w-full bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-900 p-2.5 rounded-xl border border-slate-100 transition text-xs font-mono font-bold flex justify-between items-center"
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

                {/* 2.5. SUPPORT CHAT TAB PANEL */}
                {dashboardTab === 'support' && currentUser && (
                  <div className="bg-white rounded-3xl border border-slate-200/95 shadow-sm p-6 md:p-8 space-y-6 animate-fade-in text-start flex flex-col h-[550px]">
                    <div className="shrink-0 pb-3 border-b border-slate-100 flex justify-between items-center">
                      <div>
                        <h3 className="font-black text-slate-800 text-base">{lang === 'ar' ? 'صندوق الرسائل والدعم المباشر 💬' : 'Mesajlarım & Canlı Destek 💬'}</h3>
                        <p className="text-slate-400 text-xs mt-1">{lang === 'ar' ? 'تواصل مباشرة مع إدارة مطبعة علاء للإعلان والاستفسار عن طلباتك.' : 'Foto Alaa ekibi ile doğrudan mesajlaşın ve siparişlerinizi koordine edin.'}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                        <span className="text-[10px] text-slate-400 font-bold uppercase">{lang === 'ar' ? 'متصل الآن' : 'Çevrimiçi'}</span>
                      </div>
                    </div>

                    {/* Chat Messages Log */}
                    <div className="flex-1 overflow-y-auto space-y-4 pr-2 text-start min-h-0 py-2">
                      {supportMessages.length === 0 ? (
                        <div className="text-center py-20 text-slate-400 space-y-3">
                          <div className="w-16 h-16 bg-slate-50 text-slate-300 rounded-full flex items-center justify-center mx-auto border border-dashed border-slate-200">
                            <i className="fas fa-comments text-2xl"></i>
                          </div>
                          <p className="text-xs font-bold text-slate-600">{lang === 'ar' ? 'أهلاً بك في الدعم المباشر!' : 'Canlı desteğe hoş geldiniz!'}</p>
                          <p className="text-[11px] text-slate-400 max-w-xs mx-auto leading-normal">{lang === 'ar' ? 'أرسل لنا أي استفسار بخصوص منتجاتنا، الأسعار، أو طلباتك وسنجيبك فوراً.' : 'Ürünlerimiz, fiyatlar veya siparişleriniz hakkında dilediğinizi yazın, anında cevaplayalım.'}</p>
                        </div>
                      ) : (
                        supportMessages.map((msg) => {
                          const isMe = msg.senderId === currentUser.id;
                          return (
                            <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} space-y-1 max-w-[85%] ${isMe ? 'ml-auto' : 'mr-auto'}`}>
                              <span className="text-[9px] font-black text-slate-400 px-1">
                                {isMe ? (lang === 'ar' ? 'أنت' : 'Sen') : (lang === 'ar' ? 'الدعم الفني' : 'Destek Ekibi')}
                              </span>
                              <div className={`rounded-2xl px-4 py-2.5 text-xs leading-relaxed shadow-xs ${isMe ? 'bg-[#203a54] text-white rounded-tr-none' : 'bg-slate-100 text-slate-800 rounded-tl-none'}`}>
                                {msg.text}
                              </div>
                              <span className="text-[8px] text-slate-400 font-mono px-1">
                                {new Date(msg.timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' })} - {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Chat Input Form */}
                    <form onSubmit={handleSendSupportMsgFromDashboard} className="flex gap-2 pt-4 border-t border-slate-100 shrink-0">
                      <input
                        type="text"
                        required
                        value={newSupportMsg}
                        onChange={(e) => setNewSupportMsg(e.target.value)}
                        placeholder={lang === 'ar' ? 'اكتب رسالتك هنا بوضوح...' : 'Mesajınızı buraya yazın...'}
                        className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 outline-none focus:border-blue-600 focus:bg-white transition text-xs text-slate-800"
                        disabled={isSendingSupportMsg}
                      />
                      <button
                        type="submit"
                        disabled={isSendingSupportMsg}
                        className="bg-blue-600 hover:bg-blue-700 text-white w-12 h-12 rounded-xl flex items-center justify-center transition active:scale-95 disabled:opacity-50 shrink-0 cursor-pointer shadow-xs"
                      >
                        {isSendingSupportMsg ? (
                          <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                        ) : (
                          <i className="fas fa-paper-plane text-sm"></i>
                        )}
                      </button>
                    </form>
                  </div>
                )}

                {/* NOTIFICATIONS & PROMOS TAB PANEL */}
                {dashboardTab === 'notifications' && (
                  <div className="bg-white rounded-3xl border border-slate-200/95 shadow-sm p-6 md:p-8 space-y-6 animate-fade-in text-start">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-100">
                      <div>
                        <h3 className="font-black text-slate-800 text-base">
                          {lang === 'ar' ? 'العروض الحصرية والخصومات 🔔' : 'Kampanyalar & İndirimler 🔔'}
                        </h3>
                        <p className="text-slate-400 text-xs mt-1">
                          {lang === 'ar' 
                            ? 'تابع أقوى العروض الحصرية وكوبونات الخصم على خدمات الطباعة الفاخرة.' 
                            : 'Baskı hizmetlerimizde geçerli olan özel kupon kodları ve indirimli paketler.'}
                        </p>
                      </div>

                      {activePromos.filter(p => !dismissedNotifications.includes(p.id)).length > 0 && (
                        <button 
                          onClick={() => {
                            const allIds = activePromos.map(p => p.id);
                            setDismissedNotifications(allIds);
                            localStorage.setItem('alaa_dismissed_notifications', JSON.stringify(allIds));
                            const id = 'toast_' + Date.now();
                            setNotifications(prev => [...prev, { id, textAr: 'تم إخفاء جميع العروض بنجاح.', textTr: 'Tüm kampanyalar gizlendi.' }]);
                            setTimeout(() => {
                              setNotifications(prev => prev.filter(t => t.id !== id));
                            }, 4000);
                          }}
                          className="bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold py-2 px-3.5 rounded-xl transition cursor-pointer self-start sm:self-auto"
                        >
                          {lang === 'ar' ? 'إخفاء جميع الإشعارات ✖' : 'Tümünü Gizle ✖'}
                        </button>
                      )}
                    </div>

                    {activePromos.filter(p => !dismissedNotifications.includes(p.id)).length === 0 ? (
                      <div className="text-center py-16 text-slate-400 space-y-3">
                        <div className="w-16 h-16 bg-slate-50 text-slate-300 rounded-full flex items-center justify-center text-2xl mx-auto border border-dashed border-slate-200">
                          <i className="fas fa-bell-slash"></i>
                        </div>
                        <p className="text-xs font-bold text-slate-700">
                          {lang === 'ar' ? 'لا توجد عروض ترويجية نشطة حالياً.' : 'Şu an aktif bir kampanya bulunmuyor.'}
                        </p>
                        <p className="text-[10px] text-slate-400 max-w-sm mx-auto leading-relaxed">
                          {lang === 'ar' 
                            ? 'تابعنا دائماً للحصول على أقوى كوبونات الخصم والخصومات الحصرية لمناسباتك القادمة!' 
                            : 'En yeni kuponlar, özel günler ve fırsatlar için burayı takipte kalın!'}
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        {activePromos.filter(p => !dismissedNotifications.includes(p.id)).map((promo) => (
                          <div 
                            key={promo.id} 
                            className="bg-slate-50/50 hover:bg-white border border-slate-150 rounded-2xl p-5 space-y-4 relative group/item transition-all duration-300 hover:shadow-md flex flex-col justify-between"
                          >
                            <button
                              onClick={() => {
                                const updated = [...dismissedNotifications, promo.id];
                                setDismissedNotifications(updated);
                                localStorage.setItem('alaa_dismissed_notifications', JSON.stringify(updated));
                                const id = 'toast_' + Date.now();
                                setNotifications(prev => [...prev, { id, textAr: 'تم إخفاء العرض.', textTr: 'Kampanya gizlendi.' }]);
                                setTimeout(() => {
                                  setNotifications(prev => prev.filter(t => t.id !== id));
                                }, 4000);
                              }}
                              className="absolute top-3 right-3 text-slate-300 hover:text-slate-500 transition text-xs opacity-100 z-10 w-6 h-6 rounded-full bg-white flex items-center justify-center shadow-xs cursor-pointer border border-slate-100"
                              title={lang === 'ar' ? 'إخفاء العرض' : 'Gizle'}
                            >
                              <i className="fas fa-times"></i>
                            </button>

                            <div className="space-y-3">
                              {promo.imageUrl && (
                                <div className="aspect-[21/9] w-full rounded-xl overflow-hidden border border-slate-100 shadow-2xs relative">
                                  <img 
                                    src={promo.imageUrl} 
                                    alt={promo.titleAr} 
                                    className="w-full h-full object-cover transition duration-500 hover:scale-[1.03]"
                                    referrerPolicy="no-referrer"
                                  />
                                </div>
                              )}

                              <div className="space-y-1.5">
                                <span className="inline-block bg-orange-100/60 text-orange-800 text-[9px] font-black uppercase px-2.5 py-0.5 rounded-full tracking-wider">
                                  {lang === 'ar' ? 'عرض حصري 🔥' : 'Özel Fırsat 🔥'}
                                </span>
                                <h4 className="font-black text-slate-800 text-sm md:text-base leading-tight">
                                  {lang === 'ar' ? promo.titleAr : promo.titleTr}
                                </h4>
                                <p className="text-slate-500 leading-relaxed text-[11px] md:text-xs">
                                  {lang === 'ar' ? promo.bodyAr : promo.bodyTr}
                                </p>
                              </div>
                            </div>

                            {promo.discountCode && (
                              <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100 bg-white p-3 rounded-xl border border-slate-100/80">
                                <div className="min-w-0">
                                  <span className="text-[9px] text-slate-400 font-bold block mb-0.5 uppercase tracking-wide">
                                    {lang === 'ar' ? 'كود الخصم:' : 'Kupon Kodu:'}
                                  </span>
                                  <span className="font-mono text-xs md:text-sm font-black text-orange-600 select-all block tracking-wider">
                                    {promo.discountCode}
                                  </span>
                                </div>
                                <button
                                  onClick={() => {
                                    navigator.clipboard.writeText(promo.discountCode);
                                    const id = 'toast_' + Date.now();
                                    setNotifications(prev => [...prev, { id, textAr: 'تم نسخ كوبون الخصم بنجاح! 🎉', textTr: 'Kupon kodu kopyalandı! 🎉' }]);
                                    setTimeout(() => {
                                      setNotifications(prev => prev.filter(t => t.id !== id));
                                    }, 4000);
                                  }}
                                  className="bg-orange-500 hover:bg-orange-600 text-white font-black px-3.5 py-2 rounded-xl transition flex items-center gap-1.5 shrink-0 cursor-pointer text-[10px] md:text-xs shadow-xs hover:shadow active:scale-95"
                                >
                                  <i className="fas fa-copy text-xs"></i>
                                  <span>{lang === 'ar' ? 'نسخ الكوبون' : 'Kopyala'}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 3. PROFILE SETTINGS TAB PANEL */}
                {dashboardTab === 'profile' && (
                  <div className="bg-white rounded-3xl border border-slate-200/95 shadow-sm p-6 md:p-8 space-y-6 animate-fade-in text-start">
                    <div>
                      <h3 className="font-black text-slate-800 text-base">{lang === 'ar' ? 'إعدادات الحساب والملف الشخصي 👤' : 'Hesap ve Profil Ayarları 👤'}</h3>
                      <p className="text-slate-400 text-xs mt-1">{lang === 'ar' ? 'تعديل بياناتك الشخصية وعناوين شحن فواتيرك' : 'Kişisel bilgilerinizi ve fatura adresinizi güncelleyin.'}</p>
                    </div>

                    <form onSubmit={handleUpdateProfile} className="space-y-5">
                      {profileSuccess && (
                        <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-emerald-800 text-[11px] font-bold">
                          {profileSuccess}
                        </div>
                      )}
                      {profileError && (
                        <div className="p-3 bg-rose-50 border border-rose-100 rounded-xl text-rose-800 text-[11px] font-bold">
                          {profileError}
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                            {lang === 'ar' ? 'الاسم بالكامل:' : 'Adı Soyadı:'}
                          </label>
                          <input
                            type="text"
                            value={profileName}
                            onChange={(e) => setProfileName(e.target.value)}
                            className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3.5 outline-none focus:border-blue-600 transition"
                          />
                        </div>

                        <div>
                          <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                            {lang === 'ar' ? 'البريد الإلكتروني:' : 'E-posta Adresi:'}
                          </label>
                          <input
                            type="email"
                            value={profileEmail}
                            onChange={(e) => setProfileEmail(e.target.value)}
                            className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3.5 outline-none focus:border-blue-600 transition"
                          />
                        </div>

                        <div>
                          <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                            {lang === 'ar' ? 'رقم الهاتف:' : 'Telefon Numarası:'}
                          </label>
                          <input
                            type="text"
                            value={profilePhone}
                            onChange={(e) => setProfilePhone(e.target.value)}
                            className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3.5 outline-none focus:border-blue-600 transition font-mono"
                          />
                        </div>

                        <div>
                          <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                            {lang === 'ar' ? 'عنوان الشحن والتسليم:' : 'Teslimat ve Kargo Adresi:'}
                          </label>
                          <input
                            type="text"
                            value={profileAddress}
                            onChange={(e) => setProfileAddress(e.target.value)}
                            className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3.5 outline-none focus:border-blue-600 transition"
                          />
                        </div>
                      </div>

                      <div className="border-t border-slate-100 pt-5 space-y-4">
                        <h4 className="font-bold text-slate-800 text-xs flex items-center gap-1.5 uppercase tracking-wider text-blue-600">
                          <i className="fas fa-map-marker-alt"></i>
                          <span>{lang === 'ar' ? '📍 المدينة والمنطقة' : '📍 Şehir ve Bölge'}</span>
                        </h4>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {/* 🏙️ City Autocomplete */}
                          <div className="relative">
                            <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                              {lang === 'ar' ? 'المدينة:' : 'Şehir:'}
                            </label>
                            <div className="relative">
                              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                                <i className="fas fa-city text-xs"></i>
                              </span>
                              <input
                                type="text"
                                value={citySearch}
                                onFocus={() => setCityDropdownOpen(true)}
                                onBlur={() => setTimeout(() => setCityDropdownOpen(false), 250)}
                                onChange={(e) => {
                                  setCitySearch(e.target.value);
                                  setProfileCity(e.target.value);
                                  setCityDropdownOpen(true);
                                }}
                                placeholder={lang === 'ar' ? '🔍 ابدأ بكتابة اسم المدينة...' : '🔍 Şehir adı yazın...'}
                                className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 pl-10 pr-3.5 p-3.5 outline-none focus:border-blue-600 transition"
                              />
                            </div>

                            {cityDropdownOpen && (
                              <div className="absolute z-50 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white rounded-xl border border-slate-200/95 shadow-xl text-start divide-y divide-slate-50">
                                {filteredCities.length > 0 ? (
                                  filteredCities.map(city => (
                                    <button
                                      key={city.tr}
                                      type="button"
                                      onMouseDown={() => handleSelectCity(city)}
                                      className="w-full text-start px-4 py-3 hover:bg-blue-50 text-xs transition flex justify-between items-center text-slate-700"
                                    >
                                      <span className="font-bold text-slate-800">
                                        {lang === 'ar' ? city.ar : city.tr}
                                      </span>
                                      <span className="text-[10px] text-slate-400 font-mono">
                                        {lang === 'ar' ? city.tr : city.ar}
                                      </span>
                                    </button>
                                  ))
                                ) : (
                                  <div className="px-4 py-3 text-[11px] text-slate-400 italic">
                                    {lang === 'ar' 
                                      ? '⚠️ لا توجد مدينة مطابقة، يمكنك كتابة اسم مخصص' 
                                      : '⚠️ Eşleşen şehir bulunamadı, özel yazabilirsiniz'}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {/* 🏡 District Autocomplete */}
                          <div className="relative">
                            <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                              {lang === 'ar' ? 'المقاطعة / المنطقة:' : 'İlçe / Bölge:'}
                            </label>
                            <div className="relative">
                              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                                <i className="fas fa-map text-xs"></i>
                              </span>
                              <input
                                type="text"
                                value={districtSearch}
                                onFocus={() => setDistrictDropdownOpen(true)}
                                onBlur={() => setTimeout(() => setDistrictDropdownOpen(false), 250)}
                                onChange={(e) => {
                                  setDistrictSearch(e.target.value);
                                  setProfileDistrict(e.target.value);
                                  setDistrictDropdownOpen(true);
                                }}
                                placeholder={lang === 'ar' ? '🔍 ابدأ بكتابة اسم المنطقة...' : '🔍 İlçe adı yazın...'}
                                className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 pl-10 pr-3.5 p-3.5 outline-none focus:border-blue-600 transition"
                              />
                            </div>
                            
                            {districtDropdownOpen && (
                              <div className="absolute z-50 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white rounded-xl border border-slate-200/95 shadow-xl text-start divide-y divide-slate-50">
                                {selectedCityObj ? (
                                  filteredDistricts.length > 0 ? (
                                    filteredDistricts.map(dist => (
                                      <button
                                        key={dist.tr}
                                        type="button"
                                        onMouseDown={() => handleSelectDistrict(dist)}
                                        className="w-full text-start px-4 py-3 hover:bg-blue-50 text-xs transition flex justify-between items-center text-slate-700"
                                      >
                                        <span className="font-bold text-slate-800">
                                          {lang === 'ar' ? dist.ar : dist.tr}
                                        </span>
                                        <span className="text-[10px] text-slate-400 font-mono">
                                          {lang === 'ar' ? dist.tr : dist.ar}
                                        </span>
                                      </button>
                                    ))
                                  ) : (
                                    <div className="px-4 py-3 text-[11px] text-slate-400 italic">
                                      {lang === 'ar' 
                                        ? '⚠️ لا توجد مقاطعة مطابقة، يمكنك كتابة اسم مخصص' 
                                        : '⚠️ Eşleşen ilçe bulunamadı, özel yazabilirsiniz'}
                                    </div>
                                  )
                                ) : (
                                  <div className="px-4 py-3 text-[11px] text-amber-600 bg-amber-50/50 font-bold">
                                    {lang === 'ar' 
                                      ? '⚠️ يرجى اختيار أو كتابة المدينة أولاً لتفعيل قائمة المناطق' 
                                      : '⚠️ Bölgeleri listelemek için lütfen önce şehri seçin veya yazın'}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* 🏭 Additional Details Section */}
                      <div className="border-t border-slate-100 pt-5 space-y-4">
                        <h4 className="font-bold text-slate-800 text-xs flex items-center gap-1.5 uppercase tracking-wider text-blue-600">
                          <i className="fas fa-industry"></i>
                          <span>{lang === 'ar' ? '🏭 تفاصيل إضافية' : '🏭 Ek Detaylar'}</span>
                        </h4>

                        <div>
                          <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                            {lang === 'ar' ? 'الصناعة / قطاع العمل:' : 'Sektör / İş Kolu:'}
                          </label>
                          <input
                            type="text"
                            value={profileIndustry}
                            onChange={(e) => setProfileIndustry(e.target.value)}
                            placeholder={lang === 'ar' ? 'مثال: دعاية وإعلان، مطاعم، عقارات...' : 'Örn: Reklam, Restoran, Gayrimenkul...'}
                            className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3.5 outline-none focus:border-blue-600 transition"
                          />
                        </div>
                      </div>

                      {/* 🔔 Notifications Section */}
                      <div className="border-t border-slate-100 pt-5 space-y-4">
                        <h4 className="font-bold text-slate-800 text-xs flex items-center gap-1.5 uppercase tracking-wider text-blue-600">
                          <i className="fas fa-bell"></i>
                          <span>{lang === 'ar' ? '🔔 الإشعارات والتنبيهات' : '🔔 Bildirim Ayarları'}</span>
                        </h4>

                        <div className="flex items-center justify-between p-3.5 bg-slate-50 rounded-xl hover:bg-slate-100/50 transition duration-150">
                          <div className="space-y-0.5">
                            <span className="block font-bold text-slate-800 text-xs">
                              {lang === 'ar' ? 'تفعيل تنبيهات الطلبات الفورية' : 'Anlık Sipariş Bildirimleri'}
                            </span>
                            <span className="block text-[10px] text-slate-400">
                              {lang === 'ar' 
                                ? 'استلام إشعارات مباشرة عند تغيير حالة الفاتورة أو تجهيز طلباتك.' 
                                : 'Sipariş durumunuz veya faturanız güncellendiğinde anlık bildirimler alın.'}
                            </span>
                          </div>
                          <label className="relative inline-flex items-center cursor-pointer">
                            <input
                              type="checkbox"
                              checked={profileNotificationsEnabled}
                              onChange={(e) => setProfileNotificationsEnabled(e.target.checked)}
                              className="sr-only peer"
                            />
                            <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-blue-600"></div>
                          </label>
                        </div>
                      </div>

                      <div className="border-t border-slate-100 pt-5">
                        <button
                          type="submit"
                          className="bg-[#203a54] hover:bg-[#152739] text-white font-black text-xs px-6 py-3 rounded-xl transition animate-fade-in"
                        >
                          {lang === 'ar' ? 'حفظ التغييرات 💾' : 'Bilgileri Kaydet 💾'}
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* 4. PAYMENTS & INVOICES TAB PANEL */}
                {dashboardTab === 'payments' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-fade-in text-start">
                    
                    {/* Tax Invoice Archive List (7 Cols) */}
                    <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200/95 shadow-sm p-6 space-y-4">
                      <h3 className="font-black text-slate-800 text-sm flex items-center gap-2">
                        <i className="fas fa-file-invoice-dollar text-slate-400"></i>
                        <span>{lang === 'ar' ? 'الفوانير الضريبية الموثقة' : 'Mali Faturalar'}</span>
                      </h3>
                      <p className="text-[11px] text-slate-500 leading-normal">
                        {lang === 'ar'
                          ? 'انقر على رمز الفاتورة لعرض وحفظ فواتير علاء ريكلام الضريبية الرسمية لطباعتها فوراً.'
                          : 'Fatura dökümünü yazdırmak ve resmi KDV dökümünü almak için sipariş faturasına tıklayabilirsiniz.'}
                      </p>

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
                                  {order.invoiceId || `INV-${order.id.replace('#', '')}`}
                                </span>
                                <span className="text-[10px] text-slate-400 font-mono">
                                  {formatDateArTr(order.date, lang)} | {order.totalAmount.toLocaleString('tr-TR')} ₺
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                                  order.confirmed ? 'bg-emerald-50 text-emerald-600 border border-emerald-150' : 'bg-rose-50 text-rose-600 border border-rose-150'
                                }`}>
                                  {order.confirmed ? (lang === 'ar' ? 'مؤكد 🟢' : 'Onaylandı 🟢') : (lang === 'ar' ? 'معلق ⚠️' : 'Onaysız ⚠️')}
                                </span>
                                <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full ${
                                  order.paymentStatus === 'paid' ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600'
                                }`}>
                                  {order.paymentStatus === 'paid' ? (lang === 'ar' ? 'مدفوعة' : 'Ödendi') : (lang === 'ar' ? 'معلقة' : 'Bekliyor')}
                                </span>
                                <button
                                  onClick={() => setActiveInvoiceOrder(order)}
                                  className="bg-[#203a54] hover:bg-[#152739] text-white font-bold text-[10px] px-3 py-1.5 rounded-lg transition"
                                >
                                  {lang === 'ar' ? 'استعراض الفاتورة 🧾' : 'Fatura Göster 🧾'}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Bank IBAN Details Sidebar (4 Cols) */}
                    <div className="lg:col-span-4 space-y-6 text-start">
                      <div className="bg-gradient-to-br from-[#203a54]/5 to-slate-200/50 border border-slate-200 rounded-3xl p-5 space-y-4 text-start">
                        <h4 className="text-xs font-black text-[#203a54] uppercase tracking-wider flex items-center gap-1.5 text-start">
                          <i className="fas fa-university text-amber-500"></i>
                          <span>{lang === 'ar' ? 'التحويل المصرفي وتركيا IBAN' : 'Banka Hesap Bilgilerimiz'}</span>
                        </h4>
                        <p className="text-[11px] text-slate-500 leading-relaxed text-start">
                          {lang === 'ar'
                            ? 'يرجى تحويل القيمة عبر الحوالة البنكية (Havale/EFT) إلى الحساب التالي وإرسال الإشعار لتأكيد أمر التصنيع:'
                            : 'Fatura ödemesini Havale/EFT olarak aşağıdaki resmi Ziraat Bankası hesabımıza yatırabilirsiniz:'}
                        </p>
                        <div className="bg-white/80 p-3 rounded-xl border border-slate-200 text-xs font-mono space-y-2 text-start">
                          <div>
                            <span className="text-[10px] text-slate-400 block uppercase font-bold">{lang === 'ar' ? 'اسم المستلم:' : 'Alıcı Adı:'}</span>
                            <strong className="text-[#203a54]">ALAA REKLAM VE BASKI TIC. LTD.</strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 block uppercase font-bold">{lang === 'ar' ? 'بنك:' : 'Banka:'}</span>
                            <strong>Ziraat Bankası</strong>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 block uppercase font-bold">IBAN (TR):</span>
                            <strong className="text-emerald-700 block break-all text-[11px]">TR82 0001 0009 0394 8219 2382 10</strong>
                          </div>
                        </div>
                        <a
                          href={`https://wa.me/${CONTACT_INFO.whatsapp}?text=${encodeURIComponent(lang === 'ar' ? 'مرحباً علاء ريكلام، قمت بإرسال الحوالة وأود تأكيد طلبي.' : 'Merhaba Alaa Reklam, Havale ödememi gönderdim.')}`}
                          target="_blank"
                          rel="noreferrer"
                          className="w-full text-center bg-green-500 hover:bg-green-600 text-white font-black text-xs py-2.5 rounded-xl block transition shadow-sm"
                        >
                          <i className="fab fa-whatsapp ml-1"></i>
                          <span>{lang === 'ar' ? 'إرسال إشعار الدفع واتساب' : 'Ödeme Dekontu Gönder'}</span>
                        </a>
                      </div>
                    </div>

                  </div>
                )}

                {/* SAVED CARDS TAB PANEL (HIGH FIDELITY MATCHING SCREENSHOT) */}
                {dashboardTab === 'saved-cards' && (
                  <div className="space-y-6 animate-fade-in text-start">
                    
                    {/* Header bar matching the layout in image */}
                    <div className="bg-white rounded-3xl border border-slate-200/95 shadow-xs p-5 flex flex-col md:flex-row justify-between items-center gap-4">
                      <h3 className="font-black text-[#203a54] text-sm flex items-center gap-2">
                        <i className="fas fa-credit-card text-slate-400"></i>
                        <span>{lang === 'ar' ? 'بطاقاتي المحفوظة' : 'Kayıtlı Kartlarım'}</span>
                      </h3>
                      <div className="flex flex-wrap items-center justify-center gap-3">
                        <div className="flex items-center gap-1.5 text-emerald-600 bg-emerald-50 px-3.5 py-1.5 rounded-full border border-emerald-100 text-[10px] font-bold">
                          <i className="fas fa-shield-alt text-xs"></i>
                          <span>{lang === 'ar' ? 'بطاقاتك المحفوظة آمنة هنا' : 'Kayıtlı kartlarınız burada güvende'}</span>
                        </div>
                        <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-3.5 py-1.5 rounded-full text-[10px] text-slate-500 font-mono font-bold">
                          <i className="fas fa-lock text-blue-600"></i>
                          <span>secure | GlobalSign</span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div className="flex justify-between items-center">
                        <h4 className="font-bold text-slate-800 text-xs uppercase tracking-wider">
                          {lang === 'ar' ? `بطاقاتي الائتمانية / الخصمية (${savedCards.filter(c => currentUser && c.userId === currentUser.id).length})` : `Kredi / Banka Kartlarım (${savedCards.filter(c => currentUser && c.userId === currentUser.id).length})`}
                        </h4>
                        <button
                          onClick={() => handleOpenCardModal(null)}
                          className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] px-4 py-2 rounded-xl transition flex items-center gap-1.5"
                        >
                          <i className="fas fa-plus"></i>
                          <span>{lang === 'ar' ? 'إضافة بطاقة جديدة' : 'Yeni Kart Ekle'}</span>
                        </button>
                      </div>

                      {/* Cards Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {savedCards
                          .filter(c => currentUser && c.userId === currentUser.id)
                          .map((card) => (
                            <div 
                              key={card.id}
                              className="bg-white rounded-3xl border border-slate-200/90 shadow-xs p-5 hover:shadow-md transition duration-200 relative overflow-hidden flex flex-col justify-between min-h-[175px]"
                            >
                              <div>
                                {/* Header of card box */}
                                <div className="flex justify-between items-start border-b border-slate-100 pb-3 mb-3">
                                  <button 
                                    onClick={() => handleOpenCardModal(card)}
                                    className="text-slate-700 hover:text-blue-600 text-xs font-black transition flex items-center gap-1 text-start"
                                  >
                                    <span>{lang === 'ar' ? 'بطاقة ائتمان' : 'Kredi Kartı'}</span>
                                    <i className="fas fa-pencil-alt text-[9px] text-slate-400"></i>
                                  </button>
                                  <button
                                    onClick={() => handleDeleteCard(card.id)}
                                    className="text-slate-300 hover:text-rose-600 transition p-1"
                                    title={lang === 'ar' ? 'حذف البطاقة' : 'Kartı Sil'}
                                  >
                                    <i className="fas fa-trash-alt text-xs"></i>
                                  </button>
                                </div>

                                {/* Bank logo & Card number */}
                                <div className="flex justify-between items-center my-2">
                                  <div>
                                    <span className="font-black text-slate-700 text-xs uppercase">{card.cardHolder}</span>
                                  </div>
                                  <div>
                                    {card.cardType === 'visa' ? (
                                      <span className="text-blue-800 font-extrabold italic text-sm tracking-wider">VISA</span>
                                    ) : (
                                      <span className="text-amber-600 font-extrabold text-sm tracking-wider">MasterCard</span>
                                    )}
                                  </div>
                                </div>

                                <div className="mt-3 text-slate-700 font-mono text-sm tracking-widest font-bold">
                                  {card.cardNumber}
                                </div>
                              </div>

                              {/* Footer of card box */}
                              <div className="flex justify-between items-center mt-4 pt-3 border-t border-slate-50">
                                <div className="text-[10px] text-slate-400 font-mono">
                                  EXP: {card.expiry}
                                </div>
                                
                                <button
                                  onClick={() => handleOpenCardModal(card)}
                                  className="bg-rose-500 hover:bg-rose-600 text-white text-[10px] font-black px-4 py-1.5 rounded-full transition shadow-xs flex items-center gap-1.5"
                                >
                                  <i className="fas fa-pencil-alt text-[8px]"></i>
                                  <span>{lang === 'ar' ? 'التغيير' : 'Değiştir'}</span>
                                </button>
                              </div>
                            </div>
                          ))}

                        {/* Add Card Dash Card */}
                        <button
                          onClick={() => handleOpenCardModal(null)}
                          className="border-2 border-dashed border-slate-300 hover:border-blue-500 bg-slate-50/50 hover:bg-blue-50/10 rounded-3xl p-6 min-h-[175px] flex flex-col items-center justify-center gap-2.5 transition group"
                        >
                          <div className="w-10 h-10 rounded-full bg-slate-100 group-hover:bg-blue-100 group-hover:text-blue-600 text-slate-400 flex items-center justify-center transition">
                            <i className="fas fa-plus text-sm"></i>
                          </div>
                          <div className="text-center">
                            <span className="block text-xs font-black text-slate-700 group-hover:text-blue-600 transition">
                              {lang === 'ar' ? 'إضافة بطاقة دفع جديدة' : 'Yeni Ödeme Kartı Ekle'}
                            </span>
                            <span className="block text-[10px] text-slate-400 mt-1 max-w-[200px] mx-auto leading-normal">
                              {lang === 'ar' ? 'قم بحفظ بطاقة بنكية للتسوق الفوري والآمن لاحقاً.' : 'Hızlı ve güvenli ödeme için banka veya kredi kartı kaydedin.'}
                            </span>
                          </div>
                        </button>
                      </div>

                      {/* Security instruction guidelines matching image exactly */}
                      <div className="bg-slate-50 rounded-2xl border border-slate-200/90 p-5 mt-6 space-y-3">
                        <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                          <i className="fas fa-lock text-emerald-600"></i>
                          <span>{lang === 'ar' ? 'تسوّق بأمان وراحة بال تامة 🔒' : 'Tam Güvenlik ve Huzur İçinde Alışveriş 🔒'}</span>
                        </h4>
                        <p className="text-[11px] text-slate-500 leading-normal">
                          {lang === 'ar' 
                            ? 'تسوقك آمن ومحمي بالكامل معنا. لراحتك وحماية حسابك الشخصي ضد أي محاولة استخدام غير مصرح بها، سنطلب منك تأكيداً سريعاً بالرمز المرسل لهاتفك في الحالات التالية فقط:'
                            : 'Alışverişiniz bizimle tamamen güvende ve koruma altındadır. Güvenliğinizi ve hesabınızı yetkisiz erişimlere karşı korumak için, sadece aşağıdaki durumlarda telefonunuza gönderilecek hızlı bir doğrulama kodu talep edilir:'}
                        </p>
                        <ul className="list-disc list-inside space-y-1.5 text-[11px] text-slate-500 pl-1">
                          <li>
                            {lang === 'ar'
                              ? 'عند شحن طلباتك إلى موقع توصيل جديد لم تعتمده سابقاً.'
                              : 'Siparişlerinizi daha önce kaydetmediğiniz yeni bir teslimat adresine gönderirken.'}
                          </li>
                          <li>
                            {lang === 'ar'
                              ? 'عند إجراء تعديلات حساسة على معلومات حسابك الشخصي.'
                              : 'Hesap ayarlarınızda hassas kişisel bilgi güncellemeleri yaparken.'}
                          </li>
                        </ul>
                      </div>

                    </div>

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
                        <i className="fas fa-exclamation-circle ml-1.5"></i>
                        {passwordError}
                      </div>
                    )}
                    {passwordSuccess && (
                      <div className="p-3.5 bg-emerald-50 border border-emerald-100 rounded-xl text-emerald-700 text-xs leading-relaxed font-bold">
                        <i className="fas fa-check-circle ml-1.5"></i>
                        {passwordSuccess}
                      </div>
                    )}

                    <form onSubmit={handleUpdatePassword} className="space-y-4">
                      <div>
                        <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                          {lang === 'ar' ? 'كلمة المرور الحالية:' : 'Mevcut Şifre:'}
                        </label>
                        <input
                          type="password"
                          required
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3.5 outline-none focus:border-blue-600 transition"
                          placeholder="••••••••"
                        />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                            {lang === 'ar' ? 'كلمة المرور الجديدة:' : 'Yeni Şifre:'}
                          </label>
                          <input
                            type="password"
                            required
                            minLength={6}
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3.5 outline-none focus:border-blue-600 transition"
                            placeholder="••••••••"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                            {lang === 'ar' ? 'تأكيد كلمة المرور الجديدة:' : 'Yeni Şifre (Tekrar):'}
                          </label>
                          <input
                            type="password"
                            required
                            minLength={6}
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3.5 outline-none focus:border-blue-600 transition"
                            placeholder="••••••••"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        className="bg-[#203a54] hover:bg-[#152739] text-white font-black text-xs px-6 py-3 rounded-xl transition"
                      >
                        {lang === 'ar' ? 'تحديث كلمة المرور 🔐' : 'Şifreyi Güncelle 🔐'}
                      </button>
                    </form>
                  </div>
                )}

              </div>

            </div>
            </div>
          )}

        </div>
      )}

      {/* ============================================================================== */}
      {/* ==================== 5-STAR SERVICE RATING MODAL ============================= */}
      {/* ============================================================================== */}
      {ratingOrder && (
        <div className="fixed inset-0 z-[6050] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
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
                <div className="text-[10px] text-slate-400 text-right font-mono">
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
      {/* ==================== 3. HIGH FIDELITY TAX INVOICE MODAL (PDF / PRINT VIEW) ==== */}
      {/* ============================================================================== */}
      {activeInvoiceOrder && (
        <div className="fixed inset-0 z-[6000] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          
          <div className="bg-white text-slate-900 rounded-3xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto flex flex-col border border-slate-200 animate-scale-up">
            
            {/* Modal Controls (Hidden during print) */}
            <div className="p-4 bg-slate-900 text-white flex justify-between items-center shrink-0 print:hidden">
              <h4 className="font-black text-xs uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <i className="fas fa-file-invoice"></i>
                {lang === 'ar' ? 'معاينة الفاتورة المالية والطباعة' : 'RESMİ FATURA ÖNİZLEME & YAZDIRMA'}
              </h4>
              <div className="flex gap-2">
                <button
                  onClick={() => handleShareInvoiceWhatsApp(activeInvoiceOrder)}
                  className="bg-green-600 hover:bg-green-700 text-white font-bold text-xs px-3.5 py-1.5 rounded-xl transition flex items-center gap-1.5"
                >
                  <i className="fab fa-whatsapp text-sm"></i>
                  <span>{lang === 'ar' ? 'واتساب 💬' : 'WhatsApp 💬'}</span>
                </button>
                <button
                  onClick={() => handleDownloadInvoicePDF(activeInvoiceOrder)}
                  className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs px-3.5 py-1.5 rounded-xl transition flex items-center gap-1.5"
                >
                  <i className="fas fa-file-pdf text-sm"></i>
                  <span>{lang === 'ar' ? 'تحميل PDF 📄' : 'PDF İndir 📄'}</span>
                </button>
                <button
                  onClick={handlePrintInvoice}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs px-3.5 py-1.5 rounded-xl transition flex items-center gap-1.5 animate-pulse-once"
                >
                  <i className="fas fa-print text-sm"></i>
                  <span>{lang === 'ar' ? 'طباعة 🖨️' : 'Yazdır 🖨️'}</span>
                </button>
                <button
                  onClick={() => setActiveInvoiceOrder(null)}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-300 p-2 rounded-xl"
                >
                  <i className="fas fa-times"></i>
                </button>
              </div>
            </div>

            {/* Printable Area Wrapper */}
            <div id="printable-invoice-area" className="p-8 space-y-6 font-sans text-xs select-text">
              
              {/* CSS Print Styles applied dynamically to target exactly this invoice layout */}
              <style dangerouslySetInnerHTML={{ __html: `
                @media print {
                  /* Reset document background to pure white and text to black */
                  html, body {
                    background-color: #ffffff !important;
                    color: #000000 !important;
                    height: auto !important;
                    overflow: visible !important;
                    margin: 0 !important;
                    padding: 0 !important;
                  }

                  /* Hide all default app elements entirely */
                  body * {
                    visibility: hidden !important;
                  }

                  /* Make ONLY the invoice wrapper and its descendants visible */
                  #printable-invoice-area, #printable-invoice-area * {
                    visibility: visible !important;
                  }

                  /* Format the printable layout as a crisp, professional A4 page */
                  #printable-invoice-area {
                    position: absolute !important;
                    left: 0 !important;
                    top: 0 !important;
                    width: 100% !important;
                    max-width: 100% !important;
                    padding: 0px !important;
                    margin: 0px !important;
                    background: #ffffff !important;
                    color: #000000 !important;
                    box-shadow: none !important;
                    border: none !important;
                  }

                  /* Ensure all backgrounds (table headers, statuses, accent details) are fully printed */
                  * {
                    -webkit-print-color-adjust: exact !important;
                    print-color-adjust: exact !important;
                  }

                  /* Hide explicit elements designated with print:hidden */
                  .print\:hidden {
                    display: none !important;
                  }

                  /* Unbind scroll locks or height limits on the parent layouts so the whole document gets printed */
                  div, main, section, nav {
                    max-height: none !important;
                    overflow: visible !important;
                    background: transparent !important;
                    box-shadow: none !important;
                    border: none !important;
                    backdrop-filter: none !important;
                    -webkit-backdrop-filter: none !important;
                  }

                  /* Increase body table readability in black and white */
                  table {
                    border-collapse: collapse !important;
                    width: 100% !important;
                  }
                  th, td {
                    border-color: #cbd5e1 !important;
                  }

                  /* Page-break avoidance for critical components */
                  tr, p, .grid, blockquote {
                    page-break-inside: avoid !important;
                  }
                }
                
                @page {
                  size: A4 portrait;
                  margin: 15mm;
                }
              `}} />

              {/* Guidance Confirmation Banner - Hidden during print */}
              {activeInvoiceOrder.confirmed ? (
                <div className="bg-gradient-to-r from-emerald-500 to-teal-600 text-white p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 print:hidden shadow-md animate-fade-in">
                  <div className="flex gap-3">
                    <div className="bg-white/20 text-white h-9 w-9 rounded-xl flex items-center justify-center shrink-0">
                      <i className="fas fa-check-circle text-lg"></i>
                    </div>
                    <div>
                      <h5 className="font-black text-white text-[11px] leading-snug">
                        {lang === 'ar' ? '🟢 تم تأكيد هذا الطلب وإرساله للتنفيذ بنجاح!' : '🟢 Bu Sipariş Başarıyla Onaylandı ve İletildi!'}
                      </h5>
                      <p className="text-white/95 text-[10px] mt-0.5 leading-normal">
                        {lang === 'ar'
                          ? 'لقد قمت بتأكيد طلبك ومشاركته معنا عبر واتساب. جاري تجهيز وطباعة المنتجات بموجب الفاتورة.'
                          : 'Siparişinizi onaylayıp bizimle WhatsApp üzerinden paylaştınız. Ürünleriniz faturaya göre basım sırasındadır.'}
                      </p>
                    </div>
                  </div>
                  <div className="bg-white/10 text-white font-bold text-[9px] px-3 py-1.5 rounded-lg shrink-0 uppercase tracking-wide border border-white/20 self-end sm:self-center">
                    {lang === 'ar' ? 'جاهز للإنتاج 🚀' : 'Üretimde 🚀'}
                  </div>
                </div>
              ) : (
                <div className="bg-gradient-to-r from-emerald-50 to-green-50 border border-green-200 p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 print:hidden shadow-sm animate-pulse-once">
                  <div className="flex gap-3">
                    <div className="bg-green-100 text-green-700 h-9 w-9 rounded-xl flex items-center justify-center shrink-0">
                      <i className="fab fa-whatsapp text-lg"></i>
                    </div>
                    <div>
                      <h5 className="font-black text-slate-800 text-[11px] leading-snug">
                        {lang === 'ar' ? '📢 خطوة أخيرة لتأكيد طلبك وبدء التنفيذ' : '📢 Siparişi Onaylamak ve Başlatmak İçin Son Adım'}
                      </h5>
                      <p className="text-slate-500 text-[10px] mt-0.5 leading-normal">
                        {lang === 'ar'
                          ? 'يرجى الضغط على زر "تأكيد وإرسال الفاتورة عبر واتساب 💬" لتتمكن الإدارة من تجهيز طلبك فوراً!'
                          : 'Siparişinizin hemen hazırlanıp basılabilmesi için lütfen "WhatsApp ile Gönder 💬" butonuna tıklayarak faturayı bize iletin!'}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleShareInvoiceWhatsApp(activeInvoiceOrder)}
                    className="bg-green-600 hover:bg-green-700 text-white font-black text-[10px] px-4 py-2.5 rounded-xl transition duration-150 shrink-0 flex items-center gap-1.5 self-end sm:self-center"
                  >
                    <i className="fab fa-whatsapp text-xs"></i>
                    <span>{lang === 'ar' ? 'تأكيد وإرسال الفاتورة 💬' : 'Faturayı Onayla & Gönder 💬'}</span>
                  </button>
                </div>
              )}

              {/* Invoice Top Header */}
              <div className="flex justify-between items-start border-b-2 border-slate-900 pb-5">
                <div>
                  <h2 className="text-2xl font-black tracking-tight text-blue-950">FOTO ALAA REKLAM</h2>
                  <p className="text-[10px] text-slate-500 font-bold tracking-wide mt-1 uppercase">
                    {lang === 'ar' ? 'سوق اللوحات والمطبوعات الإعلانية في تركيا' : 'Tabela ve Kurumsal Baskı Çözümleri'}
                  </p>
                  <p className="text-[10px] text-slate-400 leading-normal mt-1.5 max-w-xs font-mono">
                    Mecidiyeköy, Büyükdere Cd. No:120, Şişli / İstanbul<br />
                    Tel: {CONTACT_INFO.whatsapp} | Web: fotoalaa.com
                  </p>
                </div>

                <div className="text-end">
                  <span className="bg-slate-100 text-slate-800 text-[9px] font-black px-2.5 py-1 rounded-full uppercase inline-block border">
                    {lang === 'ar' ? 'فاتورة ضريبية مبسطة' : 'MÜŞTERİ SATIŞ FATURASI'}
                  </span>
                  <h3 className="text-lg font-mono font-black text-slate-900 mt-2">
                    {activeInvoiceOrder.invoiceId || `INV-${activeInvoiceOrder.id.replace('#ALAA-', '')}`}
                  </h3>
                  <p className="text-slate-400 font-mono text-[10px] mt-0.5">
                    {lang === 'ar' ? 'تاريخ التحرير:' : 'Fatura Tarihi:'} {activeInvoiceOrder.date}
                  </p>
                </div>
              </div>

              {/* Billing Info Grid */}
              <div className="grid grid-cols-2 gap-8 py-2">
                <div>
                  <span className="text-slate-400 font-bold uppercase block mb-1">{lang === 'ar' ? 'المصدّر (تفاصيل البائع):' : 'Fatura Kesen Satıcı:'}</span>
                  <strong className="text-slate-800 text-sm block">FOTO ALAA REKLAM VE MATBAA</strong>
                  <p className="text-slate-500 leading-normal mt-1 font-mono">
                    VKN / Tax Number: 981722594325<br />
                    Marmara Vergi Dairesi<br />
                    IBAN (Ziraat Bank): <strong className="text-slate-900 font-bold">TR82 0001 0002 0003 0004 0005 06</strong>
                  </p>
                </div>

                <div>
                  <span className="text-slate-400 font-bold uppercase block mb-1">{lang === 'ar' ? 'العميل المستلم (المشتري):' : 'Fatura Edilen Alıcı:'}</span>
                  <strong className="text-slate-800 text-sm block">{activeInvoiceOrder.customerName}</strong>
                  <p className="text-slate-500 leading-normal mt-1 font-mono">
                    {lang === 'ar' ? 'الهاتف:' : 'Telefon:'} {activeInvoiceOrder.customerPhone}<br />
                    {lang === 'ar' ? 'البريد:' : 'E-posta:'} {activeInvoiceOrder.customerEmail || 'guest@example.com'}<br />
                    {lang === 'ar' ? 'رقم الطلب المرتبط:' : 'İlişkili Sipariş:'} {activeInvoiceOrder.id}
                  </p>
                </div>
              </div>

              {/* Items Table inside Invoice */}
              <div className="border border-slate-300 rounded-xl overflow-hidden">
                <table className="w-full text-xs text-start">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 font-black border-b border-slate-300">
                      <th className="p-3 text-start">{lang === 'ar' ? 'المادة المطبوعة / الخدمة' : 'Açıklama / Baskı Ürünü'}</th>
                      <th className="p-3 text-center">{lang === 'ar' ? 'الكمية' : 'Miktar'}</th>
                      <th className="p-3 text-end">{lang === 'ar' ? 'سعر الوحدة (KDV Hariç)' : 'Birim Fiyat (KDV Hariç)'}</th>
                      <th className="p-3 text-end">{lang === 'ar' ? 'الضريبة (%20 KDV)' : 'KDV (%20)'}</th>
                      <th className="p-3 text-end">{lang === 'ar' ? 'المجموع (KDV Dahil)' : 'Toplam (KDV Dahil)'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {activeInvoiceOrder.items?.map((item, index) => {
                      const itemTotal = item.price;
                      const itemKdvHaric = Math.round(itemTotal / 1.20);
                      const itemKdv = itemTotal - itemKdvHaric;
                      const unitPriceExcl = (itemKdvHaric / (item.quantity || 1)).toFixed(2);
                      return (
                        <tr key={index}>
                          <td className="p-3">
                            <div className="font-bold text-slate-800">{item.productName}</div>
                            {item.variantName && <div className="text-[10px] text-slate-500 font-medium mt-0.5">{item.variantName}</div>}
                            {item.note && <div className="text-[9px] text-orange-600 italic mt-0.5">Note: {item.note}</div>}
                          </td>
                          <td className="p-3 text-center font-mono">x{item.quantity || 1}</td>
                          <td className="p-3 text-end font-mono">{unitPriceExcl} TL</td>
                          <td className="p-3 text-end font-mono text-slate-600">{itemKdv} TL</td>
                          <td className="p-3 text-end font-mono font-bold text-slate-800">{itemTotal} TL</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Financial Calculation summary */}
              <div className="flex justify-end">
                <div className="w-72 space-y-1.5 font-sans border-t-2 border-slate-900 pt-3 text-xs">
                  <div className="flex justify-between text-slate-500">
                    <span>{lang === 'ar' ? 'المجموع بدون ضريبة (KDV Hariç):' : 'KDV Hariç Tutar:'}</span>
                    <span className="font-mono">{Math.round(activeInvoiceOrder.totalAmount / 1.20)} TL</span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>{lang === 'ar' ? 'ضريبة القيمة المضافة (%20 KDV):' : 'Katma Değer Vergisi (%20 KDV):'}</span>
                    <span className="font-mono">{activeInvoiceOrder.totalAmount - Math.round(activeInvoiceOrder.totalAmount / 1.20)} TL</span>
                  </div>
                  <div className="flex justify-between text-slate-900 font-black text-sm border-t pt-1.5">
                    <span>{lang === 'ar' ? 'الإجمالي الكلي شامل الضريبة:' : 'KDV Dahil Toplam:'}</span>
                    <span className="font-mono text-green-700">{activeInvoiceOrder.totalAmount} TL</span>
                  </div>
                </div>
              </div>

              {/* Verification Stamp and Signature */}
              <div className="grid grid-cols-2 gap-4 border-t pt-6 text-[10px] text-slate-400 font-mono">
                <div>
                  <h5 className="font-bold text-slate-700 uppercase mb-1">{lang === 'ar' ? 'حالة سداد الفاتورة المالية:' : 'Fatura Mali Durumu:'}</h5>
                  <div className="mt-1">
                    {activeInvoiceOrder.paymentStatus === 'paid' ? (
                      <span className="bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full text-[10px] font-black border border-emerald-300">
                        {lang === 'ar' ? '✓ تم السداد والقبول الضريبي' : '✓ ÖDEME ALINDI - FATURA KAPATILDI'}
                      </span>
                    ) : (
                      <span className="bg-amber-100 text-amber-800 px-3 py-1 rounded-full text-[10px] font-black border border-amber-300">
                        {lang === 'ar' ? '⏳ الفاتورة معلقة وبانتظار الحوالة البنكية' : '⏳ BAĞLANTI BEKLENİYOR - ÖDEME BEKLEYEN FATURA'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="text-end">
                  <p className="font-bold text-slate-600">FOTO ALAA REKLAM LTD. ŞTİ.</p>
                  <p className="mt-1">{lang === 'ar' ? 'رقم التحقق الضريبي الموثق الموحد' : 'E-Fatura Mükellefi Resmî Seri Kaşe'}</p>
                  <div className="mt-2 inline-block border-2 border-slate-300 p-2 text-[9px] uppercase font-black tracking-wide text-slate-400">
                    {lang === 'ar' ? 'علاء ريكلام - الختم الإلكتروني' : 'ALAA REKLAM - E-SIGNATURE'}
                  </div>
                </div>
              </div>

            </div>

            {/* Modal Bottom (Hidden during print) */}
            <div className="p-4 bg-slate-50 border-t flex flex-wrap justify-end gap-2 shrink-0 print:hidden">
              <button
                onClick={() => setActiveInvoiceOrder(null)}
                className="bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs px-4 py-2 rounded-xl transition"
              >
                {lang === 'ar' ? 'إغلاق المعاينة' : 'Önizlemeyi Kapat'}
              </button>
              <button
                onClick={() => handleShareInvoiceWhatsApp(activeInvoiceOrder)}
                className="bg-green-600 hover:bg-green-500 text-white font-bold text-xs px-5 py-2 rounded-xl transition flex items-center gap-1.5 shadow-md shadow-green-950/20 hover:scale-[1.02] transform duration-150"
              >
                <i className="fab fa-whatsapp text-sm"></i>
                <span>{lang === 'ar' ? 'إرسال الفاتورة عبر واتساب 💬' : 'Faturayı WhatsApp ile Gönder 💬'}</span>
              </button>
              <button
                onClick={() => handleDownloadInvoicePDF(activeInvoiceOrder)}
                className="bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs px-5 py-2 rounded-xl transition flex items-center gap-1.5 shadow-md hover:scale-[1.02] transform duration-150"
              >
                <i className="fas fa-file-pdf"></i>
                <span>{lang === 'ar' ? 'تحميل الفاتورة PDF 📄' : 'Faturayı PDF İndir 📄'}</span>
              </button>
              <button
                onClick={handlePrintInvoice}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs px-5 py-2 rounded-xl transition flex items-center gap-1.5 shadow-md shadow-emerald-900/5 hover:scale-[1.02] transform duration-150"
              >
                <i className="fas fa-print"></i>
                <span>{lang === 'ar' ? 'طباعة 🖨️' : 'Yazdır 🖨️'}</span>
              </button>
            </div>

          </div>

        </div>
      )}

      {/* ============================================================================== */}
      {/* ==================== 5. SAVED CARD ADD/EDIT MODAL ============================ */}
      {/* ============================================================================== */}
      {isCardModalOpen && (
        <div className="fixed inset-0 z-[7500] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white text-slate-900 rounded-3xl shadow-2xl max-w-lg w-full border border-slate-150 overflow-hidden animate-scale-up text-start">
            
            <div className="p-5 bg-gradient-to-r from-blue-900 to-[#203a54] text-white flex justify-between items-center">
              <h4 className="font-black text-sm uppercase tracking-wider flex items-center gap-1.5">
                <i className="fas fa-credit-card text-amber-400"></i>
                <span>{editingCard ? (lang === 'ar' ? 'تعديل بطاقة دفع' : 'Ödeme Kartını Güncelle') : (lang === 'ar' ? 'إضافة بطاقة دفع جديدة' : 'Yeni Ödeme Kartı Ekle')}</span>
              </h4>
              <button
                onClick={() => setIsCardModalOpen(false)}
                className="text-white/80 hover:text-white transition p-1"
              >
                <i className="fas fa-times text-lg"></i>
              </button>
            </div>

            <form onSubmit={handleSaveCard} className="p-6 space-y-4">
              
              {/* Cardholder Name */}
              <div>
                <label className="block text-slate-700 font-bold mb-1 text-[11px]">
                  {lang === 'ar' ? 'اسم صاحب البطاقة:' : 'Kart Sahibi Adı Soyadı:'} <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={cardHolder}
                  onChange={(e) => setCardHolder(e.target.value)}
                  placeholder="John Doe"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs focus:ring-2 focus:ring-blue-500 focus:bg-white outline-none font-bold uppercase"
                />
              </div>

              {/* Card Number */}
              <div>
                <label className="block text-slate-700 font-bold mb-1 text-[11px]">
                  {lang === 'ar' ? 'رقم البطاقة (16 خانة):' : 'Kart Numarası (16 Hane):'} <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={19}
                  value={cardNumber}
                  onChange={(e) => {
                    // format card number with spaces every 4 digits
                    let val = e.target.value.replace(/\s+/g, '').replace(/[^0-9]/gi, '');
                    let parts = [];
                    for (let i=0, len=val.length; i<len; i+=4) {
                      parts.push(val.substring(i, i+4));
                    }
                    if (parts.length > 0) {
                      setCardNumber(parts.join(' '));
                    } else {
                      setCardNumber(val);
                    }
                  }}
                  placeholder="4355 1200 8394 1029"
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs focus:ring-2 focus:ring-blue-500 focus:bg-white outline-none font-mono font-bold tracking-wider"
                />
              </div>

              {/* Expiry and CVV */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-[11px]">
                    {lang === 'ar' ? 'تاريخ انتهاء الصلاحية (MM/YY):' : 'Son Kullanma Tarihi (AA/YY):'} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={5}
                    value={cardExpiry}
                    onChange={(e) => {
                      let val = e.target.value.replace(/\s+/g, '').replace(/[^0-9]/gi, '');
                      if (val.length >= 2) {
                        setCardExpiry(val.substring(0, 2) + '/' + val.substring(2, 4));
                      } else {
                        setCardExpiry(val);
                      }
                    }}
                    placeholder="12/28"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs focus:ring-2 focus:ring-blue-500 focus:bg-white outline-none font-mono font-bold tracking-wider"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-bold mb-1 text-[11px]">
                    CVV: <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="password"
                    required
                    maxLength={3}
                    value={cardCvv}
                    onChange={(e) => setCardCvv(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="***"
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs focus:ring-2 focus:ring-blue-500 focus:bg-white outline-none font-mono font-bold tracking-widest"
                  />
                </div>
              </div>

              {/* Card Brand Type */}
              <div className="py-1">
                <label className="block text-slate-700 font-bold mb-1.5 text-[11px]">
                  {lang === 'ar' ? 'نوع نظام الدفع:' : 'Ödeme Tipi:'}
                </label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-1.5 cursor-pointer text-xs font-semibold">
                    <input
                      type="radio"
                      name="card_type"
                      checked={cardType === 'visa'}
                      onChange={() => setCardType('visa')}
                      className="text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-blue-800 font-extrabold italic tracking-wider">VISA</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer text-xs font-semibold">
                    <input
                      type="radio"
                      name="card_type"
                      checked={cardType === 'mastercard'}
                      onChange={() => setCardType('mastercard')}
                      className="text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-slate-700 font-bold">MasterCard</span>
                  </label>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsCardModalOpen(false)}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-4 py-2.5 rounded-xl transition cursor-pointer"
                >
                  {lang === 'ar' ? 'إلغاء' : 'İptal'}
                </button>
                <button
                  type="submit"
                  className="bg-[#203a54] hover:bg-[#152739] text-white font-black text-xs px-6 py-2.5 rounded-xl transition shadow-md shadow-slate-900/10 cursor-pointer"
                >
                  {lang === 'ar' ? 'حفظ بطاقة الدفع' : 'Kartı Kaydet'}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ============================================================================== */}
      {/* ==================== 4. CUSTOM STYLED CONFIRMATION DIALOG MODAL ================ */}
      {/* ============================================================================== */}
      {confirmModal && confirmModal.isOpen && (
        <div className="fixed inset-0 z-[7000] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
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

    </div>
  );
};

export default React.memo(ProfilePage);
