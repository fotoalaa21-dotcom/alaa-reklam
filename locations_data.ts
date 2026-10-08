import { Lang } from './types';

export interface NeighborhoodData {
  tr: string;
  ar: string;
  en?: string;
  native?: string;
}

export interface DistrictData {
  tr: string;
  ar: string;
  en?: string;
  native?: string;
  neighborhoods?: NeighborhoodData[];
}

export interface CityData {
  tr: string;
  ar: string;
  en?: string;
  native?: string;
  districts: DistrictData[];
}

export interface CountryData {
  code: string;
  phoneCode: string;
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
      { tr: 'Eski Şam', ar: 'دمشق القديمة' },
      { tr: 'Qadamriyah', ar: 'القيمرية' },
      { tr: 'Qaboun', ar: 'القابون' },
      { tr: 'Barzeh', ar: 'برزة' },
      { tr: 'Jobar', ar: 'جوبر' },
      { tr: 'Qadam', ar: 'القدم' }
    ]
  },
  {
    tr: 'Rif Şam',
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
      { tr: 'Kobani', ar: 'عين العرب (كوباني)' },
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
    tr: 'Kuneytra',
    ar: 'القنيطرة',
    districts: [
      { tr: 'Kuneytra Merkez', ar: 'القنيطرة' },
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
      { tr: 'Suwaidi', ar: 'السويدي' },
      { tr: 'Narjis', ar: 'النرجس' },
      { tr: 'Aqiq', ar: 'العقيق' }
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
      { tr: 'Balad', ar: 'البلد' },
      { tr: 'Zahra', ar: 'الزهراء' },
      { tr: 'Naeem', ar: 'النعيم' }
    ]
  },
  {
    tr: 'Mekke',
    ar: 'مكة المكرمة',
    districts: [
      { tr: 'Aziziyah', ar: 'العزيزية' },
      { tr: 'Shisha', ar: 'الششة' },
      { tr: 'Mawaddah', ar: 'المودّة' },
      { tr: 'Nuzha', ar: 'النزهة' },
      { tr: 'Shawqiyyah', ar: 'الشوقية' }
    ]
  },
  {
    tr: 'Medine',
    ar: 'المدينة المنورة',
    districts: [
      { tr: 'Quba', ar: 'قباء' },
      { tr: 'Sultana', ar: 'سلطانة' },
      { tr: 'Awalay', ar: 'العوالي' },
      { tr: 'Khalidiyah', ar: 'الخالدية' }
    ]
  },
  { tr: 'Dammam', ar: 'الدمام', districts: [{ tr: 'Shati', ar: 'الشاطئ' }, { tr: 'Faisaliyah', ar: 'الفيصلية' }, { tr: 'Mazruiyah', ar: 'المزروعية' }] },
  { tr: 'Hobar', ar: 'الخبر', districts: [{ tr: 'Corniche', ar: 'الكورنيش' }, { tr: 'Bayeziyah', ar: 'البايونية' }, { tr: 'Thuqbah', ar: 'الثقبة' }] },
  { tr: 'Ahsa', ar: 'الأحساء', districts: [{ tr: 'Hofuf', ar: 'الهفوف' }, { tr: 'Mubarraz', ar: 'المبرز' }] },
  { tr: 'Cubeyl', ar: 'الجبيل', districts: [{ tr: 'Industrial', ar: 'الجبيل الصناعية' }, { tr: 'Balad', ar: 'البلد' }] },
  { tr: 'Tabuk', ar: 'تبوك', districts: [{ tr: 'Muruj', ar: 'المروج' }, { tr: 'Worood', ar: 'الورود' }] },
  { tr: 'Abha', ar: 'أبها', districts: [{ tr: 'Sadd', ar: 'السد' }, { tr: 'Manhal', ar: 'المنهل' }] },
  { tr: 'Kasım (Bureyde)', ar: 'القصيم (بريدة)', districts: [{ tr: 'Urayd', ar: 'العريض' }, { tr: 'Safra', ar: 'الصفراء' }] },
  { tr: 'Taif', ar: 'الطائف', districts: [{ tr: 'Hawiyah', ar: 'الحوية' }, { tr: 'Shahar', ar: 'شهار' }] },
  { tr: 'Cazan', ar: 'جازان', districts: [{ tr: 'Shatee', ar: 'الشاطئ' }, { tr: 'Rawda', ar: 'الروضة' }] },
  { tr: 'Necran', ar: 'نجران', districts: [{ tr: 'Fahad', ar: 'الفهد' }, { tr: 'Khalidiyah', ar: 'الخالدية' }] },
  { tr: 'Hail', ar: 'حائل', districts: [{ tr: 'Muntazah', ar: 'المنتزه' }, { tr: 'Matar', ar: 'المطار' }] }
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
      { tr: 'Al Barsha', ar: 'البرشاء' },
      { tr: 'Palm Jumeirah', ar: 'نخلة جميرا' },
      { tr: 'JLT', ar: 'أبراج بحيرات جميرا' },
      { tr: 'International City', ar: 'المدينة العالمية' }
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
      { tr: 'Khalidiyah', ar: 'الخالدية' },
      { tr: 'Al Ain', ar: 'العين' }
    ]
  },
  {
    tr: 'Şarika',
    ar: 'الشارقة',
    districts: [
      { tr: 'Majaz', ar: 'المجاز' },
      { tr: 'Nahda', ar: 'النهدة' },
      { tr: 'Qasimia', ar: 'القاسمية' },
      { tr: 'Muwaileh', ar: 'مويليح' }
    ]
  },
  {
    tr: 'Acman',
    ar: 'عجمان',
    districts: [
      { tr: 'Rashidiya', ar: 'الراشدية' },
      { tr: 'Naimiya', ar: 'النعيمية' },
      { tr: 'Khor Ajman', ar: 'خور عجمان' }
    ]
  },
  {
    tr: 'Resü l-Hayme',
    ar: 'رأس الخيمة',
    districts: [
      { tr: 'Al Nakheel', ar: 'النخيل' },
      { tr: 'Al Hamra Village', ar: 'قرية الحمراء' }
    ]
  },
  {
    tr: 'Füceyre',
    ar: 'الفجيرة',
    districts: [
      { tr: 'Fujairah City', ar: 'مدينة الفجيرة' },
      { tr: 'Dibba', ar: 'دبا الفجيرة' }
    ]
  },
  {
    tr: 'Ummül Kayveyn',
    ar: 'أم القيوين',
    districts: [
      { tr: 'Salama', ar: 'السلمة' },
      { tr: 'Old Town', ar: 'المدينة القديمة' }
    ]
  }
];

// 🇮🇶 IRAQ DATA
export const IRAQ_CITIES: CityData[] = [
  {
    tr: 'Bağdat',
    ar: 'بغداد',
    districts: [
      { tr: 'Karrada', ar: 'الكرادة' },
      { tr: 'Mansour', ar: 'المنصور' },
      { tr: 'Adhamiyah', ar: 'الأعظمية' },
      { tr: 'Kadhimiyah', ar: 'الكاظمية' },
      { tr: 'Zayouna', ar: 'زيونة' },
      { tr: 'Yarmouk', ar: 'اليرموك' },
      { tr: 'Jadriya', ar: 'الجادرية' }
    ]
  },
  {
    tr: 'Basra',
    ar: 'البصرة',
    districts: [
      { tr: 'Ashar', ar: 'العشار' },
      { tr: 'Jazaer', ar: 'الجزائر' },
      { tr: 'Bradhiyah', ar: 'البرادهية' },
      { tr: 'Zubair', ar: 'الزبير' }
    ]
  },
  {
    tr: 'Erbil',
    ar: 'أربيل',
    districts: [
      { tr: 'Ankawa', ar: 'عنكاوا' },
      { tr: 'Iskan', ar: 'إسكان' },
      { tr: 'Bakhtiyari', ar: 'بختياري' },
      { tr: 'Dream City', ar: 'دريم سيتي' }
    ]
  },
  {
    tr: 'Musul (Ninova)',
    ar: 'الموصل (نينوى)',
    districts: [
      { tr: 'Zuhur', ar: 'الزهور' },
      { tr: 'Sukkar', ar: 'السكر' },
      { tr: 'Majmoua', ar: 'المجموعة الثقافية' }
    ]
  },
  {
    tr: 'Süleymaniye',
    ar: 'السليمانية',
    districts: [
      { tr: 'Salim Street', ar: 'شارع سالم' },
      { tr: 'Sarchinar', ar: 'سرجنار' }
    ]
  },
  { tr: 'Kerkük', ar: 'كركوك', districts: [{ tr: 'Rahimawa', ar: 'رحيماوا' }, { tr: 'Qoriya', ar: 'قورية' }] },
  { tr: 'Necef', ar: 'النجف الأشرف', districts: [{ tr: 'Kufa', ar: 'الكوفة' }, { tr: 'Amir', ar: 'حي الأمير' }] },
  { tr: 'Kerbela', ar: 'كربلاء المقدسة', districts: [{ tr: 'Abbas', ar: 'حي العباس' }, { tr: 'Hussein', ar: 'حي الحسين' }] },
  { tr: 'Babil (Hilla)', ar: 'بابل (الحلة)', districts: [{ tr: 'Thawra', ar: 'الثورة' }, { tr: 'Jamia', ar: 'حي الجامعة' }] },
  { tr: 'Diyala', ar: 'ديالى (بعقوبة)', districts: [{ tr: 'Baquba', ar: 'بعقوبة' }] },
  { tr: 'Anbar', ar: 'الأنبار (الرمادي)', districts: [{ tr: 'Ramadi', ar: 'الرمادي' }, { tr: 'Fallujah', ar: 'الفلوجة' }] },
  { tr: 'Dohuk', ar: 'دهوك', districts: [{ tr: 'KRO', ar: 'كي آر أو' }] }
];

