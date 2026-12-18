import { Product, Lang } from './types';
import { CATEGORIES, PRODUCTS_DB } from './constants';

// Colloquial & Dialect Maps for Arabic
export const AR_COLLOQUIAL_MAPS = [
  {
    keys: ["كرت", "كروت", "كارت", "كارتات", "بطاقة", "بطاقات", "فيزيت", "بزنس", "بزنس كارد", "بزنسمان", "شخصي", "شخصية", "تاج"],
    catId: 9,
    popular: ["كروت شخصية", "بطاقات العمل", "كروت فيزيت فاخرة", "كروت NFC ذكية"]
  },
  {
    keys: ["ارمه", "ارمة", "ارمات", "لوحه", "لوحة", "لوحات", "ارم", "تابلا", "تبيلا", "بورد", "حروف", "بارز", "بارزة", "مضيء", "مضيئة", "لايت بوكس", "محل", "واجهة"],
    catId: 2,
    popular: ["لوحات مضيئة", "حروف بارزة مضيئة", "أرمات محلات", "لوحات أكريليك"]
  },
  {
    keys: ["استيكر", "ستيكر", "ستيكرات", "لاصق", "لواصق", "لزق", "ملصق", "ملصقات", "فينيل", "فينايل", "بلور", "زجاج", "مخرم", "رملي", "كوملاما", "تظليل", "باس كيس"],
    catId: 3,
    popular: ["لواصق البلور والفينيل", "ستيكر مخرم للزجاج", "ملصقات قص آلي", "ملصقات كريستال UV DTF"]
  },
  {
    keys: ["برواز", "براويز", "اطار", "إطار", "اطارات", "فريم", "فريمات", "صور", "صورة", "تصوير", "البوم", "ألبوم", "فوتوبوك", "فوتو", "بيومتريك", "كاميرا", "فيديو", "درون", "جيرشيف"],
    catId: 24,
    popular: ["براويز صور خشبية", "طباعة الصور الفوتوغرافية", "ألبومات الصور والعرسان", "تصوير منتجات واحترافي"]
  },
  {
    keys: ["كانفاس", "كنفاس", "ورق جدران", "ورق حائط", "تابلو", "بوستر", "بوسترات", "بيلبورد", "جدارية"],
    catId: 7,
    popular: ["ورق جدران 3D", "لوحات كانفاس مشدودة", "بوسترات وبيلبورد"]
  },
  {
    keys: ["فلكس", "فليكس", "فيلكس", "مشمع", "شادر", "شوادر", "يافطة", "بنر", "براندا"],
    catId: 28,
    popular: ["طباعة مشمع فلكس", "فلكس مضيء للواجهات", "شوادر وإعلانات خارجية"]
  },
  {
    keys: ["ديكوتا", "فوركس", "فوتوبلوك", "بليكسي", "اكريليك", "كومبوزيت", "الواح", "ألواح"],
    catId: 4,
    popular: ["طباعة ألواح ديكوتا", "طباعة UV على الأكريليك", "ألواح كومبوزيت مطبوعة"]
  },
  {
    keys: ["تركيب", "صيانة", "فك", "ونش", "رافعة", "معاينة", "لصق فينيل", "بديل رخام", "بديل خشب"],
    catId: 26,
    popular: ["تركيب وصيانة الآرمات", "تركيب ولصق الفينيل", "خدمة المعاينة الميدانية"]
  },
  {
    keys: ["علبه", "علبة", "علب", "كرتون", "كرتونة", "كراتين", "صندوق", "صناديق", "بوكس", "بوكسات", "تغليف", "امبلاج"],
    catId: 14,
    popular: ["علب كرتون للمنتجات", "صناديق الشحن والكرتون", "علب بيتزا وحلويات"]
  },
  {
    keys: ["شنطة", "شنط", "حقيبة", "حقائب", "كيس", "اكياس", "أكياس", "توت باج", "قماش", "كرافت"],
    catId: 41,
    popular: ["أكياس كرتون فاخرة", "أكياس كرافت مطبوعة", "حقائب قماش للشركات"]
  },
  {
    keys: ["كوب", "اكواب", "أكواب", "كاسة", "كاسات", "مناديل", "مفرش", "مفارش", "مطعم", "مطاعم", "كافيه", "كافية", "ورق زبدة", "قهوة", "سكر"],
    catId: 15,
    popular: ["أكواب كرتون مطبوعة", "مفارش طاولات مطاعم", "مناديل معطرة مطبوعة", "ورق زبدة للساندويش"]
  },
  {
    keys: ["علم", "اعلام", "أعلام", "راية", "رايات", "بيرق", "بيارق", "ريشة", "مقام", "سارية"],
    catId: 5,
    popular: ["أعلام الريشة والشاطئ", "أعلام المكاتب والطاولات", "أعلام المقام الرسمية", "أعلام السواري"]
  },
  {
    keys: ["استاند", "ستاند", "ستاندات", "معرض", "معارض", "رول", "رول اب", "بوب اب", "اكس بنر", "دوبا", "كاونتر", "بالون", "بالونات", "مجسم", "مجسمات"],
    catId: 6,
    popular: ["ستاند رول أب للمعارض", "طاولات ترويج وستاندات عرض", "ستاندات رصيف ودوبا", "بالونات هوائية ومجسمات"]
  },
  {
    keys: ["بروشور", "بروشورات", "فلاير", "فلايرات", "اعلان", "اعلانات", "منشور", "منشورات", "كتالوج", "كتالوجات", "مطوية", "مطويات", "منيو", "قائمة طعام"],
    catId: 12,
    popular: ["بروشورات وفلايرات", "قوائم طعام ومنيو مطاعم", "كتالوجات شركات"]
  },
  {
    keys: ["ختم", "أختام", "اختام", "شهادة", "شهادات", "تقويم", "تقاويم", "روزنامة"],
    catId: 13,
    popular: ["أختام شركات أوتوماتيك", "شهادات تقدير وتدريب", "تقاويم مكتبية وجدارية"]
  },
  {
    keys: ["دفتر", "دفاتر", "مكعب", "مكعبات", "مفكرة", "مفكرات", "نوت", "بلوكنوت", "سبيرال"],
    catId: 40,
    popular: ["دفاتر ملاحظات سبيرال", "مكعبات ملاحظات مكتبية", "مفكرات شركات بغلاف"]
  },
  {
    keys: ["فاتورة", "فواتير", "ايصال", "سند", "مكربن", "مكربنة"],
    catId: 39,
    popular: ["دفاتر فواتير مكربنة", "سندات قبض وصرف", "دفاتر شحن وإرسالية"]
  },
  {
    keys: ["فولدر", "فولدرات", "ملف", "ملفات", "حافظة", "عقود"],
    catId: 36,
    popular: ["فولدرات تقديم بجيب", "حافظات عقود الشركات"]
  },
  {
    keys: ["ظرف", "أظرف", "اظرف", "رسالة", "مراسلات", "ترويسة"],
    catId: 38,
    popular: ["أظرف شركات دبلوماسي", "أوراق مراسلات وترويسة"]
  },
  {
    keys: ["تيشرت", "تيشرتات", "قميص", "قمصان", "لبس", "ملابس", "ثياب", "يونيفورم", "زي", "قبعة", "طاقية", "كاب", "جاكيت", "بدلة", "مريول", "مرايل", "سترة", "فيست"],
    catId: 17,
    popular: ["تيشيرتات وبولو مطبوعة", "يونيفورم وزي عمل", "مرايل مطاعم وشيف", "قبعات وكابات بالشعار"]
  },
  {
    keys: ["سيارة", "سيارات", "زيت", "غيار زيت", "تغيير زيت", "معطر", "نمرة", "دعاسة", "دواسة", "مغناطيس سيارة"],
    catId: 16,
    popular: ["كروت تغيير الزيت", "معطرات سيارات بالشعار", "دواسات أرضية ورقية للسيارات", "حامل لوحة السيارة"]
  },
  {
    keys: ["تصميم", "ديزاين", "لوغو", "لوجو", "شعار", "شعارات", "هوية بصرية", "سوشيال", "موقع", "متجر", "برمجة", "تسويق"],
    catId: 23,
    popular: ["تصميم شعار وهوية بصرية", "تصميم بوستات سوشيال ميديا", "تطوير مواقع ومتاجر إلكترونية"]
  },
  {
    keys: ["هدية", "هدايا", "بروموشن", "ترويج", "ترويجية", "درع", "دروع", "ميدالية", "فلاشة", "قلم", "اقلام", "ماج", "تذكار", "سحرية", "مخدة", "وسادة"],
    catId: 18,
    popular: ["أقلام دعائية مطبوعة", "أكواب وماجات حرارية", "هدايا ترويجية للشركات", "برواز الذكريات المضيء"]
  },
  {
    keys: ["مغناطيس", "مغانيط", "مغنت", "مغناطيسي", "براد", "ثلاجة"],
    catId: 10,
    popular: ["مغناطيس البراد والثلاجة", "مغناطيس إعلاني للمطاعم"]
  },
  {
    keys: ["ليزر", "خشب", "حفر", "ايبوكسي", "ريزين", "كوستر", "زفاف", "عرس", "خطوبة", "دعوة", "دعوات"],
    catId: 20,
    popular: ["منتجات الخشب والليزر", "تجهيزات الأفراح والمناسبات", "فنون الريزين والإيبوكسي"]
  },
  {
    keys: ["ديكور داخلي", "لوغو داخلي", "ريسبشن", "استقبال", "عقار", "عقاري", "عقارية", "للبيع", "للايجار"],
    catId: 8,
    popular: ["لوغو وديكور داخلي للمكاتب", "لوحات عقارية للبيع والإيجار"]
  }
];

