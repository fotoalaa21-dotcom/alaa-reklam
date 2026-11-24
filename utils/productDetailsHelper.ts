import { Product, Variant, Lang } from '../types';

export interface ProductExtraDetails {
  salesTerms: {
    minOrder: string;
    maxOrderLimit: string;
    wholesaleNote: string;
  };
  warrantyPolicy: string;
  countryOfOrigin: string;
  careInstructions: string[];
  safetyAndMaterialSpecs: string[];
}

export interface ProductConceptBreakdown {
  conceptSummary: string;
  materialAndLetterType: string;
  lightingAndPower: string;
  mountingAndInstallation: string;
  packagingAndTransit: string;
}

/**
 * Generates structured product details table pulling directly from product fields or smart production defaults
 */
export function getProductExtraDetails(
  product: Product,
  variant: Variant | null | undefined,
  lang: Lang = 'ar'
): ProductExtraDetails {
  const isAr = lang === 'ar';

  // 1. Sales & Max order info
  const minQty = variant?.pricingTiers?.[0]?.minQty || (product as any).minQuantity || 1;
  const maxLimit = product.maxOrderLimit || 50000;
  
  const salesTerms = {
    minOrder: isAr 
      ? `الحد الأدنى للطلب: ${minQty} ${product.unitNote || 'قطعة'}`
      : `Minimum Sipariş: ${minQty} ${product.unitNote || 'Adet'}`,
    maxOrderLimit: isAr
      ? `الحد الأقصى للطلب الفوري عبر المتجر: ${maxLimit.toLocaleString('ar-EG-u-nu-latn')} قطعة (للكميات الأكبر تواصل معنا للتسعير التجاري الخاص)`
      : `Doğrudan Sipariş Üst Limiti: ${maxLimit.toLocaleString('tr-TR')} adet (Daha büyük projeler için özel toptan fiyatlandırma)`,
    wholesaleNote: isAr
      ? 'أسعار تفضيلية مخصصة للشركات والوكالات الإعلانية والطلبات الدورية الكبيرة.'
      : 'Ajanslar ve kurumsal müşteriler için özel indirimli fiyat avantajı.'
  };

  // 2. Warranty & Quality Policy
  const warrantyPolicy = product.warrantyPolicy || (isAr
    ? 'ضمان جودة 100% يشمل مطابقة الألوان المعتمدة ودقة القص وخلو المنتج من العيوب المصنعية، مع استبدال فوري عند وجود أي خلل إنتاجي.'
    : '%100 Kalite ve İade Garantisi: Renk uyumu, lazer kesim hassasiyeti ve üretim kusurlarına karşı birebir yenileme garantisi.');

  // 3. Country of origin
  const countryOfOrigin = product.originCountry || (isAr ? 'تركيا (TR 🇹🇷) - تصنيع محلي وفق المعايير الأوروبية' : 'Türkiye (TR 🇹🇷) - Avrupa standartlarında yerli üretim');

  // 4. Care & Maintenance Instructions
  let careInstructions: string[] = [];
  if (product.careInstructions) {
    careInstructions = Array.isArray(product.careInstructions) 
      ? product.careInstructions 
      : [product.careInstructions];
  } else if (product.catId === 2) { // Signs & Neon
    careInstructions = isAr ? [
      'تنظيف الأسطح بقطعة قماش ناعمة مبللة بالماء الفاتر أو منظف زجاج خفيف خالٍ من الكحول.',
      'تجنب استخدام المذيبات الكيميائية القوية (مثل التنر والأسيتون) لمنع تلف طبقات الأكريليك والفلكس.',
      'التأكد من سلامة توصيل ترانس الكهرباء (المحول) في مكان جاف ومحمي من تراكم المياه المباشرة.',
      'فحص براغي التثبيت الدورية بعد العواصف والرياح الشديدة لضمان الأمان.'
    ] : [
      'Yüzeyleri hafif nemli mikrofiber bez ve alkolsüz temizleyicilerle siliniz.',
      'Pleksi ve vinil yüzeylere tiner veya aseton gibi kimyasal çözücüler temas ettirmeyiniz.',
      'LED trafosunun doğrudan su birikintisinden uzak, havadar alanda konumlandığından emin olunuz.',
      'Fırtına sonrası montaj vidalarının sağlamlığını periyodik olarak gözden geçiriniz.'
    ];
  } else if (product.catId === 14) { // Packaging & Bags
    careInstructions = isAr ? [
      'حفظ الأكياس والعلب الكرتونية في مكان جاف ومعتدل الحرارة بعيداً عن مصادر الرطوبة المباشرة.',
      'عدم تعريض المطبوعات الورقية لأشعة الشمس المباشرة لفترات طويلة لتفادي بهتان الألوان.',
      'تخزين الكراتين بشكل مسطح حتى موعد الاستخدام لمنع انحناء الأطراف والحواف.'
    ] : [
      'Karton ambalajları rutubetsiz, serin ve kuru bir ortamda muhafaza ediniz.',
      'Renk canlılığını korumak için doğrudan yoğun güneş ışığı altında uzun süre bırakmayınız.',
      'Kullanım öncesinde kenar deformasyonunu önlemek için düz istifleyiniz.'
    ];
  } else { // General commercial print & stationery
    careInstructions = isAr ? [
      'يحفظ في مكان جاف معتدل الحرارة بعيداً عن الرطوبة وأشعة الشمس المباشرة.',
      'تجنب ملامسة السوائل والزيوت للأوراق غير المعزولة بالسلوفان للحفاظ على سلامة الورق والحبر.',
      'الحفاظ على المطبوعات داخل علب الحفظ والتغليف الأصلية حتى الاستخدام الفعلي.'
    ] : [
      'Nemden ve aşırı sıcaktan uzak, kuru ortamlarda muhafaza ediniz.',
      'Selefonsuz kağıtların su ve yağ ile temasından kaçınınız.',
      'Kullanım anına kadar orijinal ambalaj kutusunda saklayınız.'
    ];
  }

  // 5. Safety & Certified Materials Specs
  let safetyAndMaterialSpecs: string[] = [];
  if (product.safetyInfo) {
    safetyAndMaterialSpecs = Array.isArray(product.safetyInfo) 
      ? product.safetyInfo 
      : [product.safetyInfo];
  } else {
    safetyAndMaterialSpecs = isAr ? [
      'أحبار طباعة أوروبية معتمدة صديقة للبيئة (Eco-Solvent / UV Curable) عديمة الرائحة وخالية تماماً من الرصاص والسموم.',
      'خامات مطابقة للمواصفات القياسية الأوروبية (CE Marking & RoHS Compliance).',
      'آمنة 100% للاستخدام داخل المكاتب والمحلات والبيئات المغلقة دون أي انبعاثات ضارة.',
      'أوراق وألواح مستوردة من غابات مستدامة وحاصلة على اعتمادات الجودة العالمية (FSC Certified).'
    ] : [
      'Avrupa onaylı, kokusuz ve çevre dostu (Eco-Solvent / UV) sertifikalı baskı mürekkepleri.',
      'CE ve RoHS çevre ve sağlık güvenlik standartlarına tam uyumluluk.',
      'İç mekan, ofis ve mağaza kullanımında zararlı gaz salınımı yapmayan güvenli yapı.',
      'Sürdürülebilir orman kaynaklarından elde edilmiş FSC sertifikalı kağıt hammaddeleri.'
    ];
  }

  return {
    salesTerms,
    warrantyPolicy,
    countryOfOrigin,
    careInstructions,
    safetyAndMaterialSpecs
  };
}