// 🇪🇬 EGYPT DATA
export const EGYPT_CITIES: CityData[] = [
  {
    tr: 'Kahire',
    ar: 'القاهرة',
    districts: [
      { tr: 'Nasr City', ar: 'مدينة نصر' },
      { tr: 'Heliopolis (Masr El-Gedida)', ar: 'مصر الجديدة' },
      { tr: 'Maadi', ar: 'المعادي' },
      { tr: 'Zamalek', ar: 'الزمالك' },
      { tr: 'New Cairo (Tagamoa)', ar: 'التجمع الخامس / القاهرة الجديدة' },
      { tr: 'Shubra', ar: 'شبرا' },
      { tr: 'Downtown', ar: 'وسط البلد' },
      { tr: 'Rehab', ar: 'الرحاب' },
      { tr: 'Madinaty', ar: 'مدينتي' }
    ]
  },
  {
    tr: 'Gize',
    ar: 'الجيزة',
    districts: [
      { tr: 'Dokki', ar: 'الدقي' },
      { tr: 'Mohandessin', ar: 'المهندسين' },
      { tr: 'Haram', ar: 'شارع الهرم' },
      { tr: 'Faisal', ar: 'فيصل' },
      { tr: 'Sheikh Zayed', ar: 'الشيخ زايد' },
      { tr: '6th of October', ar: 'مدينة 6 أكتوبر' }
    ]
  },
  {
    tr: 'İskenderiye',
    ar: 'الإسكندرية',
    districts: [
      { tr: 'Sidi Gaber', ar: 'سيدي جابر' },
      { tr: 'Smouha', ar: 'سموحة' },
      { tr: 'Gleem', ar: 'جليم' },
      { tr: 'Montaza', ar: 'المنتزه' },
      { tr: 'Miami', ar: 'ميامي' },
      { tr: 'Raml Station', ar: 'محطة الرمل' }
    ]
  },
  {
    tr: 'Mansura (Dakahlia)',
    ar: 'المنصورة (الدقهلية)',
    districts: [
      { tr: 'Gamaa', ar: 'حي الجامعة' },
      { tr: 'Toriel', ar: 'توريل' },
      { tr: 'Mashaya', ar: 'المشاية' }
    ]
  },
  { tr: 'Tanta (Gharbia)', ar: 'طنطا (الغربية)', districts: [{ tr: 'Nahas', ar: 'شارع النحاس' }, { tr: 'Bahr', ar: 'شارع البحر' }] },
  { tr: 'Port Said', ar: 'بورسعيد', districts: [{ tr: 'Sharq', ar: 'حي الشرق' }, { tr: 'Arab', ar: 'حي العرب' }] },
  { tr: 'Ismailia', ar: 'الإسماعيلية', districts: [{ tr: 'Afrang', ar: 'حي الإفرنج' }] },
  { tr: 'Suez', ar: 'السويس', districts: [{ tr: 'Arbaeen', ar: 'الأربعين' }] },
  { tr: 'Hurghada (Kızıldeniz)', ar: 'الغردقة (البحر الأحمر)', districts: [{ tr: 'Kawther', ar: 'الكوثر' }, { tr: 'Dahar', ar: 'الدهار' }] },
  { tr: 'Sharm El Sheikh', ar: 'شرم الشيخ (جنوب سيناء)', districts: [{ tr: 'Naama Bay', ar: 'خليج نعمة' }, { tr: 'Nabq', ar: 'نبق' }] },
  { tr: 'Asyut', ar: 'أسيوط', districts: [{ tr: 'Gamaa', ar: 'حي الجامعة' }] },
  { tr: 'Sohag', ar: 'سوهاج', districts: [{ tr: 'Thawra', ar: 'شارع الثورة' }] },
  { tr: 'Luxor', ar: 'الأقصر', districts: [{ tr: 'Karnak', ar: 'الكرنك' }] },
  { tr: 'Aswan', ar: 'أسوان', districts: [{ tr: 'Corniche', ar: 'كورنيش النيل' }] }
];

// 🇩🇪 GERMANY DATA
export const GERMANY_CITIES: CityData[] = [
  {
    tr: 'Berlin',
    ar: 'برلين',
    en: 'Berlin',
    native: 'Berlin',
    districts: [
      { tr: 'Mitte', ar: 'ميتي (الوسط)', en: 'Mitte', native: 'Mitte' },
      { tr: 'Charlottenburg', ar: 'شارلوتنبورغ', en: 'Charlottenburg', native: 'Charlottenburg' },
      { tr: 'Kreuzberg', ar: 'كرويتسبرغ', en: 'Kreuzberg', native: 'Kreuzberg' },
      { tr: 'Neukölln', ar: 'نوكولن', en: 'Neukölln', native: 'Neukölln' },
      { tr: 'Prenzlauer Berg', ar: 'برينتسلاور بيرغ', en: 'Prenzlauer Berg', native: 'Prenzlauer Berg' },
      { tr: 'Friedrichshain', ar: 'فريدريشسهاين', en: 'Friedrichshain', native: 'Friedrichshain' },
      { tr: 'Spandau', ar: 'شبانداو', en: 'Spandau', native: 'Spandau' },
      { tr: 'Tempelhof', ar: 'تمبلهوف', en: 'Tempelhof', native: 'Tempelhof' }
    ]
  },
  {
    tr: 'Münih',
    ar: 'ميونخ',
    en: 'Munich',
    native: 'München',
    districts: [
      { tr: 'Altstadt-Lehel', ar: 'المدينة القديمة', en: 'Altstadt-Lehel', native: 'Altstadt-Lehel' },
      { tr: 'Schwabing', ar: 'شفابينغ', en: 'Schwabing', native: 'Schwabing' },
      { tr: 'Maxvorstadt', ar: 'ماكسفورشتات', en: 'Maxvorstadt', native: 'Maxvorstadt' },
      { tr: 'Bogenhausen', ar: 'بوغنهاوزن', en: 'Bogenhausen', native: 'Bogenhausen' },
      { tr: 'Sendling', ar: 'زندلينغ', en: 'Sendling', native: 'Sendling' }
    ]
  },
  {
    tr: 'Hamburg',
    ar: 'هامبورغ',
    en: 'Hamburg',
    native: 'Hamburg',
    districts: [
      { tr: 'Hamburg-Mitte', ar: 'هامبورغ الوسط', en: 'Hamburg-Mitte', native: 'Hamburg-Mitte' },
      { tr: 'Altona', ar: 'ألتونا', en: 'Altona', native: 'Altona' },
      { tr: 'Eimsbüttel', ar: 'إيمسبوتل', en: 'Eimsbüttel', native: 'Eimsbüttel' },
      { tr: 'Wandsbek', ar: 'فاندسبيك', en: 'Wandsbek', native: 'Wandsbek' },
      { tr: 'Harburg', ar: 'هاربورغ', en: 'Harburg', native: 'Harburg' }
    ]
  },
  {
    tr: 'Frankfurt',
    ar: 'فرانكفورت',
    en: 'Frankfurt am Main',
    native: 'Frankfurt am Main',
    districts: [
      { tr: 'Innenstadt', ar: 'إننشتات (المركز)', en: 'Innenstadt', native: 'Innenstadt' },
      { tr: 'Westend', ar: 'فيست إند', en: 'Westend', native: 'Westend' },
      { tr: 'Bornheim', ar: 'بورنهايم', en: 'Bornheim', native: 'Bornheim' },
      { tr: 'Sachsenhausen', ar: 'زاكسنهاوزن', en: 'Sachsenhausen', native: 'Sachsenhausen' },
      { tr: 'Bockenheim', ar: 'بوكنهايم', en: 'Bockenheim', native: 'Bockenheim' }
    ]
  },
  {
    tr: 'Köln',
    ar: 'كولونيا',
    en: 'Cologne',
    native: 'Köln',
    districts: [
      { tr: 'Köln-Innenstadt', ar: 'كولن المركز', en: 'Innenstadt', native: 'Innenstadt' },
      { tr: 'Ehrenfeld', ar: 'إهرنفيلد', en: 'Ehrenfeld', native: 'Ehrenfeld' },
      { tr: 'Nippes', ar: 'نيبس', en: 'Nippes', native: 'Nippes' },
      { tr: 'Deutz', ar: 'دويتس', en: 'Deutz', native: 'Deutz' }
    ]
  },
  {
    tr: 'Stuttgart',
    ar: 'شتوتغارت',
    en: 'Stuttgart',
    native: 'Stuttgart',
    districts: [
      { tr: 'Stuttgart-Mitte', ar: 'شتوتغارت الوسط', en: 'Stuttgart-Mitte', native: 'Stuttgart-Mitte' },
      { tr: 'Bad Cannstatt', ar: 'باد كانشتات', en: 'Bad Cannstatt', native: 'Bad Cannstatt' },
      { tr: 'Vaihingen', ar: 'فايهينغن', en: 'Vaihingen', native: 'Vaihingen' }
    ]
  },
  {
    tr: 'Düsseldorf',
    ar: 'دوسلدورف',
    en: 'Düsseldorf',
    native: 'Düsseldorf',
    districts: [
      { tr: 'Altstadt', ar: 'المدينة القديمة', en: 'Altstadt', native: 'Altstadt' },
      { tr: 'Stadtmitte', ar: 'مركز المدينة', en: 'Stadtmitte', native: 'Stadtmitte' },
      { tr: 'Oberkassel', ar: 'أوبركاسل', en: 'Oberkassel', native: 'Oberkassel' }
    ]
  },
  {
    tr: 'Dortmund',
    ar: 'دورتموند',
    en: 'Dortmund',
    native: 'Dortmund',
    districts: [
      { tr: 'Innenstadt-West', ar: 'الوسط الغربي', en: 'Innenstadt-West', native: 'Innenstadt-West' },
      { tr: 'Hörde', ar: 'هورده', en: 'Hörde', native: 'Hörde' }
    ]
  },
  {
    tr: 'Essen',
    ar: 'إيسن',
    en: 'Essen',
    native: 'Essen',
    districts: [
      { tr: 'Stadtkern', ar: 'مركز المدينة', en: 'Stadtkern', native: 'Stadtkern' },
      { tr: 'Rüttenscheid', ar: 'روتينشايد', en: 'Rüttenscheid', native: 'Rüttenscheid' }
    ]
  },
  {
    tr: 'Leipzig',
    ar: 'لايبزيغ',
    en: 'Leipzig',
    native: 'Leipzig',
    districts: [
      { tr: 'Mitte', ar: 'الوسط', en: 'Mitte', native: 'Mitte' },
      { tr: 'Südvorstadt', ar: 'الضاحية الجنوبية', en: 'Südvorstadt', native: 'Südvorstadt' }
    ]
  },
  {
    tr: 'Bremen',
    ar: 'بريمن',
    en: 'Bremen',
    native: 'Bremen',
    districts: [
      { tr: 'Mitte', ar: 'الوسط', en: 'Mitte', native: 'Mitte' },
      { tr: 'Neustadt', ar: 'المدينة الجديدة', en: 'Neustadt', native: 'Neustadt' }
    ]
  },
  {
    tr: 'Hannover',
    ar: 'هانوفر',
    en: 'Hannover',
    native: 'Hannover',
    districts: [
      { tr: 'Mitte', ar: 'الوسط', en: 'Mitte', native: 'Mitte' },
      { tr: 'List', ar: 'ليست', en: 'List', native: 'List' }
    ]
  },
  {
    tr: 'Nürnberg',
    ar: 'نورنبيرغ',
    en: 'Nuremberg',
    native: 'Nürnberg',
    districts: [
      { tr: 'Mitte', ar: 'الوسط', en: 'Mitte', native: 'Mitte' },
      { tr: 'Gostenhof', ar: 'غوستنهوف', en: 'Gostenhof', native: 'Gostenhof' }
    ]
  }
];

