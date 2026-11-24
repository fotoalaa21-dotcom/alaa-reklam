
import { Category, ContactInfo, Product, UmbrellaGroup } from './types';

export const CONTACT_INFO: ContactInfo = {
  phone: "905360618314",
  whatsapp: "905360618314",
  email: "info@alaareklam.com",
  address: "Demirtaş, 203. Cad. NO: 133, 33090 Toroslar/Mersin",
  instagram: "@alaareklam"
};

export const OFFICIAL_UMBRELLAS: UmbrellaGroup[] = [
  {
    id: 'umbrella1',
    umbrellaId: 1,
    nameAr: 'اللوحات الإعلانية والطباعة الكبرى',
    nameTr: 'Tabela ve Dış Mekan Baskı',
    nameEn: 'Signage & Large Format Printing',
    shortNameAr: 'اللوحات الإعلانية والطباعة الكبرى',
    shortNameTr: 'Tabela ve Dış Mekan',
    icon: 'fa-sign-hanging',
    catIds: [2, 8, 28, 3, 4, 7]
  },
  {
    id: 'umbrella2',
    umbrellaId: 2,
    nameAr: 'ستاندات العرض والرايات الإعلانية',
    nameTr: 'Display ve Bayrak Ürünleri',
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
    nameTr: 'Ambalaj, Kutu ve Restoran Çözümleri',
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
    nameTr: 'Promosyon, Tekstil ve Süblimasyon',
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
    nameTr: 'Özel Tasarım, Lazer ve Epoksi',
    nameEn: 'Laser, Events & Epoxy Crafts',
    shortNameAr: 'منتجات الليزر والمناسبات والإيبوكسي',
    shortNameTr: 'Özel Tasarım ve El Sanatları',
    icon: 'fa-tree',
    catIds: [20, 21, 22]
  },
  {
    id: 'umbrella7',
    umbrellaId: 7,
    nameAr: 'الوكالة الرقمية والإنتاج والتطبيق',
    nameTr: 'Dijital Ajans, Prodüksiyon ve Montaj',
    nameEn: 'Digital Agency, Production & Installation',
    shortNameAr: 'الوكالة الرقمية والإنتاج والتطبيق',
    shortNameTr: 'Dijital, Prodüksiyon & Montaj',
    icon: 'fa-laptop-code',
    catIds: [27, 1, 24, 26]
  }
];

