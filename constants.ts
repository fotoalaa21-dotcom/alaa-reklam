
import { Category, ContactInfo, Product, UmbrellaGroup } from './types';

export const CONTACT_INFO: ContactInfo = {
  phone: "905360618314",
  whatsapp: "905360618314",
  email: "info@alaareklam.com",
  address: "Demirtaş, 203. Cad. NO: 133, 33090 Toroslar/Mersin",
  instagram: "@fotoalaareklam"
};

export const OFFICIAL_UMBRELLAS: UmbrellaGroup[] = [
  {
    id: 'umbrella1',
    umbrellaId: 1,
    nameAr: 'اللوحات الإعلانية والطباعة الكبرى',
    nameTr: 'Tabelalar, Vinil, Folyo & UV',
    nameEn: 'Signage, Large Format & Installation',
    shortNameAr: 'اللوحات الإعلانية والطباعة الكبرى',
    shortNameTr: 'Tabela ve Dış Mekan',
    icon: 'fa-sign-hanging',
    catIds: [2, 8, 28, 44, 3, 4, 7, 26]
  },
  {
    id: 'umbrella2',
    umbrellaId: 2,
    nameAr: 'ستاندات العرض والرايات الإعلانية',
    nameTr: 'Bayrak ve Stand Sistemleri',
    nameEn: 'Display Stands & Promotional Flags',
    shortNameAr: 'ستاندات العرض والرايات الإعلانية',
    shortNameTr: 'Display ve Bayrak',
    icon: 'fa-flag',
    catIds: [5, 29, 30, 31, 6, 32, 33, 34]
  },
  {
    id: 'umbrella3',
    umbrellaId: 3,
    nameAr: 'المطبوعات الورقية والشركات',
    nameTr: 'Matbaa ve Kurumsal Baskı',
    nameEn: 'Paper & Corporate Printing',
    shortNameAr: 'المطبوعات الورقية والشركات',
    shortNameTr: 'Matbaa ve Kurumsal',
    icon: 'fa-id-card',
    catIds: [9, 35, 12, 10, 11, 36, 37, 38, 39, 40, 13, 16]
  },
  {
    id: 'umbrella4',
    umbrellaId: 4,
    nameAr: 'التغليف والعلب وحلول المطاعم',
    nameTr: 'Ambalaj, Çanta ve Kutu',
    nameEn: 'Packaging, Boxes & Restaurant Solutions',
    shortNameAr: 'التغليف والعلب وحلول المطاعم',
    shortNameTr: 'Ambalaj ve Kutu',
    icon: 'fa-box-open',
    catIds: [41, 14, 42, 15]
  },
  {
    id: 'umbrella5',
    umbrellaId: 5,
    nameAr: 'الهدايا الدعائية والملابس والحراري',
    nameTr: 'Promosyon ve Tekstil',
    nameEn: 'Promotional Gifts, Apparel & Sublimation',
    shortNameAr: 'الهدايا الدعائية والملابس والحراري',
    shortNameTr: 'Promosyon ve Tekstil',
    icon: 'fa-gift',
    catIds: [18, 43, 17, 19]
  },
  {
    id: 'umbrella6',
    umbrellaId: 6,
    nameAr: 'منتجات الليزر والمناسبات والإيبوكسي',
    nameTr: 'Lazer, Epoksi ve Özel Hediyeler',
    nameEn: 'Laser, Events & Epoxy Crafts',
    shortNameAr: 'منتجات الليزر والمناسبات والإيبوكسي',
    shortNameTr: 'Lazer ve Epoksi',
    icon: 'fa-tree',
    catIds: [20, 45, 21, 22]
  },
  {
    id: 'umbrella7',
    umbrellaId: 7,
    nameAr: 'الوكالة الرقمية وتطوير المواقع والتصميم والتسويق',
    nameTr: 'Dijital Ajans, Web & Tasarım',
    nameEn: 'Digital Agency, Web & Marketing',
    shortNameAr: 'الوكالة الرقمية والتصميم والتسويق',
    shortNameTr: 'Dijital Ajans & Web',
    icon: 'fa-laptop-code',
    catIds: [27, 23, 1]
  },
  {
    id: 'umbrella8',
    umbrellaId: 8,
    nameAr: 'التصوير الفوتوغرافي والإنتاج المرئي والألبومات',
    nameTr: 'Fotoğrafçılık, Video & Albüm',
    nameEn: 'Photography, Video & Albums',
    shortNameAr: 'التصوير والإنتاج المرئي والألبومات',
    shortNameTr: 'Fotoğrafçılık & Video',
    icon: 'fa-camera',
    catIds: [24]
  }
];