// 🇳🇱 NETHERLANDS DATA
export const NETHERLANDS_CITIES: CityData[] = [
  {
    tr: 'Amsterdam',
    ar: 'أمستردام',
    en: 'Amsterdam',
    native: 'Amsterdam',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Zuid', ar: 'الجنوب', en: 'Zuid', native: 'Zuid' },
      { tr: 'West', ar: 'الغرب', en: 'West', native: 'West' },
      { tr: 'Oost', ar: 'الشرق', en: 'Oost', native: 'Oost' },
      { tr: 'Noord', ar: 'الشمال', en: 'Noord', native: 'Noord' },
      { tr: 'Nieuw-West', ar: 'نيوف فيست', en: 'Nieuw-West', native: 'Nieuw-West' },
      { tr: 'Zuidoost', ar: 'الجنوب الشرقي', en: 'Zuidoost', native: 'Zuidoost' }
    ]
  },
  {
    tr: 'Rotterdam',
    ar: 'روتردام',
    en: 'Rotterdam',
    native: 'Rotterdam',
    districts: [
      { tr: 'Rotterdam Centrum', ar: 'مركز روتردام', en: 'Rotterdam Centrum', native: 'Rotterdam Centrum' },
      { tr: 'Kralingen-Crooswijk', ar: 'كرالينغن', en: 'Kralingen-Crooswijk', native: 'Kralingen-Crooswijk' },
      { tr: 'Feijenoord', ar: 'فينورد', en: 'Feijenoord', native: 'Feijenoord' },
      { tr: 'Delfshaven', ar: 'دلفسهافن', en: 'Delfshaven', native: 'Delfshaven' },
      { tr: 'Charlois', ar: 'تشارلويس', en: 'Charlois', native: 'Charlois' }
    ]
  },
  {
    tr: 'Lahey (Den Haag)',
    ar: 'لاهاي (دن هاخ)',
    en: 'The Hague (Den Haag)',
    native: 'Den Haag',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Scheveningen', ar: 'سخيفينينغن', en: 'Scheveningen', native: 'Scheveningen' },
      { tr: 'Haagse Hout', ar: 'هاخسه هاوت', en: 'Haagse Hout', native: 'Haagse Hout' },
      { tr: 'Escamp', ar: 'إسكامب', en: 'Escamp', native: 'Escamp' }
    ]
  },
  {
    tr: 'Utrecht',
    ar: 'أوتريخت',
    en: 'Utrecht',
    native: 'Utrecht',
    districts: [
      { tr: 'Binnenstad', ar: 'وسط المدينة', en: 'Binnenstad', native: 'Binnenstad' },
      { tr: 'Oost', ar: 'أوتريخت الشرقية', en: 'Oost', native: 'Oost' },
      { tr: 'Leidsche Rijn', ar: 'لايدشه راين', en: 'Leidsche Rijn', native: 'Leidsche Rijn' },
      { tr: 'Noordwest', ar: 'الشمال الغربي', en: 'Noordwest', native: 'Noordwest' }
    ]
  },
  {
    tr: 'Eindhoven',
    ar: 'آيندهوفن',
    en: 'Eindhoven',
    native: 'Eindhoven',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Woensel-Noord', ar: 'فونسل الشمالية', en: 'Woensel-Noord', native: 'Woensel-Noord' },
      { tr: 'Gestel', ar: 'خيستل', en: 'Gestel', native: 'Gestel' },
      { tr: 'Stratum', ar: 'ستراتوم', en: 'Stratum', native: 'Stratum' }
    ]
  },
  {
    tr: 'Groningen',
    ar: 'خرونينغن',
    en: 'Groningen',
    native: 'Groningen',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Oosterparkwijk', ar: 'أوستر بارك فايك', en: 'Oosterparkwijk', native: 'Oosterparkwijk' }
    ]
  },
  {
    tr: 'Tilburg',
    ar: 'تيلبورخ',
    en: 'Tilburg',
    native: 'Tilburg',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Oud-Noord', ar: 'الشمال القديم', en: 'Oud-Noord', native: 'Oud-Noord' }
    ]
  },
  {
    tr: 'Almere',
    ar: 'ألميرا',
    en: 'Almere',
    native: 'Almere',
    districts: [
      { tr: 'Almere Stad', ar: 'ألميرا ستاد', en: 'Almere Stad', native: 'Almere Stad' },
      { tr: 'Almere Buiten', ar: 'ألميرا باوتن', en: 'Almere Buiten', native: 'Almere Buiten' }
    ]
  },
  {
    tr: 'Breda',
    ar: 'بريدا',
    en: 'Breda',
    native: 'Breda',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Breda West', ar: 'بريدا الغربية', en: 'Breda West', native: 'Breda West' }
    ]
  },
  {
    tr: 'Nijmegen',
    ar: 'نايميخن',
    en: 'Nijmegen',
    native: 'Nijmegen',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Nijmegen-Oost', ar: 'نايميخن الشرقية', en: 'Nijmegen-Oost', native: 'Nijmegen-Oost' }
    ]
  },
  {
    tr: 'Haarlem',
    ar: 'هارلم',
    en: 'Haarlem',
    native: 'Haarlem',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Haarlem-Oost', ar: 'هارلم الشرقية', en: 'Haarlem-Oost', native: 'Haarlem-Oost' }
    ]
  },
  {
    tr: 'Arnhem',
    ar: 'آرنم',
    en: 'Arnhem',
    native: 'Arnhem',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Spijkerkwartier', ar: 'سبايكركفارتير', en: 'Spijkerkwartier', native: 'Spijkerkwartier' }
    ]
  }
];

// 🇬🇧 UK DATA
export const UK_CITIES: CityData[] = [
  {
    tr: 'Londra',
    ar: 'لندن',
    en: 'London',
    native: 'London',
    districts: [
      { tr: 'City of Westminster', ar: 'وستمنستر', en: 'City of Westminster', native: 'City of Westminster' },
      { tr: 'Camden', ar: 'كامدن', en: 'Camden', native: 'Camden' },
      { tr: 'Kensington and Chelsea', ar: 'كينسينغتون وتشيلسي', en: 'Kensington and Chelsea', native: 'Kensington and Chelsea' },
      { tr: 'Greenwich', ar: 'غرينتش', en: 'Greenwich', native: 'Greenwich' },
      { tr: 'Hackney', ar: 'هاكني', en: 'Hackney', native: 'Hackney' },
      { tr: 'Tower Hamlets (Canary Wharf)', ar: 'تاور هامليتس (كناري وارف)', en: 'Tower Hamlets', native: 'Tower Hamlets' },
      { tr: 'Islington', ar: 'إزلينغتون', en: 'Islington', native: 'Islington' },
      { tr: 'Southwark', ar: 'ساوثوارك', en: 'Southwark', native: 'Southwark' },
      { tr: 'Ealing', ar: 'إيلينغ', en: 'Ealing', native: 'Ealing' },
      { tr: 'Brent', ar: 'برينت', en: 'Brent', native: 'Brent' },
      { tr: 'Barnet', ar: 'بارنيت', en: 'Barnet', native: 'Barnet' },
      { tr: 'Croydon', ar: 'كرويدون', en: 'Croydon', native: 'Croydon' }
    ]
  },
  {
    tr: 'Manchester',
    ar: 'مانشستر',
    en: 'Manchester',
    native: 'Manchester',
    districts: [
      { tr: 'City Centre', ar: 'مركز المدينة', en: 'City Centre', native: 'City Centre' },
      { tr: 'Salford', ar: 'سالفورد', en: 'Salford', native: 'Salford' },
      { tr: 'Trafford', ar: 'ترافورد', en: 'Trafford', native: 'Trafford' },
      { tr: 'Didsbury', ar: 'ديدسبري', en: 'Didsbury', native: 'Didsbury' },
      { tr: 'Chorlton', ar: 'شورلتون', en: 'Chorlton', native: 'Chorlton' }
    ]
  },
  {
    tr: 'Birmingham',
    ar: 'برمنغهام',
    en: 'Birmingham',
    native: 'Birmingham',
    districts: [
      { tr: 'City Centre', ar: 'مركز المدينة', en: 'City Centre', native: 'City Centre' },
      { tr: 'Edgbaston', ar: 'إدجباستون', en: 'Edgbaston', native: 'Edgbaston' },
      { tr: 'Digbeth', ar: 'ديغبيث', en: 'Digbeth', native: 'Digbeth' },
      { tr: 'Moseley', ar: 'موزلي', en: 'Moseley', native: 'Moseley' },
      { tr: 'Selly Oak', ar: 'سيلي أوك', en: 'Selly Oak', native: 'Selly Oak' }
    ]
  },
  {
    tr: 'Leeds',
    ar: 'ليدز',
    en: 'Leeds',
    native: 'Leeds',
    districts: [
      { tr: 'City Centre', ar: 'مركز المدينة', en: 'City Centre', native: 'City Centre' },
      { tr: 'Headingley', ar: 'هيدينغلي', en: 'Headingley', native: 'Headingley' },
      { tr: 'Chapel Allerton', ar: 'شابل أليرتون', en: 'Chapel Allerton', native: 'Chapel Allerton' }
    ]
  },
  {
    tr: 'Glasgow',
    ar: 'غلاسكو',
    en: 'Glasgow',
    native: 'Glasgow',
    districts: [
      { tr: 'City Centre', ar: 'المركز', en: 'City Centre', native: 'City Centre' },
      { tr: 'West End', ar: 'ويست إند', en: 'West End', native: 'West End' },
      { tr: 'Southside', ar: 'الجانب الجنوبي', en: 'Southside', native: 'Southside' }
    ]
  },
  {
    tr: 'Liverpool',
    ar: 'ليفربول',
    en: 'Liverpool',
    native: 'Liverpool',
    districts: [
      { tr: 'City Centre', ar: 'المركز', en: 'City Centre', native: 'City Centre' },
      { tr: 'Albert Dock', ar: 'ألبرت دوك', en: 'Albert Dock', native: 'Albert Dock' },
      { tr: 'Aigburth', ar: 'إيغبيرث', en: 'Aigburth', native: 'Aigburth' }
    ]
  },
  {
    tr: 'Edinburgh',
    ar: 'إدنبرة',
    en: 'Edinburgh',
    native: 'Edinburgh',
    districts: [
      { tr: 'Old Town', ar: 'البلدة القديمة', en: 'Old Town', native: 'Old Town' },
      { tr: 'New Town', ar: 'البلدة الجديدة', en: 'New Town', native: 'New Town' },
      { tr: 'Leith', ar: 'ليث', en: 'Leith', native: 'Leith' }
    ]
  },
  {
    tr: 'Bristol',
    ar: 'بريستول',
    en: 'Bristol',
    native: 'Bristol',
    districts: [
      { tr: 'Clifton', ar: 'كليفتون', en: 'Clifton', native: 'Clifton' },
      { tr: 'Harbourside', ar: 'هاربورسايد', en: 'Harbourside', native: 'Harbourside' }
    ]
  },
  {
    tr: 'Sheffield',
    ar: 'شيفيلد',
    en: 'Sheffield',
    native: 'Sheffield',
    districts: [
      { tr: 'City Centre', ar: 'المركز', en: 'City Centre', native: 'City Centre' },
      { tr: 'Ecclesall', ar: 'إيكليزال', en: 'Ecclesall', native: 'Ecclesall' }
    ]
  },
  {
    tr: 'Newcastle',
    ar: 'نيوكاسل',
    en: 'Newcastle upon Tyne',
    native: 'Newcastle upon Tyne',
    districts: [
      { tr: 'City Centre', ar: 'المركز', en: 'City Centre', native: 'City Centre' },
      { tr: 'Jesmond', ar: 'جيسموند', en: 'Jesmond', native: 'Jesmond' }
    ]
  }
];

