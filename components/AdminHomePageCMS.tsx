import React, { useState, useEffect, useRef } from 'react';
import { 
  Lang, 
  SiteConfig, 
  SiteHeroConfig, 
  SitePromoConfig, 
  SiteBannerItem, 
  SiteStatisticsConfig,
  SitePartnerItem,
  SiteMostRequestedItem,
  SitePortfolioItemCMS,
  SiteJourneyStep,
  SiteTestimonialItem,
  SiteFAQItem,
  SiteLegalDocsConfig,
  SiteFooterSocialConfig,
  Product,
  PortfolioItem,
  RecommendationsControlConfig,
  RecommendationWidgetConfig
} from '../types';
import {
  getSiteConfigFromFirestore,
  DEFAULT_SITE_CONFIG,
  DEFAULT_PRODUCT_FAQS,
  listenToProducts,
  listenToPortfolio,
  listenToAllStoreReviews,
  StoredProductReview
} from '../firebaseService';
import {
  saveSiteConfigToFirestore,
  savePortfolioItemToFirestore,
  deletePortfolioItemFromFirestore,
  deleteProductReviewFromFirestore,
  saveStoreReviewByAdmin
} from '../adminFirebaseService';
import { DEFAULT_LEGAL_DOCS } from '../LegalConfig';
import { getProductDefaultImage, getSafeImageSrc } from '../utils/productImageHelper';
import {
  SEASONAL_PROMO_LIST,
  resolveTopAnnouncementBar,
  detectCurrentSeasonalPromoId,
  SEASONAL_PROMO_CATALOG,
} from '../utils/seasonalPromoEngine';
import { PRODUCTS_DB, CATEGORIES } from '../constants';
import { uploadToCloudinary } from '../utils/cloudinary';
import { authFetch } from '../utils/authFetch';

interface AdminHomePageCMSProps {
  lang: Lang;
  products?: Product[];
}

interface ImageReplacerProps {
  currentUrl: string | undefined;
  imageKey: string;
  label: string;
  onUpdate: (newUrl: string) => void;
  aspectClass?: string;
  isUploading: boolean;
  onDirectUpload: (file: File) => void;
  isAr: boolean;
}

const ImageReplacer: React.FC<ImageReplacerProps> = ({
  currentUrl,
  imageKey: _imageKey,
  label,
  onUpdate,
  aspectClass = 'aspect-video',
  isUploading,
  onDirectUpload,
  isAr
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between">
        <label className="text-xs font-black text-slate-800 flex items-center gap-1.5">
          <i className="fas fa-image text-amber-500"></i>
          <span>{label}</span>
        </label>
        {currentUrl && (
          <a 
            href={currentUrl} 
            target="_blank" 
            rel="noopener noreferrer"
            className="text-[10px] text-blue-600 hover:underline font-bold flex items-center gap-1"
          >
            <i className="fas fa-external-link-alt text-[11px]"></i>
            <span>{isAr ? 'عرض بالحجم الكامل' : 'Tam Boyut'}</span>
          </a>
        )}
      </div>

      <div className="relative group rounded-xl overflow-hidden border border-slate-200 bg-slate-900/5 flex items-center justify-center min-h-[120px]">
        {currentUrl?.trim() ? (
          <img 
            src={currentUrl.trim()} 
            alt={label} 
            className={`w-full ${aspectClass} object-cover rounded-xl transition group-hover:opacity-90`}
           loading="lazy" decoding="async" width={400} height={400}/>
        ) : (
          <div className="text-center p-6 space-y-2 text-slate-400">
            <i className="fas fa-image text-3xl"></i>
            <p className="text-xs font-bold">{isAr ? 'لم يتم تعيين صورة حتى الآن' : 'Görsel atanmadı'}</p>
          </div>
        )}

        {/* Overlay upload button */}
        <div className="absolute inset-0 bg-slate-950/40 backdrop-blur-[2px] opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2 p-4">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black rounded-xl shadow-lg flex items-center gap-2 transition cursor-pointer"
          >
            {isUploading ? (
              <>
                <i className="fas fa-spinner fa-spin"></i>
                <span>{isAr ? 'جاري الرفع والسحابة...' : 'Yükleniyor...'}</span>
              </>
            ) : (
              <>
                <i className="fas fa-cloud-upload-alt"></i>
                <span>{isAr ? '🔄 استبدال الصورة مباشرة' : '🔄 Görseli Değiştir'}</span>
              </>
            )}
          </button>
          <span className="text-[10px] text-white/90 font-medium">{isAr ? 'رفع مباشر إلى Cloudinary' : 'Cloudinary ile Doğrudan Yükleme'}</span>
        </div>

        {/* Loading Indicator */}
        {isUploading && (
          <div className="absolute inset-0 bg-slate-900/80 backdrop-blur-xs flex flex-col items-center justify-center text-white gap-2">
            <div className="w-8 h-8 border-3 border-amber-500 border-t-transparent rounded-full animate-spin"></div>
            <span className="text-xs font-black text-amber-300">{isAr ? 'جاري ضغط ورفع الصورة...' : 'Görsel yükleniyor...'}</span>
          </div>
        )}
      </div>

      {/* Hidden native file input */}
      <input 
        type="file" 
        ref={fileInputRef} 
        accept="image/*" 
        className="hidden" 
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            onDirectUpload(file);
          }
        }}
      />

      {/* Action Controls & URL Input Option */}
      <div className="flex flex-col sm:flex-row items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          className="w-full sm:w-auto px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <i className="fas fa-camera text-amber-500"></i>
          <span>{isAr ? 'اختر صورة من جهازك' : 'Dosyadan Seç'}</span>
        </button>

        <div className="flex-1 w-full">
          <input 
            type="url" 
            placeholder={isAr ? 'أو الصق رابط الصورة المباشر (URL)...' : 'Veya doğrudan resim URL\'si yapıştırın...'}
            value={currentUrl || ''} 
            onChange={(e) => onUpdate(e.target.value)}
            className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-mono text-slate-600 focus:outline-hidden focus:border-amber-500"
          />
        </div>
      </div>
    </div>
  );
};

