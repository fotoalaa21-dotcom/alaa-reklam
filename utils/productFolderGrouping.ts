import { Product, Lang } from '../types';
import { CATEGORIES } from '../constants';

export interface ProductSubFolder {
  id: string;
  titleAr: string;
  titleTr: string;
  subtitleAr: string;
  subtitleTr: string;
  icon: string;
  products: Product[];
  minPrice: number;
  previewBadges: string[];
  coverImage: string;
}

export type CategoryDisplayEntry =
  | { kind: 'folder'; folder: ProductSubFolder; sortOrder: number }
  | { kind: 'product'; product: Product; sortOrder: number };

interface FamilyMatchRule {
  id: string;
  titleAr: string;
  titleTr: string;
  subtitleAr: string;
  subtitleTr: string;
  icon: string;
  match: (p: Product, activeCat: number) => boolean;
}

const hasCat = (p: Product, activeCat: number, targetCats: number[]): boolean => {
  const pCat = Number(p.catId) || 0;
  if (activeCat > 0 && !targetCats.includes(activeCat)) return false;
  return targetCats.includes(pCat);
};

/**
 * Product-family folder definitions ("مجلد بقلب مجلد" / المجموعات الذكية).
 * Synchronized 100% between the Storefront Sidebar (`ShopSection.tsx`) and the
 * Admin Excel Catalog (`AdminProductsExcelSheet.tsx` & `excelProductSync.ts`).
 */
