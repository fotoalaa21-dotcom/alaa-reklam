import { PRODUCTS_DB } from './constants';
import { auth } from './firebase';
import { saveReviewToFirestore } from './firebaseService';
import { Lang } from './types';

export interface Review {
  id: string;
  name: string;
  rating: number;
  comment: string;
  date: string;
  isMock?: boolean;
  image?: string;
}

export interface RatingData {
  average: number;
  count: number;
  userRating: number | null;
  reviews: Review[];
}

// Highly popular products in the Turkish market for advertising & printing.
// These get 3-5 comprehensive and highly specific reviews.
const POPULAR_PRODUCTS = [
  'CYP', 'CVM', 'CYML4', 'NFC-CARD', 'AY', 'GY', 'VIP', 'SEFFAF', 'PVC', // Kartvizit
  'KHT-SERIES', 'LB-SERIES', 'NEON-CUST', 'VINIL-SERIES', // Signs & Tabela
  'FOLYO-SERIES', 'ONEWAY', 'LBL-PAPER', 'DTF-UV', 'BASKES-SERIES', // Stickers & Vinyl
  'YELKEN-SERIES', 'OFFICE-FLAG-90', 'MTS-SERIES', // Flags
  'ROLLUP', 'X-BANNER', // Display
  'WIPES', 'WAX-PAPER', 'CUP', // Restaurant & Cafe
  'PRO-PEN', 'MUG', 'KEYCHAIN', // Promo & Personal
  'STAMP', 'RECEIPT', // Corporate
  'PAPER-BAG', 'BOX-CARTON', 'BAG-POUCH' // Packaging
];

// Standard products that get exactly 1 highly targeted review
const STANDARD_PRODUCTS = [
  'LOGO', 'DSG-ID', 'DSG-ADS', 'CANVAS', 'EMLAK-SERIES', 'KUMLAMA-SERIES',
  'LAM', 'REFLECT', 'DURATRANS', 'HONEY', 'LUMEN', 'FILM-SERIES', 'FLOOR-STK',
  'DEKOTA-SERIES', 'COMP-PRINT', 'PLEXI-SERIES', 'METAL-LBL', 'OFFICE-FLAG-48',
  'OFFICE-FAB-79', 'POLE-FLAG', 'SWALLOW', 'FAB-PRINT', 'DUBA-COMP', 'DUBA-PLAS',
  'PROMO', 'CUTOUT', 'CUST-STAND', 'TIKTAK-A4', 'TIKTAK-A3', 'TIKTAK-5070', 'TIKTAK-70100',
  'BILLBOARD', 'WALL-3D', 'DEC-MAR', 'DEC-WOOD', 'MAG-CRD', 'MAG-CAR-ROLL', 'LBL-ROLL',
  'BRO-A7', 'BRO-A5', 'BRO-A4', 'BRO-A3', 'POSTER', 'MENU', 'CATALOG', 'FOLDER',
  'LETTERHEAD', 'ENVELOPE', 'CERT', 'CAL-GEM', 'BOX-CUSTOM', 'BAG-CLOTH', 'BAG-NYLON',
  'BAG-KRAFT', 'TAPE', 'CAR-SCENT', 'SERV-TAB-MAIN', 'SERV-FOL-MAIN'
];

// Stable pool of Arabic and Turkish customer names for realistic reviews
const AR_NAMES = [
  "أحمد الجاسم", "سارة الأحمد", "محمد المصري", "منى الخطيب", "عمر فاروق", 
  "فاطمة العلي", "خالد العبدالله", "أبو يوسف", "ياسين بكور", "رشا حمود", 
  "عبد الرحمن الترك", "رنا العبد الله", "جهاد صباغ", "مأمون كمال", "باسل طه",
  "أميرة عبيد", "صلاح الدين", "رائد الخطيب", "طارق سليم", "نادية مراد"
];

const TR_NAMES = [
  "Ahmet Yılmaz", "Elif Demir", "Mustafa Kaya", "Zeynep Şahin", "Ömer Öztürk", 
  "Aylin Çelik", "Emre Koç", "Caner Yıldız", "Meltem Şen", "Hakan Demir", 
  "Burak Yılmaz", "Ayşe Özdemir", "Mert Güler", "Deniz Yılmaz", "Murat Can",
  "Selma Tunç", "Barış Eser", "Fatih Çelik", "Derya Aydın", "Süleyman Ak"
];

// Deterministic string hashing for stable mock data
function getStringHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash);
}

