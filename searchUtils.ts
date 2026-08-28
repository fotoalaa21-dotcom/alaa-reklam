import { Product, Category } from './types';
import { CATEGORIES, PRODUCTS_DB } from './constants';

// Colloquial & Dialect Maps for Arabic
export const AR_COLLOQUIAL_MAPS = [
  {
    keys: ["كرت", "كروت", "كارت", "كارتات", "بطاقة", "بطاقات", "فيزيت", "بزنس", "بزنس كارد", "بزنسمان", "هوية"],
    catId: 9,
    popular: ["كروت شخصية", "بطاقات العمل", "كروت فيزيت فاخرة", "كروت بلاستيكية"]
  },
  {
    keys: ["ارمه", "ارمة", "ارمات", "لوحه", "لوحة", "لوحات", "ارم", "تابلا", "تبيلا", "بورد", "بيلبورد", "حروف", "بارز", "بارزة", "مضيء", "مضيئة", "سي ان سي", "خشبي"],
    catId: 2,
    popular: ["لوحات مضيئة", "حروف بارزة مضيئة", "أرمات محلات", "لوحات أكريليك"]
  },
  {
    keys: ["استيكر", "ستيكر", "ستيكرات", "لاصق", "لواصق", "لزق", "ملصق", "ملصقات", "فلير", "فينيل", "فينايل", "شريط", "تيب", "صمغ"],
    catId: 11,
    popular: ["ملصقات وستيكرات", "لواصق وفينيل", "لاصق سيارات", "ستيكرات جدران"]
  },
  {
    keys: ["علبه", "علبة", "علب", "كرتون", "كرتونة", "كراتين", "صندوق", "صناديق", "بوكس", "بوكسات", "تغليف", "امبلاج", "شنطة", "شنط", "حقيبة", "حقائب", "كيس", "اكياس"],
    catId: 14,
    popular: ["التغليف والعلب", "علب كرتون ورقية", "أكياس ورقية", "علب هدايا"]
  },
  {
    keys: ["علم", "اعلام", "أعلام", "راية", "رايات", "بيرق", "بيارق"],
    catId: 5,
    popular: ["الأعلام والرايات", "علم ريشة", "أعلام مكاتب", "أعلام دول"]
  },
  {
    keys: ["بروشور", "بروشورات", "فلاير", "فلايرات", "اعلان", "اعلانات", "منشور", "منشورات", "كتالوج", "كتالوجات", "مطوية", "مطويات"],
    catId: 12,
    popular: ["بروشورات ونشرات", "فلايرات إعلانية", "كتالوج منتجات", "مطويات تعريفية"]
  },
  {
    keys: ["ختم", "أختام", "اكياس", "كيس", "دفاتر", "دفتر", "سندات", "فاتورة", "فواتير", "فولدر", "فولدرات", "ورقي", "مطبوعات"],
    catId: 13,
    popular: ["مطبوعات ورقية وأختام", "أختام شركات", "دفاتر فواتير", "أكياس ورقية"]
  },
  {
    keys: ["تيشرت", "تيشرتات", "قميص", "قمصان", "لبس", "ملابس", "ثياب", "يونيفورم", "قبعة", "طاقية", "جاكيت", "بدلة", "مريول"],
    catId: 17,
    popular: ["تيشرتات مطبوعة", "يونيفورم شركات", "ملابس وزي موحد", "قبعات مع شعار"]
  },
  {
    keys: ["سيارة", "سيارات", "موتور", "شاحنة", "باص", "فان", "جمس"],
    catId: 16,
    popular: ["ملصقات سيارات", "تغليف سيارات", "منتجات السيارات"]
  },
  {
    keys: ["تصميم", "ديزاين", "لوغو", "لوجو", "شعار", "شعارات", "رسم", "تعديل"],
    catId: 1,
    popular: ["تصميم شعارات", "خدمات التصميم", "هوية بصرية كاملة"]
  },
  {
    keys: ["هدية", "هدايا", "بروموشن", "ترويج", "ترويجية", "درع", "دروع", "ميدالية", "ميداليات", "فلاشة", "قلم", "اقلام", "كوب", "اكواب", "ماج", "تذكار"],
    catId: 18,
    popular: ["هدايا ترويجية", "دروع تذكارية", "ميداليات مع شعار", "أقلام دعائية"]
  },
  {
    keys: ["استاند", "ستاند", "ستاندات", "معرض", "معارض", "رول", "رول اب", "رول اب ستاند", "بوب اب", "بوستر", "بوسترات"],
    catId: 6,
    popular: ["ستاندات ومعارض", "رول اب ستاند", "بوب اب شو", "ستاند خشبي"]
  },
  {
    keys: ["مغناطيس", "مغانيط", "مغنت", "مغناطيسي"],
    catId: 10,
    popular: ["طباعة المغناطيس", "مغناطيس سيارات", "مغناطيس ثلاجة"]
  }
];