// 🇸🇪 SWEDEN DATA
export const SWEDEN_CITIES: CityData[] = [
  {
    tr: 'Stockholm',
    ar: 'ستوكهولم',
    en: 'Stockholm',
    native: 'Stockholm',
    districts: [
      { tr: 'Södermalm', ar: 'سودرمالم', en: 'Södermalm', native: 'Södermalm' },
      { tr: 'Norrmalm (City)', ar: 'نورمالم (الوسط)', en: 'Norrmalm', native: 'Norrmalm' },
      { tr: 'Östermalm', ar: 'أوسترمالم', en: 'Östermalm', native: 'Östermalm' },
      { tr: 'Kungsholmen', ar: 'كونغسهولمن', en: 'Kungsholmen', native: 'Kungsholmen' },
      { tr: 'Gamla Stan', ar: 'المدينة القديمة (غاملا ستان)', en: 'Gamla Stan', native: 'Gamla Stan' },
      { tr: 'Kista', ar: 'شيستا', en: 'Kista', native: 'Kista' },
      { tr: 'Bromma', ar: 'بروما', en: 'Bromma', native: 'Bromma' },
      { tr: 'Enskede-Årsta-Vantör', ar: 'إنسكيده', en: 'Enskede', native: 'Enskede' },
      { tr: 'Hägersten-Liljeholmen', ar: 'هيغستن', en: 'Hägersten', native: 'Hägersten' },
      { tr: 'Solna', ar: 'سولنا', en: 'Solna', native: 'Solna' },
      { tr: 'Sollentuna', ar: 'سولنتونا', en: 'Sollentuna', native: 'Sollentuna' }
    ]
  },
  {
    tr: 'Göteborg',
    ar: 'غوتنبرغ',
    en: 'Gothenburg (Göteborg)',
    native: 'Göteborg',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Majorna-Linné', ar: 'مايورنا', en: 'Majorna-Linné', native: 'Majorna-Linné' },
      { tr: 'Haga', ar: 'هاغا', en: 'Haga', native: 'Haga' },
      { tr: 'Örgryte-Härlanda', ar: 'أورغريته', en: 'Örgryte-Härlanda', native: 'Örgryte-Härlanda' },
      { tr: 'Hisingen', ar: 'هيسينغن', en: 'Hisingen', native: 'Hisingen' }
    ]
  },
  {
    tr: 'Malmö',
    ar: 'مالمو',
    en: 'Malmö',
    native: 'Malmö',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Västra Hamnen', ar: 'الميناء الغربي', en: 'Västra Hamnen', native: 'Västra Hamnen' },
      { tr: 'Rosengård', ar: 'روزنغورد', en: 'Rosengård', native: 'Rosengård' },
      { tr: 'Limhamn-Bunkeflo', ar: 'ليم هامن', en: 'Limhamn-Bunkeflo', native: 'Limhamn-Bunkeflo' },
      { tr: 'Hyllie', ar: 'هيلي', en: 'Hyllie', native: 'Hyllie' }
    ]
  },
  {
    tr: 'Uppsala',
    ar: 'أوبسالا',
    en: 'Uppsala',
    native: 'Uppsala',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Luthagen', ar: 'لوتهاغن', en: 'Luthagen', native: 'Luthagen' },
      { tr: 'Gottsunda', ar: 'غوتسوندا', en: 'Gottsunda', native: 'Gottsunda' },
      { tr: 'Gränby', ar: 'غرينبي', en: 'Gränby', native: 'Gränby' }
    ]
  },
  {
    tr: 'Västerås',
    ar: 'فاستيروس',
    en: 'Västerås',
    native: 'Västerås',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Gryta', ar: 'غريتا', en: 'Gryta', native: 'Gryta' }
    ]
  },
  {
    tr: 'Örebro',
    ar: 'أوربرو',
    en: 'Örebro',
    native: 'Örebro',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Vivalla', ar: 'فيفالا', en: 'Vivalla', native: 'Vivalla' }
    ]
  },
  {
    tr: 'Linköping',
    ar: 'لينشوبينغ',
    en: 'Linköping',
    native: 'Linköping',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Skäggetorp', ar: 'شيغيتورب', en: 'Skäggetorp', native: 'Skäggetorp' }
    ]
  },
  {
    tr: 'Helsingborg',
    ar: 'هلسينغبورغ',
    en: 'Helsingborg',
    native: 'Helsingborg',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Norr', ar: 'الشمال', en: 'Norr', native: 'Norr' }
    ]
  },
  {
    tr: 'Jönköping',
    ar: 'يونشوبينغ',
    en: 'Jönköping',
    native: 'Jönköping',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Huskvarna', ar: 'هوسكفارنا', en: 'Huskvarna', native: 'Huskvarna' }
    ]
  },
  {
    tr: 'Norrköping',
    ar: 'نورشوبينغ',
    en: 'Norrköping',
    native: 'Norrköping',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' }
    ]
  },
  {
    tr: 'Lund',
    ar: 'لوند',
    en: 'Lund',
    native: 'Lund',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Klostergården', ar: 'كلوسترغوردن', en: 'Klostergården', native: 'Klostergården' }
    ]
  },
  {
    tr: 'Umeå',
    ar: 'أوميو',
    en: 'Umeå',
    native: 'Umeå',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Ålidhem', ar: 'أوليدهيم', en: 'Ålidhem', native: 'Ålidhem' }
    ]
  },
  {
    tr: 'Gävle',
    ar: 'يافله',
    en: 'Gävle',
    native: 'Gävle',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' }
    ]
  },
  {
    tr: 'Borås',
    ar: 'بوروس',
    en: 'Borås',
    native: 'Borås',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' }
    ]
  },
  {
    tr: 'Södertälje',
    ar: 'سودرتاليا',
    en: 'Södertälje',
    native: 'Södertälje',
    districts: [
      { tr: 'Centrum', ar: 'الوسط', en: 'Centrum', native: 'Centrum' },
      { tr: 'Ronna', ar: 'رونا', en: 'Ronna', native: 'Ronna' },
      { tr: 'Geneta', ar: 'جينيتا', en: 'Geneta', native: 'Geneta' }
    ]
  }
];

// 🇳🇴 NORWAY DATA
export const NORWAY_CITIES: CityData[] = [
  {
    tr: 'Oslo',
    ar: 'أوسلو',
    en: 'Oslo',
    native: 'Oslo',
    districts: [
      { tr: 'Sentrum', ar: 'الوسط (سنتروم)', en: 'Sentrum', native: 'Sentrum' },
      { tr: 'Grünerløkka', ar: 'غرونرلوكا', en: 'Grünerløkka', native: 'Grünerløkka' },
      { tr: 'Frogner', ar: 'فروغنر', en: 'Frogner', native: 'Frogner' },
      { tr: 'Majorstuen', ar: 'مايورستوين', en: 'Majorstuen', native: 'Majorstuen' },
      { tr: 'Gamle Oslo', ar: 'أوسلو القديمة', en: 'Gamle Oslo', native: 'Gamle Oslo' },
      { tr: 'St. Hanshaugen', ar: 'سانت هانشاوغن', en: 'St. Hanshaugen', native: 'St. Hanshaugen' },
      { tr: 'Sagene', ar: 'ساغينه', en: 'Sagene', native: 'Sagene' },
      { tr: 'Ullern', ar: 'أولرن', en: 'Ullern', native: 'Ullern' },
      { tr: 'Nordstrand', ar: 'نوردستراند', en: 'Nordstrand', native: 'Nordstrand' },
      { tr: 'Alna', ar: 'ألنا', en: 'Alna', native: 'Alna' },
      { tr: 'Grorud', ar: 'غرورود', en: 'Grorud', native: 'Grorud' },
      { tr: 'Stovner', ar: 'ستوفنر', en: 'Stovner', native: 'Stovner' },
      { tr: 'Bjerke', ar: 'بيركه', en: 'Bjerke', native: 'Bjerke' }
    ]
  },
  {
    tr: 'Bergen',
    ar: 'بيرغن',
    en: 'Bergen',
    native: 'Bergen',
    districts: [
      { tr: 'Bergenhus (Sentrum)', ar: 'بيرغنهوس (المركز)', en: 'Bergenhus', native: 'Bergenhus' },
      { tr: 'Årstad', ar: 'أورستاد', en: 'Årstad', native: 'Årstad' },
      { tr: 'Fana', ar: 'فانا', en: 'Fana', native: 'Fana' },
      { tr: 'Ytrebygda', ar: 'إيتريبيغدا', en: 'Ytrebygda', native: 'Ytrebygda' },
      { tr: 'Åsane', ar: 'أوسانه', en: 'Åsane', native: 'Åsane' },
      { tr: 'Laksevåg', ar: 'لاكسيفوغ', en: 'Laksevåg', native: 'Laksevåg' }
    ]
  },
  {
    tr: 'Trondheim',
    ar: 'تروندهايم',
    en: 'Trondheim',
    native: 'Trondheim',
    districts: [
      { tr: 'Midtbyen (Sentrum)', ar: 'ميدتبين (المركز)', en: 'Midtbyen', native: 'Midtbyen' },
      { tr: 'Østbyen', ar: 'أوستبين', en: 'Østbyen', native: 'Østbyen' },
      { tr: 'Lerkendal', ar: 'ليركندال', en: 'Lerkendal', native: 'Lerkendal' },
      { tr: 'Heimdal', ar: 'هايمدال', en: 'Heimdal', native: 'Heimdal' }
    ]
  },
  {
    tr: 'Stavanger',
    ar: 'ستافانغر',
    en: 'Stavanger',
    native: 'Stavanger',
    districts: [
      { tr: 'Sentrum', ar: 'المركز', en: 'Sentrum', native: 'Sentrum' },
      { tr: 'Hinna', ar: 'هينا', en: 'Hinna', native: 'Hinna' },
      { tr: 'Hillevåg', ar: 'هيليفوغ', en: 'Hillevåg', native: 'Hillevåg' },
      { tr: 'Eiganes og Våland', ar: 'إيغانيس', en: 'Eiganes', native: 'Eiganes og Våland' }
    ]
  },
  {
    tr: 'Bærum (Sandvika)',
    ar: 'باروم (ساندفيكا)',
    en: 'Bærum',
    native: 'Bærum',
    districts: [
      { tr: 'Sandvika', ar: 'ساندفيكا', en: 'Sandvika', native: 'Sandvika' },
      { tr: 'Lysaker', ar: 'ليساكر', en: 'Lysaker', native: 'Lysaker' },
      { tr: 'Bekkestua', ar: 'بيكستوا', en: 'Bekkestua', native: 'Bekkestua' }
    ]
  },
  {
    tr: 'Kristiansand',
    ar: 'كريستيانساند',
    en: 'Kristiansand',
    native: 'Kristiansand',
    districts: [
      { tr: 'Kvadraturen (Sentrum)', ar: 'المركز', en: 'Kvadraturen', native: 'Kvadraturen' },
      { tr: 'Grim', ar: 'غريم', en: 'Grim', native: 'Grim' },
      { tr: 'Lund', ar: 'لوند', en: 'Lund', native: 'Lund' },
      { tr: 'Vågsbygd', ar: 'فوغسبيد', en: 'Vågsbygd', native: 'Vågsbygd' }
    ]
  },
  {
    tr: 'Drammen',
    ar: 'درامن',
    en: 'Drammen',
    native: 'Drammen',
    districts: [
      { tr: 'Sentrum (Bragernes)', ar: 'المركز', en: 'Sentrum', native: 'Bragernes' },
      { tr: 'Strømsø', ar: 'سترومسو', en: 'Strømsø', native: 'Strømsø' }
    ]
  },
  {
    tr: 'Fredrikstad',
    ar: 'فريدريكستاد',
    en: 'Fredrikstad',
    native: 'Fredrikstad',
    districts: [
      { tr: 'Sentrum', ar: 'المركز', en: 'Sentrum', native: 'Sentrum' },
      { tr: 'Gamlebyen', ar: 'المدينة القديمة', en: 'Gamlebyen', native: 'Gamlebyen' },
      { tr: 'Kråkerøy', ar: 'كروكروي', en: 'Kråkerøy', native: 'Kråkerøy' }
    ]
  },
  {
    tr: 'Tromsø',
    ar: 'ترومسو',
    en: 'Tromsø',
    native: 'Tromsø',
    districts: [
      { tr: 'Tromsø Sentrum', ar: 'ترومسو سنتروم', en: 'Tromsø Sentrum', native: 'Tromsø Sentrum' },
      { tr: 'Tromsdalen', ar: 'ترومسدالين', en: 'Tromsdalen', native: 'Tromsdalen' },
      { tr: 'Kvaløysletta', ar: 'كفالويسليتا', en: 'Kvaløysletta', native: 'Kvaløysletta' }
    ]
  },
  {
    tr: 'Sandnes',
    ar: 'ساندنس',
    en: 'Sandnes',
    native: 'Sandnes',
    districts: [
      { tr: 'Sentrum', ar: 'المركز', en: 'Sentrum', native: 'Sentrum' },
      { tr: 'Lura', ar: 'لورا', en: 'Lura', native: 'Lura' }
    ]
  },
  {
    tr: 'Ålesund',
    ar: 'أوليسوند',
    en: 'Ålesund',
    native: 'Ålesund',
    districts: [
      { tr: 'Sentrum (Aspøya)', ar: 'المركز', en: 'Sentrum', native: 'Sentrum' },
      { tr: 'Spjelkavik', ar: 'سبيلكافيك', en: 'Spjelkavik', native: 'Spjelkavik' }
    ]
  },
  {
    tr: 'Bodø',
    ar: 'بودو',
    en: 'Bodø',
    native: 'Bodø',
    districts: [
      { tr: 'Sentrum', ar: 'المركز', en: 'Sentrum', native: 'Sentrum' },
      { tr: 'Rønvik', ar: 'رونفيك', en: 'Rønvik', native: 'Rønvik' }
    ]
  },
  {
    tr: 'Skien',
    ar: 'شين',
    en: 'Skien',
    native: 'Skien',
    districts: [
      { tr: 'Sentrum', ar: 'المركز', en: 'Sentrum', native: 'Sentrum' }
    ]
  },
  {
    tr: 'Sarpsborg',
    ar: 'ساربسبورغ',
    en: 'Sarpsborg',
    native: 'Sarpsborg',
    districts: [
      { tr: 'Sentrum', ar: 'المركز', en: 'Sentrum', native: 'Sentrum' }
    ]
  },
  {
    tr: 'Tønsberg',
    ar: 'تونسبرغ',
    en: 'Tønsberg',
    native: 'Tønsberg',
    districts: [
      { tr: 'Sentrum', ar: 'المركز', en: 'Sentrum', native: 'Sentrum' }
    ]
  }
];