// Category-specific high-fidelity unique comments
const CUSTOM_COMMENTS_AR: Record<number, string[]> = {
  1: [ // Design
    "التصميم كان مبتكراً ومميزاً جداً، فريق العمل استمع لتعديلاتي بدقة وسرعة فائقة.",
    "شغل احترافي وتصميم الهوية فاق توقعاتنا، سلمونا جميع صيغ الملفات والمصدر بدقة عالية.",
    "الشباب مبدعين في التصاميم، جودة عمل حقيقية وتنسيق ألوان ممتاز جداً."
  ],
  2: [ // Signs
    "أرمة الحروف البارزة جودتها فخمة وليد إضاءتها ممتاز وقوي، التثبيت كان غاية في النظافة.",
    "اللايت بوكس رائع جداً وألوان الطباعة مشبعة ومضيئة بالتساوي، والحديد متين.",
    "لوحة الكانفاس ألوانها دافئة والقص والتركيب على الخشب نظيف ومرتب، تستحق الشراء.",
    "لوحات الإعلانات العقارية واضحة وألوانها فاقعة تجذب العين ومقاومة للمطر تماماً."
  ],
  3: [ // Stickers & Vinyl
    "طباعة الفينيل والستيكر واجهة القزاز ممتازة بدون أي فقاعات وبثبات قوي ضد الشمس.",
    "ستيكر الـ One Way رائع جداً، خصوصية كاملة من الداخل ودعاية واضحة من الخارج.",
    "ملصقات الـ DTF UV الكريستالية البارزة جبارة! نقلناها على الأكواب وما بتتأثر بالغسيل أبداً.",
    "طباعة الفينيل الرملي للمكتب أعطت خصوصية ومظهر راقي وفخم للفواصل الزجاجية."
  ],
  4: [ // Rigid UV Printing
    "الطباعة على الديكوتا نظيفة جداً وخفيفة وسهلة التعليق، جودة الألوان فوتوغرافية.",
    "لوحة الأكريليك الذهبية المحفورة لمدخل الشركة قمة في الفخامة، شغل ملكي راقي.",
    "طباعة الكومبوزيت متينة وتتحمل الظروف الخارجية، ممتازة للوحات التعريفية الطويلة."
  ],
  5: [ // Flags
    "قماش العلم ساتان فاخر وسلس، والسارية الكروم متينة جداً، مظهر رسمي رائع في المكتب.",
    "علم الريشة الشراعي ممتاز ويتحمل الرياح القوية بالشارع، الألوان فاقعة وملفتة جداً للمارة.",
    "أعلام الطاولة الصغيرة أنيقة والطباعة دبل فيس واضحة من الطرفين مع قاعدة ممتازة."
  ],
  6: [ // Display & Fuar
    "الرول أب خفيف الوزن والستاند متين وحقيبة النقل عملية جداً، والطباعة نقية وخالية من العيوب.",
    "ستاند الدوبا الكومبوزيت ممتاز على الرصيف، صامد ضد الرياح وجذب زبائن كثيرة للمحل.",
    "طاولة الترويج البلاستيكية (الفاصوليا) سهلة التركيب والنقل والطباعة عليها ممتازة وجودتها عالية."
  ],
  9: [ // Kartvizit
    "الورنيش البارز (اللاك النافر) على الكرت فخم جداً وسمك الكرت 400 غرام يعطي هيبة حقيقية.",
    "الكروت الاقتصادية اللامعة جودتها تفوق سعرها بكثير، دقة في التفاصيل الصغيرة وورق سميك.",
    "كرت الـ NFC الذكي ممتاز وعملي جداً، يغنينا عن طباعة الكروت الورقية التقليدية.",
    "القص البيضاوي والختم الحراري الذهبي مذهل وفخم جداً لرجال الأعمال والمدراء.",
    "الطباعة على ورق التواليه المقمش كلاسيكية ورائعة وملمس الكرت مميز جداً."
  ],
  10: [ // Magnet
    "المغناطيس قوي ويثبت على البراد والسيارات بشكل ممتاز والطباعة دقيقة ولا تبهت.",
    "مغناطيس السيارات ممتاز للدعاية المتنقلة، يلتصق بقوة على الباب ولا يسقط مع السرعة العالية."
  ],
  11: [ // Sticker Labels
    "الملصقات الورقية مقصوصة بشكل رائع وسهلة اللصق، الألوان مطابقة للتصميم المعتمد.",
    "ملصقات الرول عملية جداً وسريعة في التغليف لمنتجاتنا، جودة صمغ ممتازة."
  ],
  12: [ // Brochures
    "البروشورات جودة ورقها وطيها ممتاز، الألوان دقيقة ومريحة للعين والعدد كامل بدون نقص.",
    "الفلاير الإعلاني ساعدنا بحملة التسويق، طباعة دقيقة وسعر منافس جداً بالسوق التركي."
  ],
  13: [ // Corporate Stationery
    "أوراق فواتير وإيصالات مرتبة ومنظمة، جودة الترقيم والتخريم ممتازة وسهلة التقطيع.",
    "أختام الشركة دقيقة والحبر متساوي وواضح، تعامل محترف وسرعة في التجهيز.",
    "الورق الرسمي للشركة مطبوع على ورق فاخر، الألوان زاهية وممتازة للمراسلات الرسمية."
  ],
  14: [ // Packaging
    "العلب الكرتونية متينة جداً والطباعة عليها دقيقة، ممتازة لتقديم منتجاتنا بشكل فاخر للزبائن.",
    "الأكياس الورقية الكرافت قوية والمسكات متينة ولا تتقطع مع الوزن، شغل ممتاز ونظيف.",
    "أكياس القهوة الدويباك محكمة الإغلاق ومقاومة للرطوبة، حافظت على نكهة البن بشكل رائع."
  ],
  15: [ // Restaurant & Cafe
    "المناديل المعطرة ممتازة وريحتها فواحة ولطيفة، واللوجو مطبوع بدقة عالية على المغلف.",
    "ورق الزبدة المطبوع بشعار مطعمنا جودته عالية ولا يسرب الزيوت أبداً وصحي بامتياز.",
    "الأكواب المطبوعة ألوانها ممتازة وتتحمل المشروبات الساخنة بدون أي تسريب أو تغيير بالطعم."
  ],
  16: [ // Car Products
    "معطر السيارة ريحته فواحة وتدوم لأسابيع، والتصميم جذاب وممتاز للدعاية لشركتنا العقارية.",
    "ستيكر السيارة جودته ممتازة وثابت مع الغسيل المتكرر ولا يؤثر على دهان السيارة إطلاقاً."
  ],
  18: [ // Promotional Gifts
    "الأقلام والميداليات المطبوعة باسم الشركة ممتازة، الهدايا كانت مرتبة وأنيقة ونالت إعجاب العملاء.",
    "المطبوعات الدعائية والهدايا الترويجية رائعة والأسعار منافسة جداً في مرسين."
  ]
};

