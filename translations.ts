import { Category, Product, Lang } from './types';

export type LanguageType = Lang;

/**
 * Central Translations Dictionary for Alaa Reklam Platform
 * Complete Coverage for Arabic (ar), Turkish (tr), and English (en)
 */
export const TRANSLATIONS: any = {
  common: {
    appName: {
      ar: "شركة العلاء للدعاية والإعلان",
      tr: "Alaa Reklam & Dijital Baskı",
      en: "Alaa Reklam & Printing"
    },
    appShortName: {
      ar: "علاء ريكلام",
      tr: "Alaa Reklam",
      en: "Alaa Reklam"
    },
    appSubtitle: {
      ar: "طباعة تجارية ولوحات إعلانية مباشرة من المطبعة في مرسين",
      tr: "Mersin'den Doğrudan Ticari Baskı ve Tabela Üretimi",
      en: "Direct-from-Factory Commercial Printing & Signage in Mersin"
    },
    loading: {
      ar: "جاري التحميل...",
      tr: "Yükleniyor...",
      en: "Loading..."
    },
    save: {
      ar: "حفظ",
      tr: "Kaydet",
      en: "Save"
    },
    cancel: {
      ar: "إلغاء",
      tr: "İptal",
      en: "Cancel"
    },
    close: {
      ar: "إغلاق",
      tr: "Kapat",
      en: "Close"
    },
    delete: {
      ar: "حذف",
      tr: "Sil",
      en: "Delete"
    },
    back: {
      ar: "رجوع",
      tr: "Geri",
      en: "Back"
    },
    all: {
      ar: "الكل",
      tr: "Tümü",
      en: "All"
    },
    success: {
      ar: "نجاح",
      tr: "Başarılı",
      en: "Success"
    },
    error: {
      ar: "خطأ",
      tr: "Hata",
      en: "Error"
    },
    retry: {
      ar: "إعادة المحاولة",
      tr: "Tekrar Dene",
      en: "Retry"
    },
    viewAll: {
      ar: "عرض الكل",
      tr: "Tümünü Gör",
      en: "View All"
    },
    start: {
      ar: "تشغيل ➔",
      tr: "Başlat ➔",
      en: "Start ➔"
    },
    copied: {
      ar: "تم النسخ! ✓",
      tr: "Kopyalandı! ✓",
      en: "Copied! ✓"
    },
    copyLink: {
      ar: "نسخ الرابط",
      tr: "Linki Kopyala",
      en: "Copy Link"
    },
    share: {
      ar: "مشاركة",
      tr: "Paylaş",
      en: "Share"
    },
    shareVia: {
      ar: "مشاركة عبر",
      tr: "Şununla Paylaş",
      en: "Share via"
    },
    add_to_cart: {
      ar: "إضافة للسلة",
      tr: "Sepete Ekle",
      en: "Add to Cart"
    },
    welcome_msg: {
      ar: "مرحباً بك في شركة العلاء للدعاية والإعلان",
      tr: "Alaa Reklam & Dijital Baskı Merkezi'ne Hoş Geldiniz",
      en: "Welcome to Alaa Reklam & Printing"
    },
    cart_empty: {
      ar: "السلة فارغة",
      tr: "Sepetiniz boş",
      en: "Your cart is empty"
    },
    whatsappLiveSupport: {
      ar: "دعم واتساب المباشر",
      tr: "WhatsApp Canlı Destek",
      en: "WhatsApp Live Support"
    },
    helpSupport: {
      ar: "المساعدة والدعم الفني",
      tr: "Yardım & Destek",
      en: "Help & Support"
    },
    aboutUs: {
      ar: "من نحن",
      tr: "Hakkımızda",
      en: "About Us"
    },
    salesAdvisor: {
      ar: "مستشار المبيعات",
      tr: "Satış Danışmanı",
      en: "Sales Consultant"
    },
    cameraMeasure: {
      ar: "القياس بالكاميرا",
      tr: "Kamerayla Ölçüm",
      en: "Measure with Camera"
    }
  },

  nav: {
    home: {
      ar: "الرئيسية",
      tr: "Ana Sayfa",
      en: "Home"
    },
    shop: {
      ar: "المتجر",
      tr: "Mağaza",
      en: "Shop"
    },
    catalog: {
      ar: "المتجر والمطبوعات",
      tr: "Ürün Kataloğu",
      en: "Shop & Catalog"
    },
    portfolio: {
      ar: "معرض أعمالنا",
      tr: "Portfolyo",
      en: "Portfolio"
    },
    aboutUs: {
      ar: "من نحن",
      tr: "Hakkımızda",
      en: "About Us"
    },
    contactUs: {
      ar: "اتصل بنا",
      tr: "İletişim",
      en: "Contact Us"
    },
    faq: {
      ar: "الأسئلة الشائعة",
      tr: "Sıkça Sorulan Sorular",
      en: "FAQ"
    },
    faqAndHelp: {
      ar: "الأسئلة الشائعة والمساعدة",
      tr: "Sıkça Sorulan Sorular & Yardım",
      en: "FAQ & Help"
    },
    trackShipment: {
      ar: "تتبع الشحنات",
      tr: "Kargo Takip",
      en: "Track Shipments"
    },
    login: {
      ar: "تسجيل الدخول",
      tr: "Giriş Yap",
      en: "Log In"
    },
    logout: {
      ar: "تسجيل الخروج",
      tr: "Çıkış Yap",
      en: "Log Out"
    },
    myAccount: {
      ar: "حسابي الشخصي",
      tr: "Hesabım",
      en: "My Account"
    },
    adminPanel: {
      ar: "لوحة التحكم والإدارة",
      tr: "Yönetim Paneli (Admin)",
      en: "Admin Dashboard"
    },
    adminPanelShort: {
      ar: "لوحة المدير",
      tr: "Yönetim Paneli",
      en: "Admin Panel"
    },
    cart: {
      ar: "سلة مشترياتي",
      tr: "Sepetim",
      en: "My Cart"
    },
    favorites: {
      ar: "المنتجات المفضلة",
      tr: "Favorilerim",
      en: "Favorite Products"
    },
    notifications: {
      ar: "الإشعارات",
      tr: "Bildirimler",
      en: "Notifications"
    },
    searchPlaceholder: {
      ar: "ابحث عن منتج، قسم أو خدمة إعلانية...",
      tr: "Ürün, kategori veya reklam hizmeti ara...",
      en: "Search products, categories or printing services..."
    },
    quickSearch: {
      ar: "البحث السريع",
      tr: "Hızlı Ara",
      en: "Quick Search"
    },
    imageSearch: {
      ar: "البحث بالصورة",
      tr: "Görsel Arama",
      en: "Image Search"
    },
    cameraMeasure: {
      ar: "القياس الذكي بالكاميرا 📏",
      tr: "Kamerayla Akıllı Ölçüm 📏",
      en: "Smart Camera Measure 📏"
    },
    salesAdvisor: {
      ar: "الأستاذ علاء (مستشار المبيعات)",
      tr: "Alâ Satış Danışmanı",
      en: "Alaa Sales Advisor"
    },
    liveBadge: {
      ar: "مباشر",
      tr: "Canlı",
      en: "Live"
    },
    directFactoryBadge: {
      ar: "أسعار المصنع المباشرة",
      tr: "Doğrudan Fabrika Fiyatları",
      en: "Direct Factory Prices"
    },
    freeShippingTurkey: {
      ar: "شحن لكافة الولايات التركية",
      tr: "Tüm Türkiye'ye Hızlı Kargo",
      en: "Fast Shipping All Over Turkey"
    },
    allCategoriesDropdown: {
      ar: "جميع تصنيفات المطبوعات واللوحات ⊞",
      tr: "Tüm Ürün Sektörleri & Kategoriler ⊞",
      en: "All Signage & Print Categories ⊞"
    },
    allCategoriesCatalog: {
      ar: "جميع الأقسام والكتالوج الشامل",
      tr: "Tüm Kategoriler & Kapsamlı Katalog",
      en: "All Categories & Catalog"
    },
    exploreAllCategories: {
      ar: "تصفح جميع الأقسام والخدمات بالكامل ➔",
      tr: "Tüm Kategorileri İncele ➔",
      en: "Explore All Categories ➔"
    },
    viewEntireCategory: {
      ar: "عرض القسم بالكامل ➔",
      tr: "Kategorinin Tamamını Gör ➔",
      en: "View Entire Category ➔"
    },
    suggestedCategories: {
      ar: "الأقسام المقترحة",
      tr: "Önerilen Kategoriler",
      en: "Suggested Categories"
    },
    matchingProducts: {
      ar: "المنتجات المطابقة",
      tr: "Eşleşen Ürünler",
      en: "Matching Products"
    },
    runSalesAssistant: {
      ar: "تشغيل مستشار المبيعات لمطابقة المطبوعات ✨",
      tr: "Satış Danışmanı İle Arama ✨",
      en: "Run Smart Sales Consultant ✨"
    },
    select: {
      ar: "تحديد",
      tr: "Seç",
      en: "Select"
    },
    add: {
      ar: "إضافة",
      tr: "Ekle",
      en: "Add"
    },
    usdLive: {
      ar: "دولار حي",
      tr: "Canlı Dolar",
      en: "Live USD"
    },
    eurLive: {
      ar: "يورو حي",
      tr: "Canlı Euro",
      en: "Live EUR"
    },
    ratesLive: {
      ar: "أسعار صرف حية من البنك المركزي",
      tr: "Merkez Bankası Canlı Kurları",
      en: "Live Central Bank Exchange Rates"
    },
    ratesStatic: {
      ar: "أسعار صرف مرجعية مستقرة",
      tr: "Sabit Referans Kurlar",
      en: "Stable Reference Rates"
    }
  },

  hero: {
    topBadge: {
      ar: "عروض الموسم 🔥",
      tr: "SEZON FIRSATI 🔥",
      en: "SEASONAL OFFER 🔥"
    },
    topAnnouncement: {
      ar: "أسعار المطبعة المباشرة للشركات والمتاجر مع شحن سريع لجميع الولايات التركية",
      tr: "İşletmelere Doğrudan Atölye Fiyatları ve 81 İle Hızlı Kargo",
      en: "Direct workshop pricing for businesses with fast delivery across Turkey"
    },
    topLinkText: {
      ar: "تصفح المنتجات ➔",
      tr: "Keşfet & Satın Al ➔",
      en: "Explore Products ➔"
    },
    countdownBadge: {
      ar: "شحن سريع لجميع الولايات 🚚",
      tr: "TÜM TÜRKİYE'YE HIZLI KARGO 🚚",
      en: "FAST NATIONWIDE SHIPPING 🚚"
    },
    tagline: {
      ar: "إنتاج مباشر من المطبعة منذ 1997",
      tr: "1997'den Beri Doğrudan Atölyeden Üretim",
      en: "Direct In-House Print Production Since 1997"
    },
    titleMain: {
      ar: "شريكك الموثوق في عالم",
      tr: "Güvenilir Ortağınız",
      en: "Your Trusted Partner in"
    },
    titleGradient: {
      ar: "الطباعة الرقمية واللوحات",
      tr: "Dijital Baskı ve Reklam",
      en: "Digital Printing & Signage"
    },
    subtitle: {
      ar: "نطبع الكروت، البروشورات، علب التغليف، واللوحات الإعلانية داخل ورشتنا مباشرة — بسعر واضح وتسليم سريع لجميع الولايات التركية.",
      tr: "Kartvizit, broşür, ambalaj kutusu ve tabelalarınızı doğrudan kendi atölyemizde net fiyat ve hızlı teslimatla üretiyoruz.",
      en: "We print business cards, brochures, custom packaging, and signage in-house—with clear pricing and fast shipping across Turkey."
    },
    primaryBtn: {
      ar: "تصفح خدماتنا",
      tr: "Hizmetlerimizi İnceleyin",
      en: "Browse Our Services"
    },
    secondaryBtn: {
      ar: "اطلب تسعير خاص",
      tr: "Özel Fiyat Teklifi Al",
      en: "Request Custom Quote"
    },
    stat1Label: {
      ar: "عاماً من الخبرة",
      tr: "Yıllık Deneyim",
      en: "Years Experience"
    },
    stat2Label: {
      ar: "ضمان الجودة",
      tr: "Kalite Garantisi",
      en: "Quality Guarantee"
    },
    stat3Label: {
      ar: "دعم مستشار علاء",
      tr: "Canlı Destek",
      en: "24/7 Live Support"
    },
    feature1Title: {
      ar: "بروشورات وكتالوجات",
      tr: "Broşür & Katalog",
      en: "Brochures & Catalogs"
    },
    feature1Desc: {
      ar: "طباعة كوشيه فاخرة، فلايرات ومجلات تعريفية.",
      tr: "Kuşe kağıt, el ilanı ve kurumsal tanıtım katalogları.",
      en: "Premium coated paper, marketing flyers & catalogs."
    },
    feature2Title: {
      ar: "كروت فيزيت وبطاقات",
      tr: "Kartvizit Çeşitleri",
      en: "Business Cards"
    },
    feature2Desc: {
      ar: "سلفان مطفي، بصمة ذهبية ونافر، وسماكات متعددة.",
      tr: "Mat selefon, altın yaldız, lak kabartma ve lüks kağıtlar.",
      en: "Matte lamination, gold foil, spot UV & luxury cards."
    },
    feature3Title: {
      ar: "ستيكرات وملصقات",
      tr: "Etiket & Sticker",
      en: "Stickers & Labels"
    },
    feature3Desc: {
      ar: "فينيل مقاوم للماء، قص ليزري وقوالب مختلفة.",
      tr: "Suya dayanıklı vinil, özel lazer kesim etiketler.",
      en: "Waterproof vinyl, custom laser die-cut stickers."
    },
    feature4Title: {
      ar: "علب وتغليف منتجات",
      tr: "Ambalaj & Kutu",
      en: "Packaging & Boxes"
    },
    feature4Desc: {
      ar: "علب كرتون فاخرة، أكياس ورقية، وتغليف مخصص.",
      tr: "Lüks karton kutular, kraft çantalar ve özel ambalaj.",
      en: "Luxury cardboard boxes, kraft bags & custom packaging."
    }
  },

  footer: {
    brandDesc: {
      ar: "مطبعة ومصنع علاء ريكلام في مرسين — طباعة تجارية، لوحات مضيئة، وتغليف مخصص مع شحن لجميع الولايات التركية منذ 1997.",
      tr: "Mersin merkezli Alaa Reklam — 1997'den beri ticari matbaa, ışıklı tabela ve özel ambalaj üretimiyle tüm Türkiye'ye hizmet.",
      en: "Alaa Reklam in Mersin, Turkey — in-house commercial printing, illuminated signage, and custom packaging shipping nationwide since 1997."
    },
    quickLinks: {
      ar: "روابط سريعة",
      tr: "Hızlı Linkler",
      en: "Quick Links"
    },
    legalAndPolicies: {
      ar: "الشروط والسياسات القانونية",
      tr: "Yasal Şartlar ve Politikalar",
      en: "Legal & Policies"
    },
    contactUsTitle: {
      ar: "تواصل معنا",
      tr: "Bize Ulaşın",
      en: "Contact Us"
    },
    privacyPolicy: {
      ar: "سياسة الخصوصية",
      tr: "Gizlilik Politikası",
      en: "Privacy Policy"
    },
    termsOfUse: {
      ar: "شروط الاستخدام",
      tr: "Kullanım Koşulları",
      en: "Terms of Use"
    },
    distanceSalesContract: {
      ar: "عقد البيع عن بعد",
      tr: "Mesafeli Satış Sözleşmesi",
      en: "Distance Sales Contract"
    },
    preliminaryInfoForm: {
      ar: "نموذج المعلومات الأولية",
      tr: "Ön Bilgilendirme Formu",
      en: "Preliminary Info Form"
    },
    returnsAndWarranty: {
      ar: "سياسة الإرجاع والضمان",
      tr: "İade ve İptal Şartları",
      en: "Returns & Warranty"
    },
    dataProtection: {
      ar: "حماية البيانات (KVKK)",
      tr: "KVKK Aydınlatma Metni",
      en: "Data Protection (KVKK)"
    },
    callDirectly: {
      ar: "الاتصال المباشر",
      tr: "Telefon",
      en: "Call Directly"
    },
    copyright: {
      ar: "© 2026 - 2027 جميع الحقوق محفوظة لشركة العلاء للدعاية والإعلان (Alaa Reklam).",
      tr: "© 2026 - 2027 Alaa Reklam & Matbaa Şirketi. Tüm Hakları Saklıdır.",
      en: "© 2026 - 2027 Alaa Reklam & Printing Co. All Rights Reserved."
    }
  },

  cart: {
    title: {
      ar: "سلة المشتريات",
      tr: "Sepetim",
      en: "My Cart"
    },
    empty: {
      ar: "السلة فارغة",
      tr: "Sepetiniz boş",
      en: "Your cart is empty"
    },
    browseProducts: {
      ar: "تصفح المنتجات 🔍",
      tr: "Ürünlere Göz At 🔍",
      en: "Browse Products 🔍"
    },
    subtotal: {
      ar: "المجموع بدون ضريبة:",
      tr: "KDV Hariç Tutar:",
      en: "Subtotal excl. VAT:"
    },
    vat: {
      ar: "ضريبة القيمة المضافة (20% KDV):",
      tr: "Katma Değer Vergisi (%20 KDV):",
      en: "VAT (20% KDV):"
    },
    total: {
      ar: "الإجمالي شامل الضريبة:",
      tr: "KDV Dahil Toplam:",
      en: "Total incl. VAT:"
    },
    proceedCheckout: {
      ar: "تأكيد عربة التسوق 🛒",
      tr: "Sepeti Onayla 🛒",
      en: "Proceed to Checkout 🛒"
    },
    clearCart: {
      ar: "إفراغ السلة",
      tr: "Sepeti Temizle",
      en: "Clear Cart"
    },
    confirmDeleteTitle: {
      ar: "تأكيد الحذف من السلة",
      tr: "Sepetten Çıkarma Onayı",
      en: "Confirm Item Removal"
    },
    confirmDeleteMsg: {
      ar: "هل أنت متأكد من رغبتك في حذف هذا المنتج من سلة المشتريات؟ لا يمكن التراجع عن هذا الإجراء.",
      tr: "Bu ürünü sepetinizden kaldırmak istediğinize emin misiniz?",
      en: "Are you sure you want to remove this item from your shopping cart?"
    },
    yesDelete: {
      ar: "نعم، حذف",
      tr: "Evet, Kaldır",
      en: "Yes, Delete"
    },
    cancelDelete: {
      ar: "تراجع",
      tr: "Vazgeç",
      en: "Cancel"
    }
  },

  productDetail: {
    freeShipping: {
      ar: "شحن مجاني",
      tr: "Kargo Bedava",
      en: "Free Shipping"
    },
    shoppingCredit: {
      ar: "قرض التسوق",
      tr: "Alışveriş Kredisi",
      en: "Shopping Credit"
    },
    zoomImage: {
      ar: "تكبير الصورة",
      tr: "Resmi Büyüt",
      en: "Zoom Image"
    },
    printOnDemand: {
      ar: "🖨️ طباعة حسب الطلب (الطلبيات والكميات مفتوحة)",
      tr: "🖨️ Siparişe Özel Baskı (Siparişler Açık)",
      en: "🖨️ Print on Demand (Open Quantities)"
    },
    leadTime: {
      ar: "مدة التجهيز:",
      tr: "Hazırlık:",
      en: "Lead Time:"
    },
    addToFavorites: {
      ar: "إضافة للمفضلة",
      tr: "Favorilere Ekle",
      en: "Add to Favorites"
    },
    shareProduct: {
      ar: "مشاركة المنتج",
      tr: "Ürünü Paylaş",
      en: "Share Product"
    },
    orderedThisMonth: {
      ar: "تم طلب 300+ قطعة هذا الشهر",
      tr: "Bu ay 300+ adet sipariş verildi",
      en: "300+ ordered this month"
    },
    designOptionsHeader: {
      ar: "خيارات ملف التصميم والطباعة",
      tr: "Tasarım Dosyası ve Baskı Seçeneği",
      en: "Design File & Print Options"
    },
    directPrint: {
      ar: "طباعة مباشرة (+0 ₺)",
      tr: "Doğrudan Baskı (+0 ₺)",
      en: "Direct Print (+0 ₺)"
    },
    designService: {
      ar: "خدمة تصميم",
      tr: "Tasarım Hizmeti",
      en: "Design Service"
    },
    haveReadyDesign: {
      ar: "عندي تصميم جاهز",
      tr: "Hazır Tasarımım Var",
      en: "I have ready design"
    },
    printOnly: {
      ar: "طباعة فقط (+0 ₺)",
      tr: "Sadece Baskı (+0 ₺)",
      en: "Print Only (+0 ₺)"
    },
    needDesignService: {
      ar: "أحتاج خدمة تصميم",
      tr: "Tasarım Hizmeti İstiyorum",
      en: "I need design service"
    },
    proDesign: {
      ar: "تصميم احترافي",
      tr: "Özel Tasarım",
      en: "Custom Design"
    },
    uploadingFile: {
      ar: "جاري رفع ملف التصميم للتخزين السحابي...",
      tr: "Dosya yükleniyor...",
      en: "Uploading design file..."
    },
    uploadDesignPrompt: {
      ar: "🎨 ارفع ملف التصميم الخاص بك",
      tr: "🎨 Tasarım Dosyanızı Yükleyin",
      en: "🎨 Upload Your Design File"
    },
    fileSelected: {
      ar: "تم اختيار الملف بنجاح ✓ اضغط للتغيير",
      tr: "Dosya seçildi ✓ Değiştirmek için tıklayın",
      en: "File selected ✓ Click to change"
    },
    supportedFormats: {
      ar: "اضغط لاختيار ملف من جهازك (AI, CDR, PDF, SVG, JPG, PNG, WebP)",
      tr: "Dosya seçmek için tıklayın (AI, CDR, PDF, SVG, JPG, PNG, WebP)",
      en: "Click to choose file (AI, CDR, PDF, SVG, JPG, PNG, WebP)"
    },
    proDesignWelcome: {
      ar: "أرسل تفاصيل التصميم المطلوب وسيجهز مصممونا البروفا ويرسلونها لك للمراجعة قبل الطباعة.",
      tr: "İstediğiniz detayları yazın; tasarımcılarımız baskı öncesi onayınız için provayı hazırlasın.",
      en: "Share your design details and our designers will prepare a print-ready proof for your approval before production."
    },
    designNotesLabel: {
      ar: "وصف وتفاصيل التصميم المطلوب:",
      tr: "İstenen Tasarımın Açıklaması:",
      en: "Design description and details:"
    },
    designNotesPlaceholder: {
      ar: "مثال: اكتب اسم المحل \"مطعم العلاء\"، ألوان فضية، شعار همبرغر...",
      tr: "Tasarımda yazılacak metinler ve renkler...",
      en: "e.g. business name, preferred colors, logo style..."
    },
    shopPhotoPrompt: {
      ar: "ارفع صوراً للمحل أو نماذج سابقة تعجبك (اختياري):",
      tr: "Mağaza Fotoğrafı veya Örnek Görseller (Opsiyonel):",
      en: "Upload storefront photos or reference images (Optional):"
    },
    shopPhotoUploading: {
      ar: "جاري رفع صورة المحل...",
      tr: "Fotoğraf yükleniyor...",
      en: "Uploading photo..."
    },
    shopPhotoUploadBtn: {
      ar: "📷 اضغط لإرفاق صورة الواجهة/المحل",
      tr: "📷 Mağaza Görseli Yükle",
      en: "📷 Upload Storefront / Sample Photo"
    },
    smartCalcTitle: {
      ar: "حاسبة المواصفات والمقاسات الذكية للتسعير المباشر",
      tr: "Doğrudan Fiyatlandırma İçin Akıllı Ölçü Hesaplayıcı",
      en: "Smart Dimensions & Pricing Calculator"
    },
    dimensionsTitle: {
      ar: "الأبعاد والقياسات (بالسنتيمتر - cm)",
      tr: "Ölçüler ve Boyutlar (cm)",
      en: "Dimensions & Measurements (cm)"
    },
    widthLabel: {
      ar: "العرض (W) - سم",
      tr: "En (W) - cm",
      en: "Width (W) - cm"
    },
    heightLabel: {
      ar: "الارتفاع (H) - سم",
      tr: "Boy (H) - cm",
      en: "Height (H) - cm"
    },
    specsOptions: {
      ar: "المواصفات والخيارات المتاحة:",
      tr: "Seçenekler:",
      en: "Available Options & Specs:"
    },
    quantityLabel: {
      ar: "الكمية المطلوبة",
      tr: "Adet",
      en: "Quantity"
    },
    basePrintPrice: {
      ar: "سعر الطباعة الأساسي:",
      tr: "Baskı Tutarı:",
      en: "Base Print Price:"
    },
    proDesignFeeLabel: {
      ar: "خدمة التصميم الاحترافي:",
      tr: "Tasarım Hizmet Bedeli:",
      en: "Design Service Fee:"
    },
    totalFinalPrice: {
      ar: "السعر الإجمالي النهائي:",
      tr: "Toplam Tutar:",
      en: "Total Final Price:"
    },
    orderNotesLabel: {
      ar: "ملاحظات إضافية على الطلب (اختياري)",
      tr: "Ek Notlar (Opsiyonel)",
      en: "Additional Order Notes (Optional)"
    },
    orderNotesPlaceholder: {
      ar: "اكتب أي تفاصيل أخرى أو تعليمات خاصة هنا...",
      tr: "Detayları buraya yazın...",
      en: "Write any additional instructions or special notes here..."
    },
    productDescHeader: {
      ar: "تفاصيل المنتج ووصفه:",
      tr: "Ürün Açıklaması & Detayları:",
      en: "Product Description & Details:"
    },
    avgRatingLabel: {
      ar: "متوسط تقييم المنتج",
      tr: "Ürün Ortalama Puanı",
      en: "Average Product Rating"
    },
    historicalReviews: {
      ar: "تقييم تاريخي",
      tr: "Geçmiş Değerlendirme",
      en: "reviews"
    },
    reviewSuccessTitle: {
      ar: "تمت إضافة تقييمك بنجاح!",
      tr: "Değerlendirmeniz başarıyla eklendi!",
      en: "Review added successfully!"
    },
    reviewSuccessDesc: {
      ar: "شكراً لمشاركتك رأيك القيمة معنا.",
      tr: "Değerli görüşlerinizi paylaştığınız için teşekkür ederiz.",
      en: "Thank you for sharing your feedback with us."
    },
    writeAnotherReview: {
      ar: "كتابة تقييم آخر",
      tr: "Yeni bir değerlendirme yaz",
      en: "Write another review"
    },
    addReviewTitle: {
      ar: "أضف تقييمك الشخصي ورأيك",
      tr: "Kişisel Değerlendirmenizi Yazın",
      en: "Add your review & rating"
    },
    yourNamePlaceholder: {
      ar: "اسمك الكريم",
      tr: "Adınız",
      en: "Your Name"
    },
    submitReview: {
      ar: "نشر التقييم",
      tr: "Değerlendirmeyi Yayınla",
      en: "Submit Review"
    },
    reviewCommentPlaceholder: {
      ar: "اكتب رأيك عن جودة المنتج والخدمة هنا...",
      tr: "Ürün kalitesi ve hizmet hakkındaki görüşlerinizi buraya yazın...",
      en: "Write your review about product quality and service..."
    },
    customerReviewsTitle: {
      ar: "تعليقات وآراء الزبائن",
      tr: "Müşteri Yorumları",
      en: "Customer Reviews"
    },
    noReviewsYet: {
      ar: "لا توجد تعليقات بعد لهذا المنتج.",
      tr: "Bu ürün için henüz yorum yapılmamış.",
      en: "No reviews yet for this product."
    },
    addToCartBtn: {
      ar: "إضافة للسلة وإتمام الطلب",
      tr: "Sepete Ekle",
      en: "Add to Cart"
    }
  },

  widgets: {
    quickShortcuts: {
      ar: "اختصارات سريعة لأهم منتجاتنا",
      tr: "En Popüler Ürünlerimizin Hızlı Kısayolları",
      en: "Quick Shortcuts to Our Top Products"
    },
    safeShopping: {
      ar: "التسوق والدفع الآمن 100%",
      tr: "Güvenli Alışveriş ve Ödeme",
      en: "100% Safe Shopping & Payments"
    },
    trustCertificates: {
      ar: "شهادات الجودة والحماية والاعتماد",
      tr: "Güvenlik ve Kalite Sertifikaları",
      en: "Quality, Security & Trust Certificates"
    },
    bestsellersTitle: {
      ar: "الأكثر طلباً",
      tr: "En Çok Satanlar",
      en: "Bestsellers"
    },
    bestsellersDesc: {
      ar: "خدماتنا الإعلانية ومطبوعاتنا الأكثر طلباً ورواجاً في تركيا",
      tr: "Türkiye'de en çok tercih edilen reklam ve baskı çözümlerimiz",
      en: "Our most demanded printing and advertising services in Turkey"
    },
    viewAllProducts: {
      ar: "عرض كل المنتجات",
      tr: "Tüm Ürünleri Gör",
      en: "View All Products"
    }
  }
} as const;

