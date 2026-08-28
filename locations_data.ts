export interface NeighborhoodData {
  tr: string;
  ar: string;
  en?: string;
}

export interface DistrictData {
  tr: string;
  ar: string;
  en?: string;
  neighborhoods?: NeighborhoodData[];
}

export interface CityData {
  tr: string;
  ar: string;
  en?: string;
  districts: DistrictData[];
}

export interface CountryData {
  code: string; // 'SY', 'TR', 'SA', 'AE', 'JO', 'IQ', 'LB', 'EG', 'KW', 'QA', 'OM', 'BH', 'DE'
  phoneCode: string; // '+963', '+90', etc.
  flag: string;
  nameAr: string;
  nameTr: string;
  nameEn: string;
  cityLabelAr: string;
  cityLabelTr: string;
  districtLabelAr: string;
  districtLabelTr: string;
  cities: CityData[];
}

// 🇸🇾 SYRIA DATA (All 14 Governorates)
export const SYRIA_CITIES: CityData[] = [
  {
    tr: 'Şam',
    ar: 'دمشق',
    districts: [
      { tr: 'Mezze', ar: 'المزة' },
      { tr: 'Kafar Souseh', ar: 'كفرسوسة' },
      { tr: 'Salhiyah', ar: 'الصالحية' },
      { tr: 'Midan', ar: 'الميدان' },
      { tr: 'Shaghour', ar: 'الشاغور' },
      { tr: 'Dumar', ar: 'دمر' },
      { tr: 'Rukn al-Din', ar: 'الركنية' },
      { tr: 'Muhajirin', ar: 'المهاجرين' },
      { tr: 'Eski Şam (Old Damascus)', ar: 'دمشق القديمة' },
      { tr: 'Qadamriyah', ar: 'القدمرية' },
      { tr: 'Qaboun', ar: 'القابون' },
      { tr: 'Barzeh', ar: 'برزة' },
      { tr: 'Jobar', ar: 'جوبر' },
      { tr: 'Qadam', ar: 'القدم' }
    ]
  },
  {
    tr: 'Rif Şam (Kırsal Şam)',
    ar: 'ريف دمشق',
    districts: [
      { tr: 'Douma', ar: 'دوما' },
      { tr: 'Jaramana', ar: 'جرمانا' },
      { tr: 'Al-Tall', ar: 'التل' },
      { tr: 'Darayya', ar: 'داريا' },
      { tr: 'Qudsaya', ar: 'قدسيا' },
      { tr: 'Sayyida Zeinab', ar: 'السيدة زينب' },
      { tr: 'Zamlka', ar: 'زملكا' },
      { tr: 'Al-Qutayfah', ar: 'القطيفة' },
      { tr: 'Yabroud', ar: 'يبرود' },
      { tr: 'Al-Nabk', ar: 'النبك' },
      { tr: 'Zabadani', ar: 'الزبداني' },
      { tr: 'Moadamiyet al-Sham', ar: 'معضمية الشام' },
      { tr: 'Harasta', ar: 'حرستا' },
      { tr: 'Arbin', ar: 'عربين' },
      { tr: 'Saqba', ar: 'سقبا' }
    ]
  },
  {
    tr: 'Halep',
    ar: 'حلب',
    districts: [
      { tr: 'Halep Merkez', ar: 'حلب المدينة' },
      { tr: 'Afrin', ar: 'عفرين' },
      { tr: 'Al-Bab', ar: 'الباب' },
      { tr: 'Manbij', ar: 'منبج' },
      { tr: 'Azaz', ar: 'اعزاز' },
      { tr: 'Kobani (Ain al-Arab)', ar: 'عين العرب (كوباني)' },
      { tr: 'Atarib', ar: 'الأتارب' },
      { tr: 'Deir Hafer', ar: 'دير حافر' },
      { tr: 'Jabal Saman', ar: 'جبل سمعان' },
      { tr: 'Al-Safira', ar: 'السفيرة' }
    ]
  },
  {
    tr: 'Humus',
    ar: 'حمص',
    districts: [
      { tr: 'Humus Merkez', ar: 'حمص المدينة' },
      { tr: 'Al-Qusayr', ar: 'القصير' },
      { tr: 'Tadmur (Palmyra)', ar: 'تدمر' },
      { tr: 'Al-Rastan', ar: 'الرستن' },
      { tr: 'Talbiseh', ar: 'تلبيسة' },
      { tr: 'Al-Mukharram', ar: 'المخرم' },
      { tr: 'Talkalakh', ar: 'تلكلخ' }
    ]
  },
  {
    tr: 'Hama',
    ar: 'حماة',
    districts: [
      { tr: 'Hama Merkez', ar: 'حماة المدينة' },
      { tr: 'Salamiyah', ar: 'سلمية' },
      { tr: 'Masyaf', ar: 'مصياف' },
      { tr: 'Mahardah', ar: 'محردة' },
      { tr: 'Suqaylabiyah', ar: 'السقيلبية' },
      { tr: 'Suran', ar: 'صوران' }
    ]
  },
  {
    tr: 'Lazkiye',
    ar: 'اللاذقية',
    districts: [
      { tr: 'Lazkiye Merkez', ar: 'اللاذقية المدينة' },
      { tr: 'Jableh', ar: 'جبلة' },
      { tr: 'Al-Haffah', ar: 'الحفة' },
      { tr: 'Qardaha', ar: 'القرداحة' },
      { tr: 'Kessab', ar: 'كسب' }
    ]
  },
  {
    tr: 'Tartus',
    ar: 'طرطوس',
    districts: [
      { tr: 'Tartus Merkez', ar: 'طرطوس المدينة' },
      { tr: 'Baniyas', ar: 'بانياس' },
      { tr: 'Safita', ar: 'صافيتا' },
      { tr: 'Sheikh Badr', ar: 'الشيخ بدر' },
      { tr: 'Draikish', ar: 'الدريكيش' },
      { tr: 'Al-Qadmus', ar: 'القدموس' }
    ]
  },
  {
    tr: 'İdlib',
    ar: 'إدلب',
    districts: [
      { tr: 'İdlib Merkez', ar: 'إدلب المدينة' },
      { tr: 'Maarrat al-Numan', ar: 'معرة النعمان' },
      { tr: 'Ariha', ar: 'أريحا' },
      { tr: 'Jisr al-Shughur', ar: 'جسر الشغور' },
      { tr: 'Harem', ar: 'حارم' },
      { tr: 'Khan Shaykhun', ar: 'خان شيخون' },
      { tr: 'Salqin', ar: 'سلقين' },
      { tr: 'Kafr Nabl', ar: 'كفرنبل' }
    ]
  },
  {
    tr: 'Deraa',
    ar: 'درعا',
    districts: [
      { tr: 'Deraa Merkez', ar: 'درعا المدينة' },
      { tr: 'Al-Sanamayn', ar: 'الصنمين' },
      { tr: 'Izra', ar: 'إزرع' },
      { tr: 'Nawa', ar: 'نوى' },
      { tr: 'Bosra', ar: 'بصرى الشام' },
      { tr: 'Tafas', ar: 'طفس' }
    ]
  },
  {
    tr: 'Deyrizor',
    ar: 'دير الزور',
    districts: [
      { tr: 'Deyrizor Merkez', ar: 'دير الزور المدينة' },
      { tr: 'Mayadin', ar: 'الميادين' },
      { tr: 'Al-Bukamal', ar: 'البوكمال' }
    ]
  },
  {
    tr: 'Haseke',
    ar: 'الحسكة',
    districts: [
      { tr: 'Haseke Merkez', ar: 'الحسكة المدينة' },
      { tr: 'Qamishli', ar: 'القامشلي' },
      { tr: 'Ras al-Ayn', ar: 'رأس العين' },
      { tr: 'Al-Malikiyah', ar: 'المالكية' },
      { tr: 'Amuda', ar: 'عامودا' },
      { tr: 'Al-Shaddadi', ar: 'الشدادي' }
    ]
  },
  {
    tr: 'Rakka',
    ar: 'الرقة',
    districts: [
      { tr: 'Rakka Merkez', ar: 'الرقة المدينة' },
      { tr: 'Tabqa (Al-Thawrah)', ar: 'الثورة / الطبقة' },
      { tr: 'Tell Abiad', ar: 'تل أبيض' }
    ]
  },
  {
    tr: 'Süveyda',
    ar: 'السويداء',
    districts: [
      { tr: 'Süveyda Merkez', ar: 'السويداء المدينة' },
      { tr: 'Shahba', ar: 'شهبا' },
      { tr: 'Salkhad', ar: 'صلخد' }
    ]
  },
  {
    tr: 'Kutneyra (Kukneytra)',
    ar: 'القنيطرة',
    districts: [
      { tr: 'Kutneyra Merkez', ar: 'القنيطرة' },
      { tr: 'Khan Arnabah', ar: 'خان أرنبة' },
      { tr: 'Masada', ar: 'مسعدة' }
    ]
  }
];