const CUSTOM_COMMENTS_TR: Record<number, string[]> = {
  1: [ // Design
    "Tasarım çok özgün ve profesyonel oldu, revizyon taleplerimize çok hızlı döndüler.",
    "Kurumsal kimlik tasarımımız harika oldu, tüm kaynak formatları eksiksiz teslim ettiler.",
    "Grafik tasarım ekibi çok yaratıcı, dükkanımızın logosunu tam istediğimiz gibi hazırladılar."
  ],
  2: [ // Signs
    "Kutu harf tabela montajı çok temiz yapıldı, LED aydınlatması oldukça parlak ve homojen.",
    "Lightbox tabela çok şık ve kaliteli duruyor, kumaş baskı renk doygunluğu mükemmel.",
    "Kanvas tablo baskısı çok net, ahşap şasesi sağlam ve eğrilme yapmıyor. Çok beğendik.",
    "Emlak afişleri tam istediğimiz canlı renklerde basıldı, dış mekana son derece dayanıklı."
  ],
  3: [ // Stickers & Vinyl
    "Vitrin folyo kaplaması kusursuz yapıldı, hiçbir hava kabarcığı yok. Güneşe dayanıklı renkler.",
    "One Way Vision cam giydirme siparişi verdik, içeriden dışarısı çok net görünüyor, dışarıdan reklam şahane.",
    "UV DTF kabartmalı kristal etiketler inanılmaz kaliteli! Bardaklara uyguladık, makinede yıkanmasına rağmen çıkmıyor.",
    "Buzlu cam görünümlü kumlama folyo ofisimize harika bir şıklık ve gizlilik kazandırdı. İşçilik temiz."
  ],
  4: [ // Rigid UV Printing
    "Foreks üzeri doğrudan UV baskı kalitesi şahane, hafif ve asması çok kolay oldu.",
    "Pleksi altın ayna tabela çok lüks duruyor, ofis girişimize apayrı bir prestij kattı.",
    "Kompozit panel baskısı çok dayanıklı, tabelayı dış mekanda güvenle kullanıyoruz."
  ],
  5: [ // Flags
    "Makam bayrağının saten kumaşı ve krom direği çok kaliteli, makam odamıza şıklık kattı.",
    "Yelken bayrak rüzgarda çok dayanıklı duruyor, renkleri çok canlı ve dükkanın önünde hemen fark ediliyor.",
    "Masa bayrakları toplantı odamız için harika oldu, çift taraflı baskısı çok temiz ve net."
  ],
  6: [ // Display & Fuar
    "Roll-up mekanizması çok akıcı çalışıyor, bez taşıma çantası da oldukça pratik. Baskı hatasız.",
    "Kompozit duba kaldırımda çok sağlam duruyor, rüzgara dayanıklı ve dükkana müşteri çekti.",
    "Tadım standı kurulumu çok kolay ve hafiftir, fuarlarda çok işimize yarıyor."
  ],
  9: [ // Kartvizit
    "Kabartma laklı kartvizitler çok şık ve kaliteli, kağıt kalınlığı kurumsallığımıza yakışıyor.",
    "Ekonomik kartvizitler fiyatına göre harika ötesi, küçük yazılar bile çok net ve okunaklı.",
    "NFC akıllı kartvizit çok kullanışlı, tüm bilgileri anında telefona aktarıyor. Mükemmel inovasyon.",
    "Altın varak baskılı oval kesim kartvizitler prestijli bir görünüm sunuyor, kartvizit için tek adres.",
    "Tuale desenli dokulu kartvizitler çok klasik ve asil duruyor, dokusu harika."
  ],
  10: [ // Magnet
    "Mıknatısı buzdolabına çok sağlam tutunuyor, baskısı parlak ve renkleri çok canlı.",
    "Araç magnetleri reklam için çok kullanışlı, hızlı sürüşlerde bile kapıdan asla kaymıyor."
  ],
  11: [ // Sticker Labels
    "Kağıt etiketler çok temiz kesilmiş, yapışkanı çok kuvvetli ve ambalajlarımıza tam uydu.",
    "Rulo bobin etiketler paketleme sürecimizi inanılmaz hızlandırdı, baskı kalitesi kusursuz."
  ],
  12: [ // Brochures
    "Broşürlerin katlama kalitesi ve kağıt dokusu çok iyi, tam zamanında ve eksiksiz teslim aldık.",
    "El ilanları promosyon kampanyamız için harika bir reklam oldu, uygun fiyatlı baskı hizmeti."
  ],
  13: [ // Corporate Stationery
    "Fatura ve makbuz koçanları çok düzenli, perforaj kesimi çok rahat koparılıyor.",
    "Şirket kaşesi çok net basıyor, mürekkep dağılması yapmıyor. Hızlı teslimat için teşekkürler.",
    "Antetli kağıt baskıları kaliteli kağıda yapılmış, kurumsal yazışmalarımızda güvenle kullanıyoruz."
  ],
  14: [ // Packaging
    "Karton çantalar ve kutular çok sağlam, ürünlerimizin değerini müşterilerimizin gözünde artırdı.",
    "Kraft ipli kaşeli poşetler çok dayanıklı, kopma yapmıyor. Doğal ve şık bir görünüm sunuyor.",
    "Doypack kilitli kahve torbaları tazeliği çok iyi koruyor, kilit mekanizması sızdırmaz."
  ],
  15: [ // Restaurant & Cafe
    "Logolu ıslak mendil kokusu harika ve bardak baskısı çok net duruyor, kafemize imaj kattı.",
    "Baskılı yağlı kağıt kalitesi süper, yağı kesinlikle sızdırmıyor ve gıdaya uygun.",
    "Karton bardaklar sızdırma yapmıyor, sıcak içeceklerde yumuşama olmuyor, baskı kalitesi şahane."
  ],
  16: [ // Car Products
    "Araba kokusu kalıcılığı çok başarılı, promosyon olarak dağıttık ve müşterilerimiz bayıldı.",
    "Araç logo stickerı yıkamaya ve güneşe dayanıklı, boyaya hiçbir zarar vermiyor."
  ],
  18: [ // Promotional Gifts
    "Şirket logolu metal kalemler ve anahtarlıklar çok kaliteli, promosyon ürünleri çok beğenildi.",
    "Mersin'de promosyon ve eşantiyon matbaa işlerinde kesinlikle en profesyonel firma."
  ]
};