/**
 * 41 Official Sub-Categories under the 7 Master Umbrellas Multilingual Dictionary
 */
export const CATEGORIES_DICTIONARY: Record<number, { ar: string; tr: string; en: string }> = {
  // المظلة 1: اللوحات الإعلانية والطباعة الكبرى (Tabela ve Dış Mekan)
  2: { ar: "آرمات خارجية", tr: "Dış Mekan Tabela ve Kutu Harf", en: "Outdoor Signage & 3D Box Letters" },
  8: { ar: "لوغو وديكور داخلي", tr: "İç Mekan Logo ve Dekorasyon", en: "Indoor 3D Logo & Office Decor" },
  28: { ar: "طباعة الفلكس والشوادر", tr: "Vinil ve Branda Baskı", en: "Flex Banner & Tarpaulin Printing" },
  44: { ar: "اللوحات العقارية", tr: "Emlak Tabela ve Afişleri", en: "Real Estate Signage & Property Boards" },
  3: { ar: "لواصق البلور والفينيل", tr: "Cam Folyo, Sticker ve Bas-Kes", en: "Window Graphics, Vinyl & Die-Cut Stickers" },
  4: { ar: "طباعة الألواح الصلبة (UV)", tr: "Dekota, Pleksi ve Sert Zemin UV Baskı", en: "Rigid Board UV Print (Forex, Acrylic, Composite, Magnet)" },
  7: { ar: "ورق الجدران والكانفاس والبوسترات", tr: "Billboard, Duvar Kağıdı ve Kanvas Tablo", en: "Billboards, Custom Wallpaper & Canvas Prints" },

  // المظلة 2: ستاندات العرض والرايات الإعلانية (Display ve Bayrak)
  5: { ar: "أعلام الريشة والشاطئ", tr: "Yelken ve Plaj Bayrağı (Olta Bayrak)", en: "Feather & Beach Sail Flags" },
  29: { ar: "أعلام المقام الرسمية", tr: "Makam Bayrağı ve Direği", en: "Official Executive Office Flags" },
  30: { ar: "أعلام الطاولات", tr: "Masa Bayrağı", en: "Custom Desk Flags" },
  31: { ar: "أعلام السواري والزينة والأقمشة", tr: "Gönder, Kırlangıç ve Kumaş Bayrak", en: "Flagpole, Swallowtail, Bunting & Fabric Printing" },
  6: { ar: "ستاندات الرول أب والمسرح", tr: "Roll-Up, X-Banner ve Örümcek Stand", en: "Roll-Up, X-Banner & Pop-Up Spider Backdrops" },
  32: { ar: "طاولات الترويج وستاندات العرض", tr: "Tanıtım Standı, Menü Panosu ve Broşürlük", en: "Promo Counters, Menu Stands & Brochure Holders" },
  33: { ar: "ستاندات الرصيف والدوبا والإطارات", tr: "Kaldırım Panosu, Reklam Dubası ve Çerçeveler", en: "Pavement A-Boards, Parking Bollards & Snap Frames" },
  34: { ar: "البالونات الهوائية والمجسمات", tr: "Şişme Reklam Balonu ve Maskot Ürünleri", en: "Inflatable Advertising Balloons & Air Dancers" },

  // المظلة 3: المطبوعات الورقية والشركات (Matbaa ve Kurumsal)
  9: { ar: "بطاقات العمل والكروت", tr: "Kartvizit Baskı", en: "Business Cards Printing" },
  35: { ar: "كروت تعليق الأبواب", tr: "Kapı Askı Kartı", en: "Door Hanger Cards" },
  12: { ar: "البروشورات والمنيو والكتالوجات", tr: "Broşür, Menü ve Katalog Baskı", en: "Brochures, Menus & Catalogs" },
  10: { ar: "مغناطيس البراد", tr: "Buzdolabı Magneti Baskı", en: "Fridge Magnets Printing" },
  11: { ar: "الملصقات والستيكرات الورقية", tr: "Kağıt ve Kuşe Etiket / Sticker Baskı", en: "Paper & Roll Labels / Stickers" },
  36: { ar: "الفولدرات وحافظات العقود", tr: "Cepli Sunum Dosyası ve Klasör", en: "Presentation Folders & Document Holders" },
  37: { ar: "أوراق المراسلات والترويسة", tr: "Antetli Kağıt Baskı", en: "Corporate Letterheads" },
  38: { ar: "الأظرف الرسمية", tr: "Kurumsal Diplomat ve Torba Zarf", en: "Official Corporate Envelopes" },
  39: { ar: "دفاتر الفواتير المكربنة", tr: "Otokopili Fatura, İrsaliye ve Makbuz", en: "NCR Carbonless Invoice & Receipt Books" },
  40: { ar: "مكعبات ودفاتر الملاحظات", tr: "Küp Bloknot ve Spiralli Defter", en: "Cube Notepads & Spiral Notebooks" },
  13: { ar: "الأختام والشهادات والتقاويم", tr: "Otomatik Kaşe, Sertifika ve Takvim", en: "Stamps, Certificates & Calendars" },
  16: { ar: "منتجات وخدمات السيارات", tr: "Araç Ürünleri, Plakalık ve Oto Kokusu", en: "Automotive Products, Plate Holders & Air Fresheners" },

  // المظلة 4: التغليف والعلب وحلول المطاعم (Ambalaj ve Kutu)
  41: { ar: "الأكياس والحقائب المطبوعة", tr: "Karton, Kraft ve Bez Çanta", en: "Paper, Kraft & Tote Shopping Bags" },
  14: { ar: "علب المنتجات وصناديق الشحن", tr: "Ürün, Kargo ve Gıda Kutuları", en: "Product, Shipping & Food Boxes" },
  42: { ar: "مستلزمات التغليف والقهوة", tr: "Mağaza Poşeti, Kahve Ambalajı ve Paketleme", en: "Store Bags, Coffee Pouches & Wrapping Supplies" },
  15: { ar: "مستلزمات المطاعم والكافيهات", tr: "Restoran ve Kafe Baskılı Ürünleri", en: "Restaurant & Cafe Branded Supplies (HoReCa)" },

  // المظلة 5: الهدايا الدعائية والملابس والحراري (Promosyon ve Tekstil)
  18: { ar: "هدايا ترويجية ومكتبية", tr: "Kurumsal ve Ofis Promosyon Ürünleri", en: "Corporate & Office Promotional Gifts" },
  43: { ar: "دروع وجوائز", tr: "Plaket, Kristal ve Ödül Ürünleri", en: "Plaques, Crystal Awards & Trophies" },
  17: { ar: "زي العمل والملابس الموحدة", tr: "İş Elbisesi, Tişört ve Kurumsal Tekstil", en: "Workwear, Uniforms & Custom Apparel" },
  19: { ar: "الطباعة الحرارية والهدايا الشخصية", tr: "Süblimasyon ve Kişiye Özel Hediyelik Baskı", en: "Sublimation & Personalized Photo Gifts" },

  // المظلة 6: منتجات الليزر والمناسبات والإيبوكسي (Özel Tasarım ve El Sanatları)
  20: { ar: "منتجات الخشب والليزر", tr: "Ahşap ve Lazer Kesim Ürünleri", en: "Wood & Laser Cut Products" },
  21: { ar: "تجهيزات الأفراح والمناسبات", tr: "Söz, Nişan, Düğün ve Organizasyon Ürünleri", en: "Wedding, Engagement & Event Supplies" },
  22: { ar: "فنون الريزين والإيبوكسي", tr: "Epoksi ve Reçine Özel Tasarımlar", en: "Epoxy & Resin Art Designs" },

  // المظلة 7: الوكالة الرقمية والإنتاج والتطبيق (Dijital, Prodüksiyon & Montaj)
  27: { ar: "الخدمات البرمجية والمواقع", tr: "Web Tasarım ve Yazılım Hizmetleri", en: "Software, E-Commerce & Web Development" },
  23: { ar: "خدمات التصميم الغرافيكي", tr: "Grafik Tasarım ve Kurumsal Kimlik", en: "Graphic Design & Brand Identity" },
  1: { ar: "التسويق الرقمي وإدارة الحملات", tr: "Dijital Pazarlama, SEO ve Reklam Yönetimi", en: "Digital Marketing, SEO & Ad Campaigns" },
  24: { ar: "التصوير والإنتاج المرئي", tr: "Fotoğraf ve Video Prodüksiyon", en: "Photography & Video Production" },
  25: { ar: "التصوير والإنتاج المرئي", tr: "Fotoğraf ve Video Prodüksiyon", en: "Photography & Video Production" },
  26: { ar: "خدمات التركيب والتطبيق الميداني", tr: "Montaj, Uygulama ve Bakım Hizmetleri", en: "Field Installation & Maintenance Services" }
};