const PRODUCT_FAMILY_RULES: FamilyMatchRule[] = [
  // ============================================================================
  // المظلة 1: اللوحات الإعلانية والطباعة الكبرى (Umbrella 1)
  // ============================================================================

  // --- Cat 4: طباعة الألواح الصلبة (UV) (Dekota, Pleksi, Kompozit, Magnet) ---
  {
    id: 'rigid-dekota-folder',
    titleAr: 'ألواح الفوم ديكوتا وفوتوبلوك (3mm - 18mm)',
    titleTr: 'Dekota (Foreks) ve Fotoblok UV Baskı (3mm - 18mm)',
    subtitleAr: 'ألواح ديكوتا (فوركس) وفوتوبلوك بجميع السماكات (3، 5، 7، 8.5، 10، 18 مم) ومرايا الديكوتا',
    subtitleTr: 'Tüm kalınlıklarda (3mm - 18mm) dekota foreks ve fotoblok UV baskı',
    icon: 'fa-layer-group',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [4])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /ديكوتا|فوركس|فوتوبلوك|فوم|فلين|dekota|foreks|fotoblok|foam/.test(txt);
    },
  },
  {
    id: 'rigid-plexi-folder',
    titleAr: 'ألواح البليكسي والأكريليك المطبوعة (UV)',
    titleTr: 'Pleksi (Akrilik) Levha UV Baskı',
    subtitleAr: 'طباعة UV مباشرة على ألواح البليكسي والأكريليك الشفاف والأبيض والمرايا بمختلف السماكات',
    subtitleTr: 'Şeffaf, beyaz ve aynalı pleksi (akrilik) levhalar üzerine doğrudan UV baskı',
    icon: 'fa-gem',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [4])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      if (/ديكوتا|فوركس|فوتوبلوك|dekota|foreks|fotoblok/.test(txt)) return false;
      return /بليكسي|بلكسي|أكريليك|اكريليك|pleksi|plexi|akrilik/.test(txt);
    },
  },
  {
    id: 'rigid-composite-folder',
    titleAr: 'ألواح الكومبوزيت والألمنيوم والـ PVC الصلب',
    titleTr: 'Alüminyum Kompozit, Metal ve Oluklu Levha UV Baskı',
    subtitleAr: 'طباعة UV خارجية مقاومة للعوامل الجوية على الكومبوزيت والألمنيوم والبوليكربون والـ PVC',
    subtitleTr: 'Kompozit panel, alüminyum, oluklu polikarbon ve sert PVC UV baskı',
    icon: 'fa-shield-halved',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [4])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      if (/ديكوتا|فوركس|فوتوبلوك|بليكسي|بلكسي|أكريليك|اكريليك|مغناطيس|dekota|foreks|fotoblok|pleksi|plexi|akrilik|magnet|mıknatıs/.test(txt)) return false;
      return /كومبوزيت|قوبوزيت|ألمنيوم|المنيوم|معدن|بوليكربون|مموج|pvc|kompozit|alüminyum|metal|polikarbon|oluklu/.test(txt);
    },
  },
  {
    id: 'rigid-magnet-folder',
    titleAr: 'المغناطيس الإعلاني للسيارات والألواح (Magnet UV)',
    titleTr: 'Araç ve Levha Mıknatıs (Magnet) UV Baskı',
    subtitleAr: 'ألواح ورولات مغناطيس إعلاني قوي لأبواب السيارات والأسطح المعدنية بطباعة UV',
    subtitleTr: 'Araç kapısı ve metal yüzeyler için güçlü magnet UV baskı',
    icon: 'fa-magnet',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [4])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /مغناطيس|ماغنيت|magnet|mıknatıs/.test(txt);
    },
  },

  // --- Cat 2: آرمات خارجية ---
  {
    id: 'signage-3d-letters-folder',
    titleAr: 'الحروف البارزة المضيئة (كروم / بليكسي / ألمنيوم)',
    titleTr: '3D Işıklı Kutu Harf Tabelalar (Krom / Pleksi / Alüminyum)',
    subtitleAr: 'حروف بارزة ثلاثية الأبعاد ستانلس كروم ذهبي وفضي وبليكسي وألمنيوم بإضاءة ليد سامسونج',
    subtitleTr: 'Paslanmaz krom, pleksi, alüminyum ve fileli 3D kutu harf tabela çeşitleri',
    icon: 'fa-font',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [2])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /حروف\s*بارز|أحرف\s*بارز|حرف\s*بارز|kutu\s*harf|كروم|ستانلس|krom\s*harf|pleksi\s*harf|alüminyum\s*harf/.test(txt);
    },
  },
  {
    id: 'signage-lightbox-flex-folder',
    titleAr: 'صناديق اللايت بوكس وآرمات الفلكس والواجهات',
    titleTr: 'Lightbox, Işıklı Vinil Germe ve Kompozit Cephe Tabelaları',
    subtitleAr: 'آرمات فلكس مضيئة وغير مضيئة، صناديق لايت بوكس قماشية، وواجهات كومبوزيت محفورة وتوتيم',
    subtitleTr: 'Lightbox, vinil germe, kompozit oyma, fener tabela ve totem sistemleri',
    icon: 'fa-sign-hanging',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [2])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      if (/حروف\s*بارز|أحرف\s*بارز|kutu\s*harf|شاش[ةه]\s*ليد|بروجكتور|كشاف|projeksiyon|kayan\s*yazı/.test(txt)) return false;
      return /لايت\s*بوكس|lightbox|فلكس|فينيل|كومبوزيت|فانوس|دائرية|توتيم|برج|آرم|ارم|لوح[ةه]|tabela|vinil|totem|fener/.test(txt);
    },
  },
  {
    id: 'signage-led-digital-folder',
    titleAr: 'شاشات الليد المتحركة وبروجكتور الشعار الضوئي',
    titleTr: 'LED Ekran, Kayan Yazı ve Logo Projeksiyon Sistemleri',
    subtitleAr: 'شاشات ليد إعلانية متحركة، لوحات صيدليات، وكشافات إسقاط الشعار الضوئي على الأرض',
    subtitleTr: 'Kayan yazı LED paneller, eczane tabelası ve zemin logo yansıtıcı projektörler',
    icon: 'fa-bolt',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [2])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /شاش[ةه]\s*ليد|بروجكتور|كشاف|إسقاط|صيدلي|kayan\s*yazı|led\s*panel|projeksiyon|eczane/.test(txt);
    },
  },

  // --- Cat 8: لوغو وديكور داخلي ---
  {
    id: 'indoor-3d-logo-folder',
    titleAr: 'شعارات ولوغو الجدران والاستقبال (3D)',
    titleTr: 'Ofis Duvar ve Karşılama Bankosu 3D Logo Tabelalar',
    subtitleAr: 'شعارات حائط بارزة خلف الاستقبال من الأكريليك المرايا والخشب والمعدن مع إضاءة مخفية',
    subtitleTr: 'Resepsiyon arkası 3D pleksi, ahşap ve metal kurumsal duvar logoları',
    icon: 'fa-gem',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [8])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      if (/نيون|neon|إرشادي|ارشادي|توجيه|أبواب|ابواب|باب\s*مكتب|yönlendirme|kapı\s*isim/.test(txt)) return false;
      return /شعار|لوغو|لوجو|استقبال|جدار|مرايا|بديل\s*الرخام|بديل\s*الخشب|logo|karşılama|mermer|lambri/.test(txt);
    },
  },
  {
    id: 'indoor-neon-folder',
    titleAr: 'لوحات النيون ليد السيليكون المضيئة (Neon LED)',
    titleTr: 'Esnek Silikon Neon LED Yazı ve Tasarımlar',
    subtitleAr: 'لافتات وشعارات نيون ليد سيليكون مرن للكافيهات والمطاعم والاستوديوهات',
    subtitleTr: 'Kafe, restoran ve stüdyolar için özel tasarım silikon Neon LED tabelalar',
    icon: 'fa-lightbulb',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [8])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /نيون|neon/.test(txt);
    },
  },
  {
    id: 'indoor-directional-folder',
    titleAr: 'لوحات أبواب المكاتب واللوحات الإرشادية والتوجيهية',
    titleTr: 'Kapı İsimlikleri, Kat Planı ve Yönlendirme Tabelaları',
    subtitleAr: 'لوحات أسماء الغرف والمكاتب، اللوحات الإرشادية للمشافي والفنادق، ولوحات الطوارئ',
    subtitleTr: 'Ofis kapı isimliği, bina kat yönlendirme ve acil çıkış levhaları',
    icon: 'fa-signs-post',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [8])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /إرشادي|ارشادي|توجيه|أبواب|ابواب|باب\s*مكتب|طوارئ|ترقيم|yönlendirme|kapı|kat\s*plan/.test(txt);
    },
  },

  // --- Cat 28: طباعة الفلكس والشوادر ---
  {
    id: 'flex-banners-folder',
    titleAr: 'طباعة الفلكس والبنرات الإعلانية (عادي وأوروبا وبلوك أوت)',
    titleTr: 'Vinil (Branda) ve Pankart Baskı Çeşitleri',
    subtitleAr: 'طباعة بنرات وفلكس إعلاني بجميع السماكات (عادي، كاست أوروبي، مضيء Backlit، ووجهين Blockout)',
    subtitleTr: 'Standart, Avrupa dökme, ışıklı backlit ve çift yön blockout vinil branda baskı',
    icon: 'fa-scroll',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [28])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return !/ميش|مش\s*مخرم|سقالات|mesh/.test(txt);
    },
  },
  {
    id: 'mesh-tarpaulin-folder',
    titleAr: 'طباعة الشوادر والميش المخرم للواجهات والسقالات',
    titleTr: 'Delikli Mesh Branda ve Cephe/İskele Giydirme',
    subtitleAr: 'طباعة ميش مثقب مقاوم للرياح لتغليف واجهات المباني والسقالات والمشاريع الهندسية',
    subtitleTr: 'Rüzgara dayanıklı delikli mesh branda ve bina cephe kaplama',
    icon: 'fa-building-shield',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [28])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /ميش|مش\s*مخرم|سقالات|mesh/.test(txt);
    },
  },

  // --- Cat 3: لواصق البلور والفينيل ---
  {
    id: 'vinyl-window-folder',
    titleAr: 'لواصق وفينيل الواجهات والزجاج (عادي / مخرم / رملي / حماية)',
    titleTr: 'Cam Folyo / One Way Vision / Kumlama ve Laminasyon',
    subtitleAr: 'فينيل لاصق لامع ومات، فينيل مخرم One Way، فينيل رملي مغبش، تظليل، وعواكس ضوئية',
    subtitleTr: 'Parlak/mat folyo, delikli cam folyosu, kumlama, reflektif ve zemin folyosu',
    icon: 'fa-window-maximize',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [3])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return !/باس\s*كيس|باس-كيس|baskes|bas-kes|dtf|كريستال|قص\s*آلي|مقصوص/.test(txt);
    },
  },
  {
    id: 'vinyl-baskes-uvdtf-folder',
    titleAr: 'ستيكرات القص الآلي (Bas-Kes) وملصقات الكريستال UV DTF',
    titleTr: 'Bas-Kes Özel Kesim Folyo Sticker ve UV DTF Kristal Etiket',
    subtitleAr: 'ملصقات فينيل مقصوصة حول الشكل (Die-Cut / Kiss-Cut) وملصقات كريستال بارزة UV DTF',
    subtitleTr: 'Özel kontür kesimli bas-kes folyo etiketler ve kabartmalı UV DTF transfer',
    icon: 'fa-scissors',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [3])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /باس\s*كيس|باس-كيس|baskes|bas-kes|dtf|كريستال|قص\s*آلي|مقصوص/.test(txt);
    },
  },

  // --- Cat 7: ورق الجدران والكانفاس والبوسترات ---
  {
    id: 'wallpaper-folder',
    titleAr: 'ورق الجدران المخصص ثلاثي الأبعاد (3D Wallpaper)',
    titleTr: 'Özel Tasarım 3D Silinebilir Duvar Kağıdı',
    subtitleAr: 'طباعة ورق جدران مخصص حسب مقاس الحائط للمنازل والمكاتب والمطاعم بخامات قابلة للمسح',
    subtitleTr: 'Duvar ölçünüze özel üretilen tekstil dokulu silinebilir 3D duvar kağıtları',
    icon: 'fa-scroll',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [7])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /ورق\s*جدران|ورق\s*حائط|duvar\s*kağıdı/.test(txt);
    },
  },
  {
    id: 'canvas-folder',
    titleAr: 'لوحات الكانفاس الإيطالي المشدودة على خشب (Canvas)',
    titleTr: 'Ahşap Şaseli Pamuklu Kanvas Tablo Baskı',
    subtitleAr: 'لوحات قماش كانفاس قطني مشدودة على إطار خشبي مخفي جاهزة للتعليق بجميع المقاسات',
    subtitleTr: 'Gizli ahşap şaseye gerilmiş yüksek çözünürlüklü kanvas tablolar',
    icon: 'fa-palette',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [7])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /كانفاس|كنفاس|kanvas|canvas/.test(txt);
    },
  },
  {
    id: 'posters-billboard-folder',
    titleAr: 'البوسترات الجدارية والطرقية (Billboard & CLP)',
    titleTr: 'Billboard, Raket (CLP) ve Büyük Ebat Poster Baskı',
    subtitleAr: 'طباعة إعلانات الطرق البيلبورد Blueback وبوسترات المولات ومواقف الباصات',
    subtitleTr: 'Blueback billboard, raket pano (CLP) ve iç/dış mekan afiş baskıları',
    icon: 'fa-image',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [7])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      if (/ورق\s*جدران|ورق\s*حائط|duvar\s*kağıdı|كانفاس|كنفاس|kanvas|canvas/.test(txt)) return false;
      return /بيلبورد|بوستر|طرق|billboard|raket|clp|poster|afiş/.test(txt);
    },
  },

  // --- Cat 26: خدمات التركيب والصيانة الميدانية ---
  {
    id: 'install-signage-maintenance-folder',
    titleAr: 'تركيب وصيانة الآرمات واللوحات الإعلانية والواجهات',
    titleTr: 'Tabela, Kutu Harf, Cephe Montaj ve Bakım Hizmetleri',
    subtitleAr: 'تركيب الآرمات والحروف البارزة بالونش، وصيانة الإضاءة والترانسات وتجديد الواجهات',
    subtitleTr: 'Tabela montajı, vinçli kurulum, LED/trafo tamiri ve periyodik bakım',
    icon: 'fa-screwdriver-wrench',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [26])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /آرم|ارم|لوح|حروف|صيانة|كومبوزيت|ونش|tabela|harf|bakım|tamir|cephe/.test(txt);
    },
  },
  {
    id: 'install-vinyl-decor-folder',
    titleAr: 'تركيب ولصق الفينيل وورق الجدران والديكور الداخلي',
    titleTr: 'Folyo, Cam Giydirme, Duvar Kağıdı ve Dekor Uygulama',
    subtitleAr: 'فنيون مختصون للصق فينيل الواجهات والسيارات وتركيب ورق الجدران وبديل الرخام والخشب',
    subtitleTr: 'Vitrin folyo kaplama, araç giydirme, duvar kağıdı ve panel montaj işçiliği',
    icon: 'fa-Paint-roller',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [26])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      if (/آرم|ارم|لوح|حروف|صيانة|ونش|tabela|harf|bakım|tamir/.test(txt)) return false;
      return /فينيل|ستيكر|ورق\s*جدران|رخام|خشب|تلفزيون|سيار|folyo|cam|duvar|panel|araç/.test(txt);
    },
  },

  // ============================================================================
  // المظلة 2: ستاندات العرض والرايات الإعلانية (Umbrella 2)
  // ============================================================================

  // --- Cat 5: أعلام الريشة والشاطئ ---
  {
    id: 'beach-flags-sets-folder',
    titleAr: 'أطقم أعلام الريشة والشاطئ والدمعة (Yelken / Olta)',
    titleTr: 'Yelken, Olta ve Damla Plaj Bayrağı Takımları',
    subtitleAr: 'أطقم أعلام الريشة الشراعية بجميع المقاسات والارتفاعات شاملة السارية والقاعدة أو القماش فقط',
    subtitleTr: 'Tüm boylarda yelken ve damla bayrak setleri ve yedek kumaş baskıları',
    icon: 'fa-flag',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [5])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return !/قاعد[ةه]\s*فقط|ساري[ةه]\s*فقط|قطع\s*غيار|إكسسوار|اكسسوار|bidon|yedek\s*direk/.test(txt);
    },
  },
  {
    id: 'flag-bases-poles-folder',
    titleAr: 'قواعد وسواري وإكسسوارات الأعلام',
    titleTr: 'Bayrak Bidonu, Su Tankı ve Yedek Direk Aksesuarları',
    subtitleAr: 'قواعد أعلام مائية وحديدية، سواري فايبر وألمنيوم، وأوتاد تثبيت أرضية',
    subtitleTr: 'Su bidonu, çapraz demir ayak, burgu kazık ve yedek bayrak direkleri',
    icon: 'fa-anchor',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [5])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /قاعد[ةه]\s*فقط|ساري[ةه]\s*فقط|قطع\s*غيار|إكسسوار|اكسسوار|bidon|yedek\s*direk/.test(txt);
    },
  },

  // --- Cat 6: ستاندات الرول أب والمسرح ---
  {
    id: 'rollup-xbanner-folder',
    titleAr: 'ستاندات الرول أب والإكس بنر (Roll-Up & X-Banner)',
    titleTr: 'Roll-Up Banner ve X-Banner Stand Çeşitleri',
    subtitleAr: 'ستاندات رول أب ألمنيوم (85×200، 100×200، 120×200، 150×200 سم) وستاندات إكس بنر',
    subtitleTr: '85x200, 100x200, 120x200, 150x200 cm Roll-Up ve X-Banner modelleri',
    icon: 'fa-scroll',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [6])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /رول\s*أب|رول\s*اب|إكس\s*بنر|اكس\s*بنر|إكس\s*بانر|roll-up|rollup|x-banner|x\s*banner/.test(txt);
    },
  },
  {
    id: 'spider-backdrop-folder',
    titleAr: 'ستاندات المسرح والخلفية العنكبوتية (Örümcek Stand)',
    titleTr: 'Örümcek Stand (Pop-Up Sahne & Fuar Arka Plan)',
    subtitleAr: 'ستاندات مسرح ومعارض عنكبوتية مستقيمة ومنحنية وكاونترات استقبال المؤتمرات',
    subtitleTr: 'Düz ve oval örümcek standlar, kumaş backdrop ve fuar karşılama sistemleri',
    icon: 'fa-chalkboard',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [6])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      if (/رول\s*أب|رول\s*اب|إكس\s*بنر|اكس\s*بنر|roll-up|rollup|x-banner/.test(txt)) return false;
      return /مسرح|عنكبوت|أورومجيك|اورومجيك|خلفية|بوب\s*أب|örümcek|pop-up|backdrop|sahne/.test(txt);
    },
  },

  // --- Cat 32: طاولات الترويج وستاندات العرض ---
  {
    id: 'promo-tables-folder',
    titleAr: 'طاولات الترويج والتذوق للمعارض والمولات',
    titleTr: 'Tanıtım ve Tadım Standı Masaları (Fasulye / Kare)',
    subtitleAr: 'طاولات ترويج وتذوق مطبوعة بالكامل مع تاج علوي وحقيبة حمل للمعارض والجمعيات',
    subtitleTr: 'Çantalı plastik ve alüminyum tanıtım / tadım standı çeşitleri',
    icon: 'fa-store',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [32])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /طاول[ةه]\s*ترويج|تذوق|فاصوليا|كاونتر|tanıtım\s*stand|tadım\s*stand|fasulye/.test(txt);
    },
  },
  {
    id: 'menu-brochure-stands-folder',
    titleAr: 'ستاندات المنيو والبروشور والمجسمات الكرتونية',
    titleTr: 'Menü Panosu, Broşürlük ve Ayaklı Kartonet Standlar',
    subtitleAr: 'ستاندات عرض الكتالوجات والبروشورات، لوحات المنيو المعدنية، وستاندات المجسمات الكرتونية',
    subtitleTr: 'Katalog/broşür standları, ayaklı menü panoları ve fotoblok/kartonet maketler',
    icon: 'fa-book-open-reader',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [32])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return !/طاول[ةه]\s*ترويج|تذوق|فاصوليا|كاونتر|tanıtım\s*stand|tadım\s*stand|fasulye/.test(txt);
    },
  },

  // --- Cat 33: ستاندات الرصيف والدوبا والإطارات ---
  {
    id: 'pavement-duba-folder',
    titleAr: 'ستاندات الرصيف والدوبا الإعلانية وممنوع الوقوف',
    titleTr: 'Reklam Dubası ve Kaldırım Panoları',
    subtitleAr: 'دوبات بلاستيك بقاعدة مائية وستاندات رصيف ألمنيوم وكومبوزيت لوجهين',
    subtitleTr: 'Su bidonlu plastik reklam dubaları ve çift yönlü kaldırım panoları',
    icon: 'fa-road',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [33])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /دوبا|رصيف|ممنوع\s*الوقوف|duba|kaldırım/.test(txt);
    },
  },
  {
    id: 'snap-frames-folder',
    titleAr: 'إطارات البوسترات الألمنيوم (تيك تاك Aç-Kapa)',
    titleTr: 'Alüminyum Aç-Kapa (Tiktak) Afiş Çerçeveleri',
    subtitleAr: 'إطارات ألمنيوم تيك تاك سهلة الفتح لتبديل البوسترات بمقاسات A4 و A3 و 50×70 و 70×100 سم',
    subtitleTr: 'A4, A3, 50x70 ve 70x100 cm alüminyum aç-kapa poster çerçeveleri',
    icon: 'fa-crop-simple',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [33])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /إطار|اطار|تيك\s*تاك|برواز|çerçeve|tiktak|aç-kapa|ac-kapa/.test(txt);
    },
  },

  // ============================================================================
  // المظلة 3: المطبوعات الورقية والشركات (Umbrella 3)
  // ============================================================================

  // --- Cat 9: بطاقات العمل والكروت ---
  {
    id: 'bizcards-standard-folder',
    titleAr: 'كروت الفيزيت التجارية والاقتصادية (350gr)',
    titleTr: 'Standart ve Ekonomik Kartvizitler (350gr)',
    subtitleAr: 'كروت فيزيت كوشيه 350gr سلوفان مات أو لامع وجه ووجهين ومقاسات متنوعة',
    subtitleTr: '350gr kuşe mat/parlak selefonlu ticari kartvizit çeşitleri',
    icon: 'fa-id-card',
    match: (p) => {
      if (Number(p.catId) !== 9) return false;
      const s = (p.subCatName || '').toLowerCase();
      const n = (p.nameAr || '').toLowerCase();
      const sku = (p.sku || p.id || '').toUpperCase();
      if (sku === 'NFC' || sku === 'HANG-TAG' || sku === 'PVCASKI' || s.includes('باجات المعارض')) return false;
      const isBizCard = s.includes('كروت الفيزيت') || n.includes('كرت فيزيت');
      if (!isBizCard) return false;
      return (
        !n.includes('700gr') &&
        !n.includes('800gr') &&
        !n.includes('560gr') &&
        !n.includes('شفاف') &&
        !n.includes('pvc') &&
        !n.includes('بلاستيك') &&
        !n.includes('ختم ذهبي') &&
        !n.includes('ختم فضي') &&
        !n.includes('توال') &&
        !n.includes('كرافت') &&
        !n.includes('فانتزي')
      );
    },
  },
  {
    id: 'bizcards-vip-folder',
    titleAr: 'كروت الفيزيت الملكية VIP (700gr ونافر وختم ذهبي/فضي)',
    titleTr: 'VIP Lüks, Kabartma Laklı ve Yaldızlı Kartvizitler',
    subtitleAr: 'كروت النخبة السميكة 700gr، البصمة الذهبية والفضية، اللك النافر، والقص الخاص',
    subtitleTr: '700gr sıvama, altın/gümüş varak, laklı ve özel kesim VIP kartvizitler',
    icon: 'fa-crown',
    match: (p) => {
      if (Number(p.catId) !== 9) return false;
      const s = (p.subCatName || '').toLowerCase();
      const n = (p.nameAr || '').toLowerCase();
      const sku = (p.sku || p.id || '').toUpperCase();
      if (sku === 'NFC' || sku === 'HANG-TAG' || sku === 'PVCASKI' || s.includes('باجات المعارض')) return false;
      const isBizCard = s.includes('كروت الفيزيت') || n.includes('كرت فيزيت');
      if (!isBizCard) return false;
      return (
        n.includes('700gr') ||
        n.includes('800gr') ||
        n.includes('560gr') ||
        n.includes('ختم ذهبي') ||
        n.includes('ختم فضي') ||
        n.includes('توال') ||
        n.includes('كرافت') ||
        n.includes('فانتزي') ||
        n.includes('شفاف') ||
        n.includes('pvc') ||
        n.includes('بلاستيك')
      );
    },
  },

  // --- Cat 12: البروشورات والمنيو والكتالوجات ---
  {
    id: 'brochures-economy-folder',
    titleAr: 'بروشورات وفلايرات العروض والتوزيع (105gr - 115gr - 130gr)',
    titleTr: 'Ekonomik Broşür ve El İlanları (105gr - 130gr)',
    subtitleAr: 'نشرات العروض والتخفيضات والتوزيع الميداني بمقاسات A7 و A6 و A5 و A4 و A3',
    subtitleTr: 'A7, A6, A5, A4 ve A3 ebatlarında kampanya ve dağıtım broşürleri',
    icon: 'fa-newspaper',
    match: (p) => {
      if (Number(p.catId) !== 12 && !(p.subCatName || '').includes('البروشورات')) return false;
      const n = (p.nameAr || '').toLowerCase();
      const s = (p.subCatName || '').toLowerCase();
      const sku = (p.sku || p.id || '').toUpperCase();
      if (n.includes('بوستر') || sku.startsWith('AF')) return false;
      return (
        sku.startsWith('105-') ||
        sku.startsWith('115-') ||
        sku.startsWith('130-') ||
        /105\s*gr|115\s*gr|130\s*gr|105\s*غرام|115\s*غرام|فلاير|توزيع|اقتصادي/.test(`${n} ${s}`)
      );
    },
  },
  {
    id: 'brochures-pro-folder',
    titleAr: 'بروشورات ومنيوهات الشركات المقواة (128gr - 200gr - 350gr سلوفان)',
    titleTr: 'Kurumsal Kalın Broşür, Katalog ve Menüler (128gr - 350gr)',
    subtitleAr: 'بروشورات الشركات والعيادات ومنيوهات المطاعم والكتالوجات بمقاسات A7 و A5 و A4 و A3',
    subtitleTr: '128gr, 170gr, 200gr ve 350gr selefonlu kurumsal broşür, katalog ve menü çeşitleri',
    icon: 'fa-book-open',
    match: (p) => {
      if (Number(p.catId) !== 12 && !(p.subCatName || '').includes('البروشورات')) return false;
      const n = (p.nameAr || '').toLowerCase();
      const s = (p.subCatName || '').toLowerCase();
      const sku = (p.sku || p.id || '').toUpperCase();
      if (n.includes('بوستر') || sku.startsWith('AF')) return false;
      if (
        sku.startsWith('105-') ||
        sku.startsWith('115-') ||
        sku.startsWith('130-') ||
        /105\s*gr|115\s*gr|130\s*gr/.test(`${n} ${s}`)
      ) {
        return false;
      }
      return (
        sku.startsWith('128-') ||
        sku.startsWith('170-') ||
        sku.startsWith('200-') ||
        /128\s*gr|150\s*gr|170\s*gr|200\s*gr|250\s*gr|300\s*gr|350\s*gr|بروشور|منيو|مينو|كتالوج|كتيب|مطوي/.test(`${n} ${s}`)
      );
    },
  },
  {
    id: 'wall-posters-folder',
    titleAr: 'بوسترات الواجهات والحائط الإعلانية (35×50 / 50×70 / 70×100)',
    titleTr: 'Duvar ve Vitrin Afiş / Poster Baskı',
    subtitleAr: 'بوسترات جدارية للواجهات والمهرجانات والفعاليات بمقاسات 34×49 و 49×69 و 70×100 سم',
    subtitleTr: '35x50, 50x70 ve 70x100 cm parlak kuşe afiş ve posterler',
    icon: 'fa-scroll',
    match: (p) => {
      const n = (p.nameAr || '').toLowerCase();
      const s = (p.subCatName || '').toLowerCase();
      const sku = (p.sku || p.id || '').toUpperCase();
      return (
        (s.includes('بوسترات الحائط') || s.includes('بوسترات الواجهات والحائط') || sku.startsWith('AF') || Number(p.catId) === 12) &&
        n.includes('بوستر')
      );
    },
  },

  // --- Cat 11: الملصقات والستيكرات الورقية ---
  {
    id: 'stickers-product-folder',
    titleAr: 'ستيكرات العبوات والمنتجات والشعارات المقصوصة',
    titleTr: 'Ürün, Kavanoz ve Özel Kesim Logo Etiketleri',
    subtitleAr: 'ملصقات المنتجات، العبوات، العطور، والقص الخاص والختم الذهبي',
    subtitleTr: 'Parlak kuşe, özel kesim, yaldızlı ve arkası kesik ürün etiketleri',
    icon: 'fa-tags',
    match: (p) => {
      if (Number(p.catId) !== 11 && !(p.subCatName || '').includes('الملصقات والستيكرات الورقية')) return false;
      const sku = (p.sku || p.id || '').toUpperCase();
      return !sku.includes('BOBIN') && !['EA3', 'EA4', 'EA5', 'ETL', 'ETM'].includes(sku);
    },
  },
  {
    id: 'stickers-large-folder',
    titleAr: 'ستيكرات وبوسترات الكراتين والواجهات الكبيرة (A5 / A4 / A3)',
    titleTr: 'Büyük Ebat Koli ve Vitrin Etiketleri (A5 / A4 / A3)',
    subtitleAr: 'ملصقات كراتين التصدير، البراميل، الآلات، وبوسترات الحائط اللاصقة',
    subtitleTr: 'A5, A4, A3 ve jumbo ebat yapışkanlı koli ve makine etiketleri',
    icon: 'fa-note-sticky',
    match: (p) => {
      if (Number(p.catId) !== 11 && !(p.subCatName || '').includes('الملصقات والستيكرات الورقية')) return false;
      const sku = (p.sku || p.id || '').toUpperCase();
      return ['EA3', 'EA4', 'EA5', 'ETL', 'ETM'].includes(sku);
    },
  },

  // --- Cat 36: الفولدرات وحافظات العقود ---
  {
    id: 'folders-standard-folder',
    titleAr: 'فولدرات الشركات وحافظات العقود القياسية (350gr)',
    titleTr: 'Standart Kurumsal Sunum Dosyaları (350gr)',
    subtitleAr: 'فولدرات شركات 350gr سلوفان مات أو لامع بطباعة وجه أو وجهين مع جيب داخلي',
    subtitleTr: '350gr kuşe cepli kurumsal sunum dosyaları',
    icon: 'fa-folder-open',
    match: (p, activeCat) => {
      if (activeCat > 0 && activeCat !== 36) return false;
      if (Number(p.catId) !== 36 && !(p.subCatName || '').includes('الفولدرات وحافظات العقود')) return false;
      const n = (p.nameAr || '').toLowerCase();
      return !n.includes('400gr') && !n.includes('vip');
    },
  },
  {
    id: 'folders-vip-folder',
    titleAr: 'فولدرات المشاريع الكبرى الفاخرة VIP (400gr ونافر/بصمة)',
    titleTr: 'VIP Kalın 400gr & Kabartma Laklı Sunum Dosyaları',
    subtitleAr: 'فولدرات فائقة السماكة 400gr مع لك نافر بارز أو ختم ذهبي للشركات القابضة',
    subtitleTr: '400gr kalın kuşe, kısmi laklı ve yaldızlı VIP dosyalar',
    icon: 'fa-folder-plus',
    match: (p, activeCat) => {
      if (activeCat > 0 && activeCat !== 36) return false;
      if (Number(p.catId) !== 36 && !(p.subCatName || '').includes('الفولدرات وحافظات العقود')) return false;
      const n = (p.nameAr || '').toLowerCase();
      return n.includes('400gr') || n.includes('vip');
    },
  },

  // --- Cat 38: الأظرف الرسمية ---
  {
    id: 'envelopes-diplomat-folder',
    titleAr: 'أظرف المراسلات الدبلوماسية للشركات (10.5×24 سم)',
    titleTr: 'Kurumsal Diplomat Zarf Çeşitleri (10.5×24 cm)',
    subtitleAr: 'أظرف مراسلات رسمية دبلوماسية بطباعة لون واحد أو لونين أو ملونة بالكامل',
    subtitleTr: 'Tek renk, çift renk ve CMYK baskılı diplomat zarflar',
    icon: 'fa-envelope',
    match: (p, activeCat) => {
      if (activeCat > 0 && activeCat !== 38) return false;
      if (Number(p.catId) !== 38 && !(p.subCatName || '').includes('الأظرف الرسمية')) return false;
      const n = (p.nameAr || '').toLowerCase();
      return n.includes('دبلوماسي') || (p.sku || '').toUpperCase().startsWith('DZ');
    },
  },
  {
    id: 'envelopes-catalog-folder',
    titleAr: 'أظرف المستندات والكتيبات والعقود (A5 / A4)',
    titleTr: 'Torba ve Katalog Zarfları (A5 / A4)',
    subtitleAr: 'أظرف كيس للمستندات والكتالوجات والعقود بمقاسات متوسطة A5 وكبيرة A4',
    subtitleTr: 'A5 ve A4 ebatlarında kurumsal torba zarflar',
    icon: 'fa-envelope-open-text',
    match: (p, activeCat) => {
      if (activeCat > 0 && activeCat !== 38) return false;
      if (Number(p.catId) !== 38 && !(p.subCatName || '').includes('الأظرف الرسمية')) return false;
      const n = (p.nameAr || '').toLowerCase();
      return !n.includes('دبلوماسي') && !(p.sku || '').toUpperCase().startsWith('DZ');
    },
  },

  // --- Cat 39: دفاتر الفواتير المكربنة ---
  {
    id: 'ncr-invoices-2copy-folder',
    titleAr: 'دفاتر الفواتير وسندات القبض المكربنة (نسختين 1+1)',
    titleTr: '2 Nüshalı (1+1) Otokopili Fatura ve Tahsilat Makbuzları',
    subtitleAr: 'دفاتر فواتير وإيصالات قبض مكربنة نسختين (أصل + صورة) بمقاسات A4 و A5 و A6',
    subtitleTr: 'A4, A5 ve A6 ebatlarında 2 nüshalı otokopili makbuz ve sipariş koçanları',
    icon: 'fa-file-invoice',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [39])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /نسختين|2\s*نسخ|1\+1|2\s*nüsha/.test(txt) || !/3\s*نسخ|ثلاث\s*نسخ|1\+2|3\s*nüsha/.test(txt);
    },
  },
  {
    id: 'ncr-invoices-3copy-folder',
    titleAr: 'دفاتر الفواتير والإرساليات المكربنة (3 نسخ 1+2)',
    titleTr: '3 Nüshalı (1+2) Otokopili İrsaliye ve Sözleşme Koçanları',
    subtitleAr: 'دفاتر فواتير وعقود وإرساليات شحن مكربنة 3 نسخ (أصل + صورتين) مع ترقيم متسلسل',
    subtitleTr: 'A4 ve A5 ebatlarında 3 nüshalı numaralı otokopili irsaliye ve servis formları',
    icon: 'fa-copy',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [39])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /3\s*نسخ|ثلاث\s*نسخ|1\+2|3\s*nüsha/.test(txt);
    },
  },

  // --- Cat 40: مكعبات ودفاتر الملاحظات ---
  {
    id: 'notepads-cube-folder',
    titleAr: 'مكعبات وحافظات الملاحظات المكتبية بعلبة مطبوعة',
    titleTr: 'Baskılı Küp Bloknot ve Masaüstü Notluklar',
    subtitleAr: 'مكعبات ورق ملاحظات 250 و 500 ورقة وحافظات مكتبية طولية بشعار شركتك',
    subtitleTr: '250 ve 500 yapraklı kutulu küp bloknot modelleri',
    icon: 'fa-cube',
    match: (p) => {
      if (Number(p.catId) !== 40 && !(p.subCatName || '').includes('مكعبات ودفاتر الملاحظات')) return false;
      const n = (p.nameAr || '').toLowerCase();
      return n.includes('مكعب') || n.includes('ستاند وحافظة الملاحظات');
    },
  },
  {
    id: 'notebooks-spiral-folder',
    titleAr: 'دفاتر الملاحظات بسلك سبيرال (A6 / A5 / A4)',
    titleTr: 'Spiralli Kurumsal Not Defterleri (A6 / A5 / A4)',
    subtitleAr: 'دفاتر شركات ومؤتمرات بسلك حلزوني علوي أو جانبي بغلاف ملون مقوى',
    subtitleTr: 'Üstten ve yandan spiralli A6, A5 ve A4 kurumsal defterler',
    icon: 'fa-book',
    match: (p) => {
      if (Number(p.catId) !== 40 && !(p.subCatName || '').includes('مكعبات ودفاتر الملاحظات')) return false;
      const n = (p.nameAr || '').toLowerCase();
      return n.includes('سبيرال') || n.includes('سلك');
    },
  },
  {
    id: 'notebooks-american-folder',
    titleAr: 'دفاتر الشركات الفاخرة بغلاف كبس أمريكي (بدون سلك)',
    titleTr: 'Amerikan Ciltli Kapaklı Not Defterleri',
    subtitleAr: 'دفاتر ملاحظات ومؤتمرات أنيقة بكبس حراري أمريكي بمقاسات A6 و A5 و A4',
    subtitleTr: 'A6, A5 ve A4 ebatlarında kapaklı amerikan cilt bloknotlar',
    icon: 'fa-book-bookmark',
    match: (p) => {
      if (Number(p.catId) !== 40 && !(p.subCatName || '').includes('مكعبات ودفاتر الملاحظات')) return false;
      const n = (p.nameAr || '').toLowerCase();
      return n.includes('كبس أمريكي');
    },
  },
  {
    id: 'notepads-glued-folder',
    titleAr: 'مفكرات المكتب العملية بغراء علوي (بدون غلاف)',
    titleTr: 'Üstten Tutkallı Kapaksız Masa Bloknotları',
    subtitleAr: 'مفكرات مسودات واجتماعات عملية 50 ورقة بمقاسات A6 و A5 و A4',
    subtitleTr: '50 yapraklı A6, A5 ve A4 pratik tutkallı bloknotlar',
    icon: 'fa-clipboard',
    match: (p) => {
      if (Number(p.catId) !== 40 && !(p.subCatName || '').includes('مكعبات ودفاتر الملاحظات')) return false;
      const n = (p.nameAr || '').toLowerCase();
      return n.includes('غراء علوي');
    },
  },

  // --- Cat 13: الأختام والشهادات والتقاويم ---
  {
    id: 'stamps-rect-folder',
    titleAr: 'الأختام الأوتوماتيكية المستطيلة وأختام الجيب والأطباء',
    titleTr: 'Otomatik Şirket, Cep ve Doktor Kaşeleri',
    subtitleAr: 'أختام الشركات الرسمية (4-6 أسطر)، أختام الأطباء، ختم الجيب، وقلم الختم',
    subtitleTr: 'Kendinden mürekkepli dikdörtgen şirket, cep ve kalem kaşeler',
    icon: 'fa-stamp',
    match: (p) => {
      if (Number(p.catId) !== 13 && !(p.subCatName || '').includes('الأختام والشهادات')) return false;
      const sku = (p.sku || p.id || '').toUpperCase();
      const n = (p.nameAr || '').toLowerCase();
      return n.includes('ختم') && !sku.startsWith('MOBI-R');
    },
  },
  {
    id: 'stamps-round-folder',
    titleAr: 'الأختام الدائرية الرسمية للمؤسسات والنقابات (R24 - R50)',
    titleTr: 'Yuvarlak Resmi Kurum ve Onay Kaşeleri (R24 - R50)',
    subtitleAr: 'أختام دائرية أوتوماتيكية بأقطار 24 مم و 30 مم و 40 مم و 50 مم',
    subtitleTr: '24mm, 30mm, 40mm ve 50mm çapında otomatik yuvarlak kaşeler',
    icon: 'fa-certificate',
    match: (p) => {
      if (Number(p.catId) !== 13 && !(p.subCatName || '').includes('الأختام والشهادات')) return false;
      const sku = (p.sku || p.id || '').toUpperCase();
      return sku.startsWith('MOBI-R');
    },
  },
  {
    id: 'certificates-folder',
    titleAr: 'شهادات التقدير والتكريم الرسمية والملكية',
    titleTr: 'Teşekkür ve Başarı Sertifikaları (A4)',
    subtitleAr: 'شهادات تكريم A4 ورق كوشيه 350gr أو ورق مقمش توال فاخر 280gr',
    subtitleTr: '350gr kuşe ve 280gr dokulu tuale kağıt sertifika baskı',
    icon: 'fa-award',
    match: (p) => {
      if (Number(p.catId) !== 13 && !(p.subCatName || '').includes('الأختام والشهادات')) return false;
      const sku = (p.sku || p.id || '').toUpperCase();
      const n = (p.nameAr || '').toLowerCase();
      return sku.startsWith('SERTIFIKA') || n.includes('شهاد');
    },
  },

  // --- Cat 16: منتجات وخدمات السيارات ---
  {
    id: 'car-oil-cards-folder',
    titleAr: 'كروت صيانة وتغيير الزيت للسيارات',
    titleTr: 'Oto Yağ Değişim ve Bakım Kartları',
    subtitleAr: 'جميع مقاسات وتصاميم كروت غيار الزيت والصيانة الدورية للمحركات والمغاسل',
    subtitleTr: 'Servis ve oto yıkamalar için yağ değişim kartı modelleri',
    icon: 'fa-oil-can',
    match: (p) => {
      const n = (p.nameAr || '').toLowerCase();
      return n.includes('كرت صيانة وتغيير الزيت') || n.includes('كروت صيانة وتغيير الزيت');
    },
  },
  {
    id: 'car-fresheners-folder',
    titleAr: 'معطرات السيارات الترويجية بالشعار',
    titleTr: 'Baskılı Promosyon Oto Kokuları',
    subtitleAr: 'معطرات سيارات معلقة بقص خاص على شكل شعارك وبمقاسات متعددة',
    subtitleTr: 'Özel kesim logolu promosyon oto kokusu çeşitleri',
    icon: 'fa-spray-can-sparkles',
    match: (p) => {
      const n = (p.nameAr || '').toLowerCase();
      const s = (p.subCatName || '').toLowerCase();
      return n.includes('معطر سيارة') || s.includes('معطرات السيارات');
    },
  },
  {
    id: 'car-floormats-folder',
    titleAr: 'دواسات الأرضية الورقية لمغاسل ومراكز السيارات',
    titleTr: 'Oto Yıkama Kağıt Paspas Çeşitleri',
    subtitleAr: 'دواسات أرضية ورقية 34×49 سم للمغاسل ومراكز الخدمة (أبيض ناصع 80gr وكرافت طبيعي 85gr)',
    subtitleTr: '80gr beyaz ve 85gr kraft oto yıkama paspasları',
    icon: 'fa-car',
    match: (p) => {
      const n = (p.nameAr || '').toLowerCase();
      return n.includes('دواسات الأرضية الورقية') || n.includes('دواسات ورقية');
    },
  },

  // ============================================================================
  // المظلة 4: التغليف والعلب وحلول المطاعم (Umbrella 4)
  // ============================================================================

  // --- Cat 41: الأكياس والحقائب المطبوعة ---
  {
    id: 'cardboard-bags-vertical-folder',
    titleAr: 'حقائب الكرتون العمودية الفاخرة (بيد حبل)',
    titleTr: 'Dikey Lüks Karton Çantalar',
    subtitleAr: 'حقائب كرتون عمودية للإكسسوارات، الملفات A4، الأزياء، العباءات، والبوتيكات',
    subtitleTr: 'Butik, giyim, A4 dosya ve hediyelik dikey karton çanta ebatları',
    icon: 'fa-bag-shopping',
    match: (p) => {
      const s = (p.subCatName || '').toLowerCase();
      const n = (p.nameAr || '').toLowerCase();
      const tr = (p.nameTr || '').toLowerCase();
      const sku = (p.sku || p.id || '').toUpperCase();
      const isCardboardBag =
        s.includes('أكياس وحقائب الكرتون الفاخرة') ||
        s.includes('حقائب الكرتون') ||
        /^CAN\d+(-SERIES)?$/.test(sku);
      return (
        isCardboardBag &&
        !s.includes('الأفقية') &&
        !s.includes('المربعة') &&
        (n.includes('عمودية') || tr.includes('dikey') || s.includes('العمودية'))
      );
    },
  },
  {
    id: 'cardboard-bags-horizontal-folder',
    titleAr: 'حقائب الكرتون الأفقية والعريضة الفاخرة',
    titleTr: 'Yatay Lüks Karton Çantalar',
    subtitleAr: 'حقائب كرتون أفقية للبدلات، الأحذية، المفارش، والهدايا الرسمية',
    subtitleTr: 'Giyim, ayakkabı ve tekstil için yatay karton çanta ebatları',
    icon: 'fa-shopping-bag',
    match: (p) => {
      const s = (p.subCatName || '').toLowerCase();
      const n = (p.nameAr || '').toLowerCase();
      const tr = (p.nameTr || '').toLowerCase();
      const sku = (p.sku || p.id || '').toUpperCase();
      const isCardboardBag =
        s.includes('أكياس وحقائب الكرتون الفاخرة') ||
        s.includes('حقائب الكرتون') ||
        /^CAN\d+(-SERIES)?$/.test(sku);
      return (
        isCardboardBag &&
        (n.includes('أفقية') || tr.includes('yatay') || s.includes('الأفقية'))
      );
    },
  },
  {
    id: 'cardboard-bags-widebase-folder',
    titleAr: 'حقائب الكرتون المربعة وبقاعدة عريضة (للعلب والحلويات)',
    titleTr: 'Geniş Körüklü & Kare Karton Çantalar',
    subtitleAr: 'حقائب كرتون بقاعدة عريضة 10-17 سم مخصصة لعلب الحلويات، العطور، والتحف',
    subtitleTr: 'Kutu, tatlı ve kozmetik için geniş tabanlı karton çantalar',
    icon: 'fa-gift',
    match: (p) => {
      const s = (p.subCatName || '').toLowerCase();
      const n = (p.nameAr || '').toLowerCase();
      const tr = (p.nameTr || '').toLowerCase();
      const sku = (p.sku || p.id || '').toUpperCase();
      const isCardboardBag =
        s.includes('أكياس وحقائب الكرتون الفاخرة') ||
        s.includes('حقائب الكرتون') ||
        /^CAN\d+(-SERIES)?$/.test(sku);
      return (
        isCardboardBag &&
        !n.includes('عمودية') &&
        !tr.includes('dikey') &&
        !n.includes('أفقية') &&
        !tr.includes('yatay')
      );
    },
  },

  // --- Cat 14: علب المنتجات وصناديق الشحن ---
  {
    id: 'kt-standard-boxes-folder',
    titleAr: 'علب المنتجات الكرتونية القياسية (KT1 - KT14)',
    titleTr: 'Standart Ürün Kutuları (KT1 - KT14)',
    subtitleAr: '14 مقاساً قياسياً جاهزاً القالب لعلب الصابون، العطور، الكريمات، الأجهزة، والمفارش',
    subtitleTr: 'Bıçak izi hazır 14 farklı standart ebatta baskılı ürün kutusu',
    icon: 'fa-boxes-stacked',
    match: (p) => {
      const s = (p.subCatName || '').toLowerCase();
      const sku = (p.sku || p.id || '').toUpperCase();
      return s.includes('kt1 - kt14') || /^KT\d+(-SERIES)?$/.test(sku);
    },
  },

  // --- Cat 42: مستلزمات التغليف والقهوة ---
  {
    id: 'store-shipping-bags-folder',
    titleAr: 'أكياس المتاجر البلاستيكية وأكياس الشحن المطبوعة',
    titleTr: 'Baskılı Mağaza Poşetleri ve Kargo Poşetleri',
    subtitleAr: 'أكياس نايلون مطبوعة للملابس والمتاجر بيد مقواة وأكياس شحن التجارة الإلكترونية اللاصقة',
    subtitleTr: 'Takviyeli/yumuşak saplı mağaza poşetleri ve bantlı e-ticaret kargo poşetleri',
    icon: 'fa-bag-shopping',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [42])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /نايلون|بلاستيك|شحن|متاجر|ماغازا|poşet|kargo\s*poşet/.test(txt) && !/قهوة|بن\b|doypack|kahve/.test(txt);
    },
  },
  {
    id: 'coffee-wrapping-supplies-folder',
    titleAr: 'أكياس القهوة (Doypack) وورق التغليف وأشرطة اللاصق',
    titleTr: 'Kahve Ambalajı (Doypack), Pelur Kağıdı ve Baskılı Koli Bandı',
    subtitleAr: 'أكياس قهوة ومكسرات بسحاب وصمام، ورق تغليف بيلور حريري، وشريط لاصق مطبوع بالشعار',
    subtitleTr: 'Valfli/kilitli kahve poşetleri, logolu pelur sargı kağıdı ve baskılı koli bandı',
    icon: 'fa-mug-saucer',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [42])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /قهوة|بن\b|دويباك|بيلور|ورق\s*تغليف|ورق\s*لف|شريط\s*لاصق|تيب|doypack|kahve|pelur|koli\s*band/.test(txt);
    },
  },

  // --- Cat 15: مستلزمات المطاعم والكافيهات ---
  {
    id: 'placemats-folder',
    titleAr: 'مفارش الطاولات الورقية للمطاعم',
    titleTr: 'Restoran Amerikan Servisleri',
    subtitleAr: 'جميع مقاسات وخامات مفارش الطاولات (28×40، 31×44، 34×49 سم — كرافت، كوشيه، 80gr، 120gr)',
    subtitleTr: 'Tüm ebat ve kağıt türlerinde baskılı amerikan servis modelleri',
    icon: 'fa-utensils',
    match: (p) => {
      const n = (p.nameAr || '').toLowerCase();
      const s = (p.subCatName || '').toLowerCase();
      return n.includes('مفرش طاولة') || n.includes('مفارش طاول') || n.includes('مفارش ورقية') || s.includes('مفارش الطاولات');
    },
  },
  {
    id: 'wet-wipes-folder',
    titleAr: 'المناديل المعطرة ومحارم الكولونيا',
    titleTr: 'Baskılı Islak Mendil Çeşitleri',
    subtitleAr: 'جميع مقاسات المناديل المعطرة المطبوعة (ميني 6×7، قياسي 6×10، طولي 5.4×14، جامبو 7×14)',
    subtitleTr: 'Tek renk ve CMYK baskılı tüm ıslak mendil ebatları',
    icon: 'fa-hand-sparkles',
    match: (p) => {
      const n = (p.nameAr || '').toLowerCase();
      const s = (p.subCatName || '').toLowerCase();
      return n.includes('مناديل معطرة') || n.includes('منديل معطر') || s.includes('المناديل المعطرة');
    },
  },
  {
    id: 'fastfood-boxes-folder',
    titleAr: 'علب الوجبات السريعة والبيتزا والحلويات',
    titleTr: 'Fast-Food, Pizza ve Tatlı Kutuları',
    subtitleAr: 'علب بيتزا، برجر وبطاطس، حلويات وكعك، وعلب ضيافة آمنة غذائياً',
    subtitleTr: 'Gıdaya uygun baskılı pizza, burger, patates ve tatlı kutuları',
    icon: 'fa-pizza-slice',
    match: (p) => {
      const s = (p.subCatName || '').toLowerCase();
      const sku = (p.sku || p.id || '').toLowerCase();
      return (
        s.includes('علب الوجبات السريعة والبيتزا والحلويات') ||
        sku === 'pizza' ||
        sku === 'patates' ||
        sku === 'kahke' ||
        sku === 'kutu-lokum-50'
      );
    },
  },
  {
    id: 'fridge-magnets-folder',
    titleAr: 'مغناطيس البراد الدعائي للمطاعم والشركات',
    titleTr: 'Promosyon Buzdolabı Magnetleri',
    subtitleAr: 'مغناطيس أرقام التوصيل والمنيو بمقاسات وقصات خاصة متنوعة',
    subtitleTr: 'Farklı ebat ve özel kesim magnet çeşitleri',
    icon: 'fa-magnet',
    match: (p, activeCat) => {
      if (activeCat === 10) return false; // In Cat 10 itself, show the 5 magnets directly
      const n = (p.nameAr || '').toLowerCase();
      const s = (p.subCatName || '').toLowerCase();
      return n.includes('مغناطيس البراد') || s.includes('مغناطيس البراد الدعائي');
    },
  },

  // ============================================================================
  // المظلة 5: الهدايا الدعائية والملابس والحراري (Umbrella 5)
  // ============================================================================

  // --- Cat 17: زي العمل والملابس الموحدة (Apparel & Workwear) ---
  {
    id: 'apparel-tshirts-polo-folder',
    titleAr: 'الكنزات والتيشيرتات وقمصان البولو والهودي الموحدة',
    titleTr: 'Kurumsal Tişört, Polo Yaka, Gömlek ve Sweatshirt',
    subtitleAr: 'تيشيرتات قطنية، قمصان بولو مطرزة، قمصان موظفين، وكنزات شتوية بجميع القياسات (S - 3XL)',
    subtitleTr: 'S - 3XL tüm bedenlerde baskılı ve nakışlı tişört, polo yaka, gömlek ve sweatshirt',
    icon: 'fa-shirt',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [17])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /تيشيرت|تيشرت|كنز[ةه]|بولو|قميص|قمصان|هودي|سويتشيرت|بلوز|طقم\s*رياضي|tişört|t-shirt|polo|gömlek|sweatshirt|hoodie|forma/.test(txt);
    },
  },
  {
    id: 'apparel-aprons-hospitality-folder',
    titleAr: 'مرايل المطاعم والكافيهات والصالونات وزي الطهاة',
    titleTr: 'Restoran, Kafe, Şef ve Berber/Kuaför Önlükleri',
    subtitleAr: 'مرايل مطبخ وباريستا مقاومة للسوائل، سترات شيف، ومرايل ومناشف صالونات الحلاقة',
    subtitleTr: 'Su itici mutfak/barista önlükleri, aşçı kıyafetleri ve berber/kuaför tekstili',
    icon: 'fa-utensils',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [17])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /مريول|مرايل|مريلة|شيف|طهاة|مطبخ|حلاق|صالون|منشف|مناشف|önlük|aşçı|berber|kuaför|havlu/.test(txt);
    },
  },
  {
    id: 'apparel-vests-workwear-folder',
    titleAr: 'سترات السلامة والجاكيتات وبدلات العمل الميداني',
    titleTr: 'İkaz Yeleği, Polar/Şişme Yelek ve İş Elbiseleri',
    subtitleAr: 'سترات فسفورية عاكسة للمهندسين والورش، جاكيتات بولار وفيست شتوي، وأفرهول عمل',
    subtitleTr: 'Reflektörlü iş güvenliği yelekleri, kışlık polar/şişme yelek ve iş tulumları',
    icon: 'fa-vest',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [17])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      if (/مريول\s*مطبخ|مريول\s*حلاق|mutfak\s*önlü|berber/.test(txt)) return false;
      return /ستر[ةه]|فيست|جيليه|جاكيت|بولار|عاكس|سلامة|أفرهول|افرهول|بدل[ةه]\s*عمل|yelek|polar|ceket|ikaz|iş\s*elbise|tulum/.test(txt);
    },
  },
  {
    id: 'apparel-caps-hats-folder',
    titleAr: 'القبعات والكابات الدعائية المطبوعة والمطرزة',
    titleTr: 'Baskılı ve Nakışlı Promosyon Şapkalar',
    subtitleAr: 'كابات وقبعات قطنية لموظفي المطاعم والحملات الإعلانية بطباعة أو تطريز الشعار',
    subtitleTr: 'Logolu, nakışlı ve DTF baskılı kurumsal promosyon şapka modelleri',
    icon: 'fa-hat-cowboy',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [17])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /كاب|كابات|قبع[ةه]|قبعات|طاقي[ةه]|طواقي|şapka|bere/.test(txt);
    },
  },

  // --- Cat 18: هدايا ترويجية ومكتبية ---
  {
    id: 'promo-pens-folder',
    titleAr: 'أقلام الدعاية المطبوعة والمحفورة بالليزر',
    titleTr: 'Logolu Promosyon Plastik, Metal ve VIP Kalemler',
    subtitleAr: 'أقلام دعاية بلاستيكية ومعدنية وأقلام تاتش بحفر ليزر أو طباعة UV للشركات والمعارض',
    subtitleTr: 'UV baskılı plastik kalemler ve lazer kazımalı metal/dokunmatik VIP kalemler',
    icon: 'fa-pen-clip',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [18])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /قلم|أقلام|اقلام|kalem/.test(txt);
    },
  },
  {
    id: 'promo-keychains-lighters-folder',
    titleAr: 'ميداليات المفاتيح والولاعات والفتاحات الدعائية',
    titleTr: 'Promosyon Anahtarlık, Çakmak ve Açacak Magnetler',
    subtitleAr: 'ميداليات معدن وجلد وإيبوكسي، ولاعات مطبوعة، وفتاحات زجاجات بمغناطيس للبراد',
    subtitleTr: 'Metal/deri/damla anahtarlıklar, baskılı çakmaklar ve magnetli kapak açacakları',
    icon: 'fa-key',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [18])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /ميدالي|ولاع|قداح|فتاح|فلاش[ةه]|ذاكر[ةه]|باور\s*بانك|anahtarlık|çakmak|açacak|usb|powerbank/.test(txt);
    },
  },
  {
    id: 'promo-lanyards-badges-folder',
    titleAr: 'حبال التعليق والباجات وأوشحة التخرج والدبابيس',
    titleTr: 'Boyun İpi (Lanyard), Buton Rozet ve Tören Kuşakları',
    subtitleAr: 'حبال تعليق البطاقات المطبوعة، دبابيس الصدر المعدنية للمؤتمرات، وأوشحة التخرج والافتتاح',
    subtitleTr: 'Baskılı yaka kartı ipleri, iğneli buton rozetler ve saten mezuniyet kuşakları',
    icon: 'fa-id-badge',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [18])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /حبل\s*تعليق|حبال\s*تعليق|سبيب|دبابيس|دبوس|بروش|وشاح|أوشح|اوشح|تخرج|boyun\s*ipi|lanyard|rozet|kuşak/.test(txt);
    },
  },
  {
    id: 'promo-office-vip-folder',
    titleAr: 'الأجندات والثيرموس وساعات الحائط والهدايا المكتبية VIP',
    titleTr: 'Ajanda, Dijital Termos, Duvar Saati ve VIP Ofis Setleri',
    subtitleAr: 'أجندات جلدية سنوية، ثيرموس حراري ديجيتال، ساعات حائط دعائية، وأطقم مكاتب فاخرة',
    subtitleTr: 'Deri ajandalar, dereceli çelik termoslar, duvar saatleri ve kurumsal hediye setleri',
    icon: 'fa-briefcase',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [18])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      if (/قلم|أقلام|اقلام|kalem|ميدالي|ولاع|قداح|فتاح|anahtarlık|çakmak|açacak|حبل\s*تعليق|حبال\s*تعليق|دبابيس|وشاح|أوشح|boyun\s*ipi|rozet|kuşak/.test(txt)) return false;
      return /أجند|اجند|ترمس|ثيرموس|حافظ[ةه]\s*حرار|ساع[ةه]|طقم|مظل[ةه]|شمسية|ستاند\s*اسم|ajanda|termos|saat|set|şemsiye|isimlik/.test(txt);
    },
  },

  // --- Cat 19: الطباعة الحرارية والهدايا الشخصية ---
  {
    id: 'sublimation-mugs-cups-folder',
    titleAr: 'الأكواب السيراميك والسحرية وفناجين القهوة المطبوعة',
    titleTr: 'Baskılı Seramik Kupa, Sihirli Kupa ve Kahve Fincanları',
    subtitleAr: 'طباعة حرارية عالية الدقة على الأكواب البيضاء والملونة والسحرية ومجات السفر',
    subtitleTr: 'Kişiye ve kuruma özel beyaz, renkli, sihirli kupa ve termos bardak baskı',
    icon: 'fa-mug-hot',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [19])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return /كوب|أكواب|اكواب|مج|فنجان|فناجين|مطري[ةه]|زمزمي[ةه]|kupa|fincan|matara/.test(txt);
    },
  },
  {
    id: 'sublimation-textiles-gifts-folder',
    titleAr: 'الوسائد والمفارش والهدايا التذكارية المطبوعة',
    titleTr: 'Fotoğraflı Yastık, Puzzle, Taş/Cam Çerçeve ve Hediyelikler',
    subtitleAr: 'طباعة الصور والشعارات على الوسائد، أغطية الطاولات، كفرات الجوال، البازل، والصخور',
    subtitleTr: 'Yastık, masa örtüsü, telefon kılıfı, puzzle, doğal taş ve ayna üzerine baskı',
    icon: 'fa-wand-magic-sparkles',
    match: (p, activeCat) => {
      if (!hasCat(p, activeCat, [19])) return false;
      const txt = `${p.nameAr || ''} ${p.nameTr || ''} ${p.subCatName || ''} ${p.sku || ''}`.toLowerCase();
      return !/كوب|أكواب|اكواب|مج|فنجان|فناجين|مطري[ةه]|زمزمي[ةه]|kupa|fincan|matara/.test(txt);
    },
  },
];