// 🇷🇺 RUSSIA DATA
export const RUSSIA_CITIES: CityData[] = [
  {
    tr: 'Moskova',
    ar: 'موسكو',
    en: 'Moscow',
    native: 'Москва',
    districts: [
      { tr: 'Tverskoy', ar: 'تفيرسكوي (المركز)', en: 'Tverskoy', native: 'Тверской' },
      { tr: 'Arbat', ar: 'أربات', en: 'Arbat', native: 'Арбат' },
      { tr: 'Presnensky (Moscow City)', ar: 'بريسنينسكي (موسكو سيتي)', en: 'Presnensky', native: 'Пресненский' },
      { tr: 'Basmanny', ar: 'باسماني', en: 'Basmanny', native: 'Басманный' },
      { tr: 'Khamovniki', ar: 'خاموفنيكي', en: 'Khamovniki', native: 'Хамовники' },
      { tr: 'Zamoskvorechye', ar: 'زاموسكفوريتشيه', en: 'Zamoskvorechye', native: 'Замоскворечье' },
      { tr: 'Tagansky', ar: 'تاغانسكي', en: 'Tagansky', native: 'Таганский' },
      { tr: 'Sokol', ar: 'سوكول', en: 'Sokol', native: 'Сокол' },
      { tr: 'Ramenki', ar: 'رامينكي', en: 'Ramenki', native: 'Раменки' },
      { tr: 'Danilovsky', ar: 'دانيلوفسكي', en: 'Danilovsky', native: 'Даниловский' },
      { tr: 'Krylatskoye', ar: 'كريلاتسكوي', en: 'Krylatskoye', native: 'Крылатское' }
    ]
  },
  {
    tr: 'Sankt-Peterburg',
    ar: 'سانت بطرسبرغ',
    en: 'Saint Petersburg',
    native: 'Санкт-Петербург',
    districts: [
      { tr: 'Tsentralny (Nevsky)', ar: 'تسينترالني (نيفيسكي)', en: 'Tsentralny', native: 'Центральный' },
      { tr: 'Admiralteysky', ar: 'أدميرالتيسكي', en: 'Admiralteysky', native: 'Адмиралтейский' },
      { tr: 'Petrogradsky', ar: 'بيتروغرادسكي', en: 'Petrogradsky', native: 'Петроградский' },
      { tr: 'Vasileostrovsky', ar: 'فاسيليوستروفسكي', en: 'Vasileostrovsky', native: 'Василеостровский' },
      { tr: 'Primorsky', ar: 'بريمورسكي', en: 'Primorsky', native: 'Приморский' },
      { tr: 'Moskovsky', ar: 'موسكوفسكي', en: 'Moskovsky', native: 'Московский' },
      { tr: 'Kirovsky', ar: 'كيروفسكي', en: 'Kirovsky', native: 'Кировский' }
    ]
  },
  {
    tr: 'Novosibirsk',
    ar: 'نوفوسيبيرسك',
    en: 'Novosibirsk',
    native: 'Новосибирск',
    districts: [
      { tr: 'Tsentralny', ar: 'المركز', en: 'Tsentralny', native: 'Центральный' },
      { tr: 'Leninsky', ar: 'لينينسكي', en: 'Leninsky', native: 'Ленинский' },
      { tr: 'Sovetsky (Akademgorodok)', ar: 'سوفيتسكي', en: 'Sovetsky', native: 'Советский' }
    ]
  },
  {
    tr: 'Yekaterinburg',
    ar: 'يكاترينبورغ',
    en: 'Yekaterinburg',
    native: 'Екатеринбург',
    districts: [
      { tr: 'Leninsky', ar: 'لينينسكي', en: 'Leninsky', native: 'Ленинский' },
      { tr: 'Kirovsky', ar: 'كيروفسكي', en: 'Kirovsky', native: 'Кировский' },
      { tr: 'Verkh-Isetsky', ar: 'فيرخ-إيسيتسكي', en: 'Verkh-Isetsky', native: 'Верх-Исетский' }
    ]
  },
  {
    tr: 'Kazan',
    ar: 'قازان',
    en: 'Kazan',
    native: 'Казань',
    districts: [
      { tr: 'Vakhitovsky (Kremlin)', ar: 'فاخيتوفسكي (الكرملين)', en: 'Vakhitovsky', native: 'Вахитовский' },
      { tr: 'Novo-Savinovsky', ar: 'نوفو-سافينوفسكي', en: 'Novo-Savinovsky', native: 'Ново-Савиновский' },
      { tr: 'Privolzhsky', ar: 'بريفولجسكي', en: 'Privolzhsky', native: 'Приволжский' }
    ]
  },
  {
    tr: 'Nijni Novgorod',
    ar: 'نيجني نوفغورود',
    en: 'Nizhny Novgorod',
    native: 'Нижний Новгород',
    districts: [
      { tr: 'Nizhegorodsky', ar: 'نيجيغورودسكي', en: 'Nizhegorodsky', native: 'Нижегородский' },
      { tr: 'Sovetsky', ar: 'سوفيتسكي', en: 'Sovetsky', native: 'Советский' },
      { tr: 'Avtozavodsky', ar: 'أفتوزافودسكي', en: 'Avtozavodsky', native: 'Автозаводский' }
    ]
  },
  {
    tr: 'Chelyabinsk',
    ar: 'تشيليابنسك',
    en: 'Chelyabinsk',
    native: 'Челябинск',
    districts: [
      { tr: 'Tsentralny', ar: 'المركز', en: 'Tsentralny', native: 'Центральный' },
      { tr: 'Sovetsky', ar: 'سوفيتسكي', en: 'Sovetsky', native: 'Советский' }
    ]
  },
  {
    tr: 'Samara',
    ar: 'سامارا',
    en: 'Samara',
    native: 'Самара',
    districts: [
      { tr: 'Leninsky', ar: 'لينينسكي', en: 'Leninsky', native: 'Ленинский' },
      { tr: 'Samarsky', ar: 'سامارسكي', en: 'Samarsky', native: 'Самарский' }
    ]
  },
  {
    tr: 'Ufa',
    ar: 'أوفا',
    en: 'Ufa',
    native: 'Уфа',
    districts: [
      { tr: 'Kirovsky', ar: 'كيروفسكي', en: 'Kirovsky', native: 'Кировский' },
      { tr: 'Leninsky', ar: 'لينينسكي', en: 'Leninsky', native: 'Ленинский' }
    ]
  },
  {
    tr: 'Rostov-na-Donu',
    ar: 'روستوف على نهر الدون',
    en: 'Rostov-on-Don',
    native: 'Ростов-на-Дону',
    districts: [
      { tr: 'Kirovsky', ar: 'كيروفسكي', en: 'Kirovsky', native: 'Кировский' },
      { tr: 'Leninsky', ar: 'لينينسكي', en: 'Leninsky', native: 'Ленинский' },
      { tr: 'Voroshilovsky', ar: 'فوروشيلوفسكي', en: 'Voroshilovsky', native: 'Ворошиловский' }
    ]
  },
  {
    tr: 'Krasnodar',
    ar: 'كراسنودار',
    en: 'Krasnodar',
    native: 'Краснодар',
    districts: [
      { tr: 'Tsentralny', ar: 'المركز', en: 'Tsentralny', native: 'Центральный' },
      { tr: 'Zapadny', ar: 'الغربي', en: 'Zapadny', native: 'Западный' },
      { tr: 'Prikubansky', ar: 'بريكوبانسكي', en: 'Prikubansky', native: 'Прикубанский' }
    ]
  },
  {
    tr: 'Omsk',
    ar: 'أومسك',
    en: 'Omsk',
    native: 'Омск',
    districts: [
      { tr: 'Tsentralny', ar: 'المركز', en: 'Tsentralny', native: 'Центральный' }
    ]
  },
  {
    tr: 'Voronej',
    ar: 'فورونيج',
    en: 'Voronezh',
    native: 'Воронеж',
    districts: [
      { tr: 'Tsentralny', ar: 'المركز', en: 'Tsentralny', native: 'Центральный' }
    ]
  },
  {
    tr: 'Soçi',
    ar: 'سوتشي',
    en: 'Sochi',
    native: 'Сочи',
    districts: [
      { tr: 'Tsentralny', ar: 'المركز', en: 'Tsentralny', native: 'Центральный' },
      { tr: 'Adlersky', ar: 'أدلر', en: 'Adlersky', native: 'Адлерский' },
      { tr: 'Khostinsky', ar: 'خوستا', en: 'Khostinsky', native: 'Хостинский' },
      { tr: 'Lazarevsky', ar: 'لازاريفسكي', en: 'Lazarevsky', native: 'Лазаревский' }
    ]
  }
];