export const CATEGORIES: Category[] = [
  // --- المظلة 1: اللوحات الإعلانية والطباعة الكبرى (Tabelalar, Vinil, Folyo & UV) ---
  { id: 2, umbrellaId: 1, umbrellaNameAr: "اللوحات الإعلانية والطباعة الكبرى", umbrellaNameTr: "Tabelalar, Vinil, Folyo & UV", nameAr: "آرمات خارجية", nameTr: "Dış Mekan Tabela ve Kutu Harf", nameEn: "Outdoor Signage & 3D Box Letters", icon: "fa-sign-hanging" },
  { id: 8, umbrellaId: 1, umbrellaNameAr: "اللوحات الإعلانية والطباعة الكبرى", umbrellaNameTr: "Tabelalar, Vinil, Folyo & UV", nameAr: "لوغو وديكور داخلي", nameTr: "İç Mekan Logo ve Dekorasyon", nameEn: "Indoor 3D Logo & Office Decor", icon: "fa-gem" },
  { id: 28, umbrellaId: 1, umbrellaNameAr: "اللوحات الإعلانية والطباعة الكبرى", umbrellaNameTr: "Tabelalar, Vinil, Folyo & UV", nameAr: "طباعة الفلكس والشوادر", nameTr: "Vinil ve Branda Baskı", nameEn: "Flex Banner & Tarpaulin Printing", icon: "fa-scroll" },
  { id: 44, umbrellaId: 1, umbrellaNameAr: "اللوحات الإعلانية والطباعة الكبرى", umbrellaNameTr: "Tabelalar, Vinil, Folyo & UV", nameAr: "اللوحات العقارية", nameTr: "Emlak Tabela ve Afişleri", nameEn: "Real Estate Signage & Property Boards", icon: "fa-building" },
  { id: 3, umbrellaId: 1, umbrellaNameAr: "اللوحات الإعلانية والطباعة الكبرى", umbrellaNameTr: "Tabelalar, Vinil, Folyo & UV", nameAr: "لواصق البلور والفينيل", nameTr: "Cam Folyo, Sticker ve Bas-Kes", nameEn: "Window Graphics, Vinyl & Die-Cut Stickers", icon: "fa-sticky-note" },
  { id: 4, umbrellaId: 1, umbrellaNameAr: "اللوحات الإعلانية والطباعة الكبرى", umbrellaNameTr: "Tabelalar, Vinil, Folyo & UV", nameAr: "طباعة الألواح الصلبة (UV)", nameTr: "Dekota, Pleksi ve Sert Zemin UV Baskı", nameEn: "Rigid Board UV Print (Forex, Acrylic, Composite, Magnet)", icon: "fa-layer-group" },
  { id: 7, umbrellaId: 1, umbrellaNameAr: "اللوحات الإعلانية والطباعة الكبرى", umbrellaNameTr: "Tabelalar, Vinil, Folyo & UV", nameAr: "ورق الجدران والكانفاس والبوسترات", nameTr: "Billboard, Duvar Kağıdı ve Kanvas Tablo", nameEn: "Billboards, Custom Wallpaper & Canvas Prints", icon: "fa-image" },
  { id: 26, umbrellaId: 1, umbrellaNameAr: "اللوحات الإعلانية والطباعة الكبرى", umbrellaNameTr: "Tabelalar, Vinil, Folyo & UV", nameAr: "خدمات التركيب والتطبيق الميداني", nameTr: "Montaj, Uygulama ve Bakım Hizmetleri", nameEn: "Field Installation & Maintenance Services", icon: "fa-tools" },

  // --- المظلة 2: ستاندات العرض والرايات الإعلانية (Bayrak ve Stand Sistemleri) ---
  { id: 5, umbrellaId: 2, umbrellaNameAr: "ستاندات العرض والرايات الإعلانية", umbrellaNameTr: "Bayrak ve Stand Sistemleri", nameAr: "أعلام الريشة والشاطئ", nameTr: "Yelken ve Plaj Bayrağı (Olta Bayrak)", nameEn: "Feather & Beach Sail Flags", icon: "fa-flag" },
  { id: 29, umbrellaId: 2, umbrellaNameAr: "ستاندات العرض والرايات الإعلانية", umbrellaNameTr: "Bayrak ve Stand Sistemleri", nameAr: "أعلام المقام الرسمية", nameTr: "Makam Bayrağı ve Direği", nameEn: "Official Executive Office Flags", icon: "fa-landmark" },
  { id: 30, umbrellaId: 2, umbrellaNameAr: "ستاندات العرض والرايات الإعلانية", umbrellaNameTr: "Bayrak ve Stand Sistemleri", nameAr: "أعلام الطاولات", nameTr: "Masa Bayrağı", nameEn: "Custom Desk Flags", icon: "fa-flag-checkered" },
  { id: 31, umbrellaId: 2, umbrellaNameAr: "ستاندات العرض والرايات الإعلانية", umbrellaNameTr: "Bayrak ve Stand Sistemleri", nameAr: "أعلام السواري والزينة والأقمشة", nameTr: "Gönder, Kırlangıç ve Kumaş Bayrak", nameEn: "Flagpole, Swallowtail, Bunting & Fabric Printing", icon: "fa-wind" },
  { id: 6, umbrellaId: 2, umbrellaNameAr: "ستاندات العرض والرايات الإعلانية", umbrellaNameTr: "Bayrak ve Stand Sistemleri", nameAr: "ستاندات الرول أب والمسرح", nameTr: "Roll-Up, X-Banner ve Örümcek Stand", nameEn: "Roll-Up, X-Banner & Pop-Up Spider Backdrops", icon: "fa-chalkboard" },
  { id: 32, umbrellaId: 2, umbrellaNameAr: "ستاندات العرض والرايات الإعلانية", umbrellaNameTr: "Bayrak ve Stand Sistemleri", nameAr: "طاولات الترويج وستاندات العرض", nameTr: "Tanıtım Standı, Menü Panosu ve Broşürlük", nameEn: "Promo Counters, Menu Stands & Brochure Holders", icon: "fa-bullhorn" },
  { id: 33, umbrellaId: 2, umbrellaNameAr: "ستاندات العرض والرايات الإعلانية", umbrellaNameTr: "Bayrak ve Stand Sistemleri", nameAr: "ستاندات الرصيف والدوبا والإطارات", nameTr: "Kaldırım Panosu, Reklam Dubası ve Çerçeveler", nameEn: "Pavement A-Boards, Parking Bollards & Snap Frames", icon: "fa-road" },
  { id: 34, umbrellaId: 2, umbrellaNameAr: "ستاندات العرض والرايات الإعلانية", umbrellaNameTr: "Bayrak ve Stand Sistemleri", nameAr: "البالونات الهوائية والمجسمات", nameTr: "Şişme Reklam Balonu ve Maskot Ürünleri", nameEn: "Inflatable Advertising Balloons & Air Dancers", icon: "fa-parachute-box" },

  // --- المظلة 3: المطبوعات الورقية والشركات (Matbaa ve Kurumsal Baskı) ---
  { id: 9, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal Baskı", nameAr: "بطاقات العمل والكروت", nameTr: "Kartvizit Baskı", nameEn: "Business Cards Printing", icon: "fa-id-card" },
  { id: 35, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal Baskı", nameAr: "كروت تعليق الأبواب", nameTr: "Kapı Askı Kartı", nameEn: "Door Hanger Cards", icon: "fa-door-open" },
  { id: 12, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal Baskı", nameAr: "البروشورات والمنيو والكتالوجات", nameTr: "Broşür, Menü ve Katalog Baskı", nameEn: "Brochures, Menus & Catalogs", icon: "fa-newspaper" },
  { id: 10, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal Baskı", nameAr: "مغناطيس البراد", nameTr: "Buzdolabı Magneti Baskı", nameEn: "Fridge Magnets Printing", icon: "fa-magnet" },
  { id: 11, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal Baskı", nameAr: "الملصقات والستيكرات الورقية", nameTr: "Kağıt ve Kuşe Etiket / Sticker Baskı", nameEn: "Paper & Roll Labels / Stickers", icon: "fa-tags" },
  { id: 36, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal Baskı", nameAr: "الفولدرات وحافظات العقود", nameTr: "Cepli Sunum Dosyası ve Klasör", nameEn: "Presentation Folders & Document Holders", icon: "fa-folder-open" },
  { id: 37, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal Baskı", nameAr: "أوراق المراسلات والترويسة", nameTr: "Antetli Kağıt Baskı", nameEn: "Corporate Letterheads", icon: "fa-file-alt" },
  { id: 38, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal Baskı", nameAr: "الأظرف الرسمية", nameTr: "Kurumsal Diplomat ve Torba Zarf", nameEn: "Official Corporate Envelopes", icon: "fa-envelope-open-text" },
  { id: 39, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal Baskı", nameAr: "دفاتر الفواتير المكربنة", nameTr: "Otokopili Fatura, İrsaliye ve Makbuz", nameEn: "NCR Carbonless Invoice & Receipt Books", icon: "fa-file-invoice" },
  { id: 40, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal Baskı", nameAr: "مكعبات ودفاتر الملاحظات", nameTr: "Küp Bloknot ve Spiralli Defter", nameEn: "Cube Notepads & Spiral Notebooks", icon: "fa-book" },
  { id: 13, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal Baskı", nameAr: "الأختام والشهادات والتقاويم", nameTr: "Otomatik Kaşe, Sertifika ve Takvim", nameEn: "Stamps, Certificates & Calendars", icon: "fa-stamp" },
  { id: 16, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal Baskı", nameAr: "منتجات وخدمات السيارات", nameTr: "Araç Ürünleri, Plakalık ve Oto Kokusu", nameEn: "Automotive Products, Plate Holders & Air Fresheners", icon: "fa-car" },

  // --- المظلة 4: التغليف والعلب وحلول المطاعم (Ambalaj, Çanta ve Kutu) ---
  { id: 41, umbrellaId: 4, umbrellaNameAr: "التغليف والعلب وحلول المطاعم", umbrellaNameTr: "Ambalaj, Çanta ve Kutu", nameAr: "الأكياس والحقائب المطبوعة", nameTr: "Karton, Kraft ve Bez Çanta", nameEn: "Paper, Kraft & Tote Shopping Bags", icon: "fa-shopping-bag" },
  { id: 14, umbrellaId: 4, umbrellaNameAr: "التغليف والعلب وحلول المطاعم", umbrellaNameTr: "Ambalaj, Çanta ve Kutu", nameAr: "علب المنتجات وصناديق الشحن", nameTr: "Ürün, Kargo ve Gıda Kutuları", nameEn: "Product, Shipping & Food Boxes", icon: "fa-box-open" },
  { id: 42, umbrellaId: 4, umbrellaNameAr: "التغليف والعلب وحلول المطاعم", umbrellaNameTr: "Ambalaj, Çanta ve Kutu", nameAr: "مستلزمات التغليف والقهوة", nameTr: "Mağaza Poşeti, Kahve Ambalajı ve Paketleme", nameEn: "Store Bags, Coffee Pouches & Wrapping Supplies", icon: "fa-boxes-packing" },
  { id: 15, umbrellaId: 4, umbrellaNameAr: "التغليف والعلب وحلول المطاعم", umbrellaNameTr: "Ambalaj, Çanta ve Kutu", nameAr: "مستلزمات المطاعم والكافيهات", nameTr: "Restoran ve Kafe Baskılı Ürünleri", nameEn: "Restaurant & Cafe Branded Supplies (HoReCa)", icon: "fa-utensils" },

  // --- المظلة 5: الهدايا الدعائية والملابس والحراري (Promosyon ve Tekstil) ---
  { id: 18, umbrellaId: 5, umbrellaNameAr: "الهدايا الدعائية والملابس والحراري", umbrellaNameTr: "Promosyon ve Tekstil", nameAr: "هدايا ترويجية ومكتبية", nameTr: "Kurumsal ve Ofis Promosyon Ürünleri", nameEn: "Corporate & Office Promotional Gifts", icon: "fa-gift" },
  { id: 43, umbrellaId: 5, umbrellaNameAr: "الهدايا الدعائية والملابس والحراري", umbrellaNameTr: "Promosyon ve Tekstil", nameAr: "دروع وجوائز", nameTr: "Plaket, Kristal ve Ödül Ürünleri", nameEn: "Plaques, Crystal Awards & Trophies", icon: "fa-trophy" },
  { id: 17, umbrellaId: 5, umbrellaNameAr: "الهدايا الدعائية والملابس والحراري", umbrellaNameTr: "Promosyon ve Tekstil", nameAr: "زي العمل والملابس الموحدة", nameTr: "İş Elbisesi, Tişört ve Kurumsal Tekstil", nameEn: "Workwear, Uniforms & Custom Apparel", icon: "fa-tshirt" },
  { id: 19, umbrellaId: 5, umbrellaNameAr: "الهدايا الدعائية والملابس والحراري", umbrellaNameTr: "Promosyon ve Tekstil", nameAr: "الطباعة الحرارية والهدايا الشخصية", nameTr: "Süblimasyon ve Kişiye Özel Hediyelik Baskı", nameEn: "Sublimation & Personalized Photo Gifts", icon: "fa-mug-hot" },

  // --- المظلة 6: منتجات الليزر والمناسبات والإيبوكسي (Lazer, Epoksi ve Özel Hediyeler) ---
  { id: 20, umbrellaId: 6, umbrellaNameAr: "منتجات الليزر والمناسبات والإيبوكسي", umbrellaNameTr: "Lazer, Epoksi ve Özel Hediyeler", nameAr: "منتجات الخشب والليزر", nameTr: "Ahşap ve Lazer Kesim Ürünleri", nameEn: "Wood & Laser Cut Products", icon: "fa-tree" },
  { id: 45, umbrellaId: 6, umbrellaNameAr: "منتجات الليزر والمناسبات والإيبوكسي", umbrellaNameTr: "Lazer, Epoksi ve Özel Hediyeler", nameAr: "مستلزمات وهدايا رمضان", nameTr: "Ramazan Malzemeleri ve Hediyelikler", nameEn: "Ramadan Supplies & Gifts", icon: "fa-moon" },
  { id: 21, umbrellaId: 6, umbrellaNameAr: "منتجات الليزر والمناسبات والإيبوكسي", umbrellaNameTr: "Lazer, Epoksi ve Özel Hediyeler", nameAr: "تجهيزات الأفراح والمناسبات", nameTr: "Söz, Nişan, Düğün ve Organizasyon Ürünleri", nameEn: "Wedding, Engagement & Event Supplies", icon: "fa-heart" },
  { id: 22, umbrellaId: 6, umbrellaNameAr: "منتجات الليزر والمناسبات والإيبوكسي", umbrellaNameTr: "Lazer, Epoksi ve Özel Hediyeler", nameAr: "فنون الريزين والإيبوكسي", nameTr: "Epoksi ve Reçine Özel Tasarımlar", nameEn: "Epoxy & Resin Art Designs", icon: "fa-fill-drip" },

  // --- المظلة 7: الوكالة الرقمية وتطوير المواقع والتصميم والتسويق (Dijital Ajans, Web & Tasarım) ---
  { id: 27, umbrellaId: 7, umbrellaNameAr: "الوكالة الرقمية وتطوير المواقع والتصميم والتسويق", umbrellaNameTr: "Dijital Ajans, Web & Tasarım", nameAr: "الخدمات البرمجية والمواقع", nameTr: "Web Tasarım ve Yazılım Hizmetleri", nameEn: "Software, E-Commerce & Web Development", icon: "fa-laptop-code" },
  { id: 23, umbrellaId: 7, umbrellaNameAr: "الوكالة الرقمية وتطوير المواقع والتصميم والتسويق", umbrellaNameTr: "Dijital Ajans, Web & Tasarım", nameAr: "خدمات التصميم الغرافيكي", nameTr: "Grafik Tasarım ve Kurumsal Kimlik", nameEn: "Graphic Design & Brand Identity", icon: "fa-pen-nib" },
  { id: 1, umbrellaId: 7, umbrellaNameAr: "الوكالة الرقمية وتطوير المواقع والتصميم والتسويق", umbrellaNameTr: "Dijital Ajans, Web & Tasarım", nameAr: "التسويق الرقمي وإدارة الحملات", nameTr: "Dijital Pazarlama, SEO ve Reklam Yönetimi", nameEn: "Digital Marketing, SEO & Ad Campaigns", icon: "fa-bullhorn" },

  // --- المظلة 8: التصوير الفوتوغرافي والإنتاج المرئي والألبومات (Fotoğrafçılık, Video & Albüm) ---
  { id: 24, umbrellaId: 8, umbrellaNameAr: "التصوير الفوتوغرافي والإنتاج المرئي والألبومات", umbrellaNameTr: "Fotoğrafçılık, Video & Albüm", nameAr: "التصوير الفوتوغرافي والإنتاج المرئي والألبومات", nameTr: "Fotoğrafçılık, Video & Albüm", nameEn: "Photography, Video Production & Photo Albums", icon: "fa-camera" }
];


export const INITIAL_STATIC_PRODUCTS: ReadonlyArray<Product> = [];

export let PRODUCTS_DB: Product[] = [];