// Colloquial & Dialect Maps for Turkish
export const TR_COLLOQUIAL_MAPS = [
  {
    keys: ["kart", "kartvizit", "kartvizitler", "vizit", "business", "nfc", "askı"],
    catId: 9,
    popular: ["Kartvizit Baskı", "Şeffaf Kartvizit", "700gr VIP Kartvizit", "NFC Akıllı Kart"]
  },
  {
    keys: ["tabela", "kutu", "harf", "tabelalar", "pano", "levha", "led", "ışıklı", "reklam"],
    catId: 2,
    popular: ["Işıklı Tabela", "Kutu Harf Tabela", "Cephe Tabelası"]
  },
  {
    keys: ["çerçeve", "cerceve", "foto", "fotoğraf", "fotograf", "albüm", "album", "vesikalık", "fotoblok", "baskı"],
    catId: 24,
    popular: ["Ahşap Fotoğraf Çerçeveleri", "Fotoğraf Baskı", "Düğün Albümü", "Ürün Çekimi"]
  },
  {
    keys: ["etiket", "sticker", "çıkartma", "yapışkan", "folyo", "cam", "bas-kes", "baskes", "kumlama"],
    catId: 3,
    popular: ["Cam Folyo ve One Way Vision", "Bas-Kes Özel Kesim Sticker", "UV DTF Kristal Etiket"]
  },
  {
    keys: ["branda", "vinil", "afiş", "pankart", "mesh"],
    catId: 28,
    popular: ["Vinil Branda Baskı", "Işıklı Branda", "Afiş ve Pankart"]
  },
  {
    keys: ["kanvas", "tablo", "duvar kağıdı", "billboard", "poster"],
    catId: 7,
    popular: ["3D Duvar Kağıdı", "Kanvas Tablo", "Billboard & Poster"]
  },
  {
    keys: ["kutu", "ambalaj", "koli", "paket", "karton", "pizza", "hamburger"],
    catId: 14,
    popular: ["Ürün ve Kargo Kutuları", "Gıda ve Pizza Kutusu", "Özel Kesim Ambalaj"]
  },
  {
    keys: ["çanta", "canta", "poşet", "poset", "torba", "kraft", "bez"],
    catId: 41,
    popular: ["Karton Çanta", "Kraft Çanta", "Bez Çanta"]
  },
  {
    keys: ["bardak", "karton bardak", "peçete", "ıslak mendil", "amerikan servis", "restoran", "kafe"],
    catId: 15,
    popular: ["Baskılı Karton Bardak", "Amerikan Servis", "Islak Mendil", "Yağlı Kağıt"]
  },
  {
    keys: ["bayrak", "flama", "yelken", "masa bayrağı", "makam", "gönder", "kırlangıç"],
    catId: 5,
    popular: ["Yelken Bayrak", "Masa Bayrağı", "Makam Bayrağı", "Gönder Bayrak"]
  },
  {
    keys: ["stand", "roll up", "rollup", "örümcek", "duba", "tanıtım", "şişme", "balon", "a-pano"],
    catId: 6,
    popular: ["Roll-Up Banner Stand", "Tanıtım Standı", "Kaldırım Dubası ve A-Pano", "Şişme Reklam Balonu"]
  },
  {
    keys: ["broşür", "ilan", "el ilanı", "katalog", "menü", "menu", "insert"],
    catId: 12,
    popular: ["Broşür ve El İlanı", "Restoran Menü Baskı", "Ürün Kataloğu"]
  },
  {
    keys: ["kaşe", "mühür", "sertifika", "takvim"],
    catId: 13,
    popular: ["Otomatik Kaşe", "Sertifika Baskı", "Masa ve Duvar Takvimi"]
  },
  {
    keys: ["bloknot", "defter", "küp bloknot", "spiralli", "tutkallı"],
    catId: 40,
    popular: ["Küp Bloknot", "Spiralli Bloknot", "Amerikan Cilt Defter"]
  },
  {
    keys: ["fatura", "makbuz", "otokopili", "irsaliye", "antetli", "zarf", "sunum dosyası"],
    catId: 39,
    popular: ["Otokopili Fatura", "Cepli Sunum Dosyası", "Antetli Kağıt ve Zarf"]
  },
  {
    keys: ["tişört", "forma", "şapka", "tshirt", "elbise", "kıyafet", "tekstil", "önlük", "yelek", "polar"],
    catId: 17,
    popular: ["Baskılı Tişört ve Polo", "İş Elbisesi ve Yelek", "Mutfak ve Şef Önlüğü"]
  },
  {
    keys: ["araç", "oto", "yağ", "yağ kartı", "paspas", "kokusu", "plakalık"],
    catId: 16,
    popular: ["Oto Yağ Değişim Kartı", "Oto Kağıt Paspas", "Baskılı Oto Kokusu", "Plakalık"]
  },
  {
    keys: ["epoksi", "lazer", "ahşap", "düğün", "davetiye", "nişan"],
    catId: 20,
    popular: ["Lazer Kesim Ahşap", "Düğün ve Nişan Ürünleri", "Epoksi Tasarımlar"]
  }
];