/**
 * Generates an in-depth rich written concept description for the product
 * covering concept idea, letter types, lighting, mounting, and transit mechanisms.
 */
export function getProductConceptBreakdown(
  product: Product,
  variant: Variant | null | undefined,
  lang: Lang = 'ar'
): ProductConceptBreakdown {
  const isAr = lang === 'ar';
  const name = isAr ? product.nameAr : (product.nameTr || product.nameAr);
  const baseDesc = (isAr ? product.expandedDescAr || product.descAr : product.expandedDescTr || product.descTr) || '';

  // 1. If admin explicitly provided custom concept fields, use them directly!
  if (
    product.conceptSummary ||
    product.materialAndLetterType ||
    product.lightingAndPower ||
    product.mountingAndInstallation ||
    product.packagingAndTransit
  ) {
    return {
      conceptSummary: product.conceptSummary || baseDesc || (isAr ? `منتج "${name}" عالي الجودة والاحترافية.` : `"${name}" profesyonel baskı ürünü.`),
      materialAndLetterType: product.materialAndLetterType || product.material || (isAr ? 'خامات صناعية معتمدة ومطابقة للمواصفات القياسية.' : 'Standartlara uygun onaylı malzeme.'),
      lightingAndPower: product.lightingAndPower || (isAr ? 'طباعة ومعايرة لونية احترافية CMYK فائقة الدقة.' : 'Ultra yüksek çözünürlüklü CMYK baskı.'),
      mountingAndInstallation: product.mountingAndInstallation || (isAr ? 'قص وتشطيب ليزري آلي دقيق مع سهولة التركيب والاستخدام.' : 'Hassas lazer kesim ve kolay montaj.'),
      packagingAndTransit: product.packagingAndTransit || (isAr ? 'تغليف متين ومحمي يضمن وصول المنتج بأمان تام.' : 'Güvenli ve korumalı ambalaj ile sevkiyat.')
    };
  }

  // Tailored by category defaults
  if (product.catId === 2 || product.id.toLowerCase().includes('tabela') || product.id.toLowerCase().includes('kht')) {
    // 3D Letters / Signage / Lightboxes / Neon
    return {
      conceptSummary: baseDesc || (isAr
        ? `يمثل منتج "${name}" واجهة إعلانية فاخرة مصممة لإبراز الهوية البصرية للمنشأة بأعلى معايير الإبهار والوضوح ليل نهار.`
        : `"${name}", işletmenizin kurumsal kimliğini gece ve gündüz en etkili şekilde öne çıkaran birinci sınıf reklam çözümüdür.`),
      materialAndLetterType: isAr
        ? 'حروف بارزة ثلاثية الأبعاد (3D) مشغولة بدقة من الستانلس ستيل (Stainless Steel 304) المقاوم للصدأ، أو الألومنيوم المؤكسد، أو زنكور مطلي بفرن حراري إلكتروستاتيك، مع أوجه أكريليك صب نقي عالي النفاذية للضوء.'
        : 'Paslanmaz krom (AISI 304), elektrostatik fırın boyalı alüminyum gövde ve ışığı homojen dağıtan dökme akrilik pleksi ön yüzey.',
      lightingAndPower: isAr
        ? 'وحدات إضاءة LED كورية المنشأ (Samsung / Epistar) مزودة بعدسات مجهرية واسعة الزاوية 160° لتوزيع ضوئي متجانس دون أي بقع مظلمة، مع محولات أصلية (Transformers) مقاومة للماء والرطوبة بمعيار IP67 مع حماية من تذبذب الجهد.'
        : '160° geniş açılı Samsung / Epistar modül LED teknolojisi; IP67 su ve toz geçirmez korumalı, voltaj dalgalanmalarına dayanıklı orijinal trafo.',
      mountingAndInstallation: isAr
        ? 'نظام تركيب احترافي يشمل مخطط ورقي بمقياس 1:1 لتحديد نقاط التثبيت بدقة مليمترية، مع قواعد تثبيت وقضبان ألومنيوم مخفية ومسامير ستانلس متينة، مع تمديدات أسلاك كهربائية معزولة كلياً.'
        : '1:1 ölçekli delme şablonu, paslanmaz çelik gizli montaj ayakları ve dış ortam koşullarına dayanıklı yalıtımlı elektrik tesisatı.',
      packagingAndTransit: isAr
        ? 'تغليف صناعي مصفح يشمل حماية الحواف بزوايا فوم مضغوطة، وطبقات بابلز هوائية متعددة، مع صندوق خشبي مقوى (Crate) مخصص للشحن الداخلي والدولي لضمان وصول المنتج سليماً 100%.'
        : 'Köşe koruyucu köpükler, çok katmanlı balonlu naylon ve darbeye dayanıklı ahşap kafes korumasıyla %100 hasarsız teslimat güvencesi.'
    };
  }

  if (product.catId === 14 || product.id === 'PAPER-BAG' || product.id.includes('BOX')) {
    // Packaging & Bags & Boxes
    return {
      conceptSummary: baseDesc || (isAr
        ? `صُممت "${name}" لتمنح عملائك تجربة فتح وتسوّق استثنائية (Unboxing Experience) تجمع بين الفخامة وقوة التحمل.`
        : `"${name}", müşterilerinize prestijli ve güvenilir bir kutu açma deneyimi sunmak için özel olarak tasarlanmıştır.`),
      materialAndLetterType: isAr
        ? 'كرتون بريستول تركي فاخر (American Bristol) أو ورق كرافت طبيعي صديق للبيئة مع قاعدة وقبضة مقواة بمضاعفة الغراماج (Double-Wall Base).'
        : 'Yüksek gramajlı Amerikan Bristol veya doğal kraft kağıt; ekstra güçlendirilmiş taban ve taşıma sapı desteği.',
      lightingAndPower: isAr
        ? 'تقنيات تشطيب ممتازة تشمل سلوفان مطفي ناعم الحرير (Soft Touch Lamination) مع خيارات ورنيش موضعي بارز (Spot UV) أو بصمة حرارية ذهبية/فضية عاكسة.'
        : 'Mat termal selefon, kabartma lokal lak (Spot UV) ve sıcak yaldız baskı seçenekleriyle göz alıcı detaylar.',
      mountingAndInstallation: isAr
        ? 'جاهزة للاستخدام الفوري بفضل نظام الطي الآلي الذكي (Auto-Lock Bottom) الذي يوفر وقت التعبئة ومساحة التخزين.'
        : 'Otomatik kilitli katlama sistemi sayesinde saniyeler içinde açılan, pratik ve yer kaplamayan depolama.',
      packagingAndTransit: isAr
        ? 'مغلفة داخل طرود كرتونية مقواة ومربوطة بأشرطة سحب محكمة لحمايتها من الغبار والرطوبة أثناء الشحن.'
        : 'Korumalı koli içi ambalaj ve şiltelerle toz ve kire karşı tam koruma altında sevkiyat.'
    };
  }

  // Default General Commercial Print & Corporate Identity
  return {
    conceptSummary: baseDesc || (isAr
      ? `يقدم منتج "${name}" حلاً دعائياً وتجارياً راقياً يعكس احترافية شركتك ويرسخ حضورك في السوق.`
      : `"${name}", şirketinizin prestijini ve güvenilirliğini en üst düzeyde yansıtan profesyonel kurumsal baskı ürünüdür.`),
    materialAndLetterType: isAr
      ? 'ورق كوشيه بريستيج عالي الكثافة معتمد أوروبياً، أو كرتون دوبلكس مقوى بطبقات مزدوجة (700 غرام)، أو خامات صناعية مقاومة للتمزق.'
      : 'Avrupa standartlarında yüksek yoğunluklu prestij kuşe kağıt veya çift kat sıvamalı kalın bristol.',
    lightingAndPower: isAr
      ? 'طباعة أوفست ودجيتال مجهرية بدقة تصل إلى 2400 DPI مع محاذاة لونية ومعايرة CMYK احترافية تعطي ألواناً زاهية مطابقة تماماً للملف الرقمي.'
      : '2400 DPI ultra yüksek çözünürlüklü dijital ve ofset baskı; mükemmel CMYK renk kalibrasyonu.',
    mountingAndInstallation: isAr
      ? 'قص ليزري آلي دقيق مع تفريغ الحواف وتشطيب ناعم دون أي زوائد أو اهتزاز في خطوط القص.'
      : 'Otomatik sensörlü giyotin ve lazer kesim sayesinde pürüzsüz kenarlar ve milimetrik ebat doğruluğu.',
    packagingAndTransit: isAr
      ? 'تغليف انكماشي حراري (Shrink Wrap) مقسم حسب الكميات المطلوبة داخل صناديق شحن متينة تحافظ على الأوراق مفرودة وخالية من أي انثناء.'
      : 'Termal shrink ambalaj ve dayanıklı nakliye kutuları ile kırışma ve ezilmeye karşı tam koruma.'
  };
}