/**
 * 7 Official Master Umbrellas Multilingual Dictionary
 */
export const SECTORS_DICTIONARY = [
  { id: 2, umbrellaId: 1, icon: 'fa-sign-hanging', ar: 'اللوحات الإعلانية والطباعة الكبرى', tr: 'Tabela ve Dış Mekan', en: 'Signage & Large Format' },
  { id: 5, umbrellaId: 2, icon: 'fa-flag', ar: 'ستاندات العرض والرايات الإعلانية', tr: 'Display ve Bayrak', en: 'Display Stands & Flags' },
  { id: 9, umbrellaId: 3, icon: 'fa-id-card', ar: 'المطبوعات الورقية والشركات', tr: 'Matbaa ve Kurumsal', en: 'Paper & Corporate Printing' },
  { id: 14, umbrellaId: 4, icon: 'fa-box-open', ar: 'التغليف والعلب وحلول المطاعم', tr: 'Ambalaj ve Kutu', en: 'Packaging, Boxes & HoReCa' },
  { id: 18, umbrellaId: 5, icon: 'fa-gift', ar: 'الهدايا الدعائية والملابس والحراري', tr: 'Promosyon ve Tekstil', en: 'Promotional Gifts & Apparel' },
  { id: 20, umbrellaId: 6, icon: 'fa-tree', ar: 'منتجات الليزر والمناسبات والإيبوكسي', tr: 'Özel Tasarım ve El Sanatları', en: 'Laser, Events & Epoxy' },
  { id: 27, umbrellaId: 7, icon: 'fa-laptop-code', ar: 'الوكالة الرقمية والإنتاج والتطبيق', tr: 'Dijital, Prodüksiyon & Montaj', en: 'Digital Agency & Installation' }
];