// Helper to normalize Arabic/Turkish strings for robust, high-fault-tolerance comparisons
export const normalizeText = (text: string): string => {
  if (!text) return "";
  let t = text.toLowerCase();

  // Remove Arabic diacritics (Harakat) & tatweel
  t = t.replace(/[\u064B-\u065F\u0640]/g, "");

  // Normalize common Arabic letters
  t = t.replace(/[أإآا]/g, "ا");
  t = t.replace(/[ةه]/g, "ه");
  t = t.replace(/[ىيئ]/g, "ي");
  t = t.replace(/[ؤ]/g, "و");

  // Normalize Turkish-specific characters to ASCII lookalikes for fault-tolerance
  t = t.replace(/ı/g, "i")
       .replace(/ğ/g, "g")
       .replace(/ü/g, "u")
       .replace(/ş/g, "s")
       .replace(/ö/g, "o")
       .replace(/ç/g, "c");

  // Keep alphanumeric + Arabic + underscore/hyphen converted to spaces cleanly
  t = t.replace(/[^\w\s\u0600-\u06FF]/g, " ");
  t = t.replace(/\s+/g, " ").trim();

  return t;
};

// Strips common Arabic definite article ("ال") and attached single-letter prepositions (ل، ب، و، ف، ك)
// and common Arabic/Turkish plural suffixes ONLY as a secondary matching stem so "الصور" matches "صور" / "لصورتك"
export const getTokenSearchStems = (token: string): string[] => {
  const stems = new Set<string>([token]);
  if (!token) return [];

  // Arabic prefixes
  if (token.length >= 4 && /^(وال|بال|كال|فال|لل)/.test(token)) {
    stems.add(token.slice(3));
    stems.add(token.slice(1));
  }
  if (token.length >= 4 && token.startsWith('ال')) {
    stems.add(token.slice(2));
  }
  if (token.length >= 4 && /^[لبوكف]/.test(token)) {
    stems.add(token.slice(1));
  }
  // Arabic plural/feminine suffixes ("ات", "ون", "ين")
  if (token.length >= 5 && (token.endsWith('ات') || token.endsWith('ين') || token.endsWith('ون'))) {
    const base = token.slice(0, -2);
    stems.add(base);
    stems.add(base + 'ه');
  }
  // Turkish plural/case suffixes ("lar", "ler", "lari", "leri")
  if (token.length >= 5 && /(lari|leri|lar|ler)$/.test(token)) {
    stems.add(token.replace(/(lari|leri|lar|ler)$/, ''));
  }

  return Array.from(stems).filter(s => s.length >= 2);
};