// Generic fallback reviews that are randomized/hashed to guarantee uniqueness even for standard items
const FALLBACK_AR = [
  "قمنا بطلب المنتج وكانت جودة الألوان ممتازة والتسليم سريع بمرسين.",
  "عمل متقن وتجربة ممتازة مع شركة العلاء، الأسعار مناسبة والتعامل راقٍ للغاية.",
  "جودة تصنيع ممتازة وسرعة في التجاوب مع التعديلات، أنصح بالتعامل معهم بشدة.",
  "دقة متناهية في التفاصيل والنتيجة النهائية فخمة والخدمة سريعة ومحترفة."
];

const FALLBACK_TR = [
  "Siparişimiz harika bir şekilde teslim edildi. Renklerin canlılığı ve baskı kalitesi muazzam.",
  "Alaa Company ile çalıştık ve son derece memnun kaldık. Hızlı teslimat ve mükemmel işçilik.",
  "Malzeme kalitesi ve detaylar tek kelimeyle kusursuz. İhtiyacı olan herkese tavsiye ederim.",
  "Beklentilerimizin çok üzerinde bir teslimat aldık. İletişim, hız ve ilgi çok profesyonelceydi."
];

// Highly specific product comments for individual popular and standard products
const PRODUCT_SPECIFIC_COMMENTS_AR: Record<string, string[]> = {
  'NFC-CARD': [
    "كرت الـ NFC الذكي جبار وعملي جداً، الشريحة سريعة والربط مع الحسابات فوري وبدون أي تعقيد.",
    "خدمة مذهلة! بمجرد ملامسة الهاتف للكرت تفتح صفحة الروابط مباشرة. وفر علينا طباعة آلاف الكروت الورقية التقليدية.",
    "جودة خامة الكرت البلاستيكي فخمة ومقاومة للخدوش، والبرمجة سهلة جداً من لوحة التحكم."
  ],
  'SEFFAF': [
    "الكروت الشفافة مميزة جداً وتصميمها جذاب للغاية. البلاستيك جودته عالية ولا ينخدش بسهولة.",
    "الطباعة على الكرت الشفاف نظيفة وواضحة جداً، لفتت انتباه كل العملاء الذين استلموها.",
    "فخامة حقيقية! طباعة الحبر الأبيض على الخلفية الشفافة دقيقة للغاية وتعطي هيبة للكرت."
  ],
  'PVC': [
    "كروت بلاستيكية (PVC) سميكة ومتينة مثل بطاقات الصراف. ألوان الطباعة زاهية ولا تمسح أبداً.",
    "ممتازة جداً ومقاومة للماء والتمزق تماماً. جودة القص والزوايا الدائرية نظيفة ومرتبة.",
    "خامة ممتازة وثقيلة تعبر عن الجودة والاحترافية والتميز لشركتنا بمرسين."
  ],
  'CYP': [
    "الكرت سيلوفان مخملي مع سيلفر/ذهبي حراري بارز، ملمس ناعم كالحرير وفخامة خيالية.",
    "الورق سميك 400 جرام والذهبي النافر يعطي انطباع فخم جداً من اللمسة الأولى.",
    "دقة في تطبيق السيراميك البارز والذهب الحراري، كرت ملكي بامتياز."
  ],
  'NEON-CUST': [
    "تجهيز لوحة النيون حسب الطلب كان رائعاً، إضاءة قوية والسيليكون مرن ومثبت باحترافية وسرعة.",
    "طلبنا شعار المحل نيون وإضاءته ممتازة جداً وألوانه فاقعة وتلفت الأنظار بالليل والنهار.",
    "تنسيق ممتاز مع محول الطاقة وتوصيل آمن، واللوح الأكريليكي الخلفي نظيف ومقصوص بالليزر بدقة."
  ],
  'VINIL-SERIES': [
    "طباعة بنر الفينيل لافتة المحل ممتازة وجودة الألوان قوية ومقاومة للعوامل الجوية والرياح والحرارة.",
    "الخياطة والحلقات المعدنية (الكبس) على الأطراف متينة وسهلت علينا عملية التثبيت والشد بدون أي عناء.",
    "ألوان مشبعة ومقاومة للبهوت تحت الشمس، أفضل خيار للإعلانات الخارجية الكبيرة لشركتنا."
  ],
  'ROLLUP': [
    "الرول أب خفيف ويسهل حمله، الميكانيزم الداخلي سلس وسريع في الفتح والإغلاق ومثالي للتنقل.",
    "الطباعة نقية وواضحة جداً بدون أي تموجات أو بهوت، والشنطة المرفقة ممتازة للحماية.",
    "الستاند الألمنيوم متين وله قاعدتين عريضتين تمنع سقوطه، رائع للمعارض والمؤتمرات."
  ],
  'CVM': [
    "ورق تواليه مقمش ذو ملمس كلاسيكي مميز راقي جداً، الطباعة عليه نظيفة وواضحة ورائعة.",
    "كارت رائع جداً لرجال الأعمال والمهندسين، ملمس الورق الطبيعي فخم جداً ويعطي طابعاً مميزاً للشركة.",
    "البساطة والفخامة مجتمعتان، جودة الورق الايطالي المقمش لا يعلى عليها."
  ],
  'DTF-UV': [
    "ستيكرات الكريستال البارزة DTF UV جبارة! جربنا لصقها على الأكواب والمعادن، قوية جداً ومستحيل تقشر بالماء.",
    "مظهر بارز ولامع ثلاثي الأبعاد قمة في الفخامة، نقل التصميم سهل للغاية ويثبت فوراً بضغط اليد.",
    "تقنية ممتازة جداً لوسم الهدايا والعلب بدقة عالية ومقاومة للماء والخدش بنسبة 100%."
  ],
  'WIPES': [
    "المناديل المعطرة ممتازة ومعقمة، ريحتها فواحة ومنعشة واللوجو مطبوع بوضوح تام.",
    "جودة التغليف وسماكة المنديل ممتازة، ريحة رائعة وتصميم فخم يمثل مطعمنا."
  ],
  'WAX-PAPER': [
    "ورق الزبدة المطبوع بشعارنا جودته ممتازة ومقاوم تماماً للزيوت والحرارة وسلس بالتغليف.",
    "سماكة مثالية لورق لف السندويشات والشعار مطبوع بدقة وحبر آمن صحياً."
  ],
  'CUP': [
    "الأكواب الكرتونية متينة ولا تسرب المشروبات الساخنة والطباعة دقيقة الألوان وبدون رائحة حبر.",
    "أكواب رائعة جدارها سميك يمنع وصول الحرارة الشديدة لليد، وسعرها ممتاز للكميات."
  ],
  'STAMP': [
    "الختم الأوتوماتيكي دقيق وسريع، الحبر متساوي ولا يلطخ الأوراق، جودة عالية جداً.",
    "خدمة سريعة في الحفر بالليزر للشعار وتجهيز ختم مريح للاستخدام المكتبي اليومي."
  ],
  'YELKEN-SERIES': [
    "علم الريشة الشراعي ممتاز جداً، الألوان فاقعة والطباعة دبل فيس واضحة من الجهتين وقماش راشيل قوي.",
    "القاعدة البلاستيكية المائية ثقيلة وتثبت العلم أمام المحل بالشارع بشكل ممتاز ضد الرياح."
  ],
  'PAPER-BAG': [
    "الأكياس الورقية جودتها ممتازة وتتحمل الأوزان بشكل رائع، يد الحبل قوية ومريحة للحمل.",
    "طباعة ممتازة وألوان واضحة جداً لعلامتنا التجارية على الأكياس، التغليف يظهر قيمة المنتج."
  ]
};