export const AdminHomePageCMS: React.FC<AdminHomePageCMSProps> = ({ lang, products: passedProducts }) => {
  const isAr = lang === 'ar';

  const [storeProducts, setStoreProducts] = useState<Product[]>(() => {
    return (passedProducts && passedProducts.length > 0) ? passedProducts : PRODUCTS_DB;
  });

  useEffect(() => {
    if (passedProducts && passedProducts.length > 0) {
      setStoreProducts(passedProducts);
    }
  }, [passedProducts]);

  useEffect(() => {
    const unsub = listenToProducts((list) => {
      if (list && list.length > 0) {
        setStoreProducts(list);
      }
    });
    return () => {
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  const [config, setConfig] = useState<SiteConfig>({ ...DEFAULT_SITE_CONFIG, legalDocs: DEFAULT_LEGAL_DOCS });
  const [livePortfolioItems, setLivePortfolioItems] = useState<PortfolioItem[]>([]);
  const [savingPortfolioId, setSavingPortfolioId] = useState<string | null>(null);
  const [liveStoreReviews, setLiveStoreReviews] = useState<StoredProductReview[]>([]);
  const [savingReviewId, setSavingReviewId] = useState<string | null>(null);

  useEffect(() => {
    const unsubPortfolio = listenToPortfolio((items) => {
      setLivePortfolioItems(Array.isArray(items) ? items : []);
    });
    const unsubReviews = listenToAllStoreReviews((revs) => {
      setLiveStoreReviews(Array.isArray(revs) ? revs : []);
    });
    return () => {
      if (typeof unsubPortfolio === 'function') unsubPortfolio();
      if (typeof unsubReviews === 'function') unsubReviews();
    };
  }, []);

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [saveStatus, setSaveStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  
  // Image Upload State
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);

  // Auto-Translation Engine State
  const [autoTranslateEnabled, setAutoTranslateEnabled] = useState<boolean>(true);
  const [translatingSection, setTranslatingSection] = useState<string | null>(null);
  const [translatingAll, setTranslatingAll] = useState<boolean>(false);
  const [showTurkishOverrides, setShowTurkishOverrides] = useState<Record<string, boolean>>({});

  // AI Portfolio Copywriter State (for CMS Section 6)
  const [portfolioAiBriefs, setPortfolioAiBriefs] = useState<Record<string, string>>({});
  const [portfolioAiImages, setPortfolioAiImages] = useState<Record<string, { base64: string; mimeType: string }>>({});
  const [generatingPortfolioAiKey, setGeneratingPortfolioAiKey] = useState<string | null>(null);

  const compressCmsImageForAI = (file: File): Promise<{ base64: string; mimeType: string }> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 768;
          let width = img.width;
          let height = img.height;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) { reject(new Error('Canvas unavailable')); return; }
          ctx.drawImage(img, 0, 0, width, height);
          resolve({ base64: canvas.toDataURL('image/jpeg', 0.8), mimeType: 'image/jpeg' });
        };
        img.onerror = () => reject(new Error('Decode error'));
        img.src = String(reader.result || '');
      };
      reader.onerror = () => reject(new Error('Read error'));
      reader.readAsDataURL(file);
    });
  };

  const handleGenerateCmsPortfolioAI = async (pIdx: number, port: PortfolioItem) => {
    const key = port.id || `port_${pIdx}`;
    const noteToUse = (portfolioAiBriefs[key] || '').trim() || (port.titleAr || '').trim() || (port.descAr || '').trim();
    const cachedImg = portfolioAiImages[key];

    if (!noteToUse && !cachedImg?.base64 && !port.imageUrl) {
      setSaveStatus({
        type: 'error',
        message: isAr ? 'اكتب باختصار شو عملت بالمشروع أو ارفع صورة أولاً.' : 'Lütfen kısa bir not yazın veya görsel yükleyin.'
      });
      return;
    }

    setGeneratingPortfolioAiKey(key);
    try {
      const resp = await authFetch('/api/ai/generate-portfolio-copy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userNote: noteToUse,
          imageBase64: cachedImg?.base64,
          imageMimeType: cachedImg?.mimeType,
          imageUrl: port.imageUrl || undefined
        })
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data?.error || 'AI generation failed');

      const updatedItem: PortfolioItem = {
        ...port,
        titleAr: data.titleAr || port.titleAr,
        titleTr: data.titleTr || port.titleTr,
        descAr: data.descAr || port.descAr,
        descTr: data.descTr || port.descTr,
      };
      setLivePortfolioItems(prev => prev.map((it, idx) => (idx === pIdx ? updatedItem : it)));
      await savePortfolioItemToFirestore(updatedItem);

      setSaveStatus({
        type: 'success',
        message: isAr ? 'تم تجهيز وحفظ عنوان ووصف المشروع بالذكاء الاصطناعي في Firestore!' : 'Proje başlığı ve açıklaması yapay zeka ile oluşturuldu ve kaydedildi!'
      });
    } catch (err: any) {
      setSaveStatus({
        type: 'error',
        message: err?.message || (isAr ? 'تعذر توليد الوصف بالذكاء الاصطناعي' : 'Yapay zeka oluşturma hatası')
      });
    } finally {
      setGeneratingPortfolioAiKey(null);
    }
  };

  // Active section for sticky jump navigation
  const [activeSectionId, setActiveSectionId] = useState<string>('hero');

  // Load config on mount
  useEffect(() => {
    let isMounted = true;
    getSiteConfigFromFirestore()
      .then((data) => {
        if (isMounted) {
          setConfig({
            ...data,
            legalDocs: { ...DEFAULT_LEGAL_DOCS, ...(data?.legalDocs || {}) },
          });
          setLoading(false);
        }
      })
      .catch((err) => {
        console.error("Error loading site config:", err);
        if (isMounted) setLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  // Intersection observer / scroll spy for TOC
  useEffect(() => {
    const handleScroll = () => {
      const sections = [
        'hero', 'stats', 'promos', 'partners', 'mostRequested', 
        'portfolio', 'journey', 'testimonials', 'faq', 'legalDocs', 'footerSocial'
      ];
      for (const sec of sections) {
        const el = document.getElementById(`cms-section-${sec}`);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= 200 && rect.bottom >= 200) {
            setActiveSectionId(sec);
            break;
          }
        }
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Auto-scroll to deep-linked CMS section from Admin Smart Search
  useEffect(() => {
    const jumpTo = (secId: string) => {
      if (!secId) return;
      const el = document.getElementById(`cms-section-${secId}`);
      if (el) {
        setActiveSectionId(secId);
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        el.classList.add('ring-2', 'ring-orange-400');
        setTimeout(() => el.classList.remove('ring-2', 'ring-orange-400'), 2000);
      }
    };

    const onEvent = (e: Event) => {
      const secId = (e as CustomEvent<string>).detail;
      if (secId) {
        try {
          sessionStorage.removeItem('alaa_cms_target_section');
        } catch (_) {}
        setTimeout(() => jumpTo(secId), 120);
      }
    };

    window.addEventListener('alaa-cms-scroll-section', onEvent);

    if (!loading) {
      try {
        const pending = sessionStorage.getItem('alaa_cms_target_section');
        if (pending) {
          sessionStorage.removeItem('alaa_cms_target_section');
          setTimeout(() => jumpTo(pending), 180);
        }
      } catch (_) {}
    }

    return () => window.removeEventListener('alaa-cms-scroll-section', onEvent);
  }, [loading]);

  // Helper to call backend translation API
  const translateText = async (text: string, context?: string): Promise<string> => {
    if (!text || !text.trim()) return '';
    try {
      const res = await authFetch('/api/auto-translate-cms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, targetLang: 'tr', context })
      });
      if (res.ok) {
        const data = await res.json();
        return data.translation || text;
      }
    } catch (err) {
      console.warn("Auto-translation failed, keeping current text:", err);
    }
    return text;
  };

  // Helper to translate batch dictionary
  const translateFields = async (fields: Record<string, string>): Promise<Record<string, string>> => {
    try {
      const res = await authFetch('/api/auto-translate-cms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields, targetLang: 'tr' })
      });
      if (res.ok) {
        const data = await res.json();
        return data.translations || fields;
      }
    } catch (err) {
      console.warn("Batch translation error:", err);
    }
    return fields;
  };

  // Save changes to Firestore
  const handleSave = async () => {
    setSaving(true);
    setSaveStatus(null);
    try {
      await saveSiteConfigToFirestore(config);
      window.dispatchEvent(new CustomEvent('alaa-site-config-updated', { detail: config }));
      setSaveStatus({
        type: 'success',
        message: isAr ? '✅ تم حفظ ونشر كافة تعديلات الموقع بنجاح في قاعدة البيانات!' : '✅ Tüm site içerikleri başarıyla kaydedildi ve yayınlandı!'
      });
      setTimeout(() => setSaveStatus(null), 5000);
    } catch (err: any) {
      setSaveStatus({
        type: 'error',
        message: isAr ? `❌ حدث خطأ أثناء الحفظ: ${err?.message || 'خطأ غير معروف'}` : `❌ Kaydetme hatası: ${err?.message || 'Bilinmeyen hata'}`
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetToDefaults = () => {
    if (window.confirm(isAr ? 'هل أنت متأكد من استعادة كافة النصوص والصور الافتراضية للموقع؟' : 'Tüm site içeriklerini fabrika varsayılan ayarlarına döndürmek istediğinize emin misiniz?')) {
      setConfig({ ...DEFAULT_SITE_CONFIG, legalDocs: DEFAULT_LEGAL_DOCS });
    }
  };

  // Direct Image Upload & Replace Handler
  const handleDirectImageReplace = async (file: File, key: string, onUpdateUrl: (url: string) => void) => {
    try {
      setUploadingKey(key);
      const uploadedUrl = await uploadToCloudinary(file, {
        folder: 'alaa_cms_assets',
        filename: `cms_${key}_${Date.now()}`
      });
      if (uploadedUrl) {
        onUpdateUrl(uploadedUrl);
      }
    } catch (err) {
      console.error("Direct image upload failed:", err);
      setSaveStatus({
        type: 'error',
        message: isAr ? 'فشل رفع الصورة للسحابة، يرجى المحاولة مرة أخرى.' : 'Resim yüklenemedi, lütfen tekrar deneyin.'
      });
    } finally {
      setUploadingKey(null);
    }
  };

  const renderImageReplacer = (
    currentUrl: string | undefined,
    imageKey: string,
    label: string,
    onUpdate: (newUrl: string) => void,
    aspectClass: string = 'aspect-video'
  ) => {
    return (
      <ImageReplacer
        currentUrl={currentUrl}
        imageKey={imageKey}
        label={label}
        onUpdate={onUpdate}
        aspectClass={aspectClass}
        isUploading={uploadingKey === imageKey}
        onDirectUpload={(file) => handleDirectImageReplace(file, imageKey, onUpdate)}
        isAr={isAr}
      />
    );
  };

  // Toggle Turkish manual override visibility
  const toggleTurkishView = (sectionKey: string) => {
    setShowTurkishOverrides(prev => ({ ...prev, [sectionKey]: !prev[sectionKey] }));
  };

  // Scroll smoothly to target section
  const scrollToSection = (id: string) => {
    setActiveSectionId(id);
    const element = document.getElementById(`cms-section-${id}`);
    if (element) {
      const topOffset = element.getBoundingClientRect().top + window.pageYOffset - 120;
      window.scrollTo({ top: topOffset, behavior: 'smooth' });
    }
  };

  // Global Auto-Translate All Sections
  const handleTranslateEntireSite = async () => {
    if (!window.confirm(isAr ? 'سيقوم الذكاء الاصطناعي (Gemini) بمراجعة كافة النصوص العربية وتوليد النسخة التركية لجميع الأقسام. هل تود المتابعة؟' : 'Yapay zeka tüm Arapça metinleri Türkçe\'ye otomatik çevirecek. Onaylıyor musunuz?')) {
      return;
    }
    setTranslatingAll(true);
    try {
      // 1. Hero
      const heroTrans = await translateFields({
        topAnnouncement: config.hero?.topAnnouncementAr || '',
        topBadge: config.hero?.topBadgeAr || '',
        tagline: config.hero?.taglineAr || '',
        title: config.hero?.titleAr || '',
        titleGradient: config.hero?.titleGradientAr || '',
        subtitle: config.hero?.subtitleAr || '',
        primaryBtn: config.hero?.primaryButtonTextAr || '',
        secondaryBtn: config.hero?.secondaryButtonTextAr || '',
        stat1Label: config.hero?.stat1LabelAr || '',
        stat2Label: config.hero?.stat2LabelAr || '',
        stat3Label: config.hero?.stat3LabelAr || '',
      });

      // 2. Stats
      const updatedStats = await Promise.all((config.stats?.stats || []).map(async (s) => ({
        ...s,
        labelTr: await translateText(s.labelAr, 'Stats label')
      })));

      // 3. Most requested
      const updatedMostReq = await Promise.all((config.mostRequested?.items || []).map(async (item: SiteMostRequestedItem) => ({
        ...item,
        titleTr: await translateText(item.titleAr, 'Product title'),
        categoryNameTr: await translateText(item.categoryNameAr || '', 'Category name'),
        badgeTr: await translateText(item.badgeAr || '', 'Badge text')
      })));

      // 4. Portfolio
      const updatedPortfolio = await Promise.all((config.portfolio?.items || []).map(async (item: SitePortfolioItemCMS) => ({
        ...item,
        titleTr: await translateText(item.titleAr, 'Portfolio project title'),
        categoryTr: await translateText(item.categoryAr || '', 'Portfolio category'),
        descTr: await translateText(item.descAr || '', 'Portfolio description')
      })));

      // 5. Testimonials
      const updatedTestimonials = await Promise.all((config.testimonials?.items || []).map(async (item: SiteTestimonialItem) => ({
        ...item,
        textTr: await translateText(item.textAr, 'Customer review')
      })));

      // 6. FAQ
      const updatedFaq = await Promise.all((config.faq?.items || []).map(async (item: SiteFAQItem) => ({
        ...item,
        qTr: await translateText(item.qAr, 'FAQ question'),
        aTr: await translateText(item.aAr, 'FAQ answer')
      })));

      // 7. Footer
      const footerAboutTr = await translateText(config.footerSocial?.aboutTextAr || '', 'Company about footer text');

      setConfig(prev => ({
        ...prev,
        hero: {
          ...prev.hero,
          topAnnouncementTr: heroTrans.topAnnouncement || prev.hero?.topAnnouncementTr,
          topBadgeTr: heroTrans.topBadge || prev.hero?.topBadgeTr,
          taglineTr: heroTrans.tagline || prev.hero?.taglineTr,
          titleTr: heroTrans.title || prev.hero?.titleTr,
          titleGradientTr: heroTrans.titleGradient || prev.hero?.titleGradientTr,
          subtitleTr: heroTrans.subtitle || prev.hero?.subtitleTr,
          primaryButtonTextTr: heroTrans.primaryBtn || prev.hero?.primaryButtonTextTr,
          secondaryButtonTextTr: heroTrans.secondaryBtn || prev.hero?.secondaryButtonTextTr,
          stat1LabelTr: heroTrans.stat1Label || prev.hero?.stat1LabelTr,
          stat2LabelTr: heroTrans.stat2Label || prev.hero?.stat2LabelTr,
          stat3LabelTr: heroTrans.stat3Label || prev.hero?.stat3LabelTr,
        },
        stats: {
          ...prev.stats,
          stats: updatedStats
        },
        mostRequested: {
          ...prev.mostRequested,
          items: updatedMostReq
        },
        portfolio: {
          ...prev.portfolio,
          items: updatedPortfolio
        },
        testimonials: {
          ...prev.testimonials,
          items: updatedTestimonials
        },
        faq: {
          ...prev.faq,
          items: updatedFaq
        },
        footerSocial: {
          ...prev.footerSocial,
          aboutTextTr: footerAboutTr
        }
      }));

      setSaveStatus({
        type: 'success',
        message: isAr ? '✨ تم بنجاح توليد الترجمة التركية لجميع أقسام الموقع بالذكاء الاصطناعي!' : '✨ Tüm bölümlerin Türkçe çevirisi başarıyla tamamlandı!'
      });
      setTimeout(() => setSaveStatus(null), 5000);
    } catch (err: any) {
      console.error("Global translation error:", err);
      setSaveStatus({
        type: 'error',
        message: isAr ? 'حدث خطأ أثناء الترجمة الجماعية.' : 'Toplu çeviri sırasında bir hata oluştu.'
      });
    } finally {
      setTranslatingAll(false);
    }
  };

  // Section Header helper
  const renderSectionHeader = (
    number: string, 
    titleAr: string, 
    titleTr: string, 
    descAr: string, 
    icon: string,
    sectionKey: string,
    onTranslateClick?: () => void
  ) => {
    const isTranslating = translatingSection === sectionKey;

    return (
      <div className="bg-slate-900 text-white rounded-2xl p-5 md:p-6 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-slate-800">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center text-lg font-black shrink-0">
            <i className={`fas ${icon}`}></i>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-black text-amber-400 font-mono">{number}</span>
              <h3 className="text-base md:text-lg font-black tracking-tight">
                {isAr ? titleAr : titleTr}
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-0.5 max-w-xl">
              {descAr}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto justify-end flex-wrap">
          {onTranslateClick && (
            <button
              type="button"
              onClick={onTranslateClick}
              disabled={isTranslating}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title={isAr ? 'ترجمة محتوى هذا القسم إلى التركية آلياً بالذكاء الاصطناعي' : 'Bu bölümü yapay zeka ile Türkçe\'ye çevir'}
            >
              {isTranslating ? (
                <>
                  <i className="fas fa-spinner fa-spin"></i>
                  <span>{isAr ? 'جاري الترجمة...' : 'Çevriliyor...'}</span>
                </>
              ) : (
                <>
                  <i className="fas fa-wand-magic-sparkles text-amber-400"></i>
                  <span>{isAr ? 'ترجمة للتركية (Gemini AI)' : 'Türkçe\'ye Çevir'}</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => toggleTurkishView(sectionKey)}
            className={`px-3 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              showTurkishOverrides[sectionKey]
                ? 'bg-amber-500 text-slate-950 font-black'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <i className="fas fa-language"></i>
            <span>{showTurkishOverrides[sectionKey] ? (isAr ? 'إخفاء الحقول التركية' : 'Türkçe Alanları Gizle') : (isAr ? 'معاينة / تعديل التركية' : 'Türkçe Alanları Düzenle')}</span>
          </button>
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="p-16 text-center bg-white rounded-3xl border border-slate-200 shadow-sm animate-pulse space-y-4">
        <div className="w-12 h-12 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
        <h4 className="text-slate-800 text-sm font-black">{isAr ? 'جاري تحميل محرر إدارة المحتوى الشامل (Unified CMS)...' : 'İçerik yönetim sistemi yükleniyor...'}</h4>
        <p className="text-xs text-slate-400">{isAr ? 'يتم جلب نصوص وصور وأقسام الموقع بالكامل من السحابة' : 'Tüm site verileri buluttan alınıyor'}</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 font-sans text-start pb-28">
      {/* 🚀 STICKY CONTROL & JUMP BAR */}
      <div className="sticky top-16 z-30 bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl p-4 shadow-md space-y-3">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <h2 className="text-lg font-black text-slate-900">
                {isAr ? '🎨 محرر محتوى الموقع الشامل (Unified Single-Page CMS)' : '🎨 Tek Sayfa Kapsamlı İçerik Yönetimi'}
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              {isAr 
                ? 'تحرير فوري لكافة الأقسام في نموذج واحد متصل، مع ترجمة تركية ذكية تلقائية واستبدال فوري للصور.' 
                : 'Tüm ana sayfa bölümlerini, yasal sözleşmeleri ve altbilgiyi tek bir uzun sayfada yönetin.'}
            </p>
          </div>

          {/* Primary Action Buttons */}
          <div className="flex items-center gap-2.5 flex-wrap w-full lg:w-auto justify-end">
            <button
              type="button"
              onClick={handleTranslateEntireSite}
              disabled={translatingAll || saving}
              className="px-3.5 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-slate-900 border border-indigo-200 text-xs font-black transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title={isAr ? 'مراجعة وتوليد الترجمة التركية لكافة النصوص دفعة واحدة' : 'Tüm siteyi Türkçe\'ye çevir'}
            >
              {translatingAll ? (
                <>
                  <i className="fas fa-spinner fa-spin text-indigo-600"></i>
                  <span>{isAr ? 'جاري ترجمة الموقع...' : 'Tüm Site Çevriliyor...'}</span>
                </>
              ) : (
                <>
                  <i className="fas fa-wand-magic-sparkles text-indigo-600"></i>
                  <span>{isAr ? '✨ ترجمة كافة الأقسام للتركية (Gemini)' : '✨ Tüm Siteyi Çevir'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleResetToDefaults}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fas fa-undo text-slate-400 text-xs"></i>
              <span>{isAr ? 'استعادة الافتراضي' : 'Varsayılana Dön'}</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition flex items-center gap-2 shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {saving ? (
                <>
                  <i className="fas fa-spinner fa-spin"></i>
                  <span>{isAr ? 'جاري الحفظ والنشر...' : 'Kaydediliyor...'}</span>
                </>
              ) : (
                <>
                  <i className="fas fa-cloud-upload-alt text-sm"></i>
                  <span>{isAr ? '💾 حفظ وتطبيق التعديلات' : '💾 Değişiklikleri Kaydet'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Sticky Table of Contents Quick-Jump Anchors */}
        <div className="border-t border-slate-100 pt-2.5 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 min-w-max text-xs font-bold">
            <span className="text-slate-400 text-[11px] font-black ps-1">{isAr ? 'الانتقال السريع:' : 'Hızlı Geçiş:'}</span>
            {[
              { id: 'hero', label: isAr ? '1. الهيدر والواجهة' : '1. Hero & Başlık', icon: 'fa-tv' },
              { id: 'stats', label: isAr ? '2. الإحصائيات' : '2. İstatistikler', icon: 'fa-chart-line' },
              { id: 'promos', label: isAr ? '3. العروض والبانرات' : '3. Kampanyalar', icon: 'fa-tags' },
              { id: 'partners', label: isAr ? '4. شركاء النجاح' : '4. Ortaklar', icon: 'fa-handshake' },
              { id: 'mostRequested', label: isAr ? '5. الأكثر طلباً' : '5. Çok Satanlar', icon: 'fa-fire' },
              { id: 'portfolio', label: isAr ? '6. معرض الأعمال' : '6. Portföy', icon: 'fa-images' },
              { id: 'journey', label: isAr ? '7. رحلة الطلب' : '7. Süreç', icon: 'fa-route' },
              { id: 'testimonials', label: isAr ? '8. آراء العملاء' : '8. Yorumlar', icon: 'fa-comments' },
              { id: 'faq', label: isAr ? '9. الأسئلة الشائعة' : '9. SSS', icon: 'fa-question-circle' },
              { id: 'legalDocs', label: isAr ? '10. العقود القانونية' : '10. Yasal Belgeler', icon: 'fa-scale-balanced' },
              { id: 'footerSocial', label: isAr ? '11. الفوتر والتواصل' : '11. Altbilgi', icon: 'fa-address-book' },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => scrollToSection(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs transition flex items-center gap-1.5 cursor-pointer ${
                  activeSectionId === tab.id
                    ? 'bg-slate-900 text-amber-400 font-black shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <i className={`fas ${tab.icon} text-[10px]`}></i>
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Save Notification Banner */}
      {saveStatus && (
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 shadow-xs animate-fade-in ${
            saveStatus.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-950'
          }`}
        >
          <div className="flex items-center gap-3">
            <i className={`fas ${saveStatus.type === 'success' ? 'fa-check-circle text-emerald-600' : 'fa-exclamation-triangle text-rose-600'} text-xl`}></i>
            <span className="text-xs font-black">{saveStatus.message}</span>
          </div>
          <button 
            type="button"
            onClick={() => setSaveStatus(null)} 
            className="text-slate-400 hover:text-slate-600 text-xs font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* ========================================================
          SECTION 1: HERO & MAIN HEADER
         ======================================================== */}
      <div id="cms-section-hero" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '01',
          'قسم الهيدر والواجهة الرئيسية (Hero Section)',
          'Hero Başlık ve Ana Vitrin',
          'تحكم في نصوص الإعلان العلوي، العنوان الرئيسي، زر الإجراء الأول، صورة خلفية الهيدر وأرقام بطاقات الثقة.',
          'fa-tv',
          'hero',
          async () => {
            setTranslatingSection('hero');
            const res = await translateFields({
              topAnnouncement: config.hero?.topAnnouncementAr || '',
              tagline: config.hero?.taglineAr || '',
              title: config.hero?.titleAr || '',
              titleGradient: config.hero?.titleGradientAr || '',
              subtitle: config.hero?.subtitleAr || '',
              primaryBtn: config.hero?.primaryButtonTextAr || '',
              secondaryBtn: config.hero?.secondaryButtonTextAr || ''
            });
            setConfig(prev => ({
              ...prev,
              hero: {
                ...prev.hero,
                topAnnouncementTr: res.topAnnouncement || prev.hero?.topAnnouncementTr,
                taglineTr: res.tagline || prev.hero?.taglineTr,
                titleTr: res.title || prev.hero?.titleTr,
                titleGradientTr: res.titleGradient || prev.hero?.titleGradientTr,
                subtitleTr: res.subtitle || prev.hero?.subtitleTr,
                primaryButtonTextTr: res.primaryBtn || prev.hero?.primaryButtonTextTr,
                secondaryButtonTextTr: res.secondaryBtn || prev.hero?.secondaryButtonTextTr
              }
            }));
            setTranslatingSection(null);
          }
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Top Announcement (Smart Automatic Seasonal & Occasions Bar) */}
          <div className="space-y-3 md:col-span-2 bg-orange-50/60 p-4 rounded-2xl border border-orange-200/80">
            {(() => {
              const currentMode = config.hero?.seasonalMode || (config.hero?.seasonalAutoMode === false ? 'manual' : 'auto');
              const autoDetected = SEASONAL_PROMO_CATALOG[detectCurrentSeasonalPromoId()];
              const livePreview = resolveTopAnnouncementBar(config.hero, lang);
              return (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                      <i className="fas fa-calendar-star text-orange-600"></i>
                      <span>{isAr ? 'الشريط البرتقالي العلوي (المواسم والمناسبات التلقائية)' : 'Üst Turuncu Duyuru Şeridi (Otomatik Sezon & Bayram)'}</span>
                    </label>
                    <span className="px-2.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10.5px] font-black">
                      {isAr
                        ? `التاريخ الحالي يطابق: ${autoDetected.badgeAr}`
                        : `Aktif Sezon: ${autoDetected.badgeTr}`}
                    </span>
                  </div>

                  {/* Mode Selector */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[11px] font-bold text-slate-600 block mb-1">
                        {isAr ? 'وضع تشغيل الشريط العلوي:' : 'Çalışma Modu:'}
                      </label>
                      <select
                        value={currentMode}
                        onChange={(e) => {
                          const mode = e.target.value;
                          setConfig(prev => ({
                            ...prev,
                            hero: {
                              ...prev.hero,
                              seasonalMode: mode,
                              seasonalAutoMode: mode !== 'manual',
                            }
                          }));
                        }}
                        className="w-full h-9 px-3 bg-white border border-orange-300 rounded-xl text-xs font-black text-slate-800 cursor-pointer focus:outline-hidden focus:border-orange-500"
                      >
                        <option value="auto">
                          {isAr
                            ? '✨ تلقائي ذكي حسب الموسم والمناسبات (رمضان، الأعياد، رأس السنة، الصيف، الشتاء...)'
                            : '✨ Otomatik (Ramazan, Bayramlar, Yeni Yıl, Yaz/Kış...)'}
                        </option>
                        <optgroup label={isAr ? 'تثبيت مناسبة محددة:' : 'Belirli Bir Özel Gün Sabitle:'}>
                          {SEASONAL_PROMO_LIST.filter(s => s.category === 'occasion').map(s => (
                            <option key={s.id} value={s.id}>
                              {isAr ? `${s.badgeAr} — ${s.labelAr}` : `${s.badgeTr} — ${s.labelTr}`}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label={isAr ? 'تثبيت فصل محدد:' : 'Belirli Bir Mevsim Sabitle:'}>
                          {SEASONAL_PROMO_LIST.filter(s => s.category === 'season').map(s => (
                            <option key={s.id} value={s.id}>
                              {isAr ? `${s.badgeAr} — ${s.labelAr}` : `${s.badgeTr} — ${s.labelTr}`}
                            </option>
                          ))}
                        </optgroup>
                        <option value="manual">
                          {isAr ? '✏️ نص مخصص يدوي (إيقاف التلقائي)' : '✏️ Manuel Özel Metin'}
                        </option>
                      </select>
                    </div>

                    <div className="flex items-end">
                      <p className="text-[11px] text-slate-600 font-medium leading-relaxed bg-white/80 border border-orange-200/70 rounded-xl px-3 py-2 w-full">
                        {isAr
                          ? 'في الوضع التلقائي يتبدل الشريط وحده طوال السنة: استعدادات رمضان، رمضان، عيد الفطر، عيد الأضحى، العودة للمدارس، نوفمبر، رأس السنة، والشتاء والربيع والصيف والخريف.'
                          : 'Otomatik modda şerit yıl boyunca Ramazan, Bayramlar, Okula Dönüş, Kasım, Yeni Yıl ve 4 mevsime göre otomatik güncellenir.'}
                      </p>
                    </div>
                  </div>

                  {/* Live Preview of the Orange Top Bar */}
                  <div className="rounded-xl bg-gradient-to-r from-orange-600 via-amber-600 to-orange-700 text-white px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shadow-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-2 py-0.5 rounded-md bg-amber-300 text-slate-950 text-[10px] font-black shrink-0">
                        {livePreview.badge}
                      </span>
                      <span className="text-[11px] font-bold text-orange-50 truncate">
                        {livePreview.announcement}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-black/20 text-amber-200 text-[10px] font-bold shrink-0">
                      {livePreview.statusPill}
                    </span>
                  </div>

                  {/* Manual text inputs shown when manual mode is selected */}
                  {currentMode === 'manual' && (
                    <div className="space-y-2 pt-2 border-t border-orange-200/70">
                      <label className="text-xs font-bold text-slate-700 block">
                        {isAr ? 'نص الإعلان المخصص (بالعربية)' : 'Özel Duyuru Metni (Arapça)'}
                      </label>
                      <input
                        type="text"
                        value={config.hero?.topAnnouncementAr || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setConfig(prev => ({
                            ...prev,
                            hero: { ...prev.hero, topAnnouncementAr: val }
                          }));
                        }}
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 font-medium text-slate-800"
                        placeholder="مثال: خصم 20% على كافة مطبوعات الشركات هذا الأسبوع..."
                      />

                      {showTurkishOverrides['hero'] && (
                        <div className="pt-2 border-t border-slate-200/60 space-y-1">
                          <label className="text-[11px] font-bold text-slate-500 block">
                            {isAr ? 'الترجمة التركية:' : 'Türkçe Çeviri:'}
                          </label>
                          <input
                            type="text"
                            value={config.hero?.topAnnouncementTr || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setConfig(prev => ({
                                ...prev,
                                hero: { ...prev.hero, topAnnouncementTr: val }
                              }));
                            }}
                            className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 text-slate-700"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </>
              );
            })()}
          </div>

          {/* Tagline */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block">
              {isAr ? 'الشعار الترويجي الصغير (Tagline)' : 'Üst Küçük Başlık (Tagline)'}
            </label>
            <input
              type="text"
              value={config.hero?.taglineAr || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  hero: { ...prev.hero, taglineAr: val }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 font-medium text-slate-800"
              placeholder="مثال: الخيار الأول للطباعة والإعلان في تركيا"
            />
            {showTurkishOverrides['hero'] && (
              <input
                type="text"
                value={config.hero?.taglineTr || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setConfig(prev => ({
                    ...prev,
                    hero: { ...prev.hero, taglineTr: val }
                  }));
                }}
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2 text-slate-600"
                placeholder="Tagline (Türkçe)"
              />
            )}
          </div>

          {/* Hero Main Title */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block">
              {isAr ? 'العنوان الرئيسي (Hero Title)' : 'Ana Başlık (Hero Title)'}
            </label>
            <input
              type="text"
              value={config.hero?.titleAr || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  hero: { ...prev.hero, titleAr: val }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 font-bold text-slate-900"
              placeholder="مثال: نصنع علامتك التجارية بأعلى دقة"
            />
            {showTurkishOverrides['hero'] && (
              <input
                type="text"
                value={config.hero?.titleTr || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setConfig(prev => ({
                    ...prev,
                    hero: { ...prev.hero, titleTr: val }
                  }));
                }}
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2 text-slate-600"
                placeholder="Başlık (Türkçe)"
              />
            )}
          </div>

          {/* Highlight Gradient Word */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block">
              {isAr ? 'الكلمة الملونة البارزة (Highlight Word)' : 'Vurgulanan Renkli Kelime'}
            </label>
            <input
              type="text"
              value={config.hero?.titleGradientAr || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  hero: { ...prev.hero, titleGradientAr: val }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 font-bold text-amber-600"
              placeholder="مثال: واحترافية استثنائية"
            />
            {showTurkishOverrides['hero'] && (
              <input
                type="text"
                value={config.hero?.titleGradientTr || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setConfig(prev => ({
                    ...prev,
                    hero: { ...prev.hero, titleGradientTr: val }
                  }));
                }}
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2 text-slate-600"
                placeholder="Vurgulu Kelime (Türkçe)"
              />
            )}
          </div>

          {/* Primary CTA Button Text */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 block">
              {isAr ? 'نص زر الإجراء الأول (Primary CTA)' : 'Birinci Buton Metni'}
            </label>
            <input
              type="text"
              value={config.hero?.primaryButtonTextAr || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  hero: { ...prev.hero, primaryButtonTextAr: val }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 font-medium text-slate-800"
              placeholder="مثال: تصفح كتالوج المطبوعات"
            />
            {showTurkishOverrides['hero'] && (
              <input
                type="text"
                value={config.hero?.primaryButtonTextTr || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setConfig(prev => ({
                    ...prev,
                    hero: { ...prev.hero, primaryButtonTextTr: val }
                  }));
                }}
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2 text-slate-600"
                placeholder="Buton Metni (Türkçe)"
              />
            )}
          </div>

          {/* Subtitle / Description */}
          <div className="space-y-1.5 md:col-span-2">
            <label className="text-xs font-bold text-slate-700 block">
              {isAr ? 'الوصف الترويجي أسفل العنوان (Hero Subtitle)' : 'Alt Açıklama Metni'}
            </label>
            <textarea
              rows={3}
              value={config.hero?.subtitleAr || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  hero: { ...prev.hero, subtitleAr: val }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 font-medium text-slate-800"
              placeholder="اكتب وصفاً جذاباً يشرح مزايا شركة علاء وسرعة الشحن لكافة الولايات..."
            />
            {showTurkishOverrides['hero'] && (
              <textarea
                rows={2}
                value={config.hero?.subtitleTr || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setConfig(prev => ({
                    ...prev,
                    hero: { ...prev.hero, subtitleTr: val }
                  }));
                }}
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-xl p-2 text-slate-600"
                placeholder="Alt Açıklama (Türkçe)"
              />
            )}
          </div>

          {/* Hero Background Image Direct Replacer */}
          <div className="md:col-span-2">
            {renderImageReplacer(
              config.hero?.bgImageUrl,
              'hero_bg',
              isAr ? 'صورة خلفية الهيدر الرئيسية (Hero Background Image)' : 'Hero Arka Plan Görseli',
              (newUrl) => {
                setConfig(prev => ({
                  ...prev,
                  hero: { ...prev.hero, bgImageUrl: newUrl }
                }));
              },
              'aspect-[21/9]'
            )}
          </div>
        </div>
      </div>

      {/* ========================================================
          SECTION 2: KEY STATS & METRICS
         ======================================================== */}
      <div id="cms-section-stats" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '02',
          'شريط الأرقام والإحصائيات (Key Statistics)',
          'İstatistik ve Başarı Sayıları',
          'إبراز أرقام النجاح (عدد المشاريع، العملاء، سنوات الخبرة، والولايات التي نصل إليها).',
          'fa-chart-line',
          'stats',
          async () => {
            setTranslatingSection('stats');
            const updated = await Promise.all((config.stats?.stats || []).map(async s => ({
              ...s,
              labelTr: await translateText(s.labelAr, 'Stats label')
            })));
            setConfig(prev => ({
              ...prev,
              stats: { ...prev.stats, stats: updated }
            }));
            setTranslatingSection(null);
          }
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-500">
            {isAr
              ? `إجمالي الإحصائيات المسجلة: ${(config.stats?.stats || []).length}`
              : `Toplam İstatistik: ${(config.stats?.stats || []).length}`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const newStat = {
                  id: `stat_${Date.now()}`,
                  number: '+1,000',
                  labelAr: 'إنجاز جديد',
                  labelTr: 'Yeni Başarı',
                  icon: 'fa-award',
                };
                setConfig(prev => ({
                  ...prev,
                  stats: {
                    ...prev.stats,
                    stats: [...(prev.stats?.stats || []), newStat],
                  },
                }));
              }}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <i className="fas fa-plus text-xs"></i>
              <span>{isAr ? 'إضافة إحصائية جديدة' : 'Yeni İstatistik Ekle'}</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <i className="fas fa-save text-xs"></i>
              <span>{isAr ? 'حفظ في Firestore' : 'Firestore\'a Kaydet'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {(config.stats?.stats || []).map((stat, idx) => (
            <div key={stat.id || idx} className="bg-slate-50 border border-slate-200/70 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
                <span className="text-[11px] font-black text-amber-600 font-mono">#{idx + 1}</span>
                <div className="flex items-center gap-2">
                  <i className={`fas ${stat.icon || 'fa-award'} text-slate-400`}></i>
                  <button
                    type="button"
                    onClick={() => {
                      const updated = (config.stats?.stats || []).filter((_, i) => i !== idx);
                      setConfig(prev => ({ ...prev, stats: { ...prev.stats, stats: updated } }));
                    }}
                    className="text-rose-500 hover:text-rose-700 text-xs font-bold cursor-pointer"
                    title={isAr ? 'حذف الإحصائية' : 'Sil'}
                  >
                    <i className="fas fa-trash-alt"></i>
                  </button>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">
                  {isAr ? 'الرقم / النسبة' : 'Sayı / Değer'}
                </label>
                <input
                  type="text"
                  value={stat.number || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    const newStats = [...(config.stats?.stats || [])];
                    newStats[idx] = { ...newStats[idx], number: val };
                    setConfig(prev => ({ ...prev, stats: { ...prev.stats, stats: newStats } }));
                  }}
                  className="w-full text-xs font-black bg-white border border-slate-200 rounded-xl p-2 text-slate-900 font-mono"
                  placeholder="15,000+"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">
                  {isAr ? 'النص بالعربية' : 'Arapça Etiket'}
                </label>
                <input
                  type="text"
                  value={stat.labelAr || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    const newStats = [...(config.stats?.stats || [])];
                    newStats[idx] = { ...newStats[idx], labelAr: val };
                    setConfig(prev => ({ ...prev, stats: { ...prev.stats, stats: newStats } }));
                  }}
                  className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 text-slate-800"
                  placeholder="مشروع منجز بنجاح"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">
                  {isAr ? 'النص بالتركية' : 'Türkçe Etiket'}
                </label>
                <input
                  type="text"
                  value={stat.labelTr || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    const newStats = [...(config.stats?.stats || [])];
                    newStats[idx] = { ...newStats[idx], labelTr: val };
                    setConfig(prev => ({ ...prev, stats: { ...prev.stats, stats: newStats } }));
                  }}
                  className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 text-slate-600"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">
                  {isAr ? 'رمز الأيقونة (FontAwesome)' : 'İkon Kodu'}
                </label>
                <input
                  type="text"
                  value={stat.icon || 'fa-award'}
                  onChange={(e) => {
                    const val = e.target.value;
                    const newStats = [...(config.stats?.stats || [])];
                    newStats[idx] = { ...newStats[idx], icon: val };
                    setConfig(prev => ({ ...prev, stats: { ...prev.stats, stats: newStats } }));
                  }}
                  className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-mono text-slate-600"
                  placeholder="fa-award"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ========================================================
          SECTION 3: PROMOTIONAL BANNERS & SPECIAL OFFERS
         ======================================================== */}
      <div id="cms-section-promos" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '03',
          'البانرات الترويجية والعروض الخاصة (Banners & Offers)',
          'Tanıtım Bannerları ve Kampanyalar',
          'إدارة بانرات العروض الترويجية، البانر الموسمي، وصور العروض مع زر استبدال فوري.',
          'fa-tags',
          'promos'
        )}

        {/* Summer Offer Card */}
        <div className="bg-amber-50/70 border border-amber-200/80 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-amber-200/60 pb-3">
            <h4 className="text-xs font-black text-amber-950 flex items-center gap-2">
              <i className="fas fa-fire text-amber-600"></i>
              <span>{isAr ? 'بانر العرض الموسمي / الخصم الخاص' : 'Mevsimsel Kampanya Bandı'}</span>
            </h4>
            <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={config.promos?.summerOfferActive ?? true}
                onChange={(e) => {
                  setConfig(prev => ({
                    ...prev,
                    promos: { ...prev.promos, summerOfferActive: e.target.checked }
                  }));
                }}
                className="w-4 h-4 text-amber-600 rounded-sm"
              />
              <span>{isAr ? 'تفعيل العرض' : 'Aktif'}</span>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">
                {isAr ? 'عنوان العرض' : 'Kampanya Başlığı'}
              </label>
              <input
                type="text"
                value={config.promos?.summerOfferTitleAr || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setConfig(prev => ({
                    ...prev,
                    promos: { ...prev.promos, summerOfferTitleAr: val }
                  }));
                }}
                className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-bold"
                placeholder="عرض الصيف الحصري"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">
                {isAr ? 'نسبة الخصم / الشارة' : 'İndirim Oranı'}
              </label>
              <input
                type="text"
                value={config.promos?.summerOfferDiscount || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setConfig(prev => ({
                    ...prev,
                    promos: { ...prev.promos, summerOfferDiscount: val }
                  }));
                }}
                className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-black text-rose-600"
                placeholder="خصم 25%"
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-slate-700 block mb-1">
                {isAr ? 'تفاصيل العرض' : 'Kampanya Detayı'}
              </label>
              <input
                type="text"
                value={config.promos?.summerOfferTextAr || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setConfig(prev => ({
                    ...prev,
                    promos: { ...prev.promos, summerOfferTextAr: val }
                  }));
                }}
                className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5"
                placeholder="على كافة أرمات النيون واللوحات المضيئة"
              />
            </div>
          </div>
        </div>

        {/* Promo Slider Banners List */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-black text-slate-800">
              {isAr ? `قائمة بانرات العروض الكبيرة (${(config.promos?.banners || []).length})` : `Büyük Tanıtım Bannerları (${(config.promos?.banners || []).length})`}
            </h4>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const newBanner: SiteBannerItem = {
                    id: `banner_${Date.now()}`,
                    titleAr: 'عرض طباعة جديد',
                    titleTr: 'Yeni Baskı Kampanyası',
                    subtitleAr: 'طباعة فورية وتصميم مخصص بأعلى جودة',
                    subtitleTr: 'En yüksek kalitede hızlı baskı ve özel tasarım',
                    imageUrl: 'https://images.unsplash.com/photo-1606857521015-7f9fcf423740?auto=format&fit=crop&w=800&q=80',
                    buttonTextAr: 'اطلب الآن',
                    buttonTextTr: 'Sipariş Ver',
                    badgeAr: 'عرض خاص',
                    badgeTr: 'Özel Fırsat',
                    isActive: true,
                    theme: 'orange'
                  };
                  setConfig(prev => ({
                    ...prev,
                    promos: {
                      ...prev.promos,
                      banners: [...(prev.promos?.banners || []), newBanner]
                    }
                  }));
                }}
                className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <i className="fas fa-plus text-xs"></i>
                <span>{isAr ? 'إضافة بانر جديد' : 'Yeni Banner Ekle'}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              >
                <i className="fas fa-save text-xs"></i>
                <span>{isAr ? 'حفظ في Firestore' : 'Firestore\'a Kaydet'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {(config.promos?.banners || []).map((banner, bIdx) => (
              <div key={banner.id || bIdx} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                    <span className="text-xs font-black text-slate-800">بانر #{bIdx + 1}</span>
                    <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 ms-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={banner.isActive !== false}
                        onChange={(e) => {
                          const newBanners = [...(config.promos?.banners || [])];
                          newBanners[bIdx] = { ...newBanners[bIdx], isActive: e.target.checked };
                          setConfig(prev => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                        }}
                        className="w-3.5 h-3.5 text-emerald-600 rounded-xs"
                      />
                      <span>{banner.isActive !== false ? (isAr ? 'مفعل' : 'Aktif') : (isAr ? 'معطل' : 'Pasif')}</span>
                    </label>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {bIdx > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const newBanners = [...(config.promos?.banners || [])];
                          [newBanners[bIdx - 1], newBanners[bIdx]] = [newBanners[bIdx], newBanners[bIdx - 1]];
                          setConfig(prev => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                        }}
                        className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center justify-center text-[11px] cursor-pointer"
                        title={isAr ? 'تحريك للأعلى' : 'Yukarı Taşı'}
                      >
                        <i className="fas fa-arrow-up"></i>
                      </button>
                    )}
                    {bIdx < (config.promos?.banners || []).length - 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const newBanners = [...(config.promos?.banners || [])];
                          [newBanners[bIdx + 1], newBanners[bIdx]] = [newBanners[bIdx], newBanners[bIdx + 1]];
                          setConfig(prev => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                        }}
                        className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center justify-center text-[11px] cursor-pointer"
                        title={isAr ? 'تحريك للأسفل' : 'Aşağı Taşı'}
                      >
                        <i className="fas fa-arrow-down"></i>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const updated = (config.promos?.banners || []).filter((_, idx) => idx !== bIdx);
                        setConfig(prev => ({ ...prev, promos: { ...prev.promos, banners: updated } }));
                      }}
                      className="text-rose-600 hover:text-rose-800 text-xs font-bold flex items-center gap-1 cursor-pointer px-2 py-1 rounded-lg bg-rose-50 border border-rose-200"
                    >
                      <i className="fas fa-trash-alt text-xs"></i>
                      <span>{isAr ? 'حذف' : 'Sil'}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-1">
                        {isAr ? 'عنوان البانر (عربي)' : 'Banner Başlığı (Arapça)'}
                      </label>
                      <input
                        type="text"
                        value={banner.titleAr || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          const newBanners = [...(config.promos?.banners || [])];
                          newBanners[bIdx] = { ...newBanners[bIdx], titleAr: val };
                          setConfig(prev => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                        }}
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-1">
                        {isAr ? 'عنوان البانر (تركي)' : 'Banner Başlığı (Türkçe)'}
                      </label>
                      <input
                        type="text"
                        value={banner.titleTr || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          const newBanners = [...(config.promos?.banners || [])];
                          newBanners[bIdx] = { ...newBanners[bIdx], titleTr: val };
                          setConfig(prev => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                        }}
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-1">
                        {isAr ? 'النص الفرعي (عربي)' : 'Alt Açıklama (Arapça)'}
                      </label>
                      <input
                        type="text"
                        value={banner.subtitleAr || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          const newBanners = [...(config.promos?.banners || [])];
                          newBanners[bIdx] = { ...newBanners[bIdx], subtitleAr: val };
                          setConfig(prev => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                        }}
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-1">
                        {isAr ? 'النص الفرعي (تركي)' : 'Alt Açıklama (Türkçe)'}
                      </label>
                      <input
                        type="text"
                        value={banner.subtitleTr || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          const newBanners = [...(config.promos?.banners || [])];
                          newBanners[bIdx] = { ...newBanners[bIdx], subtitleTr: val };
                          setConfig(prev => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                        }}
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-1">
                        {isAr ? 'نص الزر' : 'Buton Metni'}
                      </label>
                      <input
                        type="text"
                        value={banner.buttonTextAr || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          const newBanners = [...(config.promos?.banners || [])];
                          newBanners[bIdx] = { ...newBanners[bIdx], buttonTextAr: val };
                          setConfig(prev => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                        }}
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-slate-500 block mb-1">
                        {isAr ? 'الشارة (Badge)' : 'Rozet Metni'}
                      </label>
                      <input
                        type="text"
                        value={banner.badgeAr || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          const newBanners = [...(config.promos?.banners || [])];
                          newBanners[bIdx] = { ...newBanners[bIdx], badgeAr: val };
                          setConfig(prev => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                        }}
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                      />
                    </div>
                  </div>
                </div>

                {/* Direct Banner Image Replacer */}
                <ImageReplacer
                  currentUrl={banner.imageUrl}
                  imageKey={`banner_${bIdx}`}
                  label={isAr ? 'صورة البانر الترويجي' : 'Banner Görseli'}
                  onUpdate={(newUrl) => {
                    const newBanners = [...(config.promos?.banners || [])];
                    newBanners[bIdx] = { ...newBanners[bIdx], imageUrl: newUrl };
                    setConfig(prev => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                  }}
                  aspectClass="aspect-video"
                  isUploading={uploadingKey === `banner_${bIdx}`}
                  onDirectUpload={(file) => handleDirectImageReplace(file, `banner_${bIdx}`, (newUrl) => {
                    const newBanners = [...(config.promos?.banners || [])];
                    newBanners[bIdx] = { ...newBanners[bIdx], imageUrl: newUrl };
                    setConfig(prev => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                  })}
                  isAr={isAr}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ========================================================
          SECTION 4: PARTNERS & CORPORATE BRANDS
         ======================================================== */}
      <div id="cms-section-partners" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '04',
          'شركاء النجاح والشركات المتعاقدة (Partners & Brands)',
          'İş Ortakları ve Markalar',
          'إدارة شعارات وأسماء الشركات والمطاعم التي نعتز بخدمتها، مع زر استبدال فوري للشعار.',
          'fa-handshake',
          'partners'
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-500">
            {isAr ? `إجمالي الشركاء المسجلين: ${(config.partners || []).length}` : `Toplam Ortak: ${(config.partners || []).length}`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const newPartner: SitePartnerItem = {
                  id: `partner_${Date.now()}`,
                  name: 'شركة جديدة',
                  logoUrl: 'https://images.unsplash.com/photo-1599305445671-ac291c95aaa9?w=200&auto=format&fit=crop&q=80',
                  websiteUrl: 'https://example.com'
                };
                setConfig(prev => ({
                  ...prev,
                  partners: [...(prev.partners || []), newPartner]
                }));
              }}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <i className="fas fa-plus text-xs"></i>
              <span>{isAr ? 'إضافة شريك جديد' : 'Yeni Ortak Ekle'}</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <i className="fas fa-save text-xs"></i>
              <span>{isAr ? 'حفظ في Firestore' : 'Firestore\'a Kaydet'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {(config.partners || []).map((partner: SitePartnerItem, pIdx: number) => (
            <div key={partner.id || pIdx} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
                  <span className="text-[11px] font-black text-slate-700">#{pIdx + 1}</span>
                  <div className="flex items-center gap-1.5">
                    {pIdx > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const newPartners = [...(config.partners || [])];
                          [newPartners[pIdx - 1], newPartners[pIdx]] = [newPartners[pIdx], newPartners[pIdx - 1]];
                          setConfig(prev => ({ ...prev, partners: newPartners }));
                        }}
                        className="w-6 h-6 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center justify-center text-[10px] cursor-pointer"
                        title={isAr ? 'تحريك لليمين' : 'Öne Taşı'}
                      >
                        <i className="fas fa-arrow-up"></i>
                      </button>
                    )}
                    {pIdx < (config.partners || []).length - 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const newPartners = [...(config.partners || [])];
                          [newPartners[pIdx + 1], newPartners[pIdx]] = [newPartners[pIdx], newPartners[pIdx + 1]];
                          setConfig(prev => ({ ...prev, partners: newPartners }));
                        }}
                        className="w-6 h-6 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center justify-center text-[10px] cursor-pointer"
                        title={isAr ? 'تحريك لليسار' : 'Arkaya Taşı'}
                      >
                        <i className="fas fa-arrow-down"></i>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const updated = (config.partners || []).filter((_: any, idx: number) => idx !== pIdx);
                        setConfig(prev => ({ ...prev, partners: updated }));
                      }}
                      className="text-rose-500 hover:text-rose-700 text-xs font-bold cursor-pointer px-1.5 py-0.5 rounded-md bg-rose-50 border border-rose-200"
                      title={isAr ? 'حذف الشريك' : 'Sil'}
                    >
                      <i className="fas fa-trash-alt"></i>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">
                    {isAr ? 'اسم الشركة / الشريك' : 'Firma Adı'}
                  </label>
                  <input
                    type="text"
                    value={partner.name || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      const newPartners = [...(config.partners || [])];
                      newPartners[pIdx] = { ...newPartners[pIdx], name: val };
                      setConfig(prev => ({ ...prev, partners: newPartners }));
                    }}
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-bold"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">
                    {isAr ? 'رابط الموقع أو الصفحة (اختياري)' : 'Web Sitesi URL'}
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    value={partner.websiteUrl || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      const newPartners = [...(config.partners || [])];
                      newPartners[pIdx] = { ...newPartners[pIdx], websiteUrl: val };
                      setConfig(prev => ({ ...prev, partners: newPartners }));
                    }}
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-mono text-slate-600"
                    placeholder="https://example.com"
                  />
                </div>

                {/* Direct Partner Logo Replacer */}
                <ImageReplacer
                  currentUrl={partner.logoUrl}
                  imageKey={`partner_${pIdx}`}
                  label={isAr ? 'شعار الشركة (Logo)' : 'Firma Logosu'}
                  onUpdate={(newUrl) => {
                    const newPartners = [...(config.partners || [])];
                    newPartners[pIdx] = { ...newPartners[pIdx], logoUrl: newUrl };
                    setConfig(prev => ({ ...prev, partners: newPartners }));
                  }}
                  aspectClass="aspect-square max-h-24"
                  isUploading={uploadingKey === `partner_${pIdx}`}
                  onDirectUpload={(file) => handleDirectImageReplace(file, `partner_${pIdx}`, (newUrl) => {
                    const newPartners = [...(config.partners || [])];
                    newPartners[pIdx] = { ...newPartners[pIdx], logoUrl: newUrl };
                    setConfig(prev => ({ ...prev, partners: newPartners }));
                  })}
                  isAr={isAr}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ========================================================
          SECTION 5: FEATURED & MOST REQUESTED ITEMS
         ======================================================== */}
      <div id="cms-section-mostRequested" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '05',
          'الخدمات والمطبوعات الأكثر طلباً (Featured & Most Requested)',
          'En Çok Tercih Edilen Ürünler',
          'اختيار المنتجات الفعلية من الكتالوج لعرضها في قسم الأكثر طلباً بالصفحة الرئيسية.',
          'fa-fire',
          'mostRequested',
          async () => {
            setTranslatingSection('mostRequested');
            const updated = await Promise.all((config.mostRequested?.items || []).map(async (item: SiteMostRequestedItem) => ({
              ...item,
              titleTr: await translateText(item.titleAr, 'Product title'),
              categoryNameTr: await translateText(item.categoryNameAr || '', 'Category name'),
              badgeTr: await translateText(item.badgeAr || '', 'Badge text')
            })));
            setConfig(prev => ({
              ...prev,
              mostRequested: { ...prev.mostRequested, items: updated }
            }));
            setTranslatingSection(null);
          }
        )}

        {/* ========================================================
            WIDGET & RECOMMENDATIONS MASTER CONTROL HUB
           ======================================================== */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 text-white rounded-2xl p-5 border border-slate-800 space-y-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center text-sm font-black">
                <i className="fas fa-sliders-h"></i>
              </div>
              <div>
                <h4 className="text-sm font-black text-white">
                  {isAr ? 'التحكم بالودجات والتوصيات (5 أقسام المتاحة)' : 'Tüm Öneri ve Widgetların Yönetim Paneli'}
                </h4>
                <p className="text-[11px] text-slate-400">
                  {isAr ? 'تخصيص المسميات والوصف العربي والتركي، التفعيل والتعطيل والحد الأقصى للعرض لكل قسم' : 'Tüm öneri bölümlerinin başlıklarını, durumunu ve gösterim limitini özelleştirin.'}
                </p>
              </div>
            </div>
            <span className="text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2.5 py-1 rounded-full">
              {isAr ? '5 أقسام مفعلة' : '5 Bölüm'}
            </span>
          </div>

          {/* 5 Widget Cards */}
          <div className="grid grid-cols-1 gap-3.5">
            {[
              { key: 'mostRequested', defaultTitleAr: 'الأكثر طلباً', defaultTitleTr: 'En Çok Talep Edilenler', icon: 'fa-fire', color: 'text-amber-400' },
              { key: 'similarProducts', defaultTitleAr: 'منتجات مشابهة', defaultTitleTr: 'Benzer Ürünler', icon: 'fa-cubes', color: 'text-blue-400' },
              { key: 'inspiredByInterests', defaultTitleAr: 'قطع من وحي اهتماماتك', defaultTitleTr: 'İlginizi Çekebilecek Seçimler', icon: 'fa-wand-magic-sparkles', color: 'text-indigo-400' },
              { key: 'shoppersAlsoViewed', defaultTitleAr: 'ما شاهده المتسوقون أيضاً', defaultTitleTr: 'Diğer Müşterilerin İnceledikleri', icon: 'fa-eye', color: 'text-emerald-400' },
              { key: 'curatedBundles', defaultTitleAr: 'مجموعات قد تعجبك', defaultTitleTr: 'Sizin İçin Paket ve Setler', icon: 'fa-boxes-stacked', color: 'text-purple-400' }
            ].map((w) => {
              const wConfig = config.recommendationsControl?.[w.key as keyof RecommendationsControlConfig] || {
                id: w.key,
                enabled: true,
                titleAr: w.defaultTitleAr,
                titleTr: w.defaultTitleTr,
                subtitleAr: '',
                subtitleTr: '',
                maxDisplayCount: 6,
                selectionMode: 'auto',
                customSkus: []
              };

              return (
                <div key={w.key} className="bg-slate-800/90 border border-slate-700 rounded-xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-700/60 pb-2">
                    <div className="flex items-center gap-2">
                      <i className={`fas ${w.icon} ${w.color} text-xs`}></i>
                      <span className="text-xs font-black text-white">{wConfig.titleAr || w.defaultTitleAr}</span>
                      <span className="text-[10px] text-slate-400 font-mono">({w.key})</span>
                    </div>

                    <label className="flex items-center gap-2 text-xs font-bold text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={wConfig.enabled ?? true}
                        onChange={(e) => {
                          const val = e.target.checked;
                          setConfig(prev => ({
                            ...prev,
                            recommendationsControl: {
                              ...(prev.recommendationsControl || DEFAULT_SITE_CONFIG.recommendationsControl!),
                              [w.key]: {
                                ...(prev.recommendationsControl?.[w.key as keyof RecommendationsControlConfig] || wConfig),
                                enabled: val
                              }
                            }
                          }));
                        }}
                        className="w-4 h-4 text-amber-500 rounded-sm"
                      />
                      <span className={wConfig.enabled ? 'text-emerald-400 font-black' : 'text-slate-400'}>
                        {wConfig.enabled ? (isAr ? 'مفعل ✓' : 'Aktif ✓') : (isAr ? 'معطل ✕' : 'Pasif ✕')}
                      </span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[10px] font-bold text-slate-400 block mb-1">
                        {isAr ? 'اسم القسم بالعربية' : 'Arapça Başlık'}
                      </label>
                      <input
                        type="text"
                        value={wConfig.titleAr || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setConfig(prev => ({
                            ...prev,
                            recommendationsControl: {
                              ...(prev.recommendationsControl || DEFAULT_SITE_CONFIG.recommendationsControl!),
                              [w.key]: {
                                ...(prev.recommendationsControl?.[w.key as keyof RecommendationsControlConfig] || wConfig),
                                titleAr: val
                              }
                            }
                          }));
                        }}
                        className="w-full text-xs bg-slate-900 border border-slate-700 rounded-lg p-2 font-bold text-amber-300"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-slate-400 block mb-1">
                        {isAr ? 'اسم القسم بالتركية' : 'Türkçe Başlık'}
                      </label>
                      <input
                        type="text"
                        value={wConfig.titleTr || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setConfig(prev => ({
                            ...prev,
                            recommendationsControl: {
                              ...(prev.recommendationsControl || DEFAULT_SITE_CONFIG.recommendationsControl!),
                              [w.key]: {
                                ...(prev.recommendationsControl?.[w.key as keyof RecommendationsControlConfig] || wConfig),
                                titleTr: val
                              }
                            }
                          }));
                        }}
                        className="w-full text-xs bg-slate-900 border border-slate-700 rounded-lg p-2 text-slate-300"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-slate-400 block mb-1">
                        {isAr ? 'الحد الأقصى للمنتجات' : 'Gösterim Limiti'}
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={24}
                        value={wConfig.maxDisplayCount || 6}
                        onChange={(e) => {
                          const val = parseInt(e.target.value) || 6;
                          setConfig(prev => ({
                            ...prev,
                            recommendationsControl: {
                              ...(prev.recommendationsControl || DEFAULT_SITE_CONFIG.recommendationsControl!),
                              [w.key]: {
                                ...(prev.recommendationsControl?.[w.key as keyof RecommendationsControlConfig] || wConfig),
                                maxDisplayCount: val
                              }
                            }
                          }));
                        }}
                        className="w-full text-xs bg-slate-900 border border-slate-700 rounded-lg p-2 font-mono text-amber-400 font-bold"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Product Picker & Custom Card Adder Header Bar */}
        <div className="bg-slate-50 border border-slate-200/90 rounded-2xl p-4 space-y-3">
          <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-black text-slate-800 flex items-center gap-2">
                <i className="fas fa-plus-circle text-amber-500"></i>
                <span>{isAr ? 'إضافة عنصر جديد للأكثر طلباً (من الكتالوج أو بطاقة مخصصة)' : 'Katalogdan veya Özel Kart Ekle'}</span>
              </h4>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isAr
                  ? 'اختر منتجاً من كتالوج متجرك أو أنشئ بطاقة خدمة مخصصة جديدة مع إمكانية تعديل العنوان والسعر والتصنيف والصورة والشارة وحفظها مباشرة في Firestore.'
                  : 'Mağaza kataloğundan ürün seçin veya tüm alanları düzenlenebilir özel bir hizmet kartı oluşturup Firestore\'a kaydedin.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              <select
                id="cms-product-picker-select"
                className="text-xs bg-white border border-slate-300 rounded-xl p-2.5 font-bold text-slate-800 flex-1 sm:w-64 focus:border-amber-500 outline-hidden"
                defaultValue=""
                onChange={(e) => {
                  const selectedId = e.target.value;
                  if (!selectedId) return;
                  const foundProd = storeProducts.find(p => p.id === selectedId);
                  if (foundProd) {
                    const cat = CATEGORIES.find(c => c.id === foundProd.catId);
                    const newItem: SiteMostRequestedItem = {
                      id: foundProd.id,
                      titleAr: foundProd.nameAr,
                      titleTr: foundProd.nameTr,
                      categoryNameAr: cat?.nameAr || foundProd.subCatName || 'منتجات متميزة',
                      categoryNameTr: cat?.nameTr || 'Öne Çıkanlar',
                      imageUrl: foundProd.image,
                      badgeAr: 'الأكثر مبيعاً 🔥',
                      badgeTr: 'Çok Satan 🔥',
                      price: foundProd.price ? `${foundProd.price} ₺` : ''
                    };
                    
                    const existingItems = config.mostRequested?.items || [];
                    if (existingItems.some((i: any) => i.id === foundProd.id)) {
                      setSaveStatus({
                        type: 'error',
                        message: isAr ? 'هذا المنتج مضاف بالفعل لقائمة الأكثر طلباً!' : 'Bu ürün zaten listede var!'
                      });
                      e.target.value = '';
                      return;
                    }

                    setConfig(prev => ({
                      ...prev,
                      mostRequested: {
                        ...prev.mostRequested,
                        items: [...existingItems, newItem]
                      }
                    }));
                    e.target.value = '';
                  }
                }}
              >
                <option value="" disabled>{isAr ? '-- اختر منتجاً من المتجر لإضافته --' : '-- Katalogdan Ürün Seçin --'}</option>
                {storeProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nameAr} ({p.id}) - {p.price ? `${p.price} ₺` : 'حسب الخيارات'}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  const newCard: SiteMostRequestedItem = {
                    id: `mr_${Date.now()}`,
                    titleAr: 'خدمة أو مطبوعة مميزة جديدة',
                    titleTr: 'Yeni Öne Çıkan Hizmet',
                    categoryNameAr: 'كروت ومطبوعات',
                    categoryNameTr: 'Kurumsal Baskı',
                    imageUrl: 'https://images.unsplash.com/photo-1589330694653-dad6d3240a2b?auto=format&fit=crop&w=600&q=80',
                    badgeAr: 'الأكثر مبيعاً 🔥',
                    badgeTr: 'Çok Satan 🔥',
                    price: '350 ₺'
                  };
                  setConfig(prev => ({
                    ...prev,
                    mostRequested: {
                      ...prev.mostRequested,
                      items: [...(prev.mostRequested?.items || []), newCard]
                    }
                  }));
                }}
                className="px-3.5 py-2.5 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0"
              >
                <i className="fas fa-plus text-xs"></i>
                <span>{isAr ? 'إضافة بطاقة مخصصة' : 'Özel Kart Ekle'}</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 shrink-0"
              >
                <i className="fas fa-save text-xs"></i>
                <span>{isAr ? 'حفظ في Firestore' : 'Firestore\'a Kaydet'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Display Current Featured Items List (Full CRUD: Edit all fields, image, reorder, delete) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-slate-700">
              {isAr ? `البطاقات والمنتجات المعروضة حالياً (${(config.mostRequested?.items || []).length}):` : `Görüntülenen Kartlar (${(config.mostRequested?.items || []).length}):`}
            </span>
          </div>

          {(config.mostRequested?.items || []).length === 0 ? (
            <div className="p-8 text-center bg-slate-50 border border-dashed border-slate-300 rounded-2xl space-y-2">
              <i className="fas fa-fire text-2xl text-slate-300"></i>
              <p className="text-xs font-bold text-slate-500">{isAr ? 'لا توجد بطاقات في قسم الأكثر طلباً حالياً.' : 'Henüz öne çıkan ürün seçilmedi.'}</p>
              <p className="text-[11px] text-slate-400">{isAr ? 'استخدم الأزرار أعلاه لإضافة منتج من الكتالوج أو بطاقة مخصصة جديدة.' : 'Yukarıdan ürün veya özel kart ekleyin.'}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(config.mostRequested?.items || []).map((item: SiteMostRequestedItem, mrIdx: number) => {
                const matchedStoreProd = storeProducts.find(p => p.id === item.id);
                return (
                  <div key={item.id || mrIdx} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3 flex flex-col justify-between">
                    <div className="space-y-3">
                      {/* Top Header */}
                      <div className="flex items-center justify-between border-b border-slate-200/70 pb-2.5">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-700 font-mono font-black text-[11px] flex items-center justify-center shrink-0">
                            #{mrIdx + 1}
                          </span>
                          <span className="text-xs font-black text-slate-900 truncate max-w-[200px]" title={item.titleAr}>
                            {item.titleAr}
                          </span>
                          <span className="text-[10px] bg-slate-200 text-slate-600 px-2 py-0.5 rounded-sm font-mono shrink-0">
                            {item.id}
                          </span>
                        </div>

                        {/* Controls: Reorder & Delete */}
                        <div className="flex items-center gap-1.5 shrink-0">
                          {mrIdx > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const newItems = [...(config.mostRequested?.items || [])];
                                const temp = newItems[mrIdx];
                                newItems[mrIdx] = newItems[mrIdx - 1];
                                newItems[mrIdx - 1] = temp;
                                setConfig(prev => ({ ...prev, mostRequested: { ...prev.mostRequested, items: newItems } }));
                              }}
                              className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center justify-center text-xs transition cursor-pointer"
                              title={isAr ? 'تحريك للأعلى' : 'Yukarı Taşın'}
                            >
                              ⬆️
                            </button>
                          )}
                          {mrIdx < (config.mostRequested?.items || []).length - 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const newItems = [...(config.mostRequested?.items || [])];
                                const temp = newItems[mrIdx];
                                newItems[mrIdx] = newItems[mrIdx + 1];
                                newItems[mrIdx + 1] = temp;
                                setConfig(prev => ({ ...prev, mostRequested: { ...prev.mostRequested, items: newItems } }));
                              }}
                              className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center justify-center text-xs transition cursor-pointer"
                              title={isAr ? 'تحريك للأسفل' : 'Aşağı Taşın'}
                            >
                              ⬇️
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const updated = (config.mostRequested?.items || []).filter((_: any, idx: number) => idx !== mrIdx);
                              setConfig(prev => ({ ...prev, mostRequested: { ...prev.mostRequested, items: updated } }));
                            }}
                            className="px-2.5 h-7 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-100 flex items-center justify-center gap-1 text-xs font-bold transition cursor-pointer"
                            title={isAr ? 'حذف من القائمة' : 'Sil'}
                          >
                            <i className="fas fa-trash-alt text-[11px]"></i>
                            <span>{isAr ? 'حذف' : 'Sil'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Full Editable Fields for Title, Price, Category, Badge, and Catalog Link */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-1">
                            {isAr ? 'عنوان الخدمة / المنتج (عربي):' : 'Başlık (Arapça):'}
                          </label>
                          <input
                            type="text"
                            value={item.titleAr || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              const newItems = [...(config.mostRequested?.items || [])];
                              newItems[mrIdx] = { ...newItems[mrIdx], titleAr: val };
                              setConfig(prev => ({ ...prev, mostRequested: { ...prev.mostRequested, items: newItems } }));
                            }}
                            className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-bold"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-1">
                            {isAr ? 'عنوان الخدمة / المنتج (تركي):' : 'Başlık (Türkçe):'}
                          </label>
                          <input
                            type="text"
                            value={item.titleTr || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              const newItems = [...(config.mostRequested?.items || [])];
                              newItems[mrIdx] = { ...newItems[mrIdx], titleTr: val };
                              setConfig(prev => ({ ...prev, mostRequested: { ...prev.mostRequested, items: newItems } }));
                            }}
                            className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-1">
                            {isAr ? 'السعر المعروض:' : 'Fiyat Metni:'}
                          </label>
                          <input
                            type="text"
                            value={item.price || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              const newItems = [...(config.mostRequested?.items || [])];
                              newItems[mrIdx] = { ...newItems[mrIdx], price: val };
                              setConfig(prev => ({ ...prev, mostRequested: { ...prev.mostRequested, items: newItems } }));
                            }}
                            className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-black text-amber-700"
                            placeholder="350 ₺ / 1000 قطعة"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-1">
                            {isAr ? 'اسم القسم / التصنيف (عربي):' : 'Kategori (Arapça):'}
                          </label>
                          <input
                            type="text"
                            value={item.categoryNameAr || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              const newItems = [...(config.mostRequested?.items || [])];
                              newItems[mrIdx] = { ...newItems[mrIdx], categoryNameAr: val };
                              setConfig(prev => ({ ...prev, mostRequested: { ...prev.mostRequested, items: newItems } }));
                            }}
                            className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-1">
                            {isAr ? 'الشارة الترويجية (Badge):' : 'Rozet Metni:'}
                          </label>
                          <input
                            type="text"
                            value={item.badgeAr || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              const newItems = [...(config.mostRequested?.items || [])];
                              newItems[mrIdx] = { ...newItems[mrIdx], badgeAr: val };
                              setConfig(prev => ({ ...prev, mostRequested: { ...prev.mostRequested, items: newItems } }));
                            }}
                            className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-bold"
                            placeholder="الأكثر مبيعاً 🔥"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-slate-500 block mb-1">
                            {isAr ? 'ربط / استبدال بمنتج من الكتالوج:' : 'Katalog Ürünüyle Eşleştir:'}
                          </label>
                          <select
                            value={matchedStoreProd ? item.id : ''}
                            onChange={(e) => {
                              const newProdId = e.target.value;
                              const found = storeProducts.find(p => p.id === newProdId);
                              if (found) {
                                const cat = CATEGORIES.find(c => c.id === found.catId);
                                const newItems = [...(config.mostRequested?.items || [])];
                                newItems[mrIdx] = {
                                  ...newItems[mrIdx],
                                  id: found.id,
                                  titleAr: found.nameAr,
                                  titleTr: found.nameTr,
                                  categoryNameAr: cat?.nameAr || found.subCatName || 'منتجات متميزة',
                                  categoryNameTr: cat?.nameTr || 'Öne Çıkanlar',
                                  imageUrl: found.image,
                                  price: found.price ? `${found.price} ₺` : ''
                                };
                                setConfig(prev => ({ ...prev, mostRequested: { ...prev.mostRequested, items: newItems } }));
                              }
                            }}
                            className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-medium"
                          >
                            <option value="">{isAr ? '-- بطاقة مخصصة حرة --' : '-- Özel Kart --'}</option>
                            {storeProducts.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.nameAr} ({p.id})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Direct Card Image Replacer */}
                      <ImageReplacer
                        currentUrl={getSafeImageSrc(item.imageUrl, matchedStoreProd ? getProductDefaultImage(matchedStoreProd) : undefined)}
                        imageKey={`mr_card_${mrIdx}`}
                        label={isAr ? 'صورة البطاقة (رفع مباشر أو رابط URL)' : 'Kart Görseli'}
                        onUpdate={(newUrl) => {
                          const newItems = [...(config.mostRequested?.items || [])];
                          newItems[mrIdx] = { ...newItems[mrIdx], imageUrl: newUrl };
                          setConfig(prev => ({ ...prev, mostRequested: { ...prev.mostRequested, items: newItems } }));
                        }}
                        aspectClass="aspect-video max-h-36"
                        isUploading={uploadingKey === `mr_card_${mrIdx}`}
                        onDirectUpload={(file) => handleDirectImageReplace(file, `mr_card_${mrIdx}`, (newUrl) => {
                          const newItems = [...(config.mostRequested?.items || [])];
                          newItems[mrIdx] = { ...newItems[mrIdx], imageUrl: newUrl };
                          setConfig(prev => ({ ...prev, mostRequested: { ...prev.mostRequested, items: newItems } }));
                        })}
                        isAr={isAr}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ========================================================
          SECTION 6: PORTFOLIO SHOWCASE (DIRECT FIRESTORE `portfolio` COLLECTION CRUD)
         ======================================================== */}
      <div id="cms-section-portfolio" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '06',
          'معرض الأعمال والمشاريع المنفذة (Portfolio Showcase)',
          'Projelerimiz ve Referanslarımız',
          'جميع مشاريع المعرض الـ 6 المحفوظة في مجموعة (portfolio) داخل Firestore — يمكنك إضافة مشروع جديد، أو تعديل أي مشروع وصورته، أو حذفه نهائياً.',
          'fa-images',
          'portfolio',
          async () => {
            setTranslatingSection('portfolio');
            try {
              const updated = await Promise.all(
                livePortfolioItems.map(async (item) => {
                  const nextItem: PortfolioItem = {
                    ...item,
                    titleTr: await translateText(item.titleAr, 'Portfolio project title'),
                    descTr: await translateText(item.descAr || '', 'Portfolio description'),
                  };
                  await savePortfolioItemToFirestore(nextItem);
                  return nextItem;
                })
              );
              setLivePortfolioItems(updated);
            } finally {
              setTranslatingSection(null);
            }
          }
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-black text-slate-800">
              {isAr
                ? `مشاريع المعرض المنشورة في Firestore (${livePortfolioItems.length} مشاريع)`
                : `Firestore'daki Portföy Projeleri (${livePortfolioItems.length})`}
            </h4>
            <p className="text-[11px] text-slate-500">
              {isAr
                ? 'مرتبطة مباشرة بقاعدة البيانات وبقسم معرض الأعمال في الصفحة الرئيسية وصفحة المعرض الكاملة.'
                : 'Doğrudan Firestore portföy koleksiyonuna ve ana sayfa vitrinine bağlıdır.'}
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              const newPort: PortfolioItem = {
                id: `port-${Date.now()}`,
                titleAr: 'مشروع إعلاني جديد',
                titleTr: 'Yeni Reklam Projesi',
                descAr: 'تصميم وتصنيع وتركيب احترافي تم تنفيذه بأعلى معايير الجودة في ورشتنا.',
                descTr: 'Atölyemizde en yüksek kalite standartlarında üretilen profesyonel reklam projesi.',
                imageUrl: '/assets/portfolio/portfolio-led-signage.png',
                category: 'signage',
                tags: ['لوحات مضيئة', 'حروف بارزة'],
                featured: true,
                clientName: 'عميل مميز',
                createdAt: new Date().toISOString().split('T')[0],
              };
              setLivePortfolioItems(prev => [newPort, ...prev]);
              setSavingPortfolioId(newPort.id);
              try {
                await savePortfolioItemToFirestore(newPort);
                setSaveStatus({
                  type: 'success',
                  message: isAr ? '✅ تمت إضافة المشروع الجديد وحفظه في Firestore!' : '✅ Yeni proje Firestore\'a eklendi!'
                });
              } finally {
                setSavingPortfolioId(null);
              }
            }}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <i className="fas fa-plus text-xs"></i>
            <span>{isAr ? 'إضافة مشروع جديد للمعرض' : 'Yeni Proje Ekle'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {livePortfolioItems.map((port: PortfolioItem, pIdx: number) => (
            <div key={port.id || pIdx} className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 pb-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-black text-slate-800 truncate">#{pIdx + 1} {port.titleAr}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      const updatedItem = { ...port, featured: !port.featured };
                      setLivePortfolioItems(prev => prev.map((it, idx) => (idx === pIdx ? updatedItem : it)));
                      await savePortfolioItemToFirestore(updatedItem);
                    }}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-black cursor-pointer transition ${
                      port.featured
                        ? 'bg-amber-100 text-amber-800 border border-amber-300'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    <i className="fas fa-star me-1 text-[9px]"></i>
                    {port.featured ? (isAr ? 'مميز في الرئيسية' : 'Ana Sayfada') : (isAr ? 'عادي' : 'Normal')}
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={savingPortfolioId === port.id}
                    onClick={async () => {
                      setSavingPortfolioId(port.id);
                      try {
                        await savePortfolioItemToFirestore(port);
                        setSaveStatus({
                          type: 'success',
                          message: isAr ? `✅ تم حفظ تعديلات المشروع "${port.titleAr}" في Firestore!` : '✅ Proje kaydedildi!'
                        });
                      } finally {
                        setSavingPortfolioId(null);
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50 flex items-center gap-1"
                  >
                    <i className="fas fa-save text-[10px]"></i>
                    <span>
                      {savingPortfolioId === port.id
                        ? (isAr ? 'جارٍ الحفظ...' : 'Kaydediliyor...')
                        : (isAr ? 'حفظ المشروع' : 'Kaydet')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deletePortfolioItemFromFirestore(port.id);
                      setLivePortfolioItems(prev => prev.filter(it => it.id !== port.id));
                      setSaveStatus({
                        type: 'success',
                        message: isAr ? '🗑️ تم حذف المشروع نهائياً من قاعدة البيانات.' : '🗑️ Proje silindi.'
                      });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[11px] font-bold cursor-pointer flex items-center gap-1"
                    title={isAr ? 'حذف المشروع نهائياً من Firestore' : 'Projeyi Sil'}
                  >
                    <i className="fas fa-trash-alt text-[10px]"></i>
                    <span>{isAr ? 'حذف' : 'Sil'}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                {/* 🤖 AI Quick Writer for this Portfolio Card */}
                {(() => {
                  const aiKey = port.id || `port_${pIdx}`;
                  const isBusy = generatingPortfolioAiKey === aiKey;
                  return (
                    <div className="bg-orange-50/70 border border-orange-200/90 rounded-xl p-3 space-y-2">
                      <label className="text-[11px] font-black text-orange-800 flex items-center gap-1.5">
                        <i className="fas fa-wand-magic-sparkles text-orange-600"></i>
                        <span>{isAr ? 'اكتب شو عامل بهذا المشروع والذكاء بيجهّزلك الوصف ويحفظه:' : 'Ne yaptığınızı yazın, yapay zeka açıklamayı hazırlasın:'}</span>
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={portfolioAiBriefs[aiKey] || ''}
                          onChange={(e) => setPortfolioAiBriefs(prev => ({ ...prev, [aiKey]: e.target.value }))}
                          placeholder={isAr ? 'مثال: أرمة كروم ذهبي مضيئة لمطعم في مرسين...' : 'Örn: Işıklı altın krom kutu harf tabela...'}
                          className="flex-1 text-xs bg-white border border-orange-200 rounded-lg px-2.5 py-2 text-slate-800 placeholder-slate-400 focus:outline-hidden focus:border-orange-500"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleGenerateCmsPortfolioAI(pIdx, port)}
                          className="px-3 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-black flex items-center justify-center gap-1.5 shrink-0 transition disabled:opacity-60 cursor-pointer"
                        >
                          <i className={`fas ${isBusy ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`}></i>
                          <span>{isBusy ? (isAr ? 'جاري الصياغة...' : 'Yazılıyor...') : (isAr ? 'تجهيز بالذكاء' : 'AI Hazırla')}</span>
                        </button>
                      </div>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      {isAr ? 'عنوان المشروع (عربي)' : 'Proje Başlığı (Arapça)'}
                    </label>
                    <input
                      type="text"
                      value={port.titleAr || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLivePortfolioItems(prev => prev.map((it, idx) => (idx === pIdx ? { ...it, titleAr: val } : it)));
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-bold"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      {isAr ? 'عنوان المشروع (تركي)' : 'Proje Başlığı (Türkçe)'}
                    </label>
                    <input
                      type="text"
                      value={port.titleTr || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLivePortfolioItems(prev => prev.map((it, idx) => (idx === pIdx ? { ...it, titleTr: val } : it)));
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      {isAr ? 'التصنيف' : 'Kategori'}
                    </label>
                    <select
                      value={port.category || 'signage'}
                      onChange={(e) => {
                        const val = e.target.value as PortfolioItem['category'];
                        setLivePortfolioItems(prev => prev.map((it, idx) => (idx === pIdx ? { ...it, category: val } : it)));
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-bold"
                    >
                      <option value="signage">{isAr ? 'اللوحات والأرمات وتكسية الواجهات' : 'Tabela & Cephe'}</option>
                      <option value="printing">{isAr ? 'المطبوعات الورقية والهوية البصرية' : 'Kurumsal Baskı'}</option>
                      <option value="packaging">{isAr ? 'العلب والأكياس والتغليف الفاخر' : 'Ambalaj & Kutu'}</option>
                      <option value="vehicles">{isAr ? 'تغليف المركبات والأساطيل' : 'Araç Giydirme'}</option>
                      <option value="exhibitions">{isAr ? 'تجهيز المعارض والستاندات' : 'Fuar & Stand'}</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      {isAr ? 'اسم العميل / الجهة' : 'Müşteri / Kurum'}
                    </label>
                    <input
                      type="text"
                      value={port.clientName || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLivePortfolioItems(prev => prev.map((it, idx) => (idx === pIdx ? { ...it, clientName: val } : it)));
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      {isAr ? 'وصف المشروع (عربي)' : 'Açıklama (Arapça)'}
                    </label>
                    <textarea
                      rows={2}
                      value={port.descAr || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLivePortfolioItems(prev => prev.map((it, idx) => (idx === pIdx ? { ...it, descAr: val } : it)));
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      {isAr ? 'وصف المشروع (تركي)' : 'Açıklama (Türkçe)'}
                    </label>
                    <textarea
                      rows={2}
                      value={port.descTr || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLivePortfolioItems(prev => prev.map((it, idx) => (idx === pIdx ? { ...it, descTr: val } : it)));
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                    />
                  </div>
                </div>
              </div>

              {/* Direct Portfolio Image Replacer */}
              <ImageReplacer
                currentUrl={port.imageUrl}
                imageKey={`port_${pIdx}`}
                label={isAr ? 'صورة المشروع المنفذ' : 'Proje Görseli'}
                onUpdate={(newUrl) => {
                  setLivePortfolioItems(prev => prev.map((it, idx) => (idx === pIdx ? { ...it, imageUrl: newUrl } : it)));
                }}
                aspectClass="aspect-video"
                isUploading={uploadingKey === `port_${pIdx}`}
                onDirectUpload={(file) => {
                  const aiKey = port.id || `port_${pIdx}`;
                  compressCmsImageForAI(file)
                    .then((img) => setPortfolioAiImages(prev => ({ ...prev, [aiKey]: img })))
                    .catch(() => {});
                  handleDirectImageReplace(file, `port_${pIdx}`, async (newUrl) => {
                    const updatedItem = { ...port, imageUrl: newUrl };
                    setLivePortfolioItems(prev => prev.map((it, idx) => (idx === pIdx ? updatedItem : it)));
                    await savePortfolioItemToFirestore(updatedItem);
                  });
                }}
                isAr={isAr}
              />
            </div>
          ))}
        </div>
      </div>

      {/* ========================================================
          SECTION 7: CUSTOMER JOURNEY & WORKFLOW
         ======================================================== */}
      <div id="cms-section-journey" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '07',
          'رحلة منتجك وخطوات التنفيذ (Customer Journey Steps)',
          'Sipariş Süreç Adımları',
          'مراحل تنفيذ الطلب (1. التصميم، 2. الطباعة والإنتاج، 3. التغليف والتسليم) مع إمكانية إضافة أو تعديل أو حذف أي خطوة.',
          'fa-route',
          'journey'
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-500">
            {isAr ? `عدد خطوات رحلة الطلب: ${(config.journey?.steps || []).length}` : `Toplam Adım: ${(config.journey?.steps || []).length}`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const nextStepNum = (config.journey?.steps || []).length + 1;
                const newStep: SiteJourneyStep = {
                  id: `step_${Date.now()}`,
                  stepNumber: `0${nextStepNum}`,
                  titleAr: 'خطوة تنفيذ جديدة',
                  titleTr: 'Yeni Süreç Adımı',
                  descAr: 'وصف تفصيلي لما يتم إنجازه في هذه المرحلة لضمان أعلى جودة.',
                  descTr: 'Bu aşamada yapılan işlemlerin detaylı açıklaması.',
                  icon: 'fa-check-circle'
                };
                setConfig(prev => ({
                  ...prev,
                  journey: {
                    ...prev.journey,
                    steps: [...(prev.journey?.steps || []), newStep]
                  }
                }));
              }}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <i className="fas fa-plus text-xs"></i>
              <span>{isAr ? 'إضافة خطوة جديدة' : 'Yeni Adım Ekle'}</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <i className="fas fa-save text-xs"></i>
              <span>{isAr ? 'حفظ في Firestore' : 'Firestore\'a Kaydet'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(config.journey?.steps || []).map((step: SiteJourneyStep, sIdx: number) => (
            <div key={step.id || sIdx} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-amber-500 text-slate-950 font-black text-xs flex items-center justify-center">
                    0{sIdx + 1}
                  </span>
                  <i className={`fas ${step.icon || 'fa-check'} text-slate-500 text-sm`}></i>
                </div>
                <div className="flex items-center gap-1.5">
                  {sIdx > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const newSteps = [...(config.journey?.steps || [])];
                        [newSteps[sIdx - 1], newSteps[sIdx]] = [newSteps[sIdx], newSteps[sIdx - 1]];
                        setConfig(prev => ({ ...prev, journey: { ...prev.journey, steps: newSteps } }));
                      }}
                      className="w-6 h-6 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center justify-center text-[10px] cursor-pointer"
                    >
                      <i className="fas fa-arrow-up"></i>
                    </button>
                  )}
                  {sIdx < (config.journey?.steps || []).length - 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const newSteps = [...(config.journey?.steps || [])];
                        [newSteps[sIdx + 1], newSteps[sIdx]] = [newSteps[sIdx], newSteps[sIdx + 1]];
                        setConfig(prev => ({ ...prev, journey: { ...prev.journey, steps: newSteps } }));
                      }}
                      className="w-6 h-6 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center justify-center text-[10px] cursor-pointer"
                    >
                      <i className="fas fa-arrow-down"></i>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const updated = (config.journey?.steps || []).filter((_, i) => i !== sIdx);
                      setConfig(prev => ({ ...prev, journey: { ...prev.journey, steps: updated } }));
                    }}
                    className="text-rose-500 hover:text-rose-700 text-xs font-bold cursor-pointer px-1.5 py-0.5 rounded-md bg-rose-50 border border-rose-200"
                    title={isAr ? 'حذف الخطوة' : 'Sil'}
                  >
                    <i className="fas fa-trash-alt"></i>
                  </button>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">
                  {isAr ? 'عنوان الخطوة (عربي)' : 'Adım Başlığı (Arapça)'}
                </label>
                <input
                  type="text"
                  value={step.titleAr || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    const newSteps = [...(config.journey?.steps || [])];
                    newSteps[sIdx] = { ...newSteps[sIdx], titleAr: val };
                    setConfig(prev => ({ ...prev, journey: { ...prev.journey, steps: newSteps } }));
                  }}
                  className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-bold"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">
                  {isAr ? 'عنوان الخطوة (تركي)' : 'Adım Başlığı (Türkçe)'}
                </label>
                <input
                  type="text"
                  value={step.titleTr || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    const newSteps = [...(config.journey?.steps || [])];
                    newSteps[sIdx] = { ...newSteps[sIdx], titleTr: val };
                    setConfig(prev => ({ ...prev, journey: { ...prev.journey, steps: newSteps } }));
                  }}
                  className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">
                  {isAr ? 'الشرح والتفاصيل (عربي)' : 'Açıklama (Arapça)'}
                </label>
                <textarea
                  rows={2}
                  value={step.descAr || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    const newSteps = [...(config.journey?.steps || [])];
                    newSteps[sIdx] = { ...newSteps[sIdx], descAr: val };
                    setConfig(prev => ({ ...prev, journey: { ...prev.journey, steps: newSteps } }));
                  }}
                  className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">
                  {isAr ? 'الشرح والتفاصيل (تركي)' : 'Açıklama (Türkçe)'}
                </label>
                <textarea
                  rows={2}
                  value={step.descTr || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    const newSteps = [...(config.journey?.steps || [])];
                    newSteps[sIdx] = { ...newSteps[sIdx], descTr: val };
                    setConfig(prev => ({ ...prev, journey: { ...prev.journey, steps: newSteps } }));
                  }}
                  className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ========================================================
          SECTION 8: CUSTOMER TESTIMONIALS & REVIEWS (UNIFIED FIRESTORE `productReviews` CRUD)
         ======================================================== */}
      <div id="cms-section-testimonials" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '08',
          'آراء العملاء والتقييمات الحقيقية (Customer Reviews)',
          'Müşteri Yorumları ve Değerlendirmeler',
          'إدارة شاملة وموحدة لكافة التقييمات المحفوظة في مجموعة (productReviews) داخل Firestore — إضافة، تعديل، وحذف فوري.',
          'fa-comments',
          'testimonials'
        )}

        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-black text-slate-800">
                {isAr
                  ? `التقييمات المنشورة في قاعدة بيانات Firestore (${liveStoreReviews.length} تقييم)`
                  : `Firestore Veritabanındaki Yayınlanmış Yorumlar (${liveStoreReviews.length})`}
              </h4>
              <p className="text-[11px] text-slate-500">
                {isAr
                  ? 'جميع التقييمات وتجارب الشركاء المعروضة في الصفحة الرئيسية وصفحات المنتجات محفوظة هنا — يمكنك تعديل أي حقل وحفظه أو حذف التقييم نهائياً.'
                  : 'Ana sayfada ve ürünlerde gösterilen tüm yorumları buradan ekleyebilir, düzenleyebilir veya kalıcı olarak silebilirsiniz.'}
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const newRev: StoredProductReview = {
                  id: `rev_${Date.now()}`,
                  productId: 'STORE_GENERAL',
                  userId: 'admin_added',
                  name: isAr ? 'عميل جديد' : 'Yeni Müşteri',
                  role: isAr ? 'شركة / متجر' : 'Şirket / Mağaza',
                  serviceName: isAr ? 'مطبوعات ولوحات إعلانية' : 'Tabela & Kurumsal Baskı',
                  city: isAr ? 'مرسين' : 'Mersin',
                  rating: 5,
                  comment: isAr
                    ? 'جودة ممتازة والتزام تام بالمواعيد، شكراً لفريق علاء ريكلام.'
                    : 'Mükemmel kalite ve zamanında teslimat, teşekkürler.',
                  date: new Date().toISOString().split('T')[0],
                };
                setSavingReviewId(newRev.id);
                try {
                  await saveStoreReviewByAdmin(newRev);
                  setSaveStatus({
                    type: 'success',
                    message: isAr ? '✅ تمت إضافة التقييم الجديد وحفظه في Firestore!' : '✅ Yeni yorum Firestore\'a kaydedildi!'
                  });
                } finally {
                  setSavingReviewId(null);
                }
              }}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <i className="fas fa-plus text-xs"></i>
              <span>{isAr ? 'إضافة تقييم جديد في Firestore' : 'Yeni Yorum Ekle'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {liveStoreReviews.map((rev) => (
              <div key={rev.id} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5 shadow-2xs">
                <div className="flex items-center justify-between border-b border-slate-200/70 pb-2">
                  <div className="flex items-center gap-1 text-amber-500 text-xs">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => {
                          setLiveStoreReviews((prev) =>
                            prev.map((r) => (r.id === rev.id ? { ...r, rating: star } : r))
                          );
                        }}
                        className="cursor-pointer"
                      >
                        <i className={`${(rev.rating || 5) >= star ? 'fas' : 'far'} fa-star`}></i>
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={savingReviewId === rev.id}
                      onClick={async () => {
                        setSavingReviewId(rev.id);
                        try {
                          await saveStoreReviewByAdmin(rev);
                          setSaveStatus({
                            type: 'success',
                            message: isAr ? `✅ تم حفظ تعديل تقييم "${rev.name}" في Firestore!` : '✅ Yorum güncellendi!'
                          });
                        } finally {
                          setSavingReviewId(null);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50 flex items-center gap-1"
                    >
                      <i className="fas fa-save text-[10px]"></i>
                      <span>
                        {savingReviewId === rev.id
                          ? (isAr ? 'جارٍ الحفظ...' : 'Kaydediliyor...')
                          : (isAr ? 'حفظ التعديل' : 'Kaydet')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteProductReviewFromFirestore(rev.id);
                        setLiveStoreReviews((prev) => prev.filter((r) => r.id !== rev.id));
                        setSaveStatus({
                          type: 'success',
                          message: isAr ? '🗑️ تم حذف التقييم نهائياً من Firestore.' : '🗑️ Yorum silindi.'
                        });
                      }}
                      className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[11px] font-bold cursor-pointer flex items-center gap-1"
                      title={isAr ? 'حذف التقييم نهائياً' : 'Yorumu Sil'}
                    >
                      <i className="fas fa-trash-alt text-[10px]"></i>
                      <span>{isAr ? 'حذف' : 'Sil'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                      {isAr ? 'اسم العميل / الشركة' : 'İsim'}
                    </label>
                    <input
                      type="text"
                      value={rev.name || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLiveStoreReviews((prev) =>
                          prev.map((r) => (r.id === rev.id ? { ...r, name: val } : r))
                        );
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg p-1.5 font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                      {isAr ? 'الصفة / النشاط' : 'Unvan'}
                    </label>
                    <input
                      type="text"
                      value={rev.role || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLiveStoreReviews((prev) =>
                          prev.map((r) => (r.id === rev.id ? { ...r, role: val } : r))
                        );
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg p-1.5"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-1">
                    <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                      {isAr ? 'الخدمة المنفذة' : 'Hizmet'}
                    </label>
                    <input
                      type="text"
                      value={rev.serviceName || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLiveStoreReviews((prev) =>
                          prev.map((r) => (r.id === rev.id ? { ...r, serviceName: val } : r))
                        );
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg p-1.5"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                      {isAr ? 'المدينة' : 'Şehir'}
                    </label>
                    <input
                      type="text"
                      value={rev.city || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLiveStoreReviews((prev) =>
                          prev.map((r) => (r.id === rev.id ? { ...r, city: val } : r))
                        );
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg p-1.5"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                      {isAr ? 'التاريخ' : 'Tarih'}
                    </label>
                    <input
                      type="date"
                      value={rev.date || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLiveStoreReviews((prev) =>
                          prev.map((r) => (r.id === rev.id ? { ...r, date: val } : r))
                        );
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-lg p-1.5 font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                    {isAr ? 'نص التقييم' : 'Yorum'}
                  </label>
                  <textarea
                    rows={3}
                    value={rev.comment || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLiveStoreReviews((prev) =>
                        prev.map((r) => (r.id === rev.id ? { ...r, comment: val } : r))
                      );
                    }}
                    className="w-full text-xs bg-white border border-slate-200 rounded-lg p-2"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ========================================================
          SECTION 9: FREQUENTLY ASKED QUESTIONS (FAQ)
         ======================================================== */}
      <div id="cms-section-faq" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '09',
          'الأسئلة الشائعة والأجوبة الفنية (FAQ Section)',
          'Sıkça Sorulan Sorular (SSS)',
          'إدارة الأسئلة والأجوبة حول دقة الملفات، شروط الشحن، وخيارات الدفع.',
          'fa-question-circle',
          'faq',
          async () => {
            setTranslatingSection('faq');
            const updated = await Promise.all((config.faq?.items || []).map(async (item: SiteFAQItem) => ({
              ...item,
              qTr: await translateText(item.qAr, 'FAQ question'),
              aTr: await translateText(item.aAr, 'FAQ answer')
            })));
            setConfig(prev => ({
              ...prev,
              faq: { ...prev.faq, items: updated }
            }));
            setTranslatingSection(null);
          }
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-xs font-black text-slate-800">
              {isAr
                ? `قائمة الأسئلة الشائعة (${(config.faq?.items || []).length} سؤال)`
                : `SSS Soru ve Cevap Listesi (${(config.faq?.items || []).length} Soru)`}
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {isAr
                ? 'يمكنك تعديل الأسئلة وإضافتها وترتيبها من هنا، أو توجيه أمر مباشر لموظفي الشركة الذكية (أحمد - المحتوى، سارة - خدمة العملاء، رامي - المدير العام) لتحديثها تلقائياً.'
                : 'Soruları buradan düzenleyip sıralayabilir veya AI Şirket çalışanlarına doğrudan komut vererek güncelleyebilirsiniz.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setConfig(prev => ({
                  ...prev,
                  faq: {
                    ...prev.faq,
                    items: DEFAULT_PRODUCT_FAQS.map((item) => ({ ...item })),
                  }
                }));
              }}
              className="px-3.5 py-2 bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <i className="fas fa-magic text-xs"></i>
              <span>
                {isAr
                  ? `تعبئة باقة أسئلة منتجاتنا (${DEFAULT_PRODUCT_FAQS.length} سؤال)`
                  : `Ürünlerimize Özel Hazır Paket (${DEFAULT_PRODUCT_FAQS.length} Soru)`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                const newFaq: SiteFAQItem = {
                  id: `faq_${Date.now()}`,
                  qAr: 'سؤال شائع جديد؟',
                  qTr: 'Yeni Soru?',
                  aAr: 'إجابة تفصيلية وواضحة للعميل.',
                  aTr: 'Müşteri için detaylı ve net cevap.'
                };
                setConfig(prev => ({
                  ...prev,
                  faq: {
                    ...prev.faq,
                    items: [...(prev.faq?.items || []), newFaq]
                  }
                }));
              }}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <i className="fas fa-plus text-xs"></i>
              <span>{isAr ? 'إضافة سؤال جديد' : 'Yeni Soru Ekle'}</span>
            </button>
          </div>
        </div>

        <div className="space-y-4">
          {(config.faq?.items || []).map((faqItem: SiteFAQItem, fIdx: number) => (
            <div key={faqItem.id || fIdx} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
                <span className="text-xs font-black text-slate-800">
                  {isAr ? `سؤال #${fIdx + 1}` : `Soru #${fIdx + 1}`}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={fIdx === 0}
                    onClick={() => {
                      const items = [...(config.faq?.items || [])];
                      if (fIdx <= 0) return;
                      [items[fIdx - 1], items[fIdx]] = [items[fIdx], items[fIdx - 1]];
                      setConfig(prev => ({ ...prev, faq: { ...prev.faq, items } }));
                    }}
                    title={isAr ? 'تحريك للأعلى' : 'Yukarı Taşı'}
                    className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:border-slate-400 disabled:opacity-40 text-slate-600 flex items-center justify-center text-[11px] cursor-pointer"
                  >
                    <i className="fas fa-arrow-up"></i>
                  </button>
                  <button
                    type="button"
                    disabled={fIdx === (config.faq?.items || []).length - 1}
                    onClick={() => {
                      const items = [...(config.faq?.items || [])];
                      if (fIdx >= items.length - 1) return;
                      [items[fIdx + 1], items[fIdx]] = [items[fIdx], items[fIdx + 1]];
                      setConfig(prev => ({ ...prev, faq: { ...prev.faq, items } }));
                    }}
                    title={isAr ? 'تحريك للأسفل' : 'Aşağı Taşı'}
                    className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:border-slate-400 disabled:opacity-40 text-slate-600 flex items-center justify-center text-[11px] cursor-pointer"
                  >
                    <i className="fas fa-arrow-down"></i>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const updated = (config.faq?.items || []).filter((_: any, idx: number) => idx !== fIdx);
                      setConfig(prev => ({ ...prev, faq: { ...prev.faq, items: updated } }));
                    }}
                    title={isAr ? 'حذف السؤال' : 'Soruyu Sil'}
                    className="w-7 h-7 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-rose-500 hover:text-rose-700 flex items-center justify-center text-xs cursor-pointer"
                  >
                    <i className="fas fa-trash-alt"></i>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      {isAr ? 'نص السؤال (بالعربية)' : 'Soru (Arapça)'}
                    </label>
                    <input
                      type="text"
                      value={faqItem.qAr || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        const newFaqs = [...(config.faq?.items || [])];
                        newFaqs[fIdx] = { ...newFaqs[fIdx], qAr: val };
                        setConfig(prev => ({ ...prev, faq: { ...prev.faq, items: newFaqs } }));
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-bold"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      {isAr ? 'نص الإجابة (بالعربية)' : 'Cevap (Arapça)'}
                    </label>
                    <textarea
                      rows={3}
                      value={faqItem.aAr || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        const newFaqs = [...(config.faq?.items || [])];
                        newFaqs[fIdx] = { ...newFaqs[fIdx], aAr: val };
                        setConfig(prev => ({ ...prev, faq: { ...prev.faq, items: newFaqs } }));
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 leading-relaxed"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      {isAr ? 'نص السؤال (بالتركية)' : 'Soru (Türkçe)'}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={faqItem.qTr || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        const newFaqs = [...(config.faq?.items || [])];
                        newFaqs[fIdx] = { ...newFaqs[fIdx], qTr: val };
                        setConfig(prev => ({ ...prev, faq: { ...prev.faq, items: newFaqs } }));
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-bold text-left"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      {isAr ? 'نص الإجابة (بالتركية)' : 'Cevap (Türkçe)'}
                    </label>
                    <textarea
                      rows={3}
                      dir="ltr"
                      value={faqItem.aTr || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        const newFaqs = [...(config.faq?.items || [])];
                        newFaqs[fIdx] = { ...newFaqs[fIdx], aTr: val };
                        setConfig(prev => ({ ...prev, faq: { ...prev.faq, items: newFaqs } }));
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 leading-relaxed text-left"
                    />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ========================================================
          SECTION 10: LEGAL CONTRACTS & POLICIES
         ======================================================== */}
      <div id="cms-section-legalDocs" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '10',
          'العقود والسياسات القانونية الرسمية (Legal Contracts & Policies)',
          'Yasal Sözleşmeler ve Politikalar',
          'إدارة بنود سياسة الخصوصية، عقد البيع عن بعد، شروط الاستخدام، والإرجاع المتوافقة مع القوانين التركية.',
          'fa-scale-balanced',
          'legalDocs'
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Privacy Policy */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
            <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
              <i className="fas fa-user-shield text-amber-500"></i>
              <span>{isAr ? '1. سياسة الخصوصية (Privacy Policy)' : 'Gizlilik Politikası'}</span>
            </h4>
            <textarea
              rows={4}
              value={config.legalDocs?.privacy?.contentAr || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  legalDocs: {
                    ...prev.legalDocs,
                    privacy: { ...(prev.legalDocs?.privacy || {}), contentAr: val }
                  }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3"
            />
          </div>

          {/* Terms of Service */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
            <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
              <i className="fas fa-file-contract text-amber-500"></i>
              <span>{isAr ? '2. شروط الاستخدام (Terms of Service)' : 'Kullanım Koşulları'}</span>
            </h4>
            <textarea
              rows={4}
              value={config.legalDocs?.terms?.contentAr || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  legalDocs: {
                    ...prev.legalDocs,
                    terms: { ...(prev.legalDocs?.terms || {}), contentAr: val }
                  }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3"
            />
          </div>

          {/* Distance Sales Agreement */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
            <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
              <i className="fas fa-handshake text-amber-500"></i>
              <span>{isAr ? '3. عقد البيع عن بعد (Sales Contract)' : 'Mesafeli Satış Sözleşmesi'}</span>
            </h4>
            <textarea
              rows={4}
              value={config.legalDocs?.sales?.contentAr || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  legalDocs: {
                    ...prev.legalDocs,
                    sales: { ...(prev.legalDocs?.sales || {}), contentAr: val }
                  }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3"
            />
          </div>

          {/* Return & Warranty Policy */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
            <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
              <i className="fas fa-undo-alt text-amber-500"></i>
              <span>{isAr ? '4. سياسة الإرجاع والضمان (Return Policy)' : 'İade ve İptal Şartları'}</span>
            </h4>
            <textarea
              rows={4}
              value={config.legalDocs?.return?.contentAr || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  legalDocs: {
                    ...prev.legalDocs,
                    return: { ...(prev.legalDocs?.return || {}), contentAr: val }
                  }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3"
            />
          </div>
        </div>
      </div>

      {/* ========================================================
          SECTION 11: FOOTER, CONTACT & SOCIAL LINKS
         ======================================================== */}
      <div id="cms-section-footerSocial" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '11',
          'معلومات الفوتر والتواصل (Footer & Contact Information)',
          'Altbilgi ve İletişim Bilgileri',
          'بيانات الهاتف، الواتساب، البريد، العنوان، روابط التواصل الاجتماعي، والنص التعريفي بالفوتر.',
          'fa-address-book',
          'footerSocial'
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1 md:col-span-3">
            <label className="text-[11px] font-bold text-slate-700 block">
              {isAr ? 'نبذة تعريفية عن الشركة في الفوتر (About Text)' : 'Altbilgi Şirket Tanıtım Metni'}
            </label>
            <textarea
              rows={2}
              value={config.footerSocial?.aboutTextAr || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), aboutTextAr: val }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              {isAr ? 'رقم الهاتف الرسمي' : 'Telefon Numarası'}
            </label>
            <input
              type="text"
              value={config.footerSocial?.phone || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), phone: val }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-mono"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              {isAr ? 'رقم الواتساب (بدون +)' : 'WhatsApp Numarası'}
            </label>
            <input
              type="text"
              value={config.footerSocial?.whatsapp || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), whatsapp: val }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-mono text-emerald-600"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              {isAr ? 'البريد الإلكتروني' : 'E-posta'}
            </label>
            <input
              type="email"
              value={config.footerSocial?.email || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), email: val }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-mono"
            />
          </div>

          <div className="md:col-span-2">
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              {isAr ? 'العنوان الجغرافي' : 'Fiziksel Adres'}
            </label>
            <input
              type="text"
              value={config.footerSocial?.address || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), address: val }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              {isAr ? 'رابط خريطة جوجل' : 'Google Maps URL'}
            </label>
            <input
              type="url"
              value={config.footerSocial?.mapsUrl || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), mapsUrl: val }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-mono text-blue-600"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              <i className="fab fa-instagram text-pink-600 me-1"></i>
              <span>Instagram URL</span>
            </label>
            <input
              type="url"
              value={config.footerSocial?.instagramUrl || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), instagramUrl: val }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-mono"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              <i className="fab fa-facebook text-blue-600 me-1"></i>
              <span>Facebook URL</span>
            </label>
            <input
              type="url"
              value={config.footerSocial?.facebookUrl || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), facebookUrl: val }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-mono"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              <i className="fab fa-tiktok text-slate-900 me-1"></i>
              <span>TikTok URL</span>
            </label>
            <input
              type="url"
              value={config.footerSocial?.tiktokUrl || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig(prev => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), tiktokUrl: val }
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-mono"
            />
          </div>
        </div>
      </div>

      {/* Floating Bottom Bar for Fast Save Anywhere on the Long Page */}
      <div className="fixed bottom-6 left-1/2 transform -translate-x-1/2 z-40 bg-slate-950/90 backdrop-blur-md text-white px-6 py-3.5 rounded-full shadow-2xl border border-slate-800 flex items-center gap-4 animate-fade-in">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping"></span>
          <span className="text-xs font-black hidden sm:inline">{isAr ? 'المحرر الشامل للصفحة الرئيسية' : 'Tek Sayfa CMS'}</span>
        </div>
        <div className="h-4 w-px bg-slate-700 hidden sm:block"></div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black rounded-full transition flex items-center gap-2 cursor-pointer shadow-md disabled:opacity-50"
        >
          {saving ? (
            <>
              <i className="fas fa-spinner fa-spin"></i>
              <span>{isAr ? 'جاري الحفظ...' : 'Kaydediliyor...'}</span>
            </>
          ) : (
            <>
              <i className="fas fa-save"></i>
              <span>{isAr ? 'حفظ كافة التغييرات' : 'Tümünü Kaydet'}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