// Standard Levenshtein Distance for typo tolerance
export const getLevenshteinDistance = (s1: string, s2: string): number => {
  const m = s1.length;
  const n = s2.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (s1[i - 1] === s2[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + 1
        );
      }
    }
  }
  return dp[m][n];
};

// Strict fuzzy match to avoid false positives (e.g., never match "براويز" to "بارز")
export const fuzzyMatchToken = (queryToken: string, targetWords: string[]): boolean => {
  if (queryToken.length === 0) return true;
  const queryStems = getTokenSearchStems(queryToken);

  // 1. Word-prefix or stem substring check
  for (const w of targetWords) {
    if (w.startsWith(queryToken)) return true;
    for (const stem of queryStems) {
      if (stem.length >= 3 && (w.startsWith(stem) || w.includes(stem))) {
        return true;
      }
    }
  }

  // 2. Strict Levenshtein typo tolerance (only for tokens >= 5 chars so 3-4 letter prefixes never leak noise)
  if (queryToken.length < 5) return false;
  for (const w of targetWords) {
    if (w.length < 5) continue;
    if (Math.abs(w.length - queryToken.length) > 1) continue;
    if (w[0] !== queryToken[0]) continue;
    const dist = getLevenshteinDistance(queryToken, w);
    const maxAllowedDist = queryToken.length >= 7 ? 2 : 1;
    if (dist <= maxAllowedDist) {
      return true;
    }
  }
  return false;
};

