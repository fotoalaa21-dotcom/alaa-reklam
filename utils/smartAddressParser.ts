/**
 * 📍 smartAddressParser.ts
 * محرك ذكي لتفكيك وتوزيع نصوص العناوين في تركيا تلقائياً على حقول الإدخال
 * (المدينة، المديرية/القضاء، الحي، الشارع، رقم البناء، الرمز البريدي)
 */

import { TURKEY_CITIES, CityData, DistrictData } from '../locations_data';

export interface ParsedTurkishAddress {
  city: string;
  cityObj: CityData | null;
  district: string;
  districtObj: DistrictData | null;
  neighborhood: string;
  street: string;
  buildingNo: string;
  postalCode: string;
  fullCleanAddress: string;
  placeName?: string;
}

export function parseTurkishAddressString(addressText: string): ParsedTurkishAddress {
  if (!addressText || typeof addressText !== 'string') {
    return {
      city: 'Mersin',
      cityObj: TURKEY_CITIES.find(c => c.tr.toLowerCase() === 'mersin') || null,
      district: 'Toroslar',
      districtObj: null,
      neighborhood: '',
      street: '',
      buildingNo: '',
      postalCode: '',
      fullCleanAddress: ''
    };
  }

  // 1. معالجة الروابط والنصوص واستبدال السلاشات بفواصل
  const normalizedText = addressText.replace(/\//g, ', ');
  const rawParts = normalizedText.split(',').map(p => p.trim()).filter(Boolean);
  
  let detectedCity = '';
  let detectedDistrict = '';
  let detectedNeighborhood = '';
  let detectedStreet = '';
  let detectedBuildingNo = '';
  let detectedPostalCode = '';
  let detectedPlaceName = '';

  // 1.1 فحص نمط خرائط جوجل المباشر: مثل "77057. Sk. 2"
  for (const part of rawParts) {
    const skMatch = part.match(/^(\d+\.?\s*(?:sk|sokak|cad|cadde|sok|bulv)\.?)\s*(\d+)?$/i);
    if (skMatch) {
      detectedStreet = skMatch[1].trim();
      if (skMatch[2] && !detectedBuildingNo) {
        detectedBuildingNo = skMatch[2].trim();
      }
      break;
    }
  }

  // 2. البحث عن الرمز البريدي التركي (5 أرقام مثل 33090 أو 34000)
  for (const part of rawParts) {
    const zipMatch = part.match(/\b\d{5}\b/);
    if (zipMatch) {
      detectedPostalCode = zipMatch[0];
      break;
    }
  }

  // 3. البحث الذكي عن المدينة (İl) من قائمة الـ 81 ولاية تركية
  for (const part of rawParts) {
    const cleanPart = part.toLowerCase().replace(/bölgesi|ili|merkezi|valiliği/gi, '').trim();
    const cityMatch = TURKEY_CITIES.find(c => {
      const trName = c.tr.toLowerCase();
      const arName = c.ar.toLowerCase();
      return (
        cleanPart === trName ||
        cleanPart === arName ||
        cleanPart.includes(trName) ||
        (cleanPart.length > 3 && trName.includes(cleanPart))
      );
    });

    if (cityMatch) {
      detectedCity = cityMatch.tr;
      break;
    }
  }

  // إذا لم نجد مدينة صريحة وكان هناك Mersin أو Akdeniz كافتراضي لمعمل علاء
  if (!detectedCity) {
    const lowerAll = addressText.toLowerCase();
    if (lowerAll.includes('mersin') || lowerAll.includes('içel') || lowerAll.includes('icel') || lowerAll.includes('مرسين')) {
      detectedCity = 'Mersin';
    } else if (lowerAll.includes('istanbul') || lowerAll.includes('إسطنبول') || lowerAll.includes('istanb')) {
      detectedCity = 'İstanbul';
    } else if (lowerAll.includes('adana') || lowerAll.includes('أضنة')) {
      detectedCity = 'Adana';
    } else if (lowerAll.includes('gaziantep') || lowerAll.includes('antep') || lowerAll.includes('عنتاب')) {
      detectedCity = 'Gaziantep';
    } else if (lowerAll.includes('hatay') || lowerAll.includes('antakya') || lowerAll.includes('هاتاي')) {
      detectedCity = 'Hatay';
    } else {
      detectedCity = 'Mersin'; // الافتراضي لشركة علاء
    }
  }

  const cityObj = TURKEY_CITIES.find(c => c.tr.toLowerCase() === detectedCity.toLowerCase()) || null;

  // 4. البحث الذكي عن المديرية / القضاء (İlçe)
  if (cityObj && cityObj.districts) {
    for (const part of rawParts) {
      const cleanPart = part.toLowerCase().replace(/ilçesi|kaymakamlığı/gi, '').trim();
      const distMatch = cityObj.districts.find(d => {
        const trName = d.tr.toLowerCase();
        const arName = d.ar.toLowerCase();
        return (
          cleanPart === trName ||
          cleanPart === arName ||
          cleanPart.includes(trName) ||
          trName.includes(cleanPart)
        );
      });

      if (distMatch) {
        detectedDistrict = distMatch.tr;
        break;
      }
    }
  }

  // فحص يدوي للمديريات الشهيرة في مرسين
  if (!detectedDistrict) {
    const lowerAll = addressText.toLowerCase();
    const mersinDistricts = ['toroslar', 'akdeniz', 'mezitli', 'yenişehir', 'tarsus', 'erdemli', 'silifke', 'anamur', 'mut', 'bozyazı', 'gülnar', 'aydıncık', 'çamlıyayla'];
    for (const d of mersinDistricts) {
      if (lowerAll.includes(d)) {
        detectedDistrict = d.charAt(0).toUpperCase() + d.slice(1);
        break;
      }
    }
  }

  if (!detectedDistrict) {
    detectedDistrict = 'Toroslar'; // الافتراضي لمقر الشركة
  }

  const districtObj = cityObj?.districts.find(d => d.tr.toLowerCase() === detectedDistrict.toLowerCase()) || null;

  // 5. البحث عن الحي (Mahalle)
  for (const part of rawParts) {
    const lowerPart = part.toLowerCase();
    if (lowerPart.includes('mahallesi') || lowerPart.includes('mah.') || lowerPart.includes('mah ')) {
      // تنظيف اسم الحي
      detectedNeighborhood = part.replace(/\s+/g, ' ').trim();
      break;
    }
  }

  // إذا لم نجد كلمة Mahallesi وكان الترتيب الكلاسيكي كما ذكر المستخدم
  // let addressParts = fullAddress.split(', ');
  // let mahalle = addressParts[2]; // Demirtaş Mahallesi
  if (!detectedNeighborhood && rawParts.length >= 3) {
    // عادة في تركيا، الجزء الذي يسبق المديرية يكون الحي
    const candidate = rawParts.find((p, idx) => {
      return (
        idx >= 1 &&
        p !== detectedCity &&
        p !== detectedDistrict &&
        !p.match(/\b\d{5}\b/) &&
        !p.toLowerCase().includes('cadde') &&
        !p.toLowerCase().includes('sokak') &&
        !p.toLowerCase().includes('bölgesi')
      );
    });

    if (candidate) {
      detectedNeighborhood = candidate.toLowerCase().includes('mah') ? candidate : `${candidate} Mah.`;
    }
  }

  // 6. البحث عن الشارع والمبنى (Cadde / Sokak / No)
  const streetParts: string[] = [];
  for (let i = 0; i < rawParts.length; i++) {
    const part = rawParts[i];
    const lower = part.toLowerCase();

    // تجاهل المدينة، المديرية، الحي، والرمز البريدي، والمنطقة
    if (
      part === detectedCity ||
      lower.includes(detectedCity.toLowerCase()) ||
      part === detectedDistrict ||
      lower.includes(detectedDistrict.toLowerCase()) ||
      lower.includes('mahallesi') ||
      lower.includes('bölgesi') ||
      part.match(/\b\d{5}\b/)
    ) {
      continue;
    }

    // إذا كان يحتوي على رقم بناء No:133 أو No 133
    const buildingMatch = part.match(/\b(?:no|kapı|dış kapı)\s*[:.]?\s*(\d+[\w-]*)\b/i) || part.match(/^(\d{1,4}[a-zA-Z]?)$/);
    if (buildingMatch && !detectedBuildingNo) {
      detectedBuildingNo = buildingMatch[1] || buildingMatch[0];
      continue;
    }

    // إذا كان شارع أو كادّه أو اسم مكان/معلم
    if (lower.includes('cadde') || lower.includes('cad.') || lower.includes('sokak') || lower.includes('sok.') || lower.includes('bulvar') || lower.includes('yol')) {
      streetParts.push(part);
    } else if (i === 0 && !detectedPlaceName) {
      // مثلاً "Gülşan Kasabı" أو اسم البناء
      detectedPlaceName = part;
      streetParts.push(part);
    } else {
      streetParts.push(part);
    }
  }

  if (streetParts.length > 0) {
    detectedStreet = streetParts.join(', ');
  } else if (rawParts.length >= 2) {
    // الدمج المباشر كما اقترح المستخدم: let caddeSokak = addressParts[0] + ", " + addressParts[1]
    detectedStreet = `${rawParts[0]}${rawParts[1] ? ', ' + rawParts[1] : ''}`;
  }

  // تنسيق العنوان الكامل المنظم
  const cleanParts = [
    detectedNeighborhood ? (detectedNeighborhood.toLowerCase().includes('mah') ? detectedNeighborhood : `${detectedNeighborhood} Mah.`) : '',
    detectedStreet,
    detectedBuildingNo ? `No:${detectedBuildingNo}` : '',
    detectedDistrict,
    detectedCity,
    detectedPostalCode
  ].filter(Boolean);

  const fullCleanAddress = cleanParts.join(', ');

  return {
    city: detectedCity,
    cityObj,
    district: detectedDistrict,
    districtObj,
    neighborhood: detectedNeighborhood,
    street: detectedStreet,
    buildingNo: detectedBuildingNo,
    postalCode: detectedPostalCode,
    fullCleanAddress: fullCleanAddress || addressText,
    placeName: detectedPlaceName
  };
}

/**
 * 🚀 دالة الربط المباشر مع عناصر الـ DOM إن وجدت (كما طلب المستخدم تماماً)
 */
export function syncAddressToDOMInputs(parsed: ParsedTurkishAddress) {
  try {
    const setVal = (id: string, val: string) => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      if (el && val) {
        el.value = val;
        // إطلاق حدث change و input لتحديث الـ React state
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    };

    setVal('city-input', parsed.city);
    setVal('district-input', parsed.district);
    setVal('mahalle-input', parsed.neighborhood);
    setVal('neighborhood-input', parsed.neighborhood);
    setVal('street-input', parsed.street);
    setVal('cadde-input', parsed.street);
    setVal('building-input', parsed.buildingNo);
    setVal('postal-input', parsed.postalCode);
    setVal('address-input', parsed.fullCleanAddress);
  } catch (err) {
    console.warn("syncAddressToDOMInputs notice:", err);
  }
}