// Colloquial & Dialect Maps for Turkish
export const TR_COLLOQUIAL_MAPS = [
  {
    keys: ["kart", "kartvizit", "kartvizitler", "vizit", "business", "business card", "kartı", "kimlik"],
    catId: 9,
    popular: ["Kartvizit", "Şeffaf Kartvizit", "Özel Kabartma Kartvizit"]
  },
  {
    keys: ["tabela", "kutu", "harf", "tabelalar", "pano", "levha", "kutu harf", "led", "ışıklı", "ahsap", "reklam"],
    catId: 2,
    popular: ["Işıklı Tabela", "Kutu Harf Tabela", "Tabela ve Kutu Harf"]
  },
  {
    keys: ["etiket", "sticker", "stickers", "çıkartma", "yapışkan", "folyo", "cam", "baskı", "stickerlar"],
    catId: 11,
    popular: ["Etiket Baskı", "Sticker Tasarımları", "Cam Sticker ve Folyo"]
  },
  {
    keys: ["kutu", "ambalaj", "koli", "paket", "karton", "kutular", "çanta", "torba", "poset"],
    catId: 14,
    popular: ["Ambalaj ve Kutu", "Karton Kutu", "Kağıt Çanta"]
  },
  {
    keys: ["bayrak", "flama", "bayraklar", "direk", "makam"],
    catId: 5,
    popular: ["Bayrak Ürünleri", "Masa Bayrağı", "Yelken Bayrak"]
  },
  {
    keys: ["broşür", "ilan", "broşürler", "el ilanı", "katalog", "insert", "fiyat listesi"],
    catId: 12,
    popular: ["Broşür ve El İlanı", "Ürün Kataloğu", "Katlamalı Broşür"]
  },
  {
    keys: ["kaşe", "mühür", "fatura", "makbuz", "kaşeler", "matbaa", "evrak"],
    catId: 13,
    popular: ["Kurumsal Baskı ve Kaşe", "Otomatik Kaşe", "Fatura Basımı"]
  },
  {
    keys: ["tişört", "forma", "şapka", "tshirt", "elbise", "kıyafet", "tekstil", "önlük", "yelek"],
    catId: 17,
    popular: ["Tekstil ve Kıyafet", "Baskılı Tişört", "İş Elbiseleri"]
  }
];

// Helper to normalize Arabic/Turkish strings for robust, high-fault-tolerance comparisons
export const normalizeText = (text: string): string => {
  if (!text) return "";
  let t = text.toLowerCase();
  
  // Remove Arabic diacritics (Harakat)
  t = t.replace(/[\u064B-\u065F]/g, "");
  
  // Normalize common Arabic letters
  t = t.replace(/[أإآا]/g, "ا");
  t = t.replace(/[ةه]/g, "ه"); // treating (ة، ه) as the same character
  t = t.replace(/[ىيئ]/g, "ي"); // treating (ى، ي، ئ) as the same character
  t = t.replace(/[ؤ]/g, "و");
  
  // Normalize Turkish-specific characters to English lookalikes for high fault-tolerance
  t = t.replace(/ı/g, "i")
       .replace(/ğ/g, "g")
       .replace(/ü/g, "u")
       .replace(/ş/g, "s")
       .replace(/ö/g, "o")
       .replace(/ç/g, "c");
       
  // Replace non-word/non-arabic chars with spaces but keep alphanumeric and spaces
  t = t.replace(/[^\w\s\u0600-\u06FF]/g, " ");
  t = t.replace(/\s+/g, " ").trim();
  
  return t;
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
          dp[i - 1][j] + 1,    // Deletion
          dp[i][j - 1] + 1,    // Insertion
          dp[i - 1][j - 1] + 1 // Substitution
        );
      }
    }
  }
  return dp[m][n];
};

// Fuzzy match query token against target words
export const fuzzyMatchToken = (queryToken: string, targetWords: string[]): boolean => {
  if (queryToken.length === 0) return true;
  
  // Direct substring check (e.g. "لوح" matches "لوحة")
  if (targetWords.some(w => w.includes(queryToken) || queryToken.includes(w))) {
    return true;
  }
  
  // Fuzzy Levenshtein check
  for (const w of targetWords) {
    if (Math.abs(w.length - queryToken.length) > 2) continue; // Skip large length mismatches
    const dist = getLevenshteinDistance(queryToken, w);
    const maxAllowedDist = queryToken.length > 5 ? 2 : 1;
    if (dist <= maxAllowedDist) {
      return true;
    }
  }
  return false;
};