/**
 * Common Product Overrides for English Catalog
 */
const PRODUCTS_EN_OVERRIDES: Record<string, { name: string; desc?: string }> = {
  "LOGO": {
    name: "Professional Logo & Corporate Identity Design",
    desc: "Complete corporate identity design with professional vector files (AI, CDR, PDF, SVG, PNG) ready for all print and signage media."
  },
  "KARTVIZIT": {
    name: "Luxury Matte Coated Business Cards",
    desc: "Standard 8.5x5.5 cm size with 350g thick cardboard, matte lamination on both sides with vibrant color guarantee."
  },
  "BANNER": {
    name: "Heavy-Duty Vinyl Banner (Flex)",
    desc: "440g high-durability vinyl banner with brass grommets every 50 cm, weather-proof for outdoor building advertising."
  },
  "FOIL": {
    name: "Glossy Waterproof Adhesive Vinyl",
    desc: "High-resolution digital UV printing on self-adhesive vinyl for shop windows, storefronts and flat surfaces."
  },
  "FLYER": {
    name: "A5 Full-Color Glossy Promotional Flyers",
    desc: "135g glossy paper with double-sided offset printing, sharp text and vibrant images for marketing campaigns."
  },
  "T-SHIRT": {
    name: "Custom Printed Cotton T-Shirt",
    desc: "100% premium Turkish cotton with long-lasting DTF textile print that withstands washing without fading."
  },
  "BOX-CARTON": {
    name: "Custom Printed Cardboard Product Packaging",
    desc: "Custom-sized product packaging box made from durable cardboard with gloss or matte finish."
  },
  "FLAG-SAIL": {
    name: "3-Meter Outdoor Sail Feather Flag",
    desc: "High-visibility beach flag with water-filled weighted base and durable flexible pole for store promotions."
  },
  "SIGN-ILLUMINATED": {
    name: "Illuminated 3D Acrylic Box Letter Sign",
    desc: "Waterproof aluminum/acrylic 3D channel letters with internal Samsung LED modules for bright store facade."
  },
  "MUG": {
    name: "Custom Sublimation Ceramic Mug",
    desc: "Premium white ceramic mug with vibrant photo and logo print, microwave and dishwasher safe."
  }
};