const getProductStartingPrice = (p: Product): number => {
  if (Array.isArray(p.variants) && p.variants.length > 0) {
    const priced = p.variants
      .map((v) => Number(v.price) || 0)
      .filter((n) => n > 0);
    if (priced.length > 0) return Math.min(...priced);
  }
  return Number(p.price) || 0;
};

const extractShortChipFromProduct = (p: Product, lang: Lang): string => {
  if (p.ebat && p.ebat.trim() && p.ebat.trim().toLowerCase() !== 'özel ölçü') {
    return p.ebat.trim();
  }
  const name = lang === 'ar' ? (p.nameAr || '') : (p.nameTr || p.nameAr || '');
  const dimMatch = name.match(/(\d+(?:[.,]\d+)?\s*[x×*]\s*\d+(?:[.,]\d+)?(?:\s*[x×*]\s*\d+(?:[.,]\d+)?)?\s*(?:cm|mm|سم|مم)?|\bA[34567]\b|\bKT\d+\b|\bR\d+\b)/i);
  if (dimMatch) return dimMatch[1].trim();
  const words = name.split(/\s+/).filter(Boolean);
  return words.slice(0, 3).join(' ');
};

export interface CuratedSubFolderMeta {
  id: string;
  titleAr: string;
  titleTr: string;
  subtitleAr: string;
  subtitleTr: string;
  icon: string;
  catIds: number[];
}

