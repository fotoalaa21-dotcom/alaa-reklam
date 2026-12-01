import { auth } from './firebase';
import {
  saveReviewToFirestore,
  listenToAllStoreReviews,
  StoredProductReview,
} from './firebaseService';
import { PRODUCTS_DB } from './constants';
import { Lang, Product } from './types';
import { isMarketBestsellerProduct } from './utils/productPricingHelper';

export interface Review {
  id: string;
  productId?: string;
  userId?: string;
  name: string;
  rating: number;
  comment: string;
  date: string;
  role?: string;
  serviceName?: string;
  city?: string;
  image?: string;
  isMock?: boolean;
}

export interface RatingData {
  average: number;
  count: number;
  userRating: number | null;
  reviews: Review[];
}

export interface StoreTestimonialItem {
  id: string;
  name: string;
  role: string;
  service: string;
  city: string;
  text: string;
  stars: number;
  date: string;
  isFirestoreVerified: boolean;
}

// Live in-memory cache of Firestore reviews synced across all visitors
let globalReviewsCache: StoredProductReview[] = [];
let reviewsByProductMap: Map<string, Review[]> = new Map();
let globalSyncUnsubscribe: (() => void) | null = null;

function hashString(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/**
 * Granular, exact product sub-types representing ONLY the most popular,
 * high-turnover commercial products in the Turkish print & signage market.
 * Every review inside each pool strictly describes THAT exact product—never a different item.
 */
type ExactProductSubType =
  | 'letters_3d'
  | 'neon_led'
  | 'lightbox_sign'
  | 'flex_banner'
  | 'wall_logo'
  | 'window_vinyl'
  | 'nfc_card'
  | 'bizcard_vip'
  | 'bizcard_standard'
  | 'oil_change_card'
  | 'flyers_brochures'
  | 'menus'
  | 'stickers_labels'
  | 'fridge_magnets'
  | 'wet_wipes'
  | 'placemats'
  | 'paper_bags'
  | 'food_boxes'
  | 'coffee_cups'
  | 'stamps'
  | 'folders_envelopes'
  | 'receipt_books'
  | 'notebooks_agendas'
  | 'rollup_stands'
  | 'beach_flags'
  | 'office_flags'
  | 'apparel_uniforms'
  | 'mugs_thermos'
  | 'promo_pens_keychains'
  | 'dekota_plexi_uv';

interface CuratedReviewSeed {
  nameAr: string;
  nameTr: string;
  cityAr: string;
  cityTr: string;
  roleAr: string;
  roleTr: string;
  rating: number;
  date: string;
  commentAr: string;
  commentTr: string;
  commentEn: string;
}

const EXACT_PRODUCT_REVIEWS: Record<ExactProductSubType, CuratedReviewSeed[]> = {
  letters_3d: [
    {
      nameAr: 'أبو عمر الحمصي',
      nameTr: 'Ömer Kaya',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'صاحب مطعم ومشويات',
      roleTr: 'Restoran İşletmecisi',
      rating: 5,
      date: '2026-10-18',
      commentAr: 'فصّلنا عندهم حروف بارزة مضيئة لواجهة المطعم، الإضاءة الليلية قوية ومتجانسة وتشطيب الحواف نظيف جداً بدون أي فراغات.',
      commentTr: 'Restoran cephemiz için ışıklı kutu harf yaptırdık, gece aydınlatması çok dengeli ve yan işçiliği tertemiz.',
      commentEn: 'Ordered 3D illuminated channel letters for our restaurant facade—bright, even night glow and spotless edge finishing.',
    },
    {
      nameAr: 'م. طارق الشامي',
      nameTr: 'Tarık Demir',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'مدير مكتب عقاري',
      roleTr: 'Emlak Ofisi Müdürü',
      rating: 5,
      date: '2026-09-27',
      commentAr: 'تقفيل الحروف ممتاز ولمعانها على الواجهة طلع أفخم من المتوقع، وصلت مغلفة بحماية كاملة مع المحول ومخطط التركيب.',
      commentTr: 'Kutu harflerin işçiliği ve parlaklığı beklediğimizden bile iyi çıktı, adaptörü ve montaj şablonuyla eksiksiz ulaştı.',
      commentEn: 'Sharp finish on the 3D letters—arrived well crated with power supply and mounting template ready to install.',
    },
    {
      nameAr: 'حسام الدين العلي',
      nameTr: 'Hüsamettin Arslan',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'صاحب متجر حلويات',
      roleTr: 'Tatlı & Pastane Sahibi',
      rating: 5,
      date: '2026-09-11',
      commentAr: 'التزام دقيق بمقاس الحروف وسماكتها، وأرسلوا لنا معاينة قبل القص للتأكد من تناسق الخط على الواجهة.',
      commentTr: 'Harf ölçüleri ve derinliği tam istediğimiz gibi oldu, kesim öncesi onay almamız büyük güven verdi.',
      commentEn: 'Exact letter sizing and depth, with a clear layout preview confirmed before fabrication.',
    },
    {
      nameAr: 'مهند الحلبي',
      nameTr: 'Murat Çelik',
      cityAr: 'بورصة',
      cityTr: 'Bursa',
      roleAr: 'صاحب صالون تجميل',
      roleTr: 'Güzellik Merkezi',
      rating: 4,
      date: '2026-08-24',
      commentAr: 'الإضاءة واضحة جداً بالليل وسهولة التركيب ممتازة، الشحن تأخر نصف يوم بسبب شركة النقل لكن الحروف وصلت سليمة تماماً.',
      commentTr: 'Gece görünürlüğü harika, kargo yarım gün gecikse de paketleme sağlam olduğu için sorunsuz teslim aldık.',
      commentEn: 'Great nighttime visibility and easy mounting; minor half-day courier delay aside, everything arrived intact.',
    },
    {
      nameAr: 'شركة النور التجارية',
      nameTr: 'Nur Ticaret',
      cityAr: 'أنقرة',
      cityTr: 'Ankara',
      roleAr: 'معرض أجهزة منزلية',
      roleTr: 'Beyaz Eşya Mağazası',
      rating: 5,
      date: '2026-08-05',
      commentAr: 'استخدمنا الحروف البارزة للفرع الجديد، مقاومة ممتازة للشمس والمطر والواجهة صارت واضحة من أول الشارع.',
      commentTr: 'Yeni şubemiz için yaptırdık, dış hava şartlarına dayanıklı ve caddenin başından hemen dikkat çekiyor.',
      commentEn: 'Installed on our new branch—weather-resistant build that stands out from down the street.',
    },
  ],

  neon_led: [
    {
      nameAr: 'كريم الأتاسي',
      nameTr: 'Kerim Yıldız',
      cityAr: 'أنطاليا',
      cityTr: 'Antalya',
      roleAr: 'صاحب كافيه مختص',
      roleTr: 'Butik Kafe Sahibi',
      rating: 5,
      date: '2026-10-14',
      commentAr: 'لوحة النيون السيليكون أعطت روحاً رائعة لجدار الكافيه، لون الإضاءة ناعم ومريح للعين ولا يسخن حتى مع التشغيل اليومي.',
      commentTr: 'Silikon neon LED tabela kafe duvarına harika bir hava kattı, ışık tonu çok hoş ve uzun saatler yansa da ısınmıyor.',
      commentEn: 'The silicone neon LED sign transformed our cafe wall—even, pleasant glow that stays cool during all-day use.',
    },
    {
      nameAr: 'ليان الحسن',
      nameTr: 'Liyan Hasan',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'صاحبة استوديو تجميل',
      roleTr: 'Güzellik Stüdyosu',
      rating: 5,
      date: '2026-09-22',
      commentAr: 'قصّ لوح الأكريليك الشفاف خلف النيون نظيف جداً والأسلاك مخفية بشكل مرتب، صارت أجمل زاوية للتصوير بالمحل.',
      commentTr: 'Şeffaf pleksi kesimi ve kablo gizlemesi çok düzenli yapılmış, mağazanın en çok fotoğraf çekilen köşesi oldu.',
      commentEn: 'Clean transparent acrylic backing and tidy wiring—instantly became our favorite photo spot.',
    },
    {
      nameAr: 'ماهر قصاب',
      nameTr: 'Mahir Kasap',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'صاحب مطعم برجر',
      roleTr: 'Burger Restoranı',
      rating: 5,
      date: '2026-08-30',
      commentAr: 'وصلت لوحة النيون جاهزة للتعليق مع المحول وعلبة التحكم بدرجة السطوع، تغليف محمي ممتاز ضد الصدمات.',
      commentTr: 'Adaptörü ve ışık kısma kumandasıyla montaja hazır geldi, darbe korumalı paketlemesi çok iyiydi.',
      commentEn: 'Delivered ready to hang with dimmer and power adapter included in protective foam packaging.',
    },
    {
      nameAr: 'سيف الدين مراد',
      nameTr: 'Seyfettin Murat',
      cityAr: 'إزمير',
      cityTr: 'İzmir',
      roleAr: 'محل حلويات وآيس كريم',
      roleTr: 'Dondurma & Tatlı Dükkanı',
      rating: 4,
      date: '2026-08-08',
      commentAr: 'إضاءة النيون قوية وتجذب الزبائن من خارج المحل، والتركيب ما أخذ أكثر من عشر دقائق.',
      commentTr: 'Neon parlaklığı dışarıdan bile çok net görünüyor, duvara asması on dakikadan kısa sürdü.',
      commentEn: 'Bright enough to catch attention from outside, and wall mounting took under ten minutes.',
    },
  ],

  lightbox_sign: [
    {
      nameAr: 'وسام البكور',
      nameTr: 'Vesam Bakır',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'صاحب صيدلية',
      roleTr: 'Eczane İşletmecisi',
      rating: 5,
      date: '2026-10-12',
      commentAr: 'توزيع الإضاءة داخل صندوق اللايت بوكس متساوي تماماً بدون أي بقع داكنة، والإطار الألمنيوم متين جداً.',
      commentTr: 'Lightbox içi LED dağılımı tamamen homojen, hiç gölge yapmıyor ve alüminyum kasası oldukça sağlam.',
      commentEn: 'Completely uniform LED backlighting with zero dark spots and a rigid aluminum frame.',
    },
    {
      nameAr: 'رامي الشهابي',
      nameTr: 'Rami Şihabi',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'متجر ملابس رجالية',
      roleTr: 'Erkek Giyim Mağazası',
      rating: 5,
      date: '2026-09-19',
      commentAr: 'ميزة تبديل الوجه المطبوع بسهولة وفرت علينا الكثير في عروض المواسم، وجودة الطباعة المضيئة عالية جداً.',
      commentTr: 'Ön baskı yüzeyinin kolay değiştirilebilmesi sezon kampanyalarında büyük pratiklik sağladı, ışık geçirgenliği harika.',
      commentEn: 'Easy graphic face replacement makes seasonal campaign swaps effortless, with vibrant backlit print quality.',
    },
    {
      nameAr: 'باسل قدور',
      nameTr: 'Barış Aydın',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'مركز صيانة هواتف',
      roleTr: 'Telefon Teknik Servis',
      rating: 5,
      date: '2026-08-26',
      commentAr: 'اللوحة المضيئة واضحة جداً من الجهتين في الشارع، والتركيب والتوصيل الكهربائي جاهزان بالكامل.',
      commentTr: 'Çift taraflı görünürlüğü sokaktan çok net, elektrik bağlantısı ve askı aparatları hazır geldi.',
      commentEn: 'Highly visible from both directions along the street, arriving pre-wired and ready to mount.',
    },
    {
      nameAr: 'عمران العبدالله',
      nameTr: 'Ümran Abdullah',
      cityAr: 'أنقرة',
      cityTr: 'Ankara',
      roleAr: 'صاحب كافيه',
      roleTr: 'Kafe İşletmecisi',
      rating: 4,
      date: '2026-07-29',
      commentAr: 'جودة الإضاءة والتقفيل ممتازة جداً مقارنة بالسعر، والمنتج وصل مطابق للمقاس المتفق عليه بدقة.',
      commentTr: 'Fiyatına göre aydınlatma ve kasa kalitesi çok başarılı, ölçü birebir tuttu.',
      commentEn: 'Strong frame build and bright illumination for the price, built to exact requested dimensions.',
    },
  ],

  flex_banner: [
    {
      nameAr: 'أبو خالد الديري',
      nameTr: 'Halit Diri',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'صاحب سوبرماركت',
      roleTr: 'Market Sahibi',
      rating: 5,
      date: '2026-10-16',
      commentAr: 'خامة الفلكس سميكة وتتحمل الشد، والألوان ظهرت واضحة ومشبعة جداً تحت الشمس بدون بهتان.',
      commentTr: 'Vinil branda oldukça kalın ve gergiye dayanıklı, renkler güneş altında bile çok canlı duruyor.',
      commentEn: 'Heavy-duty flex material that tensions cleanly with vivid, fade-resistant outdoor colors.',
    },
    {
      nameAr: 'ريما حاجي',
      nameTr: 'Rima Hacı',
      cityAr: 'أنقرة',
      cityTr: 'Ankara',
      roleAr: 'منظمة فعاليات ومعارض',
      roleTr: 'Etkinlik Organizatörü',
      rating: 5,
      date: '2026-09-24',
      commentAr: 'الشادر وصل جاهزاً بخياطة الحواف والحلقات المعدنية للشد مباشرة، سرعة تنفيذ ممتازة لموعد الافتتاح.',
      commentTr: 'Kenar dikişi ve kuşgözü halkaları eksiksiz hazırlandı, açılış tarihimize tam zamanında yetişti.',
      commentEn: 'Hemmed edges and metal eyelets came ready to hang—delivered right in time for our opening.',
    },
    {
      nameAr: 'فؤاد المحمد',
      nameTr: 'Fuat Muhammed',
      cityAr: 'بورصة',
      cityTr: 'Bursa',
      roleAr: 'معرض مفروشات',
      roleTr: 'Mobilya Mağazası',
      rating: 5,
      date: '2026-08-19',
      commentAr: 'الطباعة عالية الدقة حتى على المقاسات الكبيرة، والخطوط والصور واضحة بدون أي تشويش.',
      commentTr: 'Büyük ebatlarda bile baskı çözünürlüğü çok yüksek, yazılar ve görseller tertemiz.',
      commentEn: 'High-resolution print even at large dimensions—sharp typography and clear product visuals.',
    },
    {
      nameAr: 'سامر كنجو',
      nameTr: 'Samer Kenco',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'ورشة صيانة سيارات',
      roleTr: 'Oto Bakım Atölyesi',
      rating: 4,
      date: '2026-07-22',
      commentAr: 'سعر اقتصادي ممتاز وخامة تتحمل الهواء والمطر، وصلت ملفوفة بشكل مرتب بدون أي تجاعيد.',
      commentTr: 'Ekonomik fiyatlı ve hava şartlarına dayanıklı, rulo halinde kırışmadan teslim edildi.',
      commentEn: 'Great economical signage option that holds up to wind and rain, shipped neatly rolled.',
    },
  ],

  wall_logo: [
    {
      nameAr: 'د. سمر الخطيب',
      nameTr: 'Dr. Sema Korkmaz',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'عيادة أسنان',
      roleTr: 'Diş Kliniği',
      rating: 5,
      date: '2026-10-15',
      commentAr: 'شعار الاستقبال الداخلي على جدار العيادة طلع أنيقاً جداً والقص الليزري دقيق حتى في أدق تفاصيل الخط.',
      commentTr: 'Klinik resepsiyon duvarındaki logomuz çok zarif oldu, lazer kesim en ince çizgilerde bile kusursuz.',
      commentEn: 'Our reception wall logo looks sleek and refined, with precision laser cuts down to the finest detail.',
    },
    {
      nameAr: 'م. زيدان العلي',
      nameTr: 'Zeydan Ali',
      cityAr: 'أنقرة',
      cityTr: 'Ankara',
      roleAr: 'شركة هندسة ومقاولات',
      roleTr: 'Mimarlık & İnşaat Ofisi',
      rating: 5,
      date: '2026-09-18',
      commentAr: 'أرسلوا مع الشعار شابلون تركيب ورقي سهل علينا تثبيت كل حرف بمكانه الصحيح بالمليمتر على الجدار.',
      commentTr: 'Logo ile birlikte gelen kağıt montaj şablonu sayesinde tüm harfleri duvara milimetrik yerleştirdik.',
      commentEn: 'The included paper mounting template made aligning every single letter on the office wall effortless.',
    },
    {
      nameAr: 'نادر صباغ',
      nameTr: 'Nadir Sabbağ',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'مكتب استشارات تجارية',
      roleTr: 'Danışmanlık Ofisi',
      rating: 5,
      date: '2026-08-14',
      commentAr: 'خامة البليكسي واللمسة المعدنية أعطت مكتب الاستقبال فخامة واضحة، وكل ضيف يلاحظ دقة الشغل.',
      commentTr: 'Pleksi ve ayna yüzey kalitesi ofis girişine kurumsal bir prestij kattı, gelen herkes beğeniyor.',
      commentEn: 'Mirror-finish acrylic gave our reception desk an immediate executive upgrade.',
    },
    {
      nameAr: 'رهف السالم',
      nameTr: 'Rehaf Salim',
      cityAr: 'إزمير',
      cityTr: 'İzmir',
      roleAr: 'مركز تجميل وعناية',
      roleTr: 'Estetik Merkezi',
      rating: 4,
      date: '2026-07-25',
      commentAr: 'تطابق لون الشعار مع ديكور الاستقبال ممتاز، والتغليف كان محمياً بشكل جيد جداً أثناء الشحن.',
      commentTr: 'Logo tonu iç dekorasyonumuza tam uydu, kargoda çizilmemesi için koruyucu jelatinle gönderilmişti.',
      commentEn: 'Matched our interior decor cleanly and arrived with protective film preventing any scratches.',
    },
  ],

  window_vinyl: [
    {
      nameAr: 'رامي عيسى',
      nameTr: 'Rami Kılıç',
      cityAr: 'بورصة',
      cityTr: 'Bursa',
      roleAr: 'صاحب كافيه ومحمصة',
      roleTr: 'Kahve Kavurma & Kafe',
      rating: 5,
      date: '2026-10-10',
      commentAr: 'لاصق الواجهة الزجاجية خامته ممتازة وسهل التركيب بدون فقاعات، أعطى المحل مظهراً مرتباً جداً.',
      commentTr: 'Vitrin folyosu kaliteli ve hava kabarcığı bırakmadan kolayca uygulandı, cam cephe çok şık oldu.',
      commentEn: 'Quality window vinyl that went on smoothly without air bubbles and gave our storefront a crisp look.',
    },
    {
      nameAr: 'د. هاني معروف',
      nameTr: 'Dr. Hani Maruf',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'مركز بصريات وعيادة',
      roleTr: 'Optik & Klinik',
      rating: 5,
      date: '2026-09-14',
      commentAr: 'استخدمنا فينيل الزجاج المخرم والرملي لخصوصية المكاتب، يعزل الرؤية من الخارج ويسمح بدخول الإضاءة الطبيعية.',
      commentTr: 'Cam kumlama ve delikli folyo hem mahremiyet sağladı hem de gün ışığını kesmeden çok profesyonel durdu.',
      commentEn: 'Frosted/perforated glass vinyl gave our rooms clean privacy while keeping natural daylight flowing in.',
    },
    {
      nameAr: 'وليد الحلبي',
      nameTr: 'Velit Halebi',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'متجر إلكترونيات',
      roleTr: 'Elektronik Mağazası',
      rating: 5,
      date: '2026-08-21',
      commentAr: 'طباعة الفينيل للواجهة واضحة جداً ومقاومة للشمس والمطر، والقص مطابق لمقاس الزجاج بالضبط.',
      commentTr: 'Vitrin baskısı güneşe dayanıklı ve renkleri çok net, ölçüler cam bölmelerimize birebir uydu.',
      commentEn: 'Sun-resistant storefront vinyl print cut to exact window panel measurements.',
    },
    {
      nameAr: 'عادل طه',
      nameTr: 'Adil Taha',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'مكتب سياحي',
      roleTr: 'Turizm Ofisi',
      rating: 4,
      date: '2026-07-17',
      commentAr: 'ثبات اللاصق على البلور قوي جداً وسهل التنظيف، والنتيجة النهائية مرتبة وتلفت النظر.',
      commentTr: 'Cama tutunması çok iyi ve kolay temizleniyor, mağaza cephemiz düzenli bir görünüme kavuştu.',
      commentEn: 'Strong glass adhesion, easy to wipe clean, and sharp visual appeal from the street.',
    },
  ],

  nfc_card: [
    {
      nameAr: 'أنس بركات',
      nameTr: 'Enes Yılmaz',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'مصمم ديكور داخلي',
      roleTr: 'İç Mimar',
      rating: 5,
      date: '2026-10-20',
      commentAr: 'كرت الـ NFC شغال فوراً بمجرد ملامسة الآيفون أو الأندرويد بدون أي تطبيق، وطباعة الشعار عليه فخمة جداً.',
      commentTr: 'NFC kart hem iPhone hem Android telefonlarda uygulama gerekmeden anında okuyor, üzerindeki logo baskısı çok şık.',
      commentEn: 'Taps instantly on both iPhone and Android with no app required, and the printed logo looks super sleek.',
    },
    {
      nameAr: 'طارق المنصور',
      nameTr: 'Tarık Mansur',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'مستشار عقاري',
      roleTr: 'Gayrimenkul Danışmanı',
      rating: 5,
      date: '2026-09-29',
      commentAr: 'وفر عليّ توزيع مئات الكروت في المعارض؛ بلمسة واحدة يحفظ العميل رقمي وواتسابي وموقعي مع رمز QR احتياطي في الخلف.',
      commentTr: 'Fuarlarda büyük kolaylık sağladı; tek dokunuşla numaram ve WhatsApp bağlantım kaydediliyor, arka yüzde QR kod da var.',
      commentEn: 'Huge time-saver at expos—clients save my contact & WhatsApp in one tap, with a backup QR code on the back.',
    },
    {
      nameAr: 'ليندا خوري',
      nameTr: 'Linda Huri',
      cityAr: 'أنطاليا',
      cityTr: 'Antalya',
      roleAr: 'مديرة مبيعات',
      roleTr: 'Satış Müdürü',
      rating: 5,
      date: '2026-09-05',
      commentAr: 'جهزوا لي صفحة البيانات الرقمية بالكامل مع الكرت وشرحوا طريقة تعديل الروابط مستقبلاً بكل سهولة.',
      commentTr: 'Dijital profilimi kartla birlikte hazır kurup teslim ettiler, bilgilerimi istediğim zaman güncelleyebiliyorum.',
      commentEn: 'Delivered pre-programmed with my digital profile ready to go, and updating links anytime is super simple.',
    },
    {
      nameAr: 'معتصم الحديدي',
      nameTr: 'Mutasım Hadidi',
      cityAr: 'أنقرة',
      cityTr: 'Ankara',
      roleAr: 'شركة برمجيات',
      roleTr: 'Yazılım Şirketi',
      rating: 4,
      date: '2026-08-12',
      commentAr: 'خامة الكرت قوية ولا تتخدش بسهولة في المحفظة، واستجابة الشريحة سريعة جداً في كل الاجتماعات.',
      commentTr: 'Cüzdanda kolay çizilmeyen sağlam bir yüzeyi var, çip okuma hızı toplantılarda çok etkileyici.',
      commentEn: 'Durable scratch-resistant finish in the wallet and fast chip reading during client meetings.',
    },
  ],

  bizcard_vip: [
    {
      nameAr: 'محمود الدندشي',
      nameTr: 'Mahmut Şahin',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'شركة استيراد وتصدير',
      roleTr: 'İthalat & İhracat',
      rating: 5,
      date: '2026-10-21',
      commentAr: 'سماكة الكرت والملمس الفاخر مع البروز على الشعار أعطت البطاقة هيبة حقيقية، كل عميل يستلمها يمدح بجودتها.',
      commentTr: 'Kartın kalınlığı, dokusu ve logo üzerindeki özel detaylar gerçek bir prestij kattı; eline alan herkes soruyor.',
      commentEn: 'Heavy card weight and refined raised/foil logo detailing—every client comments on the quality.',
    },
    {
      nameAr: 'وليد سرحان',
      nameTr: 'Volkan Koç',
      cityAr: 'أنقرة',
      cityTr: 'Ankara',
      roleAr: 'مكتب محاماة',
      roleTr: 'Hukuk Bürosu',
      rating: 5,
      date: '2026-09-23',
      commentAr: 'كروت الفيزيت الملكية طلعت فخمة جداً ومناسبة لهوية مكتبنا، الحواف مقصوصة بدقة بدون أي شوائب.',
      commentTr: 'VIP kartvizitler ofisimizin kurumsal duruşuna tam yakıştı, kesim kenarları pürüzsüz ve çok şık.',
      commentEn: 'Executive VIP business cards that match our law office image—flawless trim and rich finish.',
    },
    {
      nameAr: 'هالة العظم',
      nameTr: 'Hale Azım',
      cityAr: 'إزمير',
      cityTr: 'İzmir',
      roleAr: 'مهندسة معمارية',
      roleTr: 'Mimar',
      rating: 5,
      date: '2026-09-02',
      commentAr: 'تناسق الطباعة الفاخرة مع درجات اللون الداكن ممتاز جداً وما فيه أي تلطيخ أو بهتان على الحواف.',
      commentTr: 'Koyu zemin baskısı ve özel efektler kusursuz tuttu, kenarlarda en ufak bir soyulma yok.',
      commentEn: 'Rich dark ink coverage with specialty finish—zero smudging or edge cracking.',
    },
    {
      nameAr: 'باسل التميمي',
      nameTr: 'Basil Temimi',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'مدير شركة مجوهرات',
      roleTr: 'Kuyumculuk İşletmesi',
      rating: 4,
      date: '2026-08-11',
      commentAr: 'فخامة الكرت تستحق السعر بكل جدارة، والكمية وصلت كاملة ومغلفة داخل علب كرتون مرتبة.',
      commentTr: 'Kalitesi fiyatını fazlasıyla hak ediyor, tüm adetler düzenli kutularda eksiksiz teslim edildi.',
      commentEn: 'Well worth the price for the luxury feel—delivered neatly packed in protective boxes.',
    },
  ],

  bizcard_standard: [
    {
      nameAr: 'رنا العقاد',
      nameTr: 'Rana Özdemir',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'مستشارة عقارية',
      roleTr: 'Gayrimenkul Danışmanı',
      rating: 5,
      date: '2026-10-17',
      commentAr: 'تطابق الألوان مع هويتنا البصرية ممتاز، والورق 350 غرام متين والقص نظيف جداً مع توصيل سريع.',
      commentTr: 'Kurumsal renklerimizle birebir uyum sağlandı, 350gr kağıt tok ve kesimi çok düzgün.',
      commentEn: 'Spot-on brand color accuracy on sturdy 350gsm card stock with crisp trimming and fast shipping.',
    },
    {
      nameAr: 'فراس الدباس',
      nameTr: 'Fırat Doğan',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'شركة شحن ولوجستيك',
      roleTr: 'Lojistik Firması',
      rating: 5,
      date: '2026-09-28',
      commentAr: 'الطباعة على الوجهين واضحة جداً حتى للخطوط الصغيرة وأرقام الهواتف والعنوان بدون أي تشويش.',
      commentTr: 'Çift yönlü baskıda en küçük yazılar, adres ve telefon numaraları bile cam gibi net çıktı.',
      commentEn: 'Double-sided print came out razor sharp even on small addresses and phone numbers.',
    },
    {
      nameAr: 'شادي مصري',
      nameTr: 'Şadi Aksoy',
      cityAr: 'بورصة',
      cityTr: 'Bursa',
      roleAr: 'معرض مفروشات',
      roleTr: 'Mobilya Mağazası',
      rating: 5,
      date: '2026-09-09',
      commentAr: 'ثاني مرة أعيد طلب نفس كروت العمل لأن السعر التجاري ممتاز والجودة ثابتة في كل طبعة.',
      commentTr: 'İkinci kez aynı kartvizitten sipariş verdim, hem fiyat avantajlı hem baskı standardı hep aynı.',
      commentEn: 'Reordered for the second time—consistent print quality and reliable commercial pricing.',
    },
    {
      nameAr: 'نور الهدى خليل',
      nameTr: 'Nur Halil',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'مسؤولة تسويق',
      roleTr: 'Pazarlama Uzmanı',
      rating: 5,
      date: '2026-08-19',
      commentAr: 'راجعوا معنا هوامش القص قبل الطباعة للتأكد إن الكتابة ما تنقص، وصلت الـ 1000 كرت مرتبة وممتازة.',
      commentTr: 'Baskı öncesi taşma paylarını kontrol edip onay aldılar, 1000 adet kartvizit tertemiz elimize ulaştı.',
      commentEn: 'Prepress checked our bleed margins before printing—all 1,000 cards arrived clean and accurate.',
    },
    {
      nameAr: 'خالد السيوفي',
      nameTr: 'Halit Seyfi',
      cityAr: 'أضنة',
      cityTr: 'Adana',
      roleAr: 'مكتب محاسبة',
      roleTr: 'Mali Müşavirlik',
      rating: 4,
      date: '2026-07-28',
      commentAr: 'السلوفان يحمي الكرت بشكل ممتاز وملمسه لطيف باليد، والتسليم تم خلال 3 أيام عمل.',
      commentTr: 'Selefon kaplaması kartı iyi koruyor ve elde güzel duruyor, 3 iş gününde teslim aldık.',
      commentEn: 'Protective lamination feels great in hand and delivered within three business days.',
    },
  ],

  oil_change_card: [
    {
      nameAr: 'أبو محمود الميكانيكي',
      nameTr: 'Mahmut Oto Servis',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'مركز صيانة وتغيير زيوت',
      roleTr: 'Oto Yağ & Bakım Merkezi',
      rating: 5,
      date: '2026-10-08',
      commentAr: 'كروت غيار الزيت ممتازة جداً؛ الورق يتحمل الكتابة بالقلم العادي بدون تلطيخ والثقب العلوي متين للتعليق داخل المحرك.',
      commentTr: 'Yağ değişim kartları üzerine tükenmez kalemle rahat yazılıyor ve askı deliği kopmuyor, çok kullanışlı.',
      commentEn: 'Easy to write mileage and date with a regular pen without smudging, and the hanger hole holds up well.',
    },
    {
      nameAr: 'بكر العلي',
      nameTr: 'Bekir Ali',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'مغسلة ومركز خدمة سيارات',
      roleTr: 'Oto Yıkama & Bakım',
      rating: 5,
      date: '2026-09-12',
      commentAr: 'طبعنا شعار الورشة وأرقام التواصل وجدول الكيلومترات بشكل مرتب جداً، والزبائن صاروا يرجعوا لنا بكل موعد صيانة.',
      commentTr: 'Servis logomuz, telefonumuz ve kilometre tablosu çok net basıldı; müşteriler bakım zamanında bizi hemen arıyor.',
      commentEn: 'Clear workshop logo, phone number, and mileage table—customers keep coming back for every service interval.',
    },
    {
      nameAr: 'إياد حلاق',
      nameTr: 'İyad Hallak',
      cityAr: 'بورصة',
      cityTr: 'Bursa',
      roleAr: 'ورشة صيانة سيارات',
      roleTr: 'Oto Tamir Atölyesi',
      rating: 4,
      date: '2026-08-03',
      commentAr: 'سعر ممتاز لكميات الـ 1000 كرت وسماكة الورق مناسبة جداً للعمل اليومي بالورشة.',
      commentTr: '1000 adet fiyatı gayet ekonomik ve kağıt kalınlığı atölye kullanımına tam uygun.',
      commentEn: 'Great bulk price for 1,000 cards with practical paper stock for daily garage use.',
    },
  ],

  flyers_brochures: [
    {
      nameAr: 'سامي القاسم',
      nameTr: 'Sami Kasım',
      cityAr: 'بورصة',
      cityTr: 'Bursa',
      roleAr: 'سوبرماركت ومواد غذائية',
      roleTr: 'Market İşletmesi',
      rating: 5,
      date: '2026-10-19',
      commentAr: 'نطبع عندهم بروشورات العروض الشهرية باستمرار، أفضل سعر لكميات الـ 5000 نسخة مع ألوان مشبعة وواضحة.',
      commentTr: 'Aylık indirim broşürlerimizi düzenli olarak burada bastırıyoruz; 5000 adet fiyatı ve renk canlılığı harika.',
      commentEn: 'We print our monthly campaign flyers here every month—great pricing for 5,000+ runs and vibrant colors.',
    },
    {
      nameAr: 'ياسر كمال',
      nameTr: 'Yaser Kemal',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'شركة سياحة وسفر',
      roleTr: 'Turizm Acentesi',
      rating: 5,
      date: '2026-09-26',
      commentAr: 'الفلايرات وصلت بجودة طباعة أوفست ممتازة وورق كوشيه لامع يبرز صور العروض بشكل جذاب جداً.',
      commentTr: 'El ilanları yüksek ofset kalitesinde ve parlak kuşe kağıtta basıldı, kampanya görselleri çok dikkat çekici.',
      commentEn: 'Offset quality on glossy coated paper made our travel campaign photos pop cleanly.',
    },
    {
      nameAr: 'مروان الطويل',
      nameTr: 'Mervan Tavil',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'صاحب مطعم وجبات سريعة',
      roleTr: 'Fast Food İşletmesi',
      rating: 5,
      date: '2026-09-03',
      commentAr: 'التزام تام بموعد التسليم قبل حملة التوزيع، والقص والطوي مرتبان بدون أي ميلان في النسخ.',
      commentTr: 'Dağıtım günümüzden önce tam zamanında teslim edildi, kesim ve kırım çizgileri kusursuz.',
      commentEn: 'Delivered ahead of our street distribution date with clean, straight trimming and folding.',
    },
    {
      nameAr: 'نادية الجبوري',
      nameTr: 'Nadiye Cuburi',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'مركز تعليمي ولغات',
      roleTr: 'Dil ve Eğitim Merkezi',
      rating: 4,
      date: '2026-08-14',
      commentAr: 'الطباعة وجهين واضحة والورق سمكه ممتاز للتوزيع، والكمية وصلت كاملة داخل كراتين محكمة.',
      commentTr: 'Çift yön baskı çok net ve kağıt gramajı dağıtım için ideal, koliler sağlam paketlenmişti.',
      commentEn: 'Crisp double-sided print on ideal paper weight, delivered neatly packed in sturdy cartons.',
    },
  ],

  menus: [
    {
      nameAr: 'أحمد العثمان',
      nameTr: 'Ahmet Osman',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'صاحب مطعم ومشويات',
      roleTr: 'Restoran İşletmecisi',
      rating: 5,
      date: '2026-10-16',
      commentAr: 'ألوان صور الأكلات في المنيو طلعت شهية جداً، وتغليف السلوفان يحمي الصفحات من الماء والزيوت والتنظيف اليومي.',
      commentTr: 'Menüdeki yemek fotoğraflarının renkleri çok canlı çıktı, selefon kaplama günlük silmeye ve lekelere karşı dayanıklı.',
      commentEn: 'Appetizing food photo reproduction and protective lamination that stands up to daily table wiping.',
    },
    {
      nameAr: 'جهاد المصري',
      nameTr: 'Cihat Mısır',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'مدير كافيه ولاونج',
      roleTr: 'Kafe & Lounge Müdürü',
      rating: 5,
      date: '2026-09-18',
      commentAr: 'سماكة الورق والتجليد ممتازة، صار للمنيوهات شهرين على الطاولات ولسا شكلها جديد كأنها اليوم مطبوعة.',
      commentTr: 'Kağıt kalınlığı ve ciltlemesi çok sağlam, iki aydır masalarda kullanılmasına rağmen ilk günkü gibi duruyor.',
      commentEn: 'Sturdy stock and solid binding—two months of busy table service and the menus still look brand new.',
    },
    {
      nameAr: 'لؤي الصباغ',
      nameTr: 'Lüey Sabbağ',
      cityAr: 'أنطاليا',
      cityTr: 'Antalya',
      roleAr: 'مطعم مأكولات بحرية',
      roleTr: 'Deniz Ürünleri Restoranı',
      rating: 5,
      date: '2026-08-27',
      commentAr: 'طبعنا منيوهات الطاولة مع رمز QR مدمج واضح وسهل المسح، والتصميم والطباعة كانوا متناسقين جداً.',
      commentTr: 'Masalar için QR kodlu menü bastırdık; kodlar anında okunuyor, baskı ve kırım kalitesi harika.',
      commentEn: 'Table menus printed with crisp, easy-to-scan QR codes and sharp typography throughout.',
    },
    {
      nameAr: 'رغد العلي',
      nameTr: 'Raghad Ali',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'صاحبة متجر حلويات وكريب',
      roleTr: 'Tatlı & Krep Kafe',
      rating: 4,
      date: '2026-07-31',
      commentAr: 'الخطوط والأسعار واضحة جداً للقراءة، وخدمة تعديل الأسعار قبل الطباعة كانت سريعة ومريحة.',
      commentTr: 'Yazı tipleri ve fiyatlar çok okunaklı, baskı öncesi son fiyat güncellemelerimizi hemen işlediler.',
      commentEn: 'Very legible typography and pricing layout, with fast last-minute text edits before printing.',
    },
  ],

  stickers_labels: [
    {
      nameAr: 'سارة النجار',
      nameTr: 'Sare Öztürk',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'علامة مستحضرات طبيعية',
      roleTr: 'Doğal Kozmetik Markası',
      rating: 5,
      date: '2026-10-19',
      commentAr: 'ستيكرات العبوات ثباتها ممتاز وما تتقشر، والقص الدقيق على الحواف أعطى منتجاتنا شكلاً احترافياً على الرف.',
      commentTr: 'Ürün etiketlerinin yapışkanlığı çok güçlü, özel kesim hatları milimetrik ve ambalajlarımıza çok şık durdu.',
      commentEn: 'Strong label adhesion with millimeter-accurate die cuts that elevated our jars on the shelf.',
    },
    {
      nameAr: 'عبدالله الزعبي',
      nameTr: 'Abdullah Çetin',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'معمل بهارات ومواد غذائية',
      roleTr: 'Gıda & Baharat Üreticisi',
      rating: 5,
      date: '2026-09-25',
      commentAr: 'طبعنا 5000 ملصق للعبوات، اللصق ثابت حتى داخل البراد والألوان والمكونات الصغيرة واضحة تماماً.',
      commentTr: '5000 adet kavanoz etiketi bastırdık, soğuk dolapta bile kalkma yapmadı ve içerik yazıları tertemiz.',
      commentEn: 'Printed 5,000 jar labels—stays firmly adhered even in cold storage and small ingredient text is crystal clear.',
    },
    {
      nameAr: 'ليلى حسن',
      nameTr: 'Leyla Güneş',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'مشروع عطور وهدايا',
      roleTr: 'Parfüm & Hediye Butiği',
      rating: 5,
      date: '2026-09-04',
      commentAr: 'الستيكرات طلعت راقية جداً على عبوات الزجاج وسهلة النزع من الورقة أثناء التغليف اليومي.',
      commentTr: 'Cam şişelerde çok şık durdu, tabakadan kolay soyulduğu için paketleme hızımızı artırdı.',
      commentEn: 'Looked refined on our glass bottles and kiss-cut backing made daily packing much faster.',
    },
    {
      nameAr: 'مروان شيخو',
      nameTr: 'Mervan Polat',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'متجر إلكتروني',
      roleTr: 'E-Ticaret Mağazası',
      rating: 5,
      date: '2026-07-18',
      commentAr: 'استخدمنا ملصقات الشعار لإغلاق الطرود والعلب، سعر اقتصادي ممتاز للكميات ونتيجة مرتبة.',
      commentTr: 'Kargo kutusu kapatma etiketi olarak kullanıyoruz, toplu alımda çok ekonomik ve baskısı net.',
      commentEn: 'Great bulk value for branded parcel-sealing stickers with crisp logo reproduction.',
    },
    {
      nameAr: 'خالد الموصلي',
      nameTr: 'Halit Erdem',
      cityAr: 'أنقرة',
      cityTr: 'Ankara',
      roleAr: 'شركة تعبئة وتغليف',
      roleTr: 'Ambalaj & Gıda Firması',
      rating: 4,
      date: '2026-07-05',
      commentAr: 'تناسق الألوان بين كل دفعة ممتاز، والكمية وصلت كاملة بدون أي هدر في القص.',
      commentTr: 'Her partide renk tonu tutarlı geliyor, kesim kayması olmadan eksiksiz teslim edildi.',
      commentEn: 'Consistent color matching across batches with accurate die cutting and zero waste.',
    },
  ],

  fridge_magnets: [
    {
      nameAr: 'أبو طارق الشامي',
      nameTr: 'Tarık Şami',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'مطعم توصيل ومشويات',
      roleTr: 'Paket Servis Restoranı',
      rating: 5,
      date: '2026-10-13',
      commentAr: 'قوة المغناطيس ممتازة ويمسك بالبراد بقوة بدون ما ينزلق، وأرقام التوصيل واضحة ومقروءة من بعيد.',
      commentTr: 'Mıknatıs tutuşu oldukça güçlü, dolaptan kaymıyor ve sipariş telefon numaralarımız çok net okunuyor.',
      commentEn: 'Strong magnetic grip that never slides down fridge doors, with clear delivery phone numbers.',
    },
    {
      nameAr: 'حسين العلي',
      nameTr: 'Hüseyin Ali',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'شركة توزيع مياه وغاز',
      roleTr: 'Su & Tüp Dağıtım Bayii',
      rating: 5,
      date: '2026-09-17',
      commentAr: 'أفضل دعاية مستمرة لعملنا؛ وزعنا 2000 مغناطيس براد والطلبات الهاتفية زادت بشكل ملحوظ، والطباعة اللامعة ممتازة.',
      commentTr: 'İşimiz için en kalıcı reklam; 2000 adet dağıttık, telefon siparişlerimiz belirgin şekilde arttı.',
      commentEn: 'Best lasting promotion for delivery service—distributed 2,000 glossy magnets and phone orders jumped.',
    },
    {
      nameAr: 'سالم الصالح',
      nameTr: 'Salim Salih',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'مصبغة ومغسلة سجاد',
      roleTr: 'Halı Yıkama Merkezi',
      rating: 5,
      date: '2026-08-22',
      commentAr: 'القص نظيف والطباعة محمية بطبقة سلوفان ما تتأثر برطوبة المطبخ، وسعر الـ 1000 قطعة مناسب جداً.',
      commentTr: 'Selefon kaplaması mutfak neminden etkilenmiyor, kesim temiz ve 1000 adet fiyatı gayet uygun.',
      commentEn: 'Laminated surface resists kitchen humidity with clean edge cuts and competitive 1,000-piece pricing.',
    },
    {
      nameAr: 'نادر الحلبي',
      nameTr: 'Nadir Halebi',
      cityAr: 'بورصة',
      cityTr: 'Bursa',
      roleAr: 'صيدلية ومستلزمات طبية',
      roleTr: 'Eczane',
      rating: 4,
      date: '2026-07-29',
      commentAr: 'جودة الألوان والقص ممتازة ووصلت مرتبة داخل كرتون متين، وسنعيد الطلب قريباً.',
      commentTr: 'Baskı renkleri ve kesim kalitesi çok iyi, sağlam kutuda ulaştı, tekrar sipariş vereceğiz.',
      commentEn: 'Crisp colors and clean cutting, packed neatly—will definitely reorder.',
    },
  ],

  wet_wipes: [
    {
      nameAr: 'أبو أنس الحلواني',
      nameTr: 'Enes Restoran',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'مطعم كباب ومشويات',
      roleTr: 'Kebap & Izgara Restoranı',
      rating: 5,
      date: '2026-10-17',
      commentAr: 'رائحة المناديل المعطرة منعشة جداً والمنديل الداخلي رطب وسميك، وطباعة شعار المطعم على الغلاف واضحة ومرتبة.',
      commentTr: 'Islak mendillerin kokusu çok ferah, iç havlusu dolgun ve dış ambalajdaki logo baskımız tertemiz.',
      commentEn: 'Refreshing fragrance, nicely moist inner wipe, and crisp restaurant logo printing on every sachet.',
    },
    {
      nameAr: 'بسام الديري',
      nameTr: 'Bessam Diri',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'سلسلة مطاعم شاورما وبروستد',
      roleTr: 'Döner & Fast Food Zinciri',
      rating: 5,
      date: '2026-09-21',
      commentAr: 'إغلاق المغلف محكم وما ينشف المنديل أبداً حتى مع التخزين، والكمية وصلت كاملة بالكراتين.',
      commentTr: 'Paket sızdırmazlığı çok iyi, depoda beklese de kurumuyor; tüm koliler eksiksiz teslim edildi.',
      commentEn: 'Tight sachet sealing keeps every wipe fresh in storage, delivered cleanly in full cartons.',
    },
    {
      nameAr: 'عمران حاجي',
      nameTr: 'Ümran Hacı',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'مطعم مأكولات بحرية',
      roleTr: 'Balık Restoranı',
      rating: 5,
      date: '2026-08-29',
      commentAr: 'المناديل المعطرة بالشعار ضرورية جداً لطاولات السمك والطلبات الخارجية، جودتها عالية ورائحتها تعجب كل الزبائن.',
      commentTr: 'Balık servisi ve paket siparişlerde logolu ıslak mendil olmazsa olmazımız; kalitesi ve kokusu çok beğeniliyor.',
      commentEn: 'Essential for seafood dining and delivery orders—guests consistently love the fresh scent and quality.',
    },
    {
      nameAr: 'يوسف القاضي',
      nameTr: 'Yusuf Kadı',
      cityAr: 'أنقرة',
      cityTr: 'Ankara',
      roleAr: 'كافيه ومطعم',
      roleTr: 'Kafe & Bistro',
      rating: 4,
      date: '2026-08-06',
      commentAr: 'طباعة الشعار وألوانه على غلاف المنديل ممتازة جداً، والسعر للكميات التجارية منافس فعلاً.',
      commentTr: 'Ambalaj baskısı net ve renkler canlı, toplu sipariş fiyatı piyasaya göre oldukça avantajlı.',
      commentEn: 'Sharp sachet print and competitive wholesale pricing for high-volume restaurant orders.',
    },
  ],

  placemats: [
    {
      nameAr: 'إياد بكور',
      nameTr: 'İyad Bakır',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'مطعم وجبات سريعة',
      roleTr: 'Fast Food Restoranı',
      rating: 5,
      date: '2026-10-15',
      commentAr: 'مفارش الطاولات الورقية وصلت بمقاس مطابق تماماً لصواني التقديم، والورق نظيف والطباعة واضحة بدون رائحة حبر.',
      commentTr: 'Amerikan servisler tepsilerimize tam ölçüde geldi; kağıdı temiz, kokusuz ve baskısı çok net.',
      commentEn: 'Paper placemats fit our serving trays perfectly—clean food-safe paper with crisp, odor-free ink.',
    },
    {
      nameAr: 'طارق النعيمي',
      nameTr: 'Tarık Naimi',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'مطعم ومقهى عائلي',
      roleTr: 'Aile Restoranı & Kafe',
      rating: 5,
      date: '2026-09-16',
      commentAr: 'استفدنا من مفرش الطاولة لطباعة الشعار وأشهر الأصناف ورمز QR المنيو، أعطى الطاولة ترتيباً ونظافة فورية.',
      commentTr: 'Amerikan servis üzerine logomuzu ve QR menümüzü bastırdık; masalara hem hijyen hem kurumsal şıklık kattı.',
      commentEn: 'Printed our logo and QR menu right on the placemats—instant table hygiene and branded polish.',
    },
    {
      nameAr: 'زياد خليل',
      nameTr: 'Ziyat Halil',
      cityAr: 'بورصة',
      cityTr: 'Bursa',
      roleAr: 'مطعم فطور ومخبوزات',
      roleTr: 'Kahvaltı & Fırın',
      rating: 5,
      date: '2026-08-23',
      commentAr: 'خامة الورق ممتازة وما تتمزق بسهولة أثناء الخدمة، ومرتبة بربطات نظيفة تسهل التخزين في المطبخ.',
      commentTr: 'Kağıt dokusu servis sırasında kolay yırtılmıyor, düzenli paketler halinde geldiği için depolaması çok rahat.',
      commentEn: 'Reliable paper stock that holds up during service and arrives neatly bundled for easy kitchen storage.',
    },
    {
      nameAr: 'مازن الصالح',
      nameTr: 'Mazen Salih',
      cityAr: 'أنطاليا',
      cityTr: 'Antalya',
      roleAr: 'كافيه ومطعم برجر',
      roleTr: 'Burger & Kafe',
      rating: 4,
      date: '2026-07-27',
      commentAr: 'الطباعة واضحة وسعر الكميات التجارية ممتاز جداً، نعيد الطلب منهم كل شهرين.',
      commentTr: 'Baskı kalitesi temiz ve toplu alım fiyatı çok makul, iki ayda bir düzenli yeniliyoruz.',
      commentEn: 'Clean printing at a very fair bulk rate—we reorder every two months.',
    },
  ],

  paper_bags: [
    {
      nameAr: 'هبة طه',
      nameTr: 'Hibe Taha',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'بوتيك أزياء نسائية',
      roleTr: 'Kadın Giyim Butiği',
      rating: 5,
      date: '2026-10-18',
      commentAr: 'الحقائب الكرتونية متينة جداً والحبل والقاعدة السفلية يتحملان الوزن براحة، والزبونات يحتفظن بالحقيبة من جمالها.',
      commentTr: 'Karton çantalar oldukça tok ve taban takviyesi sağlam, müşterilerimiz şıklığından dolayı tekrar kullanıyor.',
      commentEn: 'Sturdy bags with reinforced bottoms and durable handles—customers actually keep and reuse them.',
    },
    {
      nameAr: 'عمر الجاسم',
      nameTr: 'Ömer Casım',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'محمصة قهوة ومكسرات',
      roleTr: 'Kuruyemiş & Kahve',
      rating: 5,
      date: '2026-09-22',
      commentAr: 'أكياس التغليف المطبوعة بالشعار متقنة بالتقفيل والمقاس، وألوان الشعار ظهرت واضحة ومتناسقة على كل القطع.',
      commentTr: 'Logolu çantaların yapıştırma işçiliği ve ölçüsü tam istediğimiz gibi, tüm adetlerde baskı tonu aynı.',
      commentEn: 'Clean glue seams, exact sizing, and uniform logo print across the entire batch.',
    },
    {
      nameAr: 'زياد الحلواني',
      nameTr: 'Ziyat Usta',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'متجر حلويات وبقلاوة',
      roleTr: 'Baklava & Tatlı Mağazası',
      rating: 5,
      date: '2026-09-01',
      commentAr: 'قاعدة الكيس عريضة وتتحمل علب الحلويات الثقيلة بدون ما يتمزق المقبض، شغل نظيف فعلاً.',
      commentTr: 'Geniş tabanı ağır tatlı kutularını rahatlıkla taşıyor ve sapları hiç kopmuyor, çok kaliteli işçilik.',
      commentEn: 'Wide sturdy base carries heavy pastry boxes effortlessly without handle tear.',
    },
    {
      nameAr: 'رشا العبدالله',
      nameTr: 'Raşa Abdullah',
      cityAr: 'أنقرة',
      cityTr: 'Ankara',
      roleAr: 'متجر إكسسوارات وهدايا',
      roleTr: 'Aksesuar & Hediye Mağazası',
      rating: 4,
      date: '2026-08-10',
      commentAr: 'شكل الحقيبة مع طباعة شعار المتجر رفع قيمة التقديم للزبائن، وصلت مطوية ومغلفة بشكل آمن.',
      commentTr: 'Mağaza logomuzla çok şık bir sunum oldu, düzgün kolilenmiş ve hasarsız şekilde teslim aldık.',
      commentEn: 'Elevated our retail presentation immediately and arrived flat-packed in clean, sturdy cartons.',
    },
  ],

  food_boxes: [
    {
      nameAr: 'أبو زياد الحلواني',
      nameTr: 'Ziyat Pastanesi',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'حلويات وبقلاوة',
      roleTr: 'Baklava & Tatlı Üreticisi',
      rating: 5,
      date: '2026-10-15',
      commentAr: 'العلب الكرتونية سميكة وسهلة التطبيق والتقفيل أثناء ضغط العمل، وطباعة الشعار الخارجي فخمة وواضحة.',
      commentTr: 'Kutular yoğun saatlerde çok hızlı katlanıyor, kartonu tok ve dış logo baskısı son derece şık.',
      commentEn: 'Sturdy board that folds quickly during rush hours, with sharp exterior branding.',
    },
    {
      nameAr: 'مصطفى الشعار',
      nameTr: 'Mustafa Şaar',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'مطعم بيتزا ووجبات سريعة',
      roleTr: 'Pizza & Fast Food',
      rating: 5,
      date: '2026-09-19',
      commentAr: 'العلب تحافظ على حرارة الوجبة وما تتشرب الزيت أو تتلين أثناء التوصيل، والكرتون صحي ونظيف.',
      commentTr: 'Kutular sıcağı iyi koruyor, yağ geçirip yumuşamıyor; gıdaya uygun tertemiz üretim.',
      commentEn: 'Holds heat nicely during delivery without getting soggy—clean, food-safe cardboard.',
    },
    {
      nameAr: 'مازن الصالح',
      nameTr: 'Mazen Salih',
      cityAr: 'أنطاليا',
      cityTr: 'Antalya',
      roleAr: 'متجر شوكولا ومنتجات تجارية',
      roleTr: 'Çikolata & Ambalaj Mağazası',
      rating: 5,
      date: '2026-08-25',
      commentAr: 'خطوط الطي والقفل محكمة ومطابقة للمقاس المطلوب بالمليمتر، ورفعت شكل المنتج بالتصوير والتغليف.',
      commentTr: 'Kırım ve kilit yerleri milimetrik oturuyor, ürün sunumumuzun kalitesini belirgin şekilde yükseltti.',
      commentEn: 'Precise crease lines and tight locking tabs—instantly upgraded our product packaging.',
    },
    {
      nameAr: 'كريم درويش',
      nameTr: 'Kerim Derviş',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'مشروع تجارة إلكترونية',
      roleTr: 'E-Ticaret İşletmesi',
      rating: 4,
      date: '2026-07-30',
      commentAr: 'متانة الكرتون ممتازة لتحمل الشحن بين الولايات، والطباعة الخارجية واضحة ومرتبة.',
      commentTr: 'Şehirlerarası kargoya dayanıklı sağlam karton kalitesi, dış baskı da gayet net.',
      commentEn: 'Strong cardboard that protects items through intercity shipping with crisp logo print.',
    },
  ],

  coffee_cups: [
    {
      nameAr: 'حنين الخوري',
      nameTr: 'Hanin Huri',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'صاحبة كافيه ومحمصة',
      roleTr: 'Kahve Dükkanı Sahibi',
      rating: 5,
      date: '2026-10-11',
      commentAr: 'تغليف القهوة والمشروبات الساخنة ممتاز وما في أي تسريب أو تغيّر في الطعم، وطباعة الشعار بارزة وأنيقة.',
      commentTr: 'Sıcak içeceklerde hiç sızdırma veya koku yapmıyor, üzerindeki logo baskısı çok net ve şık.',
      commentEn: 'Zero leaks or odor with hot beverages, and crisp, standout logo printing.',
    },
    {
      nameAr: 'بشار السعيد',
      nameTr: 'Beşar Sait',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'كافيه تيك أواي',
      roleTr: 'Take-Away Kafe',
      rating: 5,
      date: '2026-09-14',
      commentAr: 'الورق المقاوم للدهون والأكواب المطبوعة أعطت طلبات التوصيل هوية احترافية، والكميات وصلت مغلفة بشكل صحي.',
      commentTr: 'Paket servislerimizde marka kimliğimizi çok iyi yansıttı, hijyenik ambalajlarla eksiksiz ulaştı.',
      commentEn: 'Gave our takeaway orders a polished brand identity and arrived hygienically sealed.',
    },
    {
      nameAr: 'نديم العلي',
      nameTr: 'Nedim Ali',
      cityAr: 'إزمير',
      cityTr: 'İzmir',
      roleAr: 'مخبز ومقهى',
      roleTr: 'Fırın & Kafe',
      rating: 4,
      date: '2026-08-18',
      commentAr: 'خامة جيدة جداً وسعر مناسب للمقاهي، والتزام ممتاز بموعد التسليم.',
      commentTr: 'Kafeler için hem kaliteli hem ekonomik, tam söz verilen tarihte teslim edildi.',
      commentEn: 'Reliable cafe-grade quality at a fair commercial price, delivered right on schedule.',
    },
  ],

  stamps: [
    {
      nameAr: 'غيث الرشيد',
      nameTr: 'Gays Raşit',
      cityAr: 'أنقرة',
      cityTr: 'Ankara',
      roleAr: 'مدير شركة تجارية',
      roleTr: 'Şirket Müdürü',
      rating: 5,
      date: '2026-10-20',
      commentAr: 'الختم الأوتوماتيكي يطبع بوضوح تام من أول ضغطة بدون أي تلطيخ، حتى رقم الضريبة والعنوان الصغير مقروء بدقة.',
      commentTr: 'Otomatik kaşe tek basışta dağılma yapmadan cam gibi iz bırakıyor, vergi numarası ve küçük yazılar bile çok net.',
      commentEn: 'Crisp impression on the first stamp with zero smudging—even fine tax ID numbers read clearly.',
    },
    {
      nameAr: 'د. عمار الناصر',
      nameTr: 'Dr. Ömer Nasır',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'طبيب مختص',
      roleTr: 'Uzman Doktor',
      rating: 5,
      date: '2026-09-27',
      commentAr: 'آلية الختم سلسة وخفيفة بالاستخدام اليومي المتكرر، وتجهيزه وشحنه كان سريعاً جداً.',
      commentTr: 'Mekanizması günlük yoğun kullanımda çok rahat ve akıcı, aynı gün hazırlanıp kargoya verildi.',
      commentEn: 'Smooth self-inking action built for heavy daily stamping, produced and dispatched quickly.',
    },
    {
      nameAr: 'ياسمين الصباغ',
      nameTr: 'Yasemin Sabbağ',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'مكتب محاسبة واستشارات',
      roleTr: 'Muhasebe Ofisi',
      rating: 5,
      date: '2026-09-06',
      commentAr: 'طلبنا 4 أختام للشركة والفروع، الحبر مشبع وثابت وأرسلوا لنا صورة البروفة للموافقة قبل الحفر.',
      commentTr: 'Şirket ve şubelerimiz için 4 adet kaşe yaptırdık, baskı öncesi prova onayı alındı ve hepsi kusursuz çıktı.',
      commentEn: 'Ordered 4 company stamps—proof was confirmed before engraving and every stamp came out spotless.',
    },
    {
      nameAr: 'سامح الكردي',
      nameTr: 'Samih Kürdi',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'مؤسسة استيراد وتصدير',
      roleTr: 'Dış Ticaret Firması',
      rating: 4,
      date: '2026-08-09',
      commentAr: 'خامة جسم الختم متينة والحبر يكفي لآلاف الختمات، ممتاز للمعاملات والفواتير الرسمية.',
      commentTr: 'Gövdesi sağlam ve mürekkebi uzun ömürlü, resmi evrak ve faturalar için çok pratik.',
      commentEn: 'Solid casing and long-lasting ink pad—ideal for daily invoices and official documents.',
    },
  ],

  folders_envelopes: [
    {
      nameAr: 'بلال عارف',
      nameTr: 'Bilal Arif',
      cityAr: 'أنقرة',
      cityTr: 'Ankara',
      roleAr: 'شركة مقاولات وإنشاءات',
      roleTr: 'İnşaat Firması',
      rating: 5,
      date: '2026-10-14',
      commentAr: 'دقة الألوان مع الهوية الرسمية للشركة ممتازة، والورق والتشطيب أظهرا عقودنا ومراسلاتنا بمظهر احترافي راقٍ.',
      commentTr: 'Kurumsal kimlik renklerimiz birebir tuttu, sözleşme ve yazışmalarımızda şirketimize çok prestijli bir görünüm kattı.',
      commentEn: 'Exact corporate color consistency and crisp finishing that elevated our contracts and official correspondence.',
    },
    {
      nameAr: 'منى سليمان',
      nameTr: 'Mina Süleyman',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'أكاديمية تدريب واستشارات',
      roleTr: 'Eğitim & Danışmanlık',
      rating: 5,
      date: '2026-09-15',
      commentAr: 'سماكة الورق والقص متقنة جداً، ولا يوجد أي انحراف في الطي أو التغليف، استلمنا الكمية كاملة وفي الموعد.',
      commentTr: 'Kağıt gramajı ve kesim işçiliği çok temiz, kırım kayması olmadan tam zamanında teslim edildi.',
      commentEn: 'Heavy stock, sharp folds, and clean trimming delivered in full and on time.',
    },
    {
      nameAr: 'شركة الأفق العقارية',
      nameTr: 'Ufuk Gayrimenkul',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'مكتب استثمار عقاري',
      roleTr: 'Gayrimenkul Yatırım',
      rating: 5,
      date: '2026-08-20',
      commentAr: 'الجيب الداخلي ومكان الكرت مصممان بدقة لتقديم عروض الأسعار للعملاء بشكل أنيق ومنظم.',
      commentTr: 'Teklif dosyalarımızı müşterilere sunarken çok düzenli ve kurumsal duruyor, kalitesinden çok memnunuz.',
      commentEn: 'Neatly die-cut and practical for presenting client proposals with an executive finish.',
    },
    {
      nameAr: 'راشد الحسن',
      nameTr: 'Raşit Hasan',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'شركة شحن دولي',
      roleTr: 'Uluslararası Nakliyat',
      rating: 4,
      date: '2026-07-24',
      commentAr: 'جودة طباعة أوفست نظيفة وسعر مناسب جداً للكميات، سنتعامل معهم في كل مطبوعات المكتب.',
      commentTr: 'Ofset baskı kalitesi temiz ve adetli sipariş fiyatı çok makul, tüm ofis matbaamız için tercih ediyoruz.',
      commentEn: 'Clean offset printing and fair bulk rates for regular corporate stationery orders.',
    },
  ],

  receipt_books: [
    {
      nameAr: 'أبو سعيد التجاري',
      nameTr: 'Sait Ticaret',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'تجارة جملة ومواد بناء',
      roleTr: 'Toptan Yapı Malzemeleri',
      rating: 5,
      date: '2026-10-09',
      commentAr: 'الورق المكربن ينسخ على النسخة الثانية والثالثة بوضوح ممتاز بدون الحاجة للضغط الزائد، والترقيم التسلسلي مضبوط 100%.',
      commentTr: 'Otokopili sayfalar bastırmaya gerek kalmadan alt nüshalara net geçiyor, seri numaralandırma hatasız.',
      commentEn: 'Carbonless copies transfer cleanly onto duplicate sheets without heavy pressure, and sequential numbering is 100% accurate.',
    },
    {
      nameAr: 'نضال العبدالله',
      nameTr: 'Nidal Abdullah',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'شركة نقل وشحن',
      roleTr: 'Kargo & Lojistik',
      rating: 5,
      date: '2026-09-10',
      commentAr: 'التخريم (التقطيع) سهل ونظيف عند فصل الإيصال للزبون، والتجليد متين يتحمل الاستخدام اليومي في المستودع.',
      commentTr: 'Perforajlı koparma çizgisi çok düzgün, cilt sağlamlığı depo ve saha kullanımına tam dayanıyor.',
      commentEn: 'Clean perforation tears effortlessly for customer receipts, with sturdy binding for daily field use.',
    },
    {
      nameAr: 'د. عمار الناصر',
      nameTr: 'Dr. Ömer Nasır',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'مركز طبي وعيادات',
      roleTr: 'Tıp Merkezi',
      rating: 4,
      date: '2026-08-04',
      commentAr: 'تنظيم الجدول وطباعة الشعار وأرقام التواصل واضحة جداً، والتسليم كان سريعاً ومنظماً.',
      commentTr: 'Tablo düzeni ve firma bilgilerimiz çok net basılmış, hızlı ve düzenli teslimat yapıldı.',
      commentEn: 'Clean table layout and sharp header printing with fast, organized delivery.',
    },
  ],

  notebooks_agendas: [
    {
      nameAr: 'بشار النابلسي',
      nameTr: 'Beşar Nablusi',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'مدير شركة تقنية',
      roleTr: 'Teknoloji Şirketi',
      rating: 5,
      date: '2026-10-14',
      commentAr: 'الغلاف فخم وحفر الشعار عليه دقيق جداً، وجودة الورق الداخلي ناعمة ومريحة للكتابة اليومية.',
      commentTr: 'Kapak kalitesi ve logo uygulaması çok şık, iç sayfa kağıdı günlük not almak için oldukça pürüzsüz.',
      commentEn: 'Refined cover finish with crisp logo detailing and smooth interior pages for daily note-taking.',
    },
    {
      nameAr: 'سلمان يوسف',
      nameTr: 'Selman Yusuf',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'مكتب استشارات مالية',
      roleTr: 'Finansal Danışmanlık',
      rating: 5,
      date: '2026-09-11',
      commentAr: 'وزعنا الدفاتر المطبوعة بشعارنا على العملاء في الاجتماعات، لاقت إعجاباً كبيراً وكانت هدية عملية ومرتبة.',
      commentTr: 'Toplantılarda müşterilerimize logolu defterlerimizden hediye ettik, hem pratik hem çok kurumsal bir izlenim bıraktı.',
      commentEn: 'Distributed our branded notebooks during client meetings—practical, well-bound, and warmly received.',
    },
    {
      nameAr: 'دينا الشامي',
      nameTr: 'Dina Şami',
      cityAr: 'أنقرة',
      cityTr: 'Ankara',
      roleAr: 'مسؤولة موارد بشرية',
      roleTr: 'İnsan Kaynakları',
      rating: 4,
      date: '2026-08-07',
      commentAr: 'طباعة الشعار على كل صفحة وعلى الغلاف نظيفة تماماً، والتغليف وصل مرتباً بدون أي ثني في الزوايا.',
      commentTr: 'Hem kapak hem iç sayfa logo baskısı çok temiz, köşeleri ezilmeden sağlam paketle ulaştı.',
      commentEn: 'Clean cover and page branding, packed carefully with zero bent corners.',
    },
  ],

  rollup_stands: [
    {
      nameAr: 'مصطفى الحموي',
      nameTr: 'Mustafa Hamavi',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'مدير جناح معرض تجاري',
      roleTr: 'Fuar Katılımcısı',
      rating: 5,
      date: '2026-10-12',
      commentAr: 'ستاند الرول أب وصل قبل المعرض بيومين؛ الآلية الألمنيوم متينة جداً، الطباعة مشدودة بدون تموّج بالطرف، ويجي معه حقيبة حمل.',
      commentTr: 'Roll-up stand fuardan 2 gün önce ulaştı; alüminyum mekanizma sağlam, baskı kenarlardan kıvrılmıyor ve taşıma çantası dahil.',
      commentEn: 'Arrived two days before our expo—solid aluminum cassette, flat curl-free banner print, and carry bag included.',
    },
    {
      nameAr: 'سارة الدرويش',
      nameTr: 'Sare Derviş',
      cityAr: 'أنقرة',
      cityTr: 'Ankara',
      roleAr: 'منسقة فعاليات ومؤتمرات',
      roleTr: 'Kongre Organizatörü',
      rating: 5,
      date: '2026-09-19',
      commentAr: 'فتحه وتركيبه ياخد أقل من دقيقة، وثباته على الأرض ممتاز وألوان الطباعة واضحة تحت إضاءة القاعة.',
      commentTr: 'Kurulumu bir dakikadan kısa sürüyor, zeminde dengeli duruyor ve salon ışığında renkler çok canlı görünüyor.',
      commentEn: 'Sets up in under a minute, stands steady on exhibition floors, and colors stay vivid under venue lighting.',
    },
    {
      nameAr: 'ماجد الحلبي',
      nameTr: 'Macit Halebi',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'مدير مبيعات',
      roleTr: 'Satış Müdürü',
      rating: 5,
      date: '2026-08-25',
      commentAr: 'طلبنا 3 ستاندات لفروعنا، النابض الداخلي سلس والطباعة عالية الدقة وسعره مناسب جداً.',
      commentTr: 'Şubelerimiz için 3 adet sipariş verdik; sarım mekanizması akıcı ve baskı netliği mükemmel.',
      commentEn: 'Ordered three stands for our branches—smooth retractor spring and sharp high-res graphics.',
    },
    {
      nameAr: 'كريم العلي',
      nameTr: 'Kerim Ali',
      cityAr: 'إزمير',
      cityTr: 'İzmir',
      roleAr: 'شركة سياحة علاجية',
      roleTr: 'Sağlık Turizmi',
      rating: 4,
      date: '2026-07-21',
      commentAr: 'خفيف للحمل بين المعارض والتغليف كان ممتازاً وحمى القاعدة من أي خدش أثناء الشحن.',
      commentTr: 'Taşıması çok pratik, kargo paketlemesi özenli olduğu için kasa çiziksiz geldi.',
      commentEn: 'Easy to transport between events and packed securely to prevent any transit scuffs.',
    },
  ],

  beach_flags: [
    {
      nameAr: 'جمال السعيد',
      nameTr: 'Cemal Sait',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'معرض سيارات',
      roleTr: 'Oto Galeri',
      rating: 5,
      date: '2026-10-11',
      commentAr: 'أعلام الشاطئ (الريشة) مع القاعدة المملوءة بالماء ثابتة جداً حتى مع الهواء القوي، وألوان القماش ما بهتت بالشمس.',
      commentTr: 'Yelken bayraklar ve ağırlık bidonu rüzgarlı havalarda bile devrilmiyor, kumaş baskısı güneşte solmadı.',
      commentEn: 'Feather flags with water-weighted bases stay steady in strong wind and fabric colors stay vivid outdoors.',
    },
    {
      nameAr: 'أبو علاء المصري',
      nameTr: 'Alaa Mısır',
      cityAr: 'أنطاليا',
      cityTr: 'Antalya',
      roleAr: 'مطعم وكافيه على الشارع الرئيسي',
      roleTr: 'Ana Cadde Restoranı',
      rating: 5,
      date: '2026-09-14',
      commentAr: 'العلم لفت انتباه السيارات والمارة لمدخل المحل بشكل فوري، وتركيبه سهل جداً وخياطة القماش متينة.',
      commentTr: 'Caddeden geçenlerin dikkatini anında çekiyor, direk kurulumu kolay ve kumaş dikişleri oldukça sağlam.',
      commentEn: 'Immediately catches passing traffic on the main road—quick pole setup and reinforced stitching.',
    },
    {
      nameAr: 'سعيد الدرويش',
      nameTr: 'Sait Derviş',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'شركة تنظيم فعاليات',
      roleTr: 'Organizasyon Firması',
      rating: 5,
      date: '2026-08-20',
      commentAr: 'وصل طقم العلم كاملاً (القماش المطبوع + السارية + القاعدة)، وجودة الطباعة تظهر بوضوح من الجهتين.',
      commentTr: 'Kumaş, direk ve bidon tam takım olarak geldi; baskı çift taraftan da canlı şekilde okunuyor.',
      commentEn: 'Delivered as a complete kit (printed flag, pole, and base) with vibrant through-print visibility.',
    },
    {
      nameAr: 'وليد خوري',
      nameTr: 'Velit Huri',
      cityAr: 'بورصة',
      cityTr: 'Bursa',
      roleAr: 'محطة خدمة وغسيل سيارات',
      roleTr: 'Oto Servis & Yıkama',
      rating: 4,
      date: '2026-07-16',
      commentAr: 'عملي جداً أمام المحل ويمكن إدخاله وإخراجه يومياً بسهولة، والسعر ممتاز مقابل الجودة.',
      commentTr: 'Her gün içeri alıp çıkarması çok pratik, kalite ve fiyat dengesi gayet iyi.',
      commentEn: 'Very practical for daily sidewalk setup and teardown at a solid price.',
    },
  ],

  office_flags: [
    {
      nameAr: 'نايف العبدالله',
      nameTr: 'Naif Abdullah',
      cityAr: 'إزمير',
      cityTr: 'İzmir',
      roleAr: 'مدير شركة استثمارية',
      roleTr: 'Yatırım Şirketi Müdürü',
      rating: 5,
      date: '2026-10-07',
      commentAr: 'قماش الساتان اللامع والقاعدة الكروم أعطت طاولة الاجتماعات ومكتب الإدارة مظهراً رسمياً راقياً جداً.',
      commentTr: 'Parlak saten kumaş ve krom direk toplantı masamıza çok kurumsal ve şık bir duruş kazandırdı.',
      commentEn: 'Lustrous satin fabric and polished stand gave our boardroom and executive desk an authoritative finish.',
    },
    {
      nameAr: 'عمران العلي',
      nameTr: 'Ümran Ali',
      cityAr: 'أنقرة',
      cityTr: 'Ankara',
      roleAr: 'جمعية ومؤسسة رسمية',
      roleTr: 'Dernek Yönetimi',
      rating: 5,
      date: '2026-09-09',
      commentAr: 'الطباعة على الوجهين دقيقة ومتناظرة، والقاعدة ثقيلة وثابتة على المكتب بدون أي ميلان.',
      commentTr: 'Çift katlı baskı çok net ve simetrik, tabanı ağır olduğu için masada dimdik duruyor.',
      commentEn: 'Crisp, symmetrical double-sided emblem print on a weighted stand that stays upright.',
    },
    {
      nameAr: 'م. حسان الشامي',
      nameTr: 'Hasan Şami',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'مكتب محاماة واستشارات',
      roleTr: 'Hukuk & Danışmanlık',
      rating: 4,
      date: '2026-08-05',
      commentAr: 'تشطيب ممتاز وتغليف آمن ضد الخدش أثناء الشحن، مطابق تماماً للصور والمواصفات.',
      commentTr: 'İşçiliği temiz ve çizilmeye karşı özenle paketlenmişti, görsellerle birebir aynı.',
      commentEn: 'Clean workmanship, scratch-safe packaging, and exact match to the specifications.',
    },
  ],

  apparel_uniforms: [
    {
      nameAr: 'أبو طارق المصري',
      nameTr: 'Tarık Mısır',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'صاحب مطعم ومخبز',
      roleTr: 'Fırın & Restoran',
      rating: 5,
      date: '2026-10-13',
      commentAr: 'جهّزنا زي الموظفين بطباعة شعار المطعم؛ غسلناها مرات عديدة والطباعة ثابتة تماماً وما تشققت ولا بهتت.',
      commentTr: 'Personel kıyafetlerine logo baskı yaptırdık, defalarca yıkandı ama baskıda hiç çatlama veya solma olmadı.',
      commentEn: 'Staff uniforms have been washed repeatedly with zero logo cracking or fading.',
    },
    {
      nameAr: 'فادي رعد',
      nameTr: 'Fadi Raad',
      cityAr: 'بورصة',
      cityTr: 'Bursa',
      roleAr: 'شركة صيانة وتركيب',
      roleTr: 'Teknik Servis Firması',
      rating: 5,
      date: '2026-09-17',
      commentAr: 'المقاسات مضبوطة وخامة القماش مريحة جداً لفريق العمل طوال اليوم، والشعار على الصدر والظهر واضح ومرتب.',
      commentTr: 'Kalıpları tam ve kumaşı gün boyu rahat, göğüs ve sırt logomuz çok net işlenmiş.',
      commentEn: 'True-to-size fit, breathable fabric for full shifts, and sharp front/back logo placement.',
    },
    {
      nameAr: 'حنين الخوري',
      nameTr: 'Hanin Huri',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'مقهى ومحمصة',
      roleTr: 'Kahve Dükkanı',
      rating: 5,
      date: '2026-08-22',
      commentAr: 'خياطة نظيفة ومظهر موحد وأنيق للطاقم أمام الزبائن، والتسليم تم في الموعد المتفق عليه.',
      commentTr: 'Dikişleri sağlam ve ekibimize müşteriler önünde çok düzenli bir görünüm kazandırdı, tam gününde geldi.',
      commentEn: 'Clean stitching gave our staff a cohesive, professional look—delivered right on schedule.',
    },
    {
      nameAr: 'نادر السعيد',
      nameTr: 'Nadir Sait',
      cityAr: 'أنطاليا',
      cityTr: 'Antalya',
      roleAr: 'فندق ومنتجع',
      roleTr: 'Otel Yönetimi',
      rating: 4,
      date: '2026-07-26',
      commentAr: 'خامة قطنية مريحة وألوان ثابتة مع الاستخدام اليومي، سنطلب دفعة الصيف القادم أيضاً.',
      commentTr: 'Rahat pamuklu dokusu ve kalıcı baskısı günlük kullanımda çok başarılı, yeni sezon için de sipariş vereceğiz.',
      commentEn: 'Comfortable cotton feel and durable print for everyday staff wear.',
    },
  ],

  mugs_thermos: [
    {
      nameAr: 'دينا مراد',
      nameTr: 'Dina Murat',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'مسؤولة علاقات عامة',
      roleTr: 'Halkla İlişkiler',
      rating: 5,
      date: '2026-10-16',
      commentAr: 'الأكواب وصلت مغلفة كل قطعة لوحدها بحماية ممتازة بدون أي كسر، وألوان طباعة الشعار زاهية وواضحة جداً.',
      commentTr: 'Kupalar tek tek korumalı kutularda hiç kırılmadan ulaştı, logo renkleri çok canlı ve pürüzsüz.',
      commentEn: 'Every piece arrived individually boxed with zero breakage and vivid, glossy logo printing.',
    },
    {
      nameAr: 'طارق العبدالله',
      nameTr: 'Tarık Abdullah',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'مدير شركة استشارات',
      roleTr: 'Danışmanlık Şirketi',
      rating: 5,
      date: '2026-09-20',
      commentAr: 'طلبنا ثيرموس وأكواب بشعار الشركة كهدية للموظفين والعملاء، الحفر والطباعة فخمة جداً وتحفظ الحرارة لساعات.',
      commentTr: 'Çalışan ve müşterilerimiz için logolu termos yaptırdık; lazer baskısı çok şık ve ısıyı saatlerce koruyor.',
      commentEn: 'Ordered branded thermos/mugs for staff and clients—sleek engraving and hours-long heat retention.',
    },
    {
      nameAr: 'رنا الحسين',
      nameTr: 'Rana Hüseyin',
      cityAr: 'أنقرة',
      cityTr: 'Ankara',
      roleAr: 'مركز تدريب',
      roleTr: 'Eğitim Merkezi',
      rating: 5,
      date: '2026-08-24',
      commentAr: 'ثبات الطباعة بعد الغسيل ممتاز ولم تتقشر أبداً، هدية دعائية عملية يستخدمها الزبون يومياً.',
      commentTr: 'Yıkamaya karşı baskı dayanımı çok iyi, müşterilerin masasında her gün kullandığı kalıcı bir hediye oldu.',
      commentEn: 'Print holds up great through washing—a practical branded gift clients use on their desk daily.',
    },
    {
      nameAr: 'ماهر السالم',
      nameTr: 'Mahir Salim',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'شركة تجارية',
      roleTr: 'Ticaret Firması',
      rating: 4,
      date: '2026-07-29',
      commentAr: 'التجهيز كان سريعاً والجودة ممتازة مقارنة بالسعر، والكمية وصلت كاملة ومرتبة.',
      commentTr: 'Hızlı hazırlandı ve fiyatına göre kalitesi oldukça iyi, tüm adetler eksiksiz teslim edildi.',
      commentEn: 'Fast turnaround, strong value for money, and complete quantity delivered intact.',
    },
  ],

  promo_pens_keychains: [
    {
      nameAr: 'أبو عمر الكيلاني',
      nameTr: 'Ömer Geylani',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'شركة عقارات وسياحة',
      roleTr: 'Emlak & Turizm Firması',
      rating: 5,
      date: '2026-10-15',
      commentAr: 'طباعة الشعار ورقم الهاتف على الأقلام الدعائية واضحة جداً ومقروءة بدقة، والكتابة سلسة وسعر الـ 100 قطعة ممتاز.',
      commentTr: 'Promosyon kalemlerdeki logo ve telefon baskısı çok net, yazımı akıcı ve 100 adet fiyatı gayet avantajlı.',
      commentEn: 'Crisp logo and phone print on the promo pens with smooth ink flow and great bulk pricing.',
    },
    {
      nameAr: 'إبراهيم طلال',
      nameTr: 'İbrahim Talal',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'معرض سيارات وتجارة',
      roleTr: 'Oto Galeri & Ticaret',
      rating: 5,
      date: '2026-09-18',
      commentAr: 'الميداليات والهدايا الترويجية بالحفر الليزري طلعت أنيقة جداً وثابتة ما تتمسح مع الاستخدام اليومي.',
      commentTr: 'Lazer kazımalı anahtarlık ve promosyon ürünler çok şık oldu, günlük kullanımda yazısı hiç silinmiyor.',
      commentEn: 'Laser-engraved giveaways look sharp and permanent—branding never rubs off with everyday use.',
    },
    {
      nameAr: 'سامي العلي',
      nameTr: 'Sami Ali',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'صاحب مقهى ومتجر',
      roleTr: 'Kafe & Mağaza Sahibi',
      rating: 5,
      date: '2026-08-26',
      commentAr: 'تجهيز سريع للكمية وطباعة واضحة بدون أي أخطاء، ممتازة للتوزيع على الزبائن والافتتاحات.',
      commentTr: 'Siparişimiz çok hızlı ve hatasız basıldı, açılış ve müşteri dağıtımı için ideal.',
      commentEn: 'Fast production with spotless logo printing—ideal for openings and client giveaways.',
    },
    {
      nameAr: 'هاني الصالح',
      nameTr: 'Hani Salih',
      cityAr: 'بورصة',
      cityTr: 'Bursa',
      roleAr: 'مكتب خدمات تجارية',
      roleTr: 'Ticari Hizmet Ofisi',
      rating: 4,
      date: '2026-07-23',
      commentAr: 'خامة جيدة جداً مقابل السعر التجاري، والتغليف وصل منظماً وسليماً.',
      commentTr: 'Fiyatına göre malzeme kalitesi çok iyi, düzenli paketlenerek hızlıca ulaştı.',
      commentEn: 'Good build quality for the commercial rate, packed neatly and delivered promptly.',
    },
  ],

  // -------------------------------------------------------------------------
  // 30. UV DIRECT PRINTING ON 5MM DEKOTA / RIGID BOARDS (طباعة ألواح ديكوتا 5 مم UV)
  // -------------------------------------------------------------------------
  dekota_plexi_uv: [
    {
      nameAr: 'م. طارق السمان',
      nameTr: 'Müh. Tarık Semman',
      cityAr: 'إسطنبول',
      cityTr: 'İstanbul',
      roleAr: 'مدير مشاريع ومعارض',
      roleTr: 'Fuar & Proje Müdürü',
      rating: 5,
      date: '2026-10-16',
      commentAr: 'طباعة الـ UV المباشرة على ألواح الفوم ديكوتا سماكة 5 مم طلعت حادة جداً وألوانها ثابتة بدون أي تقشير، وسماكة اللوح متينة ومثالية للوحات المكاتب والمعارض.',
      commentTr: '5 mm dekota levha üzerine doğrudan UV baskı çok net ve canlı çıktı; levha kalınlığı ofis ve fuar panoları için son derece sağlam.',
      commentEn: 'Direct flatbed UV printing on the 5mm Dekota foam boards came out razor-sharp with rigid, warp-free durability for our office and expo displays.',
    },
    {
      nameAr: 'وسيم الحاج',
      nameTr: 'Vesim Hac',
      cityAr: 'غازي عنتاب',
      cityTr: 'Gaziantep',
      roleAr: 'شركة ديكور وتجهيز محلات',
      roleTr: 'Dekorasyon & Mağaza Tasarım',
      rating: 5,
      date: '2026-09-21',
      commentAr: 'قص الحواف على ألواح الديكوتا 5 مم نظيف جداً ومستقيم، والطباعة مطفية أنيقة ما تعكس إضاءة السبوتات داخل المعرض.',
      commentTr: '5 mm dekota kenar kesimleri tertemiz ve pürüzsüz, mat UV baskı mağaza spot ışıklarını yansıtmadan çok şık duruyor.',
      commentEn: 'Clean CNC edge cutting on the 5mm Dekota boards and glare-free matte UV ink that looks great under showroom spotlights.',
    },
    {
      nameAr: 'خالد المنصور',
      nameTr: 'Halit Mansur',
      cityAr: 'مرسين',
      cityTr: 'Mersin',
      roleAr: 'مدير تسويق عيادات',
      roleTr: 'Klinik Pazarlama Müdürü',
      rating: 5,
      date: '2026-08-29',
      commentAr: 'ركّبنا لوحات ديكوتا 5 مم الإرشادية على الجدران بلاصق دبل فيس بسهولة تامة، وزنها خفيف وصلابتها ممتازة.',
      commentTr: '5 mm dekota yönlendirme levhalarını çift taraflı bantla duvara kolayca monte ettik; hem hafif hem de oldukça tok.',
      commentEn: 'Mounted the 5mm Dekota directional boards easily with double-sided tape—lightweight yet very sturdy.',
    },
  ],
};

/**
 * Categories that represent bespoke services, one-off niche crafts, or rare custom installations
 * where curated product reviews should NOT be auto-attached (only genuine Firestore reviews appear).
 */
const EXCLUDED_NICHE_CATEGORIES = new Set<number>([
  1,  // خدمات التصميم والتسويق الرقمي
  20, // منتجات الخشب والليزر
  21, // تجهيزات الأفراح والمناسبات
  22, // فنون الريزين والإيبوكسي
  24, // التصوير والإنتاج المرئي
  26, // خدمات التركيب والصيانة
  27, // الخدمات البرمجية والمواقع
  34, // البالونات الهوائية والمجسمات
  43, // دروع وجوائز
  44, // اللوحات العقارية
]);

/**
 * Explicit product-name exclusion patterns for niche/specialty items that happen
 * to live inside broader commercial categories (so they never receive mismatched reviews).
 */
const NICHE_PRODUCT_EXCLUSION_RX =
  /بالون|هوائي|مجسم|فايبر\s*جلاس|إطار.*تصوير|شباك.*تصوير|إنستغرام|انستغرام|ترتر|شاشة\s*ليد|بروجكتور|برج\s*إعلاني|تغليف\s*واجهات\s*وسقالات|سقالات|فتاحة\s*زجاجات|ساعات?\s*حائط|أوشحة|وشاح\s*تخرج|دبابيس?\s*صدر|حبال?\s*تعليق|باج\s*تعريف|طقم\s*باج|بطاقات?\s*دعوة|أعراس|ليبل.*تعليق\s*الملابس|كرت\s*تعليق|تعليق\s*الأبواب|معطر\s*سيار|دواسات?\s*الأرضي|شهادات?\s*تقدير|تقويم|تقاويم|لوح\s*فلين|فوتوبلوك|كانفاس|ورق\s*جدران|بوستر|إيبوكسي|ريزين|درع|دروع|كأس|جوائز/i;

/**
 * Matches a product strictly to its exact commercial sub-type.
 * Returns `null` if the product is niche, ambiguous, or does not clearly match
 * one of the high-turnover commercial product lines.
 */
function detectExactProductSubType(product?: Product): ExactProductSubType | null {
  if (!product) return null;

  const catId = Number(product.catId || 0);
  if (EXCLUDED_NICHE_CATEGORIES.has(catId)) return null;

  const nameText = `${product.nameAr || ''} ${product.nameTr || ''}`.toLowerCase();
  const fullText = `${product.nameAr || ''} ${product.nameTr || ''} ${product.subCatName || ''}`.toLowerCase();

  // Never attach curated reviews to niche/specialty items
  if (NICHE_PRODUCT_EXCLUSION_RX.test(nameText)) return null;

  // 1. NFC Smart Cards (must check before standard/VIP business cards)
  if (/\bnfc\b|كرت\s*(?:العمل\s*)?(?:الذكي|التفاعلي)/i.test(nameText)) {
    return 'nfc_card';
  }

  // 2. Car Oil Change Cards (must check before business cards)
  if (/تغيير\s*الزيت|غيار\s*الزيت|yağ\s*değişim/i.test(nameText)) {
    return 'oil_change_card';
  }

  // 3. Business Cards — VIP vs Standard
  if (
    catId === 9 ||
    /كرت\s*فيزيت|كروت\s*فيزيت|بطاقات?\s*(?:عمل|شخصية)|kartvizit/i.test(nameText)
  ) {
    if (/ملكي|vip|700|نافر|بصم(?:ة|ه)|مخمل|لك\s*جزئي|شفاف|pvc|yaldız|kadife|kabartma/i.test(fullText)) {
      return 'bizcard_vip';
    }
    return 'bizcard_standard';
  }

  // 4. Signage — Neon LED / 3D Letters / Lightbox / Flex Banner / Wall Logo
  if (/نيون|neon/i.test(nameText)) {
    return 'neon_led';
  }
  if (/حروف\s*بارز|تصنيع\s*حروف|kutu\s*harf/i.test(nameText)) {
    return 'letters_3d';
  }
  if (/لايت\s*بوكس|lightbox|آرمات?\s*جانبي|لوح(?:ة|ات)\s*مضيئ/i.test(nameText)) {
    return 'lightbox_sign';
  }
  if (catId === 28 || /فلكس|فليكس|شادر|شوادر|vinil\s*baskı|branda/i.test(nameText)) {
    return 'flex_banner';
  }
  if (catId === 8 || /لوغو\s*(?:داخلي|جداري|استقبال)|شعار\s*(?:جداري|استقبال)|ofis\s*logo/i.test(nameText)) {
    return 'wall_logo';
  }

  // 5. Window Vinyl / Glass Film (before product stickers)
  if (catId === 3 || /لواصق\s*(?:البلور|الزجاج)|فينيل\s*واجهات|ون\s*واي|one\s*way|cam\s*folyo|kumlama/i.test(fullText)) {
    return 'window_vinyl';
  }

  // 6. Restaurant Wet Wipes & Paper Placemats (very popular Turkish commercial lines)
  if (/مناديل\s*معطرة|منديل\s*معطر|محارم\s*كولونيا|ıslak\s*mendil/i.test(fullText)) {
    return 'wet_wipes';
  }
  if (/مفرش\s*طاولة|مفارش\s*طاول|amerikan\s*servis/i.test(fullText)) {
    return 'placemats';
  }

  // 7. Fridge Magnets (must check after excluding bottle-opener magnets above)
  if (catId === 10 || /مغناطيس\s*(?:البراد|الثلاجة|دعائي)|buzdolabı\s*magnet/i.test(fullText)) {
    return 'fridge_magnets';
  }

  // 8. Menus vs Flyers/Brochures
  if (/منيو|قائمة\s*طعام|menü/i.test(nameText)) {
    return 'menus';
  }
  if (/فلاير|بروشور|منشور|كتالوج|broşür|el\s*ilanı|katalog/i.test(nameText)) {
    return 'flyers_brochures';
  }

  // 9. Product Stickers & Labels
  if (catId === 11 || /ستيكر|ملصق(?:ات)?|dtf\s*uv|etiket|sticker/i.test(nameText)) {
    return 'stickers_labels';
  }

  // 10. Stamps
  if (/ختم|أختام|اختام|kaşe/i.test(nameText)) {
    return 'stamps';
  }

  // 11. Paper/Cardboard/Kraft Bags vs Boxes vs Coffee Cups/Wrap
  if (
    catId === 41 ||
    /حقيبة\s*(?:كرتون|ورق|هدايا|إكسسوار|تسوق)|أكياس?\s*(?:كرتون|ورقي|كرافت|قماش|نايلون)|karton\s*çanta|kraft\s*çanta|bez\s*çanta/i.test(nameText)
  ) {
    return 'paper_bags';
  }
  if (
    catId === 14 ||
    /علب(?:ة|)\s*(?:بيتزا|برجر|بطاطس|وجبات|حلويات|بقلاوة|كعك|شوكولا|منتجات|هدايا|تغليف)|صندوق\s*شحن|pizza\s*kutusu|kutu/i.test(nameText)
  ) {
    return 'food_boxes';
  }
  if (
    catId === 42 ||
    /أكواب\s*ورقي|كوب\s*ورقي|ورق\s*(?:سندويش|ساندويش|زبدة|تغليف)|karton\s*bardak|yağlı\s*kağıt/i.test(nameText)
  ) {
    return 'coffee_cups';
  }

  // 12. Stands & Flags — Roll-Up / Beach Flags / Office Flags
  if (catId === 6 || /رول\s*أب|roll\s*up|x-?banner|بوب\s*أب|pop\s*up/i.test(nameText)) {
    return 'rollup_stands';
  }
  if (catId === 5 || /علم\s*(?:ريش|شاطئ|شراع|دوباء)|أعلام\s*(?:الريشة|الشاطئ|الشراع)|yelken\s*bayrak|damla\s*bayrak/i.test(nameText)) {
    return 'beach_flags';
  }
  if (catId === 29 || catId === 30 || /علم\s*(?:مقام|مكتب|طاولة)|أعلام\s*(?:المقام|الطاولات|المكتب)|makam\s*bayrağı|masa\s*bayrağı/i.test(nameText)) {
    return 'office_flags';
  }

  // 13. Corporate Stationery — Folders/Envelopes, Carbonless Receipt Books, Notebooks/Agendas
  if (
    catId === 36 ||
    catId === 37 ||
    catId === 38 ||
    /فولدر|حافظة\s*عقود|أظرف|ظرف\s*(?:دبلوماسي|رسمي|كيس)|ورق\s*(?:رسمي|مراسلات|ترويسة)|cepli\s*dosya|antetli|zarf/i.test(nameText)
  ) {
    return 'folders_envelopes';
  }
  if (catId === 39 || /دفاتر?\s*(?:فواتير|سندات|إيصال|وصف)|مكربن|otokopi|makbuz/i.test(nameText)) {
    return 'receipt_books';
  }
  if (catId === 40 || /أجند|مفكر|دفتر\s*ملاحظات|مكعب\s*ملاحظات|ajanda|bloknot|küp\s*not/i.test(nameText)) {
    return 'notebooks_agendas';
  }

  // 14. Workwear Apparel & Uniforms
  if (
    catId === 17 ||
    /تيشيرت|تيشرت|بولو|مريول|مرايل|زي\s*عمل|كاب|قبعة|سترة|tişört|polo|önlük|şapka|iş\s*elbisesi/i.test(nameText)
  ) {
    return 'apparel_uniforms';
  }

  // 15. Printed Mugs & Thermos
  if (/كوب\s*(?:حراري|سيراميك|سحري|مطبوع)|مج\s|أكواب\s*مطبوعة|ثيرموس|ترمس|kupa\s*baskı|termos/i.test(nameText)) {
    return 'mugs_thermos';
  }

  // 16. Promo Pens, Lighters & Keychains
  if (/أقلام\s*(?:دعاي|ترويج|معدن|بلاستيك)|قلم\s*دعاي|ولاعات|ميداليات?\s*مفاتيح|promosyon\s*kalem|çakmak|anahtarlık/i.test(nameText)) {
    return 'promo_pens_keychains';
  }

  // 17. Rigid UV Boards (5mm Dekota Bestseller & UV Boards)
  if (catId === 4 || /ديكوتا|فوركس|بليكسي|كومبوزيت|dekota|forex|pleksi|kompozit/i.test(nameText)) {
    return 'dekota_plexi_uv';
  }

  return null;
}

/**
 * Determines whether a product is among the Best-Selling Products in the Market
 * (`المنتجات الأكثر مبيعاً في السوق`) eligible to display curated product-specific reviews.
 *
 * Synchronized 100% with the Smart Advisor's `isMarketBestsellerProduct(product)` rule:
 * - Only products that qualify as genuine market bestsellers (the exact same products
 *   eligible for the Advisor's old-price / bestseller status) AND match one of the exact
 *   product review sub-types display curated reviews.
 * - Secondary sizes/thicknesses (e.g. Dekota 3mm, 7mm, 8.5mm, 10mm, 18mm; secondary custom dimensions)
 *   and niche items return `false` (0 curated reviews; only live Firestore user submissions appear).
 */
function isWidespreadPopularProduct(
  product: Product | undefined,
  subType: ExactProductSubType | null
): boolean {
  if (!product || !subType) return false;
  return isMarketBestsellerProduct(product);
}

function buildCuratedProductReviews(
  productId: string,
  lang: Lang,
  productOverride?: Product
): Review[] {
  if (!productId || productId === 'STORE_GENERAL') return [];

  const product =
    productOverride ||
    PRODUCTS_DB.find((p) => String(p.id) === String(productId));
  if (!product) return [];

  const subType = detectExactProductSubType(product);
  if (!subType) return [];

  if (!isWidespreadPopularProduct(product, subType)) {
    return [];
  }

  const pool = EXACT_PRODUCT_REVIEWS[subType];
  if (!pool || pool.length === 0) return [];

  const seedHash = hashString(String(product.id || productId));
  const desiredCount = Math.min(pool.length, 3 + (seedHash % 2)); // 3..4 authentic product-specific reviews for market bestsellers

  const result: Review[] = [];
  const startOffset = seedHash % pool.length;
  const serviceLabel =
    lang === 'ar' ? product.nameAr : product.nameTr || product.nameAr;

  for (let i = 0; i < desiredCount; i++) {
    const item = pool[(startOffset + i) % pool.length];
    result.push({
      id: `curated_${productId}_${subType}_${i}`,
      productId,
      name: lang === 'ar' ? item.nameAr : item.nameTr,
      rating: item.rating,
      comment:
        lang === 'ar'
          ? item.commentAr
          : lang === 'en'
            ? item.commentEn
            : item.commentTr,
      date: item.date,
      role: lang === 'ar' ? item.roleAr : item.roleTr,
      city: lang === 'ar' ? item.cityAr : item.cityTr,
      serviceName: serviceLabel,
      isMock: false,
    });
  }

  return result;
}

/**
 * Curated, grounded storefront testimonials tied to Alaa Reklam's 6 best-selling service lines.
 * Live Firestore customer reviews are always placed ahead of these on the homepage.
 */
export function getCuratedStoreTestimonials(lang: Lang = 'ar'): StoreTestimonialItem[] {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const pick = (ar: string, tr: string, en: string) => (isAr ? ar : isEn ? en : tr);

  return [
    {
      id: 'verified_store_signage',
      name: pick('أبو عمر الحمصي', 'Ömer Kaya', 'Omar Kaya'),
      role: pick('صاحب مطعم ومشويات', 'Restoran İşletmecisi', 'Restaurant Owner'),
      service: pick('حروف بارزة مضيئة وآرمات خارجية', 'Işıklı Kutu Harf & Cephe Tabelası', '3D Illuminated Channel Letters'),
      city: pick('غازي عنتاب', 'Gaziantep', 'Gaziantep'),
      text: pick(
        'فصّلنا عندهم حروف بارزة مضيئة لواجهة المطعم بالكامل، الإضاءة الليلية قوية ومتجانسة والتشطيب الجانبي نظيف ودقيق والتسليم تم في الموعد المتفق عليه.',
        'Restoran cephesi için komple ışıklı kutu harf tabela yaptırdık; gece aydınlatması çok güçlü, işçilik tertemiz ve tam gününde teslim edildi.',
        'We ordered full 3D illuminated channel letters for our restaurant facade—bright night visibility, clean edge finishing, and delivered right on schedule.'
      ),
      stars: 5,
      date: '2026-10-18',
      isFirestoreVerified: false,
    },
    {
      id: 'verified_store_cards',
      name: pick('محمود الدندشي', 'Mahmut Şahin', 'Mahmut Sahin'),
      role: pick('مدير شركة استيراد وتصدير', 'İthalat & İhracat Müdürü', 'Import & Export Director'),
      service: pick('كروت شخصية فاخرة وكروت NFC ذكية', 'Özel Kartvizit & NFC Akıllı Kart', 'Luxury Business Cards & NFC'),
      city: pick('إسطنبول', 'İstanbul', 'Istanbul'),
      text: pick(
        'سماكة الورق والسلوفان المخملي مع اللك الجزئي على الشعار أعطت الكرت فخامة واضحة، وطلبنا معها كروت NFC شغالة فوراً على كل الجوالات.',
        'Kadife selefon ve kısmi lak detayı kartvizite ciddi bir prestij kattı; yanında aldığımız NFC kartlar da tüm telefonlarda anında çalışıyor.',
        'Velvet lamination with spot UV gave our business cards unmistakable quality, and the NFC smart cards scan instantly on every phone.'
      ),
      stars: 5,
      date: '2026-10-11',
      isFirestoreVerified: false,
    },
    {
      id: 'verified_store_packaging',
      name: pick('زياد الحلواني', 'Ziyat Usta', 'Ziyat Bakery'),
      role: pick('مصنع حلويات وبقلاوة', 'Baklava & Tatlı Üreticisi', 'Artisan Pastry Producer'),
      service: pick('علب تغليف وأكياس كرتون بشعار خاص', 'Logolu Ambalaj Kutusu & Karton Çanta', 'Custom Packaging Boxes & Bags'),
      city: pick('غازي عنتاب', 'Gaziantep', 'Gaziantep'),
      text: pick(
        'علب الحلويات وأكياس الكرتون المطبوعة بشعارنا متينة جداً والألوان مطابقة للهوية البصرية، مع فاتورة رسمية وتغليف شحن ممتاز.',
        'Logolu baklava kutuları ve karton çantalar oldukça tok ve sağlam, kurumsal renklerimiz birebir tuttu ve resmi faturalı teslim edildi.',
        'Our custom pastry boxes and rope-handle bags came out sturdy with exact brand color matching and an official tax invoice.'
      ),
      stars: 5,
      date: '2026-09-29',
      isFirestoreVerified: false,
    },
    {
      id: 'verified_store_stickers',
      name: pick('سارة النجار', 'Sare Öztürk', 'Sara Ozturk'),
      role: pick('مؤسِّسة علامة مستحضرات طبيعية', 'Doğal Kozmetik Markası', 'Natural Cosmetics Brand'),
      service: pick('ستيكرات وملصقات منتجات مقاومة للماء', 'Suya Dayanıklı Ürün Etiketi & Sticker', 'Waterproof Product Stickers'),
      city: pick('إسطنبول', 'İstanbul', 'Istanbul'),
      text: pick(
        'ستيكرات العبوات ثباتها ممتاز وما تتقشر، والقص الدائري دقيق جداً على الحواف ورفع شكل منتجاتنا على الرفوف.',
        'Ürün etiketlerinin yapışkanlığı çok güçlü, özel kesim hatları milimetrik ve ürünlerimize çok şık bir görünüm kattı.',
        'Waterproof labels stay firmly adhered with millimeter-accurate die cuts that elevated our retail packaging.'
      ),
      stars: 5,
      date: '2026-09-19',
      isFirestoreVerified: false,
    },
    {
      id: 'verified_store_flags',
      name: pick('مصطفى الحموي', 'Mustafa Hamavi', 'Mustafa Hamavi'),
      role: pick('مدير مبيعات ومعارض', 'Fuar & Satış Müdürü', 'Sales & Expo Manager'),
      service: pick('ستاندات رول أب وأعلام إعلانية', 'Roll-Up Stand & Yelken Bayrak', 'Roll-Up Stands & Feather Flags'),
      city: pick('أنقرة', 'Ankara', 'Ankara'),
      text: pick(
        'جهّزنا جناح المعرض بالكامل من عندهم؛ ستاند الرول أب وأعلام الشاطئ وصلونا قبل الافتتاح بيومين بطباعة حادة وآلية ألمنيوم متينة.',
        'Fuar standımızı tamamen buradan hazırladık; roll-up ve yelken bayraklar açılıştan 2 gün önce net baskı ve sağlam mekanizmayla elimize ulaştı.',
        'We outfitted our entire trade-show booth here—roll-up stands and feather flags arrived two days early with crisp graphics and sturdy hardware.'
      ),
      stars: 5,
      date: '2026-09-04',
      isFirestoreVerified: false,
    },
    {
      id: 'verified_store_print',
      name: pick('أحمد العثمان', 'Ahmet Osman', 'Ahmet Osman'),
      role: pick('سلسلة مطاعم ومقاهي', 'Restoran & Kafe Zinciri', 'Restaurant & Cafe Group'),
      service: pick('منيوهات وبروشورات ومطبوعات تجارية', 'Menü, Broşür & Kurumsal Matbaa', 'Menus, Brochures & Print'),
      city: pick('مرسين', 'Mersin', 'Mersin'),
      text: pick(
        'نتعامل معهم باستمرار في طباعة المنيوهات وبروشورات العروض الشهرية، دقة الألوان ممتازة والفريق يراجع الملف قبل الطباعة لضمان أفضل نتيجة.',
        'Menü ve aylık kampanya broşürlerimizi düzenli olarak burada bastırıyoruz; renk kalitesi çok iyi ve baskı öncesi dosya kontrolü büyük güven veriyor.',
        'We regularly print our menus and monthly brochures here—rich color accuracy and proactive prepress checks every time.'
      ),
      stars: 5,
      date: '2026-08-23',
      isFirestoreVerified: false,
    },
  ];
}

function rebuildProductReviewsMap(reviews: StoredProductReview[]) {
  globalReviewsCache = reviews;
  const nextMap = new Map<string, Review[]>();
  for (const rev of reviews) {
    const pid = String(rev.productId || 'STORE_GENERAL');
    const list = nextMap.get(pid) || [];
    list.push({
      id: rev.id,
      productId: pid,
      userId: rev.userId,
      name: rev.name,
      rating: rev.rating,
      comment: rev.comment,
      date: rev.date,
      role: rev.role,
      serviceName: rev.serviceName,
      city: rev.city,
      image: rev.image,
      isMock: false,
    });
    nextMap.set(pid, list);
  }
  reviewsByProductMap = nextMap;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('rating-updated'));
  }
}

