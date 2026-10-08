import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Lang } from '../types';
import { 
  ALL_COUNTRIES, 
  getCountryByPhoneOrCode, 
  getCityDisplayName, 
  getDistrictDisplayName,
  cleanTextForLocationMatch,
  buildGoogleFormattedAddress
} from '../locations_data';
import { getNeighborhoodsForDistrict, getNeighborhoodDisplayName, NeighborhoodItem } from '../neighborhoods_data';
import { InternationalPhoneInput } from './InternationalPhoneInput';
import { reverseGeocodeCoordinates } from '../utils/accurateGeocoding';

export interface UnifiedAddressData {
  fullName: string;
  phone: string;
  email?: string;
  countryCode?: string;
  city: string;          // İl (City/Province)
  district: string;      // İlçe (District)
  neighborhood: string;  // Mahalle (Neighborhood)
  street?: string;        // Cadde / Sokak (Street)
  buildingNo?: string;    // Bina No (Building Number)
  doorNo?: string;        // Daire No / Kat (Apartment / Floor)
  fullAddress: string;   // العنوان التفصيلي الكامل
}

interface UnifiedAddressFormProps {
  values: UnifiedAddressData;
  onChange: (updated: UnifiedAddressData) => void;
  lang: Lang;
  showEmail?: boolean;
  isEmailReadOnly?: boolean;
  showSaveButton?: boolean;
  saveButtonText?: string;
  onSave?: () => Promise<void> | void;
  isLoading?: boolean;
  disabled?: boolean;
  compact?: boolean;
  title?: string;
}