const RULE_CATEGORY_MAP: Record<string, number[]> = {
  // Umbrella 1
  'rigid-dekota-folder': [4],
  'rigid-plexi-folder': [4],
  'rigid-composite-folder': [4],
  'rigid-magnet-folder': [4],
  'signage-3d-letters-folder': [2],
  'signage-lightbox-flex-folder': [2],
  'signage-led-digital-folder': [2],
  'indoor-3d-logo-folder': [8],
  'indoor-neon-folder': [8],
  'indoor-directional-folder': [8],
  'flex-banners-folder': [28],
  'mesh-tarpaulin-folder': [28],
  'vinyl-window-folder': [3],
  'vinyl-baskes-uvdtf-folder': [3],
  'wallpaper-folder': [7],
  'canvas-folder': [7],
  'posters-billboard-folder': [7],
  'install-signage-maintenance-folder': [26],
  'install-vinyl-decor-folder': [26],

  // Umbrella 2
  'beach-flags-sets-folder': [5],
  'flag-bases-poles-folder': [5],
  'rollup-xbanner-folder': [6],
  'spider-backdrop-folder': [6],
  'promo-tables-folder': [32],
  'menu-brochure-stands-folder': [32],
  'pavement-duba-folder': [33],
  'snap-frames-folder': [33],

  // Umbrella 3
  'bizcards-standard-folder': [9],
  'bizcards-vip-folder': [9],
  'brochures-economy-folder': [12],
  'brochures-pro-folder': [12],
  'wall-posters-folder': [12],
  'stickers-product-folder': [11],
  'stickers-large-folder': [11],
  'folders-standard-folder': [36],
  'folders-vip-folder': [36],
  'envelopes-diplomat-folder': [38],
  'envelopes-catalog-folder': [38],
  'ncr-invoices-2copy-folder': [39],
  'ncr-invoices-3copy-folder': [39],
  'notepads-cube-folder': [40],
  'notebooks-spiral-folder': [40],
  'notebooks-american-folder': [40],
  'notepads-glued-folder': [40],
  'stamps-rect-folder': [13],
  'stamps-round-folder': [13],
  'certificates-folder': [13],
  'car-oil-cards-folder': [16, 9],
  'car-fresheners-folder': [16],
  'car-floormats-folder': [16],

  // Umbrella 4
  'cardboard-bags-vertical-folder': [41],
  'cardboard-bags-horizontal-folder': [41],
  'cardboard-bags-widebase-folder': [41],
  'kt-standard-boxes-folder': [14],
  'store-shipping-bags-folder': [42],
  'coffee-wrapping-supplies-folder': [42],
  'placemats-folder': [15],
  'wet-wipes-folder': [15],
  'fastfood-boxes-folder': [14, 15],
  'fridge-magnets-folder': [15],

  // Umbrella 5
  'apparel-tshirts-polo-folder': [17],
  'apparel-aprons-hospitality-folder': [17],
  'apparel-vests-workwear-folder': [17],
  'apparel-caps-hats-folder': [17],
  'promo-pens-folder': [18],
  'promo-keychains-lighters-folder': [18],
  'promo-lanyards-badges-folder': [18],
  'promo-office-vip-folder': [18],
  'sublimation-mugs-cups-folder': [19],
  'sublimation-textiles-gifts-folder': [19],
};