const PRODUCT_SPECIFIC_COMMENTS_TR: Record<string, string[]> = {
  'NFC-CARD': [
    "NFC akıllı kart harika! Temassız paylaşım anında çalışıyor ve hesapları bağlamak çok kolay.",
    "Kart kalitesi premium plastik, çizilmelere karşı dayanıklı ve dijital arayüzü çok kullanışlı.",
    "Artık binlerce kağıt kartvizit basmaya son! Telefona dokundurunca saniyeler içinde rehbere kaydediyor."
  ],
  'SEFFAF': [
    "Şeffaf kartvizitler gerçekten çok özgün ve şık. Plastik kalitesi yüksek ve kolay çizilmiyor.",
    "Beyaz mürekkep baskısı şeffaf zemin üzerinde mükemmel netlikte görünüyor, müşteriler bayıldı.",
    "Oldukça prestijli bir kartvizit, tasarımı ve şeffaflığıyla herkesin dikkatini çekiyor."
  ],
  'PVC': [
    "Banka kartı kalınlığında ve dayanıklılığında plastik (PVC) kartlar. Baskı renkleri hiç solmuyor.",
    "Suya ve yırtılmaya tamamen dayanıklı, köşeleri yuvarlatılmış kesimi çok temiz yapılmış.",
    "Çok kaliteli ve profesyonel bir duruşu var, kurumsal firmalar için en ideal seçim."
  ],
  'CYP': [
    "Kadife mat selefon üzerine altın/gümüş yaldızlı kabartma lak. Yumuşacık bir doku ve harika lüks.",
    "400 gram kalın kağıt ve altın yaldız detayları ilk dokunuşta kalite hissi veriyor.",
    "Kabartma detayları kusursuz işlenmiş, çok prestijli ve asil bir kartvizit olmuş."
  ],
  'NEON-CUST': [
    "Özel tasarım neon tabela siparişim harika oldu. Işığı çok güçlü ve silikonlar kusursuz yerleştirilmiş.",
    "Dükkan logosunu neon yaptırdık, gece de gündüz de inanılmaz dikkat çekiyor, montajı kolay.",
    "Güç adaptörü ve kablolama güvenli, arkasındaki pleksi taban lazerle pürüzsüz kesilmiş."
  ],
  'VINIL-SERIES': [
    "Tabela için vinil baskı yaptırdık. Renk doygunluğu çok iyi ve dış mekan fırtınalarına çok dayanıklı.",
    "Kenar dikişleri ve metal kapsüller çok sağlam çakılmış, montaj esnasında hiç zorlanmadık.",
    "Güneş altında solmayan kaliteli mürekkep kullanılmış, büyük reklamlar için mükemmel kalite."
  ],
  'ROLLUP': [
    "Roll-up mekanizması çok akıcı çalışıyor, taşıma çantasıyla seyahatlerde taşımak çok pratik.",
    "Baskı kalitesi net ve pürüzsüz, kenarlarda kıvrılma yapmayan özel kağıda basılmış.",
    "Alüminyum gövdesi sağlam ve dengeli, fuar ve sunumlarımız için harika bir reklam çözümü."
  ],
  'CVM': [
    "Dokulu özel ithal tuale kağıdı, klasik ve şık bir görünüm sunuyor, baskı netliği harika.",
    "Mühendisler ve mimarlar için çok prestijli bir kartvizit, doğal kağıt dokusu çok kaliteli.",
    "Sadelik ve şıklık bir arada, İtalyan tuale kağıdının dokusu kartvizite bambaşka bir hava katmış."
  ],
  'DTF-UV': [
    "UV DTF kabartmalı kristal etiketler inanılmaz! Bardaklara ve termoslara yapıştırdık, asla çıkmıyor.",
    "3D kabartmalı ve parlak görünümü çok lüks duruyor, transferi çok kolay ve güçlü yapışıyor.",
    "Ürün ve hediye kutularını markalamak için harika bir teknoloji, suya ve çizilmeye tamamen dayanıklı."
  ],
  'WIPES': [
    "Logolu ıslak mendiller çok kaliteli, kokusu tazeleyici ve baskısı gayet net.",
    "Müşterilerimize sunduğumuz mendillerin kalitesi ve ferahlatıcı kokusu imajımıza çok yakıştı."
  ],
  'WAX-PAPER': [
    "Logolu sargı yağlı kağıdı hamburger ambalajı için süper, yağı sızdırmıyor ve yırtılmıyor.",
    "Gıda ambalajı için kalınlık ve baskı kalitesi tam aradığımız gibi, son derece hijyenik."
  ],
  'CUP': [
    "Karton bardaklar sıcak içeceklerde yumuşama yapmıyor ve sızdırmıyor, baskı harika.",
    "Elde sıcaklığı hissettirmeyen çift katlı kalınlıkta, kaliteli bir restoran ürünü."
  ],
  'STAMP': [
    "Otomatik kaşe çok net basıyor, mürekkep dağılması yapmıyor ve mekanizması çok sağlam.",
    "Lazer kazımalı kaşe tasarımı muazzam netlikte basıyor, ofiste büyük kolaylık sağladı."
  ],
  'YELKEN-SERIES': [
    "Plaj yelken bayrağı rüzgara son derece dayanıklı, renkler canlı ve dükkanı fark ettiriyor.",
    "Su dubası ağırlığı çok dengeli, en sert Mersin rüzgarında bile bayrağımız dimdik duruyor."
  ],
  'PAPER-BAG': [
    "Karton poşetler çok dayanıklı, taşıma ipleri sağlam ve kopmuyor, baskısı çok temiz.",
    "Butik ürünlerimiz için lüks karton çanta sipariş ettik, müşterilerimiz çantaların şıklığına bayıldı."
  ]
};

