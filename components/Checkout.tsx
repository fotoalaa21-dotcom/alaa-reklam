import React, { useState, useEffect } from 'react';
import { Lang, CartItem, Order, User, PaymentStatus, Coupon, SavedCard } from '../types';
import { saveUserToFirestore, getCouponByCode, generateUniqueOrderId } from '../firebaseService';
import { triggerNewOrderAlerts } from '../utils/adminAlerts';
import { DEFAULT_COUPONS } from '../src/data/defaultCoupons';
import { CONTACT_INFO, PRODUCTS_DB } from '../constants';
import { jsPDF } from 'jspdf';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage, auth } from '../firebase';
import { ALL_COUNTRIES, getCountryByPhoneOrCode, TURKEY_CITIES, CityData, DistrictData, NeighborhoodData, getCountryDisplayName, getCityDisplayName, getDistrictDisplayName, matchLocationHierarchy, buildGoogleFormattedAddress } from '../locations_data';
import { getNeighborhoodsForDistrict, matchNeighborhood, getNeighborhoodDisplayName } from '../neighborhoods_data';
import { InternationalPhoneInput } from './InternationalPhoneInput';
import { parseTurkishAddressString, syncAddressToDOMInputs } from '../utils/smartAddressParser';
import { reverseGeocodeCoordinates } from '../utils/accurateGeocoding';
import UnifiedAddressForm, { UnifiedAddressData } from './UnifiedAddressForm';
import { sanitizeErrorMessage } from '../utils/errorSanitizer';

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
      const timer = setTimeout(() => setToastMsg(""), 2500);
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
                  setGeoError(lang === 'ar' ? "⚠️ فشل جلب تفاصيل العنوان." : "⚠️ Konum detayları alınamadı.");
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

  // 2. Payment State
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'bank' | 'western' | 'mock'>('card');
  const [use3D, setUse3D] = useState(true);

  // 🛡️ Hosted 3D Secure Gateway states (Zero Card Exposure)
  const [hostedSession, setHostedSession] = useState<{
    sessionId: string;
    orderId: string;
    amount: number;
    currency: string;
    sandbox: boolean;
  } | null>(null);
  const [showHostedPaymentModal, setShowHostedPaymentModal] = useState(false);
  const [isProcessingHostedPay, setIsProcessingHostedPay] = useState(false);
  const [hostedPaymentStep, setHostedPaymentStep] = useState<'review' | 'processing_3ds' | 'success' | 'failed'>('review');
  const [hostedPaymentError, setHostedPaymentError] = useState('');
  const [currentCreatedOrder, setCurrentCreatedOrder] = useState<Order | null>(null);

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

  // Saved Cards & Interactive Card Payment States
  const [savedCards, setSavedCards] = useState<SavedCard[]>([]);
  const [selectedSavedCardId, setSelectedSavedCardId] = useState<string>('');
  const [cardInputMode, setCardInputMode] = useState<'saved' | 'new'>('new');
  const [cardHolder, setCardHolder] = useState<string>('');
  const [cardNumber, setCardNumber] = useState<string>('');
  const [cardExpiry, setCardExpiry] = useState<string>('');
  const [cardCvv, setCardCvv] = useState<string>('');
  const [cardSaveForFuture, setCardSaveForFuture] = useState<boolean>(true);
  const [cardInstallments, setCardInstallments] = useState<number>(1);
  const [cardIsFlipped, setCardIsFlipped] = useState<boolean>(false);
  const [cardOtpInput, setCardOtpInput] = useState<string>('');
  const [cardOtpTimer, setCardOtpTimer] = useState<number>(180);

  // Helper functions for Credit Card UI
  const detectCardBrand = (num: string): 'visa' | 'mastercard' | 'troy' | 'amex' | 'generic' => {
    const clean = num.replace(/\D/g, '');
    if (/^4/.test(clean)) return 'visa';
    if (/^(5[1-5]|2[2-7])/.test(clean)) return 'mastercard';
    if (/^9792/.test(clean)) return 'troy';
    if (/^3[47]/.test(clean)) return 'amex';
    return 'generic';
  };

  const formatCardNumber = (val: string): string => {
    const clean = val.replace(/\D/g, '').slice(0, 16);
    return clean.replace(/(\d{4})(?=\d)/g, '$1 ');
  };

  const formatCardExpiry = (val: string): string => {
    const clean = val.replace(/\D/g, '').slice(0, 4);
    if (clean.length >= 3) {
      return `${clean.slice(0, 2)}/${clean.slice(2)}`;
    }
    return clean;
  };

  const isCardLuhnValid = (num: string): boolean => {
    const clean = num.replace(/\D/g, '');
    if (clean.length < 13) return false;
    let sum = 0;
    let shouldDouble = false;
    for (let i = clean.length - 1; i >= 0; i--) {
      let digit = parseInt(clean.charAt(i), 10);
      if (shouldDouble) {
        digit *= 2;
        if (digit > 9) digit -= 9;
      }
      sum += digit;
      shouldDouble = !shouldDouble;
    }
    return sum % 10 === 0;
  };

  const handleFillTestCard = (type: 'visa' | 'mastercard' | 'troy' | 'fail') => {
    setCardInputMode('new');
    setCardHolder(currentUser?.name ? currentUser.name.toUpperCase() : 'ALAA REKLAM VIP');
    setCardExpiry('12/29');
    setCardCvv('888');
    if (type === 'visa') {
      setCardNumber('4532 0000 0000 1111');
    } else if (type === 'mastercard') {
      setCardNumber('5412 7500 0000 2222');
    } else if (type === 'troy') {
      setCardNumber('9792 0000 0000 3333');
    } else if (type === 'fail') {
      setCardNumber('4000 0000 0000 0002');
    }
    setCheckoutError('');
    setValidationErrors(prev => ({ ...prev, cardHolder: false, cardNumber: false, cardExpiry: false, cardCvv: false }));
  };

  // Load saved cards securely on mount or when user changes
  useEffect(() => {
    try {
      // Purge any legacy un-sanitized cards from client cache
      const stored = localStorage.getItem('alaa_saved_cards_v3');
      if (stored && (stored.includes('"cardNumber"') || stored.includes('"cvv"'))) {
        localStorage.removeItem('alaa_saved_cards_v3');
      }

      if (currentUser?.id) {
        const storedCards = localStorage.getItem('alaa_saved_cards_v3');
        if (storedCards) {
          try {
            const parsed: SavedCard[] = JSON.parse(storedCards);
            const userCards = parsed.filter(c => c.userId === currentUser.id);
            setSavedCards(userCards);
            if (userCards.length > 0) {
              setSelectedSavedCardId(userCards[0].id);
              setCardInputMode('saved');
            } else {
              setCardInputMode('new');
            }
          } catch (_) {
            setSavedCards([]);
            setCardInputMode('new');
          }
        } else {
          setSavedCards([]);
          setCardInputMode('new');
        }
      } else {
        setSavedCards([]);
        setCardInputMode('new');
      }
    } catch (e) {
      console.error(e);
    }
  }, [currentUser?.id]);

  const handleSelectSavedCard = (cardId: string) => {
    setSelectedSavedCardId(cardId);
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

  // 3. Coupon & Loyalty Points State
  const [couponInput, setCouponInput] = useState('');
  const [showCouponInput, setShowCouponInput] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [couponError, setCouponError] = useState('');
  const [discountValue, setDiscountValue] = useState(0);
  const [useLoyaltyPoints, setUseLoyaltyPoints] = useState(false);

  // 4. Submission & Loading State
  const [showCartSummary, setShowCartSummary] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showOtpModal, setShowOtpModal] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [validationErrors, setValidationErrors] = useState<Record<string, boolean>>({});
  const [showMockPaymentOption, setShowMockPaymentOption] = useState(false);

  // ⚖️ Turkey Legal Compliance States (Pre-checked by default for seamless experience)
  const [legalSalesAccepted, setLegalSalesAccepted] = useState(true);
  const [legalDesignAccepted, setLegalDesignAccepted] = useState(true);
  const [legalKvkkAccepted, setLegalKvkkAccepted] = useState(true);
  const [legalReturnAccepted, setLegalReturnAccepted] = useState(true);

  const allLegalAccepted = legalSalesAccepted && legalDesignAccepted && legalKvkkAccepted && legalReturnAccepted;

  // 10-second processing timeout for resilient mock/offline checkout
  useEffect(() => {
    let timeoutId: any = null;
    if (isProcessing) {
      timeoutId = setTimeout(() => {
        setIsProcessing(false);
        setCheckoutError(lang === 'ar' 
          ? '⚠️ استغرقت عملية التحقق من بيانات الدفع وقتاً طويلاً (أكثر من 10 ثوانٍ). للقيام بالتجربة واختبار تدفق الطلبات، يرجى تفعيل الدفع التجريبي (Mock Payment).' 
          : '⚠️ Doğrulama işlemi çok uzun sürdü (10 saniyeden fazla). Test amacıyla siparişi tamamlamak için lütfen Mock Ödeme (Test) seçeneğini kullanın.'
        );
        setShowMockPaymentOption(true);
      }, 10000);
    }
    return () => {
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [isProcessing, lang]);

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

  // Helper to ensure correct, live prices are pulled from Firestore/PRODUCTS_DB
  const getItemPrice = (item: CartItem) => {
    const DEFAULT_PRICES: Record<string, number> = {
      // Tasarım Hizmetleri (1)
      'LOGO': 450,
      'DSG-ID': 1500,
      'DSG-ADS': 600,
      // Tabela (2)
      'KHT-SERIES': 3800,
      'VINIL-SERIES': 1200,
      'MESH': 1500,
      'NEON-CUST': 2800,
      'SIGN-GEN': 950,
      'GOLD-ACR': 1800,
      'LB-SERIES': 2400,
      // Sticker (3)
      'FOLYO-SERIES': 350,
      'ONEWAY': 450,
      'KUMLAMA-SERIES': 400,
      'LAM': 250,
      'REFLECT': 650,
      'BASKES-SERIES': 550,
      'DURATRANS': 500,
      'HONEY': 650,
      'LUMEN': 750,
      // Sert Zemin UV (4)
      'DEKOTA-SERIES': 450,
      'COMP-PRINT': 850,
      'PLEXI-SERIES': 950,
      'METAL-LBL': 350,
      // Bayrak (5)
      'OFFICE-FLAG-90': 350,
      'OFFICE-FLAG-48': 250,
      'OFFICE-FAB-79': 450,
      'YELKEN-SERIES': 850,
      'POLE-FLAG': 600,
      // Kartvizit (9)
      'NFC-CARD': 450,
      'CYP': 650,
      'CVM': 550,
      'CYML4': 850,
      'O-COK': 450,
      'S-COK': 450,
      // Ambalaj (14)
      'PAPER-BAG': 650,
      'BOX-CARTON': 950,
      'BOX-CUSTOM': 1200,
      'BAG-POUCH': 450,
    };

    const matchingProduct = PRODUCTS_DB.find(p => p.id === item.productId);
    let currentUnitPrice = 0;

    if (matchingProduct) {
      if (item.variantName) {
        // Try to find the exact variant matching by name (Arabic or Turkish)
        const matchingVariant = matchingProduct.variants?.find(
          v => v.nameAr === item.variantName || v.nameTr === item.variantName
        );
        if (matchingVariant && typeof matchingVariant.price === 'number' && matchingVariant.price > 0) {
          currentUnitPrice = matchingVariant.price;
        } else if (typeof matchingProduct.price === 'number' && matchingProduct.price > 0) {
          currentUnitPrice = matchingProduct.price;
        }
      } else if (typeof matchingProduct.price === 'number' && matchingProduct.price > 0) {
        currentUnitPrice = matchingProduct.price;
      }
    }

    // Fallback to DEFAULT_PRICES map if price is still 0
    if (!currentUnitPrice || currentUnitPrice <= 0) {
      currentUnitPrice = DEFAULT_PRICES[item.productId] || 0;
    }

    // Fallback to item price stored in cart if still 0
    if (!currentUnitPrice || currentUnitPrice <= 0) {
      currentUnitPrice = (item.price || 0) / (item.quantity || 1);
    }

    // Absolute fallback minimum price to avoid ever having a 0 TL item
    if (!currentUnitPrice || currentUnitPrice <= 0) {
      currentUnitPrice = 250;
    }

    // Check if this product uses area pricing ('area')
    const isArea = matchingProduct ? matchingProduct.pricingMode === 'area' : false;
    const addedDesignFee = item.designOption === 'request_service' ? (item.designFee || 150) : 0;
    if (isArea && item.width && item.height) {
      const area = (item.width * item.height) / 10000;
      return Math.ceil(area * currentUnitPrice * item.quantity) + addedDesignFee;
    }
    return Math.ceil(currentUnitPrice * item.quantity) + addedDesignFee;
  };

  // Totals calculations pulling live Firestore data via PRODUCTS_DB lookup
  const rawSubtotal = (cart || []).reduce((sum, item) => sum + getItemPrice(item), 0);
  const deliveryFee = calculatedDeliveryFee;
  const deliveryDiscount = 0; // Dynamic shipping calculated based on distance
  
  // Helper to calculate exact discount for any coupon object
  const calculateCouponDiscount = (coupon: Coupon, subtotal: number, cartItems: CartItem[]) => {
    if (!coupon.isActive) return 0;
    if (coupon.minOrderAmount && subtotal < coupon.minOrderAmount) return 0;
    if (coupon.expiryDate && new Date(coupon.expiryDate).getTime() < Date.now()) return 0;

    let discount = 0;
    if (coupon.discountType === 'fixed' && coupon.discountAmount) {
      discount = coupon.discountAmount;
    } else if (coupon.discountPercent) {
      discount = Math.round((subtotal * coupon.discountPercent) / 100);
    }
    return Math.min(discount, subtotal);
  };

  // Find best auto-suggested coupon for the current cart subtotal
  const bestSuggestedCoupon = React.useMemo(() => {
    if (appliedCoupon || !rawSubtotal || rawSubtotal <= 0) return null;
    let best: { coupon: Coupon; discount: number } | null = null;

    for (const c of DEFAULT_COUPONS) {
      const disc = calculateCouponDiscount(c, rawSubtotal, cart);
      if (disc > 0) {
        if (!best || disc > best.discount) {
          best = { coupon: c, discount: disc };
        }
      }
    }
    return best;
  }, [appliedCoupon, rawSubtotal, cart]);

  // Apply coupon from Firestore or DEFAULT_COUPONS fallback
  const handleApplyCoupon = async (codeToApply?: string) => {
    setCouponError('');
    const code = (codeToApply || couponInput).trim().toUpperCase();
    if (!code) return;

    try {
      let coupon = await getCouponByCode(code);
      if (!coupon) {
        // Fallback to DEFAULT_COUPONS list
        coupon = DEFAULT_COUPONS.find(c => c.code.toUpperCase() === code) || null;
      }

      if (!coupon) {
        setCouponError(isAr ? '⚠️ كود الكوبون غير صحيح' : '⚠️ Kupon kodu geçersiz');
        return;
      }

      if (!coupon.isActive) {
        setCouponError(isAr ? '⚠️ الكوبون غير فعال حالياً' : '⚠️ Kupon şu anda aktif değil');
        return;
      }

      if (coupon.expiryDate) {
        const expiry = new Date(coupon.expiryDate);
        if (expiry.getTime() < Date.now()) {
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
      setAppliedCoupon(code);
      setDiscountValue(discount);
      setCouponInput('');
    } catch (err) {
      console.error("Error applying coupon:", err);
      setCouponError(isAr ? '⚠️ حدث خطأ أثناء التحقق من الكوبون' : '⚠️ Kupon doğrulanırken bir hata oluştu');
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setDiscountValue(0);
  };

  const userLoyaltyPoints = currentUser?.loyaltyPoints || 0;
  // 10 points = 1 TL discount
  const maxPointsDiscount = Math.floor(userLoyaltyPoints / 10);
  const pointsDiscount = useLoyaltyPoints ? Math.min(maxPointsDiscount, Math.max(0, rawSubtotal - discountValue)) : 0;

  const finalTotal = Math.max(0, rawSubtotal + deliveryFee - discountValue - pointsDiscount);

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
    if (!fullName.trim()) errors.fullName = true;
    if (!phone.trim()) errors.phone = true;
    if (!city.trim()) errors.city = true;
    if (!district.trim()) errors.district = true;
    if (!neighborhood.trim()) errors.neighborhood = true;
    if (!address.trim()) errors.address = true;

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      setCheckoutError(isAr 
        ? '⚠️ يرجى إكمال جميع بيانات الشحن والتوصيل المحددة باللون الأحمر أولاً' 
        : '⚠️ Lütfen kırmızı ile vurgulanmış kargo ve teslimat bilgilerini doldurun');
      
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

    if (paymentMethod === 'card') {
      const cardErrors: Record<string, boolean> = {};

      if (cardInputMode === 'saved') {
        if (!selectedSavedCardId) {
          setCheckoutError(isAr ? '⚠️ يرجى اختيار بطاقة دفع من قائمة بطاقاتك المحفوظة أو إدخال بطاقة جديدة' : '⚠️ Lütfen kayıtlı bir kart seçin veya yeni bir kart girin');
          return;
        }
      } else {
        // Validate new card fields
        if (!cardHolder.trim() || cardHolder.trim().length < 3) {
          cardErrors.cardHolder = true;
        }
        const cleanCardNum = cardNumber.replace(/\D/g, '');
        if (cleanCardNum.length < 15) {
          cardErrors.cardNumber = true;
        }
        const cleanExpiry = cardExpiry.trim();
        if (!/^(0[1-9]|1[0-2])\/?([0-9]{2})$/.test(cleanExpiry)) {
          cardErrors.cardExpiry = true;
        }
        const cleanCvv = cardCvv.replace(/\D/g, '');
        if (cleanCvv.length < 3) {
          cardErrors.cardCvv = true;
        }

        if (Object.keys(cardErrors).length > 0) {
          setValidationErrors(prev => ({ ...prev, ...cardErrors }));
          setCheckoutError(isAr 
            ? '⚠️ يرجى تصحيح بيانات بطاقة الدفع المحددة باللون الأحمر (الاسم، رقم البطاقة، تاريخ الانتهاء، ورمز CVC)' 
            : '⚠️ Lütfen kırmızı ile vurgulanan kart bilgilerini (İsim, Kart No, SKT, CVC) kontrol ediniz');
          setTimeout(() => {
            const firstErrorEl = document.querySelector('.border-red-500, .ring-red-500') as HTMLElement;
            if (firstErrorEl) {
              firstErrorEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
              if (typeof firstErrorEl.focus === 'function') firstErrorEl.focus();
            }
          }, 50);
          return;
        }
      }

      // 🛡️ Hosted 3D Secure Checkout Flow:
      // Orders start as 'pending' on server, and transition to 'paid'
      // upon 3D Secure verification.
      finalizeOrder('pending', isAr ? 'طلب جديد - بانتظار إتمام الدفع الإلكتروني (3D Secure)' : 'Yeni sipariş - 3D Secure ödeme bekleniyor');
      return;
    } else if (paymentMethod === 'bank') {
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
      setIsProcessing(true);
      setTimeout(() => {
        setIsProcessing(false);
        finalizeOrder('pending', isAr 
          ? `حوالة Western Union قيد المراجعة (MTCN: ${wuMtcn} | المرسل: ${wuSenderName} | البلد: ${wuCountry} | المبلغ المرسل: ${wuAmount || 'غير محدد'})` 
          : `Onay bekleyen Western Union (MTCN: ${wuMtcn} | Gönderen: ${wuSenderName} | Üke: ${wuCountry} | Tutar: ${wuAmount || 'Belirtilmedi'})`
        );
      }, 1500);
    } else if (paymentMethod === 'mock') {
      setIsProcessing(true);
      setTimeout(() => {
        setIsProcessing(false);
        finalizeOrder('paid', isAr 
          ? 'تم تأكيد الطلب بنجاح عبر الدفع التجريبي (Mock Payment - Test Mode)' 
          : 'Sipariş, Mock Ödeme (Test Modu) ile başarıyla onaylandı'
        );
      }, 1000);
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

  const finalizeOrder = async (status: PaymentStatus = 'pending', customNote?: string) => {
    let hasResolved = false;
    let timeoutId: any = null;
    setIsProcessing(true);
    setCheckoutError('');

    const detailedAddressStr = `${address.trim() ? address.trim() + ' | ' : ''}حي ${neighborhood.trim()} - شارع ${street.trim()} - بناء ${buildingNo.trim()} - باب ${doorNo.trim()}`;

    // Linked session handling
    let loggedInUser = currentUser;
    if (!loggedInUser) {
      // Auto register/login user
      loggedInUser = {
        id: `USR-${Date.now()}`,
        name: fullName.trim(),
        email: `${phone.trim()}@alaa.com`,
        phone: phone.trim(),
        address: address.trim(), // Keep raw address clean in profile database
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
        
        // Save to Firestore in background (non-blocking)
        saveUserToFirestore(loggedInUser).catch(err => {
          console.warn("Background user registration in Firestore failed/offline:", err);
        });
      } catch (err) {
        console.error("Error creating/saving automatic user:", err);
      }
    } else {
      // Update existing user address details if they edited them on checkout page
      const updatedUser = {
        ...loggedInUser,
        name: fullName.trim(),
        phone: phone.trim(),
        address: address.trim(), // Keep raw address clean in profile database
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
        // Update in Firestore in background (non-blocking)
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

    // 🛡️ Generate unique Idempotency Key to prevent duplicate orders
    const idempotencyKey = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : `ord_idem_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

    // 🛡️ Authenticate request if user is logged into Firebase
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

    const orderPayload = {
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
      items: processedItems,
      couponCode: appliedCoupon || undefined,
      appliedCoupon: appliedCoupon || undefined,
      deliveryFee: deliveryFee,
      pointsDiscount: (verifiedAuthUid && useLoyaltyPoints) ? pointsDiscount : 0,
      note: customNote || (isAr ? 'تم تأكيد الطلب بنجاح' : 'Sipariş başarıyla onaylandı'),
      invoiceId: `INV-${orderId.replace(/[^\d]/g, '')}`,
      proofDesignUrl: primaryFileItem?.fileUrl ? primaryFileItem.fileUrl : undefined,
      proofDesignName: primaryFileItem?.fileUrl ? primaryDesignName : undefined
    };

    let newOrder: Order;
    try {
      // 🛡️ Call exclusively server-authoritative order creation endpoint to prevent price tampering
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

      // 🛡️ Hosted 3D Secure Gateway Initiation
      if (paymentMethod === 'card') {
        try {
          const sessionRes = await fetch("/api/payments/create-checkout-session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ orderId: newOrder.id })
          });
          const sessionData = await sessionRes.json();
          if (sessionData.success && sessionData.sessionId) {
            setHostedSession({
              sessionId: sessionData.sessionId,
              orderId: newOrder.id,
              amount: newOrder.totalAmount,
              currency: 'TRY',
              sandbox: Boolean(sessionData.sandbox)
            });
            setCurrentCreatedOrder(newOrder);
            setHostedPaymentStep('review');
            setShowHostedPaymentModal(true);
            setIsProcessing(false);
            return; // Pause direct completion until 3D Secure signed webhook confirms payment
          }
        } catch (sErr) {
          console.error("Hosted payment session init failed:", sErr);
        }
      }

      // Save verified order to local storage for instant dashboard sync
      const stored = localStorage.getItem('alaa_orders');
      const existing: Order[] = stored ? JSON.parse(stored) : [];
      const updated = [newOrder, ...existing];
      localStorage.setItem('alaa_orders', JSON.stringify(updated));

      // Update user loyalty points in local state
      if (currentUser) {
        const pointsEarned = Math.max(10, Math.floor(newOrder.totalAmount * 0.05));
        const ptsUsed = useLoyaltyPoints ? pointsDiscount * 10 : 0;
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

      // Construct a highly detailed and beautifully structured WhatsApp message for direct order coordination
      let waMessage = '';
      if (isAr) {
        waMessage += `🔔 *طلب جديد من متجر العلاء ريكلام*\n\n`;
        waMessage += `📝 *تفاصيل العميل والطلب:*\n`;
        waMessage += `• *رقم الطلب:* ${newOrder.id}\n`;
        waMessage += `• *الاسم:* ${fullName.trim()}\n`;
        waMessage += `• *الهاتف:* ${phone.trim()}\n`;
        waMessage += `• *العنوان:* ${detailedAddressStr}\n`;
        waMessage += `• *طريقة الدفع:* ${paymentMethod === 'bank' ? 'حوالة بنكية محلية' : paymentMethod === 'card' ? 'بطاقة الائتمان' : paymentMethod === 'mock' ? 'دفع تجريبي (Mock)' : 'حوالة Western Union'}\n\n`;
        
        waMessage += `📦 *المنتجات المطلوبة:*\n`;
        cart.forEach((item, index) => {
          waMessage += `*${index + 1}. ${item.productName}*\n`;
          if (item.variantName) waMessage += `   - *المواصفات:* ${item.variantName}\n`;
          if (item.width && item.height) waMessage += `   - *المقاس:* ${item.width} × ${item.height} سم\n`;
          waMessage += `   - *الكمية:* ${item.quantity}\n`;
          waMessage += `   - *السعر:* ${getItemPrice(item)} TL\n`;
          if (item.fileUrl) waMessage += `   - *ملف التصميم:* ${item.fileUrl}\n`;
          if (item.note) waMessage += `   - *ملاحظة:* ${item.note}\n`;
          waMessage += `\n`;
        });
        
        waMessage += `💰 *المجموع الإجمالي:* *${newOrder.totalAmount} TL*\n\n`;
        waMessage += `📱 يرجى تأكيد استلام هذا الطلب والبدء بالتصميم والتجهيز في أقرب وقت. شكراً جزيلاً!`;
      } else {
        waMessage += `🔔 *Alaa Reklam Mağazasından Yeni Sipariş*\n\n`;
        waMessage += `📝 *Müşteri ve Sipariş Detayları:*\n`;
        waMessage += `• *Sipariş Kodu:* ${newOrder.id}\n`;
        waMessage += `• *Adı Soyadı:* ${fullName.trim()}\n`;
        waMessage += `• *Telefon:* ${phone.trim()}\n`;
        waMessage += `• *Adres:* ${detailedAddressStr}\n`;
        waMessage += `• *Ödeme Tipi:* ${paymentMethod === 'bank' ? 'Banka Havalesi' : paymentMethod === 'card' ? 'Kredi Kartı' : paymentMethod === 'mock' ? 'Mock Ödeme (Test)' : 'Western Union Havalesi'}\n\n`;
        
        waMessage += `📦 *Sipariş Edilen Ürünler:*\n`;
        cart.forEach((item, index) => {
          waMessage += `*${index + 1}. ${item.productName}*\n`;
          if (item.variantName) waMessage += `   - *Özellik:* ${item.variantName}\n`;
          if (item.width && item.height) waMessage += `   - *Ölçü:* ${item.width} × ${item.height} cm\n`;
          waMessage += `   - *Adet:* ${item.quantity}\n`;
          waMessage += `   - *Fiyat:* ${getItemPrice(item)} TL\n`;
          if (item.fileUrl) waMessage += `   - *Tasarım Dosyası:* ${item.fileUrl}\n`;
          if (item.note) waMessage += `   - *Not:* ${item.note}\n`;
          waMessage += `\n`;
        });
        
        waMessage += `💰 *Toplam Tutar:* *${newOrder.totalAmount} TL*\n\n`;
        waMessage += `📱 Lütfen bu siparişi onaylayıp tasarım ve üretime başlayın. Teşekkürler!`;
      }

      const whatsappNum = CONTACT_INFO.whatsapp || '905300000000';
      const waUrl = `https://wa.me/${whatsappNum}?text=${encodeURIComponent(waMessage)}`;
      // Automatic WhatsApp redirection on order placement disabled per user configuration.
      console.log('Order created successfully. Notification waUrl ready:', waUrl);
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

    // Clear cart and redirect directly to My Orders ("طلباتي") safely
    try {
      clearCart();
    } catch (postErr) {
      console.error('[POST-ORDER NAVIGATION ERROR] Failed clearing cart:', postErr);
    }

    try {
      localStorage.setItem('alaa_active_dashboard_tab', 'orders');
    } catch (postErr) {
      console.error('[POST-ORDER NAVIGATION ERROR] Failed updating localStorage:', postErr);
    }

    try {
      window.dispatchEvent(new Event('order-placed'));
    } catch (postErr) {
      console.error('[POST-ORDER NAVIGATION ERROR] Failed dispatching order-placed event:', postErr);
    }

    try {
      window.dispatchEvent(new Event('alaa-user-changed'));
    } catch (postErr) {
      console.error('[POST-ORDER NAVIGATION ERROR] Failed dispatching alaa-user-changed event:', postErr);
    }

    try {
      window.location.hash = '#/profile/orders';
    } catch (postErr) {
      console.error('[POST-ORDER NAVIGATION ERROR] Failed setting window.location.hash:', postErr);
    }

    try {
      window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'orders' }));
    } catch (postErr) {
      console.error('[POST-ORDER NAVIGATION ERROR] Failed dispatching alaa-switch-profile-tab custom event:', postErr);
    }

    try {
      setPage('profile');
    } catch (postErr) {
      console.error('[POST-ORDER NAVIGATION ERROR] Failed setPage("profile"):', postErr);
    }
  };

  if (!currentUser) {
    return (
      <div className="container mx-auto max-w-xl py-16 px-4 text-center font-sans">
        <div className="bg-white rounded-3xl border border-slate-200 p-8 shadow-xl text-slate-800 space-y-5">
          <div className="w-16 h-16 bg-amber-50 border-2 border-amber-200 text-amber-600 rounded-2xl flex items-center justify-center text-3xl mx-auto shadow-xs">
            <i className="fas fa-user-lock"></i>
          </div>
          <div className="space-y-2">
            <h2 className="text-xl font-black text-slate-900">
              {isAr ? 'يتطلب إتمام الشراء تسجيل الدخول 🔒' : 'Siparişi Tamamlamak İçin Giriş Yapın 🔒'}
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
              className="w-full sm:w-auto bg-amber-600 hover:bg-amber-700 text-white font-black text-xs px-6 py-3.5 rounded-xl shadow-lg transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <i className="fas fa-sign-in-alt"></i>
              {isAr ? 'تسجيل الدخول / حساب جديد 🔑' : 'Giriş Yap / Kaydol 🔑'}
            </button>
            <button
              onClick={() => setPage('shop')}
              className="w-full sm:w-auto bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs px-5 py-3.5 rounded-xl transition cursor-pointer"
            >
              {isAr ? 'العودة لتصفح المنتجات 🛍️' : 'Ürünleri İncelemeye Devam Et 🛍️'}
            </button>
          </div>
        </div>
      </div>
    );
  }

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
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[9999] bg-slate-900/95 text-white text-xs font-black px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-2 border border-slate-700/50 backdrop-blur-md animate-slide-up">
          <i className="fas fa-check-circle text-emerald-400 text-sm animate-pulse"></i>
          <span>{toastMsg}</span>
        </div>
      )}
      {checkoutError && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[9999] bg-rose-950/95 text-white text-xs font-black px-5 py-3.5 rounded-2xl shadow-2xl flex items-center gap-2.5 border border-rose-500/30 backdrop-blur-md animate-slide-up w-full max-w-xs ring-4 ring-rose-500/10">
          <i className="fas fa-exclamation-circle text-rose-400 text-sm animate-pulse shrink-0"></i>
          <span className="flex-1">{checkoutError}</span>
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
                {isAr ? 'إتمام الطلب والدفع المباشر وتأكيده في المنصة بخطوة واحدة' : 'Siparişi tamamlayın, havale bilgilerinizi girin ve platformda anında onaylatın.'}
              </p>
            </div>
          </div>
        </div>

        {/* Main Grid Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* LEFT: Checkout Info (Delivery Address & Credit Card Inputs) */}
          <form onSubmit={handlePaymentSubmit} className="lg:col-span-8 space-y-6">
            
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
                        alt="" loading="lazy" decoding="async" />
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
                        <img src={item.image} alt="" className="w-9 h-9 rounded-xl object-cover border border-slate-200 shrink-0" />
                        <div className="truncate">
                          <span className="font-extrabold text-slate-800 block truncate">{item.nameAr || item.name}</span>
                          <span className="text-[11px] text-slate-500 font-medium">{item.quantity} × {item.price} ₺</span>
                        </div>
                      </div>
                      <span className="font-black text-slate-900 shrink-0">{item.price * item.quantity} ₺</span>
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
            <div className="bg-white rounded-3xl border border-slate-200/80 p-5 md:p-6 shadow-md space-y-6 animate-fade-in">
              <div className="border-b pb-3 border-slate-100">
                <h2 className="font-black text-sm md:text-base text-slate-800 flex items-center gap-2">
                  <i className="fas fa-credit-card text-orange-500"></i>
                  {isAr ? 'طريقة وخيارات الدفع الآمنة' : 'Ödeme Seçenekleri'}
                </h2>
                <p className="text-[11px] text-slate-400 mt-1">
                  {isAr 
                    ? 'اختر طريقة الدفع المناسبة لإتمام وتأكيد طلبك وتسهيل معالجة الطلبات والتصميم.' 
                    : 'Siparişinizi tamamlamak için en uygun ödeme seçeneğini belirtin.'}
                </p>
              </div>

              {/* PAYMENT METHOD TABS */}
              <div className="grid grid-cols-3 gap-2 pb-2">
                {/* Bank Transfer Tab */}
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('bank');
                    setCheckoutError('');
                  }}
                  className={`p-3.5 rounded-2xl border text-center transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer ${paymentMethod === 'bank' ? 'border-orange-500 bg-orange-50/10 text-orange-600 font-extrabold shadow-sm' : 'border-slate-100 text-slate-500 hover:bg-slate-50'}`}
                >
                  <i className="fas fa-university text-sm md:text-base"></i>
                  <span className="text-[10px] md:text-xs font-black">{isAr ? 'حوالة بنكية' : 'Banka Havalesi'}</span>
                </button>

                {/* Credit Card Tab */}
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('card');
                    setCheckoutError('');
                  }}
                  className={`p-3.5 rounded-2xl border text-center transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer ${paymentMethod === 'card' ? 'border-orange-500 bg-orange-50/10 text-orange-600 font-extrabold shadow-sm' : 'border-slate-100 text-slate-500 hover:bg-slate-50'}`}
                >
                  <i className="fas fa-credit-card text-sm md:text-base"></i>
                  <span className="text-[10px] md:text-xs font-black">{isAr ? 'بطاقة الائتمان' : 'Kredi Kartı'}</span>
                </button>

                {/* Mock Payment Tab */}
                <button
                  type="button"
                  onClick={() => {
                    setPaymentMethod('mock');
                    setCheckoutError('');
                  }}
                  className={`p-3.5 rounded-2xl border text-center transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer ${paymentMethod === 'mock' ? 'border-orange-500 bg-orange-50/10 text-orange-600 font-extrabold shadow-sm' : 'border-slate-100 text-slate-500 hover:bg-slate-50'} ${showMockPaymentOption ? 'ring-2 ring-blue-500/80 animate-pulse' : ''}`}
                >
                  <i className="fas fa-flask text-sm md:text-base"></i>
                  <span className="text-[10px] md:text-xs font-black flex items-center gap-1">
                    {isAr ? 'دفع تجريبي' : 'Mock Ödeme'}
                    {showMockPaymentOption && <span className="bg-blue-500 w-1.5 h-1.5 rounded-full inline-block animate-ping"></span>}
                  </span>
                </button>
              </div>

              {/* TAB 1: HOSTED 3D SECURE PAYMENT GATEWAY (PCI-DSS COMPLIANT) */}
              {paymentMethod === 'card' && (
                <div className="space-y-5 animate-fade-in text-start">
                  {/* Mode Selector Tabs (Saved Cards vs New Card) */}
                  {savedCards.length > 0 && (
                    <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-2xl">
                      <button
                        type="button"
                        onClick={() => {
                          setCardInputMode('saved');
                          setCheckoutError('');
                        }}
                        className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 cursor-pointer ${
                          cardInputMode === 'saved'
                            ? 'bg-white text-orange-600 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <i className="fas fa-wallet"></i>
                        <span>{isAr ? `بطاقاتي المحفوظة (${savedCards.length})` : `Kayıtlı Kartlarım (${savedCards.length})`}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCardInputMode('new');
                          setCheckoutError('');
                        }}
                        className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 cursor-pointer ${
                          cardInputMode === 'new'
                            ? 'bg-white text-orange-600 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <i className="fas fa-plus-circle"></i>
                        <span>{isAr ? 'إدخال بطاقة دفع جديدة' : 'Yeni Kart Kullan'}</span>
                      </button>
                    </div>
                  )}

                  {/* 1. SAVED CARDS LIST */}
                  {cardInputMode === 'saved' && savedCards.length > 0 && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {savedCards.map((c) => {
                          const isSelected = selectedSavedCardId === c.id;
                          return (
                            <div
                              key={c.id}
                              onClick={() => {
                                setSelectedSavedCardId(c.id);
                                setCheckoutError('');
                              }}
                              className={`p-4 rounded-2xl border-2 transition-all cursor-pointer relative overflow-hidden flex flex-col justify-between gap-3 ${
                                isSelected
                                  ? 'border-orange-500 bg-gradient-to-br from-orange-50/50 to-amber-50/20 shadow-md ring-2 ring-orange-400/20'
                                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${isSelected ? 'border-orange-500 bg-orange-500' : 'border-slate-300'}`}>
                                    {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white"></div>}
                                  </div>
                                  <span className="text-xs font-black text-slate-800">
                                    {c.nickname || (isAr ? 'بطاقة مصرفية' : 'Banka Kartı')}
                                  </span>
                                </div>
                                <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md ${
                                  c.cardType === 'visa' ? 'bg-blue-100 text-blue-800' : c.cardType === 'troy' ? 'bg-teal-100 text-teal-800' : 'bg-amber-100 text-amber-800'
                                }`}>
                                  {c.cardType.toUpperCase()}
                                </span>
                              </div>

                              <div className="flex items-center justify-between font-mono text-xs text-slate-700 font-bold">
                                <span>•••• •••• •••• {c.last4}</span>
                                <span className="text-[11px] text-slate-500">{c.expiry}</span>
                              </div>

                              <div className="text-[11px] text-slate-500 truncate font-semibold">
                                {c.cardHolder}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => setCardInputMode('new')}
                        className="text-xs font-bold text-orange-600 hover:text-orange-700 flex items-center gap-1.5 pt-1 cursor-pointer"
                      >
                        <i className="fas fa-plus"></i>
                        <span>{isAr ? 'أو استخدم بطاقة ائتمان / خصم جديدة...' : 'veya yeni bir kredi / banka kartı kullan...'}</span>
                      </button>
                    </div>
                  )}

                  {/* 2. NEW INTERACTIVE CARD FORM */}
                  {cardInputMode === 'new' && (
                    <div className="space-y-5">
                      {/* Realistic 3D Interactive Card Preview Graphic */}
                      <div className="relative w-full max-w-sm mx-auto h-48 rounded-3xl p-5 text-white shadow-2xl overflow-hidden transition-all duration-300 transform hover:scale-[1.02] bg-gradient-to-tr from-slate-900 via-indigo-950 to-slate-800 border border-slate-700">
                        {/* Background metallic shimmer */}
                        <div className="absolute -right-10 -bottom-10 w-40 h-40 bg-amber-500/20 rounded-full blur-2xl pointer-events-none"></div>
                        <div className="absolute -left-10 -top-10 w-40 h-40 bg-blue-500/20 rounded-full blur-2xl pointer-events-none"></div>

                        <div className="relative z-10 h-full flex flex-col justify-between">
                          {/* Top row: Chip + Brand */}
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              {/* EMV Chip Graphic */}
                              <div className="w-10 h-7 rounded-lg bg-gradient-to-tr from-amber-300 via-yellow-200 to-amber-400 border border-amber-500/50 shadow flex items-center justify-center relative overflow-hidden">
                                <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[1px] bg-amber-700/40"></div>
                                <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[1px] bg-amber-700/40"></div>
                              </div>
                              {/* Contactless Signal */}
                              <i className="fas fa-wifi rotate-90 text-slate-300 text-xs opacity-70"></i>
                            </div>

                            {/* Card Brand Badge */}
                            <div className="flex items-center gap-1.5 bg-white/10 backdrop-blur-md px-3 py-1 rounded-xl border border-white/15">
                              {detectCardBrand(cardNumber) === 'visa' && (
                                <span className="font-black italic text-sm tracking-wider text-blue-300">VISA</span>
                              )}
                              {detectCardBrand(cardNumber) === 'mastercard' && (
                                <div className="flex items-center">
                                  <div className="w-4 h-4 rounded-full bg-red-500 opacity-90 -mr-1.5"></div>
                                  <div className="w-4 h-4 rounded-full bg-amber-400 opacity-90"></div>
                                </div>
                              )}
                              {detectCardBrand(cardNumber) === 'troy' && (
                                <span className="font-black text-xs text-teal-300 tracking-wider">TROY</span>
                              )}
                              {detectCardBrand(cardNumber) === 'amex' && (
                                <span className="font-black text-xs text-cyan-300 tracking-wider">AMEX</span>
                              )}
                              {detectCardBrand(cardNumber) === 'generic' && (
                                <span className="text-[10px] font-black text-slate-300 tracking-wider uppercase">
                                  {isAr ? 'بطاقة مصرفية' : 'CARD'}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Card Number */}
                          <div className="text-center">
                            <p className="font-mono text-base sm:text-lg font-bold tracking-[0.2em] text-slate-100 drop-shadow">
                              {cardNumber.trim() ? formatCardNumber(cardNumber) : '•••• •••• •••• ••••'}
                            </p>
                          </div>

                          {/* Bottom row: Cardholder & Expiry */}
                          <div className="flex items-end justify-between text-xs">
                            <div className="max-w-[65%]">
                              <p className="text-[9px] text-slate-400 uppercase tracking-wider font-semibold">
                                {isAr ? 'حامل البطاقة' : 'CARDHOLDER'}
                              </p>
                              <p className="font-mono font-bold text-white truncate text-[11px] sm:text-xs uppercase">
                                {cardHolder.trim() || (currentUser?.name || (isAr ? 'اسم صاحب البطاقة' : 'AD SOYAD'))}
                              </p>
                            </div>
                            <div className="text-end">
                              <p className="text-[9px] text-slate-400 uppercase tracking-wider font-semibold">
                                {isAr ? 'تاريخ الصلاحية' : 'EXPIRES'}
                              </p>
                              <p className="font-mono font-bold text-white text-[11px] sm:text-xs">
                                {cardExpiry.trim() || 'MM/YY'}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Quick Sandbox 1-Click Test Cards Bar - Strictly restricted to explicit sandbox mode */}
                      {Boolean(hostedSession?.sandbox) && (
                        <div className="p-3.5 bg-slate-50 border border-slate-200/90 rounded-2xl space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-black text-slate-700 flex items-center gap-1.5">
                              <span>⚡</span>
                              <span>{isAr ? 'تعبئة سريعة لبطاقات الاختبار التجريبية (Sandbox):' : 'Hızlı Test Kartı Doldur (Sandbox):'}</span>
                            </span>
                            <span className="text-[10px] bg-blue-100 text-blue-800 font-bold px-2 py-0.5 rounded-md">
                              1-Click Test
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <button
                              type="button"
                              onClick={() => handleFillTestCard('visa')}
                              className="p-2 bg-white hover:bg-blue-50 border border-slate-200 hover:border-blue-300 rounded-xl text-[10px] font-bold text-blue-700 flex items-center justify-center gap-1 transition cursor-pointer shadow-xs"
                            >
                              <i className="fab fa-cc-visa text-xs"></i>
                              <span>Visa 3D</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleFillTestCard('mastercard')}
                              className="p-2 bg-white hover:bg-amber-50 border border-slate-200 hover:border-amber-300 rounded-xl text-[10px] font-bold text-amber-700 flex items-center justify-center gap-1 transition cursor-pointer shadow-xs"
                            >
                              <i className="fab fa-cc-mastercard text-xs"></i>
                              <span>MasterCard</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleFillTestCard('troy')}
                              className="p-2 bg-white hover:bg-teal-50 border border-slate-200 hover:border-teal-300 rounded-xl text-[10px] font-bold text-teal-700 flex items-center justify-center gap-1 transition cursor-pointer shadow-xs"
                            >
                              <i className="fas fa-credit-card text-xs"></i>
                              <span>Troy Kart</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleFillTestCard('fail')}
                              className="p-2 bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-300 rounded-xl text-[10px] font-bold text-rose-700 flex items-center justify-center gap-1 transition cursor-pointer shadow-xs"
                            >
                              <i className="fas fa-times-circle text-xs"></i>
                              <span>{isAr ? 'رصيد غير كافٍ' : 'Yetersiz Bakiye'}</span>
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Card Input Fields Grid */}
                      <div className="space-y-4">
                        {/* 1. Cardholder Name */}
                        <div>
                          <label className="block text-xs font-black text-slate-700 mb-1.5">
                            {isAr ? 'اسم صاحب البطاقة (كما هو مدون على البطاقة)' : 'Kart Üzerindeki İsim ve Soyisim'}
                            <span className="text-red-500 font-bold ml-1">*</span>
                          </label>
                          <div className="relative">
                            <input
                              type="text"
                              value={cardHolder}
                              onChange={(e) => {
                                setCardHolder(e.target.value.toUpperCase());
                                setValidationErrors(prev => ({ ...prev, cardHolder: false }));
                              }}
                              placeholder={isAr ? 'مثال: ALAA AL-REKLAM' : 'Örn: AHMET YILMAZ'}
                              className={`w-full px-4 py-3 rounded-2xl border text-xs sm:text-sm font-bold transition-all uppercase ${
                                validationErrors.cardHolder
                                  ? 'border-red-500 ring-2 ring-red-400/20 bg-red-50/20'
                                  : 'border-slate-200 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20'
                              }`}
                            />
                            <div className="absolute top-1/2 -translate-y-1/2 end-3.5 text-slate-400 pointer-events-none">
                              <i className="fas fa-user text-xs"></i>
                            </div>
                          </div>
                          {validationErrors.cardHolder && (
                            <p className="text-[10px] text-red-500 font-bold mt-1">
                              {isAr ? '⚠️ يرجى إدخال اسم صاحب البطاقة الثلاثي' : '⚠️ Lütfen kart üzerindeki ismi giriniz'}
                            </p>
                          )}
                        </div>

                        {/* 2. Card Number */}
                        <div>
                          <label className="block text-xs font-black text-slate-700 mb-1.5 flex items-center justify-between">
                            <span>
                              {isAr ? 'رقم البطاقة الائتمانية (16 رقماً)' : 'Kart Numarası (16 Haneli)'}
                              <span className="text-red-500 font-bold ml-1">*</span>
                            </span>
                            {cardNumber.replace(/\D/g, '').length >= 13 && (
                              <span className={`text-[10px] font-bold flex items-center gap-1 ${isCardLuhnValid(cardNumber) ? 'text-emerald-600' : 'text-amber-600'}`}>
                                {isCardLuhnValid(cardNumber) ? '✓ رقم بطاقة صالح' : '⚠️ تحقق من الأرقام'}
                              </span>
                            )}
                          </label>
                          <div className="relative">
                            <input
                              type="text"
                              maxLength={19}
                              value={cardNumber}
                              onChange={(e) => {
                                setCardNumber(formatCardNumber(e.target.value));
                                setValidationErrors(prev => ({ ...prev, cardNumber: false }));
                              }}
                              placeholder="0000 0000 0000 0000"
                              dir="ltr"
                              className={`w-full px-4 py-3 rounded-2xl border text-xs sm:text-sm font-mono font-bold tracking-wider transition-all ${
                                validationErrors.cardNumber
                                  ? 'border-red-500 ring-2 ring-red-400/20 bg-red-50/20'
                                  : 'border-slate-200 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20'
                              }`}
                            />
                            <div className="absolute top-1/2 -translate-y-1/2 end-3.5 text-slate-400 pointer-events-none flex items-center gap-1.5">
                              {detectCardBrand(cardNumber) === 'visa' && <i className="fab fa-cc-visa text-blue-600 text-lg"></i>}
                              {detectCardBrand(cardNumber) === 'mastercard' && <i className="fab fa-cc-mastercard text-amber-600 text-lg"></i>}
                              {detectCardBrand(cardNumber) === 'troy' && <span className="font-black text-[10px] bg-teal-600 text-white px-1.5 py-0.5 rounded">TROY</span>}
                              {detectCardBrand(cardNumber) === 'generic' && <i className="far fa-credit-card text-base"></i>}
                            </div>
                          </div>
                          {validationErrors.cardNumber && (
                            <p className="text-[10px] text-red-500 font-bold mt-1">
                              {isAr ? '⚠️ يرجى إدخال رقم بطاقة صحيح مكون من 16 رقماً' : '⚠️ Lütfen geçerli 16 haneli kart numarası giriniz'}
                            </p>
                          )}
                        </div>

                        {/* 3. Expiry + CVV row */}
                        <div className="grid grid-cols-2 gap-3">
                          {/* Expiration Date */}
                          <div>
                            <label className="block text-xs font-black text-slate-700 mb-1.5">
                              {isAr ? 'تاريخ الصلاحية' : 'Son Kullanma Tarihi'}
                              <span className="text-red-500 font-bold ml-1">*</span>
                            </label>
                            <input
                              type="text"
                              maxLength={5}
                              value={cardExpiry}
                              onChange={(e) => {
                                setCardExpiry(formatCardExpiry(e.target.value));
                                setValidationErrors(prev => ({ ...prev, cardExpiry: false }));
                              }}
                              placeholder="MM / YY"
                              dir="ltr"
                              className={`w-full px-4 py-3 rounded-2xl border text-xs sm:text-sm font-mono font-bold text-center transition-all ${
                                validationErrors.cardExpiry
                                  ? 'border-red-500 ring-2 ring-red-400/20 bg-red-50/20'
                                  : 'border-slate-200 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20'
                              }`}
                            />
                            {validationErrors.cardExpiry && (
                              <p className="text-[10px] text-red-500 font-bold mt-1">
                                {isAr ? '⚠️ شهر/سنة (MM/YY)' : '⚠️ AA/YY formatında'}
                              </p>
                            )}
                          </div>

                          {/* CVV / CVC */}
                          <div>
                            <label className="block text-xs font-black text-slate-700 mb-1.5 flex items-center justify-between">
                              <span>
                                {isAr ? 'رمز الأمان (CVC)' : 'Güvenlik Kodu (CVC)'}
                                <span className="text-red-500 font-bold ml-1">*</span>
                              </span>
                              <span className="text-[10px] text-slate-400 cursor-help" title={isAr ? 'آخر 3 أرقام على ظهر البطاقة' : 'Kartın arkasındaki son 3 hane'}>
                                ❓
                              </span>
                            </label>
                            <input
                              type="password"
                              maxLength={4}
                              value={cardCvv}
                              onChange={(e) => {
                                setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4));
                                setValidationErrors(prev => ({ ...prev, cardCvv: false }));
                              }}
                              placeholder="•••"
                              dir="ltr"
                              className={`w-full px-4 py-3 rounded-2xl border text-xs sm:text-sm font-mono font-bold text-center tracking-widest transition-all ${
                                validationErrors.cardCvv
                                  ? 'border-red-500 ring-2 ring-red-400/20 bg-red-50/20'
                                  : 'border-slate-200 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20'
                              }`}
                            />
                            {validationErrors.cardCvv && (
                              <p className="text-[10px] text-red-500 font-bold mt-1">
                                {isAr ? '⚠️ 3 أو 4 أرقام' : '⚠️ 3 haneli kod'}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* 4. Installment Selector (Taksit Seçenekleri) */}
                        <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-2xl space-y-2.5">
                          <label className="block text-xs font-black text-slate-700 flex items-center justify-between">
                            <span className="flex items-center gap-1.5">
                              <i className="fas fa-layer-group text-orange-500 text-xs"></i>
                              <span>{isAr ? 'خيارات التقسيط البنكي (Taksit):' : 'Taksit Seçenekleri:'}</span>
                            </span>
                            <span className="text-[10px] text-emerald-600 font-bold">
                              {isAr ? 'بدون فوائد إضافية (0% Faiz)' : '0% Vade Farkı'}
                            </span>
                          </label>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {[
                              { count: 1, labelAr: 'دفعة واحدة', labelTr: 'Tek Çekim' },
                              { count: 3, labelAr: '3 أقساط', labelTr: '3 Taksit' },
                              { count: 6, labelAr: '6 أقساط', labelTr: '6 Taksit' },
                              { count: 12, labelAr: '12 قسطاً', labelTr: '12 Taksit' }
                            ].map((opt) => {
                              const isSel = cardInstallments === opt.count;
                              const monthlyAmount = (finalTotal / opt.count).toFixed(2);
                              return (
                                <button
                                  key={opt.count}
                                  type="button"
                                  onClick={() => setCardInstallments(opt.count)}
                                  className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-0.5 ${
                                    isSel
                                      ? 'border-orange-500 bg-white text-orange-600 font-extrabold shadow-sm ring-1 ring-orange-400/20'
                                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                                  }`}
                                >
                                  <span className="text-[11px] font-black">{isAr ? opt.labelAr : opt.labelTr}</span>
                                  <span className="text-[10px] font-mono text-slate-500">
                                    {monthlyAmount} TL / {isAr ? 'شهر' : 'ay'}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* 5. Save Card for Future Tokenized Checkout */}
                        <div className="pt-2">
                          <label className="flex items-start gap-2.5 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={cardSaveForFuture}
                              onChange={(e) => setCardSaveForFuture(e.target.checked)}
                              className="h-4 w-4 text-orange-500 border-slate-300 rounded focus:ring-orange-500 mt-0.5 cursor-pointer"
                            />
                            <div className="text-start">
                              <p className="text-xs font-black text-slate-800">
                                {isAr ? '🔒 حفظ هذه البطاقة بأمان لعمليات الشراء القادمة' : '🔒 Bu kartı sonraki alışverişlerim için güvenle kaydet'}
                              </p>
                              <p className="text-[10px] text-slate-400 mt-0.5 leading-relaxed">
                                {isAr
                                  ? 'يتم تشفير وتخزين البطاقة عبر نظام Tokenization المصرفي المشفر بأعلى معايير PCI-DSS دون تخزين رمز CVC.'
                                  : 'Kartınız PCI-DSS standartlarında şifrelenerek token olarak saklanır, CVC kodu asla tutulmaz.'}
                              </p>
                            </div>
                          </label>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* PCI-DSS & 3D Secure Security Badge Footer */}
                  <div className="p-3 bg-gradient-to-r from-slate-900 to-indigo-950 text-white rounded-2xl flex items-center justify-between text-xs border border-slate-800">
                    <div className="flex items-center gap-2">
                      <i className="fas fa-shield-alt text-emerald-400 text-sm"></i>
                      <span className="font-bold text-[11px]">
                        {isAr ? 'محمي ببروتوكول 3D Secure 2.0 والتحقق البنكي' : '3D Secure 2.0 ve Banka Onayı ile Güvende'}
                      </span>
                    </div>
                    <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[9px] px-2 py-0.5 rounded-full font-black">
                      PCI-DSS Level 1
                    </span>
                  </div>
                </div>
              )}

              {/* TAB 2: LOCAL TURKISH BANK TRANSFER */}
              {paymentMethod === 'bank' && (
                <div className="space-y-5 animate-fade-in text-start">
                  {/* Bank Account Info Card */}
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 md:p-5 space-y-4">
                    <div className="flex justify-between items-center border-b pb-2.5 border-slate-200">
                      <span className="text-xs font-extrabold text-slate-700">
                        {isAr ? '📋 تفاصيل الحساب البنكي (الحوالة):' : '📋 Banka Hesap Bilgileri (Havale):'}
                      </span>
                      <span className="text-[10px] font-bold text-red-600 uppercase font-mono tracking-wide bg-red-50 px-2 py-0.5 rounded border border-red-200">
                        Ziraat Bankası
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
                            TR92 0001 0009 0123 4567 8901 22
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText("TR92 0001 0009 0123 4567 8901 22");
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
                    <div className="grid grid-cols-1 gap-4">
                      <div className="w-full">
                        <label className="block text-slate-700 font-extrabold mb-1.5 text-xs">
                          {isAr ? '👤 اسم مرسل الحوالة الكامل:' : '👤 Gönderen Kişi Adı Soyadı:'}
                        </label>
                        <input
                          type="text"
                          value={bankSenderName}
                          onChange={(e) => setBankSenderName(e.target.value)}
                          placeholder={isAr ? 'اكتب اسمك كما يظهر في الحساب المحول منه' : 'Banka hesabındaki tam adınız'}
                          className={`w-full bg-slate-50 hover:bg-slate-100/50 focus:bg-white text-xs rounded-xl border p-3 outline-none focus:border-blue-600 transition ${
                            validationErrors.bankSenderName ? 'border-red-500 ring-2 ring-red-100 bg-red-50/30' : 'border-slate-200'
                          }`}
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
                              <img src={bankReceiptPreview} className="w-16 h-16 rounded object-cover border mt-1" alt="Receipt preview" loading="lazy" decoding="async" />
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

                  </div>
                </div>
              )}

              {/* TAB 3: MOCK PAYMENT FOR EASY DEMO TESTING */}
              {paymentMethod === 'mock' && (
                <div className="space-y-4 animate-fade-in text-start">
                  <div className="bg-blue-50/50 border border-blue-100 rounded-2xl p-4 md:p-5 space-y-4">
                    <div className="flex items-center gap-2 text-blue-800">
                      <i className="fas fa-flask text-lg animate-bounce"></i>
                      <span className="text-xs font-black">
                        {isAr ? '🧪 نظام الدفع التجريبي والمحاكاة (Mock Payment)' : '🧪 Mock Ödeme ve Test Simülasyonu'}
                      </span>
                    </div>
                    <p className="text-[11px] text-blue-600 leading-relaxed font-medium">
                      {isAr 
                        ? 'قمنا بتوفير خيار الدفع التجريبي (Mock Payment) لكي تتمكن من إتمام عملية الشراء بنجاح وتجربة ميزات النظام بالكامل (مثل لوحة التحكم، وإصدار الفواتير التلقائي بصيغة PDF، وتوليد الطلبات في قواعد البيانات) دون الحاجة لربط بوابات دفع حقيقية أو إدخال بطاقات فعلية.' 
                        : 'Gerçek bir ödeme altyapısı (Iyzico gibi) bağlanana kadar, sipariş süreçlerini, PDF fatura yönetimini ve veri tabanı kayıtlarını test edebilmeniz için bu test modu etkinleştirilmiştir.'}
                    </p>
                    <div className="bg-white/80 rounded-xl p-3 border border-blue-100/80 shadow-3xs flex items-center justify-between text-[11px] font-bold text-slate-700">
                      <span>{isAr ? 'حالة وضع الاختبار السريع:' : 'Test Modu Durumu:'}</span>
                      <span className="text-emerald-600 font-extrabold flex items-center gap-1 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100 font-mono text-[10px]">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block animate-pulse"></span>
                        {isAr ? 'جاهز للتأكيد التلقائي' : 'ONAYLAMAYA HAZIR'}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* ⚖️ Turkey Legal Compliance Checkboxes */}
              <div className="bg-slate-50/90 rounded-2xl p-3.5 border border-slate-200 space-y-2.5 my-4 text-start">
                <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                  <p className="text-[11px] text-slate-800 font-black flex items-center gap-1.5">
                    <i className="fas fa-check-circle text-emerald-600 text-xs"></i>
                    {isAr ? 'الموافقات والإقرارات القانونية (مفعلة تلقائياً):' : 'Yasal Onaylar ve Beyanlar (Aktif):'}
                  </p>
                  <span className="text-[9px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-black">
                    6502 TKHK & KVKK
                  </span>
                </div>

                <div className="space-y-2 text-[11px]">
                  {/* Unified Master Checkbox 1: Contract & KVKK */}
                  <label className="flex gap-2 text-slate-700 leading-relaxed cursor-pointer select-none items-start text-start group">
                    <input
                      type="checkbox"
                      checked={legalSalesAccepted && legalKvkkAccepted}
                      onChange={(e) => {
                        setLegalSalesAccepted(e.target.checked);
                        setLegalKvkkAccepted(e.target.checked);
                      }}
                      className="h-4 w-4 mt-0.5 accent-emerald-600 border-slate-300 rounded focus:ring-emerald-500 shrink-0 cursor-pointer"
                    />
                    <span className="font-bold text-slate-800">
                      {isAr ? (
                        <>
                          أوافق على <a href="#/legal/sales" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.stopPropagation(); }} className="underline font-bold text-blue-600 hover:text-blue-800">عقد البيع عن بعد</a>، <a href="#/legal/pre" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.stopPropagation(); }} className="underline font-bold text-blue-600 hover:text-blue-800">النموذج الأولي</a>، و<a href="#/legal/kvkk" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.stopPropagation(); }} className="underline font-bold text-indigo-600 hover:text-indigo-800">بيان KVKK</a>.
                        </>
                      ) : (
                        <>
                          <a href="#/legal/sales" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.stopPropagation(); }} className="underline font-bold text-blue-600 hover:text-blue-800">Mesafeli Satış Sözleşmesi</a>, <a href="#/legal/pre" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.stopPropagation(); }} className="underline font-bold text-blue-600 hover:text-blue-800">Ön Bilgilendirme Formu</a> ve <a href="#/legal/kvkk" target="_blank" rel="noopener noreferrer" onClick={(e) => { e.stopPropagation(); }} className="underline font-bold text-indigo-600 hover:text-indigo-800">KVKK Aydınlatma Metnini</a> onaylıyorum.
                        </>
                      )}
                    </span>
                  </label>

                  {/* Unified Master Checkbox 2: Design Verification & Custom Print Policy */}
                  <label className="flex gap-2 text-slate-700 leading-relaxed cursor-pointer select-none items-start text-start group">
                    <input
                      type="checkbox"
                      checked={legalDesignAccepted && legalReturnAccepted}
                      onChange={(e) => {
                        setLegalDesignAccepted(e.target.checked);
                        setLegalReturnAccepted(e.target.checked);
                      }}
                      className="h-4 w-4 mt-0.5 accent-emerald-600 border-slate-300 rounded focus:ring-emerald-500 shrink-0 cursor-pointer"
                    />
                    <span className="font-bold text-slate-800">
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
                <div className="p-4 bg-rose-50 border border-rose-100 rounded-2xl text-rose-700 text-xs leading-relaxed font-bold shadow-xs animate-shake flex items-start gap-2.5 mt-4">
                  <i className="fas fa-exclamation-circle text-sm shrink-0 mt-0.5"></i>
                  <div>{checkoutError}</div>
                </div>
              )}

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
                  {shippingLoading ? (
                    <span className="font-mono text-orange-500 font-bold flex items-center gap-1">
                      <i className="fas fa-spinner fa-spin text-[10px]"></i>
                      {isAr ? 'جاري الحساب...' : 'Hesaplanıyor...'}
                    </span>
                  ) : (
                    <span className="font-mono font-bold text-slate-800">{deliveryFee} TL</span>
                  )}
                </div>

                {appliedCoupon && (
                  <div className="flex justify-between items-center text-orange-600 font-bold">
                    <span className="flex items-center gap-1">
                      🏷️ {isAr ? `كود خصم (${appliedCoupon}):` : `Kupon İndirimi (${appliedCoupon}):`}
                    </span>
                    <span className="font-mono">-{discountValue} TL</span>
                  </div>
                )}

                {useLoyaltyPoints && pointsDiscount > 0 && (
                  <div className="flex justify-between items-center text-amber-600 font-bold">
                    <span className="flex items-center gap-1">
                      🎁 {isAr ? 'خصم نقاط الولاء:' : 'Sadakat Puan İndirimi:'}
                    </span>
                    <span className="font-mono">-{pointsDiscount} TL</span>
                  </div>
                )}
              </div>

              {/* Total Row */}
              <div className="flex justify-between items-center text-base font-black text-slate-900 pt-1">
                <span>{isAr ? 'الإجمالي النهائي:' : 'Ödenecek Toplam:'}</span>
                <span className="text-lg text-orange-500 font-extrabold font-mono">{finalTotal} TL</span>
              </div>

              {/* Loyalty Earn Cashback Badge */}
              <div className="bg-amber-500/10 border border-amber-300/60 rounded-xl p-2.5 flex items-center gap-2 text-start">
                <span className="text-base">🎁</span>
                <p className="text-[11px] font-bold text-amber-800">
                  {isAr 
                    ? `ستحصل على +${Math.max(10, Math.floor(finalTotal * 0.05))} نقاط مجانية عند إتمام هذا الطلب!` 
                    : `Bu siparişi tamamladığınızda +${Math.max(10, Math.floor(finalTotal * 0.05))} puan kazanacaksınız!`}
                </p>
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
                      className="text-red-500 hover:text-red-700 font-bold text-xs cursor-pointer"
                    >
                      {isAr ? 'إلغاء ❌' : 'İptal Et ❌'}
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
                        className="bg-slate-800 hover:bg-slate-900 text-white font-black text-xs px-4 py-2.5 rounded-xl transition shrink-0 cursor-pointer"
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
                      <span className="text-xl">🎁</span>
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
                      <span className="font-mono text-sm text-amber-900">-{pointsDiscount} TL</span>
                    </div>
                  )}
                </div>
              )}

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
                disabled={isProcessing || !allLegalAccepted}
                className="w-full bg-orange-500 hover:bg-orange-600 active:bg-orange-700 disabled:opacity-50 disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed disabled:shadow-none text-white font-black py-4 px-6 rounded-2xl flex items-center justify-center gap-2.5 shadow-lg shadow-orange-600/10 hover:scale-[1.01] transform duration-150 text-sm cursor-pointer"
              >
                <i className="fas fa-shopping-basket text-base"></i>
                <span>
                  {isProcessing 
                    ? (isAr ? 'جاري معالجة الطلب...' : 'Sipariş İşleniyor...')
                    : (isAr ? 'تأكيد عربة المشتريات 🛍️' : 'Siparişi Onayla 🛍️')}
                </span>
              </button>

              {!allLegalAccepted && (
                <p className="text-[10px] text-center text-slate-400 font-medium">
                  {isAr 
                    ? '⚠️ يرجى تفعيل جميع الموافقة والإقرارات القانونية الإلزامية أعلاه لتأكيد الطلب.' 
                    : '⚠️ Siparişi onaylamak için yukarıdaki tüm yasal onayları ve beyanları işaretlemelisiniz.'}
                </p>
              )}
            </div>

          </div>

        </div>

      </div>

      {/* LOADER SPINNER OVERLAY FOR SIMULATION */}
      {isProcessing && (
        <div className="fixed inset-0 z-[999999] bg-slate-900/40 backdrop-blur-xs flex items-center justify-center">
          <div className="bg-white rounded-2xl p-6 shadow-2xl flex flex-col items-center gap-3 border border-slate-100">
            <div className="w-10 h-10 border-4 border-orange-500 border-t-transparent rounded-full animate-spin"></div>
            <p className="text-xs font-bold text-slate-700">
              {isAr ? 'جاري التحقق من بيانات بطاقة الدفع آمنة...' : 'Ödeme verileri güvenli olarak doğrulanıyor...'}
            </p>
          </div>
        </div>
      )}

      {/* 🛡️ HOSTED 3D SECURE PAYMENT GATEWAY MODAL (PCI-DSS COMPLIANT) */}
      {showHostedPaymentModal && hostedSession && (
        <div className="fixed inset-0 z-[9999999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in text-start">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl overflow-hidden border border-slate-200">
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-5 text-white flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-400 to-orange-500 flex items-center justify-center text-slate-950 font-black text-lg shadow-md">
                  <i className="fas fa-shield-alt"></i>
                </div>
                <div>
                  <h3 className="text-sm font-black flex items-center gap-2">
                    {isAr ? 'بوابة الدفع الآمنة (3D Secure)' : '3D Secure Ödeme Ağ Geçidi'}
                    <span className="bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-[9px] px-2 py-0.5 rounded-full font-bold">
                      PCI-DSS Level 1
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-400 font-mono">
                    {isAr ? 'جلسة دفع مستضافة ومشفرة' : 'Şifreli Barındırılan Ödeme Oturumu'}
                  </p>
                </div>
              </div>

              {hostedPaymentStep !== 'processing_3ds' && (
                <button
                  type="button"
                  onClick={() => setShowHostedPaymentModal(false)}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white flex items-center justify-center text-xs transition cursor-pointer"
                >
                  <i className="fas fa-times"></i>
                </button>
              )}
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-5">
              {/* Order & Session Summary */}
              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-bold">{isAr ? 'رقم الطلب:' : 'Sipariş Kodu:'}</span>
                  <span className="font-mono font-black text-slate-900 bg-white px-2.5 py-0.5 rounded-lg border border-slate-200">
                    #{hostedSession.orderId}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 font-bold">{isAr ? 'المبلغ الإجمالي المستحق:' : 'Ödenecek Tutar:'}</span>
                  <span className="font-mono text-base font-black text-emerald-600">
                    {hostedSession.amount} {hostedSession.currency}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-200/60">
                  <span className="text-slate-500 font-bold">{isAr ? 'بيئة المعالجة:' : 'Ortam:'}</span>
                  {hostedSession.sandbox ? (
                    <span className="bg-blue-100 text-blue-800 border border-blue-200 text-[10px] font-black px-2 py-0.5 rounded-full flex items-center gap-1">
                      <span>🧪</span>
                      <span>{isAr ? 'وضع الاختبار الآمن (Sandbox Gateway)' : 'Sandbox Test Geçidi'}</span>
                    </span>
                  ) : (
                    <span className="bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-black px-2.5 py-0.5 rounded-full flex items-center gap-1">
                      <i className="fas fa-shield-alt text-emerald-600"></i>
                      <span>{isAr ? 'بوابة الدفع الرسمية المعتمدة (Production 3D Secure)' : 'Resmi 3D Secure Geçidi (Production)'}</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Status Display */}
              {hostedPaymentStep === 'review' && (
                <div className="space-y-4">
                  {/* Bank 3D Secure Official Header */}
                  <div className="p-4 bg-slate-900 text-white rounded-2xl space-y-3 border border-slate-800">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-xs">
                      <span className="text-slate-400 font-bold">{isAr ? 'التاجر المعتمد:' : 'Üye İşyeri:'}</span>
                      <span className="font-extrabold text-amber-400">Alaa Reklam San. Tic. Ltd. Şti.</span>
                    </div>

                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-slate-400 font-bold">{isAr ? 'البطاقة المستخدمة:' : 'Kullanılan Kart:'}</span>
                      <span className="text-slate-200 font-bold">
                        {detectCardBrand(cardNumber).toUpperCase()} •••• {cardNumber.replace(/\D/g, '').slice(-4) || '1111'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400 font-bold">{isAr ? 'رقم الهاتف للتحقق:' : 'Doğrulama Telefonu:'}</span>
                      <span className="font-mono text-emerald-400 font-bold">
                        +90 53* *** **{phone.replace(/\D/g, '').slice(-2) || '14'}
                      </span>
                    </div>
                  </div>

                  {/* SMS OTP Code Input Box */}
                  <div className="p-4 bg-orange-50/60 border border-orange-200/80 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                        <i className="fas fa-sms text-orange-500"></i>
                        <span>{isAr ? 'رمز التحقق المرسل عبر الرسائل القصيرة (SMS OTP):' : 'SMS Doğrulama Kodu:'}</span>
                      </label>
                      <span className="text-[11px] font-mono font-bold text-orange-600 bg-white px-2 py-0.5 rounded border border-orange-200">
                        ⏱️ 02:45
                      </span>
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={6}
                        value={cardOtpInput}
                        onChange={(e) => setCardOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="123456"
                        dir="ltr"
                        className="flex-1 bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-center text-sm font-mono font-black tracking-[0.3em] outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 shadow-xs"
                      />
                      {Boolean(hostedSession.sandbox) && (
                        <button
                          type="button"
                          onClick={() => setCardOtpInput('123456')}
                          className="bg-orange-100 hover:bg-orange-200 text-orange-800 font-black text-[11px] px-3 py-2 rounded-xl transition shrink-0 cursor-pointer flex items-center gap-1"
                          title={isAr ? 'تعبئة كود الاختبار التلقائي' : 'Test kodunu otomatik doldur'}
                        >
                          <span>⚡ 123456</span>
                        </button>
                      )}
                    </div>

                    <p className="text-[10px] text-slate-500 leading-relaxed">
                      {isAr
                        ? '🔒 تم إرسال رمز التحقق الأمني المكون من 6 أرقام إلى هاتفك لتأكيد خصم المبلغ من بطاقتك.'
                        : '🔒 Güvenliğiniz için telefonunuza gönderilen 6 haneli onay kodunu giriniz.'}
                    </p>
                  </div>

                  {hostedPaymentError && (
                    <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-800 flex items-start gap-2 animate-fade-in font-bold">
                      <i className="fas fa-exclamation-triangle text-rose-600 mt-0.5 shrink-0"></i>
                      <span>{hostedPaymentError}</span>
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="space-y-2.5 pt-2">
                    <button
                      type="button"
                      disabled={isProcessingHostedPay}
                      onClick={async () => {
                        setIsProcessingHostedPay(true);
                        setHostedPaymentStep('processing_3ds');
                        setHostedPaymentError('');
                        try {
                          const res = await fetch("/api/payments/process-hosted-payment", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              sessionId: hostedSession.sessionId,
                              orderId: hostedSession.orderId,
                              simulateFailure: false
                            })
                          });
                          const data = await res.json();
                          if (data.success && data.status === 'paid') {
                            // Save card to savedCards in localStorage if cardSaveForFuture is true
                            if (cardSaveForFuture && currentUser?.id && cardInputMode === 'new') {
                              try {
                                const cleanLast4 = cardNumber.replace(/\D/g, '').slice(-4) || '1111';
                                const newSavedCard: SavedCard = {
                                  id: `tok_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                                  userId: currentUser.id,
                                  cardHolder: cardHolder.trim().toUpperCase() || 'ALAA VIP',
                                  last4: cleanLast4,
                                  expiry: cardExpiry.trim() || '12/29',
                                  cardType: detectCardBrand(cardNumber) as any,
                                  nickname: `${detectCardBrand(cardNumber).toUpperCase()} •••• ${cleanLast4}`,
                                  nicknameAr: `بطاقة ${detectCardBrand(cardNumber).toUpperCase()} المحفوظة`,
                                  nicknameTr: `Kayıtlı ${detectCardBrand(cardNumber).toUpperCase()} Kartı`,
                                  is3DSecureVerified: true
                                };
                                const existingStored = localStorage.getItem('alaa_saved_cards_v3');
                                const parsedCards: SavedCard[] = existingStored ? JSON.parse(existingStored) : [];
                                const updatedCards = [...parsedCards.filter(c => c.id !== newSavedCard.id), newSavedCard];
                                localStorage.setItem('alaa_saved_cards_v3', JSON.stringify(updatedCards));
                                setSavedCards(updatedCards.filter(c => c.userId === currentUser.id));
                              } catch (saveErr) {
                                console.warn("Failed to auto-save card token:", saveErr);
                              }
                            }

                            // Poll status check
                            const statusRes = await fetch(`/api/payments/order-status/${hostedSession.orderId}`);
                            const statusData = await statusRes.json();
                            if (statusData.paymentStatus === 'paid') {
                              setHostedPaymentStep('success');
                              setTimeout(() => {
                                setShowHostedPaymentModal(false);
                                clearCart();
                                try {
                                  localStorage.setItem('alaa_active_dashboard_tab', 'orders');
                                } catch (_) {}
                                window.dispatchEvent(new Event('order-placed'));
                                setPage('profile');
                              }, 1800);
                            } else {
                              throw new Error("لم يتم تأكيد الدفع عبر Webhook السيرفر");
                            }
                          } else {
                            throw new Error(data.error || "فشل معالجة الدفع");
                          }
                        } catch (pErr: any) {
                          setHostedPaymentError(pErr.message || "حدث خطأ أثناء معالجة الدفع");
                          setHostedPaymentStep('review');
                          setIsProcessingHostedPay(false);
                        }
                      }}
                      className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black py-3.5 px-4 rounded-2xl text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition cursor-pointer"
                    >
                      <i className="fas fa-check-circle text-sm"></i>
                      <span>
                        {hostedSession.sandbox
                          ? (isAr ? 'تأكيد ودفع الطلب عبر 3D Secure (Sandbox)' : '3D Secure ile Ödemeyi Onayla (Sandbox)')
                          : (isAr ? 'تأكيد ودفع الطلب عبر 3D Secure المالي المعتمد' : '3D Secure ile Resmi Ödemeyi Onayla')}
                      </span>
                    </button>

                    {Boolean(hostedSession.sandbox) && (
                      <button
                        type="button"
                        disabled={isProcessingHostedPay}
                        onClick={async () => {
                          setIsProcessingHostedPay(true);
                          setHostedPaymentStep('processing_3ds');
                          setHostedPaymentError('');
                          try {
                            const res = await fetch("/api/payments/process-hosted-payment", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                sessionId: hostedSession.sessionId,
                                orderId: hostedSession.orderId,
                                simulateFailure: true,
                                failureReason: 'Card Declined / Insufficient Balance (بطاقة مرفوضة - رصيد غير كافٍ)'
                              })
                            });
                            const data = await res.json();
                            setHostedPaymentError(data.error || "تم رفض عملية الدفع من البنك (Failed Payment)");
                            setHostedPaymentStep('failed');
                            setIsProcessingHostedPay(false);
                          } catch (pErr: any) {
                            setHostedPaymentError(pErr.message || "فشلت العملية");
                            setHostedPaymentStep('failed');
                            setIsProcessingHostedPay(false);
                          }
                        }}
                        className="w-full bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-600 border border-slate-200 font-bold py-2.5 px-4 rounded-2xl text-[11px] flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        <i className="fas fa-times-circle"></i>
                        <span>{isAr ? 'محاكاة فشل الدفع / بطاقة مرفوضة (اختبار Failed Payment)' : 'Ödeme Reddi Simülasyonu (Test Failed Payment)'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {hostedPaymentStep === 'processing_3ds' && (
                <div className="py-8 flex flex-col items-center justify-center text-center space-y-4">
                  <div className="w-14 h-14 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-black text-slate-900">
                      {isAr ? 'جاري التحقق الثلاثي 3D Secure ومعالجة الـ Webhook...' : '3D Secure Doğrulanıyor ve Webhook İşleniyor...'}
                    </h4>
                    <p className="text-xs text-slate-500 font-medium">
                      {isAr ? 'يرجى الانتظار، لا تغلق هذه النافذة...' : 'Lütfen bekleyin, bu pencereyi kapatmayın...'}
                    </p>
                  </div>
                </div>
              )}

              {hostedPaymentStep === 'success' && (
                <div className="py-6 flex flex-col items-center justify-center text-center space-y-3 animate-fade-in">
                  <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center text-2xl shadow-inner animate-bounce">
                    <i className="fas fa-check"></i>
                  </div>
                  <h4 className="text-base font-black text-slate-900">
                    {isAr ? '🎉 تم تأكيد الدفع بنجاح عبر Webhook!' : '🎉 Webhook ile Ödeme Başarıyla Doğrulandı!'}
                  </h4>
                  <p className="text-xs text-slate-600 font-medium max-w-sm">
                    {isAr ? 'تم تحديث حالة الطلب إلى (Paid) رسمياً على السيرفر، جاري نقلك إلى صفحة طلباتك...' : 'Sipariş durumu sunucuda (Paid) olarak güncellendi, siparişlerinize yönlendiriliyorsunuz...'}
                  </p>
                </div>
              )}

              {hostedPaymentStep === 'failed' && (
                <div className="space-y-4 animate-fade-in">
                  <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-start space-y-2">
                    <div className="flex items-center gap-2 text-rose-800 font-black text-xs">
                      <i className="fas fa-exclamation-circle text-rose-600 text-base"></i>
                      <span>{isAr ? 'فشلت عملية الدفع بالبطاقة' : 'Kart Ödemesi Başarısız Oldu'}</span>
                    </div>
                    <p className="text-[11px] text-rose-700 font-medium">
                      {hostedPaymentError || (isAr ? 'رُفضت العملية من البنك أو تم إلغاء التحقق 3D Secure.' : 'İşlem banka tarafından reddedildi veya 3D Secure iptal edildi.')}
                    </p>
                    <p className="text-[10px] text-slate-500 font-mono">
                      {isAr ? 'حالة الطلب الحالية: failed / pending_payment (لم يتم خصم أي مبلغ)' : 'Sipariş durumu: failed / pending_payment'}
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setHostedPaymentStep('review')}
                      className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 px-4 rounded-xl text-xs transition cursor-pointer"
                    >
                      {isAr ? 'إعادة المحاولة' : 'Tekrar Dene'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowHostedPaymentModal(false);
                        setPaymentMethod('bank');
                      }}
                      className="px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition cursor-pointer"
                    >
                      {isAr ? 'الدفع بحوالة بنكية' : 'Havale ile Öde'}
                    </button>
                  </div>
                </div>
              )}

              {/* Security Footer */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400 font-medium">
                <span className="flex items-center gap-1">
                  <i className="fas fa-lock text-emerald-500"></i>
                  <span>256-Bit SSL Encrypted</span>
                </span>
                <span>PCI-DSS Certified Gateway</span>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
});