/**
 * Extracts an explicit custom sub-folder title from a product's `subCatName` (e.g., `القسم > اسم المجموعة`)
 * if the merchant explicitly typed a nested `>` path in the Excel sheet that differs from the main category name.
 */
function extractExplicitSubFolderFromSubCatName(p: Product): string | null {
  const raw = String(p.subCatName || '').trim();
  if (!raw.includes('>')) return null;
  const primarySeg = raw.split(/\s*[,،]\s*/)[0] || '';
  if (!primarySeg.includes('>')) return null;
  const parts = primarySeg.split('>').map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const childTitle = parts[parts.length - 1];
  const cat = CATEGORIES.find((c) => c.id === Number(p.catId));
  if (!childTitle) return null;
  if (cat && (childTitle === cat.nameAr || childTitle === cat.nameTr)) return null;
  if (childTitle === 'كروت العمل الذكية التفاعلية (NFC)') return null;
  return childTitle;
}

/**
 * Returns all curated sub-folders ("المجلدات الفرعية المعتمدة") defined for a specific category ID.
 */
export function getCuratedSubFoldersForCategory(catId: number): CuratedSubFolderMeta[] {
  const cid = Number(catId);
  return PRODUCT_FAMILY_RULES.filter((rule) => (RULE_CATEGORY_MAP[rule.id] || []).includes(cid)).map((rule) => ({
    id: rule.id,
    titleAr: rule.titleAr,
    titleTr: rule.titleTr,
    subtitleAr: rule.subtitleAr,
    subtitleTr: rule.subtitleTr,
    icon: rule.icon,
    catIds: RULE_CATEGORY_MAP[rule.id] || [],
  }));
}