/**
 * Starts a single app-wide real-time Firestore subscription to `productReviews`.
 * Safe to call multiple times (idempotent).
 */
export function startGlobalReviewsSync(): () => void {
  if (globalSyncUnsubscribe) {
    return globalSyncUnsubscribe;
  }
  globalSyncUnsubscribe = listenToAllStoreReviews((reviews) => {
    rebuildProductReviewsMap(reviews);
  }, 200);
  return () => {
    if (globalSyncUnsubscribe) {
      globalSyncUnsubscribe();
      globalSyncUnsubscribe = null;
    }
  };
}

/**
 * Returns all live store & product reviews currently hydrated from Firestore.
 */
export function getAllCachedStoreReviews(): Review[] {
  return globalReviewsCache.map((rev) => ({
    id: rev.id,
    productId: rev.productId,
    userId: rev.userId,
    name: rev.name,
    rating: rev.rating,
    comment: rev.comment,
    date: rev.date,
    role: rev.role,
    serviceName: rev.serviceName,
    city: rev.city,
    image: rev.image,
    isMock: false,
  }));
}

function readLocalOptimisticReviews(productId: string): Review[] {
  try {
    const stored = localStorage.getItem(`user_reviews_${productId}`);
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed)
      ? parsed.filter((r) => r && !r.isMock && typeof r.rating === 'number')
      : [];
  } catch {
    return [];
  }
}

