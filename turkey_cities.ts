export interface NeighborhoodData {
  tr: string;
  ar: string;
}

export interface DistrictData {
  tr: string;
  ar: string;
  neighborhoods?: NeighborhoodData[];
}

export interface CityData {
  tr: string;
  ar: string;
  districts: DistrictData[];
}

export const TURKEY_CITIES: CityData[] = [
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
      { tr: 'Üsküdar', ar: 'أوسكودار' },
      { tr: 'Maltepe', ar: 'مالتيبيه' },
      { tr: 'Kartal', ar: 'كارتال' },
      { tr: 'Büyükçekmece', ar: 'بيوك تشيكمجة' },
      { tr: 'Ataşehir', ar: 'أتاشهير' },
      { tr: 'Gaziosmanpaşa', ar: 'غازي عثمان باشا' },
      { tr: 'Sancaktepe', ar: 'سانجاك تيبي' },
      { tr: 'Sultangazi', ar: 'سلطان غازي' },
      { tr: 'Tuzla', ar: 'توزلا' }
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
      { tr: 'Erdemli', ar: 'إردمبي' },
      { tr: 'Mut', ar: 'موت' },
      { tr: 'Gülnar', ar: 'غولنار' },
      { tr: 'Bozyazı', ar: 'بوزيازي' },
      { tr: 'Aydıncık', ar: 'أيدينجيك' },
      { tr: 'Çamlıyayla', ar: 'تشاملي يايلا' }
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
      { tr: 'Altındağ', ar: 'التنداغ' },
      { tr: 'Gölbaşı', ar: 'غولباشي' },
      { tr: 'Pursaklar', ar: 'بورسكلار' },
      { tr: 'Polatlı', ar: 'بولاتلي' }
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
      { tr: 'Kırıkhan', ar: 'قرقخان' },
      { tr: 'Dörtyol', ar: 'دورت يول' },
      { tr: 'Arsuz', ar: 'أرسوز' },
      { tr: 'Ezin', ar: 'أرزين' }
    ]
  },
  {
    tr: 'Gaziantep',
    ar: 'غازي عنتاب',
    districts: [
      { tr: 'Şahinbey', ar: 'شاهين بيه' },
      { tr: 'Şehitkamil', ar: 'شهيد كامل' },
      { tr: 'Nizip', ar: 'نيزيب' },
      { tr: 'Oğuzeli', ar: 'أوغوزالي' },
      { tr: 'İslahiye', ar: 'إصلاحية' },
      { tr: 'Nurdağı', ar: 'نورداغي' },
      { tr: 'Araban', ar: 'أربان' }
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
      { tr: 'Gaziemir', ar: 'غازي أمير' },
      { tr: 'Karabağlar', ar: 'كارابائلار' },
      { tr: 'Bayraklı', ar: 'بايركلي' },
      { tr: 'Torbalı', ar: 'توربالي' },
      { tr: 'Menemen', ar: 'مينمين' },
      { tr: 'Aliağa', ar: 'علي آغا' },
      { tr: 'Urla', ar: 'أورلا' },
      { tr: 'Çeşme', ar: 'تشيشمي' }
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
      { tr: 'Gemlik', ar: 'جمليك' },
      { tr: 'Mudanya', ar: 'مودانيا' },
      { tr: 'Gürsu', ar: 'غورسو' },
      { tr: 'Kestel', ar: 'كيستيل' }
    ]
  },
  {
    tr: 'Antalya',
    ar: 'أنطاليا',
    districts: [
      { tr: 'Muratpaşa', ar: 'مراد باشا' },
      { tr: 'Kepez', ar: 'كيبيز' },
      { tr: 'Konyaaltı', ar: 'كونياالتي' },
      { tr: 'Alanya', ar: 'ألانيا' },
      { tr: 'Manavgat', ar: 'منافغات' },
      { tr: 'Serik', ar: 'سيريك' },
      { tr: 'Kemer', ar: 'كيمير' },
      { tr: 'Kaş', ar: 'كاش' }
    ]
  },
  {
    tr: 'Adana',
    ar: 'أضنة',
    districts: [
      { tr: 'Seyhan', ar: 'سيحان' },
      { tr: 'Çukurova', ar: 'تشوكوروفا' },
      { tr: 'Yüreğir', ar: 'يوريغير' },
      { tr: 'Sarıçam', ar: 'ساريشام' },
      { tr: 'Ceyhan', ar: 'جيهان' },
      { tr: 'Kozan', ar: 'كوزان' }
    ]
  },
  {
    tr: 'Konya',
    ar: 'قونية',
    districts: [
      { tr: 'Selçuklu', ar: 'سلجوقي' },
      { tr: 'Meram', ar: 'مرام' },
      { tr: 'Karatay', ar: 'كاراطاي' },
      { tr: 'Ereğli', ar: 'إريغلي' },
      { tr: 'Akşehir', ar: 'أكشهير' }
    ]
  },
  {
    tr: 'Kocaeli',
    ar: 'كوجالي',
    districts: [
      { tr: 'İzmit', ar: 'إزميت' },
      { tr: 'Gebze', ar: 'غيبزي' },
      { tr: 'Darıca', ar: 'داريجة' },
      { tr: 'Körfez', ar: 'كورفيز' },
      { tr: 'Gölcük', ar: 'غولجوك' },
      { tr: 'Çayırova', ar: 'تشايروفا' },
      { tr: 'Kartepe', ar: 'كارتيبي' }
    ]
  },
  {
    tr: 'Sakarya',
    ar: 'سقاريا',
    districts: [
      { tr: 'Adapazarı', ar: 'أدابازاري' },
      { tr: 'Serdivan', ar: 'سيرديفان' },
      { tr: 'Erenler', ar: 'إرينلر' },
      { tr: 'Hendek', ar: 'هينديك' },
      { tr: 'Karasu', ar: 'كاراسو' },
      { tr: 'Akyazı', ar: 'أكيازي' }
    ]
  },
  {
    tr: 'Adıyaman',
    ar: 'أديامان',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Kahta', ar: 'كاهتا' },
      { tr: 'Besni', ar: 'بيسني' },
      { tr: 'Gölbaşı', ar: 'غولباشي' }
    ]
  },
  {
    tr: 'Afyonkarahisar',
    ar: 'أفيون قره حصار',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Sandıklı', ar: 'صانديكلي' },
      { tr: 'Dinar', ar: 'دينار' },
      { tr: 'Bolvadin', ar: 'بولفادين' }
    ]
  },
  {
    tr: 'Ağrı',
    ar: 'أغري',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Doğubayazıt', ar: 'دوغوبايزيد' },
      { tr: 'Patnos', ar: 'باتنوس' }
    ]
  },
  {
    tr: 'Amasya',
    ar: 'أماسيا',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Merzifon', ar: 'مرزيفون' },
      { tr: 'Suluova', ar: 'سولوأوفا' }
    ]
  },
  {
    tr: 'Artvin',
    ar: 'أرتوين',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Hopa', ar: 'هوبا' },
      { tr: 'Borçka', ar: 'بورتشكا' }
    ]
  },
  {
    tr: 'Aydın',
    ar: 'أيدين',
    districts: [
      { tr: 'Efeler', ar: 'إفيلر' },
      { tr: 'Nazilli', ar: 'نازيلي' },
      { tr: 'Söke', ar: 'سوكي' },
      { tr: 'Kuşadası', ar: 'كوشاداسي' },
      { tr: 'Didim', ar: 'ديديم' }
    ]
  },
  {
    tr: 'Balıkesir',
    ar: 'بالق أسيير',
    districts: [
      { tr: 'Karesi', ar: 'كاريسي' },
      { tr: 'Altıeylül', ar: 'التي أيلول' },
      { tr: 'Bandırma', ar: 'باندرما' },
      { tr: 'Edremit', ar: 'إذرميت' },
      { tr: 'Ayvalık', ar: 'أيفاليك' }
    ]
  },
  {
    tr: 'Bilecik',
    ar: 'بيليجيك',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Bozüyük', ar: 'بوزويوك' }
    ]
  },
  {
    tr: 'Bingöl',
    ar: 'بينغول',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Genç', ar: 'غينتش' },
      { tr: 'Solhan', ar: 'سولهان' }
    ]
  },
  {
    tr: 'Bitlis',
    ar: 'بتليس',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Tatvan', ar: 'تاتوان' },
      { tr: 'Ahlat', ar: 'أحلاط' }
    ]
  },
  {
    tr: 'Bolu',
    ar: 'بولو',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Gerede', ar: 'غيريدي' }
    ]
  },
  {
    tr: 'Burdur',
    ar: 'بوردور',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Bucak', ar: 'بوجاك' }
    ]
  },
  {
    tr: 'Çanakkale',
    ar: 'جناق قلعة',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Biga', ar: 'بيغا' },
      { tr: 'Gelibolu', ar: 'غاليبولي' }
    ]
  },
  {
    tr: 'Çankırı',
    ar: 'تشانقري',
    districts: [
      { tr: 'Merkez', ar: 'المركز' }
    ]
  },
  {
    tr: 'Çorum',
    ar: 'تشروم',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Sungurlu', ar: 'سونغورلو' },
      { tr: 'Osmancık', ar: 'عثمانجيك' }
    ]
  },
  {
    tr: 'Denizli',
    ar: 'دينيزلي',
    districts: [
      { tr: 'Pamukkale', ar: 'باموكالي' },
      { tr: 'Merkezefendi', ar: 'مركز أفندي' },
      { tr: 'Çivril', ar: 'تشيفريل' }
    ]
  },
  {
    tr: 'Diyarbakır',
    ar: 'ديار بكر',
    districts: [
      { tr: 'Kayapınar', ar: 'كايابينار' },
      { tr: 'Bağlar', ar: 'باغلار' },
      { tr: 'Yenişehir', ar: 'ينيشهير' },
      { tr: 'Sur', ar: 'سور' },
      { tr: 'Ergani', ar: 'إرغاني' },
      { tr: 'Bismil', ar: 'بيسميل' }
    ]
  },
  {
    tr: 'Edirne',
    ar: 'أدرنة',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Keşan', ar: 'كيشان' },
      { tr: 'Uzunköprü', ar: 'اوزون كوبرو' }
    ]
  },
  {
    tr: 'Elazığ',
    ar: 'إلازيغ',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Kovancılar', ar: 'كوفانجيكار' }
    ]
  },
  {
    tr: 'Erzincan',
    ar: 'أرزنجان',
    districts: [
      { tr: 'Merkez', ar: 'المركز' }
    ]
  },
  {
    tr: 'Erzurum',
    ar: 'أرزروم',
    districts: [
      { tr: 'Yakutiye', ar: 'ياقوتية' },
      { tr: 'Palandöken', ar: 'بالاندوكين' },
      { tr: 'Aziziye', ar: 'عزيزية' }
    ]
  },
  {
    tr: 'Eskişehir',
    ar: 'أسيشهير',
    districts: [
      { tr: 'Odunpazarı', ar: 'أودون بازاري' },
      { tr: 'Tepebaşı', ar: 'تيبي باشي' }
    ]
  },
  {
    tr: 'Giresun',
    ar: 'غيرسون',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Bulancak', ar: 'بولانجاك' }
    ]
  },
  {
    tr: 'Gümüşhane',
    ar: 'غوموشخانة',
    districts: [
      { tr: 'Merkez', ar: 'المركز' }
    ]
  },
  {
    tr: 'Hakkari',
    ar: 'هكاري',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Yüksekova', ar: 'يوكسك أوفا' }
    ]
  },
  {
    tr: 'Isparta',
    ar: 'إسبرطة',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Yalvaç', ar: 'يالفاك' }
    ]
  },
  {
    tr: 'Kars',
    ar: 'قارس',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Sarıkamış', ar: 'ساريكاميش' }
    ]
  },
  {
    tr: 'Kastamonu',
    ar: 'قسطموني',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Tosya', ar: 'طوسية' }
    ]
  },
  {
    tr: 'Kayseri',
    ar: 'قيصري',
    districts: [
      { tr: 'Melikgazi', ar: 'ملك غازي' },
      { tr: 'Kocasinan', ar: 'كوجا سنان' },
      { tr: 'Talas', ar: 'طلاس' },
      { tr: 'Develi', ar: 'ديفيلي' }
    ]
  },
  {
    tr: 'Kırklareli',
    ar: 'قرقلر ايلي',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Lüleburgaz', ar: 'لولي بورغاس' }
    ]
  },
  {
    tr: 'Kırşehir',
    ar: 'قيرشهير',
    districts: [
      { tr: 'Merkez', ar: 'المركز' }
    ]
  },
  {
    tr: 'Kütahya',
    ar: 'كوتاهية',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Tavşanlı', ar: 'تاوشانلي' },
      { tr: 'Simav', ar: 'سيماف' }
    ]
  },
  {
    tr: 'Malatya',
    ar: 'ملطية',
    districts: [
      { tr: 'Battalgazi', ar: 'بطال غازي' },
      { tr: 'Yeşilyurt', ar: 'يشيل يورت' }
    ]
  },
  {
    tr: 'Manisa',
    ar: 'مانيسا',
    districts: [
      { tr: 'Yunusemre', ar: 'يونس أمره' },
      { tr: 'Şehzadeler', ar: 'شهزاده لير' },
      { tr: 'Akhisar', ar: 'أق حصار' },
      { tr: 'Turgutlu', ar: 'تورغوتلو' },
      { tr: 'Salihli', ar: 'صالحلي' }
    ]
  },
  {
    tr: 'Kahramanmaraş',
    ar: 'قهرمان مرعش',
    districts: [
      { tr: 'Onikişubat', ar: 'أون إيكي شوبات' },
      { tr: 'Dulkadiroğlu', ar: 'ذو القادر أوغلو' },
      { tr: 'Elbistan', ar: 'البستان' },
      { tr: 'Afşin', ar: 'أفشين' }
    ]
  },
  {
    tr: 'Mardin',
    ar: 'ماردين',
    districts: [
      { tr: 'Artuklu', ar: 'أرتوكلو' },
      { tr: 'Kızıltepe', ar: 'قزل تبه' },
      { tr: 'Nusaybin', ar: 'نصيبين' },
      { tr: 'Midyat', ar: 'ميديات' }
    ]
  },
  {
    tr: 'Muğla',
    ar: 'موغلا',
    districts: [
      { tr: 'Bodrum', ar: 'بودروم' },
      { tr: 'Fethiye', ar: 'فتحيّة' },
      { tr: 'Marmaris', ar: 'مرماريس' },
      { tr: 'Menteşe', ar: 'منتشة' },
      { tr: 'Milas', ar: 'ميلاس' }
    ]
  },
  {
    tr: 'Muş',
    ar: 'موش',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Bulanık', ar: 'بولانيك' }
    ]
  },
  {
    tr: 'Nevşehir',
    ar: 'نوشهر',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Ürgüp', ar: 'أورغوب' },
      { tr: 'Avanos', ar: 'أفانوس' }
    ]
  },
  {
    tr: 'Niğde',
    ar: 'نيغدة',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Bor', ar: 'بور' }
    ]
  },
  {
    tr: 'Ordu',
    ar: 'أوردو',
    districts: [
      { tr: 'Altınordu', ar: 'التين أوردو' },
      { tr: 'Ünye', ar: 'أونيه' },
      { tr: 'Fatsa', ar: 'فاتسا' }
    ]
  },
  {
    tr: 'Rize',
    ar: 'ريزة',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Çayeli', ar: 'تشايلي' },
      { tr: 'Ardeşen', ar: 'أرديشان' }
    ]
  },
  {
    tr: 'Samsun',
    ar: 'سامسون',
    districts: [
      { tr: 'Atakum', ar: 'أتاكوم' },
      { tr: 'İlkadım', ar: 'إلك أديم' },
      { tr: 'Canik', ar: 'جانيك' },
      { tr: 'Bafra', ar: 'بافرا' },
      { tr: 'Çarşamba', ar: 'تشارشامبا' }
    ]
  },
  {
    tr: 'Siirt',
    ar: 'سرت',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Kurtalan', ar: 'كورتالان' }
    ]
  },
  {
    tr: 'Sinop',
    ar: 'سينوب',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Boyabat', ar: 'بويابات' }
    ]
  },
  {
    tr: 'Sivas',
    ar: 'سيواس',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Şarkışla', ar: 'شاركيشلا' }
    ]
  },
  {
    tr: 'Tekirdağ',
    ar: 'تكيرداغ',
    districts: [
      { tr: 'Süleymanpaşa', ar: 'سليمان باشا' },
      { tr: 'Çorlu', ar: 'تشورلو' },
      { tr: 'Çerkezköy', ar: 'تشركيز كوي' },
      { tr: 'Kapaklı', ar: 'كاباكلي' }
    ]
  },
  {
    tr: 'Tokat',
    ar: 'توكات',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Erbaa', ar: 'إرباء' },
      { tr: 'Turhal', ar: 'تورهال' },
      { tr: 'Niksar', ar: 'نيكسار' }
    ]
  },
  {
    tr: 'Trabzon',
    ar: 'طرابزون',
    districts: [
      { tr: 'Ortahisar', ar: 'أورطاهيسار' },
      { tr: 'Akçaabat', ar: 'أكشا أباد' },
      { tr: 'Sürmene', ar: 'سورميني' },
      { tr: 'Of', ar: 'أوف' }
    ]
  },
  {
    tr: 'Tunceli',
    ar: 'تونجلي',
    districts: [
      { tr: 'Merkez', ar: 'المركز' }
    ]
  },
  {
    tr: 'Şanlıurfa',
    ar: 'شانلي أورفا',
    districts: [
      { tr: 'Haliliye', ar: 'خليلية' },
      { tr: 'Eyyübiye', ar: 'أيوبية' },
      { tr: 'Karaköprü', ar: 'كاركوبرو' },
      { tr: 'Siverek', ar: 'سيفيريك' },
      { tr: 'Viranşehir', ar: 'ويران شهير' },
      { tr: 'Suruç', ar: 'سروج' },
      { tr: 'Birecik', ar: 'بيريجيك' }
    ]
  },
  {
    tr: 'Uşak',
    ar: 'أوشاك',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Banaz', ar: 'باناز' }
    ]
  },
  {
    tr: 'Van',
    ar: 'فان',
    districts: [
      { tr: 'İpekyolu', ar: 'إيبيك يولو' },
      { tr: 'Tuşba', ar: 'توشبا' },
      { tr: 'Edremit', ar: 'إذرميت' },
      { tr: 'Erciş', ar: 'أرجش' }
    ]
  },
  {
    tr: 'Yozgat',
    ar: 'يوزغات',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Sorgun', ar: 'سورغون' }
    ]
  },
  {
    tr: 'Zonguldak',
    ar: 'زونغولداك',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Ereğli', ar: 'إريغلي' },
      { tr: 'Çaycuma', ar: 'تشايجوما' }
    ]
  },
  {
    tr: 'Aksaray',
    ar: 'أكسراي',
    districts: [
      { tr: 'Merkez', ar: 'المركز' }
    ]
  },
  {
    tr: 'Bayburt',
    ar: 'بايبورت',
    districts: [
      { tr: 'Merkez', ar: 'المركز' }
    ]
  },
  {
    tr: 'Karaman',
    ar: 'كارامان',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Ermenek', ar: 'إرمينيك' }
    ]
  },
  {
    tr: 'Kırıkkale',
    ar: 'قريق قلعة',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Yahşihan', ar: 'يحيشيخان' }
    ]
  },
  {
    tr: 'Batman',
    ar: 'باتمان',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Kozluk', ar: 'كوزلوك' }
    ]
  },
  {
    tr: 'Şırnak',
    ar: 'شرناق',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Cizre', ar: 'جزيرة ابن عمر' },
      { tr: 'Silopi', ar: 'سيلوبي' }
    ]
  },
  {
    tr: 'Bartın',
    ar: 'بارتين',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Amasra', ar: 'أماسرا' }
    ]
  },
  {
    tr: 'Ardahan',
    ar: 'أرداهان',
    districts: [
      { tr: 'Merkez', ar: 'المركز' }
    ]
  },
  {
    tr: 'Iğdır',
    ar: 'إغدير',
    districts: [
      { tr: 'Merkez', ar: 'المركز' }
    ]
  },
  {
    tr: 'Yalova',
    ar: 'يلوا',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Çiftlikköy', ar: 'تشيفتليك كوي' },
      { tr: 'Çınarcık', ar: 'تشينارجيك' }
    ]
  },
  {
    tr: 'Karabük',
    ar: 'كارابوك',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Safranbolu', ar: 'صفرنبول' }
    ]
  },
  {
    tr: 'Kilis',
    ar: 'كيليس',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Elbeyli', ar: 'إلبيلي' }
    ]
  },
  {
    tr: 'Osmaniye',
    ar: 'العثمانية',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Kadirli', ar: 'قديرلي' },
      { tr: 'Düziçi', ar: 'دوزيتشي' }
    ]
  },
  {
    tr: 'Düzce',
    ar: 'دوزجة',
    districts: [
      { tr: 'Merkez', ar: 'المركز' },
      { tr: 'Akçakoca', ar: 'أكشاكوجا' }
    ]
  }
];