// 🇸🇦 SAUDI ARABIA DATA
export const SAUDI_CITIES: CityData[] = [
  {
    tr: 'Riyad',
    ar: 'الرياض',
    districts: [
      { tr: 'Olaya', ar: 'العليا' },
      { tr: 'Malaz', ar: 'الملز' },
      { tr: 'Naseem', ar: 'النسيم' },
      { tr: 'Sahafa', ar: 'الصحافة' },
      { tr: 'Yasmin', ar: 'الياسمين' },
      { tr: 'Suwaidi', ar: 'السويدي' }
    ]
  },
  {
    tr: 'Cidde',
    ar: 'جدة',
    districts: [
      { tr: 'Hamra', ar: 'الحمراء' },
      { tr: 'Shati', ar: 'الشاطئ' },
      { tr: 'Safa', ar: 'الصفا' },
      { tr: 'Rawdah', ar: 'الروضة' },
      { tr: 'Balad', ar: 'البلد' }
    ]
  },
  {
    tr: 'Mekke',
    ar: 'مكة المكرمة',
    districts: [
      { tr: 'Aziziyah', ar: 'العزيزية' },
      { tr: 'Shisha', ar: 'الششة' },
      { tr: 'Mawaddah', ar: 'المودّة' },
      { tr: 'Nuzha', ar: 'النزهة' }
    ]
  },
  {
    tr: 'Medine',
    ar: 'المدينة المنورة',
    districts: [
      { tr: 'Quba', ar: 'قباء' },
      { tr: 'Sultana', ar: 'سلطانة' },
      { tr: 'Awalay', ar: 'العوالي' }
    ]
  },
  { tr: 'Dammam', ar: 'الدمام', districts: [{ tr: 'Shati', ar: 'الشاطئ' }, { tr: 'Faisaliyah', ar: 'الفيصلية' }] },
  { tr: 'Hobar', ar: 'الخبر', districts: [{ tr: 'Corniche', ar: 'الكورنيش' }, { tr: 'Bayeziyah', ar: 'البايونية' }] },
  { tr: 'Ahsa', ar: 'الأحساء', districts: [{ tr: 'Hofuf', ar: 'الهفوف' }, { tr: 'Mubarraz', ar: 'المبرز' }] },
  { tr: 'Cubeyl', ar: 'الجبيل', districts: [{ tr: 'Industrial', ar: 'الجبيل الصناعية' }] },
  { tr: 'Tabuk', ar: 'تبوك', districts: [{ tr: 'Muruj', ar: 'المروج' }] },
  { tr: 'Abha', ar: 'أبها', districts: [{ tr: 'Sadd', ar: 'السد' }] },
  { tr: 'Kasıım (Bureyde)', ar: 'القصيم (بريدة)', districts: [{ tr: 'Urayd', ar: 'العريض' }] },
  { tr: 'Taif', ar: 'الطائف', districts: [{ tr: 'Hawiyah', ar: 'الحوية' }] },
  { tr: 'Cazan', ar: 'جازان', districts: [{ tr: 'Shatee', ar: 'الشاطئ' }] },
  { tr: 'Necran', ar: 'نجران', districts: [{ tr: 'Fahad', ar: 'الفهد' }] },
  { tr: 'Hail', ar: 'حائل', districts: [{ tr: 'Muntazah', ar: 'المنتزه' }] }
];