/**
 * Returns all curated sub-folder definitions across the entire store.
 */
export function getAllCuratedSubFolders(): CuratedSubFolderMeta[] {
  return PRODUCT_FAMILY_RULES.map((rule) => ({
    id: rule.id,
    titleAr: rule.titleAr,
    titleTr: rule.titleTr,
    subtitleAr: rule.subtitleAr,
    subtitleTr: rule.subtitleTr,
    icon: rule.icon,
    catIds: RULE_CATEGORY_MAP[rule.id] || [],
  }));
}

/**
 * Resolves the canonical Arabic sub-folder title ("مجلد بقلب مجلد" / المجموعة) for a product.
 * Synchronized between the Storefront Sidebar and the Admin Excel Catalog.
 */
export function getProductSubFolderTitleAr(p: Product): string | null {
  const catId = Number(p.catId) || 0;
  const matchedRule = PRODUCT_FAMILY_RULES.find((rule) => rule.match(p, catId));
  if (matchedRule) {
    return matchedRule.titleAr;
  }
  return extractExplicitSubFolderFromSubCatName(p);
}

/**
 * Groups an active category's product list into Folder Groups ("المجموعات") + Standalone Products,
 * preserving the exact catalog sortOrder and keeping 100% parity with the Admin Excel Sheet.
 */
