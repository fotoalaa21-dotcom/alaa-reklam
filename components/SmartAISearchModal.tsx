import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Lang, Product } from '../types';
import { PRODUCTS_DB, CATEGORIES } from '../constants';
import { logSearchQueryToFirestore } from '../firebaseService';
import { getProductDefaultImage } from '../utils/productImageHelper';
import {
  getPredictiveSearchSuggestions,
  semanticSearchProducts,
  findCategoryForSearch,
} from '../searchUtils';
import { getProductName, getCategoryName } from '../src/utils/translations';

interface SmartAISearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: Lang;
  setPage: (p: string) => void;
  setSelectedCategory: (catId: number | null) => void;
  setSearchQuery: (q: string) => void;
  addToCart?: (item: any) => void;
  initialQuery?: string;
}

interface AIAnalysisResult {
  understoodIntent: string;
  recommendedCategory: string;
  recommendedCatId: number | null;
  suggestedSpecs: {
    material: string;
    dimensions: string;
    estimatedTurnaround: string;
    paperWeight?: string;
  };
  matchingProducts: Product[];
  printingAdvice: string;
}

export const SmartAISearchModal: React.FC<SmartAISearchModalProps> = ({
  isOpen,
  onClose,
  lang,
  setPage,
  setSelectedCategory,
  setSearchQuery,
  addToCart,
  initialQuery = '',
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<AIAnalysisResult | null>(null);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [catalogSyncTick, setCatalogSyncTick] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isAr = lang === 'ar';

  useEffect(() => {
    const onSynced = () => setCatalogSyncTick((t) => t + 1);
    window.addEventListener('alaa-products-synced', onSynced);
    window.addEventListener('alaa-categories-updated', onSynced);
    return () => {
      window.removeEventListener('alaa-products-synced', onSynced);
      window.removeEventListener('alaa-categories-updated', onSynced);
    };
  }, []);

  useEffect(() => {
    setQuery(initialQuery || '');
  }, [initialQuery, isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setAnalysisResult(null);
      setSelectedImage(null);
    }
  }, [isOpen]);

  const liveSuggestions = useMemo(() => {
    if (!isOpen) return { completions: [], categories: [], products: [], popular: [] };
    return getPredictiveSearchSuggestions(query, lang);
  }, [query, lang, isOpen, catalogSyncTick]);

  const instantMatchedProducts = useMemo(() => {
    const trimmed = query.trim();
    if (!isOpen || !trimmed) return [];
    return semanticSearchProducts(trimmed, lang).slice(0, 8);
  }, [query, lang, isOpen, catalogSyncTick]);

  if (!isOpen) return null;

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64Str = reader.result as string;
        setSelectedImage(base64Str);
        runAISearch(query, base64Str);
      };
      reader.readAsDataURL(file);
    }
  };

  const runAISearch = async (searchPrompt: string, imageBase64?: string | null) => {
    const trimmed = searchPrompt.trim();
    if (!trimmed && !imageBase64) return;

    setIsAnalyzing(true);
    setAnalysisResult(null);

    try {
      const productsSummary = PRODUCTS_DB.map(p => ({
        id: p.id,
        nameAr: p.nameAr,
        nameTr: p.nameTr,
        catId: p.catId,
        price: p.price,
        descAr: p.descAr?.slice(0, 80)
      }));

      const categoriesSummary = CATEGORIES.map(c => ({
        id: c.id,
        nameAr: c.nameAr,
        nameTr: c.nameTr
      }));

      const promptText = `أنت مهندس مطبوعات وخبير تسعير ذكي في شركة علاء ريكلام للطباعة والإعلان.
يرجى تحليل طلب البحث التابع للعميل والرد بتنسيق JSON فقط بدون markdown code block blocks:
طلب العميل: "${trimmed}"
${imageBase64 ? 'ملاحظة: قام العميل برفع صورة مع طلب البحث.' : ''}

قائمة المنتجات المتاحة في قاعدة بياناتنا:
${JSON.stringify(productsSummary)}

قائمة الأقسام:
${JSON.stringify(categoriesSummary)}

أرجع كائن JSON بالهيكل التالي فقط (يجب أن تكون جميع القيم النصية باللغة ${lang === 'ar' ? 'العربية' : lang === 'en' ? 'الإنجليزية (English)' : 'التركية (Türkçe)'}):
{
  "understoodIntent": "${lang === 'ar' ? 'ملخص وفهم دقيق لما يبحث عنه العميل' : lang === 'en' ? 'Concise summary of what the customer is looking for' : 'Müşterinin aradığı ürün/hizmetin net özeti'}",
  "recommendedCategoryName": "${lang === 'ar' ? 'اسم القسم الأنسب باللغة العربية' : lang === 'en' ? 'Most suitable category name in English' : 'En uygun kategori adı (Türkçe)'}",
  "recommendedCatId": 1,
  "material": "${lang === 'ar' ? 'نوع الورق/المادة الموصى بها' : lang === 'en' ? 'Recommended material/stock' : 'Önerilen malzeme/kağıt türü'}",
  "dimensions": "${lang === 'ar' ? 'المقاس القياسي الموصى به' : lang === 'en' ? 'Recommended standard dimensions' : 'Önerilen standart ölçü'}",
  "estimatedTurnaround": "${lang === 'ar' ? 'مدة التنفيذ والتجهيز المتوقعة' : lang === 'en' ? 'Estimated production turnaround' : 'Tahmini üretim ve teslim süresi'}",
  "matchedProductIds": [1, 2, 3],
  "printingAdvice": "${lang === 'ar' ? 'نصيحة فنية واحترافية للعميل للحصول على أفضل جودة طباعة' : lang === 'en' ? 'Practical printing tip for best results' : 'En iyi baskı kalitesi için kısa teknik tavsiye'}"
}`;

      const res = await fetch("/api/ai-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: promptText,
          imageBase64: imageBase64 || undefined
        })
      });

      const data = await res.json();
      const responseText = data.text || '';
      const cleanJson = responseText.replace(/```json/g, '').replace(/```/g, '').trim();
      const parsed = JSON.parse(cleanJson);

      const matchedProducts = (parsed.matchedProductIds || [])
        .map((id: string | number) => PRODUCTS_DB.find(p => String(p.id) === String(id)))
        .filter(Boolean) as Product[];

      const fallbackMatched = semanticSearchProducts(trimmed, lang).slice(0, 6);

      setAnalysisResult({
        understoodIntent: parsed.understoodIntent || trimmed,
        recommendedCategory: parsed.recommendedCategoryName || (lang === 'ar' ? 'عام' : lang === 'en' ? 'General' : 'Genel'),
        recommendedCatId: parsed.recommendedCatId || findCategoryForSearch(trimmed, lang),
        suggestedSpecs: {
          material: parsed.material || (lang === 'ar' ? 'طباعة رقمية فاخرة' : lang === 'en' ? 'Premium Digital Print' : 'Yüksek Kalite Dijital Baskı'),
          dimensions: parsed.dimensions || (lang === 'ar' ? 'حسب الطلب' : lang === 'en' ? 'Custom Size' : 'Özel Ölçü'),
          estimatedTurnaround: parsed.estimatedTurnaround || (lang === 'ar' ? '1-2 أيام عمل' : lang === 'en' ? '1-2 Business Days' : '1-2 İş Günü'),
        },
        matchingProducts: matchedProducts.length > 0 ? matchedProducts : (fallbackMatched.length > 0 ? fallbackMatched : PRODUCTS_DB.slice(0, 4)),
        printingAdvice:
          parsed.printingAdvice ||
          (lang === 'ar'
            ? 'يمكنك تحديد التفاصيل والمقاسات بدقة عند خيارات المنتج.'
            : lang === 'en'
              ? 'You can specify exact dimensions and finishes in the product options.'
              : 'Ürün seçeneklerinden ölçü ve baskı detaylarını net olarak belirleyebilirsiniz.'),
      });

      logSearchQueryToFirestore(trimmed, (parsed.matchedProductIds || []).length);
    } catch (err) {
      console.error('Smart AI Search Error:', err);
      performLocalFallbackSearch(trimmed);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const performLocalFallbackSearch = (q: string) => {
    const matchedProds = semanticSearchProducts(q, lang);
    const foundCatId = findCategoryForSearch(q, lang);
    const matchedCat = foundCatId ? CATEGORIES.find(c => c.id === foundCatId) : null;
    const foundCatName = matchedCat
      ? getCategoryName(matchedCat, lang)
      : (isAr ? 'جميع المنتجات' : lang === 'en' ? 'All Products' : 'Tüm Ürünler');

    setAnalysisResult({
      understoodIntent: q || (isAr ? 'البحث الذكي عن منتجات المطبعة' : 'Akıllı Ürün Araması'),
      recommendedCategory: foundCatName,
      recommendedCatId: foundCatId,
      suggestedSpecs: {
        material: isAr ? 'طباعة أوفست وديجيتال عالية الدقة' : 'Yüksek Çözünürlüklü Dijital Baskı',
        dimensions: isAr ? 'مقاسات قياسية ومخصصة' : 'Özel ve Standart Ölçüler',
        estimatedTurnaround: isAr ? '24 - 48 ساعة' : '24 - 48 Saat',
      },
      matchingProducts: matchedProds.length > 0 ? matchedProds.slice(0, 8) : PRODUCTS_DB.slice(0, 4),
      printingAdvice: isAr 
        ? 'يمكنك معاينة المنتج واختيار خيارات التغليف واللمنيشن والقص قبل الشراء.' 
        : 'Ürün detaylarından laminasyon, kesim ve ambalaj seçeneklerini belirleyebilirsiniz.',
    });
    logSearchQueryToFirestore(q, matchedProds.length);
  };

  const popularPrompts = isAr ? [
    'كروت فيزيت فاخرة 1000 حبة مع لمنيشن مطفي',
    'لوحة أكرليك مضيئة LED للواجهات والمحلات',
    'علب كرتون مقوى للتغليف والحلويات والملابس',
    'بروشور طويتين وفلاير إعلاني ملون',
    'ستيكر شفاف ولاصق محلات للواجهات الزجاجية',
    'رول أب معرض مع ستاند ألومنيوم حقيبة'
  ] : [
    '1000 Adet Mat Selefonlu Kartvizit',
    'Işıklı LED Akrilik Tabela',
    'Özel Tasarım Karton Ambalaj Kutusu',
    'A4 Kırımlı Broşür ve El İlanı',
    'Şeffaf Vitrin Çıkartması ve Sticker',
    'Çantalı Standlı Roll-up Banner'
  ];

  return (
    <div className="fixed inset-0 z-[999999] bg-black/60 backdrop-blur-md flex items-center justify-center p-3 md:p-6 animate-fade-in font-sans">
      <div className="bg-white w-full max-w-3xl max-h-[90vh] rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden text-start">
        
        {/* Header */}
        <div className="bg-orange-50/90 text-slate-800 p-4 md:p-6 flex items-center justify-between border-b border-orange-200/80 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-orange-600 to-amber-500 flex items-center justify-center text-white font-black text-xl shadow-md shadow-orange-500/20 shrink-0">
              <i className="fas fa-search"></i>
            </div>
            <div>
              <h3 className="text-base md:text-lg font-extrabold text-slate-800 flex items-center gap-2">
                <span>{isAr ? 'البحث بالصور والمواصفات' : 'Görsel ve Detaylı Arama'}</span>
                <span className="px-2 py-0.5 rounded-md bg-orange-100 text-orange-700 font-bold text-[10px] border border-orange-200">
                  {isAr ? 'فوري' : 'Hızlı'}
                </span>
              </h3>
              <p className="text-xs text-slate-600 font-medium mt-0.5">
                {isAr ? 'ابحث بلغة طبيعية، اذكر المقاسات أو ارفع صورة لمطابقة المنتجات المطلوبة فوراً' : 'Doğal dilde arayın, görsel yükleyin veya malzeme detaylarını yazın'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white hover:bg-orange-100 border border-orange-200 text-slate-600 flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <i className="fas fa-times text-sm"></i>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 md:p-6 overflow-y-auto space-y-6 flex-1 custom-scrollbar">
          
          {/* Search Bar Input & Image Upload */}
          <div className="space-y-3">
            <div className="relative flex items-center bg-slate-50 hover:bg-slate-100/80 focus-within:bg-white focus-within:ring-2 focus-within:ring-orange-500/30 border-2 border-slate-200/80 focus-within:border-orange-500 rounded-2xl p-2 transition-all shadow-2xs">
              
              {/* Photo Upload Icon */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-10 h-10 rounded-xl bg-orange-50 hover:bg-orange-600 hover:text-white text-orange-600 border border-orange-200/80 flex items-center justify-center transition cursor-pointer shrink-0"
                title={isAr ? 'البحث بالصورة (رفع صورة منتج أو نموذج)' : 'Görsel Yükle ve Ara'}
              >
                <i className="fas fa-camera text-base"></i>
              </button>
              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={handleImageUpload} 
                accept="image/*" 
                className="hidden" 
              />

              {/* Text Field */}
              <input 
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (analysisResult) setAnalysisResult(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    runAISearch(query, selectedImage);
                  }
                }}
                placeholder={isAr ? "اكتب أي كلمة وسيظهر طلبك فوراً، أو ارفع صورة..." : "Yazmaya başlayın, eşleşen ürünler anında görünsün..."}
                className="w-full bg-transparent border-none outline-none text-xs md:text-sm font-bold text-slate-800 placeholder-slate-400 px-3"
              />

              {/* Run AI Button */}
              <button
                type="button"
                onClick={() => runAISearch(query, selectedImage)}
                disabled={isAnalyzing}
                className="px-5 py-2.5 bg-orange-600 hover:bg-orange-700 text-white font-black text-xs rounded-xl shadow-sm shadow-orange-600/20 transition active:scale-95 cursor-pointer shrink-0 flex items-center gap-2"
              >
                {isAnalyzing ? (
                  <>
                    <i className="fas fa-circle-notch fa-spin"></i>
                    <span>{isAr ? 'جاري التحليل...' : 'Analiz Ediliyor...'}</span>
                  </>
                ) : (
                  <>
                    <i className="fas fa-search"></i>
                    <span>{isAr ? 'بحث ذكي' : 'Akıllı Ara'}</span>
                  </>
                )}
              </button>
            </div>

            {/* Selected Image Preview */}
            {selectedImage?.trim() && (
              <div className="flex items-center gap-3 bg-orange-50/60 border border-orange-200 rounded-2xl p-2.5">
                <img src={selectedImage.trim()} alt="Uploaded" className="w-12 h-12 rounded-xl object-cover border border-orange-200" loading="lazy" decoding="async"  width={48} height={48}/>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-slate-800 truncate">{isAr ? 'صورة مرفقة للبحث الذكي' : 'Yüklenen Arama Görseli'}</p>
                  <p className="text-[10px] text-slate-500">{isAr ? 'سيقوم النظام بمطابقة أشكال وألوان الصورة بالمنتجات' : 'Görsel ürünlerle eşleştirilecektir'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedImage(null)}
                  className="w-7 h-7 rounded-full bg-white hover:bg-red-500 hover:text-white text-slate-600 border border-slate-200 text-xs flex items-center justify-center transition cursor-pointer"
                >
                  <i className="fas fa-times"></i>
                </button>
              </div>
            )}

            {/* Quick Prompt Chips */}
            <div className="flex flex-wrap gap-2 pt-1">
              {popularPrompts.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setQuery(p);
                    runAISearch(p, selectedImage);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-50 hover:bg-orange-50 hover:text-orange-700 hover:border-orange-300 text-slate-700 text-[11px] font-bold border border-slate-200/80 transition cursor-pointer"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {/* Live Instant Predictive Search Results as Customer Types */}
          {query.trim().length > 0 && !analysisResult && !isAnalyzing && (
            <div className="bg-slate-50/90 border border-slate-200/90 rounded-2xl p-4 space-y-4 animate-fade-in">
              {liveSuggestions.completions.length > 0 && (
                <div>
                  <div className="text-[11px] font-black text-orange-600 mb-2 flex items-center gap-1.5">
                    <i className="fas fa-bolt"></i>
                    <span>{isAr ? 'توقعات البحث الفورية أثناء الكتابة' : 'Yazdıkça Anlık Öneriler'}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {liveSuggestions.completions.map((comp, idx) => (
                      <button
                        key={`${comp}-${idx}`}
                        type="button"
                        onClick={() => {
                          onClose();
                          setSearchQuery(comp);
                          setPage('shop');
                          setSelectedCategory(findCategoryForSearch(comp, lang));
                        }}
                        className="px-3 py-1.5 rounded-xl bg-white hover:bg-orange-50 text-slate-800 hover:text-orange-700 border border-slate-200 hover:border-orange-300 text-xs font-bold transition cursor-pointer flex items-center gap-1.5"
                      >
                        <i className="fas fa-search text-[10px] text-orange-500"></i>
                        <span>{comp}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {liveSuggestions.categories.length > 0 && (
                <div>
                  <div className="text-[11px] font-black text-slate-500 mb-2 flex items-center gap-1.5">
                    <i className="fas fa-th-large text-slate-400"></i>
                    <span>{isAr ? 'الأقسام المطابقة' : 'Eşleşen Kategoriler'}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {liveSuggestions.categories.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          setSearchQuery('');
                          setPage('shop');
                          setSelectedCategory(cat.id);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-800 border border-orange-200 text-xs font-black transition cursor-pointer flex items-center gap-1.5"
                      >
                        <i className={`fas ${cat.icon} text-[11px] text-orange-600`}></i>
                        <span>{cat.text}</span>
                        {cat.count > 0 && (
                          <span className="text-[10px] font-mono text-orange-600">({cat.count})</span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {instantMatchedProducts.length > 0 ? (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[11px] font-black text-slate-600 flex items-center gap-1.5">
                      <i className="fas fa-boxes text-orange-500"></i>
                      <span>{isAr ? 'المنتجات المطابقة فوراً' : 'Anlık Eşleşen Ürünler'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = query.trim();
                        onClose();
                        setSearchQuery(trimmed);
                        setPage('shop');
                        setSelectedCategory(findCategoryForSearch(trimmed, lang));
                      }}
                      className="text-[11px] font-black text-orange-600 hover:text-orange-700 cursor-pointer"
                    >
                      {isAr ? 'عرض الكل في المتجر' : 'Mağazada Tümünü Gör'}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {instantMatchedProducts.map((product) => {
                      const prodName = getProductName(product, lang);
                      return (
                        <button
                          key={product.id}
                          type="button"
                          onClick={() => {
                            onClose();
                            setSearchQuery(prodName);
                            setPage('shop');
                            setSelectedCategory(product.catId);
                          }}
                          className="bg-white p-2.5 rounded-xl border border-slate-200 hover:border-orange-400 transition flex items-center gap-3 text-start cursor-pointer group"
                        >
                          <img
                            src={getProductDefaultImage(product)}
                            alt={prodName}
                            className="w-12 h-12 rounded-lg object-cover border border-slate-100 shrink-0"
                            loading="lazy"
                            decoding="async"
                            width={48}
                            height={48}
                          />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-extrabold text-slate-800 group-hover:text-orange-600 truncate">
                              {prodName}
                            </p>
                            <p dir="ltr" className="text-[11px] font-black text-emerald-600 mt-0.5 font-mono inline-block">
                              {product.price} TL
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500 font-semibold text-center py-2">
                  {isAr ? 'اضغط "بحث ذكي" لتحليل طلبك التفصيلي أو أكمل الكتابة...' : 'Detaylı analiz için "Akıllı Ara" butonuna basabilirsiniz...'}
                </p>
              )}
            </div>
          )}

          {/* AI Analysis Result Card */}
          {analysisResult && (
            <div className="bg-orange-50/40 border border-orange-200/80 rounded-2xl p-4 md:p-5 text-slate-800 space-y-4 shadow-2xs animate-fade-in">
              
              {/* Understanding Header */}
              <div className="flex items-start justify-between gap-3 border-b border-orange-200/60 pb-3">
                <div>
                  <span className="px-2.5 py-1 rounded-lg bg-orange-600 text-white font-black text-[10px] tracking-wide inline-flex items-center gap-1 mb-1.5">
                    <i className="fas fa-check-circle"></i>
                    <span>{isAr ? 'نتيجة المطابقة' : 'Anlaşılan İstek'}</span>
                  </span>
                  <h4 className="text-sm md:text-base font-extrabold text-slate-800">
                    "{analysisResult.understoodIntent}"
                  </h4>
                </div>

                {analysisResult.recommendedCatId && (
                  <button
                    onClick={() => {
                      onClose();
                      setPage('shop');
                      setSelectedCategory(analysisResult.recommendedCatId);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-black text-xs transition shadow-2xs cursor-pointer shrink-0 flex items-center gap-1.5"
                  >
                    <i className="fas fa-th-large"></i>
                    <span>{isAr ? 'فتح القسم ' : 'Kategoriye Git '} ({analysisResult.recommendedCategory})</span>
                  </button>
                )}
              </div>

              {/* Recommended Specs Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-white p-3 rounded-xl border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-500 block mb-0.5">{isAr ? 'المادة والورق الموصى به' : 'Önerilen Malzeme'}</span>
                  <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <i className="fas fa-scroll text-orange-600"></i>
                    {analysisResult.suggestedSpecs.material}
                  </span>
                </div>

                <div className="bg-white p-3 rounded-xl border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-500 block mb-0.5">{isAr ? 'المقاس القياسي' : 'Önerilen Ölçü'}</span>
                  <span className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <i className="fas fa-ruler-combined text-orange-500"></i>
                    {analysisResult.suggestedSpecs.dimensions}
                  </span>
                </div>

                <div className="bg-white p-3 rounded-xl border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-500 block mb-0.5">{isAr ? 'مدة الإنتاج المتوقعة' : 'Tahmini Üretim'}</span>
                  <span className="text-xs font-black text-emerald-700 flex items-center gap-1.5">
                    <i className="fas fa-clock text-emerald-500"></i>
                    {analysisResult.suggestedSpecs.estimatedTurnaround}
                  </span>
                </div>
              </div>

              {/* Printing Advice */}
              {analysisResult.printingAdvice && (
                <div className="bg-amber-50 border border-amber-200/80 rounded-xl p-3 text-xs text-amber-950 font-semibold flex items-start gap-2.5">
                  <i className="fas fa-lightbulb text-amber-600 text-sm mt-0.5 shrink-0"></i>
                  <span>{analysisResult.printingAdvice}</span>
                </div>
              )}

              {/* Matching Products Grid */}
              <div className="pt-2">
                <h5 className="text-xs font-black text-slate-800 mb-3 flex items-center gap-1.5">
                  <i className="fas fa-boxes text-orange-500"></i>
                  <span>{isAr ? 'المنتجات والمطبوعات المطابقة تماماً لطلبك:' : 'Eşleşen Ürünler:'}</span>
                </h5>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {analysisResult.matchingProducts.map((product) => {
                    const prodName = isAr ? product.nameAr : product.nameTr;
                    return (
                      <div 
                        key={product.id}
                        className="bg-white p-3 rounded-2xl border border-slate-200/90 hover:border-orange-500/80 transition shadow-2xs flex items-center gap-3 group"
                      >
                        <img 
                          src={getProductDefaultImage(product)} 
                          alt={prodName} 
                          className="w-16 h-16 rounded-xl object-cover border border-slate-100 group-hover:scale-105 transition-transform" loading="lazy" decoding="async"  width={64} height={64}/>
                        <div className="flex-1 min-w-0">
                          <h6 className="text-xs font-extrabold text-slate-800 truncate group-hover:text-orange-600 transition">
                            {prodName}
                          </h6>
                          <p dir="ltr" className="text-[11px] font-black text-emerald-600 mt-1 font-mono inline-block">
                            {product.price} TL
                          </p>
                          <div className="flex items-center gap-2 mt-2">
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                setSearchQuery(prodName);
                                setPage('shop');
                                setSelectedCategory(product.catId);
                              }}
                              className="px-2.5 py-1 bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200/70 text-[10px] font-bold rounded-lg transition cursor-pointer"
                            >
                              {isAr ? 'معاينة خيارات المنتج' : 'Detayları Gör'}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>
          )}

        </div>

        {/* Footer info */}
        <div className="bg-slate-50 border-t border-slate-200 p-3 px-6 text-center text-[11px] text-slate-500 font-medium shrink-0">
          {isAr 
            ? 'ملاحظة: يمكنك إدخال تفاصيل مخصصة كاملة والحصول على تسعيرة دقيقة عبر التواصل المباشر مع مهندسي المبيعات على الواتساب' 
            : 'Özel boyut ve yüksek adetli siparişleriniz için WhatsApp hattımızdan doğrudan destek alabilirsiniz.'}
        </div>

      </div>
    </div>
  );
};

export default SmartAISearchModal;