// 🇦🇪 UAE DATA
export const UAE_CITIES: CityData[] = [
  {
    tr: 'Dubai',
    ar: 'دبي',
    districts: [
      { tr: 'Downtown Dubai', ar: 'وسط مدينة دبي (داون تاون)' },
      { tr: 'Dubai Marina', ar: 'مرسى دبي (المارينا)' },
      { tr: 'Jumeirah', ar: 'جميرا' },
      { tr: 'Deira', ar: 'ديرة' },
      { tr: 'Bur Dubai', ar: 'بر دبي' },
      { tr: 'Business Bay', ar: 'خليج الأعمال' },
      { tr: 'Al Barsha', ar: 'البرشاء' }
    ]
  },
  {
    tr: 'Abu Dabi',
    ar: 'أبوظبي',
    districts: [
      { tr: 'Corniche', ar: 'الكورنيش' },
      { tr: 'Yas Island', ar: 'جزيرة ياس' },
      { tr: 'Saadiyat Island', ar: 'جزيرة السعديات' },
      { tr: 'Reem Island', ar: 'جزيرة الريم' },
      { tr: 'Khalidiyah', ar: 'الخالدية' }
    ]
  },
  { tr: 'Şarika (Sharjah)', ar: 'الشارقة', districts: [{ tr: 'Majaz', ar: 'المجاز' }, { tr: 'Nahda', ar: 'النهدة' }] },
  { tr: 'Acman', ar: 'عجمان', districts: [{ tr: 'Nuaimiya', ar: 'النعيمية' }] },
  { tr: 'Resül Hayme', ar: 'رأس الخيمة', districts: [{ tr: 'Hamra', ar: 'الحديثة' }] },
  { tr: 'Füceyre', ar: 'الفجيرة', districts: [{ tr: 'Merkez', ar: 'الوسط' }] },
  { tr: 'Ümmül Kayveyn', ar: 'أم القيوين', districts: [{ tr: 'Merkez', ar: 'الوسط' }] },
  { tr: 'Al Ain', ar: 'العين', districts: [{ tr: 'Jimi', ar: 'الجيمي' }, { tr: 'Zakir', ar: 'الزاخر' }] }
];