Object.assign(TRANSLATIONS, {
  checkout: {
    title: {
      ar: "إتمام المعاملة والتحاسب",
      tr: "Ödeme ve Sipariş Onayı",
      en: "Checkout & Order Confirmation"
    },
    payment: {
      success: {
        ar: "تمت عملية الدفع وتأكيد طلبكم بنجاح! يسعدنا بدء تنفيذ مطبوعاتكم بأعلى معايير الدقة والاحترافية.",
        tr: "Ödemeniz başarıyla alındı ve siparişiniz onaylandı! Baskı sürecine derhal başlanacaktır.",
        en: "Payment successful and your order has been confirmed! Printing production will begin immediately."
      },
      failed: {
        ar: "عذراً، تعذر إتمام عملية الدفع. يرجى مراجعة تفاصيل البطاقة المصرفية أو اختيار الدفع عبر التحويل البنكي المباشر.",
        tr: "Ödeme işlemi başarısız oldu. Lütfen kart bilgilerinizi kontrol edin veya Havale/EFT yöntemini seçin.",
        en: "Payment failed. Please check your card details or select Direct Bank Transfer."
      },
      processing: {
        ar: "جاري معالجة المعاملة المالية عبر البوابة الآمنة...",
        tr: "Ödeme güvenli ödeme altyapısı üzerinden işleniyor...",
        en: "Processing payment securely via payment gateway..."
      }
    },
    steps: {
      review: {
        ar: "1. مراجعة المنتجات والمواصفات",
        tr: "1. Ürün ve Özellik İnceleme",
        en: "1. Review Items & Specifications"
      },
      address: {
        ar: "2. عنوان التسليم والشحن التجاري",
        tr: "2. Teslimat ve Fatura Adresi",
        en: "2. Delivery & Invoicing Address"
      },
      payment: {
        ar: "3. طريقة الدفع وتأكيد الطلب",
        tr: "3. Ödeme Yöntemi ve Onay",
        en: "3. Payment Method & Confirmation"
      }
    },
    shippingMethod: {
      ar: "خيارات الشحن واللوجستيات",
      tr: "Kargo ve Lojistik Seçenekleri",
      en: "Shipping & Logistics Options"
    },
    expressShipping: {
      ar: "شحن سريع لكافة الولايات التركية عبر شركة العلاء اللوجستية",
      tr: "Alaa Logistics ile Tüm Türkiye'ye Hızlı Kargo",
      en: "Express Delivery to all Turkish provinces via Alaa Logistics"
    },
    bankTransfer: {
      title: {
        ar: "التحويل البنكي المباشر (Iban / Havale / EFT)",
        tr: "Banka Havalesi / EFT",
        en: "Direct Bank Transfer (Iban / Havale / EFT)"
      },
      instructions: {
        ar: "يرجى تحويل المبلغ الإجمالي إلى الحساب البنكي الرسمي أدناه وكتابة رقم الطلب في ملاحظات التحويل لسرعة الاعتماد والتنفيذ.",
        tr: "Lütfen toplam tutarı aşağıdaki resmi banka hesabımıza transfer edin ve açıklama kısmına sipariş numaranızı yazın.",
        en: "Please transfer the total amount to our official bank account below and include your order number in the transfer notes."
      }
    },
    orderSummary: {
      ar: "ملخص الطلب والفاتورة الضريبية",
      tr: "Sipariş Özeti ve Fatura",
      en: "Order Summary & Tax Invoice"
    }
  },

  auth: {
    login: {
      ar: "تسجيل الدخول إلى حسابك التجاري",
      tr: "Giriş Yap",
      en: "Sign In to Your Account"
    },
    register: {
      ar: "إنشاء حساب شركة أو عميل جديد",
      tr: "Yeni Hesap Oluştur",
      en: "Create New Account"
    },
    googleLogin: {
      ar: "تسجيل الدخول السريع عبر Google",
      tr: "Google ile Hızlı Giriş Yap",
      en: "Fast Sign In with Google"
    },
    forgotPassword: {
      ar: "نسيت كلمة المرور؟",
      tr: "Şifremi Unuttum?",
      en: "Forgot Password?"
    },
    emailLabel: {
      ar: "البريد الإلكتروني التجاري",
      tr: "E-posta Adresi",
      en: "Business Email"
    },
    passwordLabel: {
      ar: "كلمة المرور 🔒",
      tr: "Şifre 🔒",
      en: "Password 🔒"
    },
    fullNameLabel: {
      ar: "الاسم الكامل / اسم الشركة",
      tr: "Ad Soyad / Firma Adı",
      en: "Full Name / Company Name"
    },
    phoneLabel: {
      ar: "رقم الهاتف والتواصل",
      tr: "Telefon Numarası",
      en: "Phone Number"
    },
    loginSuccess: {
      ar: "أهلاً بك مجدداً! تم تسجيل الدخول إلى حسابك بنجاح.",
      tr: "Hoş geldiniz! Hesabınıza başarıyla giriş yapıldı.",
      en: "Welcome back! Signed in to your account successfully."
    },
    registerSuccess: {
      ar: "تهانينا! تم إنشاء حسابك التجاري وتسجيل الدخول بنجاح.",
      tr: "Tebrikler! Kurumsal hesabınız oluşturuldu ve giriş yapıldı.",
      en: "Congratulations! Account created and signed in successfully."
    },
    securityNotice: {
      ar: "🛡️ بياناتك ومعاملاتك محمية بأعلى مشفرات الأمان SSL وبنوك البيانات المعتمدة.",
      tr: "🛡️ Verileriniz ve işlemleriniz 256-bit SSL ve yüksek güvenlik standartları ile korunmaktadır.",
      en: "🛡️ Your data and transactions are protected with SSL encryption and enterprise security."
    }
  },

  admin: {
    dashboardTitle: {
      ar: "لوحة التحكم والإدارة التنفيذية - شركة العلاء",
      tr: "Yönetim Paneli & Yönetici Konsolu",
      en: "Executive Dashboard & Admin Panel"
    },
    ordersOverview: {
      ar: "إدارة وسجل الطلبات الحية",
      tr: "Sipariş Yönetimi ve Canlı Takip",
      en: "Live Orders Management & History"
    },
    financialPL: {
      ar: "التقارير المالية والأرباح والخسائر",
      tr: "Finansal Raporlar ve Kar/Zarar Tablosu",
      en: "Financial Reports & P&L Analysis"
    },
    inventoryManagement: {
      ar: "إدارة المنتجات والمخزون المباشر",
      tr: "Ürün ve Stok Yönetimi",
      en: "Products & Live Inventory Management"
    },
    customersManager: {
      ar: "قاعدة بيانات العملاء والشركات",
      tr: "Müşteri ve Kurumsal Kimlik Veritabanı",
      en: "Customers & Corporate Accounts Database"
    },
    systemLogs: {
      ar: "سجلات النظام والتدقيق الأمني (Audit Logs)",
      tr: "Sistem Logları ve Güvenlik Denetimi",
      en: "System Logs & Security Audit Logs"
    },
    updateStatus: {
      ar: "تحديث حالة الطلب والإنتاج",
      tr: "Sipariş ve Üretim Durumunu Güncelle",
      en: "Update Order & Production Status"
    }
  },

  notifications: {
    orderCreated: {
      ar: "تم استلام طلبكم الجديد رقم #{id} بنجاح وجاري مراجعة ملفات التصميم.",
      tr: "#{id} numaralı yeni siparişiniz alındı, tasarım dosyaları inceleniyor.",
      en: "Your new order #{id} has been received and design files are being reviewed."
    },
    orderShipped: {
      ar: "بشرى سارة! تم تجهيز طلبكم رقم #{id} وشحنه عبر شركة اللوجستيات. رمز التتبع: {tracking}",
      tr: "Müjde! #{id} numaralı siparişiniz kargoya verildi. Takip Kodu: {tracking}",
      en: "Great news! Your order #{id} has been shipped. Tracking Code: {tracking}"
    },
    orderDelivered: {
      ar: "تم تسليم الطلب رقم #{id} بنجاح. شكراً لاختياركم شركة العلاء للدعاية والإعلان!",
      tr: "#{id} numaralı siparişiniz teslim edildi. Alaa Reklam'ı tercih ettiğiniz için teşekkür ederiz!",
      en: "Order #{id} delivered successfully. Thank you for choosing Alaa Reklam!"
    },
    cartReminder: {
      ar: "تذكير: لديك منتجات مخصصة تنتظر إكمال الشراء في سلة التسوق!",
      tr: "Hatırlatma: Sepetinizde tamamlanmayı bekleyen siparişiniz var!",
      en: "Reminder: You have customized items waiting in your shopping cart!"
    }
  },

  emails: {
    orderConfirmSubject: {
      ar: "تأكيد الطلب والفاتورة الرسمية - شركة العلاء للدعاية والإعلان (طلب رقم #{id})",
      tr: "Sipariş Onayı ve Fatura - Alaa Reklam (Sipariş No: #{id})",
      en: "Order Confirmation & Invoice - Alaa Reklam (Order #{id})"
    },
    invoiceNotice: {
      ar: "مرفق مع هذا البريد الفاتورة الضريبية الرسمية لطلبك رقم #{id}.",
      tr: "#{id} numaralı siparişinize ait resmi fatura ekte yer almaktadır.",
      en: "Attached is the official tax invoice for your order #{id}."
    }
  },

  errors: {
    network: {
      ar: "تعذر الاتصال بالخادم. يرجى التحقق من اتصال الإنترنت وإعادة المحاولة.",
      tr: "Sunucuya bağlanılamadı. Lütfen internet bağlantınızı kontrol edip tekrar deneyin.",
      en: "Network error. Please check your internet connection and try again."
    },
    unauthorized: {
      ar: "عذراً، يتطلب الوصول إلى هذه الصفحة تسجيل دخول نَشِط بحساب مصرح له.",
      tr: "Bu sayfaya erişmek için yetkili bir hesapla giriş yapmanız gerekmektedir.",
      en: "Unauthorized access. Active authenticated account required."
    },
    paymentFailed: {
      ar: "تعذر إتمام الدفع بالبطاقة المصرفية. يرجى التأكد من رصيد البطاقة أو استخدام بطاقة أخرى.",
      tr: "Kredi kartı ödemesi tamamlanamadı. Lütfen kart limitinizi kontrol edin veya farklı bir kart deneyin.",
      en: "Payment process failed. Please check your card balance or try another card."
    },
    notFound: {
      ar: "الصفحة أو المنتج المطلوب غير موجود أو تم نقله إلى عنوان آخر.",
      tr: "Aradığınız sayfa veya ürün bulunamadı.",
      en: "The requested page or product was not found."
    },
    fieldRequired: {
      ar: "يرجى تعبئة هذا الحقل الإجباري للمتابعة.",
      tr: "Devam etmek için lütfen bu zorunlu alanı doldurun.",
      en: "Please fill in this required field to proceed."
    },
    sessionExpired: {
      ar: "انتهت جلسة الدخول لحمايتك الأمنية. يرجى تسجيل الدخول مرة أخرى.",
      tr: "Güvenliğiniz için oturum süreniz doldu. Lütfen tekrar giriş yapın.",
      en: "Session expired for your security. Please sign in again."
    }
  },

  a11y: {
    closeModal: {
      ar: "إغلاق النافذة المنبثقة",
      tr: "Pencereyi Kapat",
      en: "Close Modal Window"
    },
    openCart: {
      ar: "فتح سلة المشتريات",
      tr: "Sepeti Aç",
      en: "Open Shopping Cart"
    },
    openMenu: {
      ar: "فتح القائمة الرئيسية",
      tr: "Ana Menüyü Aç",
      en: "Open Main Menu"
    },
    increaseQty: {
      ar: "زيادة الكمية بمقدار 1",
      tr: "Miktarı 1 Arttır",
      en: "Increase Quantity by 1"
    },
    decreaseQty: {
      ar: "إنقاص الكمية بمقدار 1",
      tr: "Miktarı 1 Azalt",
      en: "Decrease Quantity by 1"
    },
    deleteItem: {
      ar: "حذف المنتج من السلة",
      tr: "Ürünü Sepetten Sil",
      en: "Remove Item from Cart"
    },
    toggleFavorite: {
      ar: "إضافة أو إزالة من المفضلة",
      tr: "Favorilere Ekle / Çıkar",
      en: "Toggle Favorite Status"
    },
    search: {
      ar: "ابحث في المتجر والمطبوعات",
      tr: "Mağazada Ara",
      en: "Search Shop & Products"
    },
    selectLanguage: {
      ar: "تغيير لغة العرض والواجهة",
      tr: "Dil Seçimi",
      en: "Select Display Language"
    }
  }
});