// Score a single token against a word array
const scoreTokenAgainstWords = (token: string, words: string[]): number => {
  if (!token || words.length === 0) return 0;
  const stems = getTokenSearchStems(token);

  for (const w of words) {
    if (w === token) return 12; // Exact word match
  }
  for (const w of words) {
    if (w.startsWith(token)) return 9; // Strong word prefix (mind-reading as user types!)
  }
  for (const stem of stems) {
    if (stem.length < 2) continue;
    for (const w of words) {
      if (w === stem) return 9;
      if (w.startsWith(stem)) return 7;
      if (stem.length >= 3 && w.includes(stem)) return 5;
    }
  }
  return 0;
};

// Expand query tokens with colloquial synonym category/keywords for mind-reading intent
const getColloquialBoostCategories = (queryTokens: string[]): Map<number, number> => {
  const boostMap = new Map<number, number>();
  const allMaps = [...AR_COLLOQUIAL_MAPS, ...TR_COLLOQUIAL_MAPS];

  for (const map of allMaps) {
    let hits = 0;
    for (const token of queryTokens) {
      const stems = getTokenSearchStems(token);
      const matched = map.keys.some(k => {
        const nk = normalizeText(k);
        return (
          nk.startsWith(token) ||
          (token.length >= 3 && (nk.includes(token) || token.includes(nk))) ||
          stems.some(s => s.length >= 3 && (nk.startsWith(s) || nk.includes(s)))
        );
      });
      if (matched) hits++;
    }
    if (hits > 0) {
      const prev = boostMap.get(map.catId) || 0;
      boostMap.set(map.catId, Math.max(prev, hits * 10));
    }
  }
  return boostMap;
};

// Resolves a search term to the most appropriate category ID
export const findCategoryForSearch = (
  term: string,
  _lang: Lang,
  allowProductFallback = true
): number | null => {
  if (!term) return null;
  const normQuery = normalizeText(term.trim());
  if (!normQuery) return null;
  const queryTokens = normQuery.split(/\s+/).filter(Boolean);

  const colBoost = getColloquialBoostCategories(queryTokens);

  // 1. Direct Category Name + Colloquial Intent match (checking AR/TR/EN with prefix/stem support)
  let bestCat: { id: number; score: number } | null = null;
  for (const cat of CATEGORIES) {
    const wordsAr = normalizeText(cat.nameAr).split(/\s+/).filter(Boolean);
    const wordsTr = normalizeText(cat.nameTr).split(/\s+/).filter(Boolean);
    const wordsEn = normalizeText(cat.nameEn || '').split(/\s+/).filter(Boolean);
    const allCatWords = [...wordsAr, ...wordsTr, ...wordsEn];

    let score = colBoost.get(cat.id) || 0;
    let matchedCount = score > 0 ? 1 : 0;
    for (const token of queryTokens) {
      const s = scoreTokenAgainstWords(token, allCatWords);
      if (s > 0) {
        score += s;
        matchedCount++;
      }
    }
    if (matchedCount > 0 && (!bestCat || score > bestCat.score)) {
      bestCat = { id: cat.id, score };
    }
  }
  if (bestCat && bestCat.score >= 9) {
    return bestCat.id;
  }

  // 2. Colloquial Map match (cross-language)
  if (colBoost.size > 0) {
    let topCatId: number | null = null;
    let topScore = 0;
    colBoost.forEach((sc, cid) => {
      if (sc > topScore) {
        topScore = sc;
        topCatId = cid;
      }
    });
    if (topCatId) return topCatId;
  }

  // 3. Product match fallback (guarded against mutual recursion with semanticSearchProducts)
  if (allowProductFallback) {
    const topProd = semanticSearchProducts(term, _lang, undefined, undefined, false)[0];
    if (topProd) return topProd.catId;
  }

  return bestCat ? bestCat.id : null;
};