// 🇯🇴 JORDAN DATA
export const JORDAN_CITIES: CityData[] = [
  {
    tr: 'Amman',
    ar: 'عمان',
    districts: [
      { tr: 'Abdoun', ar: 'عبدون' },
      { tr: 'Sweifieh', ar: 'الصويفية' },
      { tr: 'Jabal Amman', ar: 'جبل عمان' },
      { tr: 'Jabal al-Webdeih', ar: 'جبل اللويبدة' },
      { tr: 'Khalda', ar: 'خلدا' },
      { tr: 'Tla al-Ali', ar: 'تلاع العلي' },
      { tr: 'Shmeisani', ar: 'الشميساني' }
    ]
  },
  { tr: 'Zarka', ar: 'الزرقاء', districts: [{ tr: 'Zarka Al Jadeeda', ar: 'الزرقاء الجديدة' }] },
  { tr: 'İrbid', ar: 'إربد', districts: [{ tr: 'University Street', ar: 'شارع الجامعة' }] },
  { tr: 'Akabe', ar: 'العقبة', districts: [{ tr: 'Ayla', ar: 'أيلا' }] },
  { tr: 'Salt', ar: 'السلط', districts: [{ tr: 'Merkez', ar: 'الوسط التاريخي' }] },
  { tr: 'Mafrak', ar: 'المفرق', districts: [{ tr: 'Merkez', ar: 'المفرق' }] },
  { tr: 'Madaba', ar: 'مادبا', districts: [{ tr: 'Merkez', ar: 'مادبا' }] },
  { tr: 'Ceraş', ar: 'جرش', districts: [{ tr: 'Merkez', ar: 'جرش' }] },
  { tr: 'Karak', ar: 'الكرك', districts: [{ tr: 'Merkez', ar: 'الكرك' }] }
];

// 🇮🇶 IRAQ DATA
export const IRAQ_CITIES: CityData[] = [
  {
    tr: 'Bağdat',
    ar: 'بغداد',
    districts: [
      { tr: 'Karrada', ar: 'الكرادة' },
      { tr: 'Mansour', ar: 'المنصور' },
      { tr: 'Zayouna', ar: 'زيوّنة' },
      { tr: 'Adhamiyah', ar: 'الأعظمية' },
      { tr: 'Jadriya', ar: 'الجادرية' },
      { tr: 'Kadhimiya', ar: 'الكاظمية' }
    ]
  },
  { tr: 'Erbil', ar: 'أربيل', districts: [{ tr: 'Ankawa', ar: 'عنكاوا' }, { tr: 'Iskan', ar: 'إسكان' }] },
  { tr: 'Basra', ar: 'البصرة', districts: [{ tr: 'Ashar', ar: 'العشار' }, { tr: 'Jazair', ar: 'الجزائر' }] },
  { tr: 'Musul', ar: 'الموصل', districts: [{ tr: 'Zuhour', ar: 'الزهور' }] },
  { tr: 'Süleymaniye', ar: 'السليمانية', districts: [{ tr: 'Sahra', ar: 'سرجنار' }] },
  { tr: 'Necef', ar: 'النجف', districts: [{ tr: 'Kufa', ar: 'الكوفة' }] },
  { tr: 'Kerbela', ar: 'كربلاء', districts: [{ tr: 'Merkez', ar: 'المركز' }] },
  { tr: 'Kerkük', ar: 'كركوك', districts: [{ tr: 'Shorja', ar: 'الشورجة' }] }
];

