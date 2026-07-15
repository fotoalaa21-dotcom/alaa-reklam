import React, { useState, useEffect } from 'react';
import { Lang, CartItem, Order, User } from '../types';
import { saveUserToFirestore, saveOrderToFirestore } from '../firebaseService';
import { CONTACT_INFO } from '../constants';
import { jsPDF } from 'jspdf';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '../firebase';

interface CheckoutProps {
  lang: Lang;
  cart: CartItem[];
  clearCart: () => void;
  setPage: (p: string) => void;
  currentUser: User | null;
  setCurrentUser: (u: User | null) => void;
  setCart?: React.Dispatch<React.SetStateAction<CartItem[]>>;
}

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
      { tr: 'Etimesgut', ar: 'إtimsğut' },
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

export const Checkout: React.FC<CheckoutProps> = React.memo(({
  lang,
  cart = [],
  clearCart,
  setPage,
  currentUser,
  setCurrentUser,
  setCart
}) => {
  const isAr = lang === 'ar';

  // Checkout progress step state: 'review' | 'address' | 'payment'
  const [checkoutStep, setCheckoutStep] = useState<'review' | 'address' | 'payment'>('address');

  const handleUpdateQuantity = (itemId: string, newQty: number) => {
    if (setCart) {
      setCart(prev => prev.map(item => item.id === itemId ? { ...item, quantity: newQty } : item));
    }
  };

  const handleRemoveItem = (itemId: string) => {
    if (setCart) {
      setCart(prev => prev.filter(item => item.id !== itemId));
    }
  };

  // 1. Delivery Address State
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('İstanbul');
  const [district, setDistrict] = useState('Fatih');
  const [neighborhood, setNeighborhood] = useState('');
  const [street, setStreet] = useState('');
  const [buildingNo, setBuildingNo] = useState('');
  const [doorNo, setDoorNo] = useState('');
  const [sameInvoice, setSameInvoice] = useState(true);
  const [addressType, setAddressType] = useState<'home' | 'office'>('home');

  // Address search/dropdown state
  const [citySearch, setCitySearch] = useState('');
  const [districtSearch, setDistrictSearch] = useState('');
  const [cityDropdownOpen, setCityDropdownOpen] = useState(false);
  const [districtDropdownOpen, setDistrictDropdownOpen] = useState(false);

  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState("");
  const [toastMsg, setToastMsg] = useState("");

  useEffect(() => {
    if (toastMsg) {
      const timer = setTimeout(() => setToastMsg(""), 2500);
      return () => clearTimeout(timer);
    }
  }, [toastMsg]);

  const isAddressComplete = () => {
    return (
      fullName.trim() !== '' &&
      phone.trim() !== '' &&
      city.trim() !== '' &&
      district.trim() !== '' &&
      neighborhood.trim() !== '' &&
      street.trim() !== '' &&
      buildingNo.trim() !== '' &&
      doorNo.trim() !== ''
    );
  };

  const handleWhatsAppClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!isAddressComplete()) {
      e.preventDefault();
      alert(isAr 
        ? '⚠️ عذراً! يجب تعبئة كافة بيانات التوصيل والعنوان أولاً في الأعلى (الاسم، الهاتف، الولاية، المقاطعة، المحلة، الشارع...) لتتمكن من إرسال وتأكيد الطلب بنجاح!' 
        : '⚠️ Lütfen önce yukarıdaki tüm teslimat ve adres bilgilerini (Ad Soyad, Telefon, İl, İlçe, Mahalle, Sokak...) eksiksiz doldurun!');
    }
  };

  const handleAutofillLocation = () => {
    if (!navigator.geolocation) {
      setGeoError(isAr ? "⚠️ متصفحك لا يدعم تحديد الموقع الجغرافي." : "⚠️ Tarayıcınız konum tespitini desteklemiyor.");
      return;
    }

    setGeoLoading(true);
    setGeoError("");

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
            
            setCity(detectedCity);
            setCitySearch(detectedCity);
            setDistrict(detectedDistrict);
            setDistrictSearch(detectedDistrict);
            
            // Format detailed address
            const roadDetails = [
              addr.road,
              addr.suburb || addr.neighbourhood,
              addr.town || addr.district,
              addr.postcode
            ].filter(Boolean).join(", ");
            
            setAddress(roadDetails || data.display_name || "");
          } else {
            // Fallback if no detailed address
            setAddress(`GPS: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
          }
        } catch (err) {
          console.error(err);
          setGeoError(isAr ? "⚠️ فشل جلب تفاصيل العنوان من الإحداثيات." : "⚠️ Konum detayları alınamadı.");
        } finally {
          setGeoLoading(false);
        }
      },
      (error) => {
        console.error(error);
        setGeoLoading(false);
        setGeoError(
          isAr 
            ? "⚠️ تم رفض الإذن بالوصول للموقع أو تعذر التحديد." 
            : "⚠️ Konum izni reddedildi veya konum alınamadı."
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // 2. Payment State
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'bank' | 'western'>('bank');
  const [cardNumber, setCardNumber] = useState('');
  const [cardHolder, setCardHolder] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [use3D, setUse3D] = useState(true);
  const [selectedInstallment, setSelectedInstallment] = useState('single');

  // Bank Transfer States
  const [selectedBank, setSelectedBank] = useState<'ziraat' | 'vakif' | 'qnb'>('ziraat');
  const [bankSenderName, setBankSenderName] = useState('');
  const [bankTrNo, setBankTrNo] = useState('');
  const [bankReceiptName, setBankReceiptName] = useState('');
  const [bankReceiptPreview, setBankReceiptPreview] = useState<string | null>(null);
  const [isDragOverBank, setIsDragOverBank] = useState(false);

  // Western Union States
  const [wuMtcn, setWuMtcn] = useState('');
  const [wuSenderName, setWuSenderName] = useState('');
  const [wuCountry, setWuCountry] = useState('Türkiye');
  const [wuAmount, setWuAmount] = useState('');
  const [wuReceiptName, setWuReceiptName] = useState('');
  const [wuReceiptPreview, setWuReceiptPreview] = useState<string | null>(null);
  const [isDragOverWu, setIsDragOverWu] = useState(false);

  // Saved Cards States
  const [savedCards, setSavedCards] = useState<any[]>([]);
  const [selectedSavedCardId, setSelectedSavedCardId] = useState<string>('');

  // Load saved cards on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem('alaa_saved_cards_v3');
      if (stored) {
        const parsed = JSON.parse(stored);
        setSavedCards(Array.isArray(parsed) ? parsed : []);
      } else {
        const defaultCards: any[] = [];
        localStorage.setItem('alaa_saved_cards_v3', JSON.stringify(defaultCards));
        setSavedCards(defaultCards);
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  const handleSelectSavedCard = (cardId: string) => {
    setSelectedSavedCardId(cardId);
    const card = savedCards.find(c => c.id === cardId);
    if (card) {
      setCardHolder(card.cardHolder);
      setCardNumber(card.cardNumber.includes('*') ? '4355 9012 3456 8902' : card.cardNumber);
      setCardExpiry(card.expiry);
      setCardCvv(card.cvv);
    } else {
      setCardHolder('');
      setCardNumber('');
      setCardExpiry('');
      setCardCvv('');
    }
  };

  // Helper simulated receipt upload handler
  const handleFileDropSimulated = (file: File, type: 'bank' | 'wu') => {
    if (type === 'bank') {
      setBankReceiptName(file.name);
      setBankReceiptPreview(URL.createObjectURL(file));
    } else {
      setWuReceiptName(file.name);
      setWuReceiptPreview(URL.createObjectURL(file));
    }
  };

  // 3. Coupon State
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [couponError, setCouponError] = useState('');
  const [discountValue, setDiscountValue] = useState(0);

  // 4. Submission & Loading State
  const [showCartSummary, setShowCartSummary] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState('');
  const [checkoutError, setCheckoutError] = useState('');

  // Set initial state from currentUser
  useEffect(() => {
    if (currentUser) {
      setFullName(currentUser.name || '');
      setPhone(currentUser.phone || '');
      setAddress(currentUser.address || '');
      setNeighborhood(currentUser.neighborhood || '');
      setStreet(currentUser.street || '');
      setBuildingNo(currentUser.buildingNo || '');
      setDoorNo(currentUser.doorNo || '');
      
      const rawCity = currentUser.city || '';
      setCity(rawCity);
      const rawDist = currentUser.district || '';
      setDistrict(rawDist);

      // Match city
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

  // Handle auto-format card number
  const handleCardNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.replace(/\D/g, '');
    const formatted = val.match(/.{1,4}/g)?.join(' ') || val;
    setCardNumber(formatted.substring(0, 19));
  };

  // Handle auto-format expiry date (MM/YY)
  const handleExpiryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value.replace(/\D/g, '');
    if (val.length > 2) {
      val = val.substring(0, 2) + '/' + val.substring(2, 4);
    }
    setCardExpiry(val.substring(0, 5));
  };

  // Address Dropdown Selectors
  const handleSelectCity = (selectedCity: CityData) => {
    setCity(selectedCity.tr);
    setCitySearch(lang === 'ar' ? `${selectedCity.ar} (${selectedCity.tr})` : `${selectedCity.tr} (${selectedCity.ar})`);
    setCityDropdownOpen(false);
    
    // Reset district
    setDistrict('');
    setDistrictSearch('');
  };

  const handleSelectDistrict = (selectedDist: DistrictData) => {
    setDistrict(selectedDist.tr);
    setDistrictSearch(lang === 'ar' ? `${selectedDist.ar} (${selectedDist.tr})` : `${selectedDist.tr} (${selectedDist.ar})`);
    setDistrictDropdownOpen(false);
  };

  // Filtered lists for inputs
  const filteredCities = TURKEY_CITIES.filter(c => {
    const q = normalizeForSearch(citySearch);
    if (!q) return true;
    return (
      normalizeForSearch(c.tr).includes(q) ||
      normalizeForSearch(c.ar).includes(q)
    );
  });

  const selectedCityObj = TURKEY_CITIES.find(c => {
    const matchCanonical = c.tr.toLowerCase() === city.toLowerCase() || c.ar === city;
    if (matchCanonical) return true;
    const q = citySearch.toLowerCase();
    return q.includes(c.tr.toLowerCase()) || q.includes(c.ar);
  });

  const filteredDistricts = selectedCityObj 
    ? selectedCityObj.districts.filter(d => {
        const q = normalizeForSearch(districtSearch);
        if (!q) return true;
        return (
          normalizeForSearch(d.tr).includes(d.tr.toLowerCase()) ||
          normalizeForSearch(d.ar).includes(q)
        );
      })
    : [];

  // Totals calculations
  const rawSubtotal = (cart || []).reduce((sum, item) => sum + item.price, 0);
  const deliveryFee = 59.99;
  const deliveryDiscount = -59.99; // Free shipping banner
  
  // Apply coupon
  const handleApplyCoupon = () => {
    setCouponError('');
    const code = couponInput.trim().toUpperCase();
    if (!code) return;

    if (code === 'ALAA2026' || code === 'WELCOME10') {
      const discount = code === 'ALAA2026' ? Math.round(rawSubtotal * 0.2) : Math.round(rawSubtotal * 0.1);
      setAppliedCoupon(code);
      setDiscountValue(discount);
      setCouponInput('');
    } else {
      setCouponError(isAr ? '⚠️ الكوبون غير صالح أو انتهت صلاحيته' : '⚠️ Kupon geçersiz veya süresi dolmuş');
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setDiscountValue(0);
  };

  const finalTotal = Math.max(0, rawSubtotal + discountValue);

  // Formatting date for Order Object
  const formatDatePlain = (d: Date, isArabic: boolean) => {
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    const day = d.getDate();
    return `${year}/${month}/${day}`;
  };

  // Simulated Checkout Flow
  const handlePaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError('');

    if (!fullName.trim() || !phone.trim() || !city.trim() || !district.trim() || !neighborhood.trim() || !street.trim() || !buildingNo.trim() || !doorNo.trim()) {
      setCheckoutError(isAr 
        ? '⚠️ يرجى إكمال جميع بيانات الشحن والتوصيل (الاسم، الهاتف، المدينة، المقاطعة، الحي، الشارع، البناء والباب) أولاً' 
        : '⚠️ Lütfen kargo ve teslimat bilgilerini eksiksiz (Ad, Telefon, Şehir, İlçe, Mahalle, Sokak, Bina No, Kapı No) doldurun');
      return;
    }

    if (paymentMethod === 'card') {
      if (!cardNumber || cardNumber.replace(/\s/g, '').length < 16 || !cardHolder.trim() || !cardExpiry || cardExpiry.length < 5 || !cardCvv || cardCvv.length < 3) {
        setCheckoutError(isAr ? '⚠️ يرجى إدخال بيانات بطاقة الدفع بشكل صحيح' : '⚠️ Lütfen geçerli kart bilgilerini giriniz');
        return;
      }

      setIsProcessing(true);

      // Simulate 3D secure process
      setTimeout(() => {
        setIsProcessing(false);
        if (use3D) {
          setShowOtpModal(true);
        } else {
          finalizeOrder('paid', isAr ? 'تم الدفع وتأكيد الطلب أونلاين عبر بطاقة الائتمان' : 'Kredi kartı ile online ödeme onaylandı');
        }
      }, 1500);
    } else if (paymentMethod === 'bank') {
      if (!bankSenderName.trim()) {
        setCheckoutError(isAr ? '⚠️ يرجى إدخال اسم المرسل (صاحب الحساب المحول منه) لتأكيد المطابقة' : '⚠️ Lütfen havaleyi gerçekleştiren hesap sahibinin adını giriniz');
        return;
      }
      setIsProcessing(true);
      setTimeout(() => {
        setIsProcessing(false);
        const bankNames: Record<string, string> = { ziraat: 'Ziraat Bankası', vakif: 'VakıfBank', qnb: 'QNB Finansbank' };
        const bankNameText = bankNames[selectedBank] || selectedBank;
        finalizeOrder('pending', isAr 
          ? `حوالة بنكية محلية قيد المراجعة (صاحب الحساب: ${bankSenderName} | البنك: ${bankNameText} | رقم المعاملة: ${bankTrNo || 'غير مدخل'})` 
          : `Onay bekleyen yerel havale (Gönderen: ${bankSenderName} | Banka: ${bankNameText} | İşlem No: ${bankTrNo || 'Belirtilmedi'})`
        );
      }, 1500);
    } else if (paymentMethod === 'western') {
      if (!wuMtcn.trim() || wuMtcn.replace(/\D/g, '').length < 8) {
        setCheckoutError(isAr ? '⚠️ يرجى إدخال كود الحوالة (MTCN) المكون من 10 أرقام بشكل صحيح' : '⚠️ Lütfen 10 haneli MTCN numarasını doğru giriniz');
        return;
      }
      if (!wuSenderName.trim()) {
        setCheckoutError(isAr ? '⚠️ يرجى إدخال اسم المرسل الكامل كما هو مكتوب في إيصال الحوالة' : '⚠️ Lütfen havale gönderici adını giriniz');
        return;
      }
      setIsProcessing(true);
      setTimeout(() => {
        setIsProcessing(false);
        finalizeOrder('pending', isAr 
          ? `حوالة Western Union قيد المراجعة (MTCN: ${wuMtcn} | المرسل: ${wuSenderName} | البلد: ${wuCountry} | المبلغ المرسل: ${wuAmount || 'غير محدد'})` 
          : `Onay bekleyen Western Union (MTCN: ${wuMtcn} | Gönderen: ${wuSenderName} | Ülke: ${wuCountry} | Tutar: ${wuAmount || 'Belirtilmedi'})`
        );
      }, 1500);
    }
  };

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    if (otpCode === '1234' || otpCode.length === 4) {
      setShowOtpModal(false);
      finalizeOrder('paid', isAr ? 'تم الدفع وتأكيد الطلب أونلاين عبر بطاقة الائتمان (3D Secure)' : '3D Secure onaylı kredi kartı ödemesi tamamlandı');
    } else {
      setOtpError(isAr ? '⚠️ الرمز غير صحيح، يرجى المحاولة مرة أخرى (استخدم أي رمز مكون من 4 أرقام)' : '⚠️ Geçersiz kod, lütfen tekrar deneyin (4 haneli herhangi bir kod kullanabilirsiniz)');
    }
  };

  const finalizeOrder = async (status: PaymentStatus = 'paid', customNote?: string) => {
    setIsProcessing(true);
    setCheckoutError('');

    const detailedAddressStr = `حي ${neighborhood.trim()} - شارع ${street.trim()} - بناء ${buildingNo.trim()} - باب ${doorNo.trim()}`;

    // Linked session handling
    let loggedInUser = currentUser;
    if (!loggedInUser) {
      // Auto register/login user
      loggedInUser = {
        id: `USR-${Date.now()}`,
        name: fullName.trim(),
        email: `${phone.trim()}@alaa.com`,
        phone: phone.trim(),
        address: detailedAddressStr,
        city: city,
        district: district,
        neighborhood: neighborhood.trim(),
        street: street.trim(),
        buildingNo: buildingNo.trim(),
        doorNo: doorNo.trim(),
        password: 'password123'
      };
      
      try {
        const storedUsers = localStorage.getItem('alaa_users');
        const usersList: User[] = storedUsers ? JSON.parse(storedUsers) : [];
        if (!usersList.some(u => u.phone === phone.trim())) {
          usersList.push(loggedInUser);
          localStorage.setItem('alaa_users', JSON.stringify(usersList));
        }
        sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(loggedInUser));
        setCurrentUser(loggedInUser);
        window.dispatchEvent(new Event('alaa-user-changed'));
        
        // Save to Firestore and await
        await saveUserToFirestore(loggedInUser);
      } catch (err) {
        console.error("Error creating/saving automatic user:", err);
      }
    } else {
      // Update existing user address details if they edited them on checkout page
      const updatedUser = {
        ...loggedInUser,
        name: fullName.trim(),
        phone: phone.trim(),
        address: detailedAddressStr,
        city: city,
        district: district,
        neighborhood: neighborhood.trim(),
        street: street.trim(),
        buildingNo: buildingNo.trim(),
        doorNo: doorNo.trim()
      };
      sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
      setCurrentUser(updatedUser);
      window.dispatchEvent(new Event('alaa-user-changed'));

      try {
        // Update in Firestore and await
        await saveUserToFirestore(updatedUser);
      } catch (err) {
        console.error("Error updating user to Firestore:", err);
      }
    }

    const orderId = `#ALAA-${Math.floor(1000 + Math.random() * 9000)}`;
    const newOrder: Order = {
      id: orderId,
      customerName: fullName.trim(),
      customerPhone: phone.trim(),
      customerEmail: loggedInUser?.email || `${phone.trim()}@alaa.com`,
      city: city,
      district: district,
      neighborhood: neighborhood.trim(),
      street: street.trim(),
      buildingNo: buildingNo.trim(),
      doorNo: doorNo.trim(),
      detailedAddress: detailedAddressStr,
      date: new Date().toISOString().split('T')[0],
      status: 'received',
      paymentStatus: status,
      items: [...cart],
      totalAmount: finalTotal,
      note: customNote || (isAr ? 'تم تأكيد الطلب بنجاح' : 'Sipariş başarıyla onaylandı'),
      invoiceId: `INV-${orderId.replace('#ALAA-', '')}`
    };

    try {
      const stored = localStorage.getItem('alaa_orders');
      const existing: Order[] = stored ? JSON.parse(stored) : [];
      const updated = [newOrder, ...existing];
      localStorage.setItem('alaa_orders', JSON.stringify(updated));
      
      // Save ID to auto open the invoice on the panel
      localStorage.setItem('alaa_auto_open_invoice', orderId);

      // Save to Firestore and await
      await saveOrderToFirestore(newOrder);
      
      // Dispatch events for real-time local sync across panels
      window.dispatchEvent(new Event('order-placed'));

      // Construct a highly detailed and beautifully structured WhatsApp message for direct order coordination
      let waMessage = '';
      if (isAr) {
        waMessage += `🔔 *طلب جديد من متجر العلاء ريكلام*\n\n`;
        waMessage += `📝 *تفاصيل العميل والطلب:*\n`;
        waMessage += `• *رقم الطلب:* ${orderId}\n`;
        waMessage += `• *الاسم:* ${fullName.trim()}\n`;
        waMessage += `• *الهاتف:* ${phone.trim()}\n`;
        waMessage += `• *العنوان:* ${detailedAddressStr}\n`;
        waMessage += `• *طريقة الدفع:* ${paymentMethod === 'bank' ? 'حوالة بنكية محلية' : paymentMethod === 'card' ? 'بطاقة الائتمان' : 'حوالة Western Union'}\n\n`;
        
        waMessage += `📦 *المنتجات المطلوبة:*\n`;
        cart.forEach((item, index) => {
          waMessage += `*${index + 1}. ${item.productName}*\n`;
          if (item.variantName) waMessage += `   - *المواصفات:* ${item.variantName}\n`;
          if (item.width && item.height) waMessage += `   - *المقاس:* ${item.width} × ${item.height} سم\n`;
          waMessage += `   - *الكمية:* ${item.quantity}\n`;
          waMessage += `   - *السعر:* ${item.price * item.quantity} TL\n`;
          if (item.fileUrl) waMessage += `   - *ملف التصميم:* ${item.fileUrl}\n`;
          if (item.note) waMessage += `   - *ملاحظة:* ${item.note}\n`;
          waMessage += `\n`;
        });
        
        waMessage += `💰 *المجموع الإجمالي:* *${finalTotal} TL*\n\n`;
        waMessage += `📱 يرجى تأكيد استلام هذا الطلب والبدء بالتصميم والتجهيز في أقرب وقت. شكراً جزيلاً!`;
      } else {
        waMessage += `🔔 *Alaa Reklam Mağazasından Yeni Sipariş*\n\n`;
        waMessage += `📝 *Müşteri ve Sipariş Detayları:*\n`;
        waMessage += `• *Sipariş Kodu:* ${orderId}\n`;
        waMessage += `• *Adı Soyadı:* ${fullName.trim()}\n`;
        waMessage += `• *Telefon:* ${phone.trim()}\n`;
        waMessage += `• *Adres:* ${detailedAddressStr}\n`;
        waMessage += `• *Ödeme Tipi:* ${paymentMethod === 'bank' ? 'Banka Havalesi' : paymentMethod === 'card' ? 'Kredi Kartı' : 'Western Union Havalesi'}\n\n`;
        
        waMessage += `📦 *Sipariş Edilen Ürünler:*\n`;
        cart.forEach((item, index) => {
          waMessage += `*${index + 1}. ${item.productName}*\n`;
          if (item.variantName) waMessage += `   - *Özellik:* ${item.variantName}\n`;
          if (item.width && item.height) waMessage += `   - *Ölçü:* ${item.width} × ${item.height} cm\n`;
          waMessage += `   - *Adet:* ${item.quantity}\n`;
          waMessage += `   - *Fiyat:* ${item.price * item.quantity} TL\n`;
          if (item.fileUrl) waMessage += `   - *Tasarım Dosyası:* ${item.fileUrl}\n`;
          if (item.note) waMessage += `   - *Not:* ${item.note}\n`;
          waMessage += `\n`;
        });
        
        waMessage += `💰 *Toplam Tutar:* *${finalTotal} TL*\n\n`;
        waMessage += `📱 Lütfen bu siparişi onaylayıp tasarım ve üretime başlayın. Teşekkürler!`;
      }

      const whatsappNum = CONTACT_INFO.whatsapp || '905300000000';
      const waUrl = `https://wa.me/${whatsappNum}?text=${encodeURIComponent(waMessage)}`;
      window.open(waUrl, '_blank');
    } catch (err) {
      console.error('Failed to save order to Firestore', err);
      setCheckoutError(isAr ? '⚠️ فشل في حفظ الطلب في قاعدة البيانات. يرجى المحاولة مجدداً.' : '⚠️ Sipariş kaydedilemedi. Lütfen tekrar deneyin.');
      setIsProcessing(false);
      return;
    }

    setIsProcessing(false);
    // Clear cart and redirect
    clearCart();
    setPage('profile');
  };

  if (cart.length === 0) {
    return (
      <div className="container mx-auto max-w-2xl py-16 px-4 text-center font-sans">
        <div className="w-20 h-20 bg-orange-50 text-orange-500 rounded-full flex items-center justify-center text-3xl mx-auto mb-6">
          <i className="fas fa-credit-card"></i>
        </div>
        <h2 className="text-xl font-bold text-slate-800 mb-2">
          {isAr ? 'لا توجد منتجات لتأكيد الدفع!' : 'Ödeme için Ürün Bulunmuyor!'}
        </h2>
        <p className="text-sm text-slate-500 mb-6 leading-relaxed max-w-md mx-auto">
          {isAr 
            ? 'بوابة الدفع والطلب الآمن تتطلب وجود منتجات في السلة أولاً. يرجى مراجعة وتأكيد سلتك وتخصيص خياراتك ومقاساتك لتتمكن من إتمام الطلب بنجاح.' 
            : 'Güvenli ödeme sayfasına erişebilmek için sepetinizde en az bir ürün bulunmalıdır. Lütfen sepetinizdeki ürünleri onaylayarak bu adıma geçiniz.'}
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center items-center">
          <button
            onClick={() => setPage('shop')}
            className="w-full sm:w-auto bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-extrabold text-xs px-6 py-3.5 rounded-xl shadow-lg transition flex items-center justify-center gap-2"
          >
            <i className="fas fa-shopping-bag"></i>
            {isAr ? 'تصفح المتجر والأقسام 🛍️' : 'Mağazayı ve Kategorileri İncele 🛍️'}
          </button>
          <button
            onClick={() => setPage('cart-page')}
            className="w-full sm:w-auto bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-6 py-3.5 rounded-xl transition flex items-center justify-center gap-2"
          >
            <i className="fas fa-shopping-cart"></i>
            {isAr ? 'عربة التسوق 🛒' : 'Alışveriş Sepetim 🛒'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-slate-50 min-h-screen py-8 px-4 font-sans text-start relative">
      {toastMsg && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-[9999] bg-slate-900/95 text-white text-xs font-black px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-2 border border-slate-700/50 backdrop-blur-md animate-fade-in">
          <i className="fas fa-check-circle text-emerald-400 text-sm animate-pulse"></i>
          <span>{toastMsg}</span>
        </div>
      )}
      <div className="container mx-auto max-w-7xl">
        
        {/* Checkout Header */}
        <div className="bg-orange-50/30 rounded-2xl border border-orange-100/60 p-5 mb-6 shadow-xs flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-start">
            <span className="w-9 h-9 bg-orange-100 text-orange-600 rounded-full flex items-center justify-center font-bold text-sm">
              🛡️
            </span>
            <div>
              <h1 className="font-extrabold text-sm md:text-base text-slate-800 flex items-center gap-2">
                {isAr ? 'معلومات التوصيل والدفع الآمن' : 'Teslimat ve Güvenli Ödeme'}
                <span className="bg-emerald-100 text-emerald-800 text-[9px] px-2 py-0.5 rounded-full font-mono font-bold uppercase tracking-wide flex items-center gap-1">
                  <span className="h-1.5 w-1.5 bg-emerald-500 rounded-full animate-ping"></span>
                  SECURED
                </span>
              </h1>
              <p className="text-[10px] text-slate-400">
                {isAr ? 'إتمام الطلب والدفع المباشر عبر الحوالة وتأكيده عبر الواتساب في خطوة واحدة' : 'Siparişi tamamlayın, havale bilgilerinizi girin ve WhatsApp üzerinden anında onaylatın.'}
              </p>
            </div>
          </div>
        </div>

        {/* Main Grid Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* LEFT: Checkout Info (Delivery Address & Credit Card Inputs) */}
          <form onSubmit={handlePaymentSubmit} className="lg:col-span-8 space-y-6">
            
            {checkoutError && (
              <div className="p-4 bg-rose-50 border border-rose-100 rounded-2xl text-rose-700 text-xs leading-relaxed font-bold shadow-xs animate-shake flex items-start gap-2.5">
                <i className="fas fa-exclamation-circle text-sm shrink-0 mt-0.5"></i>
                <div>{checkoutError}</div>
              </div>
            )}

            {/* COLLAPSIBLE CART PREVIEW CARD (Visible for quick reference) */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-md overflow-hidden">
              <button
                type="button"
                onClick={() => setShowCartSummary(!showCartSummary)}
                className="w-full p-4 bg-slate-50 hover:bg-slate-100/70 border-b flex items-center justify-between transition"
              >
                <div className="flex items-center gap-2 text-xs font-extrabold text-slate-700">
                  <i className="fas fa-shopping-basket text-orange-500"></i>
                  <span>
                    {isAr 
                      ? `المنتجات في سلة التسوق الخاصة بي (${cart.length} منتجات)` 
                      : `Alışveriş Sepetimdeki Ürünler (${cart.length} Ürün)`}
                  </span>
                  <div className="flex -space-x-1.5 overflow-hidden ml-2">
                    {cart.slice(0, 4).map((item) => (
                      <img 
                        key={item.id}
                        src={item.image} 
                        className="w-5 h-5 rounded-full border border-white object-cover shadow-xs" 
                        alt="" 
                      />
                    ))}
                  </div>
                </div>
                <span className="text-slate-400 text-xs">
                  <i className={`fas ${showCartSummary ? 'fa-chevron-up' : 'fa-chevron-down'}`}></i>
                </span>
              </button>

              {showCartSummary && (
                <div className="p-4 divide-y divide-slate-100 max-h-60 overflow-y-auto custom-scrollbar">
                  {cart?.map((item) => (
                    <div key={item.id} className="py-2.5 flex items-center justify-between text-xs gap-4">
                      <div className="flex items-center gap-3">
                        <img 
                          src={item.image} 
                          className="w-10 h-10 rounded-lg border object-cover shrink-0" 
                          alt="" 
                        />
                        <div>
                          <p className="font-extrabold text-slate-800 line-clamp-1">{item.productName}</p>
                          <p className="text-[10px] text-blue-600 mt-0.5">
                            {item.variantName} {item.width && item.height ? `(${item.width}x${item.height} cm)` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="text-end font-mono">
                        <span className="text-slate-400 mr-2">x{item.quantity}</span>
                        <span className="font-bold text-slate-800">{item.price} TL</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* SECTION 1: DELIVERY ADDRESS (عنوان التسليم) */}
            <div className="bg-white rounded-3xl border border-slate-200/80 p-5 md:p-6 shadow-md space-y-5 animate-fade-in">
              <div className="flex justify-between items-center border-b pb-3 border-slate-100">
                <h2 className="font-black text-sm md:text-base text-slate-800 flex items-center gap-2">
                  <i className="fas fa-map-marker-alt text-orange-500"></i>
                  {isAr ? 'عنوان التسليم والشحن' : 'Teslimat Adresi'}
                </h2>
                <span className="text-[10px] text-orange-500 font-bold bg-orange-50 px-2 py-0.5 rounded border border-orange-100">
                  {isAr ? 'تأكيد فوري للتوصيل' : 'Anında Gönderim'}
                </span>
              </div>

              {/* 📍 Geolocation API Smart Autofill Button */}
              <div className="bg-gradient-to-r from-blue-50 to-orange-50/50 p-4 rounded-2xl border border-blue-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-start">
                <div className="space-y-1">
                  <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <i className="fas fa-magic text-blue-600 animate-pulse"></i>
                    {isAr ? 'تحديد العنوان بلمسة واحدة:' : 'Tek Tıkla Konum Belirle:'}
                  </h4>
                  <p className="text-[10px] text-slate-500 leading-normal">
                    {isAr 
                      ? 'اضغط هنا لتحديد موقعك الجغرافي عبر GPS وتعبئة المدينة والمقاطعة والعنوان تلقائياً بدقة.' 
                      : 'GPS konum tespiti kullanarak şehir, ilçe ve detaylı adres alanlarını anında otomatik doldurun.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAutofillLocation}
                  disabled={geoLoading}
                  className="w-full sm:w-auto bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs px-4 py-2.5 rounded-xl transition-all duration-300 flex items-center justify-center gap-2 cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                >
                  {geoLoading ? (
                    <>
                      <i className="fas fa-spinner fa-spin"></i>
                      <span>{isAr ? 'جاري تحديد موقعك...' : 'Konum alınıyor...'}</span>
                    </>
                  ) : (
                    <>
                      <i className="fas fa-location-arrow"></i>
                      <span>{isAr ? 'تحديد موقعي الحالي' : 'Konumumu Bul'}</span>
                    </>
                  )}
                </button>
              </div>
              {geoError && (
                <div className="text-[11px] text-red-600 font-bold bg-red-50 p-2.5 rounded-xl border border-red-100 text-start animate-fade-in">
                  {geoError}
                </div>
              )}

              {/* Form inputs */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-700 font-extrabold mb-1.5 text-xs">
                    {isAr ? '👤 اسم المستلم الثنائي/الكامل:' : '👤 Alıcı Tam Adı:'}
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={isAr ? 'مثال: علاء الدين' : 'Örn: Alaa'}
                    className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3 outline-none focus:border-blue-600 transition"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-extrabold mb-1.5 text-xs">
                    {isAr ? '📞 رقم هاتف التواصل:' : '📞 İletişim Telefonu:'}
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={isAr ? 'مثال: 05300000000' : 'Örn: 05300000000'}
                    className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3 outline-none focus:border-blue-600 transition"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* 🏙️ City Autocomplete */}
                <div className="relative">
                  <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                    {isAr ? '🏙️ المدينة / الولاية:' : '🏙️ İl / Şehir:'}
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <i className="fas fa-city text-xs"></i>
                    </span>
                    <input
                      type="text"
                      required
                      value={citySearch}
                      onFocus={() => setCityDropdownOpen(true)}
                      onBlur={() => setTimeout(() => setCityDropdownOpen(false), 250)}
                      onChange={(e) => {
                        setCitySearch(e.target.value);
                        setCity(e.target.value);
                        setCityDropdownOpen(true);
                      }}
                      placeholder={isAr ? '🔍 ابدأ بكتابة المدينة (مثلاً: إسطنبول)' : '🔍 Şehir yazın (Örn: İstanbul)'}
                      className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 pl-10 pr-3 p-3.5 outline-none focus:border-blue-600 transition"
                    />
                  </div>
                  
                  {cityDropdownOpen && (
                    <div className="absolute z-50 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white rounded-xl border border-slate-200/95 shadow-xl text-start divide-y divide-slate-50">
                      {filteredCities.length > 0 ? (
                        filteredCities.map(c => (
                          <button
                            key={c.tr}
                            type="button"
                            onMouseDown={() => handleSelectCity(c)}
                            className="w-full text-start px-4 py-3 hover:bg-blue-50 text-xs transition flex justify-between items-center text-slate-700"
                          >
                            <span className="font-bold text-slate-800">
                              {isAr ? c.ar : c.tr}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              {isAr ? c.tr : c.ar}
                            </span>
                          </button>
                        ))
                      ) : (
                        <div className="px-4 py-3 text-[11px] text-slate-400 italic">
                          {isAr ? '⚠️ لا توجد مدينة مطابقة' : '⚠️ Eşleşen şehir bulunamadı'}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 📍 District Autocomplete */}
                <div className="relative">
                  <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                    {isAr ? '📍 المنطقة / المقاطعة:' : '📍 İlçe / Semt:'}
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                      <i className="fas fa-map text-xs"></i>
                    </span>
                    <input
                      type="text"
                      required
                      value={districtSearch}
                      onFocus={() => setDistrictDropdownOpen(true)}
                      onBlur={() => setTimeout(() => setDistrictDropdownOpen(false), 250)}
                      onChange={(e) => {
                        setDistrictSearch(e.target.value);
                        setDistrict(e.target.value);
                        setDistrictDropdownOpen(true);
                      }}
                      placeholder={isAr ? '🔍 ابدأ بكتابة اسم المنطقة...' : '🔍 İlçe adı yazın...'}
                      className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 pl-10 pr-3 p-3.5 outline-none focus:border-blue-600 transition"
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
                                {isAr ? dist.ar : dist.tr}
                              </span>
                              <span className="text-[10px] text-slate-400 font-mono">
                                {isAr ? dist.tr : dist.ar}
                              </span>
                            </button>
                          ))
                        ) : (
                          <div className="px-4 py-3 text-[11px] text-slate-400 italic">
                            {isAr ? '⚠️ لا توجد مقاطعة مطابقة' : '⚠️ Eşleşen ilçe bulunamadı'}
                          </div>
                        )
                      ) : (
                        <div className="px-4 py-3 text-[11px] text-amber-600 bg-amber-50/50 font-bold">
                          {isAr ? '⚠️ يرجى كتابة أو اختيار المدينة أولاً' : '⚠️ Lütfen önce şehir seçin veya yazın'}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                    {isAr ? '🏡 الحي / المحلة:' : '🏡 Mahalle:'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={isAr ? 'مثال: محلة مجيدية كوي' : 'Örn: Mecidiyeköy Mah.'}
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3 outline-none focus:border-blue-600 transition"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                    {isAr ? '🛣️ الشارع / الزقاق:' : '🛣️ Sokak / Cadde:'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={isAr ? 'مثال: شارع بويوك ديري' : 'Örn: Büyükdere Cad.'}
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3 outline-none focus:border-blue-600 transition"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                    {isAr ? '🏢 رقم البناء / العمارة:' : '🏢 Bina No:'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={isAr ? 'مثال: 15' : 'Örn: 15'}
                    value={buildingNo}
                    onChange={(e) => setBuildingNo(e.target.value)}
                    className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3 outline-none focus:border-blue-600 transition"
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1.5 text-xs">
                    {isAr ? '🚪 رقم الباب / الشقة:' : '🚪 Daire No:'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={isAr ? 'مثال: 4' : 'Örn: 4'}
                    value={doorNo}
                    onChange={(e) => setDoorNo(e.target.value)}
                    className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3 outline-none focus:border-blue-600 transition"
                  />
                </div>
              </div>

              {/* Same billing address checkbox */}
              <label className="flex items-center gap-2 cursor-pointer pt-1 text-slate-600 text-xs">
                <input
                  type="checkbox"
                  checked={sameInvoice}
                  onChange={(e) => setSameInvoice(e.target.checked)}
                  className="h-4 w-4 text-orange-500 border-slate-300 rounded focus:ring-orange-500 focus:ring-opacity-25"
                />
                <span className="font-bold">
                  {isAr ? 'أرسل فاتورتي المالية إلى نفس العنوان' : 'Faturamı aynı adrese gönder'}
                </span>
              </label>
            </div>

            {/* SECTION 2: PAYMENT METHOD (خيارات الدفع) */}
            <div className="bg-white rounded-3xl border border-slate-200/80 p-5 md:p-6 shadow-md space-y-6 animate-fade-in">
              <div className="border-b pb-3 border-slate-100">
                <h2 className="font-black text-sm md:text-base text-slate-800 flex items-center gap-2">
                  <i className="fas fa-university text-orange-500"></i>
                  {isAr ? 'طريقة الدفع المتاحة: حوالة مالية محلية' : 'Geçerli Ödeme Yöntemi: Yerel Banka Havalesi'}
                </h2>
                <p className="text-[11px] text-slate-400 mt-1">
                  {isAr 
                    ? 'يقتصر الدفع على الحوالة المالية لتسهيل معالجة الطلبات بالتنسيق المباشر والسريع مع فريق الدعم عبر الواتساب.' 
                    : 'Destek ekibimizle WhatsApp üzerinden doğrudan ve hızlı koordinasyonu kolaylaştırmak için ödemeler yalnızca banka havalesi ile yapılmaktadır.'}
                </p>
              </div>

              {/* TAB 2: LOCAL TURKISH BANK TRANSFER (Unconditional Display) */}
              {paymentMethod === 'bank' && (
                <div className="space-y-5 animate-fade-in text-start">
                  {/* Select Bank */}
                  <div className="space-y-2">
                    <span className="text-xs font-extrabold text-slate-700 block">
                      {isAr ? '🏦 اختر البنك التركي المحول إليه:' : '🏦 Havale Yapılacak Bankayı Seçin:'}
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <button
                        type="button"
                        onClick={() => setSelectedBank('ziraat')}
                        className={`p-3 rounded-2xl border text-center transition flex flex-col items-center justify-center gap-1.5 ${selectedBank === 'ziraat' ? 'border-orange-500 bg-orange-50/10' : 'border-slate-200 hover:bg-slate-50'}`}
                      >
                        <span className="text-red-600 font-extrabold text-xs">Ziraat Bankası</span>
                        <span className="text-[10px] text-slate-500 font-mono">Ziraat Katılım</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedBank('vakif')}
                        className={`p-3 rounded-2xl border text-center transition flex flex-col items-center justify-center gap-1.5 ${selectedBank === 'vakif' ? 'border-orange-500 bg-orange-50/10' : 'border-slate-200 hover:bg-slate-50'}`}
                      >
                        <span className="text-amber-500 font-extrabold text-xs">VakıfBank</span>
                        <span className="text-[10px] text-slate-500 font-mono">Vakıf Katılım</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedBank('qnb')}
                        className={`p-3 rounded-2xl border text-center transition flex flex-col items-center justify-center gap-1.5 ${selectedBank === 'qnb' ? 'border-orange-500 bg-orange-50/10' : 'border-slate-200 hover:bg-slate-50'}`}
                      >
                        <span className="text-blue-600 font-extrabold text-xs">QNB Finansbank</span>
                        <span className="text-[10px] text-slate-500 font-mono">Enpara</span>
                      </button>
                    </div>
                  </div>

                  {/* Bank Account Info Card */}
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 md:p-5 space-y-4">
                    <div className="flex justify-between items-center border-b pb-2.5 border-slate-200">
                      <span className="text-xs font-extrabold text-slate-700">
                        {isAr ? '📋 تفاصيل الحساب البنكي:' : '📋 Banka Hesap Bilgileri:'}
                      </span>
                      <span className="text-[10px] font-bold text-orange-600 uppercase font-mono tracking-wide bg-orange-100/50 px-2 py-0.5 rounded border border-orange-200">
                        {selectedBank.toUpperCase()}
                      </span>
                    </div>

                    <div className="space-y-3 text-xs leading-relaxed">
                      {/* Holder Name */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 bg-white p-2.5 rounded-xl border border-slate-100">
                        <span className="text-slate-400 text-[11px] font-medium">{isAr ? 'اسم صاحب الحساب:' : 'Hesap Sahibi:'}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-slate-800 text-[11px] md:text-xs">Alaa Reklam San. Tic. Ltd. Şti.</span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText("Alaa Reklam San. Tic. Ltd. Şti.");
                              setToastMsg(isAr ? "✅ تم نسخ اسم صاحب الحساب!" : "✅ Alıcı adı kopyalandı!");
                            }}
                            className="text-blue-600 hover:text-blue-800 p-1"
                            title={isAr ? "نسخ" : "Kopyala"}
                          >
                            <i className="far fa-copy text-xs"></i>
                          </button>
                        </div>
                      </div>

                      {/* IBAN */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 bg-white p-2.5 rounded-xl border border-slate-100">
                        <span className="text-slate-400 text-[11px] font-medium">IBAN:</span>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-800 font-mono text-xs select-all">
                            {selectedBank === 'ziraat' && "TR92 0001 0009 0123 4567 8901 22"}
                            {selectedBank === 'vakif' && "TR85 0001 5001 2003 4005 6007 88"}
                            {selectedBank === 'qnb' && "TR41 0004 6000 8000 1234 5678 99"}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const ibans: Record<string, string> = {
                                ziraat: "TR92 0001 0009 0123 4567 8901 22",
                                vakif: "TR85 0001 5001 2003 4005 6007 88",
                                qnb: "TR41 0004 6000 8000 1234 5678 99"
                              };
                              navigator.clipboard.writeText(ibans[selectedBank] || "");
                              setToastMsg(isAr ? "✅ تم نسخ رقم الـ IBAN!" : "✅ IBAN kopyalandı!");
                            }}
                            className="text-blue-600 hover:text-blue-800 p-1"
                            title={isAr ? "نسخ" : "Kopyala"}
                          >
                            <i className="far fa-copy text-xs"></i>
                          </button>
                        </div>
                      </div>

                      {/* Required description */}
                      <div className="bg-orange-50 border border-orange-200/50 p-3 rounded-xl text-orange-800 text-[11px] font-medium">
                        💡 {isAr 
                          ? 'هام جداً: يرجى كتابة اسم المستلم في وصف الحوالة (Açıklama) لسرعة تدقيق ومطابقة طلبك تلقائياً.' 
                          : 'Önemli: Havale açıklamasına mutlaka alıcı ismini yazınız.'}
                      </div>
                    </div>
                  </div>

                  {/* Verification Inputs (Moved BEFORE WhatsApp button) */}
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-slate-700 font-extrabold mb-1.5 text-xs">
                          {isAr ? '👤 اسم مرسل الحوالة الكامل:' : '👤 Gönderen Kişi Adı Soyadı:'}
                        </label>
                        <input
                          type="text"
                          value={bankSenderName}
                          onChange={(e) => setBankSenderName(e.target.value)}
                          placeholder={isAr ? 'اكتب اسمك كما يظهر في الحساب المحول منه' : 'Banka hesabındaki tam adınız'}
                          className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3 outline-none focus:border-blue-600 transition"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-700 font-extrabold mb-1.5 text-xs">
                          {isAr ? '🔢 رقم المعاملة أو مرجع التحويل (اختياري):' : '🔢 Dekont Referans No (İsteğe Bağlı):'}
                        </label>
                        <input
                          type="text"
                          value={bankTrNo}
                          onChange={(e) => setBankTrNo(e.target.value)}
                          placeholder="مثال: FT821903"
                          className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border border-slate-200 p-3 outline-none focus:border-blue-600 transition"
                        />
                      </div>
                    </div>

                    {/* Drag and Drop File Upload for Bank Receipt */}
                    <div className="space-y-2">
                      <span className="text-xs font-extrabold text-slate-700 block">
                        {isAr ? '📄 رفع إيصال الدفع أو التحويل (اختياري لتسريع المطابقة):' : '📄 Ödeme Dekontu Yükle (İsteğe Bağlı):'}
                      </span>
                      
                      <div
                        onDragOver={(e) => { e.preventDefault(); setIsDragOverBank(true); }}
                        onDragLeave={() => setIsDragOverBank(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setIsDragOverBank(false);
                          const files = e.dataTransfer.files;
                          if (files && files.length > 0) {
                            handleFileDropSimulated(files[0], 'bank');
                          }
                        }}
                        className={`border-2 border-dashed rounded-2xl p-6 text-center transition cursor-pointer flex flex-col items-center justify-center gap-2 ${isDragOverBank ? 'border-orange-500 bg-orange-50/10' : 'border-slate-200 bg-slate-50/20 hover:bg-slate-50'}`}
                        onClick={() => {
                          const input = document.getElementById('bank_receipt_file') as HTMLInputElement;
                          if (input) input.click();
                        }}
                      >
                        <input
                          id="bank_receipt_file"
                          type="file"
                          accept="image/*,application/pdf"
                          className="hidden"
                          onChange={(e) => {
                            const files = e.target.files;
                            if (files && files.length > 0) {
                              handleFileDropSimulated(files[0], 'bank');
                            }
                          }}
                        />
                        {bankReceiptPreview ? (
                          <div className="flex flex-col items-center gap-2">
                            <span className="text-3xl">✅</span>
                            <p className="text-xs font-bold text-slate-800">{bankReceiptName}</p>
                            <p className="text-[10px] text-emerald-600 font-bold bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-100">
                              {isAr ? 'تم رفع الإيصال بنجاح' : 'Dekont başarıyla yüklendi'}
                            </p>
                            {bankReceiptName.match(/\.(jpeg|jpg|gif|png)$/i) && (
                              <img src={bankReceiptPreview} className="w-16 h-16 rounded object-cover border mt-1" alt="Receipt preview" />
                            )}
                          </div>
                        ) : (
                          <>
                            <i className="fas fa-cloud-upload-alt text-2xl text-slate-400"></i>
                            <div className="text-xs">
                              <p className="font-extrabold text-slate-700">
                                {isAr ? 'قم بسحب وإفلات ملف الإيصال هنا أو انقر للتصفح' : 'Dekont dosyasını sürükleyip bırakın veya seçin'}
                              </p>
                              <p className="text-[10px] text-slate-400 mt-1">
                                {isAr ? 'الخامات المدعومة: PNG, JPG, PDF (بحد أقصى 10 ميغابايت)' : 'Desteklenen formatlar: PNG, JPG, PDF (Maks 10MB)'}
                              </p>
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Direct WhatsApp Confirmation Button (Placed AFTER receipt upload, and with delivery data completion validation) */}
                    <div className="pt-2">
                      <a
                        href={`https://wa.me/${CONTACT_INFO.whatsapp || '905300000000'}?text=${encodeURIComponent(isAr ? 'مرحباً، قمت بإرسال الحوالة البنكية لطلبي وأود تأكيد الدفع وإرسال صورة إيصال التحويل 📄' : 'Merhaba, banka havalesi ödememi yaptım. Dekontu gönderip onaylatmak istiyorum 📄')}`}
                        target="_blank"
                        rel="noreferrer"
                        onClick={handleWhatsAppClick}
                        className={`w-full text-white font-black py-3.5 rounded-xl text-center flex items-center justify-center gap-2 transition text-xs shadow-sm hover:shadow-md cursor-pointer mt-2 ${isAddressComplete() ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-slate-400 hover:bg-slate-500'}`}
                      >
                        <i className="fab fa-whatsapp text-sm animate-pulse"></i>
                        <span>{isAr ? 'تأكيد الدفع عبر الواتساب فوراً 📱' : 'Ödemeyi WhatsApp\'tan Onayla 📱'}</span>
                      </a>
                    </div>
                  </div>
                  </div>
              )}

              {/* Bank Transfer is the only active payment method */}

              {/* Step 3 Back & Submit Buttons inside Card */}
              <div className="flex justify-between pt-4 gap-3 border-t border-slate-100 mt-6">
                <button
                  type="button"
                  onClick={() => setPage('cart-page')}
                  className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-5 py-3 rounded-xl transition flex items-center gap-1.5"
                >
                  <i className="fas fa-chevron-right text-[10px]"></i>
                  {isAr ? 'رجوع للسلة 🛒' : 'Sepete Dön 🛒'}
                </button>
                <button
                  type="submit"
                  className="bg-orange-500 hover:bg-orange-600 text-white font-extrabold text-xs px-6 py-3 rounded-xl shadow-md transition flex items-center gap-2"
                >
                  <i className="fas fa-lock text-[10px]"></i>
                  <span>{isAr ? 'تأكيد الطلب والدفع الآمن 🛡️' : 'Siparişi Tamamla 🛡️'}</span>
                </button>
              </div>
            </div>

          </form>

          {/* RIGHT: STICKY ORDER SUMMARY (ملخص الطلب) */}
          <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-24">
            
            {/* STICKY CARD */}
            <div className="bg-slate-50/80 rounded-3xl border border-slate-200/60 p-5 shadow-lg space-y-4">
              <h3 className="font-black text-slate-800 text-sm md:text-base border-b pb-3 flex items-center gap-1.5">
                <i className="fas fa-file-invoice text-orange-500"></i>
                {isAr ? 'ملخص الطلب والرسوم' : 'Sipariş Özeti'}
              </h3>

              {/* Price Details */}
              <div className="space-y-3.5 text-xs text-slate-600 border-b pb-4 border-slate-100">
                <div className="flex justify-between items-center">
                  <span>{isAr ? 'المجموع الفرعي للمواد:' : 'Ürünlerin Toplamı:'}</span>
                  <span className="font-mono font-bold text-slate-800">{rawSubtotal} TL</span>
                </div>
                <div className="flex justify-between items-center">
                  <span>{isAr ? 'مبلغ الشحن والتوصيل:' : 'Kargo Toplamı:'}</span>
                  <span className="font-mono text-slate-400 line-through">{deliveryFee} TL</span>
                </div>
                <div className="flex justify-between items-center text-emerald-600">
                  <span>{isAr ? 'حملة الشحن المجاني:' : 'Bedava Kargo Kampanyası:'}</span>
                  <span className="font-mono font-bold">{deliveryDiscount} TL</span>
                </div>

                {appliedCoupon && (
                  <div className="flex justify-between items-center text-orange-600 font-bold">
                    <span className="flex items-center gap-1">
                      🏷️ {isAr ? `كود خصم (${appliedCoupon}):` : `Kupon İndirimi (${appliedCoupon}):`}
                    </span>
                    <span className="font-mono">-{discountValue} TL</span>
                  </div>
                )}
              </div>

              {/* Total Row */}
              <div className="flex justify-between items-center text-base font-black text-slate-900 pt-1">
                <span>{isAr ? 'الإجمالي النهائي:' : 'Ödenecek Toplam:'}</span>
                <span className="text-lg text-orange-500 font-extrabold font-mono">{finalTotal} TL</span>
              </div>

              {/* Coupon input (Trendyol Style) */}
              <div className="pt-2">
                {appliedCoupon ? (
                  <div className="bg-orange-50 border border-orange-200 rounded-xl p-3 flex justify-between items-center">
                    <div>
                      <p className="text-[10px] text-slate-400 uppercase font-mono">{isAr ? 'كوبون مفعل' : 'KUPON AKTİF'}</p>
                      <p className="text-xs font-black text-slate-800">{appliedCoupon}</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="text-red-500 hover:text-red-700 font-bold text-xs"
                    >
                      {isAr ? 'إلغاء ❌' : 'İptal Et ❌'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <span className="text-xs font-bold text-slate-700 block">{isAr ? '🏷️ أدخل رمز كوبون الخصم:' : '🏷️ İndirim Kuponu Gir:'}</span>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value)}
                        placeholder="Örn: ALAA2026, WELCOME10"
                        className="flex-1 bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs outline-none focus:border-orange-500 font-mono tracking-wider"
                      />
                      <button
                        type="button"
                        onClick={handleApplyCoupon}
                        className="bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs px-4 rounded-xl transition shrink-0"
                      >
                        {isAr ? 'تطبيق' : 'Uygula'}
                      </button>
                    </div>
                    {couponError && <p className="text-[10px] text-red-500 font-bold">{couponError}</p>}
                  </div>
                )}
              </div>

              {/* Simulated Delivery Speed Indicator */}
              <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-3 flex gap-2.5 items-center text-emerald-800 text-[11px] leading-snug">
                <span className="text-lg">📦</span>
                <div>
                  <p className="font-bold">{isAr ? 'تسليم سريع ومضمون!' : 'Hızlı ve Güvenli Teslimat!'}</p>
                  <p className="text-slate-500 text-[10px]">
                    {isAr ? 'اطلب خلال ساعتين لتجهيز طلبك ومباشرة التصميم غداً صباحاً.' : '2 saat içinde sipariş verin, tasarımınız yarın sabah başlasın.'}
                  </p>
                </div>
              </div>

              {/* Submit Pay Button */}
              <button
                type="button"
                onClick={() => {
                  const form = document.querySelector('form');
                  if (form) {
                    form.requestSubmit();
                  }
                }}
                disabled={isProcessing}
                className="w-full bg-orange-500 hover:bg-orange-600 active:bg-orange-700 disabled:opacity-50 text-white font-black py-4 px-6 rounded-2xl flex items-center justify-center gap-2.5 shadow-lg shadow-orange-600/10 hover:scale-[1.01] transform duration-150 text-sm"
              >
                <i className="fas fa-lock text-base"></i>
                <span>
                  {isProcessing 
                    ? (isAr ? 'جاري معالجة الطلب...' : 'Sipariş İşleniyor...')
                    : (isAr ? 'تأكيد الطلب والدفع الآمن 🛡️' : 'Confirm Order & Secure Payment 🛡️')}
                </span>
              </button>

              {/* Agreement checkbox (Trendyol Style) */}
              <div className="flex gap-2 text-[10px] text-slate-400 leading-normal select-none">
                <input
                  type="checkbox"
                  required
                  defaultChecked
                  className="h-3.5 w-3.5 mt-0.5 text-orange-500 border-slate-300 rounded focus:ring-orange-500 focus:ring-opacity-25"
                />
                <span className="font-medium text-slate-500">
                  {isAr ? (
                    <>
                      لقد قرأت وأوافق على <span className="underline cursor-pointer hover:text-slate-700">الشروط والأحكام العامة</span>، و<span className="underline cursor-pointer hover:text-slate-700">اتفاقية البيع عن بعد لمطبوعات علاء ريكلام</span>.
                    </>
                  ) : (
                    <>
                      <span className="underline cursor-pointer hover:text-slate-700">Ön Bilgilendirme Koşullarını</span> ve <span className="underline cursor-pointer hover:text-slate-700">Mesafeli Satış Sözleşmesini</span> okudum, onaylıyorum.
                    </>
                  )}
                </span>
              </div>
            </div>

            {/* Back button */}
            <button
              type="button"
              onClick={() => setPage('shop')}
              className="w-full text-center text-xs font-bold text-slate-500 hover:text-slate-700 transition"
            >
              {isAr ? '← العودة ومتابعة التسوق' : '← Alışverişe Devam Et'}
            </button>
          </div>

        </div>

      </div>

      {/* 3D SECURE OTP SIMULATOR MODAL (Trendyol style verified check) */}
      {showOtpModal && (
        <div className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-sm w-full overflow-hidden animate-scale-up text-center">
            
            {/* Header */}
            <div className="bg-blue-900 text-white p-5">
              <div className="flex justify-center mb-2">
                <span className="bg-white/15 h-12 w-12 rounded-full flex items-center justify-center text-2xl">
                  🔒
                </span>
              </div>
              <h4 className="font-black text-sm uppercase tracking-wide">
                {isAr ? 'نظام الدفع الآمن - 3D Secure' : '3D Secure Güvenli Ödeme'}
              </h4>
              <p className="text-[10px] text-blue-200 mt-1">
                {isAr ? 'التحقق الثنائي لبطاقات فيزا وماستركارد' : 'Visa & Mastercard Güvenlik Doğrulaması'}
              </p>
            </div>

            {/* Content Form */}
            <form onSubmit={handleVerifyOtp} className="p-6 space-y-4">
              <p className="text-xs text-slate-500 leading-relaxed">
                {isAr 
                  ? `لقد أرسلنا رمز تأكيد (OTP) عبر رسالة نصية SMS إلى رقم الهاتف المرتبط ببطاقتك.` 
                  : `Kartınıza kayıtlı cep telefonu numaranıza tek kullanımlık şifre gönderilmiştir.`}
              </p>

              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100 text-slate-600 text-[11px] flex justify-between font-mono font-bold">
                <span>{isAr ? 'التاجر:' : 'Üye İşyeri:'}</span>
                <span className="text-blue-900">Alaa Reklam Inc.</span>
              </div>
              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100 text-slate-600 text-[11px] flex justify-between font-mono font-bold">
                <span>{isAr ? 'المبلغ:' : 'Tutar:'}</span>
                <span className="text-orange-600">{finalTotal} TL</span>
              </div>

              <div>
                <label className="block text-slate-700 font-extrabold mb-1.5 text-xs">
                  {isAr ? 'أدخل رمز التحقق (OTP) المكون من 4 أرقام:' : 'Tek Kullanımlık Şifre (OTP):'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={4}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="Örn: 1234"
                  className="w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-base rounded-xl border-2 border-slate-200 p-3.5 outline-none focus:border-blue-600 text-center font-mono font-black tracking-widest transition"
                />
                <span className="text-[10px] text-slate-400 mt-1.5 block">
                  {isAr ? '💡 يمكنك إدخال أي 4 أرقام لتأكيد المحاكاة بنجاح' : '💡 Simülasyonu onaylamak için herhangi bir 4 rakam girebilirsiniz'}
                </span>
              </div>

              {otpError && <p className="text-xs text-red-500 font-bold">{otpError}</p>}

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowOtpModal(false)}
                  className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs py-3 rounded-xl transition"
                >
                  {isAr ? 'إلغاء' : 'İptal'}
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs py-3 rounded-xl transition shadow-md shadow-emerald-900/10"
                >
                  {isAr ? 'تأكيد الدفع والطلب ✅' : 'Kodu Onayla ✅'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LOADER SPINNER OVERLAY FOR SIMULATION */}
      {isProcessing && (
        <div className="fixed inset-0 z-[10000] bg-slate-900/40 backdrop-blur-xs flex items-center justify-center">
          <div className="bg-white rounded-2xl p-6 shadow-2xl flex flex-col items-center gap-3 border border-slate-100">
            <div className="w-10 h-10 border-4 border-orange-500 border-t-transparent rounded-full animate-spin"></div>
            <p className="text-xs font-bold text-slate-700">
              {isAr ? 'جاري التحقق من بيانات بطاقة الدفع آمنة...' : 'Ödeme verileri güvenli olarak doğrulanıyor...'}
            </p>
          </div>
        </div>
      )}

    </div>
  );
});