// Perform high-performance, mind-reading semantic & prefix search across all products
export const semanticSearchProducts = (
  query: string,
  lang: Lang,
  activeCatId?: number | null,
  productsPool?: Product[],
  allowCategoryFallback = true
): Product[] => {
  let products = productsPool ?? PRODUCTS_DB;

  if (activeCatId) {
    products = products.filter(p => p.catId === activeCatId);
  }

  if (!query || !query.trim()) {
    return products;
  }

  const normalizedQuery = normalizeText(query);
  const queryTokens = normalizedQuery.split(/\s+/).filter(Boolean);
  if (queryTokens.length === 0) {
    return products;
  }

  const colloquialBoostMap = getColloquialBoostCategories(queryTokens);

  interface ScoredProduct {
    product: Product;
    score: number;
    matchedTokensCount: number;
  }

  const exactAllTokens: ScoredProduct[] = [];
  const partialTokenMatches: ScoredProduct[] = [];

  for (const p of products) {
    const cat = CATEGORIES.find(c => c.id === p.catId);

    const normName = normalizeText(`${p.nameAr} ${p.nameTr}`);
    const normSubCat = normalizeText(p.subCatName || '');
    const normDesc = normalizeText(`${p.descAr || ''} ${p.descTr || ''}`);
    const kwStr = Array.isArray(p.keywords) ? p.keywords.join(" ") : (p.keywords || "");
    // @ts-ignore
    const tagStr = Array.isArray(p.tags) ? p.tags.join(" ") : (p.tags || "");
    const normKw = normalizeText(`${kwStr} ${tagStr} ${p.sku || ''} ${p.id || ''}`);
    const normCat = cat ? normalizeText(`${cat.nameAr} ${cat.nameTr} ${cat.nameEn || ''}`) : "";
    const normVariant = p.variants
      ? normalizeText(p.variants.map(v => `${v.nameAr} ${v.nameTr}`).join(" "))
      : "";

    const titleWords = normName.split(/\s+/).filter(Boolean);
    const subCatWords = normSubCat.split(/\s+/).filter(Boolean);
    const kwWords = normKw.split(/\s+/).filter(Boolean);
    const catWords = normCat.split(/\s+/).filter(Boolean);
    const descWords = normDesc.split(/\s+/).filter(Boolean);
    const variantWords = normVariant.split(/\s+/).filter(Boolean);
    const allTargetWords = [...titleWords, ...subCatWords, ...kwWords, ...catWords, ...descWords, ...variantWords];

    let totalScore = 0;
    let matchedTokensCount = 0;
    let titleMatchedTokens = 0;

    // Bonus for full contiguous query prefix/match in product name
    if (normName.startsWith(normalizedQuery)) {
      totalScore += 45;
    } else if (normName.includes(normalizedQuery)) {
      totalScore += 28;
    }

    for (const token of queryTokens) {
      const titleHit = scoreTokenAgainstWords(token, titleWords);
      const kwHit = scoreTokenAgainstWords(token, kwWords);
      const subHit = scoreTokenAgainstWords(token, subCatWords);
      const catHit = scoreTokenAgainstWords(token, catWords);
      const descHit = scoreTokenAgainstWords(token, descWords);
      const varHit = scoreTokenAgainstWords(token, variantWords);

      if (titleHit > 0) {
        totalScore += titleHit * 3; // 15..36
        titleMatchedTokens++;
        matchedTokensCount++;
      } else if (kwHit > 0) {
        totalScore += kwHit * 2;
        matchedTokensCount++;
      } else if (subHit > 0) {
        totalScore += subHit * 1.5;
        matchedTokensCount++;
      } else if (catHit > 0) {
        totalScore += catHit * 1.3;
        matchedTokensCount++;
      } else if (descHit > 0 || varHit > 0) {
        totalScore += Math.max(descHit, varHit);
        matchedTokensCount++;
      } else if (fuzzyMatchToken(token, allTargetWords)) {
        totalScore += 2;
        matchedTokensCount++;
      }
    }

    // Strong bonus when the product's own title matches all or multiple words of the query
    if (titleMatchedTokens > 0) {
      totalScore += titleMatchedTokens * 18;
      if (titleMatchedTokens === queryTokens.length) {
        totalScore += 30;
      }
    }

    // Colloquial category boost ONLY if the product also matched at least one query signal
    if (matchedTokensCount > 0 && colloquialBoostMap.has(p.catId)) {
      totalScore += colloquialBoostMap.get(p.catId)!;
    }

    if (matchedTokensCount === queryTokens.length && totalScore > 0) {
      exactAllTokens.push({ product: p, score: totalScore, matchedTokensCount });
    } else if (queryTokens.length > 1 && matchedTokensCount > 0 && totalScore >= 12) {
      partialTokenMatches.push({ product: p, score: totalScore, matchedTokensCount });
    }
  }

  exactAllTokens.sort((a, b) => b.score - a.score);
  partialTokenMatches.sort((a, b) => b.matchedTokensCount - a.matchedTokensCount || b.score - a.score);

  let results = exactAllTokens.map(sp => sp.product);

  // If fewer than 8 full matches on multi-word query, append strongest partial matches
  if (queryTokens.length > 1 && results.length < 8 && partialTokenMatches.length > 0) {
    const seenIds = new Set(results.map(r => r.id));
    for (const pm of partialTokenMatches) {
      if (!seenIds.has(pm.product.id)) {
        seenIds.add(pm.product.id);
        results.push(pm.product);
      }
    }
  }

  // Fallback to resolved category products if still empty (only when searching the whole store)
  if (allowCategoryFallback && results.length === 0 && !activeCatId && !productsPool) {
    const matchedCatId = findCategoryForSearch(query, lang, false);
    if (matchedCatId) {
      results = PRODUCTS_DB.filter(p => p.catId === matchedCatId);
    }
  }

  return results;
};