/**
 * Universal lookup function: supports dotted paths (e.g. 'checkout.payment.success') or flat keys
 */
export function t(
  keyPath: string,
  lang: Lang = 'ar',
  paramsOrFallback?: Record<string, string | number> | string,
  optionalFallback?: string
): string {
  const params = typeof paramsOrFallback === 'object' ? paramsOrFallback : undefined;
  const fallback = typeof paramsOrFallback === 'string' ? paramsOrFallback : optionalFallback;

  const parts = keyPath.split('.');
  let current: any = TRANSLATIONS;
  for (const part of parts) {
    if (current && typeof current === 'object' && part in current) {
      current = current[part];
    } else {
      current = undefined;
      break;
    }
  }

  let text: string | undefined = undefined;
  if (current && typeof current === 'object' && current[lang]) {
    text = current[lang];
  } else {
    // Check top-level common dictionary fallback
    const commonItem = (TRANSLATIONS.common as any)[keyPath] || (TRANSLATIONS.nav as any)[keyPath];
    if (commonItem && commonItem[lang]) {
      text = commonItem[lang];
    }
  }

  if (!text) {
    text = fallback || keyPath;
  }

  if (params && text) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v))
                 .replace(new RegExp(`:${k}\\b`, 'g'), String(v));
    }
  }

  return text;
}