// Resolves a search term to the most appropriate category ID
export const findCategoryForSearch = (term: string, lang: 'ar' | 'tr'): number | null => {
  if (!term) return null;
  const normQuery = normalizeText(term.trim());
  if (!normQuery) return null;
  const queryTokens = normQuery.split(/\s+/).filter(Boolean);

  // 1. Direct Category Name match
  for (const cat of CATEGORIES) {
    const normCatAr = normalizeText(cat.nameAr);
    const normCatTr = normalizeText(cat.nameTr);
    if (queryTokens.every(token => normCatAr.includes(token) || normCatTr.includes(token)) || normCatAr.includes(normQuery) || normCatTr.includes(normQuery)) {
      return cat.id;
    }
  }

  // 2. Colloquial Map match
  const colloquialMaps = lang === 'ar' ? AR_COLLOQUIAL_MAPS : TR_COLLOQUIAL_MAPS;
  for (const map of colloquialMaps) {
    const hasMatch = queryTokens.some(token => 
      map.keys.some(k => {
        const normKey = normalizeText(k);
        return token.includes(normKey) || normKey.includes(token);
      })
    );
    if (hasMatch) {
      return map.catId;
    }
  }

  // 3. Product match
  if (PRODUCTS_DB) {
    const matchedProd = PRODUCTS_DB.find(prod => {
      const normNameAr = normalizeText(prod.nameAr);
      const normNameTr = normalizeText(prod.nameTr);
      const kwString = Array.isArray(prod.keywords) ? prod.keywords.join(" ") : (prod.keywords || '');
      const normKws = normalizeText(kwString);
      // @ts-ignore
      const normTags = normalizeText(Array.isArray(prod.tags) ? prod.tags.join(" ") : (prod.tags || ''));
      return queryTokens.every(token => normNameAr.includes(token) || normNameTr.includes(token) || normKws.includes(token) || normTags.includes(token));
    });
    if (matchedProd) {
      return matchedProd.catId;
    }
  }

  return null;
};

// Perform high-performance semantic search on all products
export const semanticSearchProducts = (
  query: string, 
  lang: 'ar' | 'tr', 
  activeCatId?: number | null
): Product[] => {
  let products = PRODUCTS_DB;

  // 1. Filter by Active Category first if provided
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

  // Score and filter products
  interface ScoredProduct {
    product: Product;
    score: number;
  }

  const scoredProducts: ScoredProduct[] = [];

  for (const p of products) {
    const cat = CATEGORIES.find(c => c.id === p.catId);
    
    // Multi-field aggregation
    const nameStr = `${p.nameAr} ${p.nameTr}`;
    const descStr = `${p.descAr} ${p.descTr || ""}`;
    const kwStr = Array.isArray(p.keywords) ? p.keywords.join(" ") : (p.keywords || "");
    // @ts-ignore
    const tagStr = Array.isArray(p.tags) ? p.tags.join(" ") : (p.tags || "");
    const catStr = cat ? `${cat.nameAr} ${cat.nameTr}` : "";
    
    // Specific variant values
    let variantStr = "";
    if (p.variants) {
      variantStr = p.variants.map(v => `${v.nameAr} ${v.nameTr} ${v.descAr || ""} ${v.descTr || ""}`).join(" ");
    }

    const normName = normalizeText(nameStr);
    const normDesc = normalizeText(descStr);
    const normKw = normalizeText(kwStr);
    const normTag = normalizeText(tagStr);
    const normCat = normalizeText(catStr);
    const normVariant = normalizeText(variantStr);

    const fullSearchableText = `${normName} ${normDesc} ${normKw} ${normTag} ${normCat} ${normVariant}`;
    const targetWords = fullSearchableText.split(/\s+/).filter(Boolean);

    // Score based on matching degree
    let totalScore = 0;
    let matchesAllTokens = true;

    for (const token of queryTokens) {
      // 1. Exact matches / direct substrings
      if (normName.includes(token)) {
        totalScore += 10; // Title match has highest weight
      } else if (normTag.includes(token) || normKw.includes(token)) {
        totalScore += 7;  // Tags/Keywords match weight
      } else if (normCat.includes(token)) {
        totalScore += 5;  // Category match weight
      } else if (normDesc.includes(token) || normVariant.includes(token)) {
        totalScore += 3;  // Description or variant spec match weight
      } else if (fuzzyMatchToken(token, targetWords)) {
        totalScore += 1;  // Fuzzy typo match
      } else {
        matchesAllTokens = false;
        break; // Failed to match this token
      }
    }

    if (matchesAllTokens && totalScore > 0) {
      scoredProducts.push({ product: p, score: totalScore });
    }
  }

  // Sort by score (highest match weight first)
  let results = scoredProducts
    .sort((a, b) => b.score - a.score)
    .map(sp => sp.product);

  // FALLBACK: If no matches are found, check if query matches a category name
  // and return products of that category!
  if (results.length === 0) {
    const matchedCatId = findCategoryForSearch(query, lang);
    if (matchedCatId) {
      // Return products from the resolved category
      results = PRODUCTS_DB.filter(p => p.catId === matchedCatId);
    }
  }

  return results;
};