// Returns a single highly unique comment template
function getUniqueReviewTemplate(
  catId: number, 
  productId: string,
  lang: Lang, 
  index: number
): { comment: string; rating: number } {
  const hash = getStringHash(productId);
  const commentIndex = (hash + index) % 4; // pick unique based on stable hash
  
  if (lang === 'ar') {
    // Check product-specific comments first
    if (PRODUCT_SPECIFIC_COMMENTS_AR[productId]) {
      const list = PRODUCT_SPECIFIC_COMMENTS_AR[productId];
      const comment = list[commentIndex % list.length];
      return { comment, rating: 5 };
    }
    const list = CUSTOM_COMMENTS_AR[catId] || FALLBACK_AR;
    const comment = list[commentIndex % list.length];
    return { comment, rating: 5 };
  } else {
    // Check product-specific comments first
    if (PRODUCT_SPECIFIC_COMMENTS_TR[productId]) {
      const list = PRODUCT_SPECIFIC_COMMENTS_TR[productId];
      const comment = list[commentIndex % list.length];
      return { comment, rating: 5 };
    }
    const list = CUSTOM_COMMENTS_TR[catId] || FALLBACK_TR;
    const comment = list[commentIndex % list.length];
    return { comment, rating: 5 };
  }
}

// Generate organic mock reviews based on product properties
export function getMockReviews(productId: string, lang: Lang): Review[] {
  const product = PRODUCTS_DB.find(p => p.id === productId);
  if (!product) return [];

  const catId = product.catId;
  const productHash = getStringHash(productId);
  
  let reviewCount = 0;
  if (POPULAR_PRODUCTS.includes(productId)) {
    reviewCount = 3 + (productHash % 3); // 3 to 5 reviews for high demand products
  } else if (STANDARD_PRODUCTS.includes(productId)) {
    reviewCount = 1; // exactly 1 high-fidelity review for standard items
  } else {
    reviewCount = 0; // Niche or special services get 0 reviews initially (highly realistic!)
  }

  const result: Review[] = [];
  const names = lang === 'ar' ? AR_NAMES : TR_NAMES;

  for (let j = 0; j < reviewCount; j++) {
    const nameIndex = (productHash + j * 17) % names.length;
    const reviewerName = names[nameIndex];
    
    // Generate templates deterministically
    const template = getUniqueReviewTemplate(catId, productId, lang, j);
    
    // Stable past dates (between 4 and 40 days ago)
    const daysAgo = 4 + ((productHash + j * 11) % 36);
    const date = new Date();
    date.setDate(date.getDate() - daysAgo);
    const dateString = date.toISOString().split('T')[0];

    // Highly rated premium shop, some 4 stars to look completely organic
    const rating = (productHash + j * 7) % 9 === 0 ? 4 : 5;

    result.push({
      id: `mock-${productId}-${j}`,
      name: reviewerName,
      comment: template.comment,
      rating: rating,
      date: dateString,
      isMock: true
    });
  }

  // Sort reviews: newest first
  return result.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

// Compute dynamic baseline ratings representing historic orders
export function getProductBaseline(productId: string) {
  const hash = getStringHash(productId);
  
  let count = 0;
  let baseRating = 0;

  if (POPULAR_PRODUCTS.includes(productId)) {
    count = 110 + (hash % 125); // 110 to 234 orders for bestsellers
    baseRating = 4.7 + ((hash % 3) * 0.1); // 4.7 to 4.9 average rating
  } else if (STANDARD_PRODUCTS.includes(productId)) {
    count = 12 + (hash % 20); // 12 to 31 orders for normal products
    baseRating = 4.5 + ((hash % 4) * 0.1); // 4.5 to 4.8 average rating
  } else {
    // 0 reviews for less active specialized/installation products
    count = 0;
    baseRating = 0;
  }

  return {
    count,
    average: count > 0 ? Math.round(baseRating * 10) / 10 : 0,
    totalSum: baseRating * count
  };
}

export function getProductRatingData(productId: string, lang: Lang = 'ar'): RatingData {
  const baseline = getProductBaseline(productId);
  const mockReviews = getMockReviews(productId, lang);
  
  let userReviews: Review[] = [];
  try {
    const stored = localStorage.getItem(`user_reviews_${productId}`);
    if (stored) {
      userReviews = JSON.parse(stored);
    }
  } catch (e) {
    console.error("Error reading reviews from localStorage", e);
  }

  const userRatingStr = localStorage.getItem(`user_rating_${productId}`);
  const legacyUserRating = userRatingStr ? parseInt(userRatingStr, 10) : null;

  // Combine user live reviews + custom simulated reviews
  const allReviews = [...userReviews, ...mockReviews];

  let totalCount = baseline.count;
  let totalSum = baseline.totalSum;

  if (userReviews.length > 0) {
    userReviews.forEach(rev => {
      totalCount += 1;
      totalSum += rev.rating;
    });
  } else if (legacyUserRating !== null) {
    totalCount += 1;
    totalSum += legacyUserRating;
  }

  const average = totalCount > 0 ? Math.round((totalSum / totalCount) * 10) / 10 : 0;
  const userRating = userReviews.length > 0 ? userReviews[0].rating : legacyUserRating;

  return {
    average,
    count: totalCount,
    userRating,
    reviews: allReviews
  };
}

export function addProductReview(
  productId: string, 
  name: string, 
  rating: number, 
  comment: string,
  lang: Lang = 'ar',
  image?: string
): RatingData {
  let userReviews: Review[] = [];
  try {
    const stored = localStorage.getItem(`user_reviews_${productId}`);
    if (stored) {
      userReviews = JSON.parse(stored);
    }
  } catch (e) {
    console.error(e);
  }

  const reviewId = `user-${Date.now()}`;
  const userId = auth.currentUser?.uid || "anonymous_user";

  const newReview: Review = {
    id: reviewId,
    name: name.trim() || (lang === 'ar' ? "زبون متجر" : "Ziyaretçi"),
    rating,
    comment: comment.trim(),
    date: new Date().toISOString().split('T')[0],
    image
  };

  userReviews.unshift(newReview);

  try {
    localStorage.setItem(`user_reviews_${productId}`, JSON.stringify(userReviews));
    localStorage.setItem(`user_rating_${productId}`, rating.toString());
    window.dispatchEvent(new Event('rating-updated'));
  } catch (e) {
    console.error("Error saving review to localStorage", e);
  }

  // Save to Firestore for permanent and shared access across users
  saveReviewToFirestore({
    id: reviewId,
    productId,
    userId,
    name: newReview.name,
    rating,
    comment: newReview.comment,
    date: newReview.date
  }).catch(err => {
    console.error("Error saving review to Firestore background:", err);
  });

  return getProductRatingData(productId, lang);
}