// 🇰🇼 KUWAIT DATA
export const KUWAIT_CITIES: CityData[] = [
  {
    tr: 'Kuveyt Başkent',
    ar: 'العاصمة (الكويت)',
    districts: [
      { tr: 'Sharq', ar: 'شرق' },
      { tr: 'Qibla', ar: 'قبلة' },
      { tr: 'Mirqab', ar: 'المرقاب' },
      { tr: 'Dasman', ar: 'دسمان' },
      { tr: 'Shuwaikh', ar: 'الشويخ' },
      { tr: 'Abdullah Al-Salem', ar: 'ضاحية عبد الله السالم' }
    ]
  },
  {
    tr: 'Hawalli',
    ar: 'حولي',
    districts: [
      { tr: 'Salmiya', ar: 'السالمية' },
      { tr: 'Hawalli Merkez', ar: 'حولي' },
      { tr: 'Jabriya', ar: 'الجابرية' },
      { tr: 'Rumaithiya', ar: 'الرميثية' },
      { tr: 'Bayan', ar: 'بيان' },
      { tr: 'Mishref', ar: 'مشرف' }
    ]
  },
  {
    tr: 'Farwaniya',
    ar: 'الفروانية',
    districts: [
      { tr: 'Farwaniya Merkez', ar: 'الفروانية' },
      { tr: 'Khaitan', ar: 'خيطان' },
      { tr: 'Andalous', ar: 'الأندلس' },
      { tr: 'Ardiya', ar: 'العارضية' },
      { tr: 'Jleeb Al-Shuyoukh', ar: 'جليب الشيوخ' }
    ]
  },
  {
    tr: 'Ahmadi',
    ar: 'الأحمدي',
    districts: [
      { tr: 'Ahmadi Merkez', ar: 'الأحمدي' },
      { tr: 'Fahaheel', ar: 'الفحيحيل' },
      { tr: 'Mangaf', ar: 'المنقف' },
      { tr: 'Mahboula', ar: 'المهبولة' },
      { tr: 'Egaila', ar: 'العقيلة' }
    ]
  },
  {
    tr: 'Jahra',
    ar: 'الجهراء',
    districts: [
      { tr: 'Jahra Merkez', ar: 'الجهراء' },
      { tr: 'Qasr', ar: 'القصر' },
      { tr: 'Waha', ar: 'الواحة' },
      { tr: 'Oyoun', ar: 'العيون' }
    ]
  },
  {
    tr: 'Mubarak Al-Kabeer',
    ar: 'مبارك الكبير',
    districts: [
      { tr: 'Qurain', ar: 'القرين' },
      { tr: 'Qusoor', ar: 'القصور' },
      { tr: 'Sabah Al-Salem', ar: 'صباح السالم' },
      { tr: 'Messila', ar: 'المسيلة' }
    ]
  }
];

// 🇶🇦 QATAR DATA
export const QATAR_CITIES: CityData[] = [
  {
    tr: 'Doha',
    ar: 'الدوحة',
    districts: [
      { tr: 'West Bay', ar: 'الخليج الغربي (دفنة)' },
      { tr: 'The Pearl', ar: 'اللؤلؤة' },
      { tr: 'Al Sadd', ar: 'السد' },
      { tr: 'Msheireb', ar: 'مشيرب' },
      { tr: 'Old Airport', ar: 'المطار القديم' },
      { tr: 'Al Hilal', ar: 'الهلال' },
      { tr: 'Bin Mahmoud', ar: 'بن محمود' },
      { tr: 'Al Dafna', ar: 'الدفنة' }
    ]
  },
  {
    tr: 'Al Rayyan',
    ar: 'الريان',
    districts: [
      { tr: 'Al Waab', ar: 'الوعب' },
      { tr: 'Muaither', ar: 'معيذر' },
      { tr: 'Al Gharrafa', ar: 'الغرافة' },
      { tr: 'Education City', ar: 'المدينة التعليمية' }
    ]
  },
  {
    tr: 'Al Wakrah',
    ar: 'الوكرة',
    districts: [
      { tr: 'Al Wakrah Merkez', ar: 'مدينة الوكرة' },
      { tr: 'Al Wukair', ar: 'الوكير' }
    ]
  },
  {
    tr: 'Al Khor',
    ar: 'الخور',
    districts: [
      { tr: 'Al Khor Merkez', ar: 'الخور' },
      { tr: 'Ras Laffan', ar: 'رأس لفان' }
    ]
  },
  {
    tr: 'Lusail',
    ar: 'لوسيل',
    districts: [
      { tr: 'Marina District', ar: 'منطقة المارينا' },
      { tr: 'Fox Hills', ar: 'فوكس هيلز' },
      { tr: 'Qetaifan', ar: 'قطيفان' }
    ]
  }
];

// 🇯🇴 JORDAN DATA
export const JORDAN_CITIES: CityData[] = [
  {
    tr: 'Amman',
    ar: 'عمان',
    districts: [
      { tr: 'Abdoun', ar: 'عبدون' },
      { tr: 'Sweifieh', ar: 'الصويفية' },
      { tr: 'Shmeisani', ar: 'الشميساني' },
      { tr: 'Jabal Amman', ar: 'جبل عمان' },
      { tr: 'Jabal Al-Weibdeh', ar: 'جبل اللويبدة' },
      { tr: 'Khalda', ar: 'خلدا' },
      { tr: 'Dabouq', ar: 'دابوق' },
      { tr: 'Tlaa Al-Ali', ar: 'تلاع العلي' },
      { tr: 'Jubaiha', ar: 'الجبيهة' },
      { tr: 'Marj Al-Hamam', ar: 'مرج الحمام' }
    ]
  },
  { tr: 'Zarqa', ar: 'الزرقاء', districts: [{ tr: 'New Zarqa', ar: 'الزرقاء الجديدة' }, { tr: 'Rusaifa', ar: 'الرصيفة' }] },
  { tr: 'Irbid', ar: 'إربد', districts: [{ tr: 'University', ar: 'شارع الجامعة' }, { tr: 'Husn', ar: 'الحصن' }] },
  { tr: 'Aqaba', ar: 'العقبة', districts: [{ tr: 'Tala Bay', ar: 'تالا باي' }, { tr: 'Ayla', ar: 'أيلة' }] }
];

// 🇱🇧 LEBANON DATA
export const LEBANON_CITIES: CityData[] = [
  {
    tr: 'Beyrut',
    ar: 'بيروت',
    districts: [
      { tr: 'Hamra', ar: 'الحمراء' },
      { tr: 'Achrafieh', ar: 'الأشرفية' },
      { tr: 'Verdun', ar: 'فردان' },
      { tr: 'Mar Mikhael', ar: 'مار مخايل' },
      { tr: 'Gemmayzeh', ar: 'الجميزة' },
      { tr: 'Raouche', ar: 'الروشة' },
      { tr: 'Downtown (Solidere)', ar: 'وسط بيروت (سوليدير)' }
    ]
  },
  { tr: 'Trablusşam', ar: 'طرابلس', districts: [{ tr: 'Mina', ar: 'الميناء' }, { tr: 'Tall', ar: 'التل' }] },
  { tr: 'Sayda', ar: 'صيدا', districts: [{ tr: 'Dekerman', ar: 'الدكرمان' }] },
  { tr: 'Counieh (Jounieh)', ar: 'جونيه', districts: [{ tr: 'Kaslik', ar: 'الكسليك' }, { tr: 'Sarba', ar: 'صربا' }] }
];

// 🇺🇸 USA DATA
export const USA_CITIES: CityData[] = [
  {
    tr: 'New York',
    ar: 'نيويورك',
    en: 'New York City',
    native: 'New York City',
    districts: [
      { tr: 'Manhattan', ar: 'مانهاتن', en: 'Manhattan', native: 'Manhattan' },
      { tr: 'Brooklyn', ar: 'بروكلين', en: 'Brooklyn', native: 'Brooklyn' },
      { tr: 'Queens', ar: 'كوينز', en: 'Queens', native: 'Queens' },
      { tr: 'The Bronx', ar: 'ذا برونكس', en: 'The Bronx', native: 'The Bronx' },
      { tr: 'Staten Island', ar: 'ستاتن آيلاند', en: 'Staten Island', native: 'Staten Island' }
    ]
  },
  {
    tr: 'Los Angeles',
    ar: 'لوس أنجلوس',
    en: 'Los Angeles',
    native: 'Los Angeles',
    districts: [
      { tr: 'Downtown LA', ar: 'وسط المدينة', en: 'Downtown LA', native: 'Downtown LA' },
      { tr: 'Hollywood', ar: 'هوليوود', en: 'Hollywood', native: 'Hollywood' },
      { tr: 'Beverly Hills', ar: 'بيفرلي هيلز', en: 'Beverly Hills', native: 'Beverly Hills' },
      { tr: 'Santa Monica', ar: 'سانتا مونيكا', en: 'Santa Monica', native: 'Santa Monica' }
    ]
  },
  {
    tr: 'Chicago',
    ar: 'شيكاغو',
    en: 'Chicago',
    native: 'Chicago',
    districts: [
      { tr: 'The Loop', ar: 'ذا لوب', en: 'The Loop', native: 'The Loop' },
      { tr: 'Lincoln Park', ar: 'لينكولن بارك', en: 'Lincoln Park', native: 'Lincoln Park' }
    ]
  },
  {
    tr: 'Houston',
    ar: 'هيوستن',
    en: 'Houston',
    native: 'Houston',
    districts: [
      { tr: 'Downtown', ar: 'الوسط', en: 'Downtown', native: 'Downtown' },
      { tr: 'The Woodlands', ar: 'ذا وودلاندز', en: 'The Woodlands', native: 'The Woodlands' }
    ]
  }
];