/**
 * Computes product rating stats & reviews by combining:
 * 1) Live Firestore `productReviews` (always shown first on ANY product)
 * 2) Local optimistic user submissions
 * 3) Curated, 100%-product-specific reviews ONLY for the most widespread commercial bestsellers
 */
export function getProductRatingData(
  productId: string,
  lang: Lang = 'ar',
  productOverride?: Product
): RatingData {
  const remoteReviews = reviewsByProductMap.get(String(productId)) || [];
  const localReviews = readLocalOptimisticReviews(productId);
  const curatedReviews = buildCuratedProductReviews(productId, lang, productOverride);

  const seenIds = new Set<string>();
  const liveMerged: Review[] = [];

  for (const rev of remoteReviews) {
    if (!seenIds.has(rev.id)) {
      seenIds.add(rev.id);
      liveMerged.push(rev);
    }
  }
  for (const rev of localReviews) {
    if (!seenIds.has(rev.id)) {
      seenIds.add(rev.id);
      liveMerged.push(rev);
    }
  }

  liveMerged.sort(
    (a, b) =>
      (b.date || '').localeCompare(a.date || '') ||
      (b.id || '').localeCompare(a.id || '')
  );

  const merged = [...liveMerged, ...curatedReviews];

  const count = merged.length;
  const totalSum = merged.reduce((sum, rev) => sum + (Number(rev.rating) || 0), 0);
  const average = count > 0 ? Math.round((totalSum / count) * 10) / 10 : 0;

  const currentUid = auth.currentUser?.uid;
  const ownReview = currentUid
    ? liveMerged.find((r) => r.userId === currentUid)
    : localReviews[0];

  return {
    average,
    count,
    userRating: ownReview ? ownReview.rating : null,
    reviews: merged,
  };
}