export const CATEGORIES: Category[] = [
  // --- المظلة 1: اللوحات الإعلانية والطباعة الكبرى (Tabela ve Dış Mekan) ---
  { id: 2, umbrellaId: 1, umbrellaNameAr: "اللوحات الإعلانية والطباعة الكبرى", umbrellaNameTr: "Tabela ve Dış Mekan", nameAr: "آرمات خارجية", nameTr: "Dış Mekan Tabela ve Kutu Harf", nameEn: "Outdoor Signage & 3D Box Letters", icon: "fa-sign-hanging" },
  { id: 8, umbrellaId: 1, umbrellaNameAr: "اللوحات الإعلانية والطباعة الكبرى", umbrellaNameTr: "Tabela ve Dış Mekan", nameAr: "لوغو وديكور داخلي", nameTr: "İç Mekan Logo ve Dekorasyon", nameEn: "Indoor 3D Logo & Office Decor", icon: "fa-gem" },
  { id: 28, umbrellaId: 1, umbrellaNameAr: "اللوحات الإعلانية والطباعة الكبرى", umbrellaNameTr: "Tabela ve Dış Mekan", nameAr: "طباعة الفلكس والشوادر والعقارات", nameTr: "Vinil Branda ve Emlak Afişi Baskı", nameEn: "Flex Banner, Tarpaulin & Real Estate Signs", icon: "fa-scroll" },
  { id: 3, umbrellaId: 1, umbrellaNameAr: "اللوحات الإعلانية والطباعة الكبرى", umbrellaNameTr: "Tabela ve Dış Mekan", nameAr: "لواصق البلور والفينيل والـ Bas-Kes", nameTr: "Cam Folyo, Sticker ve Bas-Kes", nameEn: "Window Graphics, Vinyl & Die-Cut Stickers", icon: "fa-sticky-note" },
  { id: 4, umbrellaId: 1, umbrellaNameAr: "اللوحات الإعلانية والطباعة الكبرى", umbrellaNameTr: "Tabela ve Dış Mekan", nameAr: "طباعة الألواح الصلبة ديكوتا وبليكسي وكومبوزيت وماغنيت", nameTr: "Dekota, Pleksi, Kompozit ve Magnet UV Baskı", nameEn: "Rigid Board UV Print (Forex, Acrylic, Composite, Magnet)", icon: "fa-layer-group" },
  { id: 7, umbrellaId: 1, umbrellaNameAr: "اللوحات الإعلانية والطباعة الكبرى", umbrellaNameTr: "Tabela ve Dış Mekan", nameAr: "البوسترات الطرقية وورق الجدران والكانفاس", nameTr: "Billboard, Duvar Kağıdı ve Kanvas Tablo", nameEn: "Billboards, Custom Wallpaper & Canvas Prints", icon: "fa-image" },

  // --- المظلة 2: ستاندات العرض والرايات الإعلانية (Display ve Bayrak) ---
  { id: 5, umbrellaId: 2, umbrellaNameAr: "ستاندات العرض والرايات الإعلانية", umbrellaNameTr: "Display ve Bayrak", nameAr: "أعلام الريشة والشاطئ", nameTr: "Yelken ve Plaj Bayrağı (Olta Bayrak)", nameEn: "Feather & Beach Sail Flags", icon: "fa-flag" },
  { id: 29, umbrellaId: 2, umbrellaNameAr: "ستاندات العرض والرايات الإعلانية", umbrellaNameTr: "Display ve Bayrak", nameAr: "أعلام المقام الرسمية", nameTr: "Makam Bayrağı ve Direği", nameEn: "Official Executive Office Flags", icon: "fa-landmark" },
  { id: 30, umbrellaId: 2, umbrellaNameAr: "ستاندات العرض والرايات الإعلانية", umbrellaNameTr: "Display ve Bayrak", nameAr: "أعلام الطاولات", nameTr: "Masa Bayrağı", nameEn: "Custom Desk Flags", icon: "fa-flag-checkered" },
  { id: 31, umbrellaId: 2, umbrellaNameAr: "ستاندات العرض والرايات الإعلانية", umbrellaNameTr: "Display ve Bayrak", nameAr: "أعلام السواري والسنونو والزينة وطباعة الأقمشة", nameTr: "Gönder, Kırlangıç, Süsleme Bayrak ve Kumaş Baskı", nameEn: "Flagpole, Swallowtail, Bunting & Fabric Printing", icon: "fa-wind" },
  { id: 6, umbrellaId: 2, umbrellaNameAr: "ستاندات العرض والرايات الإعلانية", umbrellaNameTr: "Display ve Bayrak", nameAr: "ستاندات الرول أب والإكس بنر والمسرح", nameTr: "Roll-Up, X-Banner ve Örümcek Stand", nameEn: "Roll-Up, X-Banner & Pop-Up Spider Backdrops", icon: "fa-chalkboard" },
  { id: 32, umbrellaId: 2, umbrellaNameAr: "ستاندات العرض والرايات الإعلانية", umbrellaNameTr: "Display ve Bayrak", nameAr: "طاولات الترويج وستاندات المنيو والبروشور", nameTr: "Tanıtım Standı, Menü Panosu ve Broşürlük", nameEn: "Promo Counters, Menu Stands & Brochure Holders", icon: "fa-bullhorn" },
  { id: 33, umbrellaId: 2, umbrellaNameAr: "ستاندات العرض والرايات الإعلانية", umbrellaNameTr: "Display ve Bayrak", nameAr: "ستاندات الرصيف والدوبا وإطارات البوستر", nameTr: "Kaldırım Panosu, Reklam Dubası ve Çerçeveler", nameEn: "Pavement A-Boards, Parking Bollards & Snap Frames", icon: "fa-road" },
  { id: 34, umbrellaId: 2, umbrellaNameAr: "ستاندات العرض والرايات الإعلانية", umbrellaNameTr: "Display ve Bayrak", nameAr: "المجسمات الإعلانية والبالونات الهوائية", nameTr: "Şişme Reklam Balonu ve Maskot Ürünleri", nameEn: "Inflatable Advertising Balloons & Air Dancers", icon: "fa-parachute-box" },

  // --- المظلة 3: المطبوعات الورقية والشركات (Matbaa ve Kurumsal) ---
  { id: 9, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal", nameAr: "بطاقات العمل والكروت", nameTr: "Kartvizit Baskı", nameEn: "Business Cards Printing", icon: "fa-id-card" },
  { id: 35, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal", nameAr: "كروت تعليق الأبواب", nameTr: "Kapı Askı Kartı", nameEn: "Door Hanger Cards", icon: "fa-door-open" },
  { id: 12, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal", nameAr: "البروشورات والإعلانات الورقية والكتالوجات", nameTr: "Broşür, El İlanı ve Katalog Baskı", nameEn: "Brochures, Flyers & Catalogs", icon: "fa-newspaper" },
  { id: 10, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal", nameAr: "مغناطيس البراد", nameTr: "Buzdolabı Magneti Baskı", nameEn: "Fridge Magnets Printing", icon: "fa-magnet" },
  { id: 11, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal", nameAr: "الملصقات والستيكرات الورقية", nameTr: "Kağıt ve Kuşe Etiket / Sticker Baskı", nameEn: "Paper & Roll Labels / Stickers", icon: "fa-tags" },
  { id: 36, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal", nameAr: "الفولدرات وحافظات العقود", nameTr: "Cepli Sunum Dosyası ve Klasör", nameEn: "Presentation Folders & Document Holders", icon: "fa-folder-open" },
  { id: 37, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal", nameAr: "أوراق المراسلات والترويسة", nameTr: "Antetli Kağıt Baskı", nameEn: "Corporate Letterheads", icon: "fa-file-alt" },
  { id: 38, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal", nameAr: "الأظرف الرسمية", nameTr: "Kurumsal Diplomat ve Torba Zarf", nameEn: "Official Corporate Envelopes", icon: "fa-envelope-open-text" },
  { id: 39, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal", nameAr: "دفاتر الفواتير المكرنبنة", nameTr: "Otokopili Fatura, İrsaliye ve Makbuz", nameEn: "NCR Carbonless Invoice & Receipt Books", icon: "fa-file-invoice" },
  { id: 40, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal", nameAr: "مكعبات ودفاتر الملاحظات", nameTr: "Küp Bloknot ve Spiralli Defter", nameEn: "Cube Notepads & Spiral Notebooks", icon: "fa-book" },
  { id: 13, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal", nameAr: "الأختام والشهادات والتقاويم", nameTr: "Otomatik Kaşe, Sertifika ve Takvim", nameEn: "Stamps, Certificates & Calendars", icon: "fa-stamp" },
  { id: 16, umbrellaId: 3, umbrellaNameAr: "المطبوعات الورقية والشركات", umbrellaNameTr: "Matbaa ve Kurumsal", nameAr: "منتجات وخدمات السيارات", nameTr: "Araç Ürünleri, Plakalık ve Oto Kokusu", nameEn: "Automotive Products, Plate Holders & Air Fresheners", icon: "fa-car" },

  // --- المظلة 4: التغليف والعلب وحلول المطاعم (Ambalaj ve Kutu) ---
  { id: 41, umbrellaId: 4, umbrellaNameAr: "التغليف والعلب وحلول المطاعم", umbrellaNameTr: "Ambalaj ve Kutu", nameAr: "أكياس وحقائب الكرتون", nameTr: "Karton, Kraft ve Bez Çanta", nameEn: "Paper, Kraft & Tote Shopping Bags", icon: "fa-shopping-bag" },
  { id: 14, umbrellaId: 4, umbrellaNameAr: "التغليف والعلب وحلول المطاعم", umbrellaNameTr: "Ambalaj ve Kutu", nameAr: "علب المنتجات وصناديق الشحن والوجبات والأحذية", nameTr: "Ürün, Kargo, Gıda ve Ayakkabı Kutusu", nameEn: "Product, Shipping, Food & Shoe Boxes", icon: "fa-box-open" },
  { id: 42, umbrellaId: 4, umbrellaNameAr: "التغليف والعلب وحلول المطاعم", umbrellaNameTr: "Ambalaj ve Kutu", nameAr: "مستلزمات تغليف وأكياس المتجر والقهوة", nameTr: "Mağaza Poşeti, Kahve Ambalajı ve Paketleme", nameEn: "Store Bags, Coffee Pouches & Wrapping Supplies", icon: "fa-boxes-packing" },
  { id: 15, umbrellaId: 4, umbrellaNameAr: "التغليف والعلب وحلول المطاعم", umbrellaNameTr: "Ambalaj ve Kutu", nameAr: "حلول ومستلزمات المطاعم من أكواب وسكر ومفارش ومناديل معطرة", nameTr: "Karton Bardak, Stick Şeker, Amerikan Servis ve Islak Mendil", nameEn: "HoReCa Cups, Stick Sugar, Placemats & Wet Wipes", icon: "fa-utensils" },

  // --- المظلة 5: الهدايا الدعائية والملابس والحراري (Promosyon ve Tekstil) ---
  { id: 18, umbrellaId: 5, umbrellaNameAr: "الهدايا الدعائية والملابس والحراري", umbrellaNameTr: "Promosyon ve Tekstil", nameAr: "هدايا ترويجية ومكتبية", nameTr: "Kurumsal ve Ofis Promosyon Ürünleri", nameEn: "Corporate & Office Promotional Gifts", icon: "fa-gift" },
  { id: 43, umbrellaId: 5, umbrellaNameAr: "الهدايا الدعائية والملابس والحراري", umbrellaNameTr: "Promosyon ve Tekstil", nameAr: "دروع وجوائز", nameTr: "Plaket, Kristal ve Ödül Ürünleri", nameEn: "Plaques, Crystal Awards & Trophies", icon: "fa-trophy" },
  { id: 17, umbrellaId: 5, umbrellaNameAr: "الهدايا الدعائية والملابس والحراري", umbrellaNameTr: "Promosyon ve Tekstil", nameAr: "زي العمل والملابس الموحدة", nameTr: "İş Elbisesi, Tişört ve Kurumsal Tekstil", nameEn: "Workwear, Uniforms & Custom Apparel", icon: "fa-tshirt" },
  { id: 19, umbrellaId: 5, umbrellaNameAr: "الهدايا الدعائية والملابس والحراري", umbrellaNameTr: "Promosyon ve Tekstil", nameAr: "الطباعة الحرارية والهدايا الشخصية", nameTr: "Süblimasyon ve Kişiye Özel Hediyelik Baskı", nameEn: "Sublimation & Personalized Photo Gifts", icon: "fa-mug-hot" },

  // --- المظلة 6: منتجات الليزر والمناسبات والإيبوكسي (Özel Tasarım ve El Sanatları) ---
  { id: 20, umbrellaId: 6, umbrellaNameAr: "منتجات الليزر والمناسبات والإيبوكسي", umbrellaNameTr: "Özel Tasarım ve El Sanatları", nameAr: "منتجات الخشب والليزر", nameTr: "Ahşap ve Lazer Kesim Ürünleri", nameEn: "Wood & Laser Cut Products", icon: "fa-tree" },
  { id: 21, umbrellaId: 6, umbrellaNameAr: "منتجات الليزر والمناسبات والإيبوكسي", umbrellaNameTr: "Özel Tasarım ve El Sanatları", nameAr: "تجهيزات الأفراح والمناسبات", nameTr: "Söz, Nişan, Düğün ve Organizasyon Ürünleri", nameEn: "Wedding, Engagement & Event Supplies", icon: "fa-heart" },
  { id: 22, umbrellaId: 6, umbrellaNameAr: "منتجات الليزر والمناسبات والإيبوكسي", umbrellaNameTr: "Özel Tasarım ve El Sanatları", nameAr: "فنون الريزين والإيبوكسي", nameTr: "Epoksi ve Reçine Özel Tasarımlar", nameEn: "Epoxy & Resin Art Designs", icon: "fa-fill-drip" },

  // --- المظلة 7: الوكالة الرقمية والإنتاج والتطبيق (Dijital, Prodüksiyon & Montaj) ---
  { id: 27, umbrellaId: 7, umbrellaNameAr: "الوكالة الرقمية والإنتاج والتطبيق", umbrellaNameTr: "Dijital, Prodüksiyon & Montaj", nameAr: "الخدمات البرمجية والمواقع", nameTr: "Web Tasarım ve Yazılım Hizmetleri", nameEn: "Software, E-Commerce & Web Development", icon: "fa-laptop-code" },
  { id: 1, umbrellaId: 7, umbrellaNameAr: "الوكالة الرقمية والإنتاج والتطبيق", umbrellaNameTr: "Dijital, Prodüksiyon & Montaj", nameAr: "خدمات التصميم والتسويق الرقمي", nameTr: "Grafik Tasarım ve Dijital Pazarlama", nameEn: "Graphic Design & Digital Marketing", icon: "fa-pen-nib" },
  { id: 24, umbrellaId: 7, umbrellaNameAr: "الوكالة الرقمية والإنتاج والتطبيق", umbrellaNameTr: "Dijital, Prodüksiyon & Montaj", nameAr: "خدمات التصوير والإنتاج المرئي ومعداته", nameTr: "Fotoğraf, Video Prodüksiyon ve Ekipman", nameEn: "Photography, Video Production & Equipment", icon: "fa-camera" },
  { id: 26, umbrellaId: 7, umbrellaNameAr: "الوكالة الرقمية والإنتاج والتطبيق", umbrellaNameTr: "Dijital, Prodüksiyon & Montaj", nameAr: "خدمات التركيب والصيانة", nameTr: "Montaj, Uygulama ve Bakım Hizmetleri", nameEn: "Signage Installation & Maintenance Services", icon: "fa-tools" }
];


// --- Data for Corporate Look (Authentic Testimonials & Clients) ---
export const TESTIMONIALS = [
  {
    id: 1,
    name: "م. أحمد يلماز",
    roleAr: "المدير التنفيذي - سلسلة مطاعم ليالي الشام",
    roleTr: "Yönetici - Şam Geceleri Restoranları",
    locationAr: "إسطنبول - الفاتح",
    locationTr: "İstanbul - Fatih",
    serviceAr: "أرمات واجهة مضيئة + منيو كوشيه حراري",
    serviceTr: "Işıklı Dış Cephe Tabelası + Mat Kuşe Menü",
    textAr: "تعامل راقي جداً وسرعة مذهلة في الطباعة والتسليم. قمنا بطباعة قوائم الطعام (المنيو) بعدة مقاسات مع السلفان الحراري المقاوم للماء، والأرمة المضيئة لواجهة الفرع الجديد. الألوان كانت مطابقة 100% للتصميم ومقاومة لعوامل الطقس.",
    textTr: "Son derece profesyonel bir iletişim ve inanılmaz bir teslimat hızı. Suya dayanıklı kuşe menülerimizi ve yeni şubemizin ışıklı tabelasını bastırdık. Renkler tasarımla birebir aynı ve hava koşullarına son derece dayanıklı.",
    avatar: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80",
    stars: 5,
    verified: true,
    dateAr: "منذ أسبوعين",
    dateTr: "2 hafta önce"
  },
  {
    id: 2,
    name: "سارة العبدالله",
    roleAr: "مديرة التسويق - شركة ريتال العقارية",
    roleTr: "Pazarlama Müdürü - Rital Gayrimenkul",
    locationAr: "مرسين - ميزيتلي",
    locationTr: "Mersin - Mezitli",
    serviceAr: "فولدرات فاخرة + كروت فيزيت يوفي بارز",
    serviceTr: "Kurumsal Sunum Dosyası + Kabartma Lak Kartvizit",
    textAr: "أفضل وأدق مطبعة رقمية تعاملنا معها في تركيا. تم تجهيز أرمات الـ CNC للواجهة، الفولدرات، وكروت الفيزيت الفاخرة للشركة في وقت قياسي وبأسعار مصنع منافسة جداً. التغليف كان ممتازاً ووصلت الشحنة بدون أي خدش.",
    textTr: "Türkiye'de çalıştığımız en titiz dijital baskı merkezi. CNC tabelalar, kurumsal sunum klasörlerimiz ve kabartma laklı kartvizitlerimiz rekor sürede teslim edildi. Paketleme kusursuzdu, çiziksiz ulaştı.",
    avatar: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=200&q=80",
    stars: 5,
    verified: true,
    dateAr: "منذ شهر",
    dateTr: "1 ay önce"
  },
  {
    id: 3,
    name: "عمر كوجا أوغلو",
    roleAr: "شريك مؤسس - كافيه ومحمصة ديلا روبا",
    roleTr: "Kurucu Ortak - Della Roba Roastery",
    locationAr: "أنقرة - تشانكايا",
    locationTr: "Ankara - Çankaya",
    serviceAr: "أكواب ورقية دبل + أكياس كرافت مسلفنة",
    serviceTr: "Çift Duvarlı Karton Bardak + Kraft Ambalaj",
    textAr: "طباعة الأكواب الكرتونية الدبل وأكياس التغليف الورقية الكرافت كانت متقنة للغاية بدون أي بهتان أو تسريب حبر. خدمة الشحن اللوجستي كانت دقيقة وفي الموعد تماماً. نوصي بالتعامل معهم لأي صاحب مشروع تجاري.",
    textTr: "Çift cidarlı sıcak içecek bardakları ve kraft kilitli ambalaj poşeti baskıları kusursuz yapılmış. Renklerde akma veya solma kesinlikle yok. Kargo tam vaktinde ulaştı, tüm işletmelere tavsiye ederiz.",
    avatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=200&q=80",
    stars: 5,
    verified: true,
    dateAr: "منذ 3 أسابيع",
    dateTr: "3 hafta önce"
  }
];

export const CLIENTS_LOGOS = [
  "https://upload.wikimedia.org/wikipedia/commons/thumb/9/96/Microsoft_logo_%282012%29.svg/1280px-Microsoft_logo_%282012%29.svg.png",
  "https://upload.wikimedia.org/wikipedia/commons/thumb/2/2f/Google_2015_logo.svg/2560px-Google_2015_logo.svg.png", 
  "https://upload.wikimedia.org/wikipedia/commons/thumb/5/51/Facebook_f_logo_%282019%29.svg/1200px-Facebook_f_logo_%282019%29.svg.png",
  "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e7/Instagram_logo_2016.svg/2048px-Instagram_logo_2016.svg.png",
  "https://upload.wikimedia.org/wikipedia/commons/thumb/4/41/Visa_2021.svg/1200px-Visa_2021.svg.png"
];

// Legacy static products backup (kept empty)
export const LEGACY_PRODUCTS_BACKUP: Product[] = [];
/*
  { 
    id: "DSG-ID", catId: 1, 
    nameAr: "هوية بصرية كاملة", nameTr: "Kurumsal Kimlik", 
    descAr: "انطلاقة قوية لمشروعك! باقة متكاملة تشمل (الشعار، كرت الفيزيت، الورق الرسمي، الفواتير، والأختام) بتصاميم موحدة ترسخ علامتك التجارية.", 
    descTr: "İşiniz için güçlü bir başlangıç! Logo, kartvizit, antetli kağıt ve fatura tasarımlarını içeren tam kapsamlı kurumsal kimlik paketi.",
    image: "https://images.unsplash.com/photo-1634942537034-2531766767d1?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "شامل اللوجو والمطبوعات", keywords: "هوية, براند" 
  },
  { 
    id: "DSG-ADS", catId: 1, 
    nameAr: "تصميم إعلانات ومطبوعات", nameTr: "Reklam Tasarımı", 
    descAr: "تصاميم إعلانية جذابة للفلايرات والبروشورات وإعلانات الطرق، مصممة خصيصاً لتوصيل رسالتك التسويقية بوضوح وجاذبية.", 
    descTr: "Broşür, el ilanı ve billboardlar için dikkat çekici reklam tasarımları. Mesajınızı en etkili şekilde iletmek için özel olarak hazırlanır.",
    image: "https://images.unsplash.com/photo-1542744094-24638eff58bb?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "للوجه الواحد", keywords: "فلاير, بروشور" 
  },
  // --- 2. Tabela ve Kutu Harf ---
  { 
      id: "KHT-SERIES", catId: 2, 
      nameAr: "أرمات حروف بارزة (3D)", nameTr: "Kutu Harf Tabela", 
      descAr: "امنح واجهة محلك الفخامة! حروف بارزة 3D بتصاميم عصرية وإضاءة مذهلة، مصنعة من أجود الخامات لمقاومة العوامل الجوية.", 
      descTr: "İş yerinize prestij katın! Modern tasarımlı, şık ışıklı 3D kutu harf tabelalar.",
      image: "https://images.unsplash.com/photo-1513542789411-b6a5d4f31634?auto=format&fit=crop&w=600&q=80", pricingMode: 'area', keywords: "أحرف بارزة, لوحة 3d"
  },
  { 
      id: "VINIL-SERIES", catId: 2, 
      nameAr: "أرمات فينيل (فلكس)", nameTr: "Vinil Tabela", 
      descAr: "الحل الاقتصادي والعملي للمساحات الكبيرة! لافتات فلكس مشدودة بإحكام مع طباعة عالية الدقة تضمن وضوح إعلانك من مسافات بعيدة.", 
      descTr: "Büyük alanlar için ekonomik çözüm! Uzaktan net görünen yüksek çözünürlüklü vinil germe tabelalar.",
      image: "https://images.unsplash.com/photo-1612831455359-970e23a1e4e8?auto=format&fit=crop&w=600&q=80", pricingMode: 'area', keywords: "فلكس, يافطة",
      variants: [
          { id: "Light", nameAr: "أرمة فينيل مضاءة", nameTr: "Işıklı Vinil", pricingMode: 'area', descAr: "صندوق مضيء يبرز ألوان التصميم ليلاً.", descTr: "Gece görünürlüğü için arkadan aydınlatmalı." },
          { id: "Non", nameAr: "أرمة فينيل غير مضاءة", nameTr: "Işıksız Vinil", pricingMode: 'area', descAr: "يافطة أمامية متينة واقتصادية.", descTr: "Ekonomik ve dayanıklı ışıksız tabela." }
      ]
  },
  { 
    id: "MESH", catId: 2, nameAr: "تغليف واجهات بالمش", nameTr: "Mesh Cephe Giydirme", 
    descAr: "استغل واجهة مبناك بالكامل! فينيل مثقب (مش) يسمح بمرور الضوء للداخل ويظهر كشاشة إعلانية ضخمة من الخارج.", 
    descTr: "Binanızı dev bir reklama dönüştürün! İçeriden dışarıyı gösteren, dışarıdan reklam görünen delikli vinil.",
    image: "https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=600&q=80", pricingMode: 'area' 
  },
  { 
    id: "NEON-CUST", catId: 2, nameAr: "لافتات نيون ليد", nameTr: "Neon Led Tabela", 
    descAr: "أضف لمسة عصرية ودافئة! نيون LED مرن بتصاميم وألوان جذابة، مثالي للكافيهات والمكاتب والديكور الداخلي.", 
    descTr: "Mekanınıza modern bir hava katın! Kafe ve ofisler için şık, renkli ve esnek Neon LED tabelalar.",
    image: "https://images.unsplash.com/photo-1540959733332-eab4deceeaf7?auto=format&fit=crop&w=600&q=80", pricingMode: 'area', keywords: "نيون, ديكور", note: "وقت التحضير 3 أيام" 
  },
  { 
    id: "SIGN-GEN", catId: 2, nameAr: "لوحات داخلية وخارجية", nameTr: "İç ve Dış Mekan Tabela", 
    descAr: "تنفيذ كافة أنواع اللوحات التوجيهية والإرشادية للمجمعات والمكاتب بخامات متعددة.", 
    descTr: "Ofis ve binalar için her türlü yönlendirme tabelası.", 
    image: "https://images.unsplash.com/photo-1521790563852-62bdc4fc90cd?auto=format&fit=crop&w=600&q=80", pricingMode: 'area' 
  },
  { 
    id: "GOLD-ACR", catId: 2, nameAr: "لوحات أكريليك ذهبي حفر", nameTr: "Altın Akrilik Lazer Oyma", 
    descAr: "قمة الفخامة! لوحات مرايا ذهبية محفورة بالليزر، مثالية لأسماء الشركات والمكاتب الراقية.", 
    descTr: "Lüksün zirvesi! Ofis girişleri için lazer kazımalı altın aynalı pleksi tabelalar.", 
    image: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=600&q=80", pricingMode: 'area' 
  },
  { 
      id: "LB-SERIES", catId: 2, 
      nameAr: "لايت بوكس (Lightbox)", nameTr: "Lightbox Tabela", 
      descAr: "اعرض منتجاتك بوضوح مذهل! صناديق إضاءة قماشية رفيعة جداً، إضاءة متجانسة وسهولة في تغيير التصميم.", 
      descTr: "Ürünlerinizi parlatın! İnce tasarımlı, kumaş baskılı ve homojen ışıklı modern lightbox tabelalar.",
      image: "https://images.unsplash.com/photo-1549435472-a0c563608172?auto=format&fit=crop&w=600&q=80", pricingMode: 'area', keywords: "لايت بوكس",
      variants: [
          { id: "m2", nameAr: "تفصيل بالمتر المربع", nameTr: "Özel Ölçü m²", pricingMode: 'area', descAr: "تفصيل كامل شامل الهيكل والإضاءة.", descTr: "Kasa ve led dahil tam takım özel üretim." },
          { id: "LB-3550", nameAr: "جاهز 35x50 سم", nameTr: "Hazır 35x50", pricingMode: 'unit' },
          { id: "LB-5070", nameAr: "جاهز 50x70 سم", nameTr: "Hazır 50x70", pricingMode: 'unit' },
          { id: "LB-70100", nameAr: "جاهز 70x100 سم", nameTr: "Hazır 70x100", pricingMode: 'unit' },
          { id: "LB-100150", nameAr: "جاهز 100x150 سم", nameTr: "Hazır 100x150", pricingMode: 'unit' },
          { id: "LB-CUST", nameAr: "مقاس خاص (للقطعة)", nameTr: "Özel Ölçü Adet", pricingMode: 'unit' },
          { id: "LB-PRT-ONLY", nameAr: "طباعة قماش لايت بوكس فقط", nameTr: "Sadece Kumaş Baskı", pricingMode: 'area', descAr: "غيار قماش لطباعة وتجديد اللايت بوكس.", descTr: "Mevcut lightbox'ınız için yedek kumaş baskısı." }
      ]
  },

  { id: "CANVAS", catId: 2, nameAr: "لوحات قماش كانفاس", nameTr: "Kanvas Tablo", descAr: "حوّل صورك إلى تحف فنية! طباعة عالية الدقة على قماش الكانفاس المشدود على إطار خشبي مخفي.", descTr: "Fotoğraflarınızı sanata dönüştürün! Ahşap şaseye gerilmiş yüksek kaliteli kanvas tablo baskısı.", image: "https://images.unsplash.com/photo-1579783902614-a3fb39279c0f?auto=format&fit=crop&w=600&q=80", pricingMode: 'area' },
  { 
      id: "EMLAK-SERIES", catId: 2, 
      nameAr: "لوحات عقارية", nameTr: "Emlak Afişi", 
      descAr: "بع عقارك أسرع! يافطات (للبيع / للإيجار) بألوان فاقعة وواضحة، جاهزة للتعليق فوراً مع حلقات معدنية.", 
      descTr: "Gayrimenkulünüzü hızla satın! Asmaya hazır, kuşgözlü, dikkat çekici 'Satılık/Kiralık' afişleri.",
      image: "https://images.unsplash.com/photo-1560518883-ce09059eeffa?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', keywords: "عقارات, للبيع",
      variants: [
          { id: "EML-100200", nameAr: "100x200 cm (10 قطع)", nameTr: "100x200 cm (10 Adet)", pricingMode: 'unit', descAr: "مقاس كبير جداً للبنايات العالية والأسطح.", descTr: "Binalar için ekstra büyük boy." },
          { id: "EML-100150", nameAr: "100x150 cm (10 قطع)", nameTr: "100x150 cm (10 Adet)", pricingMode: 'unit' },
          { id: "EML-70100", nameAr: "70x100 cm (10 قطع)", nameTr: "70x100 cm (10 Adet)", pricingMode: 'unit', descAr: "المقاس القياسي للمحلات والشبابيك.", descTr: "Dükkan camları için standart boy." },
          { id: "EML-6040", nameAr: "60x40 cm (10 قطع)", nameTr: "60x40 cm (10 Adet)", pricingMode: 'unit' }
      ]
  },

  // --- 3. Cam Sticker ve Folyo ---
  { 
      id: "FOLYO-SERIES", catId: 3, 
      nameAr: "طباعة فينيل لاصق", nameTr: "Folyo Baskı", 
      descAr: "طباعة ستيكرات بجودة فوتوغرافية! مناسبة لتغليف الأسطح، الزجاج، والسيارات. ألوان تدوم طويلاً.", 
      descTr: "Fotoğraf kalitesinde yapışkanlı folyo baskı! Cam, yüzey kaplama ve araçlar için ideal.",
      image: "https://images.unsplash.com/photo-1616400619175-5beda3a17896?auto=format&fit=crop&w=600&q=80", pricingMode: 'area', keywords: "فينيل, ستيكر",
      variants: [
          { id: "Gloss", nameAr: "فينيل عادي (لامع)", nameTr: "Parlak Folyo", pricingMode: 'area', descAr: "يعطي حيوية وبريقاً للألوان.", descTr: "Renklere canlılık katar." },
          { id: "Matte", nameAr: "فينيل مطفي (مات)", nameTr: "Mat Folyo", pricingMode: 'area', descAr: "مظهر أنيق لا يعكس الضوء.", descTr: "Şık görünüm, ışığı yansıtmaz." },
          { id: "Grey", nameAr: "فينيل بظهر رمادي", nameTr: "Arkası Gri Folyo", pricingMode: 'area', descAr: "يحجب ما خلفه تماماً (مانع للشفافية).", descTr: "Arkası görünmez, kapatıcı özellikli." },
          { id: "GreyMatte", nameAr: "فينيل مات بظهر رمادي", nameTr: "Arkası Gri Mat Folyo", pricingMode: 'area', descAr: "أفضل خيار للتغطية الكاملة بدون لمعة.", descTr: "Mat ve tam kapatıcı." }
      ]
  },
  { id: "ONEWAY", catId: 3, nameAr: "فينيل مثقب (One Way)", nameTr: "One Way Vision", pricingMode: 'area', descAr: "الخصوصية والإعلان في آن واحد! ترى الخارج بوضوح، ومن الخارج يظهر إعلانك.", descTr: "Hem reklam yapın hem dışarıyı görün! Cam giydirme için delikli folyo.", image: "https://images.unsplash.com/photo-1600607686527-6fb886090705?auto=format&fit=crop&w=600&q=80" },
  { 
      id: "KUMLAMA-SERIES", catId: 3, nameAr: "فينيل رملي (مغبش)", nameTr: "Kumlama Folyo", 
      descAr: "أناقة وخصوصية للمكاتب! فينيل بمظهر الزجاج المحفور (الرملي)، مثالي للفواصل الزجاجية.", 
      descTr: "Ofisler için şıklık ve gizlilik! Buzlu cam görünümlü kumlama folyo.",
      image: "https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=600&q=80", pricingMode: 'area',
      variants: [
          { id: "Print", nameAr: "طباعة فقط", nameTr: "Baskı", pricingMode: 'area', descAr: "طباعة ملونة على الرملي.", descTr: "Kumlama üzeri renkli baskı." },
          { id: "Cut", nameAr: "قص خاص", nameTr: "Özel Kesim", pricingMode: 'area', descAr: "تفريغ شعار أو زخارف.", descTr: "Logo veya desen kesimi." }
      ]
  },
  { id: "LAM", catId: 3, nameAr: "طبقة حماية فينيل (لامينيشن)", nameTr: "Laminasyonlu Folyo", pricingMode: 'area', descAr: "حماية إضافية ضد الخدش والشمس، تزيد عمر المطبوعات.", descTr: "Baskı ömrünü uzatan çizilmez koruyucu tabaka.", image: "https://images.unsplash.com/photo-1595079676614-7800c2e28d82?auto=format&fit=crop&w=600&q=80" },
  { id: "REFLECT", catId: 3, nameAr: "فينيل عاكس للضوء", nameTr: "Reflektif Folyo", pricingMode: 'area', descAr: "يتوهج عند تسليط الضوء عليه ليلاً، ممتاز للسلامة واللوحات الطرقية.", descTr: "Gece ışık vurduğunda parlayan reflektif folyo.", image: "https://images.unsplash.com/photo-1596484552993-86d11f7c0378?auto=format&fit=crop&w=600&q=80" },
  { 
      id: "BASKES-SERIES", catId: 3, nameAr: "طباعة وقص (Baskes)", nameTr: "Folyo Baskes", 
      descAr: "أي شكل يخطر ببالك! طباعة عالية الدقة مع قص آلي دقيق حول التصميم (Die-Cut).", 
      descTr: "İstediğiniz şekilde kesim! Yüksek kaliteli baskı ve hassas kontür kesim (Baskes).",
      image: "https://images.unsplash.com/photo-1615467971714-d0e51571d88a?auto=format&fit=crop&w=600&q=80", pricingMode: 'area', keywords: "قص ليزر, ستيكر مقصوص",
      variants: [
          { id: "GlossCut", nameAr: "قص فينيل لامع", nameTr: "Parlak Baskes", pricingMode: 'area' },
          { id: "MatteCut", nameAr: "قص فينيل مطفي", nameTr: "Mat Baskes", pricingMode: 'area' },
          { id: "GreyCut", nameAr: "قص فينيل ظهر رمادي", nameTr: "Arkası Gri Baskes", pricingMode: 'area' },
          { id: "GreyMatteCut", nameAr: "قص فينيل مات رمادي", nameTr: "Arkası Gri Mat Baskes", pricingMode: 'area' }
      ]
  },
  { id: "DURATRANS", catId: 3, nameAr: "طباعة ديوراترانس", nameTr: "Duratrans Film", descAr: "فيلم خاص للافتات المضيئة الداخلية (منيو المطاعم)، ألوان مشبعة وتباين عالي.", descTr: "Işıklı tabelalar ve menü panoları için yüksek kaliteli backlit film.", image: "https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=600&q=80", pricingMode: 'area' },
  { id: "HONEY", catId: 3, nameAr: "فينيل عاكس خلية نحل", nameTr: "Petekli Reflektif", descAr: "أقوى درجات الانعكاس! نمط خلية النحل للشاحنات واللوحات التحذيرية.", descTr: "Yüksek yansıtma özellikli petek dokulu reflektif.", image: "https://images.unsplash.com/photo-1597423244036-ef5020e83f3c?auto=format&fit=crop&w=600&q=80", pricingMode: 'area' },
  { id: "LUMEN", catId: 3, nameAr: "فينيل مضيء في الظلام", nameTr: "Lümen Folyo", descAr: "يخزن الضوء ويشع في الظلام الدامس، لعلامات الطوارئ والمخارج.", descTr: "Karanlıkta kendiliğinden parlayan fosforlu folyo.", image: "https://images.unsplash.com/photo-1517369324838-518df9c869ba?auto=format&fit=crop&w=600&q=80", pricingMode: 'area' },
  { id: "FILM-SERIES", catId: 3, nameAr: "فيميه (تظليل)", nameTr: "Cam Filmi", descAr: "تظليل حراري للزجاج يخفف الحرارة ويمنح الخصوصية.", descTr: "Güneş ısısını kesen ve gizlilik sağlayan cam filmi.", image: "https://images.unsplash.com/photo-1504913659239-6abc776ec036?auto=format&fit=crop&w=600&q=80", pricingMode: 'area' },
  { id: "DTF-UV", catId: 3, nameAr: "ملصق DTF UV بارز", nameTr: "UV DTF Baskı", descAr: "تكنولوجيا جديدة! ملصقات بارزة (كريستال) تنقل بالماء لأي سطح صلب (أكواب، أقلام، خشب).", descTr: "Yeni teknoloji! Her yüzeye transfer edilebilen kabartmalı kristal etiketler.", image: "https://images.unsplash.com/photo-1629905678898-198c4a4c5195?auto=format&fit=crop&w=600&q=80", pricingMode: 'area', keywords: "كريستال ستيكر, بارز" },
  { id: "FLOOR-STK", catId: 3, nameAr: "لواصق أرضيات", nameTr: "Zemin Stickerı", descAr: "وجه أرضي قوي التحمل مع طبقة حماية ضد الاحتكاك والمشي.", descTr: "Zemin için özel, aşınmaya dayanıklı koruyuculu sticker.", image: "https://images.unsplash.com/photo-1633633649667-88544c062c97?auto=format&fit=crop&w=600&q=80", pricingMode: 'area' },

  // --- 4. Sert Zemin UV Baskı ---
  { 
      id: "DEKOTA-SERIES", catId: 4, nameAr: "طباعة ديكوتا (فوم)", nameTr: "Dekota Baskı", 
      descAr: "طباعة مباشرة على ألواح الفوم (الديكوتا)، خفيفة الوزن وممتازة للوحات الداخلية والمعارض.", 
      descTr: "Hafif ve pürüzsüz! Dekota (Foreks) üzerine doğrudan yüksek kaliteli UV baskı.",
      image: "https://images.unsplash.com/photo-1513364776144-60967b0f800f?auto=format&fit=crop&w=600&q=80", pricingMode: 'area', keywords: "فوم, فوركس",
      variants: [
          { id: "3mm-S", nameAr: "3mm وجه واحد", nameTr: "3mm Tek Yön", pricingMode: 'area' },
          { id: "3mm-D", nameAr: "3mm وجهين", nameTr: "3mm Çift Yön", pricingMode: 'area' },
          { id: "5mm-S", nameAr: "5mm وجه واحد", nameTr: "5mm Tek Yön", pricingMode: 'area' },
          { id: "5mm-D", nameAr: "5mm وجهين", nameTr: "5mm Çift Yön", pricingMode: 'area' },
          { id: "7mm-S", nameAr: "7mm وجه واحد", nameTr: "7mm Tek Yön", pricingMode: 'area' },
          { id: "7mm-D", nameAr: "7mm وجهين", nameTr: "7mm Çift Yön", pricingMode: 'area' },
          { id: "10mm-S", nameAr: "10mm وجه واحد", nameTr: "10mm Tek Yön", pricingMode: 'area' },
          { id: "18mm-S", nameAr: "18mm وجه واحد", nameTr: "18mm Tek Yön", pricingMode: 'area' }
      ]
  },
  { id: "COMP-PRINT", catId: 4, nameAr: "طباعة كومبوزيت (3mm)", nameTr: "Kompozit Baskı", descAr: "متانة قصوى! طباعة UV مباشرة على ألواح الألمنيوم (الكومبوزيت) للاستخدام الخارجي.", descTr: "Dış mekana dayanıklı, alüminyum kompozit panel üzerine UV baskı.", image: "https://images.unsplash.com/photo-1533038590840-1cde6e668a91?auto=format&fit=crop&w=600&q=80", pricingMode: 'area' },
  { 
      id: "PLEXI-SERIES", catId: 4, nameAr: "طباعة بليكسي (أكريليك)", nameTr: "Pleksi Baskı", 
      descAr: "شفافية ونقاء! طباعة على الأكريليك (البليكسي) تعطي مظهراً زجاجياً فاخراً.", 
      descTr: "Cam şıklığı! Şeffaf veya renkli pleksi üzerine doğrudan UV baskı.",
      image: "https://images.unsplash.com/photo-1541186877-bb5a745edde5?auto=format&fit=crop&w=600&q=80", pricingMode: 'area',
      variants: [
          { id: "3mm", nameAr: "بليكسي 3 ملم", nameTr: "3mm Pleksi", pricingMode: 'area' },
          { id: "5mm", nameAr: "بليكسي 5 ملم", nameTr: "5mm Pleksi", pricingMode: 'area' }
      ]
  },
  { id: "METAL-LBL", catId: 4, nameAr: "لوحات معدنية", nameTr: "Metal Etiket", descAr: "طباعة صناعية على صفائح الألمنيوم للآلات واللوحات التعريفية.", descTr: "Makine ve uyarı levhaları için metal üzerine baskı.", image: "https://images.unsplash.com/photo-1518364538800-6bae3c2db0f2?auto=format&fit=crop&w=600&q=80", pricingMode: 'area' },

  // --- 5. Bayrak Ürünleri ---
  { 
      id: "OFFICE-FLAG-90", catId: 5, nameAr: "أعلام مكاتب كروم", nameTr: "Makam Bayrağı Krom", 
      descAr: "هيبة رسمية! طقم علم مكتب (دولة + شعار) مع سارية كروم فخمة وقاعدة ثابتة.", 
      descTr: "Ofisinize resmiyet katın! Krom direkli, kaliteli saten makam bayrağı seti.",
      image: "https://images.unsplash.com/photo-1607513746994-51f730a44832?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
      variants: [
          { id: "NoFringe", nameAr: "كروم بدون هدب", nameTr: "Krom Püskülsüz", pricingMode: 'unit' },
          { id: "Silver", nameAr: "كروم هدب فضي", nameTr: "Krom Gümüş Püskül", pricingMode: 'unit' },
          { id: "Gold", nameAr: "كروم هدب ذهبي", nameTr: "Krom Altın Püskül", pricingMode: 'unit' }
      ]
  },
  { 
      id: "OFFICE-FLAG-48", catId: 5, nameAr: "أعلام مكاتب ذهبي", nameTr: "Makam Bayrağı Gold", 
      descAr: "اللمسة الملكية! سارية مطلية باللون الذهبي اللامع مع علم ساتان فاخر.", 
      descTr: "Kraliyet şıklığı! Gold kaplama direkli lüks makam bayrağı.",
      image: "https://images.unsplash.com/photo-1563297072-88745c478df8?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
      variants: [
          { id: "NoFringe", nameAr: "ذهبي بدون هدب", nameTr: "Gold Püskülsüz", pricingMode: 'unit' },
          { id: "Silver", nameAr: "ذهبي هدب فضي", nameTr: "Gold Gümüş Püskül", pricingMode: 'unit' },
          { id: "Gold", nameAr: "ذهبي هدب ذهبي", nameTr: "Gold Altın Püskül", pricingMode: 'unit' }
      ]
  },
  { 
      id: "OFFICE-FAB-79", catId: 5, nameAr: "قماش علم مكتب فقط", nameTr: "Sadece Makam Bayrağı", descAr: "تجديد! غيار قماش علم السارية الداخلية (بدون الحديد) طباعة ساتان فاخر.", descTr: "Sadece bayrak kumaşı değişimi (Direk hariç).", image: "https://images.unsplash.com/photo-1528459801416-a9e53bbf4e17?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
      variants: [
          { id: "NoFringe", nameAr: "قماش بدون هدب", nameTr: "Püskülsüz Kumaş", pricingMode: 'unit' },
          { id: "Fringe", nameAr: "قماش مع هدب", nameTr: "Püsküllü Kumaş", pricingMode: 'unit' }
      ]
  },
  { 
      id: "MTS-SERIES", catId: 5, nameAr: "أعلام طاولة", nameTr: "Masa Bayrağı", 
      descAr: "رمز الاحترام! أعلام صغيرة أنيقة لطاولات الاجتماعات والمكاتب، طباعة دبل فيس.", 
      descTr: "Toplantı masaları için şık çift taraflı masa bayrakları.",
      image: "https://images.unsplash.com/photo-1512403754473-2785561399cf?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
      variants: [
          { id: "Fab", nameAr: "قماش فقط", nameTr: "Sadece Kumaş", pricingMode: 'unit' },
          { id: "T1", nameAr: "قاعدة فردية", nameTr: "Tekli Direk", pricingMode: 'unit' },
          { id: "T2", nameAr: "قاعدة ثنائية", nameTr: "İkili Direk", pricingMode: 'unit' },
          { id: "T3", nameAr: "قاعدة ثلاثية", nameTr: "Üçlü Direk", pricingMode: 'unit' }
      ]
  },
  { id: "YELKEN-SERIES", catId: 5, nameAr: "أعلام ريشة (شراعية)", nameTr: "Yelken Bayrak", descAr: "اجذب الانتباه من بعيد! علم الريشة الشراعي (75x300 سم) مثالي أمام المحلات والفعاليات.", descTr: "Dış mekanın vazgeçilmezi! 75x300 cm Yelken (Plaj) bayrağı.", image: "https://images.unsplash.com/photo-1550260710-23848247759e?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "Set", nameAr: "طقم كامل (قماش+قاعدة)", nameTr: "Tam Set (Bidon+Direk)", pricingMode: 'unit' },
        { id: "Fab", nameAr: "قماش فقط (غيار)", nameTr: "Sadece Yedek Kumaş", pricingMode: 'unit' }
    ]
  },
  { id: "POLE-FLAG", catId: 5, nameAr: "أعلام سارية خارجية", nameTr: "Gönder Bayrak", descAr: "فخر وشموخ! طباعة أعلام السواري الخارجية بمقاسات مخصصة، قماش راشيل مثقب لمقاومة الرياح.", descTr: "Dış mekan direkleri için rüzgara dayanıklı raşel kumaş bayrak.", image: "https://images.unsplash.com/photo-1582239454153-62584e03b41d?auto=format&fit=crop&w=600&q=80", pricingMode: 'area', keywords: "سارية, راشيل" },
  { id: "SWALLOW", catId: 5, nameAr: "علم سنونو (V)", nameTr: "Kırlangıç Bayrak", descAr: "زينة الممرات! أعلام معلقة بشكل V أو مستطيل للمعارض والممرات.", descTr: "Fuarlar ve koridorlar için kırlangıç kesim asma bayraklar.", image: "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=600&q=80", pricingMode: 'area' },
  { id: "FAB-PRINT", catId: 5, nameAr: "طباعة قماش (متر)", nameTr: "Kumaş Baskı", descAr: "طباعة أي تصميم على قماش الساتان أو الراشيل بالمتر المربع.", descTr: "Saten veya raşel kumaşa özel metrekare baskı.", image: "https://images.unsplash.com/photo-1544816155-12df9643f363?auto=format&fit=crop&w=600&q=80", pricingMode: 'area' },

  // --- 6. Display ve Fuar (Ungrouped) ---
  { id: "GEL-BALON", catId: 6, nameAr: "بالون إعلاني (رجل)", nameTr: "Gel Gel Balon", descAr: "لا يمكن تجاهله! رجل هوائي راقص يلوح للزبائن، يجذب الأنظار لمحلك فوراً.", descTr: "Müşteri mıknatısı! Hareketli ve ışıklı Gel Gel Balon adam.", image: "https://images.unsplash.com/photo-1583095729737-01389814470d?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  
  { id: "DUBA-COMP", catId: 6, nameAr: "ستاند دوبا كومبوزيت (قص خاص)", nameTr: "Özel Kesim Kompozit Duba", descAr: "رصيفك هو مساحتك الإعلانية! ستاند دوبا مصنوع من الكومبوزيت مع قص خاص على شكل شعارك أو منتجك.", descTr: "Markanıza özel kesimli, dayanıklı kompozit kaldırım panosu.", image: "https://images.unsplash.com/photo-1522542550221-31fd19575a2d?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "DUBA-PLAS", catId: 6, nameAr: "ستاند دوبا بلاستيك", nameTr: "Plastik Duba", descAr: "ستاند رصيف بلاستيكي جاهز، قوي ومقاوم للرياح، يمكن لصق الإعلان عليه من الوجهين.", descTr: "Rüzgara dayanıklı, çift yönlü reklam alanı sunan plastik duba.", image: "https://images.unsplash.com/photo-1572021335469-31706a17aaef?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  
  { id: "X-BANNER", catId: 6, nameAr: "إكس بانر 80x180", nameTr: "X-Banner", descAr: "أخف وسيلة عرض! هيكل X سهل التركيب مع طباعة عالية الجودة، ممتاز للمعارض.", descTr: "En pratik sergileme ürünü! 80x180 cm X ayaklı banner.", image: "https://images.unsplash.com/photo-1632213702844-1e0615781374?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "ROLLUP", catId: 6, nameAr: "رول أب 85x200", nameTr: "Roll-Up Banner", descAr: "احترافية في ثوانٍ! ستاند ينسحب للأعلى، سهل الحمل والتخزين، واجهة إعلانية مميزة.", descTr: "Kurulumu saniyeler sürer! Makaralı mekanizmalı 85x200 cm Roll-Up.", image: "https://images.unsplash.com/photo-1560130958-30c5e3f3b146?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "PROMO", catId: 6, nameAr: "طاولة ترويج (فاصوليا)", nameTr: "Tadım Standı", descAr: "نقطة تذوق وعرض! طاولة بلاستيكية خفيفة ومطبعة بالكامل للترويج في المولات.", descTr: "Ürün tanıtım ve tadım masası (Fasulye Stand).", image: "https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "CUTOUT", catId: 6, nameAr: "ستاند مجسم كرتوني", nameTr: "Ayaklı Kartonet", descAr: "شخصيتك في الواقع! مجسمات كرتونية مقصوصة بالحجم الطبيعي (Cut-out) للتصوير والدعاية.", descTr: "Gerçek boyutlu, özel kesim ayaklı kartonet maketler.", image: "https://images.unsplash.com/photo-1616075152862-233519c72e21?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "CUST-STAND", catId: 6, nameAr: "ستاند عرض خاص", nameTr: "Özel Ürün Standı", descAr: "صمم مساحتك! ستاندات عرض منتجات تفصيل حسب الطلب (خشب، معدن، بليكسي).", descTr: "Ürünlerinize özel tasarlanmış teşhir standları.", image: "https://images.unsplash.com/photo-1608688407421-2a5c889a7444?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  
  { id: "TIKTAK-A4", catId: 6, nameAr: "إطار ألومنيوم A4 (تيك تاك)", nameTr: "Tiktak Çerçeve A4", descAr: "إطار ألومنيوم ذكي A4 (21x30)، يفتح ويغلق من الأمام لتغيير المحتوى بسهولة.", descTr: "A4 (21x30) Aç-Kapa alüminyum çerçeve.", image: "https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "TIKTAK-A3", catId: 6, nameAr: "إطار ألومنيوم A3 (تيك تاك)", nameTr: "Tiktak Çerçeve A3", descAr: "إطار ألومنيوم ذكي A3 (30x42)، يفتح ويغلق من الأمام لتغيير المحتوى بسهولة.", descTr: "A3 (30x42) Aç-Kapa alüminyum çerçeve.", image: "https://images.unsplash.com/photo-1549887534-1541e9326642?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "TIKTAK-5070", catId: 6, nameAr: "إطار ألومنيوم 50x70 (تيك تاك)", nameTr: "Tiktak Çerçeve 50x70", descAr: "إطار ألومنيوم ذكي مقاس 50x70 سم، يفتح ويغلق من الأمام لتغيير المحتوى بسهولة.", descTr: "50x70 cm Aç-Kapa alüminyum çerçeve.", image: "https://images.unsplash.com/photo-1581291518857-4e27b48ff24e?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "TIKTAK-70100", catId: 6, nameAr: "إطار ألومنيوم 70x100 (تيك تاك)", nameTr: "Tiktak Çerçeve 70x100", descAr: "إطار ألومنيوم ذكي كبير 70x100 سم، يفتح ويغلق من الأمام لتغيير المحتوى بسهولة.", descTr: "70x100 cm Aç-Kapa alüminyum çerçeve.", image: "https://images.unsplash.com/photo-1534349762913-96e8104fd94f?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },

  // --- 7. Duvar Kağıdı ve Billboard ---
  { id: "BILLBOARD", catId: 7, nameAr: "ورق بيلبورد", nameTr: "Billboard Baskı", descAr: "سيطرة بصرية! طباعة ورق البيلبورد الأزرق للافتات الطرقية الضخمة.", descTr: "Devasa reklamlar için mavi taban (Blueback) billboard baskısı.", image: "https://images.unsplash.com/photo-1634862590457-41481b374972?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "350", nameAr: "350x200 cm", nameTr: "350x200 cm", pricingMode: 'unit' },
        { id: "700", nameAr: "700x200 cm", nameTr: "700x200 cm", pricingMode: 'unit' }
    ]
  },
  { id: "WALL-3D", catId: 7, nameAr: "ورق حائط 3D", nameTr: "3D Duvar Kağıdı", descAr: "حول جدرانك للوحة فنية! ورق جدران نسيجي قابل للمسح، مطبوع بتصاميم 3D خاصة حسب مقاس جدارك.", descTr: "Duvarlarınız canlansın! Size özel tasarımlı, silinebilir tekstil duvar kağıdı.", image: "https://images.unsplash.com/photo-1615529182904-14819c35db37?auto=format&fit=crop&w=600&q=80", pricingMode: 'area' },

  // --- 8. Dekorasyon ---
  { 
      id: "DEC-MAR", catId: 8, nameAr: "بديل الرخام PVC", nameTr: "PVC Mermer Panel", 
      descAr: "فخامة الرخام بسعر التوفير! ألواح PVC لامعة تحاكي الرخام الطبيعي، مقاومة للماء والرطوبة.", 
      descTr: "Mermer şıklığı, uygun fiyat! Suya dayanıklı, parlak mermer görünümlü PVC paneller.",
      image: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
      variants: [
          { id: "Std", nameAr: "لوح ستاندرد UV", nameTr: "Standart UV", pricingMode: 'unit' },
          { id: "OpenBook", nameAr: "أوبن بوك (طقم لوحين)", nameTr: "Open Book (2 Adet)", pricingMode: 'unit', descAr: "لوحين متطابقين ككتاب مفتوح." },
          { id: "Matte", nameAr: "لوح مطفي (مات)", nameTr: "Mat Yüzey", pricingMode: 'unit' }
      ]
  },
  { id: "DEC-WOOD", catId: 8, nameAr: "بديل الخشب", nameTr: "Ahşap Lambri", descAr: "دفء الطبيعة! شرائح ديكور بديل الخشب للجدران وخلفيات التلفزيون.", descTr: "Doğa dostu! Doğal ahşap görünümü! Duvar ve TV üniteleri için polimer lambri.", image: "https://images.unsplash.com/photo-1533090481720-856c6e3c1fdc?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },

  // --- 9. Kartvizit (UPDATED: Standardized "كرت" instead of "بطاقة") ---
  { id: "NFC-CARD", catId: 9, nameAr: "كرت NFC ذكي (ديجيتال)", nameTr: "NFC Dijital Kartvizit", descAr: "كرت بلاستيك (PVC) داخله شريحة ذكية. يبرمج لمرة واحدة، يغني عن 1000 كرت ورقي.", descTr: "NFC Kartvizit, Dijital Kartvizit, kرت ذكي, Akıllı Kart", image: "https://images.unsplash.com/photo-1596526131083-e8c633c948d2?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "برمجة وتصميم", keywords: "Dijital Kartvizit, كرت ذكي, Akıllı Kart" },
  { id: "CYP", catId: 9, nameAr: "كرت فيزيت اقتصادي لامع 350 gr", nameTr: "Parlak Selefonlu 350 gr Kartvizit", descAr: "كرت عمل اقتصادي مصنوع من ورق بوزن 350 غرام، يتميز بطباعة ملونة على الوجهين مع طبقة تغليف سلوفان لامعة تضفي عليها مظهراً جذاباً وتحميها.", descTr: "Parlak Kartvizit Baskı, Ucuz Kartvizit, كرت فيزيت لامع, Matbaa", image: "https://images.unsplash.com/photo-1592322306352-78d122e11893?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "المنتج الأكثر مبيعاً", keywords: "Ucuz Kartvizit, كرت فيزيت لامع, Matbaa" },
  { id: "CVM", catId: 9, nameAr: "كرت فيزيت اقتصادي (مات) 350 gr", nameTr: "Mat Selefonlu 350 gr Kartvizit", descAr: "كرت عمل اقتصادي بوزن 350 غرام، يتميز بطباعة على الوجهين مع طبقة تغليف سلوفان غير لامعة (مات) تمنحها ملمساً أنيقاً وتقلل من انعكاسات الضوء.", descTr: "Mat Kartvizit Baskı, Mat Selefon, كرت فيزيت مطفي, Business Card", image: "https://images.unsplash.com/photo-1589829085413-56de8ae18c73?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "مظهر رسمي", keywords: "Mat Selefon, كرت فيزيت مطفي, Business Card" },
  { id: "CYML4", catId: 9, nameAr: "كرت فيزيت نافر (Spot UV) 400 gr", nameTr: "Laklı (Spot UV) 400 gr Kartvizit", descAr: "كرت عمل فاخر بوزن 400 غرام، مع تغليف مطفي وطبقة ورنيش لامعة وبارزة (Spot UV) على أجزاء محددة من التصميم (كاللوجو) لإبرازها بشكل جذاب.", descTr: "Kabartma Laklı Kartvizit, Kısmi Laklı, طباعة نافر, Spot UV", image: "https://images.unsplash.com/photo-1613243555988-441166d4d6fd?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "فخامة واحترافية", keywords: "Kısmi Laklı, طباعة نافر, Spot UV" },
  { id: "O-COK", catId: 9, nameAr: "كرت فيزيت قص بيضاوي نافر 350 gr", nameTr: "Oval Kesim Laklı 350 gr Kartvizit", descAr: "كرت عمل بتصميم مميز، يتميز بقص بيضاوي للحواف، تغليف مطفي، وطبقة ورنيش بارزة لإضفاء لمسة فنية وملفتة. (طبقتين من ورق 350 غرام).", descTr: "Oval Kartvizit, Oval Kesim, كرت قص خاص, Laklı", image: "https://images.unsplash.com/photo-1628260412297-a3377e45006f?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "شكل مميز", keywords: "Oval Kesim, كرت قص خاص, Laklı" },
  { id: "S-COK", catId: 9, nameAr: "كرت فيزيت قص خاص نافر 350 gr", nameTr: "Özel Kesim Laklı 350 gr Kartvizit", descAr: "كرت عمل إبداعي يتيح قص الكرت بأي شكل مخصص، مع تغليف مطفي وورنيش بارز لإبراز التفاصيل. (طبقتين من ورق 350 غرام).", descTr: "Özel Kesim Kartvizit, Fantazi Kesim, كرت شكل خاص", image: "https://images.unsplash.com/photo-1615467971714-d0e51571d88a?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "قص ليزر للقالب", keywords: "Fantazi Kesim, كرت شكل خاص" },
  {
    id: "O-SEK",
    sku: "O-SEK / SVKBLK",
    catId: 9,
    subCatName: "المطبوعات الورقية والشركات > بطاقات العمل والكروت > كروت فيزيت سميكة 700gr و VIP",
    productType: "single",
    nameAr: "كرت فيزيت القوة والصلابة السميك 700gr Bristol كتابة بارزة نافر وقص بيضاوي ومات وجهين (1000 كرت)",
    nameTr: "700gr Bristol Sıvama Çift Yön Mat Selefonlu Kabartma Laklı Oval Kesim Kartvizit (1000 Adet)",
    ebat: "8.2x5.2 cm",
    unitNote: "1000 Adet",
    material: "700gr Amerikan Bristol Sıvama",
    price: 1290,
    costPriceTRY: 610,
    supplierTurmatsanCostTRY: 650,
    supplierToramanCostTRY: 610,
    supplierSentezCostTRY: 775,
    prepTime: "7-10 İş Günü",
    productionDuration: "7-10 İş Günü",
    weightKg: "1.2",
    descAr: "بطاقة عمل فائقة الصلابة والمتانة بسماكة 700gr Bristol غير قابلة للطي مع قص بيضاوي وكتابة بارزة نافر ومات وجهين.",
    descTr: "700gr Bristol Sıvama Çift Yön Mat Selefonlu Kabartma Laklı Oval Kesim Kartvizit (1000 Adet)",
    seoTitle: "Kalın Sıvama Oval Kartvizit 700gr | كرت صلب سميك 700gr",
    keywords: ["Sıvama Kartvizit", "O-SEK Kartvizit", "كرت سميك 700gr", "كرت مقوى", "Oval Sıvama"],
    seoMetaDesc: "كروت فيزيت فائقة الصلابة 700gr Bristol مضادة للثني بزوايا بيضاوية ولمسات كتابة بارزة نافر فاخرة.",
    image: "https://images.unsplash.com/photo-1554224155-1696413565d3?auto=format&fit=crop&w=600&q=80",
    supplier: "Toraman / Turmatsan / Sentez",
    internalNotes: "كود O-SEK في تورامان (610₺) وتورماتسان (650₺) / كود SVKBLK في سنتيز (775₺)",
    printType: "مطبوعات تجارية",
    expandedDescAr: "البطاقة الأقوى حضوراً في يد العميل؛ كرتون سميك بوزن 700gr يمنح صلابة تامة تشبه البطاقات البنكية، مع زوايا بيضاوية وتغليف مات وكتابة بارزة نافر.",
    specifications: "كرتون سميك 700gr Amerikan Bristol Sıvama، مقاس 8.2x5.2 cm، طباعة ملونة وجهين (Çift Yön CMYK)، تغليف مات (Mat Selefon)، كتابة بارزة نافر (Kabartma Lak)، قص زوايا بيضاوي (Oval Kesim).",
    fileInstructions: "الملف بصيغة PDF بدقة 300 DPI، مع طبقة النافر المستقلة بأسود K100، وأبعاد 8.2x5.2 cm.",
    shippingInfo: "يستغرق التجهيز والإنتاج من 7 إلى 10 İş Günü، وتسليم محمي وزن 3 kg.",
    devNotes: "باقة 1000 قطعة ثابتة",
    marketingBadges: "سميك 700gr + نافر",
    pricingMode: "unit",
    note: "سميك 700gr + نافر"
  },
  { id: "S-SEK", catId: 9, nameAr: "كرت سميك نافر 700 gr قص خاص", nameTr: "700 gr Özel Kesim Kartvizit", descAr: "كرت عمل فائق السماكة (700 غرام) بقص مخصص حسب التصميم، مع تغليف مطفي وورنيش بارز لأقصى درجات التميز.", descTr: "Kalın Özel Kesim Kartvizit, Sıvama Özel Kesim, كرت فيزيت فخم", image: "https://images.unsplash.com/photo-1606166325683-e6deb697d301?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "كرتين ملصوقين", keywords: "Sıvama Özel Kesim, كرت فيزيت فخم" },
  { id: "TANK", catId: 9, nameAr: "كرت نافر فائق السماكة 800 gr (Tank)", nameTr: "800 gr Bristol \"Tank\" Kartvizit", descAr: "كرت عمل استثنائي بسماكة 800 غرام (Tank)، يمنح شعوراً بالقوة والفخامة، مع تغليف مطفي، ورنيش بارز، وقص مخصص.", descTr: "Tank Kartvizit Baskı, Çok Kalın Kartvizit, Bristol Kart", image: "https://images.unsplash.com/photo-1589307357839-2b0e4399b9bc?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "سماكة عالية جداً", keywords: "Çok Kalın Kartvizit, Bristol Kart" },
  { id: "A-SEK", catId: 9, nameAr: "كرت ختم فويل (وجه) 700 gr", nameTr: "Tek Yön Varaklı 700 gr Kartvizit", descAr: "كرت سميك (700 غرام) يتميز بختم حراري لامع (فويل ذهبي أو فضي) على وجه واحد، مع ورنيش بارز وقص مخصص لإطلالة فاخرة.", descTr: "Varaklı Kartvizit, Altın Varak, Gümüş Varak, كرت ذهبي", image: "https://images.unsplash.com/photo-1620606772719-74d6c4217117?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "فخامة كلاسيكية", keywords: "Altın Varak, Gümüş Varak, كرت ذهبي" },
  { id: "AC-SEK", catId: 9, nameAr: "كرت ختم فويل (وجهين) 700 gr", nameTr: "Çift Yön Varaklı 700 gr Kartvizit", descAr: "كرت فائق الفخامة بسماكة 700 غرام، مع ختم حراري (فويل ذهبي) على كلا الوجهين، ورنيش بارز، وقص مخصص.", descTr: "Çift Yön Varaklı, Varak Baskı, كرت فيزيت ملكي", image: "https://images.unsplash.com/photo-1506784983877-45594efa4cbe?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "للمدراء التنفيذيين", keywords: "Varak Baskı, كرت فيزيت ملكي" },
  { id: "AY", catId: 9, nameAr: "كرت بريستول ختم ذهبي 350 gr", nameTr: "Altın Varaklı Bristol Kartvizit", descAr: "كرت بتغليف مطفي مع ختم فويل ذهبي على الوجه الأمامي. (ملاحظة: الوجه الخلفي مخصص للطباعة باللون الأسود فقط).", descTr: "Altın Yaldız Kartvizit, Bristol Varak, ختم حراري", image: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "اقتصادي مع ذهبي", keywords: "Bristol Varak, ختم حراري" },
  { id: "GY", catId: 9, nameAr: "كرت بريستول ختم فضي 350 gr", nameTr: "Gümüş Varaklı Bristol Kartvizit", descAr: "كرت بتغليف مطفي مع ختم فويل فضي على الوجه الأمامي. (ملاحظة: الوجه الخلفي مخصص للطباعة باللون الأسود فقط).", descTr: "Gümüş Yaldız Kartvizit, Gümüş Baskı, ختم فضي", image: "https://images.unsplash.com/photo-1521790563852-62bdc4fc90cd?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "اقتصادي مع فضي", keywords: "Gümüş Baskı, ختم فضي" },
  { id: "VIP", catId: 9, nameAr: "كرت VIP ذهبي قص خاص 350 gr", nameTr: "VIP Altın Varaklı Özel Kesim", descAr: "كرت VIP يجمع بين التغليف المطفي، الورنيش اللامع، الختم الذهبي على الوجه الأمامي، والقص المخصص حسب التصميم.", descTr: "VIP Kartvizit Tasarım, VIP Kart, كرت رجال أعمال", image: "https://images.unsplash.com/photo-1563231362-e67c824c94c9?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "كل المواصفات", keywords: "VIP Kart, كرت رجال أعمال" },
  { id: "FAN", catId: 9, nameAr: "كرت ورق مقمش (Tuale) وجه واحد", nameTr: "Tek Yön Tuale Fantazi Kartvizit", descAr: "كرت مصنوع من ورق (Tuale) الفاخر ذي الملمس القماشي المزخرف، مع طباعة على وجه واحد فقط لإبراز جمالية الورق.", descTr: "Tuale Kartvizit, Dokulu Kağıt, كرت مقمش, Fantazi Kağıt", image: "https://images.unsplash.com/photo-1616628188506-4b83fb4e6842?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "ورق فني", keywords: "Dokulu Kağıt, كرت مقمش, Fantazi Kağıt" },
  { id: "F-SEK", catId: 9, nameAr: "كرت ورق مقمش (Tuale) وجهين", nameTr: "Çift Yön Tuale Fantazi Kartvizit", descAr: "نسخة أكثر سماكة من كرت (Tuale) الفاخر، مع طباعة ملونة على كلا الوجهين.", descTr: "Kalın Tuale Kartvizit, Sıvama Tuale, كرت مزخرف", image: "https://images.unsplash.com/photo-1586075010923-2dd4570fb338?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "فخم جداً", keywords: "Sıvama Tuale, كرت مزخرف" },
  { id: "O-NKA", catId: 9, nameAr: "كرت تغيير زيت 250 gr", nameTr: "Yağ Değişim Kartı 65x120 mm", descAr: "كرت مخصص لمراكز خدمة السيارات لتسجيل مواعيد تغيير الزيت، وجه أمامي لامع وملون، ووجه خلفي للكتابة (طباعة أسود).", descTr: "Yağ Bakım Kartı, Yağ Kartı, كرت زيت, Oto Servis", image: "https://images.unsplash.com/photo-1552554766-3d44391e3e59?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "خاص بالسيارات", keywords: "Yağ Kartı, كرت زيت, Oto Servis" },
  { id: "YAGKART", catId: 9, nameAr: "كرت تغيير زيت سميك 700 gr", nameTr: "Kalın Yağ Kartı 65x115 mm", descAr: "كرت تغيير زيت فاخر وعالي المتانة بسماكة 700 غرام، مع طباعة على الوجهين وورنيش بارز.", descTr: "Kalın Yağ Kartı, Lüks Yağ Kartı, كرت زيت سميك", image: "https://images.unsplash.com/photo-1596484552993-86d11f7c0378?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "فاخر", keywords: "Lüks Yağ Kartı, كرت زيت سميك" },
  { id: "SEFFAF", catId: 9, nameAr: "كرت فيزيت شفاف (PVC)", nameTr: "Şeffaf PVC Kartvizit 500 mikron", descAr: "كرت عمل بلاستيكي شفاف بالكامل، يتميز بطباعة ملونة مدعومة بطبقة بيضاء لإظهار الألوان، مع ورنيش بارز وقص بيضاوي للحواف.", descTr: "Şeffaf Kartvizit, Plastik Kart, كرت شفاف", image: "https://images.unsplash.com/photo-1589307357839-2b0e4399b9bc?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "ضد الماء والقطع", keywords: "Plastik Kart, كرت شفاف" },
  { id: "PVC", catId: 9, nameAr: "كرت بلاستيك (PVC)", nameTr: "PVC Kart 500 mikron", descAr: "كرت بلاستيكي متين (مثل بطاقات البنوك)، مع طباعة ملونة مدعومة بطبقة حبر أبيض لضمان وضوح التصميم.", descTr: "PVC Kart Baskı, Plastik Kartvizit, كرت بلاستيك", image: "https://images.unsplash.com/photo-1563231362-e67c824c94c9?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "صلب جداً", keywords: "Plastik Kartvizit, كرت بلاستيك" },
  { id: "PVCKBL", catId: 9, nameAr: "كرت PVC مع ورنيش بارز", nameTr: "PVC Kabartma Laklı Kart", descAr: "كرت بلاستيكي سميك (PVC) مع طباعة CMYK + لون أبيض أساس، ومزود بورنيش بارز (Spot UV) لإضافة تأثير لامع وملموس للتصميم.", descTr: "Laklı PVC Kart, Kabartma Lak, كرت بلاستيك نافر", image: "https://images.unsplash.com/photo-1628260412297-a3377e45006f?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "بلاستيك مع نافر", keywords: "Kabartma Lak, كرت بلاستيك نافر" },
  { id: "PVC-ASKI", catId: 9, nameAr: "كرت تعليق للمعارض (باج) 10 قطع", nameTr: "Askılı PVC Yaka İsimliği (10 Adet)", descAr: "بلاستيك PVC", descTr: "Yaka İsimliği, Fuar Kartı, باج تعليق, كرت صدر", image: "https://images.unsplash.com/photo-1541560052-7eec2bc7856d?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "باقات صغيرة", keywords: "Fuar Kartı, باج تعليق, كرت صدر" },

  // --- 10. Magnet ---
  { id: "MAG-CRD", catId: 10, nameAr: "مغناطيس (براد)", nameTr: "Buzdolabı Magneti", descAr: "إعلانك في كل بيت! مغناطيس إعلاني يثبت على الثلاجات، وسيلة ترويجية مستمرة.", descTr: "Reklamınız her evde! Buzdolabı üzeri promosyon magnetler.", image: "https://images.unsplash.com/photo-1598460627589-325d576b509e?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "Oval", nameAr: "قص بيضاوي", nameTr: "Oval Kesim", pricingMode: 'unit' },
        { id: "Special", nameAr: "قص خاص", nameTr: "Özel Kesim", pricingMode: 'unit' }
    ]
  },
  { id: "MAG-CAR-ROLL", catId: 10, nameAr: "طباعة مغناطيس سيارات", nameTr: "Rulo Magnet", descAr: "إعلان متحرك قابل للإزالة! رول مغناطيس يطبع ويلصق على أبواب السيارات، يمكن فكه وتركيبه بسهولة.", descTr: "Araçlar için sök-tak özellikli mıknatıslı reklam.", image: "https://images.unsplash.com/photo-1621905252507-b35492cc74b4?auto=format&fit=crop&w=600&q=80", pricingMode: 'area',
    variants: [
        { id: "Print", nameAr: "طباعة فقط", nameTr: "Sadece Baskı", pricingMode: 'area' },
        { id: "Cut", nameAr: "قص خاص CNC", nameTr: "CNC Kesim", pricingMode: 'area' }
    ]
  },

  // --- 11. Etiket ---
  { id: "LBL-PAPER", catId: 11, nameAr: "ملصقات ورقية (1000)", nameTr: "Kağıt Etiket", descAr: "زين منتجك! ستيكرات ورقية جاهزة للقص، الحل الأسرع والأوفر لوسم منتجاتك.", descTr: "Ürünleriniz için ekonomik kağıt sticker etiketler.", image: "https://images.unsplash.com/photo-1626202159068-011867154291?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "Gloss", nameAr: "لامع 5x8", nameTr: "Parlak 5x8", pricingMode: 'unit' },
        { id: "NoCello", nameAr: "بدون سلوفان 5x8", nameTr: "Selefonsuz 5x8", pricingMode: 'unit' },
        { id: "Special", nameAr: "قص خاص 5x8", nameTr: "Özel Kesim 5x8", pricingMode: 'unit' },
        { id: "Foil", nameAr: "ختم ذهبي 5x8", nameTr: "Varaklı 5x8", pricingMode: 'unit' },
        { id: "Large", nameAr: "كبير 15x25", nameTr: "Büyük 15x25", pricingMode: 'unit' },
        { id: "Jumbo", nameAr: "كبير جداً 25x33", nameTr: "Jumbo 25x33", pricingMode: 'unit' }
    ]
  },
  { id: "LBL-ROLL", catId: 11, nameAr: "ملصقات رول (Bobin)", nameTr: "Rulo Etiket", descAr: "للإنتاج الضخم! ستيكرات ملفوفة (رول) لماكينات اللصق الأوتوماتيكية.", descTr: "Seri üretim için otomatik yapıştırmaya uygun rulo (bobin) etiketler.", image: "https://images.unsplash.com/photo-1626202159068-011867154291?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },

  // --- 12. Broşür ---
  { id: "BRO-A7", catId: 12, nameAr: "بروشور A7", nameTr: "A7 Broşür", descAr: "صغير ومؤثر! أصغر مقاس للمنشورات الترويجية، يسهل توزيعه.", descTr: "Küçük ve etkili! A7 boyutunda el ilanı.", image: "https://images.unsplash.com/photo-1579294800883-15956e992843?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "Normal", nameAr: "115غ عادي (1000)", nameTr: "115gr (1000)", pricingMode: 'unit' },
        { id: "Pro", nameAr: "128غ برو (1000)", nameTr: "128gr Pro (1000)", pricingMode: 'unit' },
        { id: "Thick", nameAr: "200غ سميك (3000)", nameTr: "200gr Kalın (3000)", pricingMode: 'unit' }
    ]
  },
  { id: "BRO-A5", catId: 12, nameAr: "بروشور A5", nameTr: "A5 Broşür", descAr: "الأكثر طلباً! مقاس نصف ورقة (A5)، مساحة كافية للصور والنصوص.", descTr: "En popüler boyut! Yarım sayfa (A5) broşür.", image: "https://images.unsplash.com/photo-1558961363-fa8fdf82db35?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "Normal", nameAr: "115غ عادي (1000)", nameTr: "115gr (1000)", pricingMode: 'unit' },
        { id: "Pro", nameAr: "128غ برو (1000)", nameTr: "128gr Pro (1000)", pricingMode: 'unit' },
        { id: "Thick", nameAr: "200غ سميك (2000)", nameTr: "200gr Kalın (2000)", pricingMode: 'unit' }
    ]
  },
  { id: "BRO-A4", catId: 12, nameAr: "بروشور A4", nameTr: "A4 Broşür", descAr: "تفاصيل كاملة! مقاس ورقة كاملة، مثالي للقوائم والعروض المفصلة.", descTr: "Tam sayfa detay! Menü ve kapsamlı tanıtımlar için A4 broşür.", image: "https://images.unsplash.com/photo-1586075010923-2dd4570fb338?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "Normal", nameAr: "115غ عادي (1000)", nameTr: "115gr (1000)", pricingMode: 'unit' },
        { id: "Pro", nameAr: "128غ برو (1000)", nameTr: "128gr Pro (1000)", pricingMode: 'unit' },
        { id: "Thick", nameAr: "200غ سميك (1000)", nameTr: "200gr Kalın (1000)", pricingMode: 'unit' }
    ]
  },
  { id: "BRO-A3", catId: 12, nameAr: "بروشور A3", nameTr: "A3 Broşür", descAr: "كبير جداً! يطوى عادة ليصبح قائمة طعام أو مطوية تعريفية.", descTr: "Geniş alan! Genellikle katlanarak menü veya katalog olarak kullanılır.", image: "https://images.unsplash.com/photo-1628146927515-d72562479f97?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "Normal", nameAr: "115غ عادي (1000)", nameTr: "115gr (1000)", pricingMode: 'unit' },
        { id: "Pro", nameAr: "128غ برو (1000)", nameTr: "128gr Pro (1000)", pricingMode: 'unit' },
        { id: "Thick", nameAr: "200غ سميك (1000)", nameTr: "200gr Kalın (1000)", pricingMode: 'unit' }
    ]
  },
  { id: "POSTER", catId: 12, nameAr: "بوستر إعلاني (250)", nameTr: "Kağıt Afiş", descAr: "إعلانك على الجدران! بوسترات ورقية لامعة للمناسبات والعروض.", descTr: "Duvar ilanı! Etkinlik ve kampanyalar için kuşe kağıt afiş.", image: "https://images.unsplash.com/photo-1585250003051-240751b3294c?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "3549", nameAr: "35x49 cm", nameTr: "35x49 cm", pricingMode: 'unit' },
        { id: "4969", nameAr: "49x69 cm", nameTr: "49x69 cm", pricingMode: 'unit' }
    ]
  },
  { id: "MENU", catId: 12, nameAr: "منيو مطاعم", nameTr: "Menü Baskı", descAr: "شهّي زبائنك! طباعة قوائم طعام فاخرة مقاومة للماء والتمزق.", descTr: "İştah açan menüler! Suya dayanıklı ve kaliteli restoran menü baskısı.", image: "https://images.unsplash.com/photo-1544148103-0773bf10d330?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "CATALOG", catId: 12, nameAr: "كتالوجات", nameTr: "Katalog", descAr: "اعرض منتجاتك باحترافية! تصميم وطباعة كتالوجات متعددة الصفحات.", descTr: "Ürünlerinizi profesyonelce sunun! Çok sayfalı katalog tasarımı ve baskısı.", image: "https://images.unsplash.com/photo-1543002588-bfa74002ed7e?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },

  // --- 13. Kurumsal ---
  { id: "RECEIPT", catId: 13, nameAr: "دفاتر فواتير وإيصالات", nameTr: "Makbuz ve Fatura", descAr: "وثق تعاملاتك! دفاتر مكربنة (ذاتية النسخ) للفواتير والسندات.", descTr: "Resmi evraklar! Otokopili fatura, tahsilat makbuzu ve irsaliye.", image: "https://images.unsplash.com/photo-1628146927515-d72562479f97?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "BlkS", nameAr: "أسود صغير (20 دفتر)", nameTr: "Siyah Küçük (20)", pricingMode: 'unit' },
        { id: "BlkL", nameAr: "أسود طويل (30 دفتر)", nameTr: "Siyah Uzun (30)", pricingMode: 'unit' },
        { id: "BlkA5", nameAr: "أسود A5 (10 دفاتر)", nameTr: "Siyah A5 (10)", pricingMode: 'unit' },
        { id: "BlkA4", nameAr: "أسود A4 (10 دفاتر)", nameTr: "Siyah A4 (10)", pricingMode: 'unit' },
        { id: "ColS", nameAr: "ملون صغير (20 دفتر)", nameTr: "Renkli Küçük (20)", pricingMode: 'unit' },
        { id: "ColL", nameAr: "ملون طويل (30 دفتر)", nameTr: "Renkli Uzun (30)", pricingMode: 'unit' },
        { id: "ColA5", nameAr: "ملون A5 (10 دفاتر)", nameTr: "Renkli A5 (10)", pricingMode: 'unit' },
        { id: "ColA4", nameAr: "ملون A4 (10 دفاتر)", nameTr: "Renkli A4 (10)", pricingMode: 'unit' }
    ]
  },
  { id: "FOLDER", catId: 13, nameAr: "فولدرات (ملفات)", nameTr: "Cepli Dosya", descAr: "احفظ أوراقك بأناقة! ملفات ورقية بجيب داخلي (فولدر) لحفظ العقود والعروض.", descTr: "Evraklarınız düzenli olsun! Sunum ve sözleşmeler için cepli kurumsal dosya.", image: "https://images.unsplash.com/photo-1586075010923-2dd4570fb338?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "Matte500", nameAr: "مطفي (500)", nameTr: "Mat (500)", pricingMode: 'unit' },
        { id: "Spot500", nameAr: "نافر Spot (500)", nameTr: "Laklı (500)", pricingMode: 'unit' },
        { id: "Gloss1000", nameAr: "لامع (1000)", nameTr: "Parlak (1000)", pricingMode: 'unit' },
        { id: "Matte1000", nameAr: "مطفي (1000)", nameTr: "Mat (1000)", pricingMode: 'unit' },
        { id: "Spot1000", nameAr: "نافر Spot (1000)", nameTr: "Laklı (1000)", pricingMode: 'unit' },
        { id: "2sideGloss", nameAr: "وجهين لامع (1000)", nameTr: "Çift Yön Parlak (1000)", pricingMode: 'unit' },
        { id: "2sideMatte", nameAr: "وجهين مطفي (1000)", nameTr: "Çift Yön Mat (1000)", pricingMode: 'unit' },
        { id: "Thick", nameAr: "سميك 400غ (1000)", nameTr: "Kalın 400gr (1000)", pricingMode: 'unit' },
        { id: "Bristol500", nameAr: "بريستول (500)", nameTr: "Bristol (500)", pricingMode: 'unit' },
        { id: "Bristol1000", nameAr: "بريستول (1000)", nameTr: "Bristol (1000)", pricingMode: 'unit' }
    ]
  },
  { id: "LETTERHEAD", catId: 13, nameAr: "ورق رسمي (Antetli)", nameTr: "Antetli Kağıt", descAr: "مراسلات رسمية! ورق ترويسة مطبوع بشعار الشركة للطابعات.", descTr: "Resmi yazışmalarınız için logonuzla basılmış antetli kağıt.", image: "https://images.unsplash.com/photo-1596277064972-e196414704b2?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "A5", nameAr: "A5 (4000)", nameTr: "A5 (4000)", pricingMode: 'unit' },
        { id: "A4", nameAr: "A4 (2000)", nameTr: "A4 (2000)", pricingMode: 'unit' }
    ]
  },
  { id: "ENVELOPE", catId: 13, nameAr: "ظروف (مغلفات)", nameTr: "Zarf", descAr: "أرسلها باحترافية! ظروف رسائل دبلوماسية أو A4 مطبوعة بشعارك.", descTr: "Kurumsal gönderimler için baskılı diplomat ve torba zarflar.", image: "https://images.unsplash.com/photo-1579389083115-d3d62380f763?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "Dip1", nameAr: "دبلوماسي لون واحد (1000)", nameTr: "Tek Renk Diplomat (1000)", pricingMode: 'unit' },
        { id: "Dip4", nameAr: "دبلوماسي ملون (1000)", nameTr: "Renkli Diplomat (1000)", pricingMode: 'unit' },
        { id: "A4", nameAr: "A4 ملون (500)", nameTr: "A4 Torba (500)", pricingMode: 'unit' }
    ]
  },
  { id: "CERT", catId: 13, nameAr: "شهادات تقدير", nameTr: "Sertifika", descAr: "قدّر النجاح! طباعة شهادات شكر وتقدير ودورات تدريبية.", descTr: "Başarıyı ödüllendirin! Teşekkür, takdir ve eğitim sertifikası baskısı.", image: "https://images.unsplash.com/photo-1557161163-4488eb7c9d96?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "Coated", nameAr: "ورق كوشيه", nameTr: "Kuşe", pricingMode: 'unit' },
        { id: "Tuale", nameAr: "ورق توالي (مقمش)", nameTr: "Tuale", pricingMode: 'unit' }
    ]
  },
  { id: "STAMP", catId: 13, nameAr: "أختام شركات", nameTr: "Kaşe", descAr: "ختمك جاهز فوراً! أختام أوتوماتيكية بأحجام مختلفة (مستطيل، دائري).", descTr: "Otomatik şirket kaşeleri. Farklı boy ve şekillerde.", image: "https://images.unsplash.com/photo-1620606772719-74d6c4217117?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "Small", nameAr: "مستطيل صغير", nameTr: "Küçük", pricingMode: 'unit' },
        { id: "Med", nameAr: "مستطيل وسط", nameTr: "Orta", pricingMode: 'unit' },
        { id: "Large", nameAr: "مستطيل كبير", nameTr: "Büyük", pricingMode: 'unit' },
        { id: "R24", nameAr: "دائري R24", nameTr: "R24", pricingMode: 'unit' },
        { id: "R30", nameAr: "دائري R30", nameTr: "R30", pricingMode: 'unit' },
        { id: "R40", nameAr: "دائري R40", nameTr: "R40", pricingMode: 'unit' },
        { id: "R50", nameAr: "دائري R50", nameTr: "R50", pricingMode: 'unit' },
        { id: "Cloth", nameAr: "ختم ملابس", nameTr: "Kıyafet Kaşesi", pricingMode: 'unit' }
    ]
  },
  { id: "CAL-GEM", catId: 13, nameAr: "تقويم سنوي (3 أقسام)", nameTr: "Gemici Takvimi", descAr: "هدية رأس السنة! تقويم حائط (روزنامة) بثلاثة أشهر ظاهرة.", descTr: "Yılbaşı promosyonu! 3 aylık görünürlü gemici takvimi.", image: "https://images.unsplash.com/photo-1506784983877-45594efa4cbe?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },


  // --- 14. Ambalaj ---
  { id: "PAPER-BAG", catId: 14, nameAr: "أكياس ورقية (كرتون)", nameTr: "Karton Çanta", descAr: "تسوق بفخامة! أكياس كرتون مقوى مطبوعة بالكامل، تعكس جودة علامتك التجارية.", descTr: "Markanızı taşıyın! Lüks karton poşet ve çantalar.", image: "https://images.unsplash.com/photo-1622557404176-13a8634842d2?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    note: "الحد الأدنى 250 قطعة",
    variants: [
        { id: "S1", nameAr: "1: 17x25x7 عمودي", nameTr: "1: 17x25x7", pricingMode: 'unit' },
        { id: "S2", nameAr: "2: 23x32x6 عمودي", nameTr: "2: 23x32x6", pricingMode: 'unit' },
        { id: "S3", nameAr: "3: 25x35x8 عمودي", nameTr: "3: 25x35x8", pricingMode: 'unit' },
        { id: "S4", nameAr: "4: 25.5x37x8 عمودي", nameTr: "4: 25.5x37x8", pricingMode: 'unit' },
        { id: "S5", nameAr: "5: 25.6x39x8 عمودي", nameTr: "5: 25.6x39x8", pricingMode: 'unit' },
        { id: "S6", nameAr: "6: 22x24x8 عمودي", nameTr: "6: 22x24x8", pricingMode: 'unit' },
        { id: "S7", nameAr: "7: 26x33x8 عمودي", nameTr: "7: 26x33x8", pricingMode: 'unit' },
        { id: "S8", nameAr: "8: 26x32x8 عمودي", nameTr: "8: 26x32x8", pricingMode: 'unit' },
        { id: "S9", nameAr: "9: 22x36x12 عمودي", nameTr: "9: 22x36x12", pricingMode: 'unit' },
        { id: "S10", nameAr: "10: 24x20.5x10 عمودي", nameTr: "10: 24x20.5x10", pricingMode: 'unit' },
        { id: "S11", nameAr: "11: 25x35x8 عمودي", nameTr: "11: 25x35x8", pricingMode: 'unit' },
        { id: "S12", nameAr: "12: 32x44x7 عمودي", nameTr: "12: 32x44x7", pricingMode: 'unit' },
        { id: "S13", nameAr: "13: 30x32x10 عمودي", nameTr: "13: 30x32x10", pricingMode: 'unit' },
        { id: "S14", nameAr: "14: 30x38x11 عمودي", nameTr: "14: 30x38x11", pricingMode: 'unit' },
        { id: "S15", nameAr: "15: 33.5x42x13.7 عمودي", nameTr: "15: 33.5x42x13.7", pricingMode: 'unit' },
        { id: "S16", nameAr: "16: 35x25x8 أفقي", nameTr: "16: 35x25x8", pricingMode: 'unit' },
        { id: "S17", nameAr: "17: 39x31x14 أفقي", nameTr: "17: 39x31x14", pricingMode: 'unit' },
        { id: "S18", nameAr: "18: 53x36x12.7 أفقي", nameTr: "18: 53x36x12.7", pricingMode: 'unit' },
        { id: "S19", nameAr: "19: 11x15x5 ميني", nameTr: "19: 11x15x5", pricingMode: 'unit' },
        { id: "S20", nameAr: "20: 11x15x7 ميني", nameTr: "20: 11x15x7", pricingMode: 'unit' },
        { id: "S21", nameAr: "21 مع سلوفان: 25x37", nameTr: "21 Selefonlu: 25x37", pricingMode: 'unit' },
        { id: "S22", nameAr: "22 مع سلوفان: 38x23", nameTr: "22 Selefonlu: 38x23", pricingMode: 'unit' },
        { id: "S23", nameAr: "23 مع سلوفان: 17x24", nameTr: "23 Selefonlu: 17x24", pricingMode: 'unit' },
        { id: "S24", nameAr: "24 مع سلوفان: 51x33", nameTr: "24 Selefonlu: 51x33", pricingMode: 'unit' }
    ]
  },
  { id: "BOX-CARTON", catId: 14, nameAr: "علب كرتون (1000)", nameTr: "Karton Kutu", descAr: "علب منتجاتك بهويتك! تصنيع علب كرتون مطبوعة (بريستول) بمقاسات متعددة.", descTr: "Ürünleriniz için özel baskılı bristol karton kutular.", image: "https://images.unsplash.com/photo-1605648916361-9bc12ad6a569?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "K1", nameAr: "K1: 17.2x21.4", nameTr: "K1: 17.2x21.4", pricingMode: 'unit' },
        { id: "K2", nameAr: "K2: 16x25.8", nameTr: "K2: 16x25.8", pricingMode: 'unit' },
        { id: "K3", nameAr: "K3: 21.4x25.8", nameTr: "K3: 21.4x25.8", pricingMode: 'unit' },
        { id: "K4", nameAr: "K4: 25.8x26.7", nameTr: "K4: 25.8x26.7", pricingMode: 'unit' },
        { id: "K5", nameAr: "K5: 21.4x34.4", nameTr: "K5: 21.4x34.4", pricingMode: 'unit' },
        { id: "K6", nameAr: "K6: 26.7x34.4", nameTr: "K6: 26.7x34.4", pricingMode: 'unit' },
        { id: "K7", nameAr: "K7: 26.7x43", nameTr: "K7: 26.7x43", pricingMode: 'unit' },
        { id: "K8", nameAr: "K8: 21.4x60", nameTr: "K8: 21.4x60", pricingMode: 'unit' },
        { id: "K9", nameAr: "K9: 32x43", nameTr: "K9: 32x43", pricingMode: 'unit' },
        { id: "K10", nameAr: "K10: 26.7x60", nameTr: "K10: 26.7x60", pricingMode: 'unit' },
        { id: "K11", nameAr: "K11: 32x51.6", nameTr: "K11: 32x51.6", pricingMode: 'unit' },
        { id: "K12", nameAr: "K12: 37x51.6", nameTr: "K12: 37x51.6", pricingMode: 'unit' },
        { id: "K13", nameAr: "K13: 42.8x51.6", nameTr: "K13: 42.8x51.6", pricingMode: 'unit' },
        { id: "K14", nameAr: "K14: 42.8x60", nameTr: "K14: 42.8x60", pricingMode: 'unit' }
    ]
  },
  { id: "BOX-CUSTOM", catId: 14, nameAr: "علب مخصصة", nameTr: "Özel Kutular", descAr: "أي علبة تحتاجها! تصنيع علب البيتزا، الشحن، الحلويات والأحذية.", descTr: "Pizza, kargo, pasta ve ayakkabı kutusu imalatı.", image: "https://images.unsplash.com/photo-1596489392289-42533c0631f4?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "Ecom", nameAr: "علبة شحن E-com", nameTr: "E-Ticaret Kutu", pricingMode: 'unit' },
        { id: "Pizza", nameAr: "علبة بيتزا", nameTr: "Pizza Kutusu", pricingMode: 'unit' },
        { id: "Burger", nameAr: "علبة برجر", nameTr: "Hamburger Kutusu", pricingMode: 'unit' },
        { id: "Shoe", nameAr: "علبة أحذية فاخرة", nameTr: "Ayakkabı Kutusu", pricingMode: 'unit' },
        { id: "Cake", nameAr: "علبة كعك/حلويات", nameTr: "Kuru Pasta Kutusu", pricingMode: 'unit' }
    ]
  },
  { id: "BAG-POUCH", catId: 14, nameAr: "أكياس قهوة (Doypack)", nameTr: "Kahve Poşeti", descAr: "حفظ النكهة! أكياس تغليف بزمام (سحاب) للبن والمكسرات.", descTr: "Kilitli (Doypack) kahve ve kuruyemiş ambalajı.", image: "https://images.unsplash.com/photo-1628038781478-f94d93482594?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "BAG-CLOTH", catId: 14, nameAr: "حقائب قماشية", nameTr: "Bez Çanta", descAr: "صديقة للبيئة! حقائب قماش خام مطبوعة، ممتازة للمعارض والتسوق.", descTr: "Doğa dostu! Baskılı ham bez çanta.", image: "https://images.unsplash.com/photo-1595304620310-72cb658c142e?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "BAG-NYLON", catId: 14, nameAr: "أكياس نايلون", nameTr: "Naylon Poşet", descAr: "للمحلات التجارية! أكياس بلاستيك مطبوعة بشعارك (بالكيلو).", descTr: "Mağazalar için baskılı naylon poşet.", image: "https://images.unsplash.com/photo-1623945535976-b816a1b24d78?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "BAG-KRAFT", catId: 14, nameAr: "أكياس كرافت (فتلة)", nameTr: "Kraft Çanta", descAr: "مظهر طبيعي! أكياس ورق كرافت بني مع يد مبرومة.", descTr: "Burgu saplı kahverengi kraft kağıt çanta.", image: "https://images.unsplash.com/photo-1627448881512-421739c9053d?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "TAPE", catId: 14, nameAr: "شريط لاصق مطبوع", nameTr: "Baskılı Koli Bandı", descAr: "أغلق طرودك بماركتك! شريط لاصق (تيم) مطبوع بشعار الشركة.", descTr: "Logolu koli bandı ile paketleriniz markanızı taşısın.", image: "https://images.unsplash.com/photo-1562157873-818bc0726f68?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "PELUR", catId: 14, nameAr: "ورق لف الهدايا", nameTr: "Pelur Kağıdı", descAr: "لمسة أناقة داخل العلبة! ورق خفيف (تغليف) مطبوع لتغليف المنتجات.", descTr: "Ürün paketlemesi için baskılı pelur kağıdı.", image: "https://images.unsplash.com/photo-1607344645866-009c320b63e0?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },

  // --- 15. Restaurant ---
  { id: "WAX-PAPER", catId: 15, nameAr: "ورق زبدة مطبوع", nameTr: "Yağlı Kağıt", descAr: "تقديم شهي! ورق زبدة غذائي لتغليف الساندويش والبرجر.", descTr: "Gıda uyumlu, baskılı dürüm ve hamburger kağıdı.", image: "https://images.unsplash.com/photo-1594910087216-f66e2c349558?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "STICK-SUGAR", catId: 15, nameAr: "سكر أصابع", nameTr: "Stick Şeker", descAr: "للقهوة والشاي! أصابع سكر مطبوعة للمقاهي.", descTr: "Logolu stick toz şeker dolumu.", image: "https://images.unsplash.com/photo-1547496502-ffa76f30d088?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "CUP", catId: 15, nameAr: "كاسات كرتون", nameTr: "Karton Bardak", descAr: "مشروباتك بهويتك! أكواب ورقية مطبوعة للقهوة والشاي.", descTr: "Sıcak/Soğuk içecekler için baskılı karton bardak.", image: "https://images.unsplash.com/photo-1517256064527-09c73fc73e38?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "COASTER", catId: 15, nameAr: "قواعد كاسات", nameTr: "Bardak Altlığı", descAr: "نظافة وأناقة! قواعد كاسات (كوستر) كرتون ماصة للسوائل.", descTr: "Sıvı emici karton bardak altlığı (Coaster).", image: "https://images.unsplash.com/photo-1595981266688-61266b0391cb?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "PLACEMAT", catId: 15, nameAr: "مفارش ورقية", nameTr: "Amerikan Servis", descAr: "سفرة نظيفة! مفارش ورقية للصواني والطاولات تحمي و تعلن.", descTr: "Tepsi ve masa için kağıt amerikan servis.", image: "https://images.unsplash.com/photo-1533777857889-4be7c70b33f7?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "2000", nameAr: "2000 قطعة", nameTr: "2000 Adet", pricingMode: 'unit' },
        { id: "5000", nameAr: "5000 قطعة", nameTr: "5000 Adet", pricingMode: 'unit' },
        { id: "Eco", nameAr: "اقتصادي (5000)", nameTr: "Ekonomik (5000)", pricingMode: 'unit' }
    ]
  },
  { id: "WIPES", catId: 15, nameAr: "مناديل معطرة (2500)", nameTr: "Islak Mendil", descAr: "نظافة وانتعاش! مناديل مبللة مغلفة بغلاف مطبوع بشعارك.", descTr: "Logolu, ferahlatıcı kolonyalı mendil.", image: "https://images.unsplash.com/photo-1574315042624-4cb459d1871a?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "6x7_1", nameAr: "6x7 لون واحد", nameTr: "6x7 Tek Renk", pricingMode: 'unit' },
        { id: "6x7_4", nameAr: "6x7 ملون", nameTr: "6x7 Renkli", pricingMode: 'unit' },
        { id: "5x10_1", nameAr: "5x10 لون واحد", nameTr: "5x10 Tek Renk", pricingMode: 'unit' },
        { id: "5x10_4", nameAr: "5x10 ملون", nameTr: "5x10 Renkli", pricingMode: 'unit' },
        { id: "6x10_1", nameAr: "6x10 لون واحد", nameTr: "6x10 Tek Renk", pricingMode: 'unit' },
        { id: "6x10_4", nameAr: "6x10 ملون", nameTr: "6x10 Renkli", pricingMode: 'unit' },
        { id: "6x12_1", nameAr: "6x12 لون واحد", nameTr: "6x12 Tek Renk", pricingMode: 'unit' },
        { id: "6x12_4", nameAr: "6x12 ملون", nameTr: "6x12 Renkli", pricingMode: 'unit' },
        { id: "5x14_1", nameAr: "5.4x14 لون واحد", nameTr: "5.4x14 Tek Renk", pricingMode: 'unit' },
        { id: "5x14_4", nameAr: "5.4x14 ملون", nameTr: "5.4x14 Renkli", pricingMode: 'unit' },
        { id: "7x14_1", nameAr: "7x14 لون واحد", nameTr: "7x14 Tek Renk", pricingMode: 'unit' },
        { id: "7x14_4", nameAr: "7x14 ملون", nameTr: "7x14 Renkli", pricingMode: 'unit' }
    ]
  },
  { id: "WIPES-OFFER", catId: 15, nameAr: "عرض مناديل (10,000)", nameTr: "10.000 Adet Fırsat", descAr: "وفر أكثر! عرض خاص للكميات الكبيرة من المناديل المعطرة.", descTr: "Toplu alımda büyük indirim! 10.000 adet ıslak mendil fırsatı.", image: "https://images.unsplash.com/photo-1574315042624-4cb459d1871a?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "5x8_1", nameAr: "5.4x8 لون واحد", nameTr: "5.4x8 Tek Renk", pricingMode: 'unit' },
        { id: "5x8_4", nameAr: "5.4x8 ملون", nameTr: "5.4x8 Renkli", pricingMode: 'unit' },
        { id: "5x12_1", nameAr: "5.4x12 لون واحد", nameTr: "5.4x12 Tek Renk", pricingMode: 'unit' },
        { id: "5x12_4", nameAr: "5.4x12 ملون", nameTr: "5.4x12 Renkli", pricingMode: 'unit' }
    ]
  },

  // --- 16. Araç ---
  { id: "CAR-SCENT", catId: 16, nameAr: "معطر سيارة (1000)", nameTr: "Oto Kokusu (1000)", descAr: "رائحة زكية وإعلان دائم! معطرات تعلق في مرآة السيارة.", descTr: "Arabanız mis gibi koksun! Promosyon ipli oto kokusu.", image: "https://images.unsplash.com/photo-1598460627589-325d576b509e?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "Cut68", nameAr: "قص خاص 6x8", nameTr: "Özel Kesim 6x8", pricingMode: 'unit' },
        { id: "Sq75", nameAr: "مربع 7.5", nameTr: "Kare 7.5", pricingMode: 'unit' },
        { id: "Cut610", nameAr: "كبير 6x10", nameTr: "Büyük 6x10", pricingMode: 'unit' }
    ]
  },
  { id: "CAR-MAT", catId: 16, nameAr: "دواسات ورقية", nameTr: "Kağıt Paspas", descAr: "خدمة نظيفة! ورق أرضيات للسيارات بعد الغسيل.", descTr: "Oto yıkamalar için baskılı kağıt paspas.", image: "https://images.unsplash.com/photo-1588665798953-e945c7866df2?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "1000", nameAr: "1000 قطعة", nameTr: "1000 Adet", pricingMode: 'unit' },
        { id: "5000", nameAr: "5000 قطعة", nameTr: "5000 Adet", pricingMode: 'unit' }
    ]
  },
  { id: "CAR-MAG-PAIR", catId: 16, nameAr: "مغناطيس أبواب (زوج)", nameTr: "Araç Kapı Magneti", descAr: "حول سيارتك لإعلان! زوج مغناطيس للأبواب الأمامية.", descTr: "Aracınızı reklama dönüştürün! Sağ ve sol kapı için mıknatıslı reklam.", image: "https://images.unsplash.com/photo-1621905252507-b35492cc74b4?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "CAR-WRAP", catId: 16, nameAr: "تغليف سيارات", nameTr: "Araç Kaplama", descAr: "تغيير شامل! تغليف لون أو طباعة إعلانية كاملة للسيارة.", descTr: "Tam araç giydirme ve renk değişimi.", image: "https://images.unsplash.com/photo-1617788138017-80ad40651399?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "CAR-STICKER", catId: 16, nameAr: "ستيكر سيارة (كتابة)", nameTr: "Araç Yazı", descAr: "معلوماتك على الطريق! قص أحرف فينيل لاسم الشركة ورقم الهاتف.", descTr: "Araç üzerine kesim folyo yazı ve logo uygulaması.", image: "https://images.unsplash.com/photo-1542127200-a23e597c8d76?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "CAR-PPF", catId: 16, nameAr: "حماية طلاء PPF", nameTr: "PPF Kaplama", descAr: "درع لسيارتك! فيلم شفاف يحمي الطلاء من الخدوش والحصى.", descTr: "Aracınızı koruyun! Şeffaf boya koruma filmi (Kaput koruma).", image: "https://images.unsplash.com/photo-1601362840469-51e4d8d58785?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },

  // --- 17. Tekstil ---
  { id: "POLO", catId: 17, nameAr: "تيشيرت بولو مطرز", nameTr: "Polo Yaka Tişört", descAr: "زي موحد أنيق! تيشيرت بولو مع تطريز شعار الشركة.", descTr: "Kurumsal şıklık! Logolu nakışlı polo yaka tişört.", image: "https://images.unsplash.com/photo-1581655353564-df123a1eb820?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "TSHIRT", catId: 17, nameAr: "تيشيرت قطن", nameTr: "Penye Tişört", descAr: "راحة ومظهر! طباعة تيشيرت قطني للاستخدام اليومي أو الحملات.", descTr: "Baskılı penye tişört.", image: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "SHIRT", catId: 17, nameAr: "قميص موظفين", nameTr: "Gömlek", descAr: "رسمية تامة! قمصان عمل مع تطريز الشعار.", descTr: "Personel gömlekleri.", image: "https://images.unsplash.com/photo-1603252109303-27514432f536?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "POLAR", catId: 17, nameAr: "جاكيت بولار", nameTr: "Polar Ceket", descAr: "دفء الشتاء! جاكيتات بولار مطرزة للموظفين.", descTr: "Kışlık logolu polar ceket.", image: "https://images.unsplash.com/photo-1579309400813-2d5725725d2b?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "VEST", catId: 17, nameAr: "فيست نفخ (جيليه)", nameTr: "Şişme Yelek", descAr: "حركة حرة! فيست شتوي مبطن.", descTr: "Logolu şişme yelek.", image: "https://images.unsplash.com/photo-1571221142516-7b567a29e419?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "SAFE", catId: 17, nameAr: "سترة عاكسة", nameTr: "İkaz Yeleği", descAr: "سلامة أولاً! سترات فسفورية للمواقع والعمال.", descTr: "İş güvenliği için baskılı ikaz yeleği.", image: "https://images.unsplash.com/photo-1621252179027-94459d27d3ee?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "APRON-K", catId: 17, nameAr: "مريول مطبخ", nameTr: "Mutfak Önlüğü", descAr: "شيف محترف! مريول مطبخ مطبوع للمطاعم.", descTr: "Baskılı mutfak önlüğü.", image: "https://images.unsplash.com/photo-1574068594241-11e74f4b23d9?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "APRON-W", catId: 17, nameAr: "مريول عمل (أفرهول)", nameTr: "İş Önlüğü", descAr: "ملابس عمل زرقاء للمصانع والورش.", descTr: "Mavi iş önlüğü.", image: "https://images.unsplash.com/photo-1596706781216-9280d9633e9b?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "JERSEY", catId: 17, nameAr: "طقم رياضي", nameTr: "Spor Forma", descAr: "فريقك جاهز! طباعة أطقم رياضية بالأرقام والأسماء.", descTr: "Takım forması, isim ve numara baskısı.", image: "https://images.unsplash.com/photo-1577471488278-16eec37ffcc2?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "CAP", catId: 17, nameAr: "كابات مطبوعة", nameTr: "Şapka Baskı", descAr: "إعلان فوق الرأس! قبعات ترويجية.", descTr: "Promosyon şapka.", image: "https://images.unsplash.com/photo-1588850561407-ed78c282e89b?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "TOWEL", catId: 17, nameAr: "مناشف صالون", nameTr: "Kuaför Havlusu", descAr: "لمسة خاصة! مناشف مطرزة للصالونات والفنادق.", descTr: "Kuaför ve oteller için logolu havlu.", image: "https://images.unsplash.com/photo-1556656793-02f1367585a4?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "BARBER", catId: 17, nameAr: "مريول حلاقة", nameTr: "Berber Önlüğü", descAr: "طباعة كاملة! مريول حلاقة بتصميمك الخاص.", descTr: "Özel tasarım berber pelerini.", image: "https://images.unsplash.com/photo-1599351431202-6e0c0517d885?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },

  // --- 18. Promosyon ---
  { id: "PRO-PEN", catId: 18, nameAr: "أقلام مطبوعة (100)", nameTr: "Baskılı Kalem", descAr: "توقيعك في كل مكان! أقلام ترويجية بأسعار منافسة.", descTr: "En popüler promosyon! Logolu kalemler.", image: "https://images.unsplash.com/photo-1583485088034-697b5bc54ccd?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "LIGHTER", catId: 18, nameAr: "ولاعات (100)", nameTr: "Çakmak", descAr: "شعلة إعلانية! ولاعات مطبوعة.", descTr: "Baskılı çakmak.", image: "https://images.unsplash.com/photo-1624365168926-d62f68903c7e?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "OPENER", catId: 18, nameAr: "فتاحة مغناطيس (100)", nameTr: "Açacak Magnet", descAr: "2 في 1! فتاحة زجاجات ومغناطيس للبراد.", descTr: "Hem açacak hem magnet.", image: "https://images.unsplash.com/photo-1616429571169-7c42409f5385?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "KEYCHAIN", catId: 18, nameAr: "ميداليات مفاتيح", nameTr: "Anahtarlık", descAr: "مفتاحك للزبون! ميداليات معدنية أو جلدية.", descTr: "Deri veya metal anahtarlık.", image: "https://images.unsplash.com/photo-1612450865882-a9829f8ce300?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "AGENDA", catId: 18, nameAr: "أجندات (10)", nameTr: "Ajanda", descAr: "نظم وقتهم! أجندات سنوية فاخرة.", descTr: "Tarihli veya tarihsiz ajanda.", image: "https://images.unsplash.com/photo-1506784983877-45594efa4cbe?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "CLOCK", catId: 18, nameAr: "ساعات حائط", nameTr: "Duvar Saati", descAr: "وقتك من ذهب! ساعات حائط مطبوعة.", descTr: "Promosyon duvar saati.", image: "https://images.unsplash.com/photo-1563861826100-9cb868c62886?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "LANYARD", catId: 18, nameAr: "حبل تعليق (سبيبة)", nameTr: "Boyun İpi", descAr: "للبطاقات! حبل تعليق مطبوع بالشعار.", descTr: "Yaka kartı ipi.", image: "https://images.unsplash.com/photo-1563231362-e67c824c94c9?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "THERMOS", catId: 18, nameAr: "ترمس حراري ديجيتال", nameTr: "Dijital Termos", descAr: "هدية قيمة! حافظة حرارة مع شاشة درجة الحرارة.", descTr: "Dereceli dijital termos.", image: "https://images.unsplash.com/photo-1544062536-dc468172856f?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "NOTE-SPIRAL", catId: 18, nameAr: "دفتر سلك (100)", nameTr: "Spiralli Bloknot", descAr: "عملي جداً! دفتر ملاحظات بسلك لولبي.", descTr: "Spiralli not defteri.", image: "https://images.unsplash.com/photo-1531346878377-a513bc95f30f?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "CUBE-NOTE", catId: 18, nameAr: "مفكرة مكعب (بلوك نوت)", nameTr: "Küp Bloknot", descAr: "على كل مكتب! صندوق أوراق ملاحظات.", descTr: "Kutulu küp bloknot.", image: "https://images.unsplash.com/photo-1586075010923-2dd4570fb338?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "250-100", nameAr: "250 ورقة (100 قطعة)", nameTr: "250'lik (100 Adet)", pricingMode: 'unit' },
        { id: "250-250", nameAr: "250 ورقة (250 قطعة)", nameTr: "250'lik (250 Adet)", pricingMode: 'unit' },
        { id: "250-500", nameAr: "250 ورقة (500 قطعة)", nameTr: "250'lik (500 Adet)", pricingMode: 'unit' },
        { id: "250-1000", nameAr: "250 ورقة (1000 قطعة)", nameTr: "250'lik (1000 Adet)", pricingMode: 'unit' },
        { id: "500-100", nameAr: "500 ورقة (100 قطعة)", nameTr: "500'lik (100 Adet)", pricingMode: 'unit' },
        { id: "500-250", nameAr: "500 ورقة (250 قطعة)", nameTr: "500'lik (250 Adet)", pricingMode: 'unit' },
        { id: "500-500", nameAr: "500 ورقة (500 قطعة)", nameTr: "500'lik (500 Adet)", pricingMode: 'unit' }
    ]
  },
  { id: "BADGE-BTN", catId: 18, nameAr: "دبابيس صدر (100)", nameTr: "Buton Rozet", descAr: "بروش خفيف! دبابيس معدنية دائرية للحملات.", descTr: "İğneli buton rozet.", image: "https://images.unsplash.com/photo-1596205776269-826c71be68b0?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "DESK-NAME", catId: 18, nameAr: "ستاند اسم مكتبي", nameTr: "Masa İsimliği", descAr: "عنوانك في المكتب! ستاند اسم فاخر (خشب/كريستال).", descTr: "Masa üstü ad soyad isimliği.", image: "https://images.unsplash.com/photo-1595163359657-3a137e5c5450?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "PLAQUE", catId: 18, nameAr: "دروع تكريم", nameTr: "Plaket", descAr: "شكراً لك! دروع تقدير في علبة مخملية.", descTr: "Kadife kutulu plaket.", image: "https://images.unsplash.com/photo-1533228876829-65c94e7b5025?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },

  // --- 19. Kişiye Özel ---
  { id: "PILLOW", catId: 19, nameAr: "وسائد مطبوعة", nameTr: "Yastık Baskı", descAr: "ذكرى مريحة! طباعة صورك على المخدات.", descTr: "Kişiye özel fotoğraflı yastık.", image: "https://images.unsplash.com/photo-1584100936595-c0654b55a2e6?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "PHONE-CASE", catId: 19, nameAr: "كفر جوال", nameTr: "Telefon Kılıfı", descAr: "جوالك يشبهك! غطاء هاتف بصورتك.", descTr: "Resimli telefon kılıfı.", image: "https://images.unsplash.com/photo-1586105251261-72a756497a11?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "CLOTHES-PRINT", catId: 19, nameAr: "طباعة على ملابسك", nameTr: "Kıyafet Baskı", descAr: "جدد ملابسك! أحضر قطعتك ونطبع عليها.", descTr: "Kendi kıyafetine baskı yap.", image: "https://images.unsplash.com/photo-1529374255404-311a2a4f1fd9?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "MUG", catId: 19, nameAr: "أكواب مطبوعة", nameTr: "Kupa Baskı", descAr: "صباحك أجمل! أكواب سيراميك بصورك المفضلة.", descTr: "Resimli kupa bardak.", image: "https://images.unsplash.com/photo-1514228742587-6b1558fcca3d?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "White", nameAr: "كوب أبيض", nameTr: "Beyaz Kupa", pricingMode: 'unit' },
        { id: "Magic", nameAr: "كوب سحري", nameTr: "Sihirli Kupa", pricingMode: 'unit', descAr: "تظهر الصورة عند سكب المشروب الساخن." },
        { id: "Coffee", nameAr: "فنجان قهوة", nameTr: "Kahve Fincanı", pricingMode: 'unit' }
    ]
  },
  { id: "MIRROR", catId: 19, nameAr: "طباعة على المرايا", nameTr: "Ayna Baskı", descAr: "انعكاس الذكريات! طباعة صورك داخل المرآة.", descTr: "Ayna üzerine fotoğraf baskısı.", image: "https://images.unsplash.com/photo-1618220179428-22790b461013?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "CUSTOM-GIFT", catId: 19, nameAr: "هدايا خاصة", nameTr: "Özel Hediye", descAr: "فاجئهم! هدايا مبتكرة حسب الطلب.", descTr: "Kişiye özel tasarım hediyeler.", image: "https://images.unsplash.com/photo-1513201099705-a9746e1e201f?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "TBL-COV", catId: 19, nameAr: "غطاء طاولة مطبوع", nameTr: "Masa Örtüsü", descAr: "طاولتك تتحدث! غطاء طاولة كامل الطباعة للمعارض.", descTr: "Logolu masa örtüsü.", image: "https://images.unsplash.com/photo-1527011046414-4781f1f94f8c?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "BED-SHEET", catId: 19, nameAr: "غطاء فرشة مطبوع", nameTr: "Baskılı Çarşaf", descAr: "نوم الهناء! أغطية سرير بطباعة خاصة.", descTr: "Özel baskılı nevresim ve çarşaf.", image: "https://images.unsplash.com/photo-1522771753035-4a50470a3096?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },

  // --- 20. Ahşap ---
  { id: "PODIUM", catId: 20, nameAr: "منصة خطابة", nameTr: "Konuşma Kürsüsü", descAr: "تحدث بثقة! منصات خطابة خشبية عصرية للمؤتمرات.", descTr: "Ahşap konuşma kürsüsü.", image: "https://images.unsplash.com/photo-1523293836414-f04e7999f3b5?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "WOOD-BOX", catId: 20, nameAr: "تصنيع صناديق خشب", nameTr: "Ahşap Kutu", descAr: "تغليف فاخر! صناديق خشبية للهدايا والمنتجات.", descTr: "Hediye ve ürün için ahşap kutu imalatı.", image: "https://images.unsplash.com/photo-1595079676614-7800c2e28d82?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "LASER", catId: 20, nameAr: "حفر ليزر", nameTr: "Lazer Kazıma", descAr: "دقة متناهية! قص وحفر ليزر على الخشب.", descTr: "Ahşap lazer kesim ve kazıma.", image: "https://images.unsplash.com/photo-1616423649791-3dd12f36b607?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "WOOD-GIFT", catId: 20, nameAr: "هدايا خشبية", nameTr: "Ahşap Hediye", descAr: "دفء الخشب! هدايا تذكارية مصنوعة من الخشب.", descTr: "Ahşap hediyelik eşyalar.", image: "https://images.unsplash.com/photo-1512418490979-92798cec1380?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },

  // --- 21. Wedding ---
  { id: "WED-TRAY", catId: 21, nameAr: "صينية خطوبة", nameTr: "Söz Tepsisi", descAr: "بداية الفرح! صواني خطوبة مزينة بالورد والأسماء.", descTr: "İsme özel süslemeli söz ve nişan tepsisi.", image: "https://images.unsplash.com/photo-1515934751635-c81c6bc9a2d8?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "WED-RING", catId: 21, nameAr: "علبة خواتم", nameTr: "Yüzük Kutusu", descAr: "خاتم العمر! علب خواتم شفافة ومزينة.", descTr: "Pleksi yüzük yükselticisi ve kutusu.", image: "https://images.unsplash.com/photo-1596662441951-b84cc0c00d43?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "WED-NAME", catId: 21, nameAr: "ستاند أسماء", nameTr: "Masa İsimliği", descAr: "أسماؤكم تلمع! ستاند أسماء العرسان للطاولة.", descTr: "Düğün masası için pleksi isimlik.", image: "https://images.unsplash.com/photo-1533228876829-65c94e7b5025?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "WED-WALL", catId: 21, nameAr: "تعليقة طارة", nameTr: "Kapı Süsü", descAr: "أهلاً بالضيوف! طارة باب مزينة بالورد.", descTr: "Kapı ve duvar süsü (Kasnak).", image: "https://images.unsplash.com/photo-1537633552985-df8429e8048b?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "WED-WLC", catId: 21, nameAr: "ستاند ترحيب", nameTr: "Karşılama Panosu", descAr: "نورتونا! لوحة ترحيب بمدخل القاعة.", descTr: "Düğün karşılama panosu.", image: "https://images.unsplash.com/photo-1510076857177-7470076d4098?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "SCISSORS", catId: 21, nameAr: "مقص خطوبة", nameTr: "Söz Makası", descAr: "قصة البداية! مقص مزين لقطع الشريط.", descTr: "Süslemeli söz makası.", image: "https://images.unsplash.com/photo-1588619461332-445214c8d504?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "WED-MAG", catId: 21, nameAr: "توزيعات مغناطيس (50)", nameTr: "Nikah Magneti", descAr: "ذكرى لا تنسى! مغناطيس توزيعات بصورة أو اسم.", descTr: "Nikah şekeri yerine magnet dağıtmalık.", image: "https://images.unsplash.com/photo-1515934751635-c81c6bc9a2d8?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "INVIT", catId: 21, nameAr: "بطاقات دعوة (100)", nameTr: "Davetiye", descAr: "تشرفونا! كروت دعوة أعراس بتصاميم مميزة.", descTr: "Düğün davetiyesi modelleri.", image: "https://images.unsplash.com/photo-1519741347686-c1e0aadf4611?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },

  // --- 22. Epoxy ---
  { id: "EPX-NAME", catId: 22, nameAr: "ستاند اسم ريزين", nameTr: "Epoksi İsimlik", descAr: "قطعة فنية! اسمك محفوظ داخل الريزين الشفاف مع الورد.", descTr: "Kuru çiçekli epoksi harf isimlik.", image: "https://images.unsplash.com/photo-1596464716127-f9a86b5b3b4f?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "EPX-TRAY", catId: 22, nameAr: "صينية ريزين", nameTr: "Epoksi Tepsi", descAr: "تقديم خيالي! صواني ريزين بألوان متموجة.", descTr: "Özel tasarım epoksi tepsi.", image: "https://images.unsplash.com/photo-1597818987114-150242220d91?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "EPX-CST", catId: 22, nameAr: "كوسترات ريزين", nameTr: "Epoksi Bardak Altlığı", descAr: "أناقة طاولتك! قواعد أكواب من الريزين.", descTr: "Epoksi bardak altlığı takımı.", image: "https://images.unsplash.com/photo-1595981266688-61266b0391cb?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "EPX-KEY", catId: 22, nameAr: "ميدالية أحرف", nameTr: "Harf Anahtarlık", descAr: "حرفك معك! ميداليات حروف ريزين.", descTr: "Epoksi harf anahtarlık.", image: "https://images.unsplash.com/photo-1612450865882-a9829f8ce300?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "EPX-CAR", catId: 22, nameAr: "تعليقة سيارة", nameTr: "Araç Süsü", descAr: "حفظك الله! تعليقة سيارة ريزين مع آيات أو أسماء.", descTr: "Ayetli veya isimli epoksi araç süsü.", image: "https://images.unsplash.com/photo-1535498730771-e735b998cd64?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "EPX-PEN", catId: 22, nameAr: "قلم حجر مزخرف", nameTr: "Doğal Taşlı Kalem", descAr: "قلم الأحلام! قلم مزين بالأحجار والأسماء.", descTr: "İsimli süslemeli kalem.", image: "https://images.unsplash.com/photo-1585336261022-680e295ce3fe?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },

  // --- 23. Digital ---
  { id: "DIG-ADS", catId: 23, nameAr: "إدارة إعلانات", nameTr: "Reklam Yönetimi", descAr: "وصل صوتك! إدارة حملات إعلانية ممولة على فيسبوك وانستغرام وجوجل.", descTr: "Facebook, Instagram ve Google reklam yönetimi.", image: "https://images.unsplash.com/photo-1557838923-2985c318be48?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "DIG-SMM", catId: 23, nameAr: "زيادة متابعين", nameTr: "Takipçi Hizmeti", descAr: "كبر جمهورك! خدمات زيادة المتابعين الحقيقيين والتفاعل.", descTr: "Sosyal medya takipçi ve etkileşim hizmetleri.", image: "https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "DIG-DSGN", catId: 23, nameAr: "تصميم محتوى", nameTr: "Sosyal Medya Tasarım", descAr: "محتوى احترافي! تصميم بوستات وستوريز تجذب العملاء.", descTr: "Profesyonel post ve hikaye tasarımı.", image: "https://images.unsplash.com/photo-1562577309-4932fdd64cd1?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "WEB-DEV", catId: 23, nameAr: "تصميم البرمجيات والمواقع", nameTr: "Web Tasarımı ve Yazılım", descAr: "موقعك هو واجهتك! تصميم وتطوير مواقع تعريفية ومتاجر إلكترونية احترافية.", descTr: "Kurumsal web sitesi ve e-ticaret yazılımı.", image: "https://images.unsplash.com/photo-1547658719-da2b51169166?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { 
    id: "WEB-MGMT", catId: 23, 
    nameAr: "إدارة المواقع الإلكترونية", nameTr: "Web Sitesi Yönetimi", 
    descAr: "إدارة متكاملة واحترافية لموقعك الإلكتروني تشمل الأقسام الإدارية، الفنية والتقنية، والتسويقية لضمان نجاح واستمرار مشروعك.", 
    descTr: "İdari, teknik ve pazarlama departmanları ile web siteniz için profesyonel yönetim hizmetleri.", 
    image: "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=600&q=80", 
    pricingMode: 'unit',
    variants: [
      { id: "ADMIN-DEPT", nameAr: "القسم الإداري (محتوى وطلبات)", nameTr: "İdari Departman (İçerik ve Sipariş)", pricingMode: 'unit', descAr: "متابعة وتحديث المحتوى، إدارة المنتجات، تنظيم الطلبيات، وإصدار التقارير الإدارية.", descTr: "İçerik güncelleme, ürün yönetimi ve sipariş takibi." },
      { id: "TECH-DEPT", nameAr: "القسم الفني والتقني (صيانة وحماية)", nameTr: "Teknik Departman (Bakım ve Güvenlik)", pricingMode: 'unit', descAr: "الصيانة الدورية، النسخ الاحتياطي، تسريع الموقع، الحماية من الهجمات، وإصلاح الأعطال.", descTr: "Periyodik bakım, yedekleme, hız optimizasyonu ve güvenlik." },
      { id: "MKTG-DEPT", nameAr: "القسم التسويقي (SEO وإعلانات)", nameTr: "Pazarlama Departmanı (SEO ve Reklam)", pricingMode: 'unit', descAr: "تحسين محركات البحث SEO، ربط البكسل والتحليلات، الحملات التسويقية والتحديثات.", descTr: "SEO optimizasyonu, pixel entegrasyonu ve dijital pazarlama." },
      { id: "FULL-DEPT", nameAr: "إدارة شاملة (جميع الأقسام)", nameTr: "Tam Kapsamlı Yönetim (Tüm Departmanlar)", pricingMode: 'unit', descAr: "باقة إدارية وتقنية وتسويقية شاملة لإدارة موقعك بشكل كامل وبأعلى كفاءة.", descTr: "Tüm departmanları kapsayan eksiksiz web yönetimi paketi." }
    ]
  },
  { id: "SEO", catId: 23, nameAr: "خدمات SEO", nameTr: "SEO Hizmeti", descAr: "كن الأول! تحسين محركات البحث لتظهر في النتائج الأولى.", descTr: "Google'da üst sıralara çıkın (SEO).", image: "https://images.unsplash.com/photo-1571786256017-aee7a0c009b6?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },

  // --- 24. Photo ---
  { id: "SHOOT-PORT", catId: 24, nameAr: "تصوير أشخاص", nameTr: "Portre Çekimi", descAr: "أجمل لقطة! جلسات تصوير شخصية واحترافية (بورتريه).", descTr: "Profesyonel portre ve stüdyo çekimi.", image: "https://images.unsplash.com/photo-1531746020798-e6953c6e8e04?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "SHOOT-EVENT", catId: 24, nameAr: "تصوير مناسبات", nameTr: "Etkinlik Çekimi", descAr: "وثق لحظاتك! تغطية كاملة للأعراس والمؤتمرات والافتتاحات.", descTr: "Düğün, nişan ve açılış fotoğrafçılığı.", image: "https://images.unsplash.com/photo-1511285560982-1351cdeb9821?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "SHOOT-BABY", catId: 24, nameAr: "تصوير أطفال", nameTr: "Bebek Çekimi", descAr: "براءة الطفولة! جلسات تصوير مواليد (نيوبورن) وأعياد ميلاد.", descTr: "Yenidoğan ve çocuk konsept çekimi.", image: "https://images.unsplash.com/photo-1519689680058-324335c77eba?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "SHOOT-PROD", catId: 24, nameAr: "تصوير منتجات", nameTr: "Ürün Çekimi", descAr: "بيع أكثر! تصوير منتجات احترافي للمتاجر الإلكترونية والكتالوجات.", descTr: "E-ticaret için profesyonel ürün fotoğrafçılığı.", image: "https://images.unsplash.com/photo-1629196911514-cfd8d628b24e?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "Item", nameAr: "منتج عادي", nameTr: "Ürün", pricingMode: 'unit' },
        { id: "Fash", nameAr: "أزياء", nameTr: "Moda", pricingMode: 'unit' },
        { id: "Food", nameAr: "طعام", nameTr: "Yemek", pricingMode: 'unit' },
        { id: "360", nameAr: "360 درجة", nameTr: "360 Derece", pricingMode: 'unit' },
        { id: "Car", nameAr: "سيارات", nameTr: "Araç", pricingMode: 'unit' }
    ]
  },
  { id: "VIDEO", catId: 24, nameAr: "إنتاج فيديو", nameTr: "Video Prodüksiyon", descAr: "قصتك في فيديو! تصوير ومونتاج إعلانات، ريلز، وتغطية درون.", descTr: "Tanıtım filmi, reels ve drone çekimi.", image: "https://images.unsplash.com/photo-1574717024653-61fd2cf4d44c?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "PRINT-PHOTO", catId: 24, nameAr: "طباعة صور", nameTr: "Fotoğraf Baskı", descAr: "ذكريات ملموسة! طباعة صور فورية بجودة عالية لكافة المقاسات.", descTr: "Yüksek kaliteli fotoğraf kağıdına baskı.", image: "https://images.unsplash.com/photo-1520390138845-fd2d229dd552?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "Mob", nameAr: "صور جوال", nameTr: "Cep Telefonu", pricingMode: 'unit' },
        { id: "10x15", nameAr: "10x15 cm", nameTr: "10x15 cm", pricingMode: 'unit' },
        { id: "15x21", nameAr: "15x21 cm", nameTr: "15x21 cm", pricingMode: 'unit' },
        { id: "20x30", nameAr: "20x30 (A4)", nameTr: "20x30", pricingMode: 'unit' },
        { id: "30x45", nameAr: "30x45 (A3+)", nameTr: "30x45", pricingMode: 'unit' },
        { id: "50x70", nameAr: "50x70 بوستر", nameTr: "50x70 Poster", pricingMode: 'unit' },
        { id: "Plotter", nameAr: "بلوتر مقاس خاص", nameTr: "Plotter", pricingMode: 'area' }
    ]
  },
  { id: "PHOTO-BOOK", catId: 24, nameAr: "ألبوم صور (فوتوبوك)", nameTr: "Fotokitap", descAr: "كتاب ذكرياتك! طباعة ألبومات ديجيتال فاخرة.", descTr: "Kişiye özel fotokitap albüm.", image: "https://images.unsplash.com/photo-1544376664-80b17f09d399?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },

  // --- 25. Equipment ---
  { id: "FRAME", catId: 25, nameAr: "براويز خشب", nameTr: "Ahşap Çerçeve", descAr: "إطار يليق بصورتك! براويز خشبية وزجاجية بألوان متعددة.", descTr: "Fotoğraflarınız için şık ahşap çerçeveler.", image: "https://images.unsplash.com/photo-1577083552431-6e5fd01aa342?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit',
    variants: [
        { id: "10x15", nameAr: "10x15", nameTr: "10x15", pricingMode: 'unit' },
        { id: "15x21", nameAr: "15x21", nameTr: "15x21", pricingMode: 'unit' },
        { id: "20x30", nameAr: "20x30 (A4)", nameTr: "20x30", pricingMode: 'unit' },
        { id: "30x45", nameAr: "30x45", nameTr: "30x45", pricingMode: 'unit' },
        { id: "50x70", nameAr: "50x70", nameTr: "50x70", pricingMode: 'unit' }
    ]
  },
  { id: "ALBUM-WED", catId: 25, nameAr: "ألبوم بانوراما", nameTr: "Panoramik Albüm", descAr: "ألبوم العمر! ألبومات بانوراما جلدية وخشبية للأعراس.", descTr: "Düğünler için lüks panoramik albüm seti.", image: "https://images.unsplash.com/photo-1519225421980-715cb0202128?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },
  { id: "MDF-PRINT", catId: 25, nameAr: "لوحة خشب MDF", nameTr: "MDF Tablo", descAr: "جاهزة للتعليق! طباعة الصور مباشرة على خشب MDF.", descTr: "MDF üzerine direkt fotoğraf baskısı.", image: "https://images.unsplash.com/photo-1513519245088-0e12902e5a38?auto=format&fit=crop&w=600&q=80", pricingMode: 'area' },
  { id: "RETAIL", catId: 25, nameAr: "معدات تصوير", nameTr: "Ekipman", descAr: "كل ما يحتاجه المصور! كروت ذاكرة، بطاريات، وحقائب.", descTr: "Hafıza kartı, pil ve kamera aksesuarları.", image: "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit' },

  // --- 26. Montaj Hizmetleri (UPDATED) ---
  { 
      id: "SERV-TAB-MAIN", catId: 26, 
      nameAr: "تركيب لوحات إعلانية (الرئيسي)", nameTr: "Tabela Montaj Hizmetleri", 
      descAr: "ورشتنا جاهزة لتركيب كل أنواع الأرمات (أحرف بارزة، لايت بوكس، فلكس). منطلع رافعات (ونش) للأماكن العالية، ومنضمنلك تثبيت متين وتوصيلات كهرباء آمنة 100%.", 
      descTr: "Tabela Montajı, تركيب قارمة, صيانة أرمات, Reklam Montaj",
      image: "https://images.unsplash.com/photo-1541888946425-d81bb19240f5?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "حسب الطلب",
      variants: [
          { id: "SERV-TAB-STD", nameAr: "تركيب أرمة محل (ارتفاع عادي)", nameTr: "Tabela Montajı (Vinçsiz)", pricingMode: 'unit', descAr: "تركيب أرمة محل عادية (بدون رافعة). شامل البراغي والتوصيل الكهربائي القريب.", descTr: "Tabela Ustası, تركيب لوحة" },
          { id: "SERV-TAB-COMP", nameAr: "تركيب حروف وكومبوزيت", nameTr: "Kompozit ve Harf Montajı", pricingMode: 'area', descAr: "تركيب أرمة حروف أو واجهة كومبوزيت.", descTr: "Cephe Kaplama, واجهات محلات" }
      ]
  },
  { 
      id: "SERV-FOL-MAIN", catId: 26, 
      nameAr: "تركيب وتلصيق فينيل (الرئيسي)", nameTr: "Folyo ve Sticker Uygulama", 
      descAr: "لصق فينيل وفيميه عالمسطرة! فنيين محترفين بيطبقوا الفينيل عواجهات المحلات والقزاز بدون ولا فقاعة هواء.", 
      descTr: "Folyo Uygulama, Folyo Kaplama, لصق فيميه, تركيب ستيكر",
      image: "https://images.unsplash.com/photo-1504913659239-6abc776ec036?auto=format&fit=crop&w=600&q=80", pricingMode: 'area', note: "حسب الطلب",
      variants: [
          { id: "SERV-FOL-M2", nameAr: "تطبيق فينيل عالزجاج (بالمتر)", nameTr: "Cam Giydirme İşçiliği (m²)", pricingMode: 'area', descAr: "أجرة تفريغ ولصق الفينيل عالمتر (للمساحات فوق 10 متر).", descTr: "One Way Vision Montaj, لصق واجهات" }
      ]
  },
  { 
      id: "SERV-WALL", catId: 26, 
      nameAr: "تركيب ورق جدران (بالمتر)", nameTr: "Duvar Kağıdı Uygulama", 
      descAr: "تركيب ورق جدران بدقة عالية. منضمنلك الرسمة تركب ع الرسمة بالميليمتر، والزوايا تكون \"موس\".", 
      descTr: "Duvar Kağıdı Ustası, Duvar Kağıdı, تركيب ورق جدران, معلم ورق",
      image: "https://images.unsplash.com/photo-1620619767323-b95a89183081?auto=format&fit=crop&w=600&q=80", pricingMode: 'area', note: "غراء مشمول"
  },
  { 
      id: "SERV-CAR-PART", catId: 26, 
      nameAr: "لصق ستيكر سيارات (جزئي)", nameTr: "Araç Sticker Uygulama", 
      descAr: "تركيب إعلانات وستيكرات عالسيارات بمهارة. منستخدم فينيل خاص ما بيترك أثر ولا بينزع بوية السيارة.", 
      descTr: "Araç Giydirme Montaj, Araç Yazı, سيارة إعلان, Sticker Uygulama",
      image: "https://images.unsplash.com/photo-1617788138017-80ad40651399?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "حسب السيارة"
  },
  { 
      id: "SERV-MAINT", catId: 26, 
      nameAr: "صيانة أرمات (كشفية وإصلاح)", nameTr: "Tabela Bakım ve Servis", 
      descAr: "صيانة وتجديد الأرمات القديمة. تغيير ترانسات، ليد، أو واجهات فلكس. منرجعلك الأرمة وكأنها جديدة.", 
      descTr: "Tabela Tamiri, Tabela Tamir, صيانة لوحات, تغيير ليد",
      image: "https://images.unsplash.com/photo-1581092921461-eab62e97a782?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "قطع الغيار منفصلة"
  },
  { 
      id: "SERV-DEC-M2", catId: 26, 
      nameAr: "تركيب بديل رخام/خشب (بالمتر)", nameTr: "Duvar Paneli Montajı (m²)", 
      descAr: "أجرة التركيب للمتر المربع (للواجهات الكبيرة). شامل السيليكون والمواد اللاصقة.", 
      descTr: "Panel Montaj Ustası, Dekorasyon Montaj, تركيب ديكور",
      image: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=600&q=80", pricingMode: 'area', note: "سيليكون مشمول"
  },
  { 
      id: "SERV-DEC-TV", catId: 26, 
      nameAr: "تركيب خلفية تلفزيون (مقطوعية)", nameTr: "TV Ünitesi Uygulama (Paket)", 
      descAr: "أجرة تركيب واجهة تلفزيون قياسية (مثلاً 3 متر عرض)، شاملة تركيب الألواح، الإضاءة المخفية، والكهرباء.", 
      descTr: "TV Arkası Dekor, خلفية شاشة, بديل رخام",
      image: "https://images.unsplash.com/photo-1595428774223-ef52624120d2?auto=format&fit=crop&w=600&q=80", pricingMode: 'unit', note: "أجرة يد فقط"
  },

  // --- 27. الخدمات البرمجية والحلول الرقمية (Yazılım ve Dijital Hizmetler) ---
  {
      id: "DIG-QR-MENU",
      sku: "DIG-QR-MENU",
      parentSku: "DIG-QR-P",
      catId: 27,
      subCatName: "أنظمة المطاعم",
      nameAr: "نظام المينو الإلكتروني الذكي (QR Menu)",
      nameTr: "Dijital QR Menü Sistemi",
      descAr: "المينو الإلكتروني الرقمي للمطاعم والكافيهات لتسهيل الطلبات عبر باركود QR. سرعة فائقة، لوحة تحكم عربية/تركية، ودعم QR code.",
      descTr: "Restoran ve kafeler için QR kodlu dijital menü sistemi. Hızlı sipariş, Türkçe/Arapça kontrol paneli ve anında güncelleme.",
      image: "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=800&q=80",
      pricingMode: 'unit',
      price: 5000,
      ebat: "اشتراك سنوي",
      unitNote: "ترخيص سنة واحدة",
      material: "نظام برمجي SaaS",
      prepTime: "24 ساعة",
      weightKg: 0,
      seoTitle: "Dijital QR Menü Fiyatları | قائمة طعام رقمية",
      keywords: "qr menü, مينو مطاعم, باركود مطعم, منيو إلكتروني",
      supplier: "تطوير داخلي",
      internalNotes: "خدمة برمجية رقمية - خدمة رقمية لا تحسب شحن",
      freeShipping: false,
      productType: 'منتج'
  },
  {
      id: "DIG-STORE-SM",
      sku: "DIG-STORE-SM",
      parentSku: "DIG-STORE-P",
      catId: 27,
      subCatName: "المتاجر الإلكترونية",
      nameAr: "متجر إلكتروني متكامل للأعمال الصغيرة",
      nameTr: "Küçük İşletmeler İçin E-Ticaret Sitesi",
      descAr: "انطلق بمتجرك الإلكتروني الخاص بتكلفة اقتصادية ولوحة تحكم عربية وسهلة. لوحة تحكم سهلة، بوابات دفع تركية، وربط شحن.",
      descTr: "Küçük işletmeler için ekonomik ve profesyonel e-ticaret sitesi. Kolay yönetim paneli, online ödeme ve kargo entegrasyonu.",
      image: "https://images.unsplash.com/photo-1556742049-0a67e5572293?auto=format&fit=crop&w=800&q=80",
      pricingMode: 'unit',
      price: 5000,
      ebat: "باقة متكاملة",
      unitNote: "تجهيز وتسليم مرة واحدة",
      material: "منصة ووردبريس/سلة",
      prepTime: "3-5 أيام عمل",
      weightKg: 0,
      seoTitle: "E-Ticaret Sitesi Kurulumu | إنشاء متجر إلكتروني",
      keywords: "e-ticaret, متجر إلكتروني, إنشاء متجر, بيع أونلاين",
      supplier: "تطوير داخلي",
      internalNotes: "خدمة برمجية رقمية - تسليم الموقع مع التدريب",
      freeShipping: false,
      productType: 'منتج'
  },
  {
      id: "DIG-SOC-PLAT",
      sku: "DIG-SOC-PLAT",
      parentSku: "DIG-SOC-P",
      catId: 27,
      subCatName: "البرمجيات والأنظمة",
      nameAr: "منصة إدارة ونشر مواقع التواصل الاجتماعي",
      nameTr: "Sosyal Medya Yönetim Platformu",
      descAr: "أدر حساباتك على وسائل التواصل الاجتماعي وخطط منشوراتك من مكان واحد. جدولة منشورات، تحليلات، ودعم منصات متعددة.",
      descTr: "Tüm sosyal medya hesaplarınızı tek bir panelden yönetin, gönderilerinizi planlayın ve detaylı analizleri görün.",
      image: "https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?auto=format&fit=crop&w=800&q=80",
      pricingMode: 'unit',
      price: 5000,
      ebat: "حسب الباقة",
      unitNote: "اشتراك شهري/سنوي",
      material: "برمجية سحابية",
      prepTime: "تسليم فوري",
      weightKg: 0,
      seoTitle: "Sosyal Medya Yönetimi | منصة التواصل الاجتماعي",
      keywords: "sosyal medya, إدارة تواصل, جدولة منشورات, سوشيال ميديا",
      supplier: "تطوير داخلي",
      internalNotes: "خدمة برمجية رقمية - اشتراك سحابي بدون تثبيت",
      freeShipping: false,
      productType: 'متغير'
  },
  {
      id: "DIG-WEB-CORP",
      sku: "DIG-WEB-CORP",
      parentSku: "DIG-WEB-P",
      catId: 27,
      subCatName: "البرمجيات والأنظمة",
      nameAr: "موقع تعريفي خاص بشركتك (Corporate Website)",
      nameTr: "Kurumsal Tanıtım Web Sitesi",
      descAr: "موقع تعريفي احترافي يعرض خدمات شركتك وهويتك التجارية بشكل ممتاز. تصميم متجاوب، دعم لغات متعددة، ونموذج اتصل بنا.",
      descTr: "Şirketinizi ve kurumsal kimliğinizi en iyi şekilde tanıtan profesyonel web sitesi. Mobil uyumlu, çoklu dil ve iletişim formu.",
      image: "https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=800&q=80",
      pricingMode: 'unit',
      price: 500,
      ebat: "باقة تعريفي",
      unitNote: "تجهيز وتسليم مرة واحدة",
      material: "منصة ويب",
      prepTime: "3-5 أيام عمل",
      weightKg: 0,
      seoTitle: "Kurumsal Web Sitesi | موقع تعريفي للشركات",
      keywords: "kurumsal web sitesi, موقع تعريفي, تصميم موقع, موقع شركة",
      supplier: "تطوير داخلي",
      internalNotes: "خدمة برمجية رقمية - تسليم الموقع وتدريب الإدارة",
      freeShipping: false,
      productType: 'منتج'
  },
  {
      id: "DIG-BOOK-SYS",
      sku: "DIG-BOOK-SYS",
      parentSku: "DIG-BOOK-P",
      catId: 27,
      subCatName: "البرمجيات والأنظمة",
      nameAr: "نظام وموقع حجز إلكتروني للمهن والخدمات",
      nameTr: "Online Randevu ve Rezervasyon Sistemi",
      descAr: "موقع حجز أونلاين للأطباء، المحامين، الصالونات، وأصحاب المهن الحرة. تقويم حجز، تنبيهات واتساب، ودفع إلكتروني.",
      descTr: "Doktorlar, kuaförler, avukatlar ve hizmet sektörü için online randevu ve rezervasyon sistemi. WhatsApp bildirimleri ve online ödeme.",
      image: "https://images.unsplash.com/photo-1506784983877-45594efa4cbe?auto=format&fit=crop&w=800&q=80",
      pricingMode: 'unit',
      price: 5000,
      ebat: "باقة سنوية",
      unitNote: "ترخيص سنة واحدة",
      material: "نظام حجز ذكي",
      prepTime: "2-3 أيام عمل",
      weightKg: 0,
      seoTitle: "Online Randevu Sistemi | موقع حجز إلكتروني",
      keywords: "randevu sistemi, موقع حجز, نظام مواعيد, حجز عيادة",
      supplier: "تطوير داخلي",
      internalNotes: "خدمة برمجية رقمية - ربط مع تقويم جوجل والواتساب",
      freeShipping: false,
      productType: 'منتج'
  },
  {
      id: "DIG-DOM-NAME",
      sku: "DIG-DOM-NAME",
      parentSku: "DIG-DOM-P",
      catId: 27,
      subCatName: "الهوية والدومينات",
      nameAr: "خدمة حجز النطاق والتسمية (دومينك باسمك)",
      nameTr: "Marka Alan Adı (Domain) Hizmeti",
      descAr: "احصل على اسم نطاق احترافي وسهل الحفظ لعلامتك التجارية في تركيا. اختيار اسم تسويقي جذاب، حجز رسمي، وربط سيرفر.",
      descTr: "Markanız için profesyonel ve akılda kalıcı alan adı tescili. .com / .net uzantılı resmi tescil ve DNS yönlendirme.",
      image: "https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=800&q=80",
      pricingMode: 'unit',
      price: 5000,
      ebat: "نطاق .com / .net",
      unitNote: "حجز لمدة سنة",
      material: "نطاق عالمي رسمي",
      prepTime: "2-4 ساعات",
      weightKg: 0,
      seoTitle: "Alan Adı Hizmeti | حجز دومين باسمك",
      keywords: "domain, alan adı, حجز دومين, اسم تجاري, نطاق موقع",
      supplier: "شركات الدومينات العالمية",
      internalNotes: "خدمة برمجية رقمية - حجز النطاق باسم الزبون",
      freeShipping: false,
      productType: 'منتج'
  }
];
*/

export const INITIAL_STATIC_PRODUCTS: ReadonlyArray<Product> = [
  {
    id: "O-SEK",
    sku: "O-SEK / SVKBLK",
    catId: 9,
    subCatName: "المطبوعات الورقية والشركات > بطاقات العمل والكروت > كروت فيزيت سميكة 700gr و VIP",
    productType: "single",
    nameAr: "كرت فيزيت القوة والصلابة السميك 700gr Bristol كتابة بارزة نافر وقص بيضاوي ومات وجهين (1000 كرت)",
    nameTr: "700gr Bristol Sıvama Çift Yön Mat Selefonlu Kabartma Laklı Oval Kesim Kartvizit (1000 Adet)",
    ebat: "8.2x5.2 cm",
    unitNote: "1000 Adet",
    material: "700gr Amerikan Bristol Sıvama",
    price: 1290,
    costPriceTRY: 610,
    supplierTurmatsanCostTRY: 650,
    supplierToramanCostTRY: 610,
    supplierSentezCostTRY: 775,
    prepTime: "7-10 İş Günü",
    productionDuration: "7-10 İş Günü",
    weightKg: "1.2",
    descAr: "بطاقة عمل فائقة الصلابة والمتانة بسماكة 700gr Bristol غير قابلة للطي مع قص بيضاوي وكتابة بارزة نافر ومات وجهين.",
    descTr: "700gr Bristol Sıvama Çift Yön Mat Selefonlu Kabartma Laklı Oval Kesim Kartvizit (1000 Adet)",
    seoTitle: "Kalın Sıvama Oval Kartvizit 700gr | كرت صلب سميك 700gr",
    keywords: "Sıvama Kartvizit, O-SEK Kartvizit, كرت سميك 700gr, كرت مقوى, Oval Sıvama",
    seoMetaDesc: "كروت فيزيت فائقة الصلابة 700gr Bristol مضادة للثني بزوايا بيضاوية ولمسات كتابة بارزة نافر فاخرة.",
    image: "https://images.unsplash.com/photo-1554224155-1696413565d3?auto=format&fit=crop&w=600&q=80",
    supplier: "Toraman / Turmatsan / Sentez",
    internalNotes: "كود O-SEK في تورامان (610₺) وتورماتسان (650₺) / كود SVKBLK في سنتيز (775₺)",
    printType: "مطبوعات تجارية",
    expandedDescAr: "البطاقة الأقوى حضوراً في يد العميل؛ كرتون سميك بوزن 700gr يمنح صلابة تامة تشبه البطاقات البنكية، مع زوايا بيضاوية وتغليف مات وكتابة بارزة نافر.",
    specifications: "كرتون سميك 700gr Amerikan Bristol Sıvama، مقاس 8.2x5.2 cm، طباعة ملونة وجهين (Çift Yön CMYK)، تغليف مات (Mat Selefon)، كتابة بارزة نافر (Kabartma Lak)، قص زوايا بيضاوي (Oval Kesim).",
    fileInstructions: "الملف بصيغة PDF بدقة 300 DPI، مع طبقة النافر المستقلة بأسود K100، وأبعاد 8.2x5.2 cm.",
    shippingInfo: "يستغرق التجهيز والإنتاج من 7 إلى 10 İş Günü، وتسليم محمي وزن 3 kg.",
    devNotes: "باقة 1000 قطعة ثابتة",
    marketingBadges: "سميك 700gr + نافر",
    pricingMode: "unit",
    note: "سميك 700gr + نافر"
  }
];

export let PRODUCTS_DB: Product[] = [...INITIAL_STATIC_PRODUCTS];