// 🇱🇧 LEBANON DATA
export const LEBANON_CITIES: CityData[] = [
  {
    tr: 'Beyrut',
    ar: 'بيروت',
    districts: [
      { tr: 'Hamra', ar: 'الحمرا' },
      { tr: 'Achrafieh', ar: 'الأشرفية' },
      { tr: 'Badaro', ar: 'بدارو' },
      { tr: 'Verdun', ar: 'فردان' },
      { tr: 'Gemmayzeh', ar: 'الجميزة' }
    ]
  },
  { tr: 'Trablusşam', ar: 'طرابلس', districts: [{ tr: 'Mina', ar: 'المينا' }, { tr: 'Dam wa Farz', ar: 'ضم والفرز' }] },
  { tr: 'Sayda', ar: 'صيدا', districts: [{ tr: 'Merkez', ar: 'الوسط' }] },
  { tr: 'Sur', ar: 'صور', districts: [{ tr: 'Merkez', ar: 'الشارع العام' }] },
  { tr: 'Zahle', ar: 'زحلة', districts: [{ tr: 'Berdawni', ar: 'البردوني' }] },
  { tr: 'Cünye', ar: 'جونية', districts: [{ tr: 'Kaslik', ar: 'الكسليك' }] }
];

// 🇪🇬 EGYPT DATA
export const EGYPT_CITIES: CityData[] = [
  {
    tr: 'Kahire',
    ar: 'القاهرة',
    districts: [
      { tr: 'Nasr City', ar: 'مدينة نصر' },
      { tr: 'Maadi', ar: 'المعادي' },
      { tr: 'Zamalek', ar: 'الزمالك' },
      { tr: 'Heliopolis', ar: 'مصر الجديدة' },
      { tr: '5th Settlement', ar: 'التجمع الخامس' },
      { tr: 'Shobra', ar: 'شبرا' }
    ]
  },
  {
    tr: 'Gize',
    ar: 'الجيزة',
    districts: [
      { tr: 'Dokki', ar: 'الدقي' },
      { tr: 'Mohandessin', ar: 'المهندسين' },
      { tr: '6th of October', ar: 'مدينة 6 أكتوبر' },
      { tr: 'Haram', ar: 'الهرم' }
    ]
  },
  { tr: 'İskenderiye', ar: 'الإسكندرية', districts: [{ tr: 'Smouha', ar: 'سموحة' }, { tr: 'Gleem', ar: 'جليم' }, { tr: 'Stanly', ar: 'ستانلي' }] },
  { tr: 'Port Said', ar: 'بورسعيد', districts: [{ tr: 'Sharq', ar: 'حي الشرق' }] },
  { tr: 'Süveyş', ar: 'السويس', districts: [{ tr: 'Arbaeen', ar: 'حي الأربعين' }] },
  { tr: 'Mansura', ar: 'المنصورة', districts: [{ tr: 'Tashah', ar: 'المشاية' }] },
  { tr: 'Luxor', ar: 'الأقصر', districts: [{ tr: 'Karnak', ar: 'الكرنك' }] },
  { tr: 'Aswan', ar: 'أسوان', districts: [{ tr: 'Corniche', ar: 'الكورنيش' }] }
];

// Re-import Turkey cities from turkey_cities
import { TURKEY_CITIES } from './turkey_cities';
export { TURKEY_CITIES };

