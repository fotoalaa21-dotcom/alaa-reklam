import React, { useState, useEffect } from 'react';
import { Lang, CartItem, Order, User, PaymentStatus, Coupon, BankAccountConfig, TokenizedPaymentMethod } from '../types';
import { saveUserToFirestore, getCouponByCode, getCouponsFromFirestore, generateUniqueOrderId } from '../firebaseService';
import { useSiteConfig } from '../SiteConfigContext';
import { getEnabledValidBankAccounts, formatTurkishIban, isWesternUnionReady } from '../utils/paymentSecurity';
import { triggerNewOrderAlerts } from '../utils/adminAlerts';
import { CONTACT_INFO, PRODUCTS_DB } from '../constants';
import { useCurrency } from '../CurrencyContext';
import {
  recalculateOrderSecurity,
  calculateSecureCouponDiscount
} from '../utils/priceSecurity';
import { 
  calculateCommercialShipping, 
  calculateBusinessDeliveryDate, 
  useCommercialSettings,
  getDesignServiceFeeInfo,
  isArabDestination
} from '../utils/commercialLogic';
import { auth } from '../firebase';
import { uploadToCloudinary } from '../utils/cloudinary';
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  MAX_ATTACHMENT_MB,
  validateClientAttachmentFile,
  validateCheckoutPhone,
  validateCheckoutAddress,
} from '../utils/uploadAndCheckoutValidation';
import { ALL_COUNTRIES, getCountryByPhoneOrCode, TURKEY_CITIES, CityData, DistrictData, NeighborhoodData, getCountryDisplayName, getCityDisplayName, getDistrictDisplayName, matchLocationHierarchy, buildGoogleFormattedAddress } from '../locations_data';
import { getNeighborhoodsForDistrict, matchNeighborhood, getNeighborhoodDisplayName } from '../neighborhoods_data';
import { InternationalPhoneInput } from './InternationalPhoneInput';
import { parseTurkishAddressString, syncAddressToDOMInputs } from '../utils/smartAddressParser';
import { reverseGeocodeCoordinates } from '../utils/accurateGeocoding';
import UnifiedAddressForm, { UnifiedAddressData } from './UnifiedAddressForm';
import ShippingDeliveryEstimateBox from './ShippingDeliveryEstimateBox';
import { AnimatedOrbitalLoader } from './ui/MicroIcons';
import { getSafeImageSrc } from '../utils/productImageHelper';
import { sanitizeErrorMessage } from '../utils/errorSanitizer';
import { triggerActionPopup } from '../utils/actionPopup';
import { extractSafePaymentIframeUrl, isTrustedPaymentUrl } from '../utils/escapeHtml';