// 🇫🇷 FRANCE DATA
export const FRANCE_CITIES: CityData[] = [
  {
    tr: 'Paris',
    ar: 'باريس',
    en: 'Paris',
    native: 'Paris',
    districts: [
      { tr: '1er Arrondissement (Louvre)', ar: 'الدائرة الأولى (اللوفر)', en: '1st Arr. (Louvre)', native: '1er Arrondissement' },
      { tr: '8e Arrondissement (Champs-Élysées)', ar: 'الدائرة الثامنة (الشانزلزيه)', en: '8th Arr. (Champs-Élysées)', native: '8e Arrondissement' },
      { tr: '16e Arrondissement (Passy)', ar: 'الدائرة 16', en: '16th Arr.', native: '16e Arrondissement' },
      { tr: '18e Arrondissement (Montmartre)', ar: 'الدائرة 18 (مونمارتر)', en: '18th Arr. (Montmartre)', native: '18e Arrondissement' }
    ]
  },
  {
    tr: 'Lyon',
    ar: 'ليون',
    en: 'Lyon',
    native: 'Lyon',
    districts: [
      { tr: 'Presquîle', ar: 'بريسكيل', en: 'Presquîle', native: 'Presquîle' },
      { tr: 'Vieux Lyon', ar: 'ليون القديمة', en: 'Vieux Lyon', native: 'Vieux Lyon' }
    ]
  },
  {
    tr: 'Marseille',
    ar: 'مارسيليا',
    en: 'Marseille',
    native: 'Marseille',
    districts: [
      { tr: 'Vieux-Port', ar: 'الميناء القديم', en: 'Vieux-Port', native: 'Vieux-Port' }
    ]
  },
  {
    tr: 'Nice',
    ar: 'نيس',
    en: 'Nice',
    native: 'Nice',
    districts: [
      { tr: 'Promenade des Anglais', ar: 'بروميناد ديز آنغليه', en: 'Promenade des Anglais', native: 'Promenade des Anglais' }
    ]
  }
];

// Re-import Turkey cities from turkey_cities
import { TURKEY_CITIES } from './turkey_cities';
export { TURKEY_CITIES };

// 🌟 MAIN LIST OF ALL SUPPORTED COUNTRIES
// Prioritized exactly per user requirement:
// [Turkey, Germany, Norway, Russia, Netherlands, UK, Sweden, Saudi Arabia, UAE/Dubai, Syria, Iraq, Egypt]
export const ALL_COUNTRIES: CountryData[] = [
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
    code: 'DE',
    phoneCode: '+49',
    flag: '🇩🇪',
    nameAr: 'ألمانيا',
    nameTr: 'Almanya',
    nameEn: 'Germany',
    cityLabelAr: 'المدينة (Stadt)',
    cityLabelTr: 'Stadt / Şehir',
    districtLabelAr: 'المنطقة / الحي (Bezirk / Stadtteil)',
    districtLabelTr: 'Bezirk / Stadtteil',
    cities: GERMANY_CITIES
  },
  {
    code: 'NO',
    phoneCode: '+47',
    flag: '🇳🇴',
    nameAr: 'النرويج',
    nameTr: 'Norveç',
    nameEn: 'Norway',
    cityLabelAr: 'المدينة (By / Kommune)',
    cityLabelTr: 'By / Kommune',
    districtLabelAr: 'المنطقة / الحي (Bydel / Område)',
    districtLabelTr: 'Bydel / Område',
    cities: NORWAY_CITIES
  },
  {
    code: 'RU',
    phoneCode: '+7',
    flag: '🇷🇺',
    nameAr: 'روسيا',
    nameTr: 'Rusya',
    nameEn: 'Russia',
    cityLabelAr: 'المدينة (Город)',
    cityLabelTr: 'Город / Şehir',
    districtLabelAr: 'المنطقة / الحي (Район)',
    districtLabelTr: 'Район / Bölge',
    cities: RUSSIA_CITIES
  },
  {
    code: 'NL',
    phoneCode: '+31',
    flag: '🇳🇱',
    nameAr: 'هولندا',
    nameTr: 'Hollanda',
    nameEn: 'Netherlands',
    cityLabelAr: 'المدينة (Stad / Gemeente)',
    cityLabelTr: 'Stad / Gemeente',
    districtLabelAr: 'المنطقة / الحي (Wijk / Buurt)',
    districtLabelTr: 'Wijk / Buurt',
    cities: NETHERLANDS_CITIES
  },
  {
    code: 'GB',
    phoneCode: '+44',
    flag: '🇬🇧',
    nameAr: 'المملكة المتحدة (بريطانيا)',
    nameTr: 'Birleşik Krallık (İngiltere)',
    nameEn: 'United Kingdom',
    cityLabelAr: 'المدينة (City)',
    cityLabelTr: 'City / Şehir',
    districtLabelAr: 'المنطقة / الحي (Borough / Area)',
    districtLabelTr: 'Borough / Area',
    cities: UK_CITIES
  },
  {
    code: 'SE',
    phoneCode: '+46',
    flag: '🇸🇪',
    nameAr: 'السويد',
    nameTr: 'İsveç',
    nameEn: 'Sweden',
    cityLabelAr: 'المدينة (Stad / Kommun)',
    cityLabelTr: 'Stad / Kommun',
    districtLabelAr: 'المنطقة / الحي (Stadsdel / Område)',
    districtLabelTr: 'Stadsdel / Område',
    cities: SWEDEN_CITIES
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
    nameAr: 'الإمارات (دبي / أبوظبي)',
    nameTr: 'BAE (Dubai / Abu Dabi)',
    nameEn: 'UAE (Dubai / Abu Dhabi)',
    cityLabelAr: 'الإمارة / المدينة',
    cityLabelTr: 'Emirlik / Şehir',
    districtLabelAr: 'المنطقة / الحي',
    districtLabelTr: 'Bölge / Semt',
    cities: UAE_CITIES
  },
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
    code: 'IQ',
    phoneCode: '+964',
    flag: '🇮🇶',
    nameAr: 'العراق',
    nameTr: 'Irak',
    nameEn: 'Iraq',
    cityLabelAr: 'المحافظة / المدينة',
    cityLabelTr: 'Vilayet / Şehir',
    districtLabelAr: 'المنطقة / الحي',
    districtLabelTr: 'Bölge / Semt',
    cities: IRAQ_CITIES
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
  },
  {
    code: 'KW',
    phoneCode: '+965',
    flag: '🇰🇼',
    nameAr: 'الكويت',
    nameTr: 'Kuveyt',
    nameEn: 'Kuwait',
    cityLabelAr: 'المحافظة / المدينة',
    cityLabelTr: 'Vilayet / Şehir',
    districtLabelAr: 'المنطقة / الحي',
    districtLabelTr: 'Bölge / Semt',
    cities: KUWAIT_CITIES
  },
  {
    code: 'QA',
    phoneCode: '+974',
    flag: '🇶🇦',
    nameAr: 'قطر',
    nameTr: 'Katar',
    nameEn: 'Qatar',
    cityLabelAr: 'البلدية / المدينة',
    cityLabelTr: 'Belediye / Şehir',
    districtLabelAr: 'المنطقة / الحي',
    districtLabelTr: 'Bölge',
    cities: QATAR_CITIES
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
    code: 'US',
    phoneCode: '+1',
    flag: '🇺🇸',
    nameAr: 'الولايات المتحدة (أمريكا)',
    nameTr: 'Amerika (ABD)',
    nameEn: 'United States',
    cityLabelAr: 'المدينة (City)',
    cityLabelTr: 'City / Şehir',
    districtLabelAr: 'المنطقة / المقاطعة (District / County)',
    districtLabelTr: 'District / County',
    cities: USA_CITIES
  },
  {
    code: 'FR',
    phoneCode: '+33',
    flag: '🇫🇷',
    nameAr: 'فرنسا',
    nameTr: 'Fransa',
    nameEn: 'France',
    cityLabelAr: 'المدينة (Ville)',
    cityLabelTr: 'Ville / Şehir',
    districtLabelAr: 'الدائرة / الحي (Arrondissement)',
    districtLabelTr: 'Arrondissement',
    cities: FRANCE_CITIES
  }
];

// Helper to get formatted display name for a country
export function getCountryDisplayName(country: CountryData, lang?: Lang): string {
  if (country.code === 'TR') {
    return `${country.flag} Türkiye / تركيا`;
  }
  if (country.code === 'DE') {
    return `${country.flag} Deutschland / ألمانيا`;
  }
  if (country.code === 'NO') {
    return `${country.flag} Norge / النرويج`;
  }
  if (country.code === 'RU') {
    return `${country.flag} Россия / روسيا`;
  }
  if (country.code === 'NL') {
    return `${country.flag} Nederland / هولندا`;
  }
  if (country.code === 'GB') {
    return `${country.flag} United Kingdom / بريطانيا`;
  }
  if (country.code === 'SE') {
    return `${country.flag} Sverige / السويد`;
  }
  if (country.code === 'SA') {
    return `${country.flag} السعودية / Saudi Arabia`;
  }
  if (country.code === 'AE') {
    return `${country.flag} الإمارات / دبي (UAE)`;
  }
  if (country.code === 'SY') {
    return `${country.flag} سوريا / Syria`;
  }
  if (country.code === 'IQ') {
    return `${country.flag} العراق / Iraq`;
  }
  if (country.code === 'EG') {
    return `${country.flag} مصر / Egypt`;
  }
  return `${country.flag} ${lang === 'ar' ? country.nameAr : country.nameTr} (${country.nameEn})`;
}

/**
 * STRICT NATIVE LANGUAGE ADDRESS RULE:
 * Province and City names are NOT translated into other languages,
 * they stay in the native language of that specific country for accurate shipping labels.
 * (e.g. Turkish for Turkey -> "İstanbul", Arabic for Saudi Arabia -> "الرياض", English for UK -> "London", German for Germany -> "Berlin")
 */
export function getCityDisplayName(city: CityData, countryCode: string, _lang?: Lang): string {
  if (!city) return '';
  if (countryCode === 'TR') {
    return city.tr; // Native Turkish for Turkey (e.g. İstanbul, Ankara, Mersin, Hatay)
  }
  const arabCountries = ['SA', 'AE', 'SY', 'IQ', 'EG', 'KW', 'QA', 'JO', 'LB'];
  if (arabCountries.includes(countryCode)) {
    return city.ar || city.tr; // Native Arabic for Arab countries
  }
  if (countryCode === 'RU') {
    return city.native || city.ar || city.en || city.tr; // Native Russian
  }
  // For Germany, Norway, Netherlands, Sweden, UK, France, USA: Native original spelling
  return city.native || city.en || city.tr || city.ar;
}

/**
 * STRICT NATIVE LANGUAGE DISTRICT RULE:
 * Returns the exact native district/borough/ilçe name of the selected country.
 */