/**
 * Triple-language helper: returns ar, en or tr based on lang
 */
export function tr(ar: string, trVal: string, en: string, lang: Lang): string {
  if (lang === 'ar') return ar;
  if (lang === 'en') return en;
  return trVal;
}

/**
 * Strips invisible Unicode BiDi control characters before saving or exporting catalog text.
 */
export function stripBidiMarks(text: string): string {
  if (!text) return '';
  return text.replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '');
}

/**
 * Ensures numbers, ranges, and dimensions always render BEFORE (to the left of) Latin measurement units
 * (e.g., "5-10 mm", "50 cm", "150 DPI", "75×200", "17x25x7 cm", "350gr", "10 kg") inside Arabic RTL text
 * by wrapping them with Unicode Left-to-Right Isolates (\u2066...\u2069) so the browser Bidi algorithm
 * never flips "5-10 mm" into "mm 10-5" or "75×200" into "200×75".
 */
export function formatUnitsLtr(text: string): string {
  if (!text) return '';
  let out = stripBidiMarks(text);
  // 1. Normalize genuinely reversed unit-before-number strings (e.g. "cm 50" -> "50 cm", "mm 5-10" -> "5-10 mm")
  //    without touching valid pairs like "6x10 cm 700gr".
  out = out.replace(
    /(^|[^\dA-Za-z])(cm|mm|dpi|gr|gsm|kg|px|pt|ml|lt|m2|m²)\s+(\d+(?:[.,]\d+)?(?:\s*[xX×*\-–]\s*\d+(?:[.,]\d+)?)*)(?![\d.,a-zA-Z]|(?:\s*(?:cm|mm|dpi|gr|gsm|kg|px|pt|ml|lt|m2|m²)\b))/gi,
    '$1$3 $2'
  );
  // 2. Wrap every dimension/range (e.g. "75×200", "5-10 mm", "85×200 / 100×200", "45mm x 100m")
  //    or number + Latin unit (e.g. "10 mm", "350gr", "150 DPI", "1.00 m²") in LRI/PDI (\u2066...\u2069)
  out = out.replace(
    /(?:\d+(?:[.,]\d+)?(?:\s*(?:mm|cm))?(?:\s*[xX×*\-–]\s*\d+(?:[.,]\d+)?)+(?:\s*\/\s*\d+(?:[.,]\d+)?(?:\s*[xX×*\-–]\s*\d+(?:[.,]\d+)?)+)*(?:\s*(?:cm|mm|DPI|dpi|gr|gsm|kg|px|pt|ml|lt|m2|m²|m)(?![a-zA-Z]))?|\d+(?:[.,]\d+)?\s*(?:cm|mm|DPI|dpi|gr|gsm|kg|px|pt|ml|lt|m2|m²)(?![a-zA-Z]))/g,
    '\u2066$&\u2069'
  );
  return out;
}

function stripInternalCustomerPrefixes(text: string): string {
  if (!text) return '';
  return formatUnitsLtr(
    text
      .replace(/^⬅️?\s*/g, '')
      .replace(/^المظلة\s*\d+\s*[:\-–]\s*/i, '')
      .replace(/^\d+\s*[.\-–]\s*/, '')
      .trim()
  );
}

/**
 * Get category name in user language
 */
export function getCategoryName(cat: Category | { id: number; nameAr?: string; nameTr?: string; nameEn?: string; name?: string }, lang: Lang): string {
  if (lang === 'ar' && (cat as any).nameAr) return stripInternalCustomerPrefixes((cat as any).nameAr);
  if (lang === 'tr' && (cat as any).nameTr) return stripInternalCustomerPrefixes((cat as any).nameTr);
  if (lang === 'en' && (cat as any).nameEn) return stripInternalCustomerPrefixes((cat as any).nameEn);
  const dict = CATEGORIES_DICTIONARY[cat.id];
  if (dict) {
    if (lang === 'ar') return stripInternalCustomerPrefixes(dict.ar);
    if (lang === 'en') return stripInternalCustomerPrefixes(dict.en);
    return stripInternalCustomerPrefixes(dict.tr);
  }
  if (lang === 'ar') return stripInternalCustomerPrefixes((cat as any).nameAr || (cat as any).name || '');
  if (lang === 'en') return stripInternalCustomerPrefixes((cat as any).nameEn || (cat as any).nameTr || (cat as any).name || '');
  return stripInternalCustomerPrefixes((cat as any).nameTr || (cat as any).name || '');
}