export function buildCategoryFoldersAndEntries(
  products: Product[],
  activeCat: number,
  lang: Lang
): {
  folders: ProductSubFolder[];
  entries: CategoryDisplayEntry[];
} {
  if (products.length <= 1) {
    return {
      folders: [],
      entries: products.map((product, idx) => ({
        kind: 'product',
        product,
        sortOrder: typeof product.sortOrder === 'number' ? product.sortOrder : idx,
      })),
    };
  }

  // First pass: assign each product to a candidate folder ID via PRODUCT_FAMILY_RULES or explicit subCatName `>` group
  const bucketMap = new Map<
    string,
    {
      id: string;
      titleAr: string;
      titleTr: string;
      subtitleAr: string;
      subtitleTr: string;
      icon: string;
      products: Product[];
      firstIndex: number;
    }
  >();
  const productAssignedFolderId = new Map<string, string>();

  products.forEach((p, idx) => {
    const effectiveCat = activeCat > 0 ? activeCat : (Number(p.catId) || 0);
    const matchedRule = PRODUCT_FAMILY_RULES.find((rule) => rule.match(p, effectiveCat));
    if (matchedRule) {
      let b = bucketMap.get(matchedRule.id);
      if (!b) {
        b = {
          id: matchedRule.id,
          titleAr: matchedRule.titleAr,
          titleTr: matchedRule.titleTr,
          subtitleAr: matchedRule.subtitleAr,
          subtitleTr: matchedRule.subtitleTr,
          icon: matchedRule.icon,
          products: [],
          firstIndex: idx,
        };
        bucketMap.set(matchedRule.id, b);
      }
      b.products.push(p);
      productAssignedFolderId.set(p.id, matchedRule.id);
      return;
    }

    // Fallback: if the merchant explicitly grouped products under a custom `القسم > المجموعة` path in Excel
    const customGroupTitle = extractExplicitSubFolderFromSubCatName(p);
    if (customGroupTitle) {
      const customId = `custom-folder-${effectiveCat}-${customGroupTitle}`;
      let b = bucketMap.get(customId);
      if (!b) {
        b = {
          id: customId,
          titleAr: customGroupTitle,
          titleTr: customGroupTitle,
          subtitleAr: customGroupTitle,
          subtitleTr: customGroupTitle,
          icon: 'fa-layer-group',
          products: [],
          firstIndex: idx,
        };
        bucketMap.set(customId, b);
      }
      b.products.push(p);
      productAssignedFolderId.set(p.id, customId);
    }
  });

  // Only keep buckets that have at least 2 products AND don't swallow 100% of a small category into a single identical folder
  const validFolderMap = new Map<string, ProductSubFolder>();
  const activeBuckets = Array.from(bucketMap.values()).filter((b) => b.products.length >= 2);

  // If there's only 1 bucket and it contains ALL products in the category (and total <= 5), no need to wrap in a single folder
  const skipSingleAllEncompassingFolder =
    activeBuckets.length === 1 &&
    activeBuckets[0].products.length === products.length &&
    products.length <= 5;

  if (!skipSingleAllEncompassingFolder) {
    for (const b of activeBuckets) {
      const prices = b.products.map(getProductStartingPrice).filter((n) => n > 0);
      const minPrice = prices.length > 0 ? Math.min(...prices) : 0;

      const badgesSet = new Set<string>();
      for (const prod of b.products) {
        const chip = extractShortChipFromProduct(prod, lang);
        if (chip && badgesSet.size < 5) {
          badgesSet.add(chip);
        }
      }

      const prodWithImg = b.products.find(
        (prod) => prod.image && prod.image.trim().length > 0 && !prod.image.includes('placehold.co')
      );

      validFolderMap.set(b.id, {
        id: b.id,
        titleAr: b.titleAr,
        titleTr: b.titleTr,
        subtitleAr: b.subtitleAr,
        subtitleTr: b.subtitleTr,
        icon: b.icon,
        products: b.products,
        minPrice,
        previewBadges: Array.from(badgesSet),
        coverImage: prodWithImg?.image || '',
      });
    }
  }

  // Second pass: keep Groups (المجموعات) together first, then Standalone Products (المفرد) together
  const emittedFolders = new Set<string>();
  const folderEntries: CategoryDisplayEntry[] = [];
  const standaloneEntries: CategoryDisplayEntry[] = [];

  products.forEach((p, idx) => {
    const fId = productAssignedFolderId.get(p.id);
    if (fId && validFolderMap.has(fId)) {
      if (!emittedFolders.has(fId)) {
        emittedFolders.add(fId);
        folderEntries.push({
          kind: 'folder',
          folder: validFolderMap.get(fId)!,
          sortOrder: idx,
        });
      }
    } else {
      standaloneEntries.push({
        kind: 'product',
        product: p,
        sortOrder: idx,
      });
    }
  });

  const entries: CategoryDisplayEntry[] = [...folderEntries, ...standaloneEntries];

  return {
    folders: Array.from(validFolderMap.values()),
    entries,
  };
}