export interface PredictiveSearchResult {
  completions: string[];
  categories: Array<{ id: number; text: string; icon: string; count: number }>;
  products: Array<{ id: string; text: string; category: string; catId: number; price: number; image?: string }>;
  popular: string[];
}

/**
 * Instant keystroke-by-keystroke predictive autocomplete ("reads the customer's mind as they type").
 * Responds from the very first 1-2 letters with smart word completions, matching categories,
 * and ranked matching products across Arabic, Turkish, and English.
 */
export const getPredictiveSearchSuggestions = (
  rawQuery: string,
  lang: Lang
): PredictiveSearchResult => {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const trimmed = (rawQuery || '').trim();

  const defaultPopular = isAr
    ? ["كروت شخصية", "لوحات مضيئة", "براويز الصور", "ملصقات وستيكرات", "أعلام مكاتب", "علب كرتون"]
    : isEn
      ? ["Business Cards", "Lightboxes", "Photo Frames", "Stickers", "Desk Flags", "Cardboard Boxes"]
      : ["Kartvizit", "Işıklı Tabela", "Fotoğraf Çerçevesi", "Cam Sticker", "Masa Bayrağı", "Karton Kutu"];

  if (!trimmed) {
    return {
      completions: [],
      categories: CATEGORIES.slice(0, 6).map(cat => ({
        id: cat.id,
        text: isAr ? cat.nameAr : isEn ? (cat.nameEn || cat.nameTr) : cat.nameTr,
        icon: cat.icon,
        count: PRODUCTS_DB.filter(p => p.catId === cat.id).length
      })),
      products: [],
      popular: defaultPopular
    };
  }

  const normQuery = normalizeText(trimmed);
  const queryTokens = normQuery.split(/\s+/).filter(Boolean);
  const lastToken = queryTokens[queryTokens.length - 1] || '';
  const prefixTokens = queryTokens.slice(0, -1);

  // 1. Live Category Matching (cross-language, prefix & stem aware)
  const scoredCats: Array<{ id: number; text: string; icon: string; count: number; score: number }> = [];
  const colBoost = getColloquialBoostCategories(queryTokens);

  for (const cat of CATEGORIES) {
    const prodCount = PRODUCTS_DB.filter(p => p.catId === cat.id).length;
    if (prodCount === 0) continue;

    const displayName = isAr ? cat.nameAr : isEn ? (cat.nameEn || cat.nameTr) : cat.nameTr;
    const allCatWords = normalizeText(`${cat.nameAr} ${cat.nameTr} ${cat.nameEn || ''}`).split(/\s+/).filter(Boolean);

    let score = colBoost.get(cat.id) || 0;
    for (const token of queryTokens) {
      score += scoreTokenAgainstWords(token, allCatWords);
    }

    if (score > 0) {
      scoredCats.push({
        id: cat.id,
        text: displayName,
        icon: cat.icon,
        count: prodCount,
        score
      });
    }
  }
  scoredCats.sort((a, b) => b.score - a.score);

  // 2. Live Semantic & Prefix Product Matching
  const matchedProductsRaw = semanticSearchProducts(trimmed, lang);
  const matchedProducts = matchedProductsRaw.slice(0, 8).map(prod => {
    const cat = CATEGORIES.find(c => c.id === prod.catId);
    const prodTitle = isAr ? prod.nameAr : isEn ? (prod.nameTr || prod.nameAr) : prod.nameTr;
    return {
      id: prod.id,
      text: prodTitle,
      category: cat ? (isAr ? cat.nameAr : isEn ? (cat.nameEn || cat.nameTr) : cat.nameTr) : '',
      catId: prod.catId,
      price: Number(prod.price) || 0,
      image: prod.image
    };
  });

  // 3. Predictive "Read the Customer's Mind" Query Completions
  const completionCandidates = new Map<string, number>();
  const addCompletion = (phrase: string, weight: number) => {
    const clean = (phrase || '').replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
    if (!clean || clean.length < 3) return;
    if (normalizeText(clean) === normQuery) return;
    const prev = completionCandidates.get(clean) || 0;
    if (weight > prev) completionCandidates.set(clean, weight);
  };

  // Candidate source A: Colloquial popular phrases matching the typed text/prefix
  const colMaps = isAr ? AR_COLLOQUIAL_MAPS : TR_COLLOQUIAL_MAPS;
  for (const map of colMaps) {
    const keyHit = queryTokens.some(t =>
      map.keys.some(k => {
        const nk = normalizeText(k);
        return nk.startsWith(t) || (t.length >= 3 && (nk.includes(t) || t.includes(nk)));
      })
    );
    for (const pop of map.popular) {
      const npop = normalizeText(pop);
      if (npop.startsWith(normQuery)) {
        addCompletion(pop, 100);
      } else if (npop.split(/\s+/).some(w => lastToken && w.startsWith(lastToken)) && (prefixTokens.length === 0 || prefixTokens.every(pt => scoreTokenAgainstWords(pt, npop.split(/\s+/)) > 0))) {
        addCompletion(pop, 85);
      } else if (keyHit) {
        addCompletion(pop, 65);
      }
    }
  }

  // Candidate source B: Concise 2-4 word smart titles extracted from top matching products
  for (let i = 0; i < Math.min(matchedProducts.length, 6); i++) {
    const prod = matchedProducts[i];
    const shortTitle = prod.text
      .replace(/\([^)]*\)/g, '')
      .split(/[-–|،]/)[0]
      .trim()
      .split(/\s+/)
      .slice(0, 5)
      .join(' ');
    addCompletion(shortTitle, 90 - i * 5);
  }

  // Candidate source C: Matching category names
  for (let i = 0; i < Math.min(scoredCats.length, 3); i++) {
    addCompletion(scoredCats[i].text, 75 - i * 4);
  }

  const completions = Array.from(completionCandidates.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([phrase]) => phrase)
    .slice(0, 5);

  return {
    completions,
    categories: scoredCats.slice(0, 4).map(({ id, text, icon, count }) => ({ id, text, icon, count })),
    products: matchedProducts,
    popular: completions.length > 0 ? completions : defaultPopular.slice(0, 4)
  };
};