function normalizeCatalogDisplayText(text: string, lang: Lang): string {
  if (!text) return '';
  let out = text;
  if (lang === 'tr') {
    out = out.replace(/\(\s*serisi\s*\)/gi, '').replace(/\bserisi\b/gi, '');
  } else if (lang === 'en') {
    out = out.replace(/\(\s*series\s*\)/gi, '').replace(/\bseries\b/gi, '');
  } else {
    out = out.replace(/سلسلة\s+/g, '').replace(/\s+سلسلة/g, '');
  }
  out = out
    .replace(/(\d+(?:[.,]\d+)?)\s*[×]\s*(\d+(?:[.,]\d+)?)(?:\s*[×]\s*(\d+(?:[.,]\d+)?))?/g, (_, a, b, c) =>
      c ? `${a}x${b}x${c}` : `${a}x${b}`
    )
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:مم|ملم)(?=$|[\s،,.)\-\/])/g, '$1 mm')
    .replace(/(\d+(?:[.,]\d+)?)\s*سم(?=$|[\s،,.)\-\/])/g, '$1 cm')
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:غرام|جم)(?=$|[\s،,.)\-\/])/g, '$1gr')
    .replace(/(\d+(?:[.,]\d+)?)(mm|cm)\b/gi, '$1 $2')
    .replace(/(\d+(?:[.,]\d+)?)\s*(?:gsm|grm)\b/gi, '$1gr')
    .replace(/\(\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return out;
}

/**
 * Get product name in user language
 */
export function getProductName(prod: Product | { id: string; nameAr: string; nameTr: string }, lang: Lang): string {
  if (!prod) return '';
  if (lang === 'ar') return stripInternalCustomerPrefixes(normalizeCatalogDisplayText(prod.nameAr, 'ar'));
  if (lang === 'tr') return stripInternalCustomerPrefixes(normalizeCatalogDisplayText(prod.nameTr, 'tr'));

  // Check overrides first
  if ((prod as any).nameEn && String((prod as any).nameEn).trim()) {
    return stripInternalCustomerPrefixes(normalizeCatalogDisplayText(String((prod as any).nameEn), 'en'));
  }

  if (PRODUCTS_EN_OVERRIDES[prod.id]) {
    return stripInternalCustomerPrefixes(normalizeCatalogDisplayText(PRODUCTS_EN_OVERRIDES[prod.id].name, 'en'));
  }

  // Intelligent translation from Turkish printing & signage terminology
  let name = stripInternalCustomerPrefixes(normalizeCatalogDisplayText(prod.nameTr, 'tr'));
  name = name
    .replace(/Işıklı Tabela/gi, "Illuminated Signboard")
    .replace(/Işıksız Tabela/gi, "Non-Illuminated Signboard")
    .replace(/Kutu Harf Tabela/gi, "3D Box Letter Sign")
    .replace(/Kutu Harf/gi, "3D Channel Letters")
    .replace(/Totem Tabela/gi, "Totem Pylon Sign")
    .replace(/Tabela/gi, "Signage")
    .replace(/Şeffaf Kartvizit/gi, "Transparent Business Cards")
    .replace(/Kabartma Laklı Kartvizit/gi, "Embossed Spot UV Business Cards")
    .replace(/Lüks Kartvizit/gi, "Luxury Business Cards")
    .replace(/Kartvizit/gi, "Business Cards")
    .replace(/Yelken Bayrak/gi, "Sail Teardrop Flag")
    .replace(/Masa Bayrağı/gi, "Desk & Office Flag")
    .replace(/Makam Bayrağı/gi, "Executive Flagpole")
    .replace(/Bayrak/gi, "Flag")
    .replace(/Kuşe El İlanı/gi, "Glossy Flyer")
    .replace(/El İlanı/gi, "Flyer")
    .replace(/Broşür/gi, "Brochure")
    .replace(/Katalog/gi, "Catalog")
    .replace(/Rulo Etiket/gi, "Roll Stickers")
    .replace(/Sticker Baskı/gi, "Custom Stickers")
    .replace(/Etiket Baskı/gi, "Label Printing")
    .replace(/Etiket/gi, "Sticker & Label")
    .replace(/Karton Kutu/gi, "Cardboard Box")
    .replace(/Karton Çanta/gi, "Paper Shopping Bag")
    .replace(/Karton Bardak/gi, "Paper Cup")
    .replace(/Kese Kağıdı/gi, "Kraft Paper Bag")
    .replace(/Bez Çanta/gi, "Tote Cloth Bag")
    .replace(/Amerikan Servis/gi, "Paper Placemat")
    .replace(/Ambalaj/gi, "Packaging")
    .replace(/Kutu/gi, "Box")
    .replace(/Baskılı Tişört/gi, "Custom Printed T-Shirt")
    .replace(/İş Kıyafeti/gi, "Corporate Uniform")
    .replace(/Tişört/gi, "T-Shirt")
    .replace(/Şapka/gi, "Custom Cap")
    .replace(/Önlük/gi, "Custom Apron")
    .replace(/Yelek/gi, "Work Vest")
    .replace(/Otomatik Kaşe/gi, "Self-Inking Stamp")
    .replace(/Kaşe/gi, "Rubber Stamp")
    .replace(/Kupa Bardak/gi, "Ceramic Mug")
    .replace(/Promosyon Kalem/gi, "Promotional Pen")
    .replace(/One Way Vision/gi, "Perforated Window Film")
    .replace(/Kumlama Folyo/gi, "Frosted Glass Film")
    .replace(/Gri Arkalı Folyo/gi, "Grey-Back Blockout Vinyl")
    .replace(/Şeffaf Folyo/gi, "Clear Transparent Vinyl")
    .replace(/Dökme Vinil/gi, "Cast Heavy-Duty Banner")
    .replace(/Avrupa Vinil/gi, "European Flex Banner")
    .replace(/Çin Vinil/gi, "Economic Flex Banner")
    .replace(/Mesh Branda|Delikli Vinil/gi, "Perforated Mesh Banner")
    .replace(/Branda|Vinil/gi, "Vinyl Banner")
    .replace(/Folyo/gi, "Adhesive Vinyl")
    .replace(/Kompozit/gi, "Alucobond Composite")
    .replace(/Pleksi/gi, "Acrylic Plexiglass")
    .replace(/Dekota|Forex/gi, "PVC Foam Board")
    .replace(/Antetli Kağıt/gi, "Letterhead Paper")
    .replace(/Diplomat Zarf/gi, "DL Business Envelope")
    .replace(/Zarf/gi, "Envelope")
    .replace(/Fatura|Makbuz/gi, "Invoice Book")
    .replace(/Takvim/gi, "Calendar")
    .replace(/Ajanda/gi, "Corporate Notebook")
    .replace(/Menü/gi, "Restaurant Menu")
    .replace(/Kaldırım Panosu/gi, "A-Frame Sidewalk Sign")
    .replace(/Örümcek Stand/gi, "Pop-Up Display Stand")
    .replace(/UV Baskı/gi, "UV Printing")
    .replace(/Dijital Baskı/gi, "Digital Printing")
    .replace(/Baskı/gi, "Printing")
    .replace(/Afiş/gi, "Poster Banner")
    .replace(/Çift Taraflı/gi, "Double-Sided")
    .replace(/Tek Taraflı/gi, "Single-Sided")
    .replace(/Mat Selefon/gi, "Matte Lamination")
    .replace(/Parlak Selefon/gi, "Glossy Lamination")
    .replace(/Işıklı/gi, "Illuminated")
    .replace(/Işıksız/gi, "Non-Illuminated")
    .replace(/Şeffaf/gi, "Transparent")
    .replace(/Parlak/gi, "Glossy")
    .replace(/Mat\b/gi, "Matte");

  return name;
}

/**
 * Get product description in user language
 */
export function getProductDesc(prod: Product | { id: string; descAr: string; descTr?: string; descEn?: string }, lang: Lang): string {
  if (!prod) return '';
  if (lang === 'ar') return formatUnitsLtr(normalizeCatalogDisplayText(prod.descAr, 'ar'));
  if (lang === 'tr') return formatUnitsLtr(normalizeCatalogDisplayText(prod.descTr || prod.descAr, 'tr'));

  if ((prod as any).descEn && String((prod as any).descEn).trim()) {
    return formatUnitsLtr(normalizeCatalogDisplayText(String((prod as any).descEn), 'en'));
  }

  if (PRODUCTS_EN_OVERRIDES[prod.id]?.desc) {
    return formatUnitsLtr(normalizeCatalogDisplayText(PRODUCTS_EN_OVERRIDES[prod.id].desc!, 'en'));
  }

  if (prod.descTr) {
    let desc = normalizeCatalogDisplayText(prod.descTr, 'tr');
    desc = desc
      .replace(/kaliteli baskı/gi, "high-quality printing")
      .replace(/hızlı teslimat/gi, "fast delivery")
      .replace(/özel tasarım/gi, "custom design")
      .replace(/en uygun fiyat/gi, "best factory price")
      .replace(/siparişe özel/gi, "made-to-order");
    return formatUnitsLtr(desc);
  }

  return formatUnitsLtr(normalizeCatalogDisplayText(prod.descAr, 'ar'));
}

/**
 * Synchronizes HTML direction, lang attribute, and unified Cairo typography
 */
export function applyPageTranslation(targetLang: Lang) {
  if (typeof window === 'undefined') return;
  try {
    document.documentElement.dir = targetLang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = targetLang;

    document.body.classList.add('font-cairo');
    document.body.classList.remove('font-sans');

    // Clear legacy Google Translate cookies & remove artifacts
    const cookieFlags = `; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; SameSite=Lax${window.location.protocol === 'https:' ? '; Secure' : ''}`;
    document.cookie = `googtrans=${cookieFlags}`;
    if (window.location.hostname) {
      document.cookie = `googtrans=${cookieFlags}; domain=${window.location.hostname}`;
      document.cookie = `googtrans=${cookieFlags}; domain=.${window.location.hostname}`;
    }

    const banner = document.querySelector('.goog-te-banner-frame');
    if (banner) banner.remove();
    const skiptranslate = document.querySelectorAll('.skiptranslate');
    skiptranslate.forEach(el => el.remove());
    if (document.body) {
      document.body.style.top = '0px';
    }
  } catch (_) {}
}

/**
 * React Translation Hook helper for components
 */
export function useTranslation(lang: Lang) {
  return {
    t: (keyPath: string, paramsOrFallback?: Record<string, string | number> | string, fallbackText?: string) =>
      t(keyPath, lang, paramsOrFallback, fallbackText),
    lang
  };
}