interface CheckoutProps {
  lang: Lang;
  cart: CartItem[];
  clearCart: () => void;
  setPage: (p: string) => void;
  currentUser: User | null;
  setCurrentUser: (u: User | null) => void;
  setCart?: React.Dispatch<React.SetStateAction<CartItem[]>>;
}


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
  const { currency, formatPrice, usdToTry, eurToTry, tryToSyp } = useCurrency();

  // 💎 Master Commercial Settings Dynamic Sync (Admin Controlled in Firestore)
  const { settings: commercialSettings } = useCommercialSettings();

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
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [street, setStreet] = useState('');
  const [buildingNo, setBuildingNo] = useState('');
  const [doorNo, setDoorNo] = useState('');
  const [sameInvoice, setSameInvoice] = useState(true);
  const [addressType, setAddressType] = useState<'home' | 'office'>('home');

  // Address search/dropdown state
  const [citySearch, setCitySearch] = useState('');
  const [districtSearch, setDistrictSearch] = useState('');
  const [neighborhoodSearch, setNeighborhoodSearch] = useState('');
  const [cityDropdownOpen, setCityDropdownOpen] = useState(false);
  const [districtDropdownOpen, setDistrictDropdownOpen] = useState(false);
  const [neighborhoodDropdownOpen, setNeighborhoodDropdownOpen] = useState(false);

  const [geoLoading, setGeoLoading] = useState(false);
  const [geoError, setGeoError] = useState("");
  const [toastMsg, setToastMsg] = useState("");

  useEffect(() => {
    const syncUser = () => {
      let u = currentUser;
      if (!u) {
        try {
          const stored = localStorage.getItem('alaa_logged_in_user') || sessionStorage.getItem('alaa_logged_in_user');
          if (stored) u = JSON.parse(stored);
        } catch (_) {}
      }
      if (u) {
        if (u.name || u.displayName) {
          const full = (u.name || u.displayName || '').trim();
          setFullName(full);
        }
        if (u.phone) setPhone(u.phone);
        if (u.city) setCity(u.city);
        if (u.district) setDistrict(u.district);
        if (u.neighborhood) setNeighborhood(u.neighborhood);
        if (u.street) setStreet(u.street);
        if (u.buildingNo) setBuildingNo(u.buildingNo);
        if (u.doorNo) setDoorNo(u.doorNo);
        if (u.address) setAddress(u.address);
      }
    };

    syncUser();

    window.addEventListener('alaa-user-changed', syncUser);
    window.addEventListener('storage', syncUser);
    return () => {
      window.removeEventListener('alaa-user-changed', syncUser);
      window.removeEventListener('storage', syncUser);
    };
  }, [currentUser]);

  useEffect(() => {
    if (fullName && !bankSenderName) {
      setBankSenderName(fullName);
    }
  }, [fullName]);

  useEffect(() => {
    if (toastMsg) {
      const timer = setTimeout(() => setToastMsg(""), 4000);
      return () => clearTimeout(timer);
    }
  }, [toastMsg]);

  const isAddressComplete = () => {
    return (
      fullName.trim() !== '' &&
      phone.trim() !== '' &&
      city.trim() !== '' &&
      district.trim() !== ''
    );
  };

  const handleWhatsAppClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!isAddressComplete()) {
      e.preventDefault();
      setToastMsg(isAr 
        ? '⚠️ عذراً! يجب تعبئة كافة بيانات التوصيل والعنوان أولاً في الأعلى (الاسم، الهاتف، الولاية، المقاطعة...) لتتمكن من إرسال وتأكيد الطلب بنجاح!' 
        : '⚠️ Lütfen önce yukarıdaki tüm teslimat ve adres bilgilerini (Ad Soyad, Telefon, İl, İlçe...) eksiksiz doldurun!');
    }
  };

  const handleAutofillLocation = () => {
    if (!navigator.geolocation) {
      setGeoError(isAr ? "⚠️ متصفحك لا يدعم تحديد الموقع الجغرافي." : "⚠️ Tarayıcınız konum tespitini desteklemiyor.");
      return;
    }

    setGeoLoading(true);
    setGeoError("");

    const GOOGLE_MAPS_KEY =
      (typeof process !== 'undefined' && (process.env.GOOGLE_MAPS_PLATFORM_KEY || process.env.GOOGLE_MAPS_PLATFORM_API_KEY)) ||
      import.meta.env.VITE_GOOGLE_MAPS_PLATFORM_API_KEY ||
      import.meta.env.VITE_GOOGLE_MAPS_PLATFORM_KEY ||
      '';

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        try {
          // 🚀 1. Call High-Precision Reverse Geocoding with Google Maps Server & Cadastral Street Number support
          const res = await reverseGeocodeCoordinates(latitude, longitude);
          if (res && res.success && res.formattedAddress) {
            if (res.city) {
              setCity(res.city);
              setCitySearch(res.city);
            }
            if (res.district) {
              setDistrict(res.district);
              setDistrictSearch(res.district);
            }
            if (res.neighborhood) {
              const cleanN = res.neighborhood.toLowerCase().includes('mah') 
                ? res.neighborhood 
                : `${res.neighborhood} Mah.`;
              setNeighborhood(cleanN);
              setNeighborhoodSearch(cleanN);
            }
            if (res.street || res.streetWithNo) {
              setStreet(res.streetWithNo || res.street);
            }
            if (res.streetNumber) {
              setBuildingNo(res.streetNumber);
            }
            setAddress(res.formattedAddress);

            // Sync with DOM inputs
            const parsed = parseTurkishAddressString(res.formattedAddress);
            syncAddressToDOMInputs({
              ...parsed,
              street: res.streetWithNo || res.street || parsed.street,
              buildingNo: res.streetNumber || parsed.buildingNo
            });

            setGeoLoading(false);
            return;
          }
        } catch (fastErr) {
          console.warn("High-precision geocoding server attempt in Checkout failed:", fastErr);
        }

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
                let detectedCountryCode = '';
                let detectedCity = '';
                let detectedDistrict = '';
                let detectedNeighborhood = '';
                let detectedStreet = '';
                let detectedBuildingNo = '';
                let detectedPostalCode = '';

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

                // Match with Country and Location Hierarchy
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
                  setCity(matched.cityObj.tr);
                  const cityDisp = getCityDisplayName(matched.cityObj, matched.countryCode, lang);
                  setCitySearch(cityDisp);
                } else if (matched.city) {
                  setCity(matched.city);
                  setCitySearch(matched.city);
                }

                let finalNeighborhood = '';
                if (matched.districtObj) {
                  setDistrict(matched.districtObj.tr);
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
                    setNeighborhood(matchedNeigh.tr);
                    setNeighborhoodSearch(getNeighborhoodDisplayName(matchedNeigh, matched.countryCode, lang));
                  } else if (matched.rawNeighborhood || detectedNeighborhood) {
                    const rawN = (matched.rawNeighborhood || detectedNeighborhood).trim();
                    finalNeighborhood = rawN.toLowerCase().includes('mah') ? rawN : `${rawN} Mah.`;
                    setNeighborhood(finalNeighborhood);
                    setNeighborhoodSearch(finalNeighborhood);
                  }
                } else if (matched.district) {
                  setDistrict(matched.district);
                  setDistrictSearch(matched.district);
                  if (matched.rawNeighborhood || detectedNeighborhood) {
                    const rawN = (matched.rawNeighborhood || detectedNeighborhood).trim();
                    finalNeighborhood = rawN.toLowerCase().includes('mah') ? rawN : `${rawN} Mah.`;
                    setNeighborhood(finalNeighborhood);
                    setNeighborhoodSearch(finalNeighborhood);
                  }
                }

                if (detectedStreet) setStreet(detectedStreet);
                if (detectedBuildingNo) setBuildingNo(detectedBuildingNo);

                const finalAddress = buildGoogleFormattedAddress({
                  neighborhood: finalNeighborhood || matched.rawNeighborhood || detectedNeighborhood,
                  street: detectedStreet,
                  buildingNo: detectedBuildingNo,
                  postalCode: detectedPostalCode || matched.rawPostalCode,
                  district: matched.districtObj ? matched.districtObj.tr : (matched.district || detectedDistrict),
                  city: matched.cityObj ? matched.cityObj.tr : (matched.city || detectedCity),
                  rawFormattedAddress: results[0].formatted_address
                });

                setAddress(finalAddress);
                setGeoLoading(false);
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
                      setCity(matched.cityObj.tr);
                      const cityDisp = getCityDisplayName(matched.cityObj, matched.countryCode, lang);
                      setCitySearch(cityDisp);
                    } else if (matched.city) {
                      setCity(matched.city);
                      setCitySearch(matched.city);
                    }

                    let finalNeighOsm = '';
                    if (matched.districtObj) {
                      setDistrict(matched.districtObj.tr);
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
                        setNeighborhood(matchedNeigh.tr);
                        setNeighborhoodSearch(getNeighborhoodDisplayName(matchedNeigh, matched.countryCode, lang));
                      } else if (matched.rawNeighborhood) {
                        const rawN = matched.rawNeighborhood.trim();
                        finalNeighOsm = rawN.toLowerCase().includes('mah') ? rawN : `${rawN} Mah.`;
                        setNeighborhood(finalNeighOsm);
                        setNeighborhoodSearch(finalNeighOsm);
                      }
                    } else if (matched.district) {
                      setDistrict(matched.district);
                      setDistrictSearch(matched.district);
                      if (matched.rawNeighborhood) {
                        const rawN = matched.rawNeighborhood.trim();
                        finalNeighOsm = rawN.toLowerCase().includes('mah') ? rawN : `${rawN} Mah.`;
                        setNeighborhood(finalNeighOsm);
                        setNeighborhoodSearch(finalNeighOsm);
                      }
                    }

                    if (addr.road) setStreet(addr.road);
                    if (addr.house_number) setBuildingNo(addr.house_number);

                    const finalOsmAddress = buildGoogleFormattedAddress({
                      neighborhood: finalNeighOsm || matched.rawNeighborhood,
                      street: addr.road || addr.street,
                      buildingNo: addr.house_number,
                      postalCode: addr.postcode || matched.rawPostalCode,
                      district: matched.districtObj ? matched.districtObj.tr : (matched.district || addr.county || addr.suburb),
                      city: matched.cityObj ? matched.cityObj.tr : (matched.city || addr.state || addr.province),
                      rawFormattedAddress: data.display_name
                    });

                    // 🚀 Smart Turkish Address Distribution as requested by user
                    if (data.display_name) {
                      const smart = parseTurkishAddressString(data.display_name);
                      if (smart.city) {
                        setCity(smart.city);
                        setCitySearch(smart.city);
                      }
                      if (smart.district) {
                        setDistrict(smart.district);
                        setDistrictSearch(smart.district);
                      }
                      if (smart.neighborhood) {
                        setNeighborhood(smart.neighborhood);
                        setNeighborhoodSearch(smart.neighborhood);
                      }
                      if (smart.street) {
                        setStreet(smart.street);
                      }
                      if (smart.buildingNo) {
                        setBuildingNo(smart.buildingNo);
                      }
                      setAddress(smart.fullCleanAddress || data.display_name);
                      syncAddressToDOMInputs(smart);
                    } else {
                      setAddress(finalOsmAddress || `GPS: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
                    }
                  } else {
                    setAddress(`GPS: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
                  }
                } catch (osmErr) {
                  console.error("Nominatim fallback also failed:", osmErr);
                  setGeoError(lang === 'ar' ? "⚠️ فشل جلب تفاصيل العنوان." : lang === 'en' ? "⚠️ Could not retrieve address details." : "⚠️ Konum detayları alınamadı.");
                } finally {
                  setGeoLoading(false);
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
            if (data && (data.display_name || data.address)) {
              // 🚀 Smart Turkish Address Distribution on full string
              if (data.display_name) {
                const smart = parseTurkishAddressString(data.display_name);
                if (smart.city) {
                  setCity(smart.city);
                  setCitySearch(smart.city);
                }
                if (smart.district) {
                  setDistrict(smart.district);
                  setDistrictSearch(smart.district);
                }
                if (smart.neighborhood) {
                  setNeighborhood(smart.neighborhood);
                  setNeighborhoodSearch(smart.neighborhood);
                }
                if (smart.street) {
                  setStreet(smart.street);
                }
                if (smart.buildingNo) {
                  setBuildingNo(smart.buildingNo);
                }
                setAddress(smart.fullCleanAddress || data.display_name);
                syncAddressToDOMInputs(smart);
              }
            } else {
              setAddress(`GPS: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`);
            }
            setGeoLoading(false);
          }
        } catch (err) {
          console.error(err);
          setGeoError(isAr ? "⚠️ فشل جلب تفاصيل العنوان من الإحداثيات." : "⚠️ Konum detayları alınamadı.");
          setGeoLoading(false);
        }
      },
      (error) => {
        console.error("Geolocation error:", error);
        setGeoLoading(false);
        let errorMsg = isAr 
          ? "⚠️ تم رفض الإذن بالوصول للموقع أو تعذر التحديد." 
          : "⚠️ Konum izni reddedildi veya konum alınamadı.";
        if (error.code === error.PERMISSION_DENIED) {
          errorMsg = isAr 
            ? "⚠️ تم رفض إذن تحديد الموقع. يرجى تفعيل الـ GPS وإعطاء الإذن للمتصفح لتحديد موقعك بدقة." 
            : "⚠️ Konum izni reddedildi. Lütfen tarayıcıdan izin verin.";
        } else if (error.code === error.TIMEOUT) {
          errorMsg = isAr 
            ? "⚠️ انتهت مهلة محاولة التقاط إشارة الـ GPS (10 ثواني). يرجى التأكد من تشغيل الموقع أو إدخال العنوان يدوياً." 
            : "⚠️ Konum tespit zaman aşımına uğradı (10 sn).";
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          errorMsg = isAr 
            ? "⚠️ إشارة الـ GPS غير متوفرة في جهازك حالياً. يرجى كتابة العنوان يدوياً." 
            : "⚠️ Konum bilgisi mevcut değil.";
        }
        setGeoError(errorMsg);
      },
      {
        enableHighAccuracy: true, // هذا الخيار يجبر المتصفح على استخدام الـ GPS أو أبراج التغطية بدقة عالية
        timeout: 10000,           // وقت الانتظار بالأجزاء من الثانية
        maximumAge: 0             // عدم استخدام موقع قديم مخزن في الكاش
      }
    );
  };

  // 2. Payment State (Dynamic from siteConfig.paymentPublic)
  const { siteConfig } = useSiteConfig();

  const enabledBankAccounts = React.useMemo<BankAccountConfig[]>(() => {
    const publicAccounts = siteConfig?.paymentPublic?.bankTransfer?.accounts;
    const fallbackAccounts = (siteConfig?.systemSettings as any)?.paymentGateways?.bankAccounts;
    return getEnabledValidBankAccounts(
      Array.isArray(publicAccounts) && publicAccounts.length > 0 ? publicAccounts : fallbackAccounts
    );
  }, [siteConfig]);

  const wuConfig = React.useMemo(() => {
    return (
      siteConfig?.paymentPublic?.westernUnion ||
      (siteConfig?.systemSettings as any)?.paymentGateways?.westernUnion || {
        enabled: false,
        recipientName: '',
        country: '',
        city: '',
        notesAr: '',
        notesTr: ''
      }
    );
  }, [siteConfig]);

  const wuReady = React.useMemo(() => isWesternUnionReady(wuConfig), [wuConfig]);

  const activeProvider = siteConfig?.paymentPublic?.activeProvider || 'none';
  const paymentMode = siteConfig?.paymentPublic?.mode || siteConfig?.paymentPublic?.providerMode || 'sandbox';
  const cardGatewayReady = Boolean(
    activeProvider !== 'none' && siteConfig?.paymentPublic?.providerReady === true
  );
  const hasAnyPaymentMethod = enabledBankAccounts.length > 0 || wuReady || cardGatewayReady;

  const [paymentMethod, setPaymentMethod] = useState<'card' | 'bank' | 'western'>('bank');
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string>('');
  const [completedOrderWaLink, setCompletedOrderWaLink] = useState<{ orderId: string; waUrl: string } | null>(null);

  // Sync active payment tab & default selected bank account when settings change
  useEffect(() => {
    if (enabledBankAccounts.length > 0) {
      if (!selectedBankAccountId || !enabledBankAccounts.some(a => a.id === selectedBankAccountId)) {
        setSelectedBankAccountId(enabledBankAccounts[0].id);
      }
      if (paymentMethod === 'card' && !cardGatewayReady) {
        setPaymentMethod('bank');
      } else if (paymentMethod === 'western' && !wuReady) {
        setPaymentMethod('bank');
      }
    } else if (wuReady) {
      if (paymentMethod === 'bank' || (paymentMethod === 'card' && !cardGatewayReady)) {
        setPaymentMethod('western');
      }
    } else if (cardGatewayReady) {
      if (paymentMethod !== 'card') {
        setPaymentMethod('card');
      }
    }
  }, [enabledBankAccounts, wuReady, cardGatewayReady, selectedBankAccountId, paymentMethod]);

  // Bank Transfer States
  const [bankSenderName, setBankSenderName] = useState('');
  const [bankTrNo, setBankTrNo] = useState('');
  const [bankReceiptName, setBankReceiptName] = useState('');
  const [bankReceiptPreview, setBankReceiptPreview] = useState<string | null>(null);
  const [bankReceiptUrl, setBankReceiptUrl] = useState<string>('');
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [receiptUploadError, setReceiptUploadError] = useState('');
  const [isDragOverBank, setIsDragOverBank] = useState(false);

  // Western Union States
  const [wuMtcn, setWuMtcn] = useState('');
  const [wuSenderName, setWuSenderName] = useState('');
  const [wuCountry, setWuCountry] = useState('Türkiye');
  const [wuAmount, setWuAmount] = useState('');
  const [wuReceiptName, setWuReceiptName] = useState('');
  const [wuReceiptPreview, setWuReceiptPreview] = useState<string | null>(null);
  const [isDragOverWu, setIsDragOverWu] = useState(false);

  // Provider-Agnostic Embedded Container & Tokenized Methods States
  const [tokenizedMethods, setTokenizedMethods] = useState<TokenizedPaymentMethod[]>([]);
  const [selectedTokenMethodId, setSelectedTokenMethodId] = useState<string>('');
  const [saveCardForFuture, setSaveCardForFuture] = useState<boolean>(false);
  const [providerCheckoutEmbed, setProviderCheckoutEmbed] = useState<{
    orderId: string;
    provider: string;
    embedHtml?: string;
    redirectUrl?: string;
  } | null>(null);
  const [paymentResultStatus, setPaymentResultStatus] = useState<{
    orderId: string;
    paymentStatus: string;
    totalAmount?: number;
  } | null>(null);

  // Fetch user's tokenized payment methods when card gateway is active and user is authenticated
  useEffect(() => {
    let cancelled = false;
    const loadMethods = async () => {
      if (!cardGatewayReady || !auth.currentUser) {
        setTokenizedMethods([]);
        return;
      }
      try {
        const token = await auth.currentUser.getIdToken();
        const res = await fetch('/api/payments/methods', {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data.methods)) {
          setTokenizedMethods(data.methods);
        }
      } catch (_) {}
    };
    loadMethods();
    return () => {
      cancelled = true;
    };
  }, [cardGatewayReady, currentUser?.id]);

  // Check if returning to /payment/result
  useEffect(() => {
    const hash = window.location.hash || '';
    const search = window.location.search || '';
    const params = new URLSearchParams(hash.includes('?') ? hash.split('?')[1] : search);
    const resultOrderId = params.get('orderId');
    let resultToken = params.get('token') || '';
    if (!resultToken && resultOrderId) {
      try {
        const storedTokens = JSON.parse(sessionStorage.getItem('alaa_guest_order_tokens') || '{}');
        const cleanKey = resultOrderId.replace('#', '').trim();
        resultToken = storedTokens[cleanKey] || storedTokens[resultOrderId] || '';
      } catch (_) {}
    }
    if ((hash.startsWith('#/payment/result') || params.get('paymentResult') === '1') && resultOrderId) {
      (async () => {
        try {
          const headers: Record<string, string> = {};
          if (auth.currentUser) {
            headers.Authorization = `Bearer ${await auth.currentUser.getIdToken()}`;
          }
          if (resultToken) {
            headers['x-order-token'] = resultToken;
          }
          const tokenQuery = resultToken ? `?token=${encodeURIComponent(resultToken)}` : '';
          const res = await fetch(`/api/payments/status/${encodeURIComponent(resultOrderId)}${tokenQuery}`, { headers });
          if (res.ok) {
            const data = await res.json();
            if (data && data.configured !== false) {
              setPaymentResultStatus({
                orderId: resultOrderId,
                paymentStatus: data.paymentStatus || 'pending',
                totalAmount: data.totalAmount
              });
            }
          }
        } catch (_) {}
      })();
    }
  }, []);

  // Real validated receipt upload handler (no fake local-only success)
  const handleReceiptUpload = async (file: File, type: 'bank' | 'wu') => {
    setReceiptUploadError('');
    const validation = validateClientAttachmentFile(file);
    if (!validation.valid) {
      if (type === 'bank') {
        setBankReceiptName('');
        setBankReceiptPreview(null);
        setBankReceiptUrl('');
      } else {
        setWuReceiptName('');
        setWuReceiptPreview(null);
      }
      setReceiptUploadError((isAr ? validation.errorAr : validation.errorTr) || 'File invalid');
      return;
    }

    if (!auth.currentUser) {
      setReceiptUploadError(
        isAr
          ? '⚠️ لرفع صورة الإيصال، يرجى تسجيل الدخول أولاً أو الاكتفاء بإدخال رقم المعاملة أعلاه.'
          : '⚠️ Dekont yüklemek için lütfen giriş yapın veya yukarıya işlem numarasını yazın.'
      );
      return;
    }

    setIsUploadingReceipt(true);
    try {
      const ext = (file.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '');
      const uploadedUrl = await uploadToCloudinary(file, {
        folder: 'order_files',
        filename: `receipt_${type}_${Date.now()}.${ext}`,
      });
      if (!uploadedUrl) {
        throw new Error('empty_receipt_url');
      }
      if (type === 'bank') {
        setBankReceiptName(file.name);
        setBankReceiptPreview(uploadedUrl);
        setBankReceiptUrl(uploadedUrl);
      } else {
        setWuReceiptName(file.name);
        setWuReceiptPreview(uploadedUrl);
      }
    } catch (err) {
      console.error('Receipt upload failed:', err);
      if (type === 'bank') {
        setBankReceiptName('');
        setBankReceiptPreview(null);
        setBankReceiptUrl('');
      } else {
        setWuReceiptName('');
        setWuReceiptPreview(null);
      }
      setReceiptUploadError(
        isAr
          ? '⚠️ فشل رفع الإيصال إلى الخادم. يرجى المحاولة مرة أخرى أو إدخال رقم العملية يدوياً.'
          : '⚠️ Dekont sunucuya yüklenemedi. Lütfen tekrar deneyin veya işlem numarasını girin.'
      );
    } finally {
      setIsUploadingReceipt(false);
    }
  };

  // 3. Coupon & Loyalty Points State
  const [couponInput, setCouponInput] = useState('');
  const [showCouponInput, setShowCouponInput] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [appliedCouponObj, setAppliedCouponObj] = useState<Coupon | null>(null);
  const [couponError, setCouponError] = useState('');
  const [discountValue, setDiscountValue] = useState(0);
  const [useLoyaltyPoints, setUseLoyaltyPoints] = useState(false);
  const [serverQuote, setServerQuote] = useState<{
    subtotal: number;
    discountAmount: number;
    deliveryFee: number;
    isFreeShipping: boolean;
    freeShippingThreshold: number;
    pointsDiscount: number;
    finalTotal: number;
    verifiedItems: CartItem[];
    couponApplied: string | null;
  } | null>(null);

  // 4. Submission & Loading State
  const [showCartSummary, setShowCartSummary] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [validationErrors, setValidationErrors] = useState<Record<string, boolean>>({});
  const [showMockPaymentOption, setShowMockPaymentOption] = useState(false);

  // ⚖️ Turkey Legal Compliance States (Must be explicitly chosen by customer — never pre-checked)
  const [legalSalesAccepted, setLegalSalesAccepted] = useState(false);
  const [legalDesignAccepted, setLegalDesignAccepted] = useState(false);
  const [legalKvkkAccepted, setLegalKvkkAccepted] = useState(false);
  const [legalReturnAccepted, setLegalReturnAccepted] = useState(false);

  const allLegalAccepted = legalSalesAccepted && legalDesignAccepted && legalKvkkAccepted && legalReturnAccepted;

  // 10-second processing timeout for resilient mock/offline checkout
  useEffect(() => {
    let timeoutId: any = null;
    if (isProcessing) {
      timeoutId = setTimeout(() => {
        setIsProcessing(false);
        setCheckoutError(lang === 'ar'
          ? '⚠️ استغرقت عملية التحقق من بيانات الدفع وقتاً طويلاً (أكثر من 10 ثوانٍ). للقيام بالتجربة واختبار تدفق الطلبات، يرجى تفعيل الدفع التجريبي (Mock Payment).'
          : lang === 'en'
          ? '⚠️ Payment verification took longer than expected (over 10 seconds). You may retry or switch payment method.'
          : '⚠️ Doğrulama işlemi çok uzun sürdü (10 saniyeden fazla). Test amacıyla siparişi tamamlamak için lütfen Mock Ödeme (Test) seçeneğini kullanın.'
        );
        setShowMockPaymentOption(true);
      }, 10000);
    }
    return () => {
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [isProcessing, lang]);

  /*
   * TEMPORARILY DISABLED (Phase 2 cost optimization):
   * Google Maps Routes API result (calculatedDeliveryFee, shippingDistance, shippingDuration)
   * is not used in commercial shipping pricing (commercialSettings is the sole source of truth).
   * Code preserved below for future re-enablement if distance-based shipping is introduced.
   *
  // Google Maps Dynamic Shipping Calculator States
  const [mapsLoaded, setMapsLoaded] = useState(false);
  const [mapAuthError, setMapAuthError] = useState(false);
  const [distanceMatrixDisabled, setDistanceMatrixDisabled] = useState(false);
  const [shippingDistance, setShippingDistance] = useState<number | null>(null);
  const [shippingDuration, setShippingDuration] = useState<string | null>(null);
  const [shippingLoading, setShippingLoading] = useState<boolean>(false);
  const [shippingError, setShippingError] = useState<string>('');
  const [calculatedDeliveryFee, setCalculatedDeliveryFee] = useState<number>(59.99);

  // Fallback calculation in case maps fails or key is missing
  const calculateFallbackShipping = () => {
    if (!city.trim()) return;
    const cLower = city.toLowerCase();
    let fee = 59.99;
    let dist = 300;
    let dur = isAr ? "يومين" : "2 gün";

    if (cLower.includes('mersin')) {
      fee = 39;
      dist = 15;
      dur = isAr ? "2-4 ساعات" : "2-4 saat";
    } else if (
      cLower.includes('adana') || 
      cLower.includes('hatay') || 
      cLower.includes('osmaniye') || 
      cLower.includes('nigde')
    ) {
      fee = 69;
      dist = 85;
      dur = isAr ? "يوم واحد" : "1 gün";
    } else if (
      cLower.includes('ankara') || 
      cLower.includes('konya') || 
      cLower.includes('kayseri') || 
      cLower.includes('gaziantep')
    ) {
      fee = 99;
      dist = 450;
      dur = isAr ? "1-2 أيام" : "1-2 gün";
    } else if (
      cLower.includes('istanbul') || 
      cLower.includes('izmir') || 
      cLower.includes('bursa') || 
      cLower.includes('antalya')
    ) {
      fee = 149;
      dist = 930;
      dur = isAr ? "يومين" : "2 gün";
    } else {
      fee = 129;
      dist = 600;
      dur = isAr ? "يومين" : "2 gün";
    }

    setShippingDistance(dist);
    setShippingDuration(dur);
    setCalculatedDeliveryFee(fee);
  };

  // Google Maps Routes API distance and shipping calculation
  const calculateDistanceAndShipping = async () => {
    if (!city.trim() || !district.trim()) return;

    if (mapAuthError || distanceMatrixDisabled || !(window as any).google || !(window as any).google.maps) {
      calculateFallbackShipping();
      return;
    }

    setShippingLoading(true);
    setShippingError('');

    const hqLatLng = { lat: 36.8121, lng: 34.6415 }; // Mersin, Turkey HQ
    const destinationStr = `${neighborhood ? neighborhood + ' Mah., ' : ''}${street ? street + ' Sk., ' : ''}${district}, ${city}, Turkey`;

    try {
      const { Route } = await (window as any).google.maps.importLibrary("routes");
      
      const response = await Route.computeRoutes({
        origin: hqLatLng,
        destination: destinationStr,
        travelMode: 'DRIVING',
        fields: ['distanceMeters', 'durationMillis'],
      });

      setShippingLoading(false);

      if (response && response.routes && response.routes[0]) {
        const route = response.routes[0];
        const distanceMeters = route.distanceMeters || 0;
        const durationMillis = route.durationMillis || 0;
        const distanceKm = distanceMeters / 1000;

        // Base fee 39 TL + 1.5 TL per km, rounded
        const baseFee = 39;
        const ratePerKm = 1.5;
        const calculatedFee = Math.round(baseFee + (distanceKm * ratePerKm));

        // Format duration nicely
        const durationMins = Math.round(durationMillis / 60000);
        let durationText = `${durationMins} dk`;
        if (isAr) {
          durationText = `${durationMins} دقيقة`;
        }
        if (durationMins >= 60) {
          const hrs = Math.floor(durationMins / 60);
          const mins = durationMins % 60;
          if (isAr) {
            durationText = `${hrs} ساعة ${mins > 0 ? `و ${mins} دقيقة` : ''}`;
          } else {
            durationText = `${hrs} saat ${mins > 0 ? `${mins} dk` : ''}`;
          }
        }

        setShippingDistance(parseFloat(distanceKm.toFixed(1)));
        setShippingDuration(durationText);
        setCalculatedDeliveryFee(calculatedFee);
      } else {
        console.warn("Routes API returned no routes, falling back to offline shipping calculator.");
        setDistanceMatrixDisabled(true);
        calculateFallbackShipping();
      }
    } catch (err) {
      console.warn("Routes API calculation fell back safely:", err);
      setDistanceMatrixDisabled(true);
      setShippingLoading(false);
      calculateFallbackShipping();
    }
  };

  // Dynamically load Google Maps script on component mount if key is available
  useEffect(() => {
    (window as any).gm_authFailure = () => {
      console.warn("Google Maps Auth/Billing/Legacy restriction detected. Falling back to secure offline local rate engine.");
      setMapAuthError(true);
      calculateFallbackShipping();
    };

    const GOOGLE_MAPS_KEY =
      (typeof process !== 'undefined' && (process.env.GOOGLE_MAPS_PLATFORM_KEY || process.env.GOOGLE_MAPS_PLATFORM_API_KEY)) ||
      import.meta.env.VITE_GOOGLE_MAPS_PLATFORM_API_KEY ||
      import.meta.env.VITE_GOOGLE_MAPS_PLATFORM_KEY ||
      '';
    if (!GOOGLE_MAPS_KEY) {
      console.warn("GOOGLE_MAPS_PLATFORM_KEY is missing. Using fallback calculations.");
      calculateFallbackShipping();
      return;
    }

    if ((window as any).google && (window as any).google.maps) {
      setMapsLoaded(true);
      return;
    }

    const scriptId = 'google-maps-checkout-script';
    let script = document.getElementById(scriptId) as HTMLScriptElement;
    if (!script) {
      script = document.createElement('script');
      script.id = scriptId;
      script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_KEY}&libraries=places`;
      script.async = true;
      script.defer = true;
      script.onload = () => setMapsLoaded(true);
      script.onerror = () => {
        console.error("Failed to load Google Maps script");
        setShippingError("Failed to load maps");
        calculateFallbackShipping();
      };
      document.head.appendChild(script);
    } else {
      setMapsLoaded(true);
    }

    return () => {
      try {
        delete (window as any).gm_authFailure;
      } catch (e) {}
    };
  }, []);

  // Trigger shipping cost recalculation when address details change
  useEffect(() => {
    if (!city.trim() || !district.trim()) return;

    const delayDebounce = setTimeout(() => {
      calculateDistanceAndShipping();
    }, 1000);

    return () => clearTimeout(delayDebounce);
  }, [city, district, neighborhood, street, mapsLoaded]);
  */

  // Set initial state from currentUser
  useEffect(() => {
    if (currentUser) {
      const combinedName = `${currentUser.name || ''} ${currentUser.lastName || ''}`.trim();
      setFullName(combinedName);
      setPhone(currentUser.phone || '');
      
      // Clean up any previously concatenated address parts to prevent repetition loops
      const rawAddr = currentUser.address || '';
      const cleanAddr = rawAddr.includes(' | ') ? rawAddr.split(' | ')[0] : rawAddr;
      setAddress(cleanAddr);
      
      setNeighborhood(currentUser.neighborhood || '');
      setStreet(currentUser.street || '');
      setBuildingNo(currentUser.buildingNo || '');
      setDoorNo(currentUser.doorNo || '');
      
      const rawCity = currentUser.city || '';
      setCity(rawCity);
      const rawDist = currentUser.district || '';
      setDistrict(rawDist);
      const rawNeigh = currentUser.neighborhood || '';
      setNeighborhood(rawNeigh);

      // Match city
      const matchedCity = TURKEY_CITIES.find(c => c.tr.toLowerCase() === rawCity.toLowerCase() || c.ar === rawCity);
      if (matchedCity) {
        setCitySearch(lang === 'ar' ? `${matchedCity.ar} (${matchedCity.tr})` : `${matchedCity.tr} (${matchedCity.ar})`);
        
        const matchedDist = matchedCity.districts.find(d => d.tr.toLowerCase() === rawDist.toLowerCase() || d.ar === rawDist);
        if (matchedDist) {
          setDistrictSearch(lang === 'ar' ? `${matchedDist.ar} (${matchedDist.tr})` : `${matchedDist.tr} (${matchedDist.ar})`);
          
          if (matchedDist.neighborhoods) {
            const matchedNeigh = matchedDist.neighborhoods.find(n => n.tr.toLowerCase() === rawNeigh.toLowerCase() || n.ar === rawNeigh);
            if (matchedNeigh) {
              setNeighborhoodSearch(lang === 'ar' ? `${matchedNeigh.ar} (${matchedNeigh.tr})` : `${matchedNeigh.tr} (${matchedNeigh.ar})`);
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

  // Address Dropdown Selectors
  const handleSelectCity = (selectedCity: CityData) => {
    setCity(selectedCity.tr);
    setCitySearch(lang === 'ar' ? `${selectedCity.ar} (${selectedCity.tr})` : `${selectedCity.tr} (${selectedCity.ar})`);
    setCityDropdownOpen(false);
    
    // Reset district & neighborhood
    setDistrict('');
    setDistrictSearch('');
    setNeighborhood('');
    setNeighborhoodSearch('');
  };

  const handleSelectDistrict = (selectedDist: DistrictData) => {
    setDistrict(selectedDist.tr);
    setDistrictSearch(lang === 'ar' ? `${selectedDist.ar} (${selectedDist.tr})` : `${selectedDist.tr} (${selectedDist.ar})`);
    setDistrictDropdownOpen(false);
    
    // Reset neighborhood
    setNeighborhood('');
    setNeighborhoodSearch('');
  };

  const handleSelectNeighborhood = (selectedNeigh: NeighborhoodData) => {
    setNeighborhood(selectedNeigh.tr);
    setNeighborhoodSearch(lang === 'ar' ? `${selectedNeigh.ar} (${selectedNeigh.tr})` : `${selectedNeigh.tr} (${selectedNeigh.ar})`);
    setNeighborhoodDropdownOpen(false);
  };

  // Country selection state
  const [selectedCountryCode, setSelectedCountryCode] = useState<string>('');
  const activeCountry = getCountryByPhoneOrCode(selectedCountryCode || phone || '+90');
  const activeCitiesList = activeCountry.cities;

  // Filtered lists for inputs
  const filteredCities = activeCitiesList.filter(c => {
    const q = normalizeForSearch(citySearch);
    if (!q) return true;
    return (
      normalizeForSearch(c.tr).includes(q) ||
      normalizeForSearch(c.ar).includes(q)
    );
  });

  const selectedCityObj = activeCitiesList.find(c => {
    const canonicalMatch = normalizeForSearch(c.tr) === normalizeForSearch(city) || normalizeForSearch(c.ar) === normalizeForSearch(city);
    if (canonicalMatch) return true;
    const q = normalizeForSearch(citySearch);
    return q.includes(normalizeForSearch(c.tr)) || q.includes(normalizeForSearch(c.ar)) || normalizeForSearch(c.tr).includes(q) || normalizeForSearch(c.ar).includes(q);
  });

  const filteredDistricts = selectedCityObj 
    ? selectedCityObj.districts.filter(d => {
        const q = normalizeForSearch(districtSearch);
        if (!q) return true;
        return (
          normalizeForSearch(d.tr).includes(q) ||
          normalizeForSearch(d.ar).includes(q)
        );
      })
    : [];

  const selectedDistObj = selectedCityObj
    ? selectedCityObj.districts.find(d => {
        const canonicalMatch = normalizeForSearch(d.tr) === normalizeForSearch(district) || normalizeForSearch(d.ar) === normalizeForSearch(district);
        if (canonicalMatch) return true;
        const q = normalizeForSearch(districtSearch);
        return q.includes(normalizeForSearch(d.tr)) || q.includes(normalizeForSearch(d.ar)) || normalizeForSearch(d.tr).includes(q) || normalizeForSearch(d.ar).includes(q);
      })
    : null;

  const filteredNeighborhoods = selectedDistObj && selectedDistObj.neighborhoods
    ? selectedDistObj.neighborhoods.filter(n => {
        const q = normalizeForSearch(neighborhoodSearch);
        if (!q) return true;
        return (
          normalizeForSearch(n.tr).includes(q) ||
          normalizeForSearch(n.ar).includes(q)
        );
      })
    : [];

  // Unified local calculation fallback (uses the exact same engine as server /api/recalculate-order)
  const localCheckoutRecalc = React.useMemo(() => {
    if (!cart || cart.length === 0) {
      const emptyShip = calculateCommercialShipping(0, commercialSettings, false);
      return {
        verifiedItems: [] as CartItem[],
        subtotal: 0,
        discountAmount: 0,
        deliveryFee: 0,
        isFreeShipping: true,
        freeShippingThreshold: emptyShip.threshold,
        remainingForFreeShipping: emptyShip.remainingForFreeShipping,
        standardShippingFee: emptyShip.standardFee,
        pointsDiscount: 0,
        finalTotal: 0,
      };
    }

    const userPts = currentUser?.loyaltyPoints || 0;
    const requestedPtsTL = useLoyaltyPoints ? Math.floor(userPts / 10) : 0;

    try {
      return recalculateOrderSecurity(
        cart,
        PRODUCTS_DB,
        appliedCouponObj,
        0,
        requestedPtsTL,
        commercialSettings
      );
    } catch (_) {
      // Safe fallback while waiting for /api/recalculate-order if cart contains live-only Firestore products
      const fallbackItems = cart.map((item) => {
        const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
        const match = PRODUCTS_DB.find((p) => p.id === item.productId || p.sku === item.productId);
        // Never divide unit price by quantity: item.unitPrice / item.price already represent unit price
        const unitPrice =
          typeof item.unitPrice === 'number' && item.unitPrice > 0
            ? item.unitPrice
            : typeof item.price === 'number' && item.price > 0
              ? item.price
              : match?.price || 0;
        const isArea = match?.pricingMode === 'area';
        const area = isArea && item.width && item.height ? Math.max(1, (item.width * item.height) / 10000) : (Number(item.area) || 1);
        const addedDesignFee =
          item.designOption === 'request_service'
            ? (typeof commercialSettings.customDesignFee === 'number' ? commercialSettings.customDesignFee : 0)
            : 0;
        const basePrice = isArea ? Math.ceil(area * unitPrice * qty) : Math.round(unitPrice * qty);
        const totalPrice = basePrice + addedDesignFee;
        return {
          ...item,
          price: qty > 0 ? Math.round((totalPrice / qty) * 100) / 100 : totalPrice,
          unitPrice,
          totalPrice,
        };
      });
      const fallbackSub = fallbackItems.reduce((s, i) => s + (Number(i.totalPrice) || 0), 0);
      const summary = fallbackItems.map((fi) => {
        const match = PRODUCTS_DB.find((p) => p.id === fi.productId || p.sku === fi.productId);
        return { productId: fi.productId, totalPrice: Number(fi.totalPrice) || 0, catId: match?.catId };
      });
      const fallbackDisc = calculateSecureCouponDiscount(appliedCouponObj, fallbackSub, summary);
      const allFree = cart.every((i) => {
        const match = PRODUCTS_DB.find((p) => p.id === i.productId || p.sku === i.productId);
        return match?.freeShipping === true;
      });
      const ship = calculateCommercialShipping(fallbackSub, commercialSettings, allFree);
      const validPts = useLoyaltyPoints ? Math.min(requestedPtsTL, Math.max(0, fallbackSub - fallbackDisc)) : 0;
      return {
        verifiedItems: fallbackItems,
        subtotal: fallbackSub,
        discountAmount: fallbackDisc,
        deliveryFee: ship.shippingFee,
        isFreeShipping: ship.isFreeShipping,
        freeShippingThreshold: ship.threshold,
        remainingForFreeShipping: ship.remainingForFreeShipping,
        standardShippingFee: ship.standardFee,
        pointsDiscount: validPts,
        finalTotal: Math.max(0, fallbackSub + ship.shippingFee - fallbackDisc - validPts),
      };
    }
  }, [cart, appliedCouponObj, useLoyaltyPoints, currentUser?.loyaltyPoints, commercialSettings]);

  // Fetch authoritative live prices, shipping & coupon discount from server (/api/recalculate-order)
  useEffect(() => {
    if (!cart || cart.length === 0) {
      setServerQuote(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (auth.currentUser) {
          try {
            const token = await auth.currentUser.getIdToken();
            if (token) headers["Authorization"] = `Bearer ${token}`;
          } catch (_) {}
        }
        const userPts = currentUser?.loyaltyPoints || 0;
        const requestedPtsTL = useLoyaltyPoints ? Math.floor(userPts / 10) : 0;

        const res = await fetch("/api/recalculate-order", {
          method: "POST",
          headers,
          body: JSON.stringify({
            items: cart,
            couponCode: appliedCoupon || undefined,
            deliveryFee: 0,
            pointsDiscount: requestedPtsTL,
          }),
        });

        const data = await res.json().catch(() => null);
        if (!cancelled && res.ok && data?.success) {
          setServerQuote({
            subtotal: Number(data.subtotal) || 0,
            discountAmount: Number(data.discountAmount) || 0,
            deliveryFee: Number(data.deliveryFee) || 0,
            isFreeShipping: Boolean(data.isFreeShipping),
            freeShippingThreshold: Number(data.freeShippingThreshold ?? commercialSettings.freeShippingThreshold) || 0,
            pointsDiscount: Number(data.pointsDiscount) || 0,
            finalTotal: Number(data.finalTotal) || 0,
            verifiedItems: Array.isArray(data.verifiedItems) ? data.verifiedItems : [],
            couponApplied: data.couponApplied || null,
          });
          if (appliedCoupon) {
            setDiscountValue(Number(data.discountAmount) || 0);
          }
        }
      } catch (err) {
        console.warn("Live /api/recalculate-order preview unavailable, using unified local fallback:", err);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [cart, appliedCoupon, useLoyaltyPoints, currentUser?.loyaltyPoints, commercialSettings]);

  // Authoritative per-item total price helper (prefers server /api/recalculate-order quote)
  const getItemPrice = (item: CartItem) => {
    const quoteItems = serverQuote?.verifiedItems || localCheckoutRecalc.verifiedItems;
    const matched = quoteItems.find(
      (vi) =>
        (item.id && vi.id === item.id) ||
        (vi.productId === item.productId &&
          (vi.variantName || '') === (item.variantName || '') &&
          Number(vi.quantity) === Number(item.quantity))
    );
    if (matched && typeof matched.totalPrice === 'number') {
      return matched.totalPrice;
    }
    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
    const unitPrice =
      typeof item.unitPrice === 'number' && item.unitPrice > 0
        ? item.unitPrice
        : typeof item.price === 'number' && item.price > 0
          ? item.price
          : 0;
    return Math.round(unitPrice * qty);
  };

  // Authoritative Totals (Server /api/recalculate-order primary, unified local engine immediate fallback)
  const rawSubtotal = serverQuote ? serverQuote.subtotal : localCheckoutRecalc.subtotal;
  const deliveryFee = cart && cart.length > 0 ? (serverQuote ? serverQuote.deliveryFee : localCheckoutRecalc.deliveryFee) : 0;
  const isFreeShipping = serverQuote ? serverQuote.isFreeShipping : localCheckoutRecalc.isFreeShipping;
  const freeShippingThreshold = serverQuote ? serverQuote.freeShippingThreshold : localCheckoutRecalc.freeShippingThreshold;
  const deliveryDiscount = 0;

  // Destination Country & Weekend-Aware Delivery Date Estimation
  const destinationCountryCode = selectedCountryCode || activeCountry?.code || 'TR';
  const deliveryEstimation = React.useMemo(() => {
    const longestPrep = (cart || []).reduce((maxStr, itm) => {
      const p = PRODUCTS_DB.find(prod => prod.id === itm.productId);
      return p?.prepTime || p?.productionDuration || maxStr;
    }, '2 - 3');
    return calculateBusinessDeliveryDate(longestPrep, city, destinationCountryCode);
  }, [cart, city, destinationCountryCode]);

  // Tax KDV calculation (Admin defined in Firestore)
  const kdvTaxPercent = commercialSettings.kdvTaxPercent ?? 20;
  const includedKdvAmount = kdvTaxPercent > 0 
    ? Math.round(rawSubtotal - (rawSubtotal / (1 + (kdvTaxPercent / 100))))
    : 0;

  // Helper to calculate exact scoped discount using the SAME server engine (supports scope === 'product_group')
  const calculateCouponDiscount = (coupon: Coupon, subtotal: number, cartItems: CartItem[]) => {
    const itemsSummary = (cartItems || []).map((itm) => {
      const matchedProd = PRODUCTS_DB.find((p) => p.id === itm.productId || p.sku === itm.productId);
      return {
        productId: itm.productId,
        totalPrice: getItemPrice(itm),
        catId: matchedProd?.catId,
      };
    });
    return calculateSecureCouponDiscount(coupon, subtotal, itemsSummary);
  };

  const [liveCoupons, setLiveCoupons] = React.useState<Coupon[]>([]);
  React.useEffect(() => {
    getCouponsFromFirestore().then(list => setLiveCoupons(list || [])).catch(() => setLiveCoupons([]));
  }, []);

  // Carry over coupon applied in CartPage automatically on mount
  const carriedCouponRef = React.useRef(false);
  useEffect(() => {
    if (carriedCouponRef.current || appliedCoupon || !cart || cart.length === 0) return;
    try {
      const carriedCode = (sessionStorage.getItem('alaa_checkout_coupon') || '').trim().toUpperCase();
      if (carriedCode) {
        carriedCouponRef.current = true;
        void handleApplyCoupon(carriedCode);
      }
    } catch (_) {}
  }, [cart.length]);

  // Find best auto-suggested coupon from real Firestore coupons
  const bestSuggestedCoupon = React.useMemo(() => {
    if (appliedCoupon || !rawSubtotal || rawSubtotal <= 0 || liveCoupons.length === 0) return null;
    let best: { coupon: Coupon; discount: number } | null = null;

    for (const c of liveCoupons) {
      const disc = calculateCouponDiscount(c, rawSubtotal, cart);
      if (disc > 0) {
        if (!best || disc > best.discount) {
          best = { coupon: c, discount: disc };
        }
      }
    }
    return best;
  }, [appliedCoupon, rawSubtotal, cart, liveCoupons]);

  // Apply coupon strictly from Firestore/Server (honoring scope === 'product_group')
  const handleApplyCoupon = async (codeToApply?: string) => {
    setCouponError('');
    const code = (codeToApply || couponInput).trim().toUpperCase();
    if (!code) return;

    try {
      const coupon = await getCouponByCode(code, rawSubtotal);

      if (!coupon) {
        setCouponError(isAr ? '⚠️ كود الكوبون غير صحيح' : '⚠️ Kupon kodu geçersiz');
        return;
      }

      if (!coupon.isActive) {
        setCouponError(isAr ? '⚠️ الكوبون غير فعال حالياً' : '⚠️ Kupon şu anda aktif değil');
        return;
      }

      if (coupon.expiryDate) {
        const today = new Date().toISOString().split('T')[0];
        if (today > coupon.expiryDate) {
          setCouponError(isAr ? '⚠️ انتهت صلاحية الكوبون' : '⚠️ Kuponun süresi dolmuş');
          return;
        }
      }

      if (coupon.minOrderAmount && rawSubtotal < coupon.minOrderAmount) {
        setCouponError(isAr 
          ? `⚠️ الحد الأدنى للطلب لاستخدام الكوبون هو ${coupon.minOrderAmount} TL` 
          : `⚠️ Kuponu kullanmak için minimum sipariş tutarı ${coupon.minOrderAmount} TL'dir`);
        return;
      }

      const discount = calculateCouponDiscount(coupon, rawSubtotal, cart);
      if (discount <= 0) {
        setCouponError(
          isAr
            ? '⚠️ هذا الكوبون لا ينطبق على المنتجات الموجودة في السلة'
            : '⚠️ Bu kupon sepetinizdeki ürünler için geçerli değil'
        );
        return;
      }

      setAppliedCoupon(coupon.code || code);
      setAppliedCouponObj(coupon);
      setDiscountValue(discount);
      setCouponInput('');
      try {
        sessionStorage.setItem('alaa_checkout_coupon', coupon.code || code);
      } catch (_) {}
    } catch (err) {
      console.error("Error applying coupon:", err);
      setCouponError(isAr ? '⚠️ حدث خطأ أثناء التحقق من الكوبون' : '⚠️ Kupon doğrulanırken bir hata oluştu');
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setAppliedCouponObj(null);
    setDiscountValue(0);
    try {
      sessionStorage.removeItem('alaa_checkout_coupon');
    } catch (_) {}
  };

  const effectiveDiscountValue = serverQuote
    ? serverQuote.discountAmount
    : (appliedCouponObj ? localCheckoutRecalc.discountAmount : discountValue);

  const userLoyaltyPoints = currentUser?.loyaltyPoints || 0;
  // 10 points = 1 TL discount
  const maxPointsDiscount = Math.floor(userLoyaltyPoints / 10);
  const pointsDiscount = serverQuote
    ? serverQuote.pointsDiscount
    : (useLoyaltyPoints ? Math.min(maxPointsDiscount, Math.max(0, rawSubtotal - effectiveDiscountValue)) : 0);

  const finalTotal = serverQuote
    ? serverQuote.finalTotal
    : Math.max(0, rawSubtotal + deliveryFee - effectiveDiscountValue - pointsDiscount);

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
    setValidationErrors({});

    const errors: Record<string, boolean> = {};
    const phoneCheck = validateCheckoutPhone(phone);
    const addressCheck = validateCheckoutAddress({
      detailedAddress: address,
      city,
      district,
      neighborhood,
      street,
    });

    if (!fullName.trim()) errors.fullName = true;
    if (!phoneCheck.valid) errors.phone = true;
    if (!city.trim()) errors.city = true;
    if (!district.trim()) errors.district = true;
    if (!neighborhood.trim()) errors.neighborhood = true;
    if (!address.trim() || !addressCheck.valid) errors.address = true;

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      const specificError = !phoneCheck.valid
        ? `⚠️ ${isAr ? phoneCheck.errorAr : phoneCheck.errorTr}`
        : (!addressCheck.valid && address.trim())
          ? `⚠️ ${isAr ? addressCheck.errorAr : addressCheck.errorTr}`
          : (isAr
            ? '⚠️ يرجى إكمال جميع بيانات الشحن والتوصيل المحددة باللون الأحمر أولاً'
            : '⚠️ Lütfen kırmızı ile vurgulanmış kargo ve teslimat bilgilerini doldurun');
      setCheckoutError(specificError);

      // Auto-scroll and focus to the first error element!
      setTimeout(() => {
        const firstErrorEl = document.querySelector('.border-red-500, .ring-red-500') as HTMLElement;
        if (firstErrorEl) {
          firstErrorEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          if (typeof firstErrorEl.focus === 'function') {
            firstErrorEl.focus();
          }
        }
      }, 50);
      return;
    }

    if (!allLegalAccepted) {
      setCheckoutError(
        isAr
          ? '⚠️ يرجى قراءة وتحديد جميع الموافقات القانونية وسياسة الخصوصية يدوياً قبل تأكيد الطلب.'
          : '⚠️ Lütfen siparişi onaylamadan önce tüm yasal sözleşme ve gizlilik onaylarını işaretleyin.'
      );
      return;
    }

    if (!hasAnyPaymentMethod) {
      setCheckoutError(
        isAr
          ? '⚠️ لا توجد وسيلة دفع إلكترونية مفعلة حالياً. يرجى التواصل معنا مباشرة لإتمام الطلب: +905360618314'
          : '⚠️ Şu anda aktif bir ödeme yöntemi bulunmamaktadır. Sipariş için lütfen doğrudan bizimle iletişime geçin: +905360618314'
      );
      return;
    }

    if (paymentMethod === 'card') {
      if (!cardGatewayReady) {
        setCheckoutError(
          isAr
            ? '⚠️ بوابة الدفع بالبطاقة غير مفعلة حالياً.'
            : '⚠️ Kartla ödeme şu anda aktif değil.'
        );
        return;
      }
      finalizeOrder('pending', isAr ? 'طلب جديد - بانتظار إتمام الدفع عبر بوابة الدفع' : 'Yeni sipariş - Ödeme ağ geçidi onayı bekleniyor');
      return;
    } else if (paymentMethod === 'bank') {
      if (enabledBankAccounts.length === 0) {
        setCheckoutError(
          isAr
            ? '⚠️ التحويل البنكي غير متاح حالياً. يرجى التواصل معنا على +905360618314'
            : '⚠️ Banka havalesi şu anda kullanılamıyor. Lütfen +905360618314 üzerinden iletişime geçin.'
        );
        return;
      }
      if (!bankSenderName.trim()) {
        setValidationErrors(prev => ({ ...prev, bankSenderName: true }));
        setCheckoutError(isAr ? '⚠️ يرجى إدخال اسم المرسل (صاحب الحساب المحول منه) لتأكيد المطابقة' : '⚠️ Lütfen havaleyi gerçekleştiren hesap sahibinin adını giriniz');
        setTimeout(() => {
          const firstErrorEl = document.querySelector('.border-red-500, .ring-red-500');
          if (firstErrorEl) {
            firstErrorEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }, 50);
        return;
      }
      const chosenBank = enabledBankAccounts.find(a => a.id === selectedBankAccountId) || enabledBankAccounts[0];
      const snapshot = {
        bankName: chosenBank.bankName,
        accountHolder: chosenBank.accountHolder,
        iban: chosenBank.iban,
        currency: chosenBank.currency
      };
      finalizeOrder(
        'pending',
        isAr
          ? `حوالة بنكية قيد المراجعة (صاحب الحساب المرسل: ${bankSenderName} | البنك المستلم: ${chosenBank.bankName} - ${formatTurkishIban(chosenBank.iban)} | رقم المعاملة: ${bankTrNo || 'غير مدخل'})`
          : `Onay bekleyen banka havalesi (Gönderen: ${bankSenderName} | Alıcı Banka: ${chosenBank.bankName} - ${formatTurkishIban(chosenBank.iban)} | İşlem No: ${bankTrNo || 'Belirtilmedi'})`,
        snapshot
      );
    } else if (paymentMethod === 'western') {
      if (!wuReady) {
        setCheckoutError(
          isAr
            ? '⚠️ الدفع عبر Western Union غير مفعل حالياً.'
            : '⚠️ Western Union ile ödeme şu anda aktif değil.'
        );
        return;
      }
      const wuErrors: Record<string, boolean> = {};
      if (!wuMtcn.trim() || wuMtcn.replace(/\D/g, '').length < 8) wuErrors.wuMtcn = true;
      if (!wuSenderName.trim()) wuErrors.wuSenderName = true;

      if (Object.keys(wuErrors).length > 0) {
        setValidationErrors(prev => ({ ...prev, ...wuErrors }));
        setCheckoutError(isAr ? '⚠️ يرجى إكمال بيانات حوالة ويسترن يونيون المحددة باللون الأحمر أولاً' : '⚠️ Lütfen kırmızı ile vurgulanmış Western Union bilgilerini doldurun');
        setTimeout(() => {
          const firstErrorEl = document.querySelector('.border-red-500, .ring-red-500');
          if (firstErrorEl) {
            firstErrorEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }, 50);
        return;
      }
      finalizeOrder(
        'pending',
        isAr
          ? `حوالة Western Union قيد المراجعة (MTCN: ${wuMtcn} | المرسل: ${wuSenderName} | البلد: ${wuCountry} | المبلغ المرسل: ${wuAmount || 'غير محدد'})`
          : `Onay bekleyen Western Union (MTCN: ${wuMtcn} | Gönderen: ${wuSenderName} | Ülke: ${wuCountry} | Tutar: ${wuAmount || 'Belirtilmedi'})`
      );
    }
  };

  const finalizeOrder = async (
    status: PaymentStatus = 'pending',
    customNote?: string,
    selectedBankAccountSnapshot?: {
      bankName: string;
      accountHolder: string;
      iban: string;
      currency: string;
    }
  ) => {
    let hasResolved = false;
    let timeoutId: any = null;
    setIsProcessing(true);
    setCheckoutError('');

    const detailedAddressStr = `${address.trim() ? address.trim() + ' | ' : ''}حي ${neighborhood.trim()} - شارع ${street.trim()} - بناء ${buildingNo.trim()} - باب ${doorNo.trim()}`;

    // Linked session handling
    let loggedInUser = currentUser;
    if (!loggedInUser) {
      loggedInUser = {
        id: `USR-${Date.now()}`,
        name: fullName.trim(),
        email: `${phone.trim()}@alaa.com`,
        phone: phone.trim(),
        address: address.trim(),
        city: city,
        district: district,
        neighborhood: neighborhood.trim(),
        street: street.trim(),
        buildingNo: buildingNo.trim(),
        doorNo: doorNo.trim()
      };
      
      try {
        const storedUsers = localStorage.getItem('alaa_users');
        const usersList: User[] = storedUsers ? JSON.parse(storedUsers) : [];
        if (!usersList.some(u => u.phone === phone.trim())) {
          usersList.push(loggedInUser);
          localStorage.setItem('alaa_users', JSON.stringify(usersList));
        }
        localStorage.setItem('alaa_logged_in_user', JSON.stringify(loggedInUser));
        sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(loggedInUser));
        setCurrentUser(loggedInUser);
        window.dispatchEvent(new Event('alaa-user-changed'));
        
        saveUserToFirestore(loggedInUser).catch(err => {
          console.warn("Background user registration in Firestore failed/offline:", err);
        });
      } catch (err) {
        console.error("Error creating/saving automatic user:", err);
      }
    } else {
      const updatedUser = {
        ...loggedInUser,
        name: fullName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        city: city,
        district: district,
        neighborhood: neighborhood.trim(),
        street: street.trim(),
        buildingNo: buildingNo.trim(),
        doorNo: doorNo.trim()
      };
      localStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
      sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
      setCurrentUser(updatedUser);
      window.dispatchEvent(new Event('alaa-user-changed'));

      try {
        saveUserToFirestore(updatedUser).catch(err => {
          console.warn("Background user update in Firestore failed/offline:", err);
        });
      } catch (err) {
        console.error("Error updating user to Firestore:", err);
      }
    }

    const orderId = await generateUniqueOrderId();
    const cleanCustomer = fullName.trim().replace(/[^a-zA-Z0-9_\-\u0600-\u06FF]/g, '_');
    const cleanOrderId = orderId.replace('#', '');

    const processedItems = cart.map(item => {
      let finalFileName = item.fileName;
      if (item.fileName || item.fileUrl) {
        const origName = item.fileName || 'design.pdf';
        const cleanOriginal = origName.replace(/[^a-zA-Z0-9_.-]/g, '_');
        finalFileName = `${cleanOrderId}_${cleanCustomer}_${cleanOriginal}`;
      }
      return {
        ...item,
        price: getItemPrice(item),
        fileName: finalFileName
      };
    });

    const primaryFileItem = processedItems.find(i => i.fileUrl);
    const primaryDesignName = primaryFileItem?.fileName || `${cleanOrderId}_${cleanCustomer}_design.pdf`;

    const idempotencyKey = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : `ord_idem_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

    let idToken: string | null = null;
    let verifiedAuthUid: string | undefined = undefined;
    if (auth.currentUser) {
      try {
        idToken = await auth.currentUser.getIdToken();
        verifiedAuthUid = auth.currentUser.uid;
      } catch (tErr) {
        console.warn("Could not retrieve currentUser ID token:", tErr);
      }
    }

    const orderPayload: Record<string, any> = {
      id: orderId,
      idempotencyKey,
      userId: verifiedAuthUid || (currentUser?.id && !currentUser.id.startsWith('USR-') ? currentUser.id : undefined),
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
      paymentStatus: status,
      paymentMethod: paymentMethod,
      selectedBankAccountSnapshot: selectedBankAccountSnapshot || undefined,
      items: processedItems,
      couponCode: appliedCoupon || undefined,
      appliedCoupon: appliedCoupon || undefined,
      deliveryFee: deliveryFee,
      pointsDiscount: (verifiedAuthUid && useLoyaltyPoints) ? pointsDiscount : 0,
      settlementCurrency: 'TRY',
      displayCurrency: currency,
      displayExchangeRate:
        currency === 'USD'
          ? usdToTry
          : currency === 'EUR'
            ? eurToTry
            : currency === 'SYP'
              ? tryToSyp
              : 1,
      note: customNote || (isAr ? 'تم تأكيد الطلب بنجاح' : 'Sipariş başarıyla onaylandı'),
      invoiceId: `INV-${orderId.replace(/[^\d]/g, '')}`,
      proofDesignUrl: primaryFileItem?.fileUrl ? primaryFileItem.fileUrl : undefined,
      proofDesignName: primaryFileItem?.fileUrl ? primaryDesignName : undefined,
      ...(bankReceiptUrl ? { bankReceiptUrl } : {})
    };

    let newOrder: Order;
    try {
      const reqHeaders: Record<string, string> = {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey
      };
      if (idToken) {
        reqHeaders["Authorization"] = `Bearer ${idToken}`;
      }

      const createOrderRes = await fetch("/api/create-order", {
        method: "POST",
        headers: reqHeaders,
        body: JSON.stringify({ order: orderPayload })
      });

      if (!createOrderRes.ok) {
        const errData = await createOrderRes.json().catch(() => ({}));
        throw new Error(errData.error || (isAr ? 'فشل إنشاء الطلب على السيرفر' : 'Sunucuda sipariş oluşturulamadı'));
      }

      const createOrderData = await createOrderRes.json();
      if (!createOrderData.success || !createOrderData.order) {
        throw new Error(createOrderData.error || (isAr ? 'لم تتم استعادة بيانات الطلب من السيرفر' : 'Sunucudan sipariş verisi alınamadı'));
      }

      newOrder = createOrderData.order;
      const orderTrackingToken = createOrderData.trackingToken || newOrder.trackingToken;
      if (orderTrackingToken) {
        newOrder.trackingToken = orderTrackingToken;
        try {
          const storedTokens = JSON.parse(sessionStorage.getItem('alaa_guest_order_tokens') || '{}');
          const cleanKey = String(newOrder.id || '').replace('#', '').trim();
          storedTokens[cleanKey] = orderTrackingToken;
          storedTokens[newOrder.id] = orderTrackingToken;
          sessionStorage.setItem('alaa_guest_order_tokens', JSON.stringify(storedTokens));
        } catch (_) {}
      }

      // 🛡️ Provider-Agnostic Payment Session Initiation (when activeProvider !== 'none')
      if (paymentMethod === 'card') {
        const startHeaders: Record<string, string> = { "Content-Type": "application/json" };
        if (idToken) startHeaders["Authorization"] = `Bearer ${idToken}`;
        if (orderTrackingToken) startHeaders["x-order-token"] = orderTrackingToken;
        const startRes = await fetch("/api/payments/start", {
          method: "POST",
          headers: startHeaders,
          body: JSON.stringify({
            orderId: newOrder.id,
            token: orderTrackingToken,
            trackingToken: orderTrackingToken,
            saveCard: Boolean(verifiedAuthUid && saveCardForFuture),
            paymentMethodTokenId: selectedTokenMethodId || undefined
          })
        });
        const startData = await startRes.json().catch(() => ({}));
        if (!startRes.ok || !startData.success) {
          throw new Error(startData.error || (isAr ? 'بوابة الدفع غير مفعلة حالياً' : 'Ödeme ağ geçidi şu anda aktif değil'));
        }
        if (startData.redirectUrl) {
          window.location.href = startData.redirectUrl;
          return;
        }
        if (startData.embedHtml) {
          setProviderCheckoutEmbed({
            orderId: newOrder.id,
            provider: startData.provider || activeProvider,
            embedHtml: startData.embedHtml,
            redirectUrl: startData.redirectUrl
          });
          setIsProcessing(false);
          return;
        }
      }

      // Clear any stale local orders cache so Firestore remains the sole source of truth
      try {
        localStorage.removeItem('alaa_orders');
      } catch (_) {}

      // Update user loyalty points in local state (points are only awarded when paymentStatus === 'paid')
      if (currentUser) {
        const pointsEarned = newOrder.paymentStatus === 'paid' ? Math.max(10, Math.floor(newOrder.totalAmount * 0.05)) : 0;
        const ptsUsed = useLoyaltyPoints ? (Number(newOrder.pointsDiscount ?? pointsDiscount) || 0) * 10 : 0;
        const currentPts = currentUser.loyaltyPoints || 0;
        const newPtsBalance = Math.max(0, currentPts - ptsUsed + pointsEarned);

        const updatedUser: User = {
          ...currentUser,
          loyaltyPoints: newPtsBalance
        };
        setCurrentUser(updatedUser);
        localStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
        sessionStorage.setItem('alaa_logged_in_user', JSON.stringify(updatedUser));
      }

      // Trigger multi-channel real-time admin alert pipeline (Sound, Browser Popup, Telegram Bot, Resend Email)
      triggerNewOrderAlerts(newOrder).catch(alertErr => {
        console.error("Error dispatching real-time order alerts:", alertErr);
      });
      
      // Dispatch events for real-time local sync across panels
      window.dispatchEvent(new Event('order-placed'));
      window.dispatchEvent(new CustomEvent('alaa-purchase', { detail: { order: newOrder } }));

      // Clear carried coupon from sessionStorage after confirmed order creation
      try {
        sessionStorage.removeItem('alaa_checkout_coupon');
      } catch (_) {}

      // Construct WhatsApp message strictly from server-authoritative newOrder totals & items
      const confirmedItems = Array.isArray(newOrder.items) && newOrder.items.length > 0 ? newOrder.items : cart;
      const confirmedShipping = Number(newOrder.deliveryFee) || 0;
      const confirmedDiscount = Number(newOrder.discountAmount) || 0;
      const confirmedPointsDisc = Number(newOrder.pointsDiscount) || 0;
      let waMessage = '';
      if (isAr) {
        waMessage += `🔔 *طلب جديد من متجر العلاء ريكلام*\n\n`;
        waMessage += `📝 *تفاصيل العميل والطلب:*\n`;
        waMessage += `• *رقم الطلب:* ${newOrder.id}\n`;
        waMessage += `• *الاسم:* ${fullName.trim()}\n`;
        waMessage += `• *الهاتف:* ${phone.trim()}\n`;
        waMessage += `• *العنوان:* ${detailedAddressStr}\n`;
        waMessage += `• *طريقة الدفع:* ${paymentMethod === 'bank' ? 'حوالة بنكية محلية' : paymentMethod === 'card' ? 'بطاقة الائتمان' : 'حوالة Western Union'}\n\n`;
        
        waMessage += `📦 *المنتجات المطلوبة:*\n`;
        confirmedItems.forEach((item, index) => {
          const itemAuthoritativeTotal =
            typeof item.totalPrice === 'number'
              ? item.totalPrice
              : Math.round((Number(item.price) || 0) * Math.max(1, Number(item.quantity) || 1));
          waMessage += `*${index + 1}. ${item.productName}*\n`;
          if (item.variantName) waMessage += `   - *المواصفات:* ${item.variantName}\n`;
          if (item.width && item.height) waMessage += `   - *المقاس:* ${item.width} × ${item.height} سم\n`;
          waMessage += `   - *الكمية:* ${item.quantity}\n`;
          waMessage += `   - *السعر:* ${itemAuthoritativeTotal} TL\n`;
          if (item.fileUrl) waMessage += `   - *ملف التصميم:* ${item.fileUrl}\n`;
          if (item.note) waMessage += `   - *ملاحظة:* ${item.note}\n`;
          waMessage += `\n`;
        });
        if (confirmedShipping > 0) waMessage += `🚚 *الشحن:* ${confirmedShipping} TL\n`;
        else waMessage += `🚚 *الشحن:* مجاني (0 TL)\n`;
        if (confirmedDiscount > 0) waMessage += `🏷️ *خصم الكوبون:* -${confirmedDiscount} TL\n`;
        if (confirmedPointsDisc > 0) waMessage += `🎁 *خصم النقاط:* -${confirmedPointsDisc} TL\n`;
        waMessage += `💰 *المجموع الإجمالي:* *${newOrder.totalAmount} TL*\n\n`;
        waMessage += `📱 يرجى تأكيد استلام هذا الطلب والبدء بالتصميم والتجهيز في أقرب وقت. شكراً جزيلاً!`;
      } else {
        waMessage += `🔔 *Alaa Reklam Mağazasından Yeni Sipariş*\n\n`;
        waMessage += `📝 *Müşteri ve Sipariş Detayları:*\n`;
        waMessage += `• *Sipariş Kodu:* ${newOrder.id}\n`;
        waMessage += `• *Adı Soyadı:* ${fullName.trim()}\n`;
        waMessage += `• *Telefon:* ${phone.trim()}\n`;
        waMessage += `• *Adres:* ${detailedAddressStr}\n`;
        waMessage += `• *Ödeme Tipi:* ${paymentMethod === 'bank' ? 'Banka Havalesi' : paymentMethod === 'card' ? 'Kredi Kartı' : 'Western Union Havalesi'}\n\n`;
        
        waMessage += `📦 *Sipariş Edilen Ürünler:*\n`;
        confirmedItems.forEach((item, index) => {
          const itemAuthoritativeTotal =
            typeof item.totalPrice === 'number'
              ? item.totalPrice
              : Math.round((Number(item.price) || 0) * Math.max(1, Number(item.quantity) || 1));
          waMessage += `*${index + 1}. ${item.productName}*\n`;
          if (item.variantName) waMessage += `   - *Özellik:* ${item.variantName}\n`;
          if (item.width && item.height) waMessage += `   - *Ölçü:* ${item.width} × ${item.height} cm\n`;
          waMessage += `   - *Adet:* ${item.quantity}\n`;
          waMessage += `   - *Fiyat:* ${itemAuthoritativeTotal} TL\n`;
          if (item.fileUrl) waMessage += `   - *Tasarım Dosyası:* ${item.fileUrl}\n`;
          if (item.note) waMessage += `   - *Not:* ${item.note}\n`;
          waMessage += `\n`;
        });
        if (confirmedShipping > 0) waMessage += `🚚 *Kargo:* ${confirmedShipping} TL\n`;
        else waMessage += `🚚 *Kargo:* Ücretsiz (0 TL)\n`;
        if (confirmedDiscount > 0) waMessage += `🏷️ *Kupon İndirimi:* -${confirmedDiscount} TL\n`;
        if (confirmedPointsDisc > 0) waMessage += `🎁 *Puan İndirimi:* -${confirmedPointsDisc} TL\n`;
        waMessage += `💰 *Toplam Tutar:* *${newOrder.totalAmount} TL*\n\n`;
        waMessage += `📱 Lütfen bu siparişi onaylayıp tasarım ve üretime başlayın. Teşekkürler!`;
      }

      const whatsappNum = '905360618314';
      const waUrl = `https://wa.me/${whatsappNum}?text=${encodeURIComponent(waMessage)}`;
      setCompletedOrderWaLink({ orderId: newOrder.id, waUrl });
    } catch (err: any) {
      if (hasResolved) return;
      clearTimeout(timeoutId);
      hasResolved = true;
      console.error('Failed to create order on server:', err);
      setCheckoutError(sanitizeErrorMessage(err, lang));
      setIsProcessing(false);
      return;
    }

    if (hasResolved) return;
    clearTimeout(timeoutId);
    hasResolved = true;
    setIsProcessing(false);

    try {
      clearCart();
    } catch (postErr) {
      console.error('[POST-ORDER NAVIGATION ERROR] Failed clearing cart:', postErr);
    }

    try {
      localStorage.setItem('alaa_active_dashboard_tab', 'orders');
      window.dispatchEvent(new Event('order-placed'));
      window.dispatchEvent(new Event('alaa-user-changed'));
      triggerActionPopup({
        category: 'order',
        title: isAr ? 'تم تأكيد طلبك بنجاح!' : 'Siparişiniz Başarıyla Alındı!',
        message: isAr
          ? 'تم تسجيل طلبك في نظام علاء ريكلام وسيتواصل معك فريقنا للبدء بالتنفيذ.'
          : 'Siparişiniz Alaa Reklam sistemine başarıyla kaydedildi. Ekibimiz en kısa sürede sizinle iletişime geçecektir.',
        details: [
          {
            label: isAr ? 'رقم الطلب' : 'Sipariş No',
            value: String(newOrder.id || ''),
          },
          {
            label: isAr ? 'الإجمالي النهائي' : 'Toplam Tutar',
            value: `${newOrder.totalAmount} TL`,
          },
          {
            label: isAr ? 'طريقة الدفع' : 'Ödeme Yöntemi',
            value:
              paymentMethod === 'bank'
                ? (isAr ? 'حوالة بنكية محلية' : 'Banka Havalesi / EFT')
                : paymentMethod === 'card'
                  ? (isAr ? 'بطاقة ائتمان' : 'Kredi Kartı')
                  : 'Western Union',
          },
        ],
        confirmLabel: isAr ? 'حسناً، عرض تفاصيل الطلب' : 'Tamam, Siparişi Gör',
      });
    } catch (postErr) {
      console.error('[POST-ORDER NAVIGATION ERROR] Failed dispatching events:', postErr);
    }
  };

  if (completedOrderWaLink) {
    return (
      <div className="container mx-auto max-w-xl py-16 px-4 text-center font-sans">
        <div className="bg-white rounded-3xl border border-zinc-200 p-8 shadow-xl text-zinc-800 space-y-5">
          <div className="w-16 h-16 bg-emerald-50 border-2 border-emerald-200 text-emerald-600 rounded-2xl flex items-center justify-center text-3xl mx-auto shadow-xs">
            <i className="fas fa-check-circle"></i>
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-black text-zinc-900">
              {isAr ? `تم استلام طلبك بنجاح (#${completedOrderWaLink.orderId})` : `Siparişiniz Başarıyla Alındı (#${completedOrderWaLink.orderId})`}
            </h2>
            <p className="text-xs text-zinc-500 leading-relaxed max-w-md mx-auto">
              {isAr
                ? 'يمكنك الآن إرسال تفاصيل طلبك مباشرة إلى قسم الإنتاج والمبيعات عبر واتساب لتسريع تدقيق الملفات والبدء بالطباعة، أو الانتقال لمتابعة حالة الطلب من حسابك.'
                : 'Dosya kontrolünü ve baskı sürecini hızlandırmak için sipariş detaylarınızı WhatsApp üzerinden doğrudan üretim ekibimize gönderebilir veya siparişlerinizi takip edebilirsiniz.'}
            </p>
          </div>
          <div className="pt-2 flex flex-col gap-3 justify-center">
            <a
              href={completedOrderWaLink.waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-6 py-3.5 rounded-xl shadow-lg transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <i className="fab fa-whatsapp text-base"></i>
              <span>{isAr ? 'إرسال تفاصيل الطلب عبر واتساب (+90 536 061 83 14)' : 'Sipariş Detaylarını WhatsApp ile Gönder (+90 536 061 83 14)'}</span>
            </a>
            <button
              type="button"
              onClick={() => {
                setCompletedOrderWaLink(null);
                window.location.hash = '#/profile/orders';
                window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'orders' }));
                setPage('profile');
              }}
              className="w-full bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 font-bold text-xs px-5 py-3.5 rounded-xl transition cursor-pointer flex items-center justify-center gap-2"
            >
              <i className="fas fa-box"></i>
              <span>{isAr ? 'الانتقال إلى طلباتي ومتابعة التنفيذ' : 'Siparişlerime Git ve Takip Et'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="container mx-auto max-w-xl py-16 px-4 text-center font-sans">
        <div className="bg-white rounded-3xl border border-slate-200 p-8 shadow-xl text-slate-800 space-y-5">
          <div className="w-16 h-16 bg-amber-50 border-2 border-amber-200 text-amber-600 rounded-2xl flex items-center justify-center text-3xl mx-auto shadow-xs">
            <i className="fas fa-user-lock"></i>
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-black text-slate-900">
              {isAr ? 'يتطلب إتمام الشراء تسجيل الدخول' : 'Siparişi Tamamlamak İçin Giriş Yapın'}
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed max-w-md mx-auto">
              {isAr 
                ? 'الموقع في وضع العرض والتصفح للزوار غير المسجلين. لضمان حفظ طلبك وحسابك وإصدار الفواتير الرسمية، يرجى تسجيل الدخول أو إنشاء حساب جديد.' 
                : 'Ziyaretçiler için site önizleme modundadır. Siparişinizin kaydedilmesi ve faturanızın oluşturulması için lütfen önce giriş yapın.'}
            </p>
          </div>
          <div className="pt-2 flex flex-col sm:flex-row gap-3 justify-center">
            <button
              onClick={() => setPage('profile')}
              className="w-full sm:w-auto bg-orange-600 hover:bg-orange-700 text-white font-black text-xs px-6 py-3.5 rounded-xl shadow-lg transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <i className="fas fa-sign-in-alt"></i>
              {isAr ? 'تسجيل الدخول / حساب جديد' : 'Giriş Yap / Kaydol'}
            </button>
            <button
              onClick={() => setPage('shop')}
              className="w-full sm:w-auto bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-5 py-3.5 rounded-xl transition cursor-pointer flex items-center justify-center gap-2"
            >
              <i className="fas fa-shopping-bag"></i>
              {isAr ? 'العودة لتصفح المنتجات' : 'Ürünleri İncelemeye Devam Et'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="container mx-auto max-w-2xl py-16 px-4 text-center font-sans">
        <div className="w-20 h-20 bg-orange-50 text-orange-600 rounded-full flex items-center justify-center text-3xl mx-auto mb-6">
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
            className="w-full sm:w-auto bg-orange-600 hover:bg-orange-700 text-white font-extrabold text-xs px-6 py-3.5 rounded-xl shadow-lg transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <i className="fas fa-shopping-bag"></i>
            {isAr ? 'تصفح المتجر والأقسام' : 'Mağazayı ve Kategorileri İncele'}
          </button>
          <button
            onClick={() => setPage('cart-page')}
            className="w-full sm:w-auto bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-6 py-3.5 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <i className="fas fa-shopping-cart"></i>
            {isAr ? 'عربة التسوق' : 'Alışveriş Sepetim'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-[#fafafa] min-h-screen py-8 px-4 font-sans text-start relative">
      {toastMsg && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[9999] bg-zinc-950/95 text-white text-xs font-bold px-5 py-3 rounded-xl shadow-xl flex items-center gap-2 border border-zinc-800 backdrop-blur-md animate-slide-up">
          <i className="fas fa-check-circle text-emerald-400 text-sm"></i>
          <span>{toastMsg}</span>
        </div>
      )}
      {checkoutError && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[9999] bg-rose-950/95 text-white text-xs font-bold px-5 py-3.5 rounded-xl shadow-xl flex items-center gap-2.5 border border-rose-500/30 backdrop-blur-md animate-slide-up w-full max-w-xs">
          <i className="fas fa-exclamation-circle text-rose-400 text-sm shrink-0"></i>
          <span className="flex-1">{checkoutError}</span>
        </div>
      )}
      <div className="w-full max-w-[1680px] mx-auto">
        
        {/* Checkout Header */}
        <div className="bg-white rounded-2xl border border-zinc-200 p-5 mb-6 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-start">
            <span className="w-10 h-10 bg-zinc-950 text-white rounded-xl flex items-center justify-center font-bold text-sm shrink-0">
              <i className="fas fa-shield-alt"></i>
            </span>
            <div>
              <h1 className="font-extrabold text-base md:text-lg text-zinc-950 tracking-tight">
                {isAr ? 'معلومات التوصيل والدفع الآمن' : 'Teslimat ve Güvenli Ödeme'}
              </h1>
              <p className="text-xs text-zinc-500 mt-0.5">
                {isAr ? 'أدخل عنوان التوصيل واختر وسيلة الدفع لتأكيد طلبك مباشرة' : 'Teslimat adresini girin ve ödeme yöntemini seçerek siparişinizi onaylayın.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg shrink-0">
            <i className="fas fa-lock text-[11px]"></i>
            <span>{isAr ? 'دفع مشفر وآمن' : 'Güvenli Ödeme'}</span>
          </div>
        </div>

        {/* Main Grid Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* LEFT: Checkout Info (Delivery Address & Credit Card Inputs) */}
          <form onSubmit={handlePaymentSubmit} className="lg:col-span-8 space-y-6">
            
            {/* COLLAPSIBLE CART PREVIEW CARD (Visible for quick reference) */}
            <div className="bg-white rounded-2xl border border-zinc-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowCartSummary(!showCartSummary)}
                className="w-full p-4 bg-[#fafafa] hover:bg-zinc-100/70 border-b border-zinc-200/80 flex items-center justify-between transition cursor-pointer"
              >
                <div className="flex items-center gap-2 text-xs font-bold text-zinc-900">
                  <i className="fas fa-shopping-basket text-orange-600"></i>
                  <span>
                    {isAr 
                      ? `المنتجات في سلة التسوق الخاصة بي (${cart.length} منتجات)` 
                      : `Alışveriş Sepetimdeki Ürünler (${cart.length} Ürün)`}
                  </span>
                  <div className="flex -space-x-1.5 overflow-hidden ms-2">
                    {cart.slice(0, 4).map((item) => (
                      <img 
                        key={item.id}
                        src={getSafeImageSrc(item.image)} 
                        className="w-5 h-5 rounded-full border border-white object-cover shadow-xs" 
                        alt="" loading="lazy" decoding="async"  width={20} height={20}/>
                    ))}
                  </div>
                </div>
                <span className="text-slate-400 text-xs">
                  <i className={`fas ${showCartSummary ? 'fa-chevron-up' : 'fa-chevron-down'}`}></i>
                </span>
              </button>

              {showCartSummary && (
                <div className="p-4 divide-y divide-slate-100 space-y-3 bg-slate-50/40">
                  {cart.map((item) => (
                    <div key={item.id} className="pt-2 first:pt-0 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img src={getSafeImageSrc(item.image)} alt="" className="w-9 h-9 rounded-xl object-cover border border-slate-200 shrink-0"  loading="lazy" decoding="async" width={36} height={36}/>
                        <div className="truncate">
                          <span className="font-extrabold text-slate-800 block truncate">{item.nameAr || item.name}</span>
                          <span dir="ltr" className="text-[11px] text-slate-500 font-medium">{item.quantity} × {item.price} ₺</span>
                        </div>
                      </div>
                      <span dir="ltr" className="font-black text-slate-900 shrink-0">{item.price * item.quantity} ₺</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* SECTION 1: DELIVERY ADDRESS CARD */}
            <div className="bg-white rounded-3xl border border-slate-200/80 p-5 md:p-6 shadow-md space-y-4">
              <div className="border-b pb-3 border-slate-100 flex items-center justify-between">
                <div>
                  <h2 className="font-black text-sm md:text-base text-slate-800 flex items-center gap-2">
                    <i className="fas fa-map-marker-alt text-orange-500"></i>
                    <span>{isAr ? 'بيانات التوصيل والعنوان' : 'Teslimat ve Adres Bilgileri'}</span>
                  </h2>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {isAr ? 'يرجى إدخال عنوان الشحن والتوصيل بدقة' : 'Lütfen teslimat adresinizi eksiksiz girin'}
                  </p>
                </div>
              </div>

              <UnifiedAddressForm
                values={{
                  fullName: fullName,
                  phone: phone,
                  email: currentUser?.email || '',
                  countryCode: selectedCountryCode || 'TR',
                  city: city,
                  district: district,
                  neighborhood: neighborhood,
                  street: street,
                  buildingNo: buildingNo,
                  doorNo: doorNo,
                  fullAddress: address
                }}
                onChange={(updated) => {
                  setFullName(updated.fullName);
                  setPhone(updated.phone);
                  if (updated.countryCode) setSelectedCountryCode(updated.countryCode);
                  setCity(updated.city);
                  setDistrict(updated.district);
                  setNeighborhood(updated.neighborhood);
                  setStreet(updated.street || '');
                  setBuildingNo(updated.buildingNo || '');
                  setDoorNo(updated.doorNo || '');
                  setAddress(updated.fullAddress);
                }}
                lang={lang}
                showEmail={false}
              />

              {/* Same billing address checkbox */}
              <div className="pt-3 border-t border-slate-100 mt-2">
                <label className="flex items-center gap-2 cursor-pointer text-slate-600 text-xs text-start select-none">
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
            </div>

            {/* SECTION 2: PAYMENT METHOD (خيارات الدفع) */}
            <div className="bg-white rounded-3xl border border-zinc-200/80 p-5 md:p-6 shadow-md space-y-6 animate-fade-in">
              <div className="border-b pb-3 border-zinc-100">
                <h2 className="font-black text-sm md:text-base text-zinc-800 flex items-center gap-2">
                  <i className="fas fa-credit-card text-orange-500"></i>
                  {isAr ? 'طريقة وخيارات الدفع الآمنة' : 'Ödeme Seçenekleri'}
                </h2>
                <p className="text-[11px] text-zinc-400 mt-1">
                  {isAr 
                    ? 'اختر طريقة الدفع المناسبة لإتمام وتأكيد طلبك وتسهيل معالجة الطلبات والتصميم.' 
                    : 'Siparişinizi tamamlamak için en uygun ödeme seçeneğini belirtin.'}
                </p>
              </div>

              {paymentResultStatus && (
                <div className={`p-4 rounded-2xl border text-xs font-bold flex items-center justify-between ${
                  paymentResultStatus.paymentStatus === 'paid'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}>
                  <div>
                    {paymentResultStatus.paymentStatus === 'paid'
                      ? (isAr ? `✅ تم تأكيد دفع الطلب #${paymentResultStatus.orderId} بنجاح!` : `✅ #${paymentResultStatus.orderId} siparişi için ödeme onaylandı!`)
                      : (isAr ? `⏳ حالة الدفع للطلب #${paymentResultStatus.orderId}: ${paymentResultStatus.paymentStatus}` : `⏳ #${paymentResultStatus.orderId} ödeme durumu: ${paymentResultStatus.paymentStatus}`)}
                  </div>
                </div>
              )}

              {/* When NO payment method is enabled in Admin Settings */}
              {!hasAnyPaymentMethod ? (
                <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 text-start space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-orange-500 text-white flex items-center justify-center shrink-0 text-base">
                      <i className="fas fa-phone-alt"></i>
                    </div>
                    <div>
                      <h4 className="text-xs md:text-sm font-black text-zinc-900">
                        {isAr
                          ? 'تواصل معنا لإتمام الدفع وتأكيد الطلب مباشرة'
                          : 'Ödeme ve Sipariş Onayı İçin Bizimle İletişime Geçin'}
                      </h4>
                      <p className="text-[11px] text-zinc-600 mt-0.5">
                        {isAr
                          ? 'حسابات التحويل البنكي وبوابات الدفع قيد التحديث حالياً. يرجى التواصل مع فريق المبيعات مباشرة لتأكيد طلبك:'
                          : 'Banka hesaplarımız güncellenmektedir. Siparişinizi doğrudan onaylamak için satış ekibimizle iletişime geçin:'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <a
                      href="https://wa.me/905360618314"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs px-4 py-2.5 rounded-xl transition flex items-center gap-2"
                    >
                      <i className="fab fa-whatsapp"></i>
                      <span dir="ltr">+90 536 061 83 14</span>
                    </a>
                    <a
                      href="tel:+905360618314"
                      className="bg-orange-600 hover:bg-orange-700 text-white font-black text-xs px-4 py-2.5 rounded-xl transition flex items-center gap-2"
                    >
                      <i className="fas fa-phone"></i>
                      <span dir="ltr">+90 536 061 83 14</span>
                    </a>
                  </div>
                </div>
              ) : (
                <>
                  {/* PAYMENT METHOD TABS (Only enabled methods are shown) */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pb-2">
                    {enabledBankAccounts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMethod('bank');
                          setCheckoutError('');
                        }}
                        className={`p-3.5 rounded-2xl border text-center transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer ${paymentMethod === 'bank' ? 'border-orange-500 bg-orange-50/10 text-orange-600 font-extrabold shadow-sm' : 'border-zinc-100 text-zinc-500 hover:bg-zinc-50'}`}
                      >
                        <i className="fas fa-university text-sm md:text-base"></i>
                        <span className="text-[10px] md:text-xs font-black">{isAr ? 'حوالة بنكية' : 'Banka Havalesi'}</span>
                      </button>
                    )}

                    {wuReady && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMethod('western');
                          setCheckoutError('');
                        }}
                        className={`p-3.5 rounded-2xl border text-center transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer ${paymentMethod === 'western' ? 'border-orange-500 bg-orange-50/10 text-orange-600 font-extrabold shadow-sm' : 'border-zinc-100 text-zinc-500 hover:bg-zinc-50'}`}
                      >
                        <i className="fas fa-globe text-sm md:text-base"></i>
                        <span className="text-[10px] md:text-xs font-black">Western Union</span>
                      </button>
                    )}

                    {cardGatewayReady && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMethod('card');
                          setCheckoutError('');
                        }}
                        className={`p-3.5 rounded-2xl border text-center transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer ${paymentMethod === 'card' ? 'border-orange-500 bg-orange-50/10 text-orange-600 font-extrabold shadow-sm' : 'border-zinc-100 text-zinc-500 hover:bg-zinc-50'}`}
                      >
                        <i className="fas fa-credit-card text-sm md:text-base"></i>
                        <span className="text-[10px] md:text-xs font-black">{isAr ? 'بطاقة بنكية' : 'Banka / Kredi Kartı'}</span>
                      </button>
                    )}
                  </div>

                  {/* TAB 1: PROVIDER-AGNOSTIC EMBEDDED CARD CONTAINER (Only when cardGatewayReady) */}
                  {cardGatewayReady && paymentMethod === 'card' && (
                    <div className="space-y-4 animate-fade-in text-start">
                      <div className="p-5 bg-[#fafafa] text-zinc-900 rounded-2xl border border-zinc-200 space-y-4">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                              <i className="fas fa-lock text-base"></i>
                            </div>
                            <div>
                              <h4 className="text-sm font-bold text-zinc-950">
                                {isAr ? `الدفع الإلكتروني الآمن (${activeProvider.toUpperCase()})` : `Güvenli Online Ödeme (${activeProvider.toUpperCase()})`}
                              </h4>
                              <p className="text-xs text-zinc-600 mt-0.5 leading-relaxed">
                                {isAr
                                  ? 'تتم معالجة الدفع مباشرة داخل نافذة المزود الرسمية المشفرة دون تخزين أو تمرير بيانات البطاقة على خوادمنا.'
                                  : 'Ödeme işlemi kart bilgileriniz sunucularımıza iletilmeden doğrudan lisanslı ödeme sağlayıcısı üzerinden gerçekleştirilir.'}
                              </p>
                            </div>
                          </div>
                          {paymentMode === 'sandbox' && (
                            <span className="text-[10px] font-mono font-bold bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-1 rounded-lg">
                              SANDBOX
                            </span>
                          )}
                        </div>

                        {/* Tokenized Saved Cards Selector (Logged-in users only) */}
                        {Boolean(auth.currentUser) && tokenizedMethods.length > 0 && (
                          <div className="space-y-2 pt-3 border-t border-zinc-200">
                            <p className="text-xs font-bold text-zinc-700">
                              {isAr ? 'اختر بطاقة محفوظة (مشفرة لدى المزود):' : 'Kayıtlı Kart Seçin:'}
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {tokenizedMethods.map((tm) => (
                                <label
                                  key={tm.id}
                                  className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer text-xs transition ${
                                    selectedTokenMethodId === tm.id
                                      ? 'border-orange-600 bg-orange-50/70 text-zinc-950 font-bold'
                                      : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400'
                                  }`}
                                >
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="radio"
                                      name="tokenized_card"
                                      checked={selectedTokenMethodId === tm.id}
                                      onChange={() => setSelectedTokenMethodId(tm.id)}
                                      className="accent-orange-600"
                                    />
                                    <span className="font-mono font-bold uppercase tabular-nums">{tm.brand} •••• {tm.last4}</span>
                                  </div>
                                  <span className="text-[10px] font-mono text-zinc-500 tabular-nums">
                                    {String(tm.expMonth).padStart(2, '0')}/{String(tm.expYear).slice(-2)}
                                  </span>
                                </label>
                              ))}
                              <label
                                className={`flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer text-xs transition ${
                                  selectedTokenMethodId === ''
                                    ? 'border-orange-600 bg-orange-50/70 text-zinc-950 font-bold'
                                    : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400'
                                }`}
                              >
                                <input
                                  type="radio"
                                  name="tokenized_card"
                                  checked={selectedTokenMethodId === ''}
                                  onChange={() => setSelectedTokenMethodId('')}
                                  className="accent-orange-600"
                                />
                                <span>{isAr ? 'استخدام بطاقة جديدة عبر البوابة' : 'Yeni Kart Kullan'}</span>
                              </label>
                            </div>
                          </div>
                        )}

                        {/* Save Card Option (Only for authenticated users, hidden for guests) */}
                        {Boolean(auth.currentUser) && !selectedTokenMethodId && (
                          <label className="flex items-center gap-2 pt-3 border-t border-zinc-200 text-xs font-medium text-zinc-700 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={saveCardForFuture}
                              onChange={(e) => setSaveCardForFuture(e.target.checked)}
                              className="h-4 w-4 accent-orange-600 rounded"
                            />
                            <span>
                              {isAr ? 'احفظ بطاقتي للمرات القادمة (عبر رمز مشفر لدى المزود)' : 'Kartımı sonraki alışverişler için güvenle sakla'}
                            </span>
                          </label>
                        )}
                      </div>

                      {providerCheckoutEmbed?.embedHtml && (() => {
                        const safeSrc =
                          (providerCheckoutEmbed.redirectUrl && isTrustedPaymentUrl(providerCheckoutEmbed.redirectUrl)
                            ? providerCheckoutEmbed.redirectUrl
                            : null) ||
                          extractSafePaymentIframeUrl(providerCheckoutEmbed.embedHtml);
                        if (!safeSrc) return null;
                        return (
                          <div className="p-4 bg-white border border-zinc-200 rounded-2xl shadow-sm">
                            <iframe
                              src={safeSrc}
                              title="Secure Payment Gateway"
                              className="w-full min-h-[520px] border-0 rounded-xl"
                              sandbox="allow-forms allow-scripts allow-same-origin allow-top-navigation"
                            />
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* TAB 2: DYNAMIC BANK TRANSFER ACCOUNTS */}
                  {enabledBankAccounts.length > 0 && paymentMethod === 'bank' && (
                    <div className="space-y-5 animate-fade-in text-start">
                      <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-4 md:p-5 space-y-4">
                        <div className="flex justify-between items-center border-b pb-2.5 border-zinc-200">
                          <span className="text-xs font-extrabold text-zinc-700 flex items-center gap-1.5">
                            <i className="fas fa-university text-orange-600"></i>
                            <span>{isAr ? 'اختر الحساب البنكي الذي قمت بالتحويل إليه:' : 'Havale Yaptığınız Banka Hesabını Seçin:'}</span>
                          </span>
                        </div>

                        <div className="space-y-3 text-xs leading-relaxed">
                          {enabledBankAccounts.map((acc) => {
                            const formattedIban = formatTurkishIban(acc.iban);
                            const isSelected = (selectedBankAccountId || enabledBankAccounts[0]?.id) === acc.id;
                            const noteText = isAr ? acc.notesAr : acc.notesTr;
                            return (
                              <div
                                key={acc.id}
                                onClick={() => setSelectedBankAccountId(acc.id)}
                                className={`bg-white p-3.5 rounded-xl border space-y-2 transition cursor-pointer ${
                                  isSelected ? 'border-orange-500 ring-2 ring-orange-500/15' : 'border-zinc-200 hover:border-zinc-300'
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <label className="font-extrabold text-zinc-800 text-xs flex items-center gap-2 cursor-pointer">
                                    <input
                                      type="radio"
                                      name="selected_bank_account"
                                      checked={isSelected}
                                      onChange={() => setSelectedBankAccountId(acc.id)}
                                      className="accent-orange-500"
                                    />
                                    <i className="fas fa-university text-orange-500"></i>
                                    <span>{acc.bankName}</span>
                                  </label>
                                  <span className="text-[10px] bg-orange-100 text-orange-800 font-bold px-2.5 py-0.5 rounded-md font-mono">
                                    {acc.currency || 'TRY'}
                                  </span>
                                </div>

                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px] pt-1 border-t border-zinc-100">
                                  <span className="text-zinc-500">{isAr ? 'اسم صاحب الحساب:' : 'Hesap Sahibi:'}</span>
                                  <span className="font-bold text-zinc-900">{acc.accountHolder}</span>
                                </div>

                                <div className="flex items-center justify-between bg-zinc-50 p-2.5 rounded-lg border border-zinc-100 font-mono font-bold text-xs text-zinc-900">
                                  <span dir="ltr">{formattedIban}</span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      navigator.clipboard.writeText(acc.iban.replace(/\s+/g, ''));
                                      setToastMsg(isAr ? "✅ تم نسخ رقم الـ IBAN!" : "✅ IBAN kopyalandı!");
                                    }}
                                    className="bg-orange-600 hover:bg-orange-700 text-white text-[10px] font-sans font-bold px-2.5 py-1 rounded-md transition cursor-pointer"
                                  >
                                    {isAr ? 'نسخ IBAN' : 'Kopyala'}
                                  </button>
                                </div>

                                {noteText && (
                                  <p className="text-[11px] text-zinc-600 bg-amber-50/70 border border-amber-200/60 px-2.5 py-1.5 rounded-lg">
                                    {noteText}
                                  </p>
                                )}
                              </div>
                            );
                          })}

                          <div className="bg-orange-50 border border-orange-200/50 p-3 rounded-xl text-orange-800 text-[11px] font-medium flex items-start gap-2">
                            <i className="fas fa-lightbulb text-orange-600 mt-0.5 shrink-0"></i>
                            <span>{isAr 
                              ? 'هام جداً: يرجى كتابة اسم المستلم في وصف الحوالة (Açıklama) لسرعة تدقيق ومطابقة طلبك.' 
                              : 'Önemli: Havale açıklamasına mutlaka alıcı ismini yazınız.'}</span>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-4">
                        <div className="grid grid-cols-1 gap-4">
                          <div className="w-full">
                            <label className="block text-zinc-700 font-extrabold mb-1.5 text-xs">
                              {isAr ? 'اسم مرسل الحوالة الكامل:' : 'Gönderen Kişi Adı Soyadı:'}
                            </label>
                            <input
                              type="text"
                              value={bankSenderName}
                              onChange={(e) => setBankSenderName(e.target.value)}
                              placeholder={isAr ? 'اكتب اسمك كما يظهر في الحساب المحول منه' : 'Banka hesabındaki tam adınız'}
                              className={`w-full bg-zinc-50 hover:bg-zinc-100/50 focus:bg-white text-xs rounded-xl border p-3 outline-none focus:border-orange-500 transition ${
                                validationErrors.bankSenderName ? 'border-red-500 ring-2 ring-red-100 bg-red-50/30' : 'border-zinc-200'
                              }`}
                            />
                          </div>
                        </div>

                        <div className="space-y-2">
                          <span className="text-xs font-extrabold text-zinc-700 block">
                            {isAr ? 'رفع إيصال الدفع أو التحويل (اختياري لتسريع المطابقة):' : 'Ödeme Dekontu Yükle (İsteğe Bağlı):'}
                          </span>
                          
                          <div
                            onDragOver={(e) => { e.preventDefault(); setIsDragOverBank(true); }}
                            onDragLeave={() => setIsDragOverBank(false)}
                            onDrop={(e) => {
                              e.preventDefault();
                              setIsDragOverBank(false);
                              const files = e.dataTransfer.files;
                              if (files && files.length > 0 && !isUploadingReceipt) {
                                void handleReceiptUpload(files[0], 'bank');
                              }
                            }}
                            className={`border-2 border-dashed rounded-2xl p-6 text-center transition cursor-pointer flex flex-col items-center justify-center gap-2 ${isDragOverBank ? 'border-orange-500 bg-orange-50/10' : 'border-zinc-200 bg-zinc-50/20 hover:bg-zinc-50'}`}
                            onClick={() => {
                              if (isUploadingReceipt) return;
                              const input = document.getElementById('bank_receipt_file') as HTMLInputElement;
                              if (input) input.click();
                            }}
                          >
                            <input
                              id="bank_receipt_file"
                              type="file"
                              accept={ALLOWED_ATTACHMENT_ACCEPT}
                              disabled={isUploadingReceipt}
                              className="hidden"
                              onChange={(e) => {
                                const files = e.target.files;
                                if (files && files.length > 0) {
                                  void handleReceiptUpload(files[0], 'bank');
                                }
                              }}
                            />
                            {isUploadingReceipt ? (
                              <div className="flex flex-col items-center gap-2">
                                <i className="fas fa-spinner fa-spin text-2xl text-orange-600"></i>
                                <p className="text-xs font-bold text-zinc-700">
                                  {isAr ? 'جاري رفع الإيصال والتحقق منه...' : 'Dekont yükleniyor ve doğrulanıyor...'}
                                </p>
                              </div>
                            ) : bankReceiptUrl && bankReceiptPreview ? (
                              <div className="flex flex-col items-center gap-2">
                                <i className="fas fa-check-circle text-3xl text-emerald-600"></i>
                                <p className="text-xs font-bold text-zinc-800">{bankReceiptName}</p>
                                <p className="text-[10px] text-emerald-600 font-bold bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-100">
                                  {isAr ? 'تم رفع الإيصال وحفظه بنجاح' : 'Dekont başarıyla yüklendi'}
                                </p>
                              </div>
                            ) : (
                              <>
                                <i className="fas fa-cloud-upload-alt text-2xl text-zinc-400"></i>
                                <div className="text-xs">
                                  <p className="font-extrabold text-zinc-700">
                                    {isAr ? 'قم بسحب وإفلات ملف الإيصال هنا أو انقر للتصفح' : 'Dekont dosyasını sürükleyip bırakın veya seçin'}
                                  </p>
                                  <p className="text-[10px] text-zinc-400 mt-1">
                                    {isAr
                                      ? `الصيغ المدعومة: JPG, PNG, WebP, PDF (بحد أقصى ${MAX_ATTACHMENT_MB}MB)`
                                      : `Desteklenen formatlar: JPG, PNG, WebP, PDF (Maks ${MAX_ATTACHMENT_MB}MB)`}
                                  </p>
                                </div>
                              </>
                            )}
                          </div>
                          {receiptUploadError && (
                            <p className="text-xs font-bold text-rose-600 mt-1.5">{receiptUploadError}</p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 3: WESTERN UNION (Only when wuReady === true) */}
                  {wuReady && paymentMethod === 'western' && (
                    <div className="space-y-4 animate-fade-in text-start">
                      <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 space-y-2 text-xs">
                        <div className="font-black text-zinc-900 flex items-center gap-2">
                          <i className="fas fa-globe text-orange-500"></i>
                          <span>{isAr ? 'بيانات مستلم حوالة Western Union:' : 'Western Union Alıcı Bilgileri:'}</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                          <div className="bg-white p-2.5 rounded-xl border border-amber-200/70">
                            <span className="text-[10px] text-zinc-400 block">{isAr ? 'اسم المستلم:' : 'Alıcı Adı:'}</span>
                            <span className="font-black text-zinc-900">{wuConfig.recipientName}</span>
                          </div>
                          <div className="bg-white p-2.5 rounded-xl border border-amber-200/70">
                            <span className="text-[10px] text-zinc-400 block">{isAr ? 'الدولة:' : 'Ülke:'}</span>
                            <span className="font-black text-zinc-900">{wuConfig.country}</span>
                          </div>
                          <div className="bg-white p-2.5 rounded-xl border border-amber-200/70">
                            <span className="text-[10px] text-zinc-400 block">{isAr ? 'المدينة:' : 'Şehir:'}</span>
                            <span className="font-black text-zinc-900">{wuConfig.city}</span>
                          </div>
                        </div>
                        {(isAr ? wuConfig.notesAr : wuConfig.notesTr) && (
                          <p className="text-[11px] text-amber-900 pt-1">
                            {isAr ? wuConfig.notesAr : wuConfig.notesTr}
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-zinc-700 font-extrabold mb-1 text-xs">
                            {isAr ? 'رقم الحوالة (MTCN):' : 'MTCN Numarası:'}
                          </label>
                          <input
                            type="text"
                            value={wuMtcn}
                            onChange={(e) => setWuMtcn(e.target.value)}
                            placeholder="000-000-0000"
                            dir="ltr"
                            className={`w-full bg-zinc-50 text-xs rounded-xl border p-3 outline-none font-mono ${
                              validationErrors.wuMtcn ? 'border-red-500 bg-red-50/30' : 'border-zinc-200'
                            }`}
                          />
                        </div>
                        <div>
                          <label className="block text-zinc-700 font-extrabold mb-1 text-xs">
                            {isAr ? 'اسم المرسل الكامل:' : 'Gönderen Tam Adı:'}
                          </label>
                          <input
                            type="text"
                            value={wuSenderName}
                            onChange={(e) => setWuSenderName(e.target.value)}
                            className={`w-full bg-zinc-50 text-xs rounded-xl border p-3 outline-none ${
                              validationErrors.wuSenderName ? 'border-red-500 bg-red-50/30' : 'border-zinc-200'
                            }`}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* ⚖️ Turkey Legal Compliance Checkboxes */}
              <div className="bg-[#fafafa] rounded-xl p-4 border border-zinc-200 space-y-2.5 my-4 text-start">
                <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
                  <p className="text-xs text-zinc-900 font-bold flex items-center gap-1.5">
                    <i className="fas fa-check-circle text-emerald-600 text-xs"></i>
                    {isAr ? 'الموافقات والإقرارات القانونية:' : 'Yasal Onaylar ve Beyanlar:'}
                  </p>
                </div>

                <div className="space-y-2 text-[11px]">
                  {/* Unified Master Checkbox 1: Contract & KVKK */}
                  <label className="flex gap-2 text-zinc-700 leading-relaxed cursor-pointer select-none items-start text-start group">
                    <input
                      type="checkbox"
                      checked={legalSalesAccepted && legalKvkkAccepted}
                      onChange={(e) => {
                        setLegalSalesAccepted(e.target.checked);
                        setLegalKvkkAccepted(e.target.checked);
                      }}
                      className="h-4 w-4 mt-0.5 accent-emerald-600 border-zinc-300 rounded focus:ring-emerald-500 shrink-0 cursor-pointer"
                    />
                    <span className="font-semibold text-zinc-800">
                      {isAr ? (
                        <>
                          أوافق على <a href="#/legal/sales" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.stopPropagation(); }} className="underline font-bold text-orange-600 hover:text-orange-700">عقد البيع عن بعد</a>، <a href="#/legal/pre" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.stopPropagation(); }} className="underline font-bold text-orange-600 hover:text-orange-700">النموذج الأولي</a>، <a href="#/legal/delivery" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.stopPropagation(); }} className="underline font-bold text-orange-600 hover:text-orange-700">سياسة الشحن</a>، <a href="#/legal/payment" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.stopPropagation(); }} className="underline font-bold text-orange-600 hover:text-orange-700">سياسة الدفع</a>، و<a href="#/legal/kvkk" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.stopPropagation(); }} className="underline font-bold text-orange-600 hover:text-orange-700">بيان KVKK</a>.
                        </>
                      ) : (
                        <>
                          <a href="#/legal/sales" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.stopPropagation(); }} className="underline font-bold text-orange-600 hover:text-orange-700">Mesafeli Satış Sözleşmesi</a>, <a href="#/legal/pre" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.stopPropagation(); }} className="underline font-bold text-orange-600 hover:text-orange-700">Ön Bilgilendirme Formu</a>, <a href="#/legal/delivery" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.stopPropagation(); }} className="underline font-bold text-orange-600 hover:text-orange-700">Teslimat Politikası</a>, <a href="#/legal/payment" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.stopPropagation(); }} className="underline font-bold text-orange-600 hover:text-orange-700">Ödeme Politikası</a> ve <a href="#/legal/kvkk" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.stopPropagation(); }} className="underline font-bold text-orange-600 hover:text-orange-700">KVKK Aydınlatma Metnini</a> onaylıyorum.
                        </>
                      )}
                    </span>
                  </label>

                  {/* Unified Master Checkbox 2: Design Verification & Custom Print Policy */}
                  <label className="flex gap-2 text-zinc-700 leading-relaxed cursor-pointer select-none items-start text-start group">
                    <input
                      type="checkbox"
                      checked={legalDesignAccepted && legalReturnAccepted}
                      onChange={(e) => {
                        setLegalDesignAccepted(e.target.checked);
                        setLegalReturnAccepted(e.target.checked);
                      }}
                      className="h-4 w-4 mt-0.5 accent-emerald-600 border-zinc-300 rounded focus:ring-emerald-500 shrink-0 cursor-pointer"
                    />
                    <span className="font-semibold text-zinc-800">
                      {isAr ? (
                        <>
                          أقر بمراجعة التصميم وأعلم أن المنتجات المخصصة بالطباعة مستثناة من الإرجاع بعد بدء التصنيع (مادة 15/1-ب).
                        </>
                      ) : (
                        <>
                          Tasarım onayını ve kişiye özel baskılı ürünlerde cayma hakkı olmadığını kabul ediyorum.
                        </>
                      )}
                    </span>
                  </label>
                </div>
              </div>

              {checkoutError && (
                <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs leading-relaxed font-bold animate-shake flex items-start gap-2.5 mt-4">
                  <i className="fas fa-exclamation-circle text-sm shrink-0 mt-0.5"></i>
                  <div>{checkoutError}</div>
                </div>
              )}

            </div>

          </form>

          {/* RIGHT: STICKY ORDER SUMMARY (ملخص الطلب) */}
          <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-24">
            
            {/* STICKY CARD */}
            <div className="bg-white rounded-2xl border border-zinc-200 p-5 space-y-4">
              <h3 className="font-extrabold text-zinc-950 text-sm md:text-base border-b border-zinc-200 pb-3 flex items-center gap-2">
                <i className="fas fa-file-invoice text-orange-600"></i>
                {isAr ? 'ملخص الطلب والرسوم' : 'Sipariş Özeti'}
              </h3>

              {/* Estimated Delivery Date Banner */}
              <div className="bg-[#fafafa] border border-zinc-200/90 rounded-xl p-3.5 text-start">
                <ShippingDeliveryEstimateBox
                  isShipping={!(city || '').toLowerCase().includes('mersin') && !(city || '').toLowerCase().includes('مرسين')}
                  daysCount={deliveryEstimation.totalBusinessDays || 1}
                  deliveryDateStr={isAr ? deliveryEstimation.formattedDateAr : deliveryEstimation.formattedDateTr}
                  lang={lang}
                />
              </div>

              {/* Price Details */}
              <div className="space-y-3 text-xs text-zinc-600 border-b pb-4 border-zinc-200">
                <div className="flex justify-between items-center">
                  <span>{isAr ? 'المجموع الفرعي للمواد:' : 'Ürünlerin Toplamı:'}</span>
                  <span dir="ltr" className="tabular-nums font-bold text-zinc-950">{rawSubtotal} TL</span>
                </div>

                <div className="flex justify-between items-center">
                  <span>{isAr ? 'مبلغ الشحن والتوصيل:' : 'Kargo Toplamı:'}</span>
                  {isFreeShipping && cart && cart.length > 0 ? (
                    <span className="tabular-nums font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-lg border border-emerald-200">
                      {isAr ? 'شحن مجاني (0 TL)' : 'KARGO BEDAVA (0 TL)'}
                    </span>
                  ) : (
                    <span dir="ltr" className="tabular-nums font-bold text-zinc-950">{deliveryFee} TL</span>
                  )}
                </div>

                {appliedCoupon && effectiveDiscountValue > 0 && (
                  <div className="flex justify-between items-center text-orange-600 font-bold">
                    <span className="flex items-center gap-1.5">
                      <i className="fas fa-tag text-[10px]"></i>
                      <span>{isAr ? `كود خصم (${appliedCoupon}):` : `Kupon İndirimi (${appliedCoupon}):`}</span>
                    </span>
                    <span dir="ltr" className="tabular-nums">-{effectiveDiscountValue} TL</span>
                  </div>
                )}

                {useLoyaltyPoints && pointsDiscount > 0 && (
                  <div className="flex justify-between items-center text-amber-700 font-bold">
                    <span className="flex items-center gap-1.5">
                      <i className="fas fa-gift text-[10px]"></i>
                      <span>{isAr ? 'خصم نقاط الولاء:' : 'Sadakat Puan İndirimi:'}</span>
                    </span>
                    <span dir="ltr" className="tabular-nums">-{pointsDiscount} TL</span>
                  </div>
                )}
              </div>

              {/* Total Row (Always Settled in TRY) */}
              <div className="space-y-1.5 pt-1">
                <div className="flex justify-between items-center text-base font-extrabold text-zinc-950">
                  <span>{isAr ? 'الإجمالي النهائي (بالليرة التركية):' : 'Ödenecek Toplam (TRY):'}</span>
                  <span dir="ltr" className="text-xl text-orange-600 font-extrabold tabular-nums">{finalTotal} TL</span>
                </div>
                {currency !== 'TRY' && (
                  <div className="text-[11px] text-zinc-600 bg-zinc-50 border border-zinc-200/80 rounded-xl px-3 py-2 space-y-0.5 text-start">
                    <div className="flex justify-between items-center font-bold text-zinc-700">
                      <span>{isAr ? `المقابل التقريبي (${currency}):` : `Tahmini Karşılık (${currency}):`}</span>
                      <span dir="ltr" className="tabular-nums">≈ {formatPrice(finalTotal)}</span>
                    </div>
                    <p className="text-[10px] text-zinc-500 leading-relaxed">
                      {isAr
                        ? 'الأسعار بالعملات الأخرى تقريبية، يتم الدفع بالليرة التركية'
                        : 'Diğer para birimlerindeki fiyatlar tahminidir, ödeme Türk Lirası (TRY) ile yapılır'}
                    </p>
                  </div>
                )}
              </div>

              {/* Coupon input (Collapsible) */}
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
                      className="text-red-500 hover:text-red-700 font-bold text-xs cursor-pointer flex items-center gap-1"
                    >
                      <i className="fas fa-times text-[10px]"></i>
                      <span>{isAr ? 'إلغاء' : 'İptal Et'}</span>
                    </button>
                  </div>
                ) : !showCouponInput ? (
                  <button
                    type="button"
                    onClick={() => setShowCouponInput(true)}
                    className="w-full bg-white hover:bg-slate-50 border border-slate-200 rounded-xl py-2.5 px-4 text-center transition flex items-center justify-center gap-1.5 text-xs font-black text-orange-600 hover:text-orange-700 cursor-pointer shadow-2xs"
                  >
                    <span className="text-sm font-black">+</span>
                    <span>{isAr ? 'أدخل رمز الخصم' : 'İndirim Kuponu Gir'}</span>
                  </button>
                ) : (
                  <div className="bg-slate-50/80 border border-slate-200 rounded-xl p-3 space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-[11px] font-black text-slate-700">{isAr ? 'رمز الخصم' : 'Kupon Kodu'}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowCouponInput(false);
                          setCouponError('');
                        }}
                        className="text-[10px] text-slate-400 hover:text-slate-600 font-bold"
                      >
                        {isAr ? 'إغلاق ✕' : 'Kapat ✕'}
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value)}
                        placeholder={isAr ? "أدخل رمز الخصم" : "Kupon kodunu girin"}
                        className="flex-1 bg-white border border-slate-200 rounded-xl p-2.5 text-xs outline-none focus:border-orange-500 font-bold uppercase tracking-wider text-slate-800 placeholder:text-slate-400"
                      />
                      <button
                        type="button"
                        onClick={() => handleApplyCoupon()}
                        className="bg-orange-600 hover:bg-orange-700 text-white font-black text-xs px-4 py-2.5 rounded-xl transition shrink-0 cursor-pointer"
                      >
                        {isAr ? 'قدم' : 'Uygula'}
                      </button>
                    </div>
                    {couponError && <p className="text-[10px] text-red-500 font-bold">{couponError}</p>}
                  </div>
                )}
              </div>

              {/* Loyalty Points Interactive Toggle Box */}
              {userLoyaltyPoints > 0 && (
                <div className="bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-amber-500/10 border border-amber-300/80 rounded-2xl p-3.5 space-y-2 text-start">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center text-sm shrink-0">
                        <i className="fas fa-gift"></i>
                      </span>
                      <div>
                        <h4 className="font-extrabold text-slate-800 text-xs">
                          {isAr ? 'خصم النقاط' : 'Puan İndirimi Kullan'}
                        </h4>
                        <p className="text-slate-500 text-[11px] font-medium">
                          {isAr 
                            ? `رصيدك: ${userLoyaltyPoints} نقطة (خصم ${maxPointsDiscount} TL)` 
                            : `Bakiye: ${userLoyaltyPoints} puan (${maxPointsDiscount} TL İndirim)`}
                        </p>
                      </div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input 
                        type="checkbox" 
                        checked={useLoyaltyPoints} 
                        onChange={(e) => setUseLoyaltyPoints(e.target.checked)}
                        className="sr-only peer" 
                      />
                      <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                    </label>
                  </div>
                  {useLoyaltyPoints && pointsDiscount > 0 && (
                    <div className="text-xs font-extrabold text-amber-800 bg-amber-100/90 px-3 py-1.5 rounded-xl flex items-center justify-between">
                      <span>{isAr ? 'تم تطبيق خصم النقاط على الفاتورة:' : 'Faturaya Puan İndirimi Uygulandı:'}</span>
                      <span dir="ltr" className="font-mono text-sm text-amber-900">-{pointsDiscount} TL</span>
                    </div>
                  )}
                </div>
              )}



              {/* Submit Pay Button */}
              <button
                type="button"
                onClick={() => {
                  const form = document.querySelector('form');
                  if (form) {
                    form.requestSubmit();
                  }
                }}
                disabled={isProcessing || !allLegalAccepted || !hasAnyPaymentMethod}
                className="w-full bg-orange-600 hover:bg-orange-700 active:bg-orange-800 disabled:opacity-50 disabled:bg-zinc-300 disabled:text-zinc-500 disabled:cursor-not-allowed disabled:shadow-none text-white font-black py-4 px-6 rounded-2xl flex items-center justify-center gap-2.5 shadow-lg shadow-orange-600/10 hover:scale-[1.01] transform duration-150 text-sm cursor-pointer"
              >
                <i className="fas fa-shopping-basket text-base"></i>
                <span>
                  {isProcessing 
                    ? (isAr ? 'جاري معالجة الطلب...' : 'Sipariş İşleniyor...')
                    : (isAr ? 'تأكيد عربة المشتريات' : 'Siparişi Onayla')}
                </span>
              </button>

              {!allLegalAccepted && (
                <p className="text-[10px] text-center text-zinc-400 font-medium flex items-center justify-center gap-1">
                  <i className="fas fa-exclamation-triangle text-amber-500"></i>
                  <span>{isAr 
                    ? 'يرجى تفعيل جميع الموافقات والإقرارات القانونية الإلزامية أعلاه لتأكيد الطلب.' 
                    : 'Siparişi onaylamak için yukarıdaki tüm yasal onayları ve beyanları işaretlemelisiniz.'}</span>
                </p>
              )}
            </div>

          </div>

        </div>

      </div>

      {/* LOADER SPINNER OVERLAY */}
      {isProcessing && (
        <div className="fixed inset-0 z-[999999] bg-zinc-900/40 backdrop-blur-xs flex items-center justify-center">
          <div className="bg-white rounded-2xl p-6 shadow-2xl flex flex-col items-center gap-3 border border-zinc-100">
            <AnimatedOrbitalLoader size={38} className="text-orange-600" />
            <p className="text-xs font-bold text-zinc-700">
              {isAr ? 'جاري معالجة وتأكيد الطلب بأمان...' : 'Siparişiniz güvenle işleniyor...'}
            </p>
          </div>
        </div>
      )}

    </div>
  );
});