export const ALL_COUNTRIES: CountryData[] = [
  {
    code: 'SY',
    phoneCode: '+963',
    flag: '🇸🇾',
    nameAr: 'سوريا',
    nameTr: 'Suriye',
    nameEn: 'Syria',
    cityLabelAr: 'المحافظة / المدينة',
    cityLabelTr: 'Vilayet / Şehir',
    districtLabelAr: 'المنطقة / القضاء / الحي',
    districtLabelTr: 'İlçe / Bölge',
    cities: SYRIA_CITIES
  },
  {
    code: 'TR',
    phoneCode: '+90',
    flag: '🇹🇷',
    nameAr: 'تركيا',
    nameTr: 'Türkiye',
    nameEn: 'Turkey',
    cityLabelAr: 'المدينة / الولاية (İl)',
    cityLabelTr: 'Şehir / İl',
    districtLabelAr: 'المقاطعة / المنطقة (İlçe)',
    districtLabelTr: 'İlçe / Bölge',
    cities: TURKEY_CITIES
  },
  {
    code: 'SA',
    phoneCode: '+966',
    flag: '🇸🇦',
    nameAr: 'السعودية',
    nameTr: 'Suudi Arabistan',
    nameEn: 'Saudi Arabia',
    cityLabelAr: 'المدينة / المنطقة',
    cityLabelTr: 'Şehir / Bölge',
    districtLabelAr: 'الحي / المنطقة',
    districtLabelTr: 'Semt / Bölge',
    cities: SAUDI_CITIES
  },
  {
    code: 'AE',
    phoneCode: '+971',
    flag: '🇦🇪',
    nameAr: 'الإمارات',
    nameTr: 'BAE',
    nameEn: 'UAE',
    cityLabelAr: 'الإمارة / المدينة',
    cityLabelTr: 'Emirlik / Şehir',
    districtLabelAr: 'المنطقة / الحي',
    districtLabelTr: 'Bölge / Semt',
    cities: UAE_CITIES
  },
  {
    code: 'JO',
    phoneCode: '+962',
    flag: '🇯🇴',
    nameAr: 'الأردن',
    nameTr: 'Ürdün',
    nameEn: 'Jordan',
    cityLabelAr: 'المحافظة / المدينة',
    cityLabelTr: 'Vilayet / Şehir',
    districtLabelAr: 'المنطقة / الحي',
    districtLabelTr: 'Bölge',
    cities: JORDAN_CITIES
  },
  {
    code: 'IQ',
    phoneCode: '+964',
    flag: '🇮🇶',
    nameAr: 'العراق',
    nameTr: 'Irak',
    nameEn: 'Iraq',
    cityLabelAr: 'المحافظة / المدينة',
    cityLabelTr: 'Vilayet / Şehir',
    districtLabelAr: 'المنطقة / الحي',
    districtLabelTr: 'Bölge',
    cities: IRAQ_CITIES
  },
  {
    code: 'LB',
    phoneCode: '+961',
    flag: '🇱🇧',
    nameAr: 'لبنان',
    nameTr: 'Lübnan',
    nameEn: 'Lebanon',
    cityLabelAr: 'المحافظة / قضاء',
    cityLabelTr: 'Vilayet / Şehir',
    districtLabelAr: 'البلدية / الحي',
    districtLabelTr: 'Semt',
    cities: LEBANON_CITIES
  },
  {
    code: 'EG',
    phoneCode: '+20',
    flag: '🇪🇬',
    nameAr: 'مصر',
    nameTr: 'Mısır',
    nameEn: 'Egypt',
    cityLabelAr: 'المحافظة / المدينة',
    cityLabelTr: 'Vilayet / Şehir',
    districtLabelAr: 'المركز / الحي',
    districtLabelTr: 'Semt / Bölge',
    cities: EGYPT_CITIES
  }
];

// Helper to resolve Country Data from Phone Prefix or Country Code
export function getCountryByPhoneOrCode(phoneOrCode: string): CountryData {
  if (!phoneOrCode) return ALL_COUNTRIES[1]; // Default Turkey
  const clean = phoneOrCode.trim();

  // Match by code like 'SY', 'TR'
  const matchByCode = ALL_COUNTRIES.find(c => c.code.toLowerCase() === clean.toLowerCase());
  if (matchByCode) return matchByCode;

  // Match by phone code like '+963', '+90'
  const matchByPhone = ALL_COUNTRIES.find(c => clean.startsWith(c.phoneCode));
  if (matchByPhone) return matchByPhone;

  return ALL_COUNTRIES[1]; // Default Turkey
}