export const UnifiedAddressForm: React.FC<UnifiedAddressFormProps> = ({
  values,
  onChange,
  lang = 'ar',
  showEmail = false,
  isEmailReadOnly = false,
  showSaveButton = false,
  saveButtonText,
  onSave,
  isLoading = false,
  disabled = false,
  compact = false,
  title
}) => {
  const isAr = lang === 'ar';
  const isTr = lang === 'tr';

  // Country resolution
  const initialCountry = getCountryByPhoneOrCode(values.phone || values.countryCode || '+90');
  const [countryCode, setCountryCode] = useState<string>(values.countryCode || initialCountry.code || 'TR');
  const activeCountry = ALL_COUNTRIES.find(c => c.code === countryCode) || getCountryByPhoneOrCode(values.phone || '+90');

  // Manual text input toggle states (if user prefers typing custom location)
  const [isCustomCity, setIsCustomCity] = useState(false);
  const [isCustomDistrict, setIsCustomDistrict] = useState(false);
  const [isCustomNeighborhood, setIsCustomNeighborhood] = useState(false);

  // Dropdown open states
  const [cityDropdownOpen, setCityDropdownOpen] = useState(false);
  const [districtDropdownOpen, setDistrictDropdownOpen] = useState(false);
  const [neighborhoodDropdownOpen, setNeighborhoodDropdownOpen] = useState(false);
  const [streetDropdownOpen, setStreetDropdownOpen] = useState(false);

  // Search input values
  const [citySearch, setCitySearch] = useState(values.city || '');
  const [districtSearch, setDistrictSearch] = useState(values.district || '');
  const [neighborhoodSearch, setNeighborhoodSearch] = useState(values.neighborhood || '');
  const [streetSearch, setStreetSearch] = useState(values.street || '');

  // Dropdown container refs for click outside
  const cityRef = useRef<HTMLDivElement>(null);
  const districtRef = useRef<HTMLDivElement>(null);
  const neighborhoodRef = useRef<HTMLDivElement>(null);
  const streetRef = useRef<HTMLDivElement>(null);

  // Sync search fields when parent values change
  useEffect(() => {
    setCitySearch(values.city || '');
  }, [values.city]);

  useEffect(() => {
    setDistrictSearch(values.district || '');
  }, [values.district]);

  useEffect(() => {
    setNeighborhoodSearch(values.neighborhood || '');
  }, [values.neighborhood]);

  useEffect(() => {
    setStreetSearch(values.street || '');
  }, [values.street]);

  // Click outside to close open dropdowns
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (cityRef.current && !cityRef.current.contains(target)) {
        setCityDropdownOpen(false);
      }
      if (districtRef.current && !districtRef.current.contains(target)) {
        setDistrictDropdownOpen(false);
      }
      if (neighborhoodRef.current && !neighborhoodRef.current.contains(target)) {
        setNeighborhoodDropdownOpen(false);
      }
      if (streetRef.current && !streetRef.current.contains(target)) {
        setStreetDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const [isDetectingLocation, setIsDetectingLocation] = useState(false);
  const [detectStatus, setDetectStatus] = useState<{ msg: string; type: 'success' | 'error' | 'info' } | null>(null);

  // Sync custom input toggles when values change from outside
  useEffect(() => {
    if (values.city) {
      const matchCity = activeCountry.cities.some(
        c => c.tr.toLowerCase() === values.city.toLowerCase() ||
             cleanTextForLocationMatch(c.tr) === cleanTextForLocationMatch(values.city)
      );
      if (!matchCity && values.city.trim()) {
        setIsCustomCity(true);
      }
    }
  }, [values.city, activeCountry]);

  // Selected City & District objects with ultra-robust multi-language normalization
  const selectedCityObj = useMemo(() => {
    const raw = (values.city || citySearch || '').trim();
    if (!raw) return null;
    const cleanV = cleanTextForLocationMatch(raw);
    const rawLower = raw.toLowerCase();

    // 1. Direct match on tr or ar
    const directMatch = activeCountry.cities.find(
      c => c.tr.toLowerCase() === rawLower ||
           c.ar.toLowerCase() === rawLower ||
           cleanTextForLocationMatch(c.tr) === cleanV ||
           cleanTextForLocationMatch(c.ar) === cleanV
    );
    if (directMatch) return directMatch;

    // 2. Mersin aliases (Mersin, İçel, ميرسين, مرسين)
    if (cleanV.includes('mersin') || cleanV.includes('مرسين') || cleanV.includes('ميرسين') || cleanV === 'icel') {
      const mersinCity = activeCountry.cities.find(c => cleanTextForLocationMatch(c.tr) === 'mersin');
      if (mersinCity) return mersinCity;
    }

    // 3. Common city aliases
    const aliases: [string[], string][] = [
      [['istanbul', 'اسطنبول', 'إسطنبول'], 'istanbul'],
      [['ankara', 'انقرة', 'أنقرة'], 'ankara'],
      [['gaziantep', 'غازي', 'عنتاب'], 'gaziantep'],
      [['hatay', 'هاتاي', 'انطاكيا', 'أنطاكية'], 'hatay'],
      [['adana', 'اضنة', 'أضنة'], 'adana'],
      [['bursa', 'بورصة', 'بورسا'], 'bursa'],
      [['izmir', 'ازمير', 'إزمير'], 'izmir'],
      [['antalya', 'انطاليا', 'أنطاليا'], 'antalya'],
      [['sanliurfa', 'اورفا', 'أورفا', 'رها'], 'sanliurfa'],
      [['konya', 'قونية', 'قونيا'], 'konya']
    ];

    for (const [aliasList, targetTr] of aliases) {
      if (aliasList.some(a => cleanV.includes(a))) {
        const found = activeCountry.cities.find(c => cleanTextForLocationMatch(c.tr) === targetTr);
        if (found) return found;
      }
    }

    // 4. Fuzzy fallback (at least 3 characters)
    if (cleanV.length >= 3) {
      return activeCountry.cities.find(c => {
        const cClean = cleanTextForLocationMatch(c.tr);
        return cClean.includes(cleanV) || cleanV.includes(cClean);
      }) || null;
    }

    return null;
  }, [values.city, citySearch, activeCountry]);

  const selectedDistObj = useMemo(() => {
    if (!selectedCityObj || (!values.district && !districtSearch)) return null;
    const rawD = (values.district || districtSearch || '').trim();
    const cleanD = cleanTextForLocationMatch(rawD);
    return selectedCityObj.districts.find(
      d => d.tr.toLowerCase() === rawD.toLowerCase() ||
           d.ar === rawD ||
           d.tr === rawD ||
           cleanTextForLocationMatch(d.tr) === cleanD ||
           cleanTextForLocationMatch(d.ar) === cleanD ||
           (d.en && cleanTextForLocationMatch(d.en) === cleanD) ||
           (d.native && cleanTextForLocationMatch(d.native) === cleanD) ||
           cleanTextForLocationMatch(d.tr).includes(cleanD) ||
           cleanD.includes(cleanTextForLocationMatch(d.tr))
    ) || null;
  }, [selectedCityObj, values.district, districtSearch]);

  // Filtered dropdown lists
  const filteredCities = useMemo(() => {
    if (!citySearch.trim()) return activeCountry.cities;
    const q = citySearch.toLowerCase().trim();
    const qClean = cleanTextForLocationMatch(citySearch);
    if (values.city && (values.city.toLowerCase() === q || (selectedCityObj && citySearch === getCityDisplayName(selectedCityObj, activeCountry.code, lang)))) {
      return activeCountry.cities;
    }
    return activeCountry.cities.filter(c => 
      c.tr.toLowerCase().includes(q) ||
      c.ar.toLowerCase().includes(q) ||
      (c.en && c.en.toLowerCase().includes(q)) ||
      getCityDisplayName(c, activeCountry.code, lang).toLowerCase().includes(q) ||
      cleanTextForLocationMatch(c.tr).includes(qClean) ||
      cleanTextForLocationMatch(c.ar).includes(qClean)
    );
  }, [activeCountry, citySearch, values.city, selectedCityObj, lang]);

  const filteredDistricts = useMemo(() => {
    // Only return districts belonging to the selected city; never fall back to Istanbul!
    if (!selectedCityObj) return [];
    const districtsList = selectedCityObj.districts;

    if (!districtSearch.trim()) return districtsList;
    const q = districtSearch.toLowerCase().trim();
    const qClean = cleanTextForLocationMatch(districtSearch);
    if (values.district && (values.district.toLowerCase() === q || (selectedDistObj && districtSearch === getDistrictDisplayName(selectedDistObj, activeCountry.code, lang)))) {
      return districtsList;
    }
    return districtsList.filter(d =>
      d.tr.toLowerCase().includes(q) ||
      d.ar.toLowerCase().includes(q) ||
      (d.en && d.en.toLowerCase().includes(q)) ||
      getDistrictDisplayName(d, activeCountry.code, lang).toLowerCase().includes(q) ||
      cleanTextForLocationMatch(d.tr).includes(qClean) ||
      cleanTextForLocationMatch(d.ar).includes(qClean)
    );
  }, [selectedCityObj, districtSearch, values.district, selectedDistObj, activeCountry, lang]);

  const availableNeighborhoods = useMemo(() => {
    const cityTr = selectedCityObj ? selectedCityObj.tr : values.city || 'Mersin';
    const distTr = selectedDistObj ? selectedDistObj.tr : values.district || (selectedCityObj?.districts[0]?.tr || 'Merkez');
    return getNeighborhoodsForDistrict(cityTr, distTr, activeCountry.code, lang);
  }, [values.city, values.district, selectedCityObj, selectedDistObj, activeCountry.code, lang]);

  const filteredNeighborhoods = useMemo(() => {
    if (!neighborhoodSearch.trim()) return availableNeighborhoods;
    const q = neighborhoodSearch.toLowerCase().trim();
    const qClean = cleanTextForLocationMatch(neighborhoodSearch);
    if (values.neighborhood && values.neighborhood.toLowerCase().trim() === q) {
      return availableNeighborhoods;
    }
    return availableNeighborhoods.filter(n =>
      n.tr.toLowerCase().includes(q) ||
      (n.ar && n.ar.toLowerCase().includes(q)) ||
      getNeighborhoodDisplayName(n, activeCountry.code, lang).toLowerCase().includes(q) ||
      cleanTextForLocationMatch(n.tr).includes(qClean) ||
      (n.ar && cleanTextForLocationMatch(n.ar).includes(qClean))
    );
  }, [availableNeighborhoods, neighborhoodSearch, values.neighborhood, activeCountry.code, lang]);

  const availableStreets = useMemo(() => {
    return [
      'Atatürk Caddesi',
      'İstiklal Caddesi',
      'Cumhuriyet Caddesi',
      'Gazi Mustafa Kemal Bulvarı (GMK)',
      'H. Okan Merzeci Bulvarı',
      'İnönü Bulvarı',
      'Adnan Menderes Bulvarı',
      'Mithatpaşa Caddesi',
      'Kuvayi Milliye Caddesi',
      'Fevzi Çakmak Caddesi',
      'Fatih Caddesi',
      'Mevlana Caddesi',
      'Sanayi Caddesi',
      'Akbelen Bulvarı',
      'Gözne Caddesi',
      'Çiftlikköy Caddesi',
      'Üniversite Caddesi',
      '1. Sokak',
      '2. Sokak',
      '3. Sokak',
      '4. Sokak',
      '5. Sokak',
      '101. Cadde',
      '102. Sokak',
      '201. Sokak',
      '501. Sokak'
    ];
  }, [values.city, values.district]);

  const filteredStreets = useMemo(() => {
    if (!streetSearch.trim()) return availableStreets;
    const q = streetSearch.toLowerCase().trim();
    const qClean = cleanTextForLocationMatch(streetSearch);
    if (values.street && values.street.toLowerCase().trim() === q) {
      return availableStreets;
    }
    return availableStreets.filter(s => s.toLowerCase().includes(q) || cleanTextForLocationMatch(s).includes(qClean));
  }, [availableStreets, streetSearch, values.street]);

  // Auto-compose full address if components change
  const autoComposeFullAddress = (newUpdates: Partial<UnifiedAddressData>) => {
    const merged = { ...values, ...newUpdates };
    const parts: string[] = [];
    if (merged.neighborhood) parts.push(merged.neighborhood.includes('Mah') ? merged.neighborhood : `${merged.neighborhood} Mah.`);
    if (merged.street) parts.push(merged.street.includes('Cad') || merged.street.includes('Sok') ? merged.street : `${merged.street} Cad.`);
    if (merged.buildingNo) parts.push(`No: ${merged.buildingNo}`);
    if (merged.doorNo) parts.push(`Daire/Kat: ${merged.doorNo}`);
    if (merged.district) parts.push(merged.district);
    if (merged.city) parts.push(merged.city);

    // If user has not written a custom manual address or if it is empty, generate standard format
    if (!merged.fullAddress || parts.length > 0) {
      const generated = parts.join(', ');
      return generated;
    }
    return merged.fullAddress;
  };

  const updateFields = (newUpdates: Partial<UnifiedAddressData>) => {
    const next = { ...values, ...newUpdates };
    const composed = autoComposeFullAddress(next);
    onChange({ ...next, fullAddress: composed || next.fullAddress });
  };

  const updateField = (field: keyof UnifiedAddressData, val: any) => {
    updateFields({ [field]: val });
  };

  // GPS Auto-Detection Function
  const handleAutoLocate = async () => {
    if (!navigator.geolocation) {
      const errText = isAr ? 'خاصية تحديد الموقع الجغرافي (GPS) غير مدعومة في هذا المتصفح' : isTr ? 'Konum özelliği (GPS) bu tarayıcıda desteklenmiyor' : 'Geolocation is not supported by your browser';
      console.error("[GPS Error]: navigator.geolocation is undefined");
      setDetectStatus({
        msg: errText,
        type: 'error'
      });
      return;
    }

    setIsDetectingLocation(true);
    setDetectStatus(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        console.log(`[GPS Signal Acquired]: Lat: ${latitude}, Lng: ${longitude}, Accuracy: ±${Math.round(accuracy)}m`);

        try {
          const res = await reverseGeocodeCoordinates(latitude, longitude);
          console.log("[GPS Reverse Geocode Result]:", res);

          if (res && res.success) {
            const detectedCity = res.city || '';
            const detectedDist = res.district || '';
            const detectedNeigh = res.neighborhood || '';
            const detectedStreet = res.street || '';
            const detectedNo = res.streetNumber || '';

            const parts: string[] = [];
            if (detectedNeigh) parts.push(detectedNeigh.includes('Mah') ? detectedNeigh : `${detectedNeigh} Mah.`);
            if (detectedStreet) parts.push(detectedStreet);
            if (detectedNo) parts.push(`No: ${detectedNo}`);
            if (detectedDist) parts.push(detectedDist);
            if (detectedCity) parts.push(detectedCity);

            const autoAddress = res.formattedAddress || parts.join(', ');

            const updated: UnifiedAddressData = {
              ...values,
              city: detectedCity || values.city,
              district: detectedDist || values.district,
              neighborhood: detectedNeigh || values.neighborhood,
              street: detectedStreet || values.street || '',
              buildingNo: detectedNo || values.buildingNo || '',
              fullAddress: autoAddress || values.fullAddress
            };

            setCitySearch(detectedCity || values.city || '');
            setDistrictSearch(detectedDist || values.district || '');
            setNeighborhoodSearch(detectedNeigh || values.neighborhood || '');
            setStreetSearch(detectedStreet || values.street || '');
            onChange(updated);
            setDetectStatus(null);
          } else {
            console.warn("[GPS Warning]: Geocoding returned no address details", res);
            setDetectStatus({
              msg: isAr ? 'تعذر التعرف الدقيق على تفاصيل العنوان، يرجى إكمال الحقول يدوياً' : 'Adres detayları tam okunamadı, lütfen elle tamamlayınız',
              type: 'info'
            });
          }
        } catch (err: any) {
          console.error("[GPS Geocoding Exception]:", err);
          setDetectStatus({
            msg: isAr ? `حدث خطأ أثناء فك تشفير الإحداثيات (${err?.message || 'خطأ في الشبكة'})` : `Konum çözümlenirken hata oluştu (${err?.message || 'Ağ hatası'})`,
            type: 'error'
          });
        } finally {
          setIsDetectingLocation(false);
        }
      },
      (err) => {
        setIsDetectingLocation(false);
        console.error("[GPS Rejection/Failure Details]:", {
          code: err.code,
          message: err.message,
          reason: err.code === 1 ? 'PERMISSION_DENIED' : err.code === 2 ? 'POSITION_UNAVAILABLE' : err.code === 3 ? 'TIMEOUT' : 'UNKNOWN'
        });

        let userMsg = '';
        if (err.code === 1) {
          userMsg = isAr
            ? '🔒 تم رفض إذن الوصول إلى الموقع (Permission Denied). يرجى النقر على أيقونة القفل في شريط عنوان المتصفح والسماح بالموقع لتفعيل التحديد التلقائي.'
            : isTr
            ? '🔒 Konum erişim izni reddedildi (Permission Denied). Lütfen adres çubuğundaki kilit simgesine tıklayıp konum izni verin.'
            : '🔒 Location permission was denied. Please allow location access in your browser settings.';
        } else if (err.code === 2) {
          userMsg = isAr
            ? '📡 إشارة الموقع الجغرافي (GPS) غير متوفرة حالياً على هذا الجهاز أو الشبكة. يرجى تفعيل الـ GPS.'
            : isTr
            ? '📡 GPS konum sinyali alınamadı. Cihaz konum ayarlarını kontrol edin.'
            : '📡 GPS signal unavailable. Please enable device location services.';
        } else if (err.code === 3) {
          userMsg = isAr
            ? '⏳ انتهت مهلة استجابة الـ GPS دون تلقي إحداثيات. يرجى إعادة المحاولة.'
            : isTr
            ? '⏳ Konum isteği zaman aşımına uğradı. Lütfen tekrar deneyin.'
            : '⏳ Location request timed out. Please try again.';
        } else {
          userMsg = isAr
            ? `❌ تعذر تحديد الموقع: ${err.message || 'خطأ غير معروف'}`
            : `❌ Konum belirlenemedi: ${err.message || 'Bilinmeyen hata'}`;
        }

        setDetectStatus({
          msg: userMsg,
          type: 'error'
        });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  return (
    <div className={`space-y-4 text-start font-sans ${compact ? 'text-xs' : 'text-sm'}`}>
      {title && (
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h3 className="font-black text-slate-800 flex items-center gap-2">
            <i className="fas fa-map-marker-alt text-amber-500"></i>
            <span>{title}</span>
          </h3>
        </div>
      )}

      {/* GPS Auto-Detect Button Row */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3 bg-gradient-to-r from-blue-50/70 via-indigo-50/50 to-blue-50/70 rounded-2xl border border-blue-100/90 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <i className="fas fa-location-crosshairs text-xs animate-pulse"></i>
          </div>
          <div>
            <span className="font-extrabold text-slate-800 text-xs block">
              {isAr ? 'تحديد الموقع التلقائي (GPS)' : isTr ? 'Otomatik Konum Tespiti (GPS)' : 'Auto-Detect Location (GPS)'}
            </span>
            <span className="text-[10px] text-slate-500 block font-medium">
              {isAr ? 'احصل على اسم الولاية والمنطقة والمحلة بنقرة واحدة' : isTr ? 'İl, ilçe ve mahalle bilginizi tek tıkla doldurun' : 'Fill city, district & neighborhood with one click'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleAutoLocate}
          disabled={isDetectingLocation || disabled}
          className="w-full sm:w-auto px-4 py-2 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-black text-xs rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer shrink-0 disabled:opacity-50"
        >
          {isDetectingLocation ? (
            <>
              <i className="fas fa-spinner fa-spin text-xs"></i>
              <span>{isAr ? 'جاري التحديد...' : isTr ? 'Belirleniyor...' : 'Locating...'}</span>
            </>
          ) : (
            <>
              <i className="fas fa-crosshairs text-xs"></i>
              <span>{isAr ? 'تحديد موقعي' : isTr ? 'Konumumu Bul' : 'Locate Me'}</span>
            </>
          )}
        </button>
      </div>

      {detectStatus && detectStatus.type === 'error' && (
        <div className="p-2.5 rounded-xl text-xs font-bold flex items-center gap-2 bg-rose-50 text-rose-800 border border-rose-200">
          <i className="fas fa-exclamation-circle text-rose-600"></i>
          <span>{detectStatus.msg}</span>
        </div>
      )}

      {/* 1. Full Name & Phone Row (Merged First & Last Name) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* Full Name Field */}
        <div>
          <label className="block text-slate-700 font-extrabold mb-1.5 text-xs">
            {isAr ? 'الاسم الكامل *' : isTr ? 'Ad Soyad *' : 'Full Name *'}
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 pointer-events-none">
              <i className="fas fa-user text-xs"></i>
            </span>
            <input
              type="text"
              required
              disabled={disabled}
              value={values.fullName || ''}
              onChange={(e) => updateField('fullName', e.target.value)}
              className="w-full bg-slate-50/70 border border-slate-200 rounded-xl py-2.5 pl-9 pr-3 text-xs text-slate-900 font-semibold outline-none focus:border-amber-500 focus:bg-white focus:ring-2 focus:ring-amber-500/20 transition"
            />
          </div>
        </div>

        {/* Phone Field */}
        <div>
          <label className="block text-slate-700 font-extrabold mb-1.5 text-xs">
            {isAr ? 'رقم الهاتف المحمول *' : isTr ? 'Cep Telefonu *' : 'Phone Number *'}
          </label>
          <InternationalPhoneInput
            value={values.phone || ''}
            onChange={(val) => updateField('phone', val)}
            lang={lang}
            disabled={disabled}
          />
        </div>
      </div>

      {/* Optional Email Row */}
      {showEmail && (
        <div>
          <label className="block text-slate-700 font-extrabold mb-1.5 text-xs">
            {isAr ? 'البريد الإلكتروني *' : isTr ? 'E-posta Adresi *' : 'Email Address *'}
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400 pointer-events-none">
              <i className="fas fa-envelope text-xs"></i>
            </span>
            <input
              type="email"
              required
              disabled={disabled || isEmailReadOnly}
              value={values.email || ''}
              onChange={(e) => updateField('email', e.target.value)}
              className={`w-full border rounded-xl py-2.5 pl-9 pr-3 text-xs text-slate-900 font-semibold outline-none transition ${
                isEmailReadOnly 
                  ? 'bg-slate-100/80 border-slate-200 text-slate-600 cursor-not-allowed' 
                  : 'bg-slate-50/70 border-slate-200 focus:border-amber-500 focus:bg-white focus:ring-2 focus:ring-amber-500/20'
              }`}
            />
          </div>
        </div>
      )}

      {/* 2. Country & City (İl) & District (İlçe) - Turkish Address Hierarchy */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-1">
        {/* Country (Fixed/Select) */}
        <div>
          <label className="block text-slate-700 font-extrabold mb-1.5 text-xs">
            {isAr ? 'الدولة / البلد *' : isTr ? 'Ülke *' : 'Country *'}
          </label>
          <select
            disabled={disabled}
            value={countryCode}
            onChange={(e) => {
              const newCode = e.target.value;
              setCountryCode(newCode);
              setCitySearch('');
              setDistrictSearch('');
              setNeighborhoodSearch('');
              setStreetSearch('');
              updateFields({
                countryCode: newCode,
                city: '',
                district: '',
                neighborhood: '',
                street: ''
              });
            }}
            className="w-full bg-slate-50/70 border border-slate-200 rounded-xl py-2.5 px-3 text-xs text-slate-900 font-semibold outline-none focus:border-amber-500 focus:bg-white transition"
          >
            {ALL_COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.flag} {isAr ? c.nameAr : isTr ? c.nameTr : c.nameEn} ({c.phoneCode})
              </option>
            ))}
          </select>
        </div>

        {/* City (İl) with Autocomplete Dropdown */}
        <div ref={cityRef} className={`relative ${cityDropdownOpen ? 'z-50' : 'z-20'}`}>
          <label className="block text-slate-700 font-extrabold mb-1.5 text-xs">
            {isAr ? 'المدينة / الولاية (İl) *' : isTr ? 'İl *' : 'City / Province *'}
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
              <i className="fas fa-city text-xs"></i>
            </span>
            <input
              type="text"
              required
              disabled={disabled}
              value={citySearch}
              onFocus={() => setCityDropdownOpen(true)}
              onChange={(e) => {
                const text = e.target.value;
                setCitySearch(text);
                const matched = activeCountry.cities.find(
                  c => c.tr.toLowerCase() === text.toLowerCase() ||
                       c.ar === text ||
                       cleanTextForLocationMatch(c.tr) === cleanTextForLocationMatch(text)
                );
                updateFields({
                  city: matched ? matched.tr : text,
                  district: '',
                  neighborhood: '',
                  street: ''
                });
                setDistrictSearch('');
                setNeighborhoodSearch('');
                setStreetSearch('');
                setCityDropdownOpen(true);
              }}
              className="w-full bg-slate-50/70 border border-slate-200 rounded-xl py-2.5 pl-8 pr-8 text-xs text-slate-900 font-semibold outline-none focus:border-amber-500 focus:bg-white focus:ring-2 focus:ring-amber-500/20 transition"
            />
            <button
              type="button"
              tabIndex={-1}
              disabled={disabled}
              onClick={() => setCityDropdownOpen(!cityDropdownOpen)}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer disabled:opacity-40"
            >
              <i className={`fas fa-chevron-down text-2xs transition-transform duration-200 ${cityDropdownOpen ? 'rotate-180 text-amber-500' : ''}`}></i>
            </button>
          </div>

          {cityDropdownOpen && (
            <div className="absolute top-full left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white border border-slate-300 rounded-xl shadow-2xl z-[100] py-1">
              {filteredCities.length > 0 ? (
                filteredCities.map((c) => (
                  <button
                    key={c.tr}
                    type="button"
                    onClick={() => {
                      const disp = getCityDisplayName(c, activeCountry.code, lang);
                      setCitySearch(disp);
                      setDistrictSearch('');
                      setNeighborhoodSearch('');
                      setStreetSearch('');
                      setCityDropdownOpen(false);
                      setDistrictDropdownOpen(true);
                      updateFields({
                        city: c.tr,
                        district: '',
                        neighborhood: '',
                        street: ''
                      });
                    }}
                    className="w-full text-start px-3.5 py-2.5 text-xs hover:bg-amber-50 hover:text-amber-800 font-medium transition cursor-pointer flex items-center justify-between border-b border-slate-100 last:border-0"
                  >
                    <span>{getCityDisplayName(c, activeCountry.code, lang)}</span>
                    {values.city === c.tr && <i className="fas fa-check text-2xs text-amber-600"></i>}
                  </button>
                ))
              ) : (
                <div className="p-3 text-center text-xs text-slate-500">
                  <span>{isAr ? `استخدام "${citySearch}" كاسم مدينة مخصص` : `"${citySearch}" özel olarak kullanılacak`}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* District (İlçe) with Autocomplete Dropdown */}
        <div ref={districtRef} className={`relative ${districtDropdownOpen ? 'z-50' : 'z-20'}`}>
          <label className="block text-slate-700 font-extrabold mb-1.5 text-xs">
            {isAr ? 'المقاطعة / المنطقة (İlçe) *' : isTr ? 'İlçe *' : 'District *'}
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
              <i className="fas fa-map text-xs"></i>
            </span>
            <input
              type="text"
              required
              disabled={disabled}
              value={districtSearch}
              onFocus={() => setDistrictDropdownOpen(true)}
              onChange={(e) => {
                const text = e.target.value;
                setDistrictSearch(text);
                updateField('district', text);
                setDistrictDropdownOpen(true);
              }}
              className="w-full bg-slate-50/70 border border-slate-200 rounded-xl py-2.5 pl-8 pr-8 text-xs text-slate-900 font-semibold outline-none focus:border-amber-500 focus:bg-white focus:ring-2 focus:ring-amber-500/20 transition"
            />
            <button
              type="button"
              tabIndex={-1}
              disabled={disabled}
              onClick={() => setDistrictDropdownOpen(!districtDropdownOpen)}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer disabled:opacity-40"
            >
              <i className={`fas fa-chevron-down text-2xs transition-transform duration-200 ${districtDropdownOpen ? 'rotate-180 text-amber-500' : ''}`}></i>
            </button>
          </div>

          {districtDropdownOpen && (
            <div className="absolute top-full left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white border border-slate-300 rounded-xl shadow-2xl z-[100] py-1">
              {filteredDistricts.length > 0 ? (
                filteredDistricts.map((d) => (
                  <button
                    key={d.tr}
                    type="button"
                    onClick={() => {
                      const disp = getDistrictDisplayName(d, activeCountry.code, lang);
                      setDistrictSearch(disp);
                      setNeighborhoodSearch('');
                      setStreetSearch('');
                      setDistrictDropdownOpen(false);
                      setNeighborhoodDropdownOpen(true);
                      updateFields({
                        district: d.tr,
                        neighborhood: '',
                        street: ''
                      });
                    }}
                    className="w-full text-start px-3.5 py-2.5 text-xs hover:bg-amber-50 hover:text-amber-800 font-medium transition cursor-pointer flex items-center justify-between border-b border-slate-100 last:border-0"
                  >
                    <span>{getDistrictDisplayName(d, activeCountry.code, lang)}</span>
                    {values.district === d.tr && <i className="fas fa-check text-2xs text-amber-600"></i>}
                  </button>
                ))
              ) : (
                <div className="p-3 text-center text-xs text-slate-500">
                  <span>{isAr ? `استخدام "${districtSearch}" كمقاطعة مخصصة` : `"${districtSearch}" özel olarak kullanılacak`}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 3. Neighborhood (Mahalle) & Street (Cadde/Sokak) Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {/* Neighborhood (Mahalle) with Autocomplete Dropdown */}
        <div ref={neighborhoodRef} className={`relative ${neighborhoodDropdownOpen ? 'z-40' : 'z-10'}`}>
          <label className="block text-slate-700 font-extrabold mb-1.5 text-xs">
            {isAr ? 'الحي / المحلة (Mahalle) *' : isTr ? 'Mahalle *' : 'Neighborhood *'}
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
              <i className="fas fa-home text-xs"></i>
            </span>
            <input
              type="text"
              required
              disabled={disabled}
              value={neighborhoodSearch}
              onFocus={() => setNeighborhoodDropdownOpen(true)}
              onChange={(e) => {
                const text = e.target.value;
                setNeighborhoodSearch(text);
                updateField('neighborhood', text);
                setNeighborhoodDropdownOpen(true);
              }}
              className="w-full bg-slate-50/70 border border-slate-200 rounded-xl py-2.5 pl-8 pr-8 text-xs text-slate-900 font-semibold outline-none focus:border-amber-500 focus:bg-white focus:ring-2 focus:ring-amber-500/20 transition"
            />
            <button
              type="button"
              tabIndex={-1}
              disabled={disabled}
              onClick={() => setNeighborhoodDropdownOpen(!neighborhoodDropdownOpen)}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer disabled:opacity-40"
            >
              <i className={`fas fa-chevron-down text-2xs transition-transform duration-200 ${neighborhoodDropdownOpen ? 'rotate-180 text-amber-500' : ''}`}></i>
            </button>
          </div>

          {neighborhoodDropdownOpen && (
            <div className="absolute top-full left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white border border-slate-300 rounded-xl shadow-2xl z-[100] py-1">
              {filteredNeighborhoods.length > 0 ? (
                filteredNeighborhoods.map((n) => (
                  <button
                    key={n.tr}
                    type="button"
                    onClick={() => {
                      const disp = getNeighborhoodDisplayName(n, activeCountry.code, lang);
                      setNeighborhoodSearch(disp);
                      setNeighborhoodDropdownOpen(false);
                      setStreetDropdownOpen(true);
                      updateFields({
                        neighborhood: n.tr
                      });
                    }}
                    className="w-full text-start px-3.5 py-2.5 text-xs hover:bg-amber-50 hover:text-amber-800 font-medium transition cursor-pointer flex items-center justify-between border-b border-slate-100 last:border-0"
                  >
                    <span>{getNeighborhoodDisplayName(n, activeCountry.code, lang)}</span>
                    {values.neighborhood === n.tr && <i className="fas fa-check text-2xs text-amber-600"></i>}
                  </button>
                ))
              ) : (
                <div className="p-3 text-center text-xs text-slate-500">
                  <span>{isAr ? `استخدام "${neighborhoodSearch}" كاسم حي مخصص` : `"${neighborhoodSearch}" özel olarak kullanılacak`}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Street (Cadde / Sokak) with Autocomplete Dropdown */}
        <div ref={streetRef} className={`relative ${streetDropdownOpen ? 'z-40' : 'z-10'}`}>
          <label className="block text-slate-700 font-extrabold mb-1.5 text-xs">
            {isAr ? 'الشارع (Cadde / Sokak)' : isTr ? 'Cadde / Sokak' : 'Street'}
          </label>
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
              <i className="fas fa-road text-xs"></i>
            </span>
            <input
              type="text"
              disabled={disabled}
              value={streetSearch}
              onFocus={() => setStreetDropdownOpen(true)}
              onChange={(e) => {
                const text = e.target.value;
                setStreetSearch(text);
                updateField('street', text);
                setStreetDropdownOpen(true);
              }}
              className="w-full bg-slate-50/70 border border-slate-200 rounded-xl py-2.5 pl-8 pr-8 text-xs text-slate-900 font-semibold outline-none focus:border-amber-500 focus:bg-white focus:ring-2 focus:ring-amber-500/20 transition"
            />
            <button
              type="button"
              tabIndex={-1}
              disabled={disabled}
              onClick={() => setStreetDropdownOpen(!streetDropdownOpen)}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer disabled:opacity-40"
            >
              <i className={`fas fa-chevron-down text-2xs transition-transform duration-200 ${streetDropdownOpen ? 'rotate-180 text-amber-500' : ''}`}></i>
            </button>
          </div>

          {streetDropdownOpen && (
            <div className="absolute top-full left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white border border-slate-300 rounded-xl shadow-2xl z-[100] py-1">
              {filteredStreets.length > 0 ? (
                filteredStreets.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      updateField('street', s);
                      setStreetSearch(s);
                      setStreetDropdownOpen(false);
                    }}
                    className="w-full text-start px-3.5 py-2.5 text-xs hover:bg-amber-50 hover:text-amber-800 font-medium transition cursor-pointer flex items-center justify-between border-b border-slate-100 last:border-0"
                  >
                    <span>{s}</span>
                    {values.street === s && <i className="fas fa-check text-2xs text-amber-600"></i>}
                  </button>
                ))
              ) : (
                <div className="p-3 text-center text-xs text-slate-500">
                  <span>{isAr ? `استخدام "${streetSearch}" كاسم شارع مخصص` : `"${streetSearch}" özel olarak kullanılacak`}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 4. Building & Door / Floor Row */}
      <div className="grid grid-cols-2 gap-3.5">
        <div>
          <label className="block text-slate-700 font-extrabold mb-1.5 text-xs">
            {isAr ? 'رقم البناء (Bina No)' : isTr ? 'Bina No' : 'Building No'}
          </label>
          <input
            type="text"
            disabled={disabled}
            value={values.buildingNo || ''}
            onChange={(e) => updateField('buildingNo', e.target.value)}
            className="w-full bg-slate-50/70 border border-slate-200 rounded-xl py-2.5 px-3 text-xs text-slate-900 font-semibold outline-none focus:border-amber-500 focus:bg-white transition"
          />
        </div>

        <div>
          <label className="block text-slate-700 font-extrabold mb-1.5 text-xs">
            {isAr ? 'رقم الشقة / الطابق (Daire / Kat)' : isTr ? 'Daire / Kat' : 'Door / Floor'}
          </label>
          <input
            type="text"
            disabled={disabled}
            value={values.doorNo || ''}
            onChange={(e) => updateField('doorNo', e.target.value)}
            className="w-full bg-slate-50/70 border border-slate-200 rounded-xl py-2.5 px-3 text-xs text-slate-900 font-semibold outline-none focus:border-amber-500 focus:bg-white transition"
          />
        </div>
      </div>

      {/* 5. Detailed Address Textarea */}
      <div>
        <label className="block text-slate-700 font-extrabold mb-1.5 text-xs">
          {isAr ? 'العنوان التفصيلي وملاحظات التوصيل للشحن *' : isTr ? 'Detaylı Teslimat Adresi ve Kargo Notu *' : 'Full Detailed Address & Delivery Notes *'}
        </label>
        <textarea
          required
          rows={3}
          disabled={disabled}
          value={values.fullAddress || ''}
          onChange={(e) => updateField('fullAddress', e.target.value)}
          className="w-full bg-slate-50/70 border border-slate-200 rounded-xl py-2.5 px-3 text-xs text-slate-900 font-medium outline-none focus:border-amber-500 focus:bg-white focus:ring-2 focus:ring-amber-500/20 transition resize-none"
        />
      </div>

      {/* Optional Action Button */}
      {showSaveButton && onSave && (
        <div className="pt-2">
          <button
            type="button"
            onClick={onSave}
            disabled={isLoading || disabled}
            className="w-full bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 active:scale-98 text-slate-950 font-black text-xs sm:text-sm py-3 px-6 rounded-xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isLoading ? (
              <>
                <i className="fas fa-spinner fa-spin text-sm"></i>
                <span>{isAr ? 'جاري الحفظ...' : isTr ? 'Kaydediliyor...' : 'Saving...'}</span>
              </>
            ) : (
              <>
                <i className="fas fa-save text-sm"></i>
                <span>{saveButtonText || (isAr ? 'حفظ وتحديث العنوان' : isTr ? 'Adresi Kaydet ve Güncelle' : 'Save Address')}</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};

export default UnifiedAddressForm;