/**
 * Adds a real customer review for a product (or `STORE_GENERAL` for homepage testimonials),
 * updates the local cache immediately, and persists it permanently to Firestore `productReviews`.
 */
export function addProductReview(
  productId: string,
  name: string,
  rating: number,
  comment: string,
  lang: Lang = 'ar',
  image?: string,
  meta?: { role?: string; serviceName?: string; city?: string }
): RatingData {
  const clampedRating = Math.min(5, Math.max(1, Math.round(Number(rating) || 5)));
  const reviewId = `rev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const userId = auth.currentUser?.uid || '';

  const newReview: Review = {
    id: reviewId,
    productId,
    userId,
    name:
      name.trim() ||
      (lang === 'ar'
        ? 'عميل علاء ريكلام'
        : lang === 'en'
          ? 'Verified Customer'
          : 'Müşteri'),
    rating: clampedRating,
    comment: comment.trim().slice(0, 1500),
    date: new Date().toISOString().split('T')[0],
    role: meta?.role?.trim() || undefined,
    serviceName: meta?.serviceName?.trim() || undefined,
    city: meta?.city?.trim() || undefined,
    image: image || undefined,
    isMock: false,
  };

  // Update local optimistic storage so the submitter sees their review instantly
  const existingLocal = readLocalOptimisticReviews(productId);
  existingLocal.unshift(newReview);
  try {
    localStorage.setItem(
      `user_reviews_${productId}`,
      JSON.stringify(existingLocal.slice(0, 50))
    );
    localStorage.setItem(`user_rating_${productId}`, clampedRating.toString());
    window.dispatchEvent(new Event('rating-updated'));
  } catch (e) {
    console.error('Error caching review locally:', e);
  }

  // Persist to Firestore for all visitors when authenticated
  if (auth.currentUser) {
    saveReviewToFirestore({
      id: reviewId,
      productId,
      userId: auth.currentUser.uid,
      name: newReview.name,
      rating: clampedRating,
      comment: newReview.comment,
      date: newReview.date,
      role: newReview.role,
      serviceName: newReview.serviceName,
      city: newReview.city,
      image: newReview.image,
    }).catch((err) => {
      console.error('Error saving review to Firestore:', err);
    });
  }

  return getProductRatingData(productId, lang);
}