export function getDistrictDisplayName(district: DistrictData, countryCode: string, _lang?: Lang): string {
  if (!district) return '';
  if (countryCode === 'TR') {
    return district.tr; // Native Turkish
  }
  const arabCountries = ['SA', 'AE', 'SY', 'IQ', 'EG', 'KW', 'QA', 'JO', 'LB'];
  if (arabCountries.includes(countryCode)) {
    return district.ar || district.tr; // Native Arabic
  }
  if (countryCode === 'RU') {
    return district.native || district.ar || district.en || district.tr; // Native Russian
  }
  return district.native || district.en || district.tr || district.ar;
}

// Helper to resolve Country Data from Phone Prefix or Country Code
export function getCountryByPhoneOrCode(phoneOrCode: string): CountryData {
  if (!phoneOrCode) return ALL_COUNTRIES[0]; // Default Turkey
  const clean = phoneOrCode.trim();

  // Match by code like 'TR', 'DE', 'NO', 'RU', 'NL', 'GB', 'SE', 'SA', 'AE', 'SY', 'IQ', 'EG'
  const matchByCode = ALL_COUNTRIES.find(c => c.code.toLowerCase() === clean.toLowerCase());
  if (matchByCode) return matchByCode;

  // Match by phone code like '+90', '+49', '+47', '+7', '+31', '+44', '+46', '+966', '+971', '+963', '+964', '+20'
  const matchByPhone = ALL_COUNTRIES.find(c => clean.startsWith(c.phoneCode));
  if (matchByPhone) return matchByPhone;

  return ALL_COUNTRIES[0]; // Default Turkey
}

/**
 * Text normalizer specifically tuned for Turkish, Arabic, and International geographical names
 */
export function cleanTextForLocationMatch(text: string): string {
  if (!text) return '';
  let str = text.toLowerCase().trim();

  // Handle Turkish specific chars
  str = str
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c');

  // Handle Arabic diacritics and letters
  str = str
    .replace(/[\u064B-\u065F\u0670]/g, '') // Tashkeel
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/^ال/g, ''); // strip definite article

  // Remove common administrative suffixes / keywords
  str = str
    .replace(/\b(ili|ilcesi|ilce|belediyesi|mahallesi|mah|mah\.|koyu|koy|province|governorate|district|suburb|quarter|county|state|city|town)\b/gi, '')
    .replace(/\b(ولاية|محافظة|منطقة|بلدية|حي|محلة|شارع|مدينة|بلدة)\b/g, '')
    .replace(/[^\w\s\u0600-\u06FF]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return str;
}

export interface MatchedLocationInfo {
  countryCode: string;
  country: CountryData;
  city: string; // The exact value needed for <select> (e.g. c.tr)
  cityObj: CityData | null;
  district: string; // The exact value needed for <select> (e.g. d.tr)
  districtObj: DistrictData | null;
  rawNeighborhood: string;
  rawPostalCode?: string;
  streetAddress: string;
}

/**
 * Smart matcher that takes raw values from Geocoder/Nominatim (lat, lng, address obj)
 * and accurately matches the exact City, District and Street details.
 */
export function matchLocationHierarchy(rawAddr: {
  country_code?: string;
  country?: string;
  state?: string;
  province?: string;
  city?: string;
  county?: string;
  district?: string;
  suburb?: string;
  city_district?: string;
  town?: string;
  village?: string;
  neighbourhood?: string;
  quarter?: string;
  road?: string;
  street?: string;
  pedestrian?: string;
  path?: string;
  house_number?: string;
  postcode?: string;
  postal_code?: string;
  display_name?: string;
}): MatchedLocationInfo {
  const countryCodeFound = (rawAddr.country_code || '').toUpperCase();
  const matchedCountry = ALL_COUNTRIES.find(
    c => c.code.toUpperCase() === countryCodeFound || (c.nameEn && c.nameEn.toUpperCase() === (rawAddr.country || '').toUpperCase())
  ) || ALL_COUNTRIES[0];

  // Candidates for City
  const cityCandidates = [
    rawAddr.province,
    rawAddr.state,
    rawAddr.city,
    rawAddr.town
  ].filter(Boolean).map(s => String(s));

  // Alias lookup for Turkish provinces
  const TR_ALIASES: Record<string, string> = {
    'icel': 'Mersin',
    'içel': 'Mersin',
    'antakya': 'Hatay',
    'antep': 'Gaziantep',
    'urfa': 'Şanlıurfa',
    'maras': 'Kahramanmaraş',
    'maraş': 'Kahramanmaraş',
    'dersim': 'Tunceli',
    'afyon': 'Afyonkarahisar',
    'izmit': 'Kocaeli'
  };

  let matchedCityObj: CityData | null = null;
  let finalCityName = '';

  for (const raw of cityCandidates) {
    const cleaned = cleanTextForLocationMatch(raw);
    if (!cleaned) continue;

    // Check alias
    if (TR_ALIASES[cleaned]) {
      const aliasCity = matchedCountry.cities.find(c => c.tr.toLowerCase() === TR_ALIASES[cleaned].toLowerCase());
      if (aliasCity) {
        matchedCityObj = aliasCity;
        finalCityName = aliasCity.tr;
        break;
      }
    }

    // Direct match against country cities
    const found = matchedCountry.cities.find(c => {
      const cCleanTr = cleanTextForLocationMatch(c.tr);
      const cCleanAr = cleanTextForLocationMatch(c.ar);
      const cCleanEn = c.en ? cleanTextForLocationMatch(c.en) : '';
      const cCleanNative = c.native ? cleanTextForLocationMatch(c.native) : '';

      return (
        cCleanTr === cleaned ||
        cCleanAr === cleaned ||
        (cCleanEn && cCleanEn === cleaned) ||
        (cCleanNative && cCleanNative === cleaned) ||
        cleaned.includes(cCleanTr) ||
        (cCleanTr.length > 3 && cCleanTr.includes(cleaned)) ||
        (cCleanAr.length > 3 && cleaned.includes(cCleanAr))
      );
    });

    if (found) {
      matchedCityObj = found;
      finalCityName = found.tr;
      break;
    }
  }

  // If still not matched, fallback to first raw city candidate
  if (!finalCityName && cityCandidates.length > 0) {
    finalCityName = cityCandidates[0];
  }

  // Candidates for District
  const districtCandidates = [
    rawAddr.county,
    rawAddr.district,
    rawAddr.suburb,
    rawAddr.city_district,
    rawAddr.town,
    rawAddr.village
  ].filter(Boolean).map(s => String(s));

  let matchedDistrictObj: DistrictData | null = null;
  let finalDistrictName = '';

  if (matchedCityObj && matchedCityObj.districts.length > 0) {
    for (const raw of districtCandidates) {
      const cleaned = cleanTextForLocationMatch(raw);
      if (!cleaned) continue;

      const found = matchedCityObj.districts.find(d => {
        const dCleanTr = cleanTextForLocationMatch(d.tr);
        const dCleanAr = cleanTextForLocationMatch(d.ar);
        const dCleanEn = d.en ? cleanTextForLocationMatch(d.en) : '';

        return (
          dCleanTr === cleaned ||
          dCleanAr === cleaned ||
          (dCleanEn && dCleanEn === cleaned) ||
          cleaned.includes(dCleanTr) ||
          (dCleanTr.length > 3 && dCleanTr.includes(cleaned))
        );
      });

      if (found) {
        matchedDistrictObj = found;
        finalDistrictName = found.tr;
        break;
      }
    }
  }

  if (!finalDistrictName && districtCandidates.length > 0) {
    finalDistrictName = districtCandidates[0];
  }

  const rawNeighborhood = rawAddr.neighbourhood || rawAddr.quarter || rawAddr.suburb || rawAddr.village || '';
  const rawRoad = rawAddr.road || rawAddr.street || rawAddr.pedestrian || rawAddr.path || '';
  const rawHouseNo = rawAddr.house_number ? (rawAddr.house_number.toLowerCase().startsWith('no') ? rawAddr.house_number : `No:${rawAddr.house_number}`) : '';

  let streetAddress = '';
  if (rawRoad && rawHouseNo) {
    const cleanSt = rawRoad.replace(/\bCadde\b/gi, 'Cad.').replace(/\bSokak\b/gi, 'Sok.');
    streetAddress = `${cleanSt} ${rawHouseNo}`;
  } else if (rawRoad) {
    streetAddress = rawRoad;
  } else if (rawAddr.display_name) {
    const parts = rawAddr.display_name.split(',').map((p: string) => p.trim());
    if (parts.length > 0) {
      streetAddress = parts.slice(0, 2).join(', ');
    }
  }

  const rawPostalCode = rawAddr.postcode || rawAddr.postal_code || '';

  return {
    countryCode: matchedCountry.code,
    country: matchedCountry,
    city: finalCityName,
    cityObj: matchedCityObj,
    district: finalDistrictName,
    districtObj: matchedDistrictObj,
    rawNeighborhood,
    rawPostalCode,
    streetAddress
  };
}

export function buildGoogleFormattedAddress(params: {
  neighborhood?: string;
  street?: string;
  buildingNo?: string;
  postalCode?: string;
  district?: string;
  city?: string;
  rawFormattedAddress?: string;
}): string {
  const { neighborhood, street, buildingNo, postalCode, district, city, rawFormattedAddress } = params;

  let cleanNeigh = '';
  if (neighborhood) {
    const trimmed = neighborhood.trim();
    cleanNeigh = trimmed.toLowerCase().includes('mah') ? trimmed : `${trimmed} Mah.`;
  }

  let cleanStreet = '';
  if (street && buildingNo) {
    const cleanSt = street.replace(/\bCadde\b/gi, 'Cad.').replace(/\bSokak\b/gi, 'Sok.');
    const cleanNo = buildingNo.toLowerCase().startsWith('no') ? buildingNo : `No:${buildingNo}`;
    cleanStreet = `${cleanSt} ${cleanNo}`;
  } else if (street) {
    cleanStreet = street.replace(/\bCadde\b/gi, 'Cad.').replace(/\bSokak\b/gi, 'Sok.');
  }

  let locTail = '';
  if (district && city) {
    locTail = `${district}/${city}`;
  } else if (district || city) {
    locTail = (district || city)!;
  }

  let postalLoc = '';
  if (postalCode && locTail) {
    postalLoc = `${postalCode} ${locTail}`;
  } else if (locTail) {
    postalLoc = locTail;
  } else if (postalCode) {
    postalLoc = postalCode;
  }

  const parts: string[] = [];
  if (cleanNeigh) parts.push(cleanNeigh);
  if (cleanStreet) parts.push(cleanStreet);
  if (postalLoc) parts.push(postalLoc);

  const cleanRaw = rawFormattedAddress
    ? rawFormattedAddress.replace(/,\s*(Türkiye|Turkey|TR)$/i, '').trim()
    : '';

  // إذا كانت أي معلومة أساسية ناقصة (رقم المبنى أو الحي) وعندنا عنوان كامل جاهز من مزود الخدمة،
  // استخدم العنوان الكامل الجاهز لأنه أدق وأكمل من الأجزاء المُستخرجة يدوياً
  const missingCriticalInfo = !buildingNo || !neighborhood;
  if (missingCriticalInfo && cleanRaw) {
    return cleanRaw;
  }

  if (parts.length > 0) {
    return parts.join(', ');
  }

  if (cleanRaw) {
    return cleanRaw;
  }

  return '';
}
