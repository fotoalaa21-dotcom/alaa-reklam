import React, { useState, useEffect, useRef, useMemo } from 'react';
import { requestConfirm } from '../utils/actionPopup';
import {
  Lang,
  SiteConfig,
  SiteBannerItem,
  SiteHeroShowcaseCard,
  SiteQuickCategoryItem,
  SiteJourneyStep,
  SiteFAQItem,
  Product,
  PortfolioItem,
} from '../types';
import {
  getSiteConfigFromFirestore,
  DEFAULT_SITE_CONFIG,
  DEFAULT_PRODUCT_FAQS,
  listenToProducts,
  listenToPortfolio,
  listenToAllStoreReviews,
  StoredProductReview,
} from '../firebaseService';
import {
  saveSiteConfigToFirestore,
  savePortfolioItemToFirestore,
  deletePortfolioItemFromFirestore,
  deleteProductReviewFromFirestore,
  saveStoreReviewByAdmin,
} from '../adminFirebaseService';
import { DEFAULT_LEGAL_DOCS } from '../LegalConfig';
import { getProductDefaultImage, NO_IMAGE_PLACEHOLDER_SVG } from '../utils/productImageHelper';
import {
  SEASONAL_PROMO_LIST,
  resolveTopAnnouncementBar,
  detectCurrentSeasonalPromoId,
  SEASONAL_PROMO_CATALOG,
} from '../utils/seasonalPromoEngine';
import { PRODUCTS_DB, CATEGORIES, OFFICIAL_UMBRELLAS } from '../constants';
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
  isTr: boolean;
}

const isCloudinaryUrl = (url?: string): boolean =>
  typeof url === 'string' && url.trim().startsWith('https://res.cloudinary.com/');

const hasRealProductPhoto = (p: Product): boolean => {
  const raw = typeof p.image === 'string' ? p.image.trim() : '';
  if (raw && !raw.startsWith('data:image/svg') && raw !== NO_IMAGE_PLACEHOLDER_SVG) return true;
  const resolved = getProductDefaultImage(p);
  return Boolean(resolved && !resolved.startsWith('data:image/svg') && resolved !== NO_IMAGE_PLACEHOLDER_SVG);
};

const ImageReplacer: React.FC<ImageReplacerProps> = ({
  currentUrl,
  label,
  onUpdate,
  aspectClass = 'aspect-video',
  isUploading,
  onDirectUpload,
  isTr,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const trimmed = (currentUrl || '').trim();
  const onCloud = isCloudinaryUrl(trimmed);

  return (
    <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-black text-slate-800 flex items-center gap-1.5">
          <i className="fas fa-image text-amber-500"></i>
          <span>{label}</span>
        </label>
        <div className="flex items-center gap-2">
          {trimmed ? (
            onCloud ? (
              <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-black">
                Cloudinary ✓
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-black">
                {isTr ? 'Henüz Cloudinary\'de değil' : 'ليست على Cloudinary — يُنصح بالرفع'}
              </span>
            )
          ) : null}
          {trimmed && (
            <a
              href={trimmed}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[10px] text-blue-600 hover:underline font-bold flex items-center gap-1"
            >
              <i className="fas fa-external-link-alt text-[10px]"></i>
              <span>{isTr ? 'Tam Boyut' : 'معاينة'}</span>
            </a>
          )}
        </div>
      </div>

      <div className="relative group rounded-xl overflow-hidden border border-slate-200 bg-slate-900/5 flex items-center justify-center min-h-[120px]">
        {trimmed ? (
          <img
            src={trimmed}
            alt={label}
            className={`w-full ${aspectClass} object-cover rounded-xl transition group-hover:opacity-90`}
            loading="lazy"
            decoding="async"
            width={400}
            height={260}
          />
        ) : (
          <div className="text-center p-6 space-y-2 text-slate-400">
            <i className="fas fa-image text-3xl"></i>
            <p className="text-xs font-bold">{isTr ? 'Görsel atanmadı' : 'لم يتم تعيين صورة بعد'}</p>
          </div>
        )}

        <div className="absolute inset-0 bg-slate-950/45 backdrop-blur-[2px] opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2 p-4">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black rounded-xl shadow-lg flex items-center gap-2 transition cursor-pointer"
          >
            {isUploading ? (
              <>
                <i className="fas fa-spinner fa-spin"></i>
                <span>{isTr ? 'Yükleniyor...' : 'جاري الرفع إلى Cloudinary...'}</span>
              </>
            ) : (
              <>
                <i className="fas fa-cloud-upload-alt"></i>
                <span>{isTr ? 'Görseli Değiştir (Cloudinary)' : 'رفع / استبدال الصورة (Cloudinary)'}</span>
              </>
            )}
          </button>
        </div>

        {isUploading && (
          <div className="absolute inset-0 bg-slate-900/80 backdrop-blur-xs flex flex-col items-center justify-center text-white gap-2">
            <div className="w-8 h-8 border-3 border-amber-500 border-t-transparent rounded-full animate-spin"></div>
            <span className="text-xs font-black text-amber-300">
              {isTr ? 'Görsel buluta yükleniyor...' : 'جاري ضغط ورفع الصورة إلى Cloudinary...'}
            </span>
          </div>
        )}
      </div>

      <input
        type="file"
        ref={fileInputRef}
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            onDirectUpload(file);
            e.target.value = '';
          }
        }}
      />

      <div className="flex flex-col sm:flex-row items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isUploading}
          className="w-full sm:w-auto px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer shrink-0"
        >
          <i className="fas fa-camera text-amber-500"></i>
          <span>{isTr ? 'Cihazdan Seç & Yükle' : 'اختر صورة وارفعها'}</span>
        </button>

        <input
          type="url"
          dir="ltr"
          placeholder={isTr ? 'Cloudinary görsel bağlantısı (URL)...' : 'رابط الصورة المباشر على Cloudinary...'}
          value={currentUrl || ''}
          onChange={(e) => onUpdate(e.target.value)}
          className="flex-1 w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-mono text-slate-600 focus:outline-hidden focus:border-amber-500 text-left"
        />
      </div>
    </div>
  );
};

export const AdminHomePageCMS: React.FC<AdminHomePageCMSProps> = ({ lang, products: passedProducts }) => {
  // Single-language editing mode strictly synced with the active site language
  const isTr = lang === 'tr';

  const [storeProducts, setStoreProducts] = useState<Product[]>(() =>
    passedProducts && passedProducts.length > 0 ? passedProducts : PRODUCTS_DB
  );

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

  const [config, setConfig] = useState<SiteConfig>({
    ...DEFAULT_SITE_CONFIG,
    legalDocs: DEFAULT_LEGAL_DOCS,
  });
  const initialConfigRef = useRef<SiteConfig | null>(null);

  const [livePortfolioItems, setLivePortfolioItems] = useState<PortfolioItem[]>([]);
  const initialPortfolioRef = useRef<Record<string, PortfolioItem>>({});
  const [savingPortfolioId, setSavingPortfolioId] = useState<string | null>(null);
  const [liveStoreReviews, setLiveStoreReviews] = useState<StoredProductReview[]>([]);
  const [savingReviewId, setSavingReviewId] = useState<string | null>(null);

  useEffect(() => {
    const unsubPortfolio = listenToPortfolio((items) => {
      const list = Array.isArray(items) ? items : [];
      setLivePortfolioItems(list);
      const map: Record<string, PortfolioItem> = {};
      list.forEach((it) => {
        if (it.id) map[it.id] = { ...it };
      });
      initialPortfolioRef.current = map;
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
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [productSearch, setProductSearch] = useState<string>('');

  // AI Portfolio Copywriter & Magic Wand Field Assistant State
  const [portfolioAiBriefs, setPortfolioAiBriefs] = useState<Record<string, string>>({});
  const [portfolioAiImages, setPortfolioAiImages] = useState<Record<string, { base64: string; mimeType: string }>>({});
  const [generatingPortfolioAiKey, setGeneratingPortfolioAiKey] = useState<string | null>(null);
  const [enhancingFieldKey, setEnhancingFieldKey] = useState<string | null>(null);
  const [autoSelectingBest, setAutoSelectingBest] = useState<boolean>(false);
  const [autoSelectingPortfolio, setAutoSelectingPortfolio] = useState<boolean>(false);

  // Active section for sticky jump navigation
  const [activeSectionId, setActiveSectionId] = useState<string>('hero');

  useEffect(() => {
    let isMounted = true;
    getSiteConfigFromFirestore()
      .then((data) => {
        if (!isMounted) return;
        const merged: SiteConfig = {
          ...DEFAULT_SITE_CONFIG,
          ...data,
          hero: {
            ...DEFAULT_SITE_CONFIG.hero,
            ...(data?.hero || {}),
            showcaseCards:
              Array.isArray(data?.hero?.showcaseCards) && data.hero.showcaseCards.length > 0
                ? data.hero.showcaseCards
                : DEFAULT_SITE_CONFIG.hero.showcaseCards,
          },
          quickCategories:
            Array.isArray(data?.quickCategories) && data.quickCategories.length > 0
              ? data.quickCategories
              : DEFAULT_SITE_CONFIG.quickCategories,
          promos: {
            ...DEFAULT_SITE_CONFIG.promos,
            ...(data?.promos || {}),
            banners:
              Array.isArray(data?.promos?.banners) && data.promos.banners.length > 0
                ? data.promos.banners
                : DEFAULT_SITE_CONFIG.promos.banners,
          },
          recommendationsControl: {
            ...DEFAULT_SITE_CONFIG.recommendationsControl!,
            ...(data?.recommendationsControl || {}),
            mostRequested: {
              ...DEFAULT_SITE_CONFIG.recommendationsControl!.mostRequested,
              ...(data?.recommendationsControl?.mostRequested || {}),
            },
          },
          legalDocs: { ...DEFAULT_LEGAL_DOCS, ...(data?.legalDocs || {}) },
        };
        setConfig(merged);
        initialConfigRef.current = JSON.parse(JSON.stringify(merged));
        setLoading(false);
      })
      .catch((err) => {
        console.error('Error loading site config:', err);
        if (isMounted) setLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  // Scroll spy for the 8 real Homepage sections
  useEffect(() => {
    const sections = [
      'hero',
      'quickCategories',
      'promos',
      'mostRequested',
      'portfolio',
      'journey',
      'testimonials',
      'faq',
      'footerSocial',
    ];
    const handleScroll = () => {
      for (const sec of sections) {
        const el = document.getElementById(`cms-section-${sec}`);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= 220 && rect.bottom >= 220) {
            setActiveSectionId(sec);
            break;
          }
        }
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Deep-link section scroll from Admin Smart Search
  useEffect(() => {
    const jumpTo = (secId: string) => {
      if (!secId) return;
      const mapped = secId === 'legalDocs' ? 'footerSocial' : secId;
      const el = document.getElementById(`cms-section-${mapped}`);
      if (el) {
        setActiveSectionId(mapped);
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
        } catch {
          // ignore
        }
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
      } catch {
        // ignore
      }
    }
    return () => window.removeEventListener('alaa-cms-scroll-section', onEvent);
  }, [loading]);

  // Silent bidirectional batch translator (ar <-> tr)
  const translateBatchSilently = async (
    fields: Record<string, string>,
    targetLang: 'ar' | 'tr'
  ): Promise<Record<string, string>> => {
    const nonEmpty: Record<string, string> = {};
    Object.entries(fields).forEach(([k, v]) => {
      if (typeof v === 'string' && v.trim()) {
        nonEmpty[k] = v.trim();
      }
    });
    if (Object.keys(nonEmpty).length === 0) return {};
    try {
      const res = await authFetch('/api/auto-translate-cms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: nonEmpty, targetLang }),
      });
      if (res.ok) {
        const data = await res.json();
        return data.translations || {};
      }
    } catch (err) {
      console.warn('Silent auto-translation skipped:', err);
    }
    return {};
  };

  // Build delta dictionary for ONLY changed or missing opposite-language fields, translate silently, and save
  const handleSave = async () => {
    setSaving(true);
    setSaveStatus(null);
    try {
      const nextConfig: SiteConfig = JSON.parse(JSON.stringify(config));
      const prevConfig = initialConfigRef.current;
      const targetLang: 'ar' | 'tr' = isTr ? 'ar' : 'tr';
      const srcSuffix = isTr ? 'Tr' : 'Ar';
      const dstSuffix = isTr ? 'Ar' : 'Tr';

      const batchToTranslate: Record<string, string> = {};
      const setters: Record<string, (translated: string) => void> = {};

      const queuePair = (
        key: string,
        obj: any,
        prevObj: any,
        baseName: string
      ) => {
        if (!obj) return;
        const srcKey = `${baseName}${srcSuffix}`;
        const dstKey = `${baseName}${dstSuffix}`;
        const srcVal = String(obj[srcKey] || '').trim();
        const prevSrcVal = String(prevObj?.[srcKey] || '').trim();
        const dstVal = String(obj[dstKey] || '').trim();

        if (srcVal && (srcVal !== prevSrcVal || !dstVal)) {
          batchToTranslate[key] = srcVal;
          setters[key] = (translated: string) => {
            if (translated) obj[dstKey] = translated;
          };
        }
      };

      // 1. Hero copy & inline stats
      const heroBaseFields = [
        'topAnnouncement',
        'topBadge',
        'tagline',
        'title',
        'titleGradient',
        'subtitle',
        'primaryButtonText',
        'secondaryButtonText',
        'stat1Label',
        'stat2Label',
        'stat3Label',
      ];
      heroBaseFields.forEach((f) => queuePair(`hero_${f}`, nextConfig.hero, prevConfig?.hero, f));

      // 1b. Hero 4 Showcase Cards
      (nextConfig.hero?.showcaseCards || []).forEach((card, idx) => {
        const prevCard = prevConfig?.hero?.showcaseCards?.[idx];
        queuePair(`heroCard_${idx}_title`, card, prevCard, 'title');
        queuePair(`heroCard_${idx}_desc`, card, prevCard, 'desc');
      });

      // 1c. Quick Categories Strip
      (nextConfig.quickCategories || []).forEach((item, idx) => {
        const prevItem = prevConfig?.quickCategories?.find((q) => q.id === item.id) || prevConfig?.quickCategories?.[idx];
        queuePair(`quickCat_${idx}_title`, item, prevItem, 'title');
      });

      // 2. Promo Banners
      (nextConfig.promos?.banners || []).forEach((banner, idx) => {
        const prevBanner = prevConfig?.promos?.banners?.find((b) => b.id === banner.id) || prevConfig?.promos?.banners?.[idx];
        queuePair(`banner_${idx}_title`, banner, prevBanner, 'title');
        queuePair(`banner_${idx}_subtitle`, banner, prevBanner, 'subtitle');
        queuePair(`banner_${idx}_badge`, banner, prevBanner, 'badge');
        queuePair(`banner_${idx}_buttonText`, banner, prevBanner, 'buttonText');
      });

      // 3. Most Requested heading
      if (nextConfig.recommendationsControl?.mostRequested) {
        queuePair(
          'mostReq_title',
          nextConfig.recommendationsControl.mostRequested,
          prevConfig?.recommendationsControl?.mostRequested,
          'title'
        );
        queuePair(
          'mostReq_subtitle',
          nextConfig.recommendationsControl.mostRequested,
          prevConfig?.recommendationsControl?.mostRequested,
          'subtitle'
        );
      }

      // 4. Journey steps
      (nextConfig.journey?.steps || []).forEach((step, idx) => {
        const prevStep = prevConfig?.journey?.steps?.find((s) => s.id === step.id) || prevConfig?.journey?.steps?.[idx];
        queuePair(`journey_${idx}_title`, step, prevStep, 'title');
        queuePair(`journey_${idx}_desc`, step, prevStep, 'desc');
      });

      // 5. FAQ items
      (nextConfig.faq?.items || []).forEach((faq, idx) => {
        const prevFaq = prevConfig?.faq?.items?.find((f) => f.id === faq.id) || prevConfig?.faq?.items?.[idx];
        queuePair(`faq_${idx}_q`, faq, prevFaq, 'q');
        queuePair(`faq_${idx}_a`, faq, prevFaq, 'a');
      });

      // 6. Footer about & Legal policies
      queuePair('footer_about', nextConfig.footerSocial, prevConfig?.footerSocial, 'aboutText');
      (['privacy', 'terms', 'sales', 'return'] as const).forEach((docKey) => {
        const docObj = nextConfig.legalDocs?.[docKey];
        const prevDocObj = prevConfig?.legalDocs?.[docKey];
        queuePair(`legal_${docKey}_content`, docObj, prevDocObj, 'content');
      });

      // Run silent auto-translation in background if any field changed
      if (Object.keys(batchToTranslate).length > 0) {
        const translations = await translateBatchSilently(batchToTranslate, targetLang);
        Object.entries(translations).forEach(([k, val]) => {
          if (typeof val === 'string' && val.trim() && setters[k]) {
            setters[k](val.trim());
          }
        });
      }

      await saveSiteConfigToFirestore(nextConfig);
      setConfig(nextConfig);
      initialConfigRef.current = JSON.parse(JSON.stringify(nextConfig));
      window.dispatchEvent(new CustomEvent('alaa-site-config-updated', { detail: nextConfig }));

      setSaveStatus({
        type: 'success',
        message: isTr
          ? 'Tüm değişiklikler kaydedildi ve diğer dile otomatik çevrildi!'
          : 'تم حفظ ونشر كافة التعديلات ومزامنة الترجمة تلقائياً بنجاح!',
      });
      setTimeout(() => setSaveStatus(null), 5000);
    } catch (err: any) {
      setSaveStatus({
        type: 'error',
        message: isTr
          ? `Kaydetme hatası: ${err?.message || 'Bilinmeyen hata'}`
          : `حدث خطأ أثناء الحفظ: ${err?.message || 'خطأ غير معروف'}`,
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetToDefaults = async () => {
    if (
      await requestConfirm(
        isTr
          ? 'Tüm ana sayfa içeriklerini varsayılan ayarlara döndürmek istediğinize emin misiniz?'
          : 'هل أنت متأكد من استعادة كافة النصوص والصور الافتراضية للصفحة الرئيسية؟'
      )
    ) {
      setConfig({ ...DEFAULT_SITE_CONFIG, legalDocs: DEFAULT_LEGAL_DOCS });
    }
  };

  const handleDirectImageReplace = async (
    file: File,
    key: string,
    onUpdateUrl: (url: string) => void
  ) => {
    try {
      setUploadingKey(key);
      const uploadedUrl = await uploadToCloudinary(file, {
        folder: 'alaa_cms_assets',
        filename: `cms_${key}_${Date.now()}`,
      });
      if (uploadedUrl) {
        onUpdateUrl(uploadedUrl);
      }
    } catch (err) {
      console.error('Direct image upload failed:', err);
      setSaveStatus({
        type: 'error',
        message: isTr
          ? 'Görsel Cloudinary\'ye yüklenemedi, lütfen tekrar deneyin.'
          : 'فشل رفع الصورة إلى Cloudinary، يرجى المحاولة مرة أخرى.',
      });
    } finally {
      setUploadingKey(null);
    }
  };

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
          if (!ctx) {
            reject(new Error('Canvas unavailable'));
            return;
          }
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
    const noteToUse =
      (portfolioAiBriefs[key] || '').trim() ||
      (isTr ? port.titleTr || port.descTr : port.titleAr || port.descAr || '').trim();
    const cachedImg = portfolioAiImages[key];

    if (!noteToUse && !cachedImg?.base64 && !port.imageUrl) {
      setSaveStatus({
        type: 'error',
        message: isTr
          ? 'Lütfen kısa bir proje notu yazın veya görsel yükleyin.'
          : 'اكتب ملاحظة قصيرة عن المشروع أو ارفع صورته أولاً.',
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
          imageUrl: port.imageUrl || undefined,
        }),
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
      setLivePortfolioItems((prev) => prev.map((it, idx) => (idx === pIdx ? updatedItem : it)));
      await savePortfolioItemToFirestore(updatedItem);
      initialPortfolioRef.current[updatedItem.id] = { ...updatedItem };

      setSaveStatus({
        type: 'success',
        message: isTr
          ? 'Proje başlığı ve açıklaması otomatik oluşturuldu ve kaydedildi!'
          : 'تم تجهيز وحفظ عنوان ووصف المشروع باللغتين بنجاح!',
      });
    } catch (err: any) {
      setSaveStatus({
        type: 'error',
        message: err?.message || (isTr ? 'Oluşturma hatası' : 'تعذر توليد الوصف'),
      });
    } finally {
      setGeneratingPortfolioAiKey(null);
    }
  };

  // Save a single portfolio item with silent auto-translation to the opposite language
  const handleSavePortfolioItem = async (pIdx: number, port: PortfolioItem) => {
    setSavingPortfolioId(port.id);
    try {
      const nextItem: PortfolioItem = { ...port };
      const prev = initialPortfolioRef.current[port.id];
      const fields: Record<string, string> = {};

      if (isTr) {
        if (nextItem.titleTr?.trim() && (nextItem.titleTr !== prev?.titleTr || !nextItem.titleAr?.trim())) {
          fields.title = nextItem.titleTr.trim();
        }
        if (nextItem.descTr?.trim() && (nextItem.descTr !== prev?.descTr || !nextItem.descAr?.trim())) {
          fields.desc = nextItem.descTr.trim();
        }
        if (Object.keys(fields).length > 0) {
          const translated = await translateBatchSilently(fields, 'ar');
          if (translated.title) nextItem.titleAr = translated.title;
          if (translated.desc) nextItem.descAr = translated.desc;
        }
      } else {
        if (nextItem.titleAr?.trim() && (nextItem.titleAr !== prev?.titleAr || !nextItem.titleTr?.trim())) {
          fields.title = nextItem.titleAr.trim();
        }
        if (nextItem.descAr?.trim() && (nextItem.descAr !== prev?.descAr || !nextItem.descTr?.trim())) {
          fields.desc = nextItem.descAr.trim();
        }
        if (Object.keys(fields).length > 0) {
          const translated = await translateBatchSilently(fields, 'tr');
          if (translated.title) nextItem.titleTr = translated.title;
          if (translated.desc) nextItem.descTr = translated.desc;
        }
      }

      await savePortfolioItemToFirestore(nextItem);
      setLivePortfolioItems((prevList) => prevList.map((it, idx) => (idx === pIdx ? nextItem : it)));
      initialPortfolioRef.current[nextItem.id] = { ...nextItem };
      setSaveStatus({
        type: 'success',
        message: isTr
          ? `Proje "${nextItem.titleTr || nextItem.titleAr}" kaydedildi!`
          : `تم حفظ تعديلات المشروع "${nextItem.titleAr}" ومزامنة ترجمته!`,
      });
    } finally {
      setSavingPortfolioId(null);
    }
  };

  const scrollToSection = (id: string) => {
    setActiveSectionId(id);
    const element = document.getElementById(`cms-section-${id}`);
    if (element) {
      const topOffset = element.getBoundingClientRect().top + window.pageYOffset - 120;
      window.scrollTo({ top: topOffset, behavior: 'smooth' });
    }
  };

  // Resolve the EXACT live products currently shown in "الأكثر طلباً" (matching LatestProducts 1-to-1)
  const mostReqControl = config.recommendationsControl?.mostRequested || DEFAULT_SITE_CONFIG.recommendationsControl!.mostRequested;
  const currentSelectedSkus: string[] = useMemo(() => {
    const skus = mostReqControl?.customSkus || [];
    const valid = skus.filter((sku) =>
      storeProducts.some((p) => p.id === sku || p.sku === sku)
    );
    if (valid.length > 0) return valid;

    // Fallback matches LatestProducts default order
    const defaults = [
      'S-COK-KKBL',
      '115-A4-SERIES',
      'KRAFT-BAG',
      'Pizza',
      'PRJ-DAMLA',
      'ORUMCEK-STAND',
      'FOLYO-GRI-SERIES',
      'MAG-56',
    ];
    const resolved: string[] = [];
    defaults.forEach((id) => {
      const found = storeProducts.find((p) => p.id === id || p.sku === id);
      if (found && hasRealProductPhoto(found)) resolved.push(found.id);
    });
    for (const p of storeProducts) {
      if (resolved.length >= (mostReqControl?.maxDisplayCount || 8)) break;
      if (!resolved.includes(p.id) && hasRealProductPhoto(p)) resolved.push(p.id);
    }
    return resolved;
  }, [mostReqControl?.customSkus, mostReqControl?.maxDisplayCount, storeProducts]);

  const updateMostRequestedSkus = (nextSkus: string[]) => {
    setConfig((prev) => ({
      ...prev,
      recommendationsControl: {
        ...(prev.recommendationsControl || DEFAULT_SITE_CONFIG.recommendationsControl!),
        mostRequested: {
          ...(prev.recommendationsControl?.mostRequested || DEFAULT_SITE_CONFIG.recommendationsControl!.mostRequested),
          customSkus: nextSkus,
        },
      },
    }));
  };

  const filteredCatalogOptions = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    const list = storeProducts.filter((p) => !currentSelectedSkus.includes(p.id));
    const filtered = q
      ? list.filter(
          (p) =>
            (p.nameAr || '').toLowerCase().includes(q) ||
            (p.nameTr || '').toLowerCase().includes(q) ||
            (p.id || '').toLowerCase().includes(q) ||
            (p.sku || '').toLowerCase().includes(q)
        )
      : list;
    // Show products WITH real Cloudinary photos first so Alaa never picks blank cards by mistake
    return [...filtered].sort((a, b) => Number(hasRealProductPhoto(b)) - Number(hasRealProductPhoto(a)));
  }, [storeProducts, currentSelectedSkus, productSearch]);

  const heroShowcaseCards: SiteHeroShowcaseCard[] = useMemo(() => {
    const defaults = DEFAULT_SITE_CONFIG.hero.showcaseCards || [];
    const current = config.hero?.showcaseCards || [];
    return [0, 1, 2, 3].map((idx) => current[idx] || defaults[idx]);
  }, [config.hero?.showcaseCards]);

  const updateHeroShowcaseCard = (idx: number, patch: Partial<SiteHeroShowcaseCard>) => {
    const nextCards = heroShowcaseCards.map((c, i) => (i === idx ? { ...c, ...patch } : c));
    setConfig((prev) => ({
      ...prev,
      hero: {
        ...prev.hero,
        showcaseCards: nextCards,
      },
    }));
  };

  // AI Magic Wand Helper for single CMS fields
  const handleEnhanceCmsField = async (
    fieldKey: string,
    fieldLabel: string,
    currentText: string,
    onApply: (enhanced: string) => void
  ) => {
    setEnhancingFieldKey(fieldKey);
    try {
      const res = await authFetch('/api/ai/enhance-cms-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: currentText || '',
          fieldLabel,
          lang: isTr ? 'tr' : 'ar',
          mode: 'polish',
        }),
      });
      const data = await res.json();
      if (res.ok && data?.text) {
        onApply(data.text);
        setSaveStatus({
          type: 'success',
          message: isTr ? '✨ Yapay zeka metni iyileştirdi!' : '✨ تم تحسين وصياغة النص بالذكاء الاصطناعي بنجاح!',
        });
      } else {
        setSaveStatus({
          type: 'error',
          message: data?.error || (isTr ? 'Yapay zeka yanıt vermedi.' : 'تعذر الاتصال بمساعد الذكاء الاصطناعي.'),
        });
      }
    } catch {
      setSaveStatus({
        type: 'error',
        message: isTr ? 'Bağlantı hatası.' : 'حدث خطأ أثناء تحسين النص بالذكاء الاصطناعي.',
      });
    } finally {
      setEnhancingFieldKey(null);
    }
  };

  const renderMagicWand = (
    fieldKey: string,
    fieldLabel: string,
    currentText: string,
    onApply: (enhanced: string) => void
  ) => {
    const isBusy = enhancingFieldKey === fieldKey;
    return (
      <button
        type="button"
        disabled={isBusy}
        onClick={() => handleEnhanceCmsField(fieldKey, fieldLabel, currentText, onApply)}
        title={isTr ? 'Yapay Zeka ile Yaz / İyileştir' : 'عصا سحرية: صياغة وتحسين النص بالذكاء الاصطناعي'}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 text-[10px] font-black transition cursor-pointer disabled:opacity-50 shrink-0"
      >
        <i className={`fas ${isBusy ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-[10px]`}></i>
        <span>{isBusy ? (isTr ? 'Yazılıyor...' : 'جاري الصياغة...') : (isTr ? 'AI İyileştir' : 'عصا سحرية')}</span>
      </button>
    );
  };

  // Quick Categories Strip helpers
  const quickCategoriesList: SiteQuickCategoryItem[] = useMemo(() => {
    if (Array.isArray(config.quickCategories) && config.quickCategories.length > 0) {
      return config.quickCategories;
    }
    return DEFAULT_SITE_CONFIG.quickCategories || [];
  }, [config.quickCategories]);

  const setQuickCategoriesList = (nextList: SiteQuickCategoryItem[]) => {
    setConfig((prev) => ({
      ...prev,
      quickCategories: nextList,
    }));
  };

  const updateQuickCategory = (idx: number, patch: Partial<SiteQuickCategoryItem>) => {
    setQuickCategoriesList(quickCategoriesList.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const moveQuickCategory = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= quickCategoriesList.length) return;
    const copy = [...quickCategoriesList];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setQuickCategoriesList(copy);
  };

  // Smart 1-Click AI Auto-Select & Publish for Most Requested
  const handleAutoSelectMostRequested = async () => {
    setAutoSelectingBest(true);
    try {
      const limit = mostReqControl.maxDisplayCount || 8;
      const withPhotos = storeProducts.filter((p) => hasRealProductPhoto(p));
      const pool = withPhotos.length >= limit ? withPhotos : storeProducts;

      // Score products: prefer featured/bestsellers/advantageous + real Cloudinary photos + price set,
      // and pick diverse categories first so the homepage showcases the full factory range!
      const scored = [...pool].sort((a, b) => {
        const score = (p: Product) =>
          (isCloudinaryUrl(p.image) ? 40 : hasRealProductPhoto(p) ? 20 : 0) +
          (p.isAdvantageous ? 20 : 0) +
          (p.marketingBadges ? 12 : 0) +
          (p.price && p.price > 0 ? 10 : 0) +
          (typeof p.sortOrder === 'number' && p.sortOrder > 0 ? Math.max(0, 15 - p.sortOrder * 0.05) : 0);
        return score(b) - score(a);
      });

      const picked: string[] = [];
      const seenCats = new Set<number>();
      for (const p of scored) {
        if (picked.length >= limit) break;
        if (!seenCats.has(p.catId)) {
          seenCats.add(p.catId);
          picked.push(p.id);
        }
      }
      for (const p of scored) {
        if (picked.length >= limit) break;
        if (!picked.includes(p.id)) {
          picked.push(p.id);
        }
      }

      const nextConfig: SiteConfig = {
        ...config,
        recommendationsControl: {
          ...(config.recommendationsControl || DEFAULT_SITE_CONFIG.recommendationsControl!),
          mostRequested: {
            ...mostReqControl,
            enabled: true,
            customSkus: picked,
          },
        },
      };
      setConfig(nextConfig);
      await saveSiteConfigToFirestore(nextConfig);
      initialConfigRef.current = JSON.parse(JSON.stringify(nextConfig));
      setSaveStatus({
        type: 'success',
        message: isTr
          ? `✨ ${picked.length} öne çıkan ürün otomatik seçilip ana sayfada yayınlandı!`
          : `✨ تم اختيار ونشر أفضل ${picked.length} منتجات متنوعة بصورها الحقيقية في «الأكثر طلباً» بنجاح!`,
      });
    } catch (err: any) {
      setSaveStatus({
        type: 'error',
        message: err?.message || (isTr ? 'Otomatik seçim başarısız.' : 'تعذر الاختيار التلقائي.'),
      });
    } finally {
      setAutoSelectingBest(false);
    }
  };

  // Smart 1-Click Auto-Select & Publish for Portfolio ("بعض من أعمالنا")
  const handleAutoSelectPortfolio = async () => {
    setAutoSelectingPortfolio(true);
    try {
      const sorted = [...livePortfolioItems].sort((a, b) => {
        const aCloud = isCloudinaryUrl(a.imageUrl) ? 1 : 0;
        const bCloud = isCloudinaryUrl(b.imageUrl) ? 1 : 0;
        if (aCloud !== bCloud) return bCloud - aCloud;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      });
      const featuredIds = new Set(sorted.slice(0, 6).map((p) => p.id));
      const updated = livePortfolioItems.map((item) => ({
        ...item,
        featured: featuredIds.has(item.id),
      }));
      setLivePortfolioItems(updated);
      await Promise.all(updated.map((it) => savePortfolioItemToFirestore(it)));
      setSaveStatus({
        type: 'success',
        message: isTr
          ? `✨ En iyi ${featuredIds.size} çalışma ana sayfada yayınlandı!`
          : `✨ تم اختيار ونشر أفضل ${featuredIds.size} أعمال مصوّرة في قسم «بعض من أعمالنا» بنجاح!`,
      });
    } catch (err: any) {
      setSaveStatus({
        type: 'error',
        message: err?.message || (isTr ? 'İşlem başarısız.' : 'حدث خطأ أثناء نشر الأعمال المختارة.'),
      });
    } finally {
      setAutoSelectingPortfolio(false);
    }
  };

  const renderCategorySelectOptions = () => (
    <>
      <option value={0}>{isTr ? 'Tüm Ürünler (Mağaza)' : 'جميع المنتجات والخدمات (المتجر)'}</option>
      <optgroup label={isTr ? 'Ana Bölümler' : 'الأقسام الرئيسية الكبرى'}>
        {OFFICIAL_UMBRELLAS.map((u) => (
          <option key={u.id} value={u.id}>
            {isTr ? u.nameTr : u.nameAr}
          </option>
        ))}
      </optgroup>
      <optgroup label={isTr ? 'Alt Kategoriler' : 'التصنيفات الفرعية'}>
        {CATEGORIES.map((c) => (
          <option key={c.id} value={c.id}>
            {isTr ? c.nameTr : c.nameAr}
          </option>
        ))}
      </optgroup>
    </>
  );

  const renderSectionHeader = (
    number: string,
    titleAr: string,
    titleTr: string,
    descAr: string,
    descTr: string,
    icon: string
  ) => (
    <div className="bg-slate-900 text-white rounded-2xl p-5 md:p-6 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-slate-800">
      <div className="flex items-center gap-3.5">
        <div className="w-11 h-11 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center text-lg font-black shrink-0">
          <i className={`fas ${icon}`}></i>
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-black text-amber-400 font-mono">{number}</span>
            <h3 className="text-base md:text-lg font-black tracking-tight">
              {isTr ? titleTr : titleAr}
            </h3>
          </div>
          <p className="text-xs text-slate-400 mt-0.5 max-w-2xl">
            {isTr ? descTr : descAr}
          </p>
        </div>
      </div>

      <span className="px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold flex items-center gap-1.5 shrink-0">
        <i className="fas fa-language"></i>
        <span>
          {isTr
            ? 'Türkçe düzenleme • Arapça otomatik çevrilir'
            : 'تعديل بالعربية • الترجمة للتركية تلقائية عند الحفظ'}
        </span>
      </span>
    </div>
  );

  if (loading) {
    return (
      <div className="p-16 text-center bg-white rounded-3xl border border-slate-200 shadow-sm animate-pulse space-y-4">
        <div className="w-12 h-12 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
        <h4 className="text-slate-800 text-sm font-black">
          {isTr ? 'Ana sayfa içerik editörü yükleniyor...' : 'جاري تحميل محرر محتوى الصفحة الرئيسية...'}
        </h4>
      </div>
    );
  }

  return (
    <div className="space-y-8 font-sans text-start pb-28">
      {/* STICKY CONTROL & JUMP BAR — STRICTLY 1-TO-1 WITH LIVE HOMEPAGE */}
      <div className="sticky top-16 z-30 bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl p-4 shadow-md space-y-3">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <h2 className="text-lg font-black text-slate-900">
                {isTr ? 'Ana Sayfa İçerik Yönetimi (Birebir Eşleşen)' : 'محتوى الصفحة الرئيسية (مطابق 100% للشاشة الرئيسية)'}
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              {isTr
                ? 'Sadece ana sayfada gerçekten görünen bölümler ve görseller buradadır. Kaydettiğinizde diğer dile otomatik çevrilir.'
                : 'الأقسام والصور الظاهرة فعلياً على الشاشة الرئيسية بالترتيب نفسه، بدون أقسام زائدة. عدّل بلغتك والترجمة تتم تلقائياً عند الحفظ.'}
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap w-full lg:w-auto justify-end">
            <button
              type="button"
              onClick={handleResetToDefaults}
              className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fas fa-undo text-slate-400 text-xs"></i>
              <span>{isTr ? 'Varsayılana Dön' : 'استعادة الافتراضي'}</span>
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
                  <span>{isTr ? 'Kaydediliyor ve çevriliyor...' : 'جاري الحفظ والترجمة التلقائية...'}</span>
                </>
              ) : (
                <>
                  <i className="fas fa-cloud-upload-alt text-sm"></i>
                  <span>{isTr ? 'Değişiklikleri Kaydet ve Yayınla' : 'حفظ وتطبيق التعديلات'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Sticky Quick-Jump Bar — Exact Live Homepage Order (8 Real Sections) */}
        <div className="border-t border-slate-100 pt-2.5 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 min-w-max text-xs font-bold">
            <span className="text-slate-400 text-[11px] font-black ps-1">
              {isTr ? 'Hızlı Geçiş:' : 'أقسام الرئيسية:'}
            </span>
            {[
              { id: 'hero', label: isTr ? '1. Logo & Vitrin' : '1. الشعار والواجهة', icon: 'fa-tv' },
              { id: 'quickCategories', label: isTr ? '2. Kategori İkonları' : '2. أيقونات الأقسام', icon: 'fa-th-large' },
              { id: 'promos', label: isTr ? '3. Tanıtım Bannerları' : '3. البانرات الإعلانية', icon: 'fa-tags' },
              { id: 'mostRequested', label: isTr ? '4. Çok Satanlar' : '4. الأكثر طلباً', icon: 'fa-fire' },
              { id: 'portfolio', label: isTr ? '5. Bazı Çalışmalarımız' : '5. بعض من أعمالنا', icon: 'fa-images' },
              { id: 'journey', label: isTr ? '6. Nasıl Çalışıyoruz?' : '6. كيف نعمل؟', icon: 'fa-route' },
              {
                id: 'testimonials',
                label: isTr ? '7. Müşteri Yorumları' : '7. ماذا يقول عملاؤنا',
                icon: 'fa-comments',
                badgeCount: liveStoreReviews.filter((r) => r.moderationStatus === 'pending').length,
              },
              { id: 'faq', label: isTr ? '8. Sıkça Sorulanlar' : '8. الأسئلة الشائعة', icon: 'fa-question-circle' },
              { id: 'footerSocial', label: isTr ? '9. Altbilgi & Politikalar' : '9. الفوتر والسياسات', icon: 'fa-address-book' },
            ].map((tab) => (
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
                {tab.badgeCount && tab.badgeCount > 0 ? (
                  <span className="ms-1 px-1.5 py-0.5 rounded-full bg-orange-600 text-white text-[10px] font-mono font-black leading-none">
                    {tab.badgeCount}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        </div>
      </div>

      {saveStatus && (
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between gap-3 shadow-xs ${
            saveStatus.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-950'
          }`}
        >
          <div className="flex items-center gap-3">
            <i
              className={`fas ${
                saveStatus.type === 'success'
                  ? 'fa-check-circle text-emerald-600'
                  : 'fa-exclamation-triangle text-rose-600'
              } text-xl`}
            ></i>
            <span className="text-xs font-black">{saveStatus.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveStatus(null)}
            className="text-slate-400 hover:text-slate-600 text-xs font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* ========================================================
          SECTION 1: TOP SEASONAL BAR + HERO COPY + 3 STATS + 4 SHOWCASE CARDS
         ======================================================== */}
      <div id="cms-section-hero" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '01',
          'شعار الموقع، الشريط العلوي، الواجهة والصور الأربع',
          'Site Logosu, Üst Duyuru, Ana Vitrin ve 4 Kart',
          'تحكم كامل بالشعار بجانب الاسم (والشاشة الافتتاحية)، شريط المواسم، العناوين بمساعدة الذكاء الاصطناعي، والبطاقات المصوّرة الأربع وروابطها.',
          'Marka logosu, mevsimsel duyuru şeridi, yapay zeka destekli başlıklar ve 4 vitrin kartının görsel ile hedef bağlantıları.',
          'fa-tv'
        )}

        {/* Site Brand Logo next to Site Name & Splash Logo */}
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <img
                src={config.hero?.siteLogoUrl?.trim() || '/assets/brand/alaa_brand_icon.jpg?v=2'}
                alt="Alaa Reklam Logo"
                className="w-12 h-12 rounded-xl object-cover border border-slate-300 shadow-xs bg-[#141136]"
              />
              <div>
                <h4 className="text-xs sm:text-sm font-black text-slate-900">
                  {isTr ? 'Site Logosu (İsim Yanı & Açılış Ekranı)' : 'شعار الموقع (الصورة بجانب الاسم + شاشة الافتتاح)'}
                </h4>
                <p className="text-[11px] text-slate-500">
                  {isTr
                    ? 'Üst menüde, altbilgide ve açılış ekranında görünen resmi marka ikonu.'
                    : 'يظهر بجانب اسم «علاء ريكلام» في الهيدر والفوتر وشاشة تحميل الموقع.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                setConfig((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, siteLogoUrl: '/assets/brand/alaa_brand_icon.jpg?v=2' },
                }))
              }
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-[11px] font-bold text-slate-700 cursor-pointer"
            >
              <i className="fas fa-undo me-1 text-orange-600"></i>
              <span>{isTr ? 'Resmi İkonu Geri Yükle' : 'استعادة الشعار الرسمي'}</span>
            </button>
          </div>

          <ImageReplacer
            currentUrl={config.hero?.siteLogoUrl || '/assets/brand/alaa_brand_icon.jpg?v=2'}
            imageKey="site_brand_logo"
            label={isTr ? 'Marka İkonu (Header / Footer / Splash)' : 'رفع أو تغيير شعار الموقع (Cloudinary)'}
            onUpdate={(newUrl) =>
              setConfig((prev) => ({
                ...prev,
                hero: { ...prev.hero, siteLogoUrl: newUrl },
              }))
            }
            aspectClass="h-28 w-28 mx-auto"
            isUploading={uploadingKey === 'site_brand_logo'}
            onDirectUpload={(file) =>
              handleDirectImageReplace(file, 'site_brand_logo', (newUrl) =>
                setConfig((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, siteLogoUrl: newUrl },
                }))
              )
            }
            isTr={isTr}
          />
        </div>

        {/* Top Announcement Seasonal Bar */}
        <div className="space-y-3 bg-orange-50/60 p-4 rounded-2xl border border-orange-200/80">
          {(() => {
            const currentMode =
              config.hero?.seasonalMode || (config.hero?.seasonalAutoMode === false ? 'manual' : 'auto');
            const autoDetected = SEASONAL_PROMO_CATALOG[detectCurrentSeasonalPromoId()];
            const livePreview = resolveTopAnnouncementBar(config.hero, lang);
            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                    <i className="fas fa-snowflake text-orange-600"></i>
                    <span>
                      {isTr ? 'Üst Duyuru Şeridi (Mevsimsel & Özel Günler)' : 'الشريط العلوي (عروض المواسم والمناسبات)'}
                    </span>
                  </label>
                  <span className="px-2.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10.5px] font-black">
                    {isTr ? `Aktif Sezon: ${autoDetected.badgeTr}` : `الموسم الحالي: ${autoDetected.badgeAr}`}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-bold text-slate-600 block mb-1">
                      {isTr ? 'Çalışma Modu:' : 'وضع تشغيل الشريط:'}
                    </label>
                    <select
                      value={currentMode}
                      onChange={(e) => {
                        const mode = e.target.value;
                        setConfig((prev) => ({
                          ...prev,
                          hero: {
                            ...prev.hero,
                            seasonalMode: mode,
                            seasonalAutoMode: mode !== 'manual',
                          },
                        }));
                      }}
                      className="w-full h-9 px-3 bg-white border border-orange-300 rounded-xl text-xs font-black text-slate-800 cursor-pointer focus:outline-hidden focus:border-orange-500"
                    >
                      <option value="auto">
                        {isTr
                          ? 'Otomatik (Ramazan, Bayramlar, Yeni Yıl, 4 Mevsim...)'
                          : 'تلقائي ذكي حسب الموسم والمناسبات (رمضان، الأعياد، الصيف، الشتاء...)'}
                      </option>
                      <optgroup label={isTr ? 'Özel Gün Sabitle:' : 'تثبيت مناسبة محددة:'}>
                        {SEASONAL_PROMO_LIST.filter((s) => s.category === 'occasion').map((s) => (
                          <option key={s.id} value={s.id}>
                            {isTr ? `${s.badgeTr} — ${s.labelTr}` : `${s.badgeAr} — ${s.labelAr}`}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label={isTr ? 'Mevsim Sabitle:' : 'تثبيت فصل محدد:'}>
                        {SEASONAL_PROMO_LIST.filter((s) => s.category === 'season').map((s) => (
                          <option key={s.id} value={s.id}>
                            {isTr ? `${s.badgeTr} — ${s.labelTr}` : `${s.badgeAr} — ${s.labelAr}`}
                          </option>
                        ))}
                      </optgroup>
                      <option value="manual">
                        {isTr ? 'Manuel Özel Metin' : 'نص مخصص يدوي'}
                      </option>
                    </select>
                  </div>

                  <div className="flex items-end">
                    <div className="rounded-xl bg-[#2A0E4A] text-white px-3.5 py-2.5 flex items-center justify-between gap-2 w-full">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11px] font-black text-[#F55628] shrink-0">
                          {livePreview.badge}
                        </span>
                        <span className="text-[11px] text-purple-100 truncate">
                          {livePreview.announcement}
                        </span>
                      </div>
                      <span className="text-[10px] text-orange-300 font-bold shrink-0">
                        {livePreview.linkText}
                      </span>
                    </div>
                  </div>
                </div>

                {currentMode === 'manual' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-orange-200/70">
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 block mb-1">
                        {isTr ? 'Kısa Rozet' : 'الشارة المختصرة'}
                      </label>
                      <input
                        type="text"
                        value={(isTr ? config.hero?.topBadgeTr : config.hero?.topBadgeAr) || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setConfig((prev) => ({
                            ...prev,
                            hero: { ...prev.hero, [isTr ? 'topBadgeTr' : 'topBadgeAr']: val },
                          }));
                        }}
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-bold"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[11px] font-bold text-slate-700 block mb-1">
                        {isTr ? 'Özel Duyuru Metni' : 'نص الإعلان المخصص'}
                      </label>
                      <input
                        type="text"
                        value={(isTr ? config.hero?.topAnnouncementTr : config.hero?.topAnnouncementAr) || ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setConfig((prev) => ({
                            ...prev,
                            hero: { ...prev.hero, [isTr ? 'topAnnouncementTr' : 'topAnnouncementAr']: val },
                          }));
                        }}
                        className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-medium"
                      />
                    </div>
                  </div>
                )}
              </>
            );
          })()}
        </div>

        {/* Hero Main Text Fields (Single-Language Only + AI Magic Wand) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-700">
                {isTr ? 'Üst Küçük Başlık' : 'السطر التعريفي العلوي'}
              </label>
              {renderMagicWand(
                'hero_tagline',
                isTr ? 'Üst Küçük Başlık' : 'السطر التعريفي العلوي للواجهة',
                (isTr ? config.hero?.taglineTr : config.hero?.taglineAr) || '',
                (val) =>
                  setConfig((prev) => ({
                    ...prev,
                    hero: { ...prev.hero, [isTr ? 'taglineTr' : 'taglineAr']: val },
                  }))
              )}
            </div>
            <input
              type="text"
              value={(isTr ? config.hero?.taglineTr : config.hero?.taglineAr) || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, [isTr ? 'taglineTr' : 'taglineAr']: val },
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 font-medium text-slate-800"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-700">
                {isTr ? 'Ana Başlık (1. Satır)' : 'العنوان الرئيسي (السطر الأول)'}
              </label>
              {renderMagicWand(
                'hero_title',
                isTr ? 'Ana Başlık' : 'العنوان الرئيسي الكبير للصفحة',
                (isTr ? config.hero?.titleTr : config.hero?.titleAr) || '',
                (val) =>
                  setConfig((prev) => ({
                    ...prev,
                    hero: { ...prev.hero, [isTr ? 'titleTr' : 'titleAr']: val },
                  }))
              )}
            </div>
            <input
              type="text"
              value={(isTr ? config.hero?.titleTr : config.hero?.titleAr) || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, [isTr ? 'titleTr' : 'titleAr']: val },
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 font-bold text-slate-900"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-700">
                {isTr ? 'Vurgulu Turuncu Başlık (2. Satır)' : 'العنوان البرتقالي البارز (السطر الثاني)'}
              </label>
              {renderMagicWand(
                'hero_titleGradient',
                isTr ? 'Vurgulu Başlık' : 'العنوان البرتقالي المميز',
                (isTr ? config.hero?.titleGradientTr : config.hero?.titleGradientAr) || '',
                (val) =>
                  setConfig((prev) => ({
                    ...prev,
                    hero: { ...prev.hero, [isTr ? 'titleGradientTr' : 'titleGradientAr']: val },
                  }))
              )}
            </div>
            <input
              type="text"
              value={(isTr ? config.hero?.titleGradientTr : config.hero?.titleGradientAr) || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, [isTr ? 'titleGradientTr' : 'titleGradientAr']: val },
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 font-bold text-orange-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">
                {isTr ? 'Birinci Buton' : 'الزر الرئيسي (البرتقالي)'}
              </label>
              <input
                type="text"
                value={(isTr ? config.hero?.primaryButtonTextTr : config.hero?.primaryButtonTextAr) || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setConfig((prev) => ({
                    ...prev,
                    hero: { ...prev.hero, [isTr ? 'primaryButtonTextTr' : 'primaryButtonTextAr']: val },
                  }));
                }}
                className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 font-medium"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 block">
                {isTr ? 'İkinci Buton' : 'الزر الثانوي (الأبيض)'}
              </label>
              <input
                type="text"
                value={(isTr ? config.hero?.secondaryButtonTextTr : config.hero?.secondaryButtonTextAr) || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setConfig((prev) => ({
                    ...prev,
                    hero: { ...prev.hero, [isTr ? 'secondaryButtonTextTr' : 'secondaryButtonTextAr']: val },
                  }));
                }}
                className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 font-medium"
              />
            </div>
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-700">
                {isTr ? 'Alt Açıklama Metni' : 'الوصف الترويجي أسفل العنوان'}
              </label>
              {renderMagicWand(
                'hero_subtitle',
                isTr ? 'Alt Açıklama' : 'الوصف الترويجي في واجهة الصفحة الرئيسية',
                (isTr ? config.hero?.subtitleTr : config.hero?.subtitleAr) || '',
                (val) =>
                  setConfig((prev) => ({
                    ...prev,
                    hero: { ...prev.hero, [isTr ? 'subtitleTr' : 'subtitleAr']: val },
                  }))
              )}
            </div>
            <textarea
              rows={2}
              value={(isTr ? config.hero?.subtitleTr : config.hero?.subtitleAr) || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig((prev) => ({
                  ...prev,
                  hero: { ...prev.hero, [isTr ? 'subtitleTr' : 'subtitleAr']: val },
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3 font-medium text-slate-800"
            />
          </div>
        </div>

        {/* Hero 3 Inline Trust Stats */}
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
          <h4 className="text-xs font-black text-slate-800">
            {isTr ? 'Hero Güven Göstergeleri (3 Sütun)' : 'أرقام الثقة الثلاثة أسفل الأزرار (27+ • 100% • 24/7)'}
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[1, 2, 3].map((num) => {
              const valKey = `stat${num}Value` as 'stat1Value' | 'stat2Value' | 'stat3Value';
              const lblKey = (isTr ? `stat${num}LabelTr` : `stat${num}LabelAr`) as
                | 'stat1LabelAr'
                | 'stat1LabelTr'
                | 'stat2LabelAr'
                | 'stat2LabelTr'
                | 'stat3LabelAr'
                | 'stat3LabelTr';
              return (
                <div key={num} className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={config.hero?.[valKey] || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setConfig((prev) => ({
                        ...prev,
                        hero: { ...prev.hero, [valKey]: val },
                      }));
                    }}
                    className="w-full text-sm font-mono font-black text-orange-600 bg-slate-50 border border-slate-200 rounded-lg p-2 text-center"
                    placeholder="27+"
                  />
                  <input
                    type="text"
                    value={config.hero?.[lblKey] || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setConfig((prev) => ({
                        ...prev,
                        hero: { ...prev.hero, [lblKey]: val },
                      }));
                    }}
                    className="w-full text-xs bg-white border border-slate-200 rounded-lg p-2 text-center font-medium"
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Hero 4 Showcase Photo Cards (Previously Missing & Hardcoded!) */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-black text-slate-900">
                {isTr ? 'Hero Vitrin Kartları ve Görselleri (4 Kart)' : 'بطاقات الواجهة الأربع وصورها (تظهر بجانب العنوان الرئيسي)'}
              </h4>
              <p className="text-[11px] text-slate-500">
                {isTr
                  ? 'Tüm 4 görsel doğrudan Cloudinary üzerinden sunulur ve buradan anında değiştirilebilir.'
                  : 'جميع الصور الأربع مرفوعة ومربوطة مباشرة بـ Cloudinary ويمكنك تعديل أي صورة أو عنوان من هنا.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {heroShowcaseCards.map((card, idx) => (
              <div key={card.id || idx} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200/70 pb-2">
                  <span className="text-xs font-black text-slate-800">
                    {isTr ? `Vitrin Kartı #${idx + 1}` : `بطاقة الواجهة #${idx + 1}`}
                  </span>
                </div>

                <div className="space-y-2.5">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="text-[10px] font-bold text-slate-500">
                        {isTr ? 'Kart Başlığı' : 'عنوان البطاقة'}
                      </label>
                      {renderMagicWand(
                        `heroCard_${idx}_title`,
                        isTr ? 'Vitrin Kart Başlığı' : `عنوان بطاقة الواجهة #${idx + 1}`,
                        (isTr ? card.titleTr : card.titleAr) || '',
                        (val) => updateHeroShowcaseCard(idx, isTr ? { titleTr: val } : { titleAr: val })
                      )}
                    </div>
                    <input
                      type="text"
                      value={(isTr ? card.titleTr : card.titleAr) || ''}
                      onChange={(e) =>
                        updateHeroShowcaseCard(idx, isTr ? { titleTr: e.target.value } : { titleAr: e.target.value })
                      }
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-bold"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="text-[10px] font-bold text-slate-500">
                        {isTr ? 'Kısa Açıklama' : 'الوصف المختصر'}
                      </label>
                      {renderMagicWand(
                        `heroCard_${idx}_desc`,
                        isTr ? 'Vitrin Kart Açıklaması' : `وصف بطاقة الواجهة #${idx + 1}`,
                        (isTr ? card.descTr : card.descAr) || '',
                        (val) => updateHeroShowcaseCard(idx, isTr ? { descTr: val } : { descAr: val })
                      )}
                    </div>
                    <input
                      type="text"
                      value={(isTr ? card.descTr : card.descAr) || ''}
                      onChange={(e) =>
                        updateHeroShowcaseCard(idx, isTr ? { descTr: e.target.value } : { descAr: e.target.value })
                      }
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      <i className="fas fa-link text-orange-500 me-1"></i>
                      {isTr ? 'Tıklanınca Açılacak Bölüm / Sayfa' : 'عند الضغط على البطاقة — يفتح القسم / الصفحة:'}
                    </label>
                    <select
                      value={card.linkPage && card.linkPage !== 'shop' ? `page:${card.linkPage}` : String(card.targetCatId ?? 0)}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (v.startsWith('page:')) {
                          updateHeroShowcaseCard(idx, { linkPage: v.replace('page:', ''), targetCatId: 0 });
                        } else {
                          updateHeroShowcaseCard(idx, { linkPage: 'shop', targetCatId: Number(v) || 0 });
                        }
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-bold text-slate-800 cursor-pointer"
                    >
                      {renderCategorySelectOptions()}
                      <optgroup label={isTr ? 'Diğer Sayfalar' : 'صفحات أخرى في الموقع'}>
                        <option value="page:portfolio">{isTr ? 'Portföy (Çalışmalarımız)' : 'معرض الأعمال (بعض من أعمالنا)'}</option>
                        <option value="page:about">{isTr ? 'Hakkımızda' : 'من نحن'}</option>
                        <option value="page:contact">{isTr ? 'İletişim' : 'تواصل معنا'}</option>
                      </optgroup>
                    </select>
                  </div>
                </div>

                <ImageReplacer
                  currentUrl={card.imageUrl}
                  imageKey={`hero_card_${idx}`}
                  label={isTr ? `Kart #${idx + 1} Görseli` : `صورة البطاقة #${idx + 1}`}
                  onUpdate={(newUrl) => updateHeroShowcaseCard(idx, { imageUrl: newUrl })}
                  aspectClass="aspect-[4/3]"
                  isUploading={uploadingKey === `hero_card_${idx}`}
                  onDirectUpload={(file) =>
                    handleDirectImageReplace(file, `hero_card_${idx}`, (newUrl) =>
                      updateHeroShowcaseCard(idx, { imageUrl: newUrl })
                    )
                  }
                  isTr={isTr}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ========================================================
          SECTION 2: QUICK CATEGORIES ICON STRIP ("شريط أيقونات التصنيفات")
         ======================================================== */}
      <div id="cms-section-quickCategories" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '02',
          'شريط أيقونات التصنيفات السريعة (الرسومات أسفل الواجهة)',
          'Hızlı Kategori İkon Şeridi',
          'تحكم كامل ببطاقات التصنيفات المرسومة أسفل الواجهة الرئيسية: تعديل الاسم، ربط القسم، الإظهار/الإخفاء، الترتيب، أو استبدال الرسم بصورة مخصصة.',
          'Ana vitrinin altındaki resimli kategori kartlarını yönetin: ad, hedef kategori, sıralama, görünürlük veya özel görsel.',
          'fa-th-large'
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-black text-slate-800">
            {isTr
              ? `Kategori Kartları (${quickCategoriesList.length})`
              : `أيقونات الشريط السريع (${quickCategoriesList.length} تصنيفات)`}
          </h4>
          <button
            type="button"
            onClick={() => {
              const newItem: SiteQuickCategoryItem = {
                id: `qcat_${Date.now()}`,
                titleAr: 'قسم جديد',
                titleTr: 'Yeni Kategori',
                targetCatId: 0,
                isActive: true,
              };
              setQuickCategoriesList([...quickCategoriesList, newItem]);
            }}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <i className="fas fa-plus text-xs"></i>
            <span>{isTr ? 'Yeni Kategori Kartı Ekle' : 'إضافة أيقونة تصنيف جديدة'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {quickCategoriesList.map((item, idx) => (
            <div
              key={item.id || idx}
              className={`rounded-2xl border p-4 space-y-3 transition ${
                item.isActive === false
                  ? 'bg-slate-100/70 border-slate-200 opacity-70'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 pb-2">
                <span className="text-xs font-black text-slate-800">
                  #{idx + 1} {isTr ? item.titleTr || item.titleAr : item.titleAr}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveQuickCategory(idx, -1)}
                    className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 text-[10px] disabled:opacity-30 cursor-pointer"
                    title={isTr ? 'Öne Al' : 'تقديم'}
                  >
                    <i className="fas fa-arrow-right"></i>
                  </button>
                  <button
                    type="button"
                    disabled={idx === quickCategoriesList.length - 1}
                    onClick={() => moveQuickCategory(idx, 1)}
                    className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 text-[10px] disabled:opacity-30 cursor-pointer"
                    title={isTr ? 'Geri Al' : 'تأخير'}
                  >
                    <i className="fas fa-arrow-left"></i>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateQuickCategory(idx, { isActive: item.isActive === false })}
                    className={`px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer ${
                      item.isActive === false
                        ? 'bg-slate-200 text-slate-600'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {item.isActive === false ? (isTr ? 'Gizli' : 'مخفي') : (isTr ? 'Görünür' : 'ظاهر')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickCategoriesList(quickCategoriesList.filter((_, i) => i !== idx))}
                    className="w-7 h-7 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[10px] cursor-pointer"
                    title={isTr ? 'Sil' : 'حذف'}
                  >
                    <i className="fas fa-trash-alt"></i>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">
                    {isTr ? 'Kart Adı' : 'اسم التصنيف الظاهر'}
                  </label>
                  <input
                    type="text"
                    value={(isTr ? item.titleTr : item.titleAr) || ''}
                    onChange={(e) =>
                      updateQuickCategory(idx, isTr ? { titleTr: e.target.value } : { titleAr: e.target.value })
                    }
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-bold"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">
                    <i className="fas fa-link text-orange-500 me-1"></i>
                    {isTr ? 'Bağlı Kategori' : 'القسم المرتبط عند الضغط'}
                  </label>
                  <select
                    value={item.targetCatId}
                    onChange={(e) => updateQuickCategory(idx, { targetCatId: Number(e.target.value) || 0 })}
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-bold text-slate-800 cursor-pointer"
                  >
                    {renderCategorySelectOptions()}
                  </select>
                </div>

                <div className="pt-1">
                  {item.customImageUrl ? (
                    <div className="space-y-2">
                      <ImageReplacer
                        currentUrl={item.customImageUrl}
                        imageKey={`quick_cat_${idx}`}
                        label={isTr ? 'Özel Görsel' : 'صورة مخصصة للأيقونة'}
                        onUpdate={(newUrl) => updateQuickCategory(idx, { customImageUrl: newUrl })}
                        aspectClass="aspect-[4/3]"
                        isUploading={uploadingKey === `quick_cat_${idx}`}
                        onDirectUpload={(file) =>
                          handleDirectImageReplace(file, `quick_cat_${idx}`, (newUrl) =>
                            updateQuickCategory(idx, { customImageUrl: newUrl })
                          )
                        }
                        isTr={isTr}
                      />
                      <button
                        type="button"
                        onClick={() => updateQuickCategory(idx, { customImageUrl: '' })}
                        className="w-full py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-600 cursor-pointer"
                      >
                        <i className="fas fa-undo me-1"></i>
                        <span>{isTr ? 'Varsayılan Çizime Dön' : 'العودة للرسم المخصص الافتراضي'}</span>
                      </button>
                    </div>
                  ) : (
                    <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-dashed border-slate-300 hover:border-orange-400 cursor-pointer transition">
                      <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5">
                        <i className="fas fa-palette text-orange-500"></i>
                        <span>{isTr ? 'Varsayılan İkon Aktif' : 'يستخدم الرسم الاحترافي الافتراضي'}</span>
                      </span>
                      <span className="px-2 py-1 rounded-lg bg-orange-50 text-orange-700 text-[10px] font-black shrink-0">
                        {uploadingKey === `quick_cat_${idx}` ? '...' : (isTr ? 'Görsel Yükle' : 'تبديل بصورة')}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            handleDirectImageReplace(file, `quick_cat_${idx}`, (newUrl) =>
                              updateQuickCategory(idx, { customImageUrl: newUrl })
                            );
                            e.target.value = '';
                          }
                        }}
                      />
                    </label>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ========================================================
          SECTION 3: PROMOTIONAL BANNERS (2 WIDE CARDS BELOW CATEGORIES)
         ======================================================== */}
      <div id="cms-section-promos" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '03',
          'البانرات الإعلانية العريضة (تحت شريط التصنيفات)',
          'Geniş Tanıtım Bannerları',
          'البطاقتان الإعلانيتان العريضتان أسفل أيقونات الأقسام مباشرة — يمكنك تعديل النصوص واستبدال الصور مباشرة على Cloudinary.',
          'Kategori şeridinin hemen altındaki geniş kampanya kartlarını ve Cloudinary görsellerini yönetin.',
          'fa-tags'
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-black text-slate-800">
            {isTr
              ? `Aktif Bannerlar (${(config.promos?.banners || []).length})`
              : `البانرات المعروضة (${(config.promos?.banners || []).length})`}
          </h4>
          <button
            type="button"
            onClick={() => {
              const newBanner: SiteBannerItem = {
                id: `banner_${Date.now()}`,
                titleAr: 'عرض طباعة جديد',
                titleTr: 'Yeni Baskı Kampanyası',
                subtitleAr: 'طباعة فورية وتصميم مخصص بأعلى جودة وبأسعار مصنع مباشرة',
                subtitleTr: 'Doğrudan fabrika fiyatlarıyla yüksek kaliteli baskı çözümleri',
                imageUrl:
                  'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_brosur_kurumsal.jpg',
                buttonTextAr: 'اطلب الآن',
                buttonTextTr: 'Sipariş Ver',
                badgeAr: 'عرض خاص',
                badgeTr: 'Özel Fırsat',
                isActive: true,
                theme: 'orange',
              };
              setConfig((prev) => ({
                ...prev,
                promos: {
                  ...prev.promos,
                  banners: [...(prev.promos?.banners || []), newBanner],
                },
              }));
            }}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <i className="fas fa-plus text-xs"></i>
            <span>{isTr ? 'Yeni Banner Ekle' : 'إضافة بانر جديد'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {(config.promos?.banners || []).map((banner, bIdx) => (
            <div key={banner.id || bIdx} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                  <span className="text-xs font-black text-slate-800">
                    {isTr ? `Banner #${bIdx + 1}` : `بانر #${bIdx + 1}`}
                  </span>
                  <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 ms-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={banner.isActive !== false}
                      onChange={(e) => {
                        const newBanners = [...(config.promos?.banners || [])];
                        newBanners[bIdx] = { ...newBanners[bIdx], isActive: e.target.checked };
                        setConfig((prev) => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                      }}
                      className="w-3.5 h-3.5 text-emerald-600 rounded-xs"
                    />
                    <span>{banner.isActive !== false ? (isTr ? 'Aktif' : 'ظاهر') : (isTr ? 'Gizli' : 'مخفي')}</span>
                  </label>
                </div>

                <div className="flex items-center gap-1.5">
                  {bIdx > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const newBanners = [...(config.promos?.banners || [])];
                        [newBanners[bIdx - 1], newBanners[bIdx]] = [newBanners[bIdx], newBanners[bIdx - 1]];
                        setConfig((prev) => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                      }}
                      className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center justify-center text-[11px] cursor-pointer"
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
                        setConfig((prev) => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                      }}
                      className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center justify-center text-[11px] cursor-pointer"
                    >
                      <i className="fas fa-arrow-down"></i>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const updated = (config.promos?.banners || []).filter((_, idx) => idx !== bIdx);
                      setConfig((prev) => ({ ...prev, promos: { ...prev.promos, banners: updated } }));
                    }}
                    className="text-rose-600 hover:text-rose-800 text-xs font-bold flex items-center gap-1 cursor-pointer px-2 py-1 rounded-lg bg-rose-50 border border-rose-200"
                  >
                    <i className="fas fa-trash-alt text-xs"></i>
                    <span>{isTr ? 'Sil' : 'حذف'}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">
                    {isTr ? 'Banner Başlığı' : 'عنوان البانر'}
                  </label>
                  <input
                    type="text"
                    value={(isTr ? banner.titleTr : banner.titleAr) || ''}
                    onChange={(e) => {
                      const newBanners = [...(config.promos?.banners || [])];
                      newBanners[bIdx] = { ...newBanners[bIdx], [isTr ? 'titleTr' : 'titleAr']: e.target.value };
                      setConfig((prev) => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                    }}
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-bold"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">
                    {isTr ? 'Alt Açıklama' : 'النص الفرعي'}
                  </label>
                  <input
                    type="text"
                    value={(isTr ? banner.subtitleTr : banner.subtitleAr) || ''}
                    onChange={(e) => {
                      const newBanners = [...(config.promos?.banners || [])];
                      newBanners[bIdx] = { ...newBanners[bIdx], [isTr ? 'subtitleTr' : 'subtitleAr']: e.target.value };
                      setConfig((prev) => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                    }}
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">
                    {isTr ? 'Üst Rozet' : 'الشارة العلوية'}
                  </label>
                  <input
                    type="text"
                    value={(isTr ? banner.badgeTr : banner.badgeAr) || ''}
                    onChange={(e) => {
                      const newBanners = [...(config.promos?.banners || [])];
                      newBanners[bIdx] = { ...newBanners[bIdx], [isTr ? 'badgeTr' : 'badgeAr']: e.target.value };
                      setConfig((prev) => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                    }}
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5"
                  />
                </div>
              </div>

              <ImageReplacer
                currentUrl={banner.imageUrl}
                imageKey={`banner_${bIdx}`}
                label={isTr ? 'Banner Görseli' : 'صورة البانر'}
                onUpdate={(newUrl) => {
                  const newBanners = [...(config.promos?.banners || [])];
                  newBanners[bIdx] = { ...newBanners[bIdx], imageUrl: newUrl };
                  setConfig((prev) => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                }}
                aspectClass="aspect-video"
                isUploading={uploadingKey === `banner_${bIdx}`}
                onDirectUpload={(file) =>
                  handleDirectImageReplace(file, `banner_${bIdx}`, (newUrl) => {
                    const newBanners = [...(config.promos?.banners || [])];
                    newBanners[bIdx] = { ...newBanners[bIdx], imageUrl: newUrl };
                    setConfig((prev) => ({ ...prev, promos: { ...prev.promos, banners: newBanners } }));
                  })
                }
                isTr={isTr}
              />
            </div>
          ))}
        </div>
      </div>

      {/* ========================================================
          SECTION 3: MOST REQUESTED / BESTSELLERS (1-TO-1 LIVE CATALOG PICKER)
         ======================================================== */}
      <div id="cms-section-mostRequested" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '04',
          'الأكثر طلباً (مربوط مباشرة بكتالوج المنتجات)',
          'En Çok Satanlar (Katalogla Birebir Senkron)',
          'المنتجات الفعلية الظاهرة في قسم «الأكثر طلباً» على الشاشة الرئيسية — اختر ورتّب المنتجات الجاهزة بصورها الحقيقية من Cloudinary.',
          'Ana sayfadaki "En Çok Satanlar" bölümünde görünen gerçek katalog ürünlerini seçin ve sıralayın.',
          'fa-fire'
        )}

        {/* Section Title, Subtitle & Display Limit */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 bg-slate-50 border border-slate-200 rounded-2xl p-4">
          <div>
            <label className="text-[11px] font-bold text-slate-600 block mb-1">
              {isTr ? 'Bölüm Başlığı' : 'عنوان القسم'}
            </label>
            <input
              type="text"
              value={(isTr ? mostReqControl.titleTr : mostReqControl.titleAr) || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig((prev) => ({
                  ...prev,
                  recommendationsControl: {
                    ...(prev.recommendationsControl || DEFAULT_SITE_CONFIG.recommendationsControl!),
                    mostRequested: {
                      ...mostReqControl,
                      [isTr ? 'titleTr' : 'titleAr']: val,
                    },
                  },
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-bold"
            />
          </div>

          <div className="md:col-span-2">
            <label className="text-[11px] font-bold text-slate-600 block mb-1">
              {isTr ? 'Bölüm Açıklaması' : 'الوصف أسفل العنوان'}
            </label>
            <input
              type="text"
              value={(isTr ? mostReqControl.subtitleTr : mostReqControl.subtitleAr) || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig((prev) => ({
                  ...prev,
                  recommendationsControl: {
                    ...(prev.recommendationsControl || DEFAULT_SITE_CONFIG.recommendationsControl!),
                    mostRequested: {
                      ...mostReqControl,
                      [isTr ? 'subtitleTr' : 'subtitleAr']: val,
                    },
                  },
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5"
            />
          </div>

          <div className="flex items-end gap-3">
            <div className="flex-1">
              <label className="text-[11px] font-bold text-slate-600 block mb-1">
                {isTr ? 'Ürün Sayısı' : 'عدد المنتجات'}
              </label>
              <input
                type="number"
                min={4}
                max={12}
                value={mostReqControl.maxDisplayCount || 8}
                onChange={(e) => {
                  const val = Math.max(4, Math.min(12, parseInt(e.target.value, 10) || 8));
                  setConfig((prev) => ({
                    ...prev,
                    recommendationsControl: {
                      ...(prev.recommendationsControl || DEFAULT_SITE_CONFIG.recommendationsControl!),
                      mostRequested: { ...mostReqControl, maxDisplayCount: val },
                    },
                  }));
                }}
                className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-mono font-black text-center"
              />
            </div>

            <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 pb-2.5 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={mostReqControl.enabled !== false}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setConfig((prev) => ({
                    ...prev,
                    recommendationsControl: {
                      ...(prev.recommendationsControl || DEFAULT_SITE_CONFIG.recommendationsControl!),
                      mostRequested: { ...mostReqControl, enabled: checked },
                    },
                  }));
                }}
                className="w-4 h-4 text-amber-500 rounded-sm"
              />
              <span>{isTr ? 'Aktif' : 'مفعل'}</span>
            </label>
          </div>
        </div>

        {/* Add Product Picker + 1-Click AI Smart Auto-Select */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5 bg-amber-50/70 border border-amber-200 rounded-2xl p-3.5">
          <button
            type="button"
            disabled={autoSelectingBest}
            onClick={handleAutoSelectMostRequested}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white text-xs font-black flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-50 shrink-0"
          >
            <i className={`fas ${autoSelectingBest ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`}></i>
            <span>
              {autoSelectingBest
                ? (isTr ? 'Seçiliyor ve Yayınlanıyor...' : 'جاري الاختيار والنشر...')
                : (isTr ? 'AI ile Otomatik Seç & Yayınla' : 'اختيار تلقائي ذكي ونشر (AI)')}
            </span>
          </button>
          <input
            type="text"
            value={productSearch}
            onChange={(e) => setProductSearch(e.target.value)}
            placeholder={isTr ? 'Katalogda ürün ara...' : 'ابحث لإضافة منتج يدوياً من الكتالوج...'}
            className="lg:w-60 text-xs bg-white border border-amber-300 rounded-xl px-3 py-2.5 font-medium"
          />
          <select
            defaultValue=""
            onChange={(e) => {
              const id = e.target.value;
              if (!id) return;
              if (!currentSelectedSkus.includes(id)) {
                updateMostRequestedSkus([...currentSelectedSkus, id]);
              }
              e.target.value = '';
            }}
            className="flex-1 text-xs bg-white border border-amber-300 rounded-xl p-2.5 font-bold text-slate-800"
          >
            <option value="" disabled>
              {isTr ? '-- Katalogdan ürün ekle (görselli ürünler üstte) --' : '-- اختر منتجاً لإضافته للأكثر طلباً (المنتجات المصوّرة أولاً) --'}
            </option>
            {filteredCatalogOptions.slice(0, 120).map((p) => {
              const hasImg = hasRealProductPhoto(p);
              return (
                <option key={p.id} value={p.id}>
                  {hasImg ? '✓ ' : '○ '}
                  {isTr ? p.nameTr || p.nameAr : p.nameAr} ({p.id})
                </option>
              );
            })}
          </select>
        </div>

        {/* Live Selected Products Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {currentSelectedSkus.slice(0, mostReqControl.maxDisplayCount || 8).map((sku, idx) => {
            const prod = storeProducts.find((p) => p.id === sku || p.sku === sku);
            if (!prod) return null;
            const imgSrc =
              (prod.image && prod.image.trim()) || getProductDefaultImage(prod);
            const hasImg = hasRealProductPhoto(prod);

            return (
              <div
                key={prod.id}
                className="bg-slate-50 border border-slate-200 rounded-2xl p-3 flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-2">
                  <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-white border border-slate-200">
                    <img
                      src={imgSrc}
                      alt={isTr ? prod.nameTr : prod.nameAr}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                    <span className="absolute top-2 start-2 px-2 py-0.5 rounded-md bg-slate-900/85 text-amber-400 text-[10px] font-mono font-black">
                      #{idx + 1}
                    </span>
                    <span
                      className={`absolute top-2 end-2 px-2 py-0.5 rounded-md text-[10px] font-black ${
                        hasImg
                          ? 'bg-emerald-600 text-white'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      {hasImg ? 'Cloudinary ✓' : (isTr ? 'Görsel Yok' : 'بدون صورة')}
                    </span>
                  </div>

                  <p className="text-xs font-black text-slate-900 line-clamp-2 leading-snug">
                    {isTr ? prod.nameTr || prod.nameAr : prod.nameAr}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                    <span>{prod.id}</span>
                    {prod.price ? <span className="font-bold text-orange-600">{prod.price} ₺</span> : null}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200/70">
                  <div className="flex items-center gap-1">
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const arr = [...currentSelectedSkus];
                          [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                          updateMostRequestedSkus(arr);
                        }}
                        className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center justify-center text-[11px] cursor-pointer"
                      >
                        <i className="fas fa-arrow-right"></i>
                      </button>
                    )}
                    {idx < currentSelectedSkus.length - 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const arr = [...currentSelectedSkus];
                          [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]];
                          updateMostRequestedSkus(arr);
                        }}
                        className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center justify-center text-[11px] cursor-pointer"
                      >
                        <i className="fas fa-arrow-left"></i>
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => updateMostRequestedSkus(currentSelectedSkus.filter((s) => s !== prod.id))}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[11px] font-bold cursor-pointer"
                  >
                    <i className="fas fa-trash-alt me-1"></i>
                    <span>{isTr ? 'Kaldır' : 'إزالة'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ========================================================
          SECTION 4: PORTFOLIO SHOWCASE ("بعض من أعمالنا")
         ======================================================== */}
      <div id="cms-section-portfolio" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '05',
          'بعض من أعمالنا (معرض الأعمال المنفذة)',
          'Bazı Çalışmalarımız (Portföy)',
          'مشاريع المعرض الحقيقية المعروضة في الشاشة الرئيسية — يمكنك إضافة مشروع جديد، تعديله، أو رفع صورته مباشرة على Cloudinary.',
          'Ana sayfada sergilenen projeleri yönetin ve görsellerini doğrudan Cloudinary\'ye yükleyin.',
          'fa-images'
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-black text-slate-800">
            {isTr
              ? `Yayınlanan Projeler (${livePortfolioItems.length})`
              : `المشاريع المنشورة (${livePortfolioItems.length} مشاريع — اختصار مباشر من معرض الأعمال)`}
          </h4>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={autoSelectingPortfolio || livePortfolioItems.length === 0}
              onClick={handleAutoSelectPortfolio}
              className="px-3.5 py-2 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <i className={`fas ${autoSelectingPortfolio ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'} text-xs`}></i>
              <span>
                {autoSelectingPortfolio
                  ? (isTr ? 'Yayınlanıyor...' : 'جاري الاختيار والنشر...')
                  : (isTr ? 'En İyileri Otomatik Yayınla' : 'اختيار تلقائي ذكي ونشر (AI)')}
              </span>
            </button>
            <button
              type="button"
              onClick={async () => {
                const newPort: PortfolioItem = {
                  id: `port-${Date.now()}`,
                  titleAr: 'مشروع إعلاني جديد',
                  titleTr: 'Yeni Reklam Projesi',
                  descAr: 'تصميم وتصنيع وتركيب احترافي تم تنفيذه بأعلى معايير الجودة في ورشتنا.',
                  descTr: 'Atölyemizde en yüksek kalite standartlarında üretilen profesyonel reklam projesi.',
                  imageUrl:
                    'https://res.cloudinary.com/sn4easxh/image/upload/f_webp,q_auto/v1796471151/alaa_reklam/catalog/categories/prod_tabela_signage.jpg',
                  category: 'signage',
                  tags: ['لوحات مضيئة', 'حروف بارزة'],
                  featured: true,
                  clientName: isTr ? 'Kurumsal Müşteri' : 'عميل مميز',
                  createdAt: new Date().toISOString().split('T')[0],
                };
                setLivePortfolioItems((prev) => [newPort, ...prev]);
                setSavingPortfolioId(newPort.id);
                try {
                  await savePortfolioItemToFirestore(newPort);
                  initialPortfolioRef.current[newPort.id] = { ...newPort };
                  setSaveStatus({
                    type: 'success',
                    message: isTr ? 'Yeni proje eklendi!' : 'تمت إضافة المشروع الجديد بنجاح!',
                  });
                } finally {
                  setSavingPortfolioId(null);
                }
              }}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <i className="fas fa-plus text-xs"></i>
              <span>{isTr ? 'Yeni Proje Ekle' : 'إضافة مشروع جديد'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {livePortfolioItems.map((port, pIdx) => (
            <div key={port.id || pIdx} className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/60 pb-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-black text-slate-800 truncate">
                    #{pIdx + 1} {isTr ? port.titleTr || port.titleAr : port.titleAr}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const updatedItem = { ...port, featured: !port.featured };
                      setLivePortfolioItems((prev) => prev.map((it, idx) => (idx === pIdx ? updatedItem : it)));
                      await savePortfolioItemToFirestore(updatedItem);
                    }}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-black cursor-pointer transition ${
                      port.featured
                        ? 'bg-amber-100 text-amber-800 border border-amber-300'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    <i className="fas fa-star me-1 text-[9px]"></i>
                    {port.featured ? (isTr ? 'Ana Sayfada' : 'مميز بالرئيسية') : (isTr ? 'Normal' : 'عادي')}
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={savingPortfolioId === port.id}
                    onClick={() => handleSavePortfolioItem(pIdx, port)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50 flex items-center gap-1"
                  >
                    <i className="fas fa-save text-[10px]"></i>
                    <span>
                      {savingPortfolioId === port.id
                        ? (isTr ? 'Kaydediliyor...' : 'جاري الحفظ...')
                        : (isTr ? 'Kaydet' : 'حفظ المشروع')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deletePortfolioItemFromFirestore(port.id);
                      setLivePortfolioItems((prev) => prev.filter((it) => it.id !== port.id));
                      setSaveStatus({
                        type: 'success',
                        message: isTr ? 'Proje silindi.' : 'تم حذف المشروع بنجاح.',
                      });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[11px] font-bold cursor-pointer flex items-center gap-1"
                  >
                    <i className="fas fa-trash-alt text-[10px]"></i>
                    <span>{isTr ? 'Sil' : 'حذف'}</span>
                  </button>
                </div>
              </div>

              {/* AI Quick Writer */}
              {(() => {
                const aiKey = port.id || `port_${pIdx}`;
                const isBusy = generatingPortfolioAiKey === aiKey;
                return (
                  <div className="bg-orange-50/70 border border-orange-200/90 rounded-xl p-3 space-y-2">
                    <label className="text-[11px] font-black text-orange-800 flex items-center gap-1.5">
                      <i className="fas fa-wand-magic-sparkles text-orange-600"></i>
                      <span>
                        {isTr
                          ? 'Kısa not yazın, açıklama otomatik hazırlansın:'
                          : 'اكتب ملاحظة سريعة عن المشروع لتجهيز الوصف وحفظه تلقائياً:'}
                      </span>
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={portfolioAiBriefs[aiKey] || ''}
                        onChange={(e) => setPortfolioAiBriefs((prev) => ({ ...prev, [aiKey]: e.target.value }))}
                        placeholder={isTr ? 'Örn: Işıklı altın krom kutu harf tabela...' : 'مثال: أرمة كروم ذهبي مضيئة لمطعم...'}
                        className="flex-1 text-xs bg-white border border-orange-200 rounded-lg px-2.5 py-2 text-slate-800"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleGenerateCmsPortfolioAI(pIdx, port)}
                        className="px-3 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-black flex items-center justify-center gap-1.5 shrink-0 transition disabled:opacity-60 cursor-pointer"
                      >
                        <i className={`fas ${isBusy ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`}></i>
                        <span>{isBusy ? (isTr ? 'Yazılıyor...' : 'جاري الصياغة...') : (isTr ? 'Otomatik Yaz' : 'صياغة تلقائية')}</span>
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Single-Language Fields Only */}
              <div className="space-y-2.5">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">
                    {isTr ? 'Proje Başlığı' : 'عنوان المشروع'}
                  </label>
                  <input
                    type="text"
                    value={(isTr ? port.titleTr : port.titleAr) || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLivePortfolioItems((prev) =>
                        prev.map((it, idx) =>
                          idx === pIdx ? { ...it, [isTr ? 'titleTr' : 'titleAr']: val } : it
                        )
                      );
                    }}
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-bold"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      {isTr ? 'Kategori' : 'التصنيف'}
                    </label>
                    <select
                      value={port.category || 'signage'}
                      onChange={(e) => {
                        const val = e.target.value as PortfolioItem['category'];
                        setLivePortfolioItems((prev) =>
                          prev.map((it, idx) => (idx === pIdx ? { ...it, category: val } : it))
                        );
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-bold"
                    >
                      <option value="signage">{isTr ? 'Tabela & Cephe' : 'اللوحات والأرمات والواجهات'}</option>
                      <option value="printing">{isTr ? 'Kurumsal Baskı' : 'المطبوعات والهوية التجارية'}</option>
                      <option value="packaging">{isTr ? 'Ambalaj & Kutu' : 'العلب والأكياس والتغليف'}</option>
                      <option value="vehicles">{isTr ? 'Araç Giydirme' : 'تغليف المركبات والأساطيل'}</option>
                      <option value="exhibitions">{isTr ? 'Fuar & Stand' : 'المعارض والستاندات'}</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      {isTr ? 'Müşteri / Kurum' : 'اسم العميل / الجهة'}
                    </label>
                    <input
                      type="text"
                      value={port.clientName || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setLivePortfolioItems((prev) =>
                          prev.map((it, idx) => (idx === pIdx ? { ...it, clientName: val } : it))
                        );
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">
                    {isTr ? 'Proje Açıklaması' : 'وصف المشروع'}
                  </label>
                  <textarea
                    rows={2}
                    value={(isTr ? port.descTr : port.descAr) || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLivePortfolioItems((prev) =>
                        prev.map((it, idx) =>
                          idx === pIdx ? { ...it, [isTr ? 'descTr' : 'descAr']: val } : it
                        )
                      );
                    }}
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5"
                  />
                </div>
              </div>

              <ImageReplacer
                currentUrl={port.imageUrl}
                imageKey={`port_${pIdx}`}
                label={isTr ? 'Proje Görseli' : 'صورة المشروع'}
                onUpdate={(newUrl) => {
                  setLivePortfolioItems((prev) =>
                    prev.map((it, idx) => (idx === pIdx ? { ...it, imageUrl: newUrl } : it))
                  );
                }}
                aspectClass="aspect-video"
                isUploading={uploadingKey === `port_${pIdx}`}
                onDirectUpload={(file) => {
                  const aiKey = port.id || `port_${pIdx}`;
                  compressCmsImageForAI(file)
                    .then((img) => setPortfolioAiImages((prev) => ({ ...prev, [aiKey]: img })))
                    .catch(() => {});
                  handleDirectImageReplace(file, `port_${pIdx}`, async (newUrl) => {
                    const updatedItem = { ...port, imageUrl: newUrl };
                    setLivePortfolioItems((prev) =>
                      prev.map((it, idx) => (idx === pIdx ? updatedItem : it))
                    );
                    await savePortfolioItemToFirestore(updatedItem);
                  });
                }}
                isTr={isTr}
              />
            </div>
          ))}
        </div>
      </div>

      {/* ========================================================
          SECTION 5: HOW WE WORK ("كيف نعمل؟ من الفكرة إلى التسليم")
         ======================================================== */}
      <div id="cms-section-journey" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '06',
          'كيف نعمل؟ (من الفكرة إلى التسليم)',
          'Nasıl Çalışıyoruz? (Fikirden Teslime)',
          'خطوات تنفيذ الطلب الظاهرة في الصفحة الرئيسية — إضافة، ترتيب، تعديل، أو حذف أي خطوة.',
          'Ana sayfada görünen sipariş ve üretim adımlarını düzenleyin.',
          'fa-route'
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-500">
            {isTr
              ? `Toplam Adım: ${(config.journey?.steps || []).length}`
              : `عدد الخطوات: ${(config.journey?.steps || []).length}`}
          </span>
          <button
            type="button"
            onClick={() => {
              const nextStepNum = (config.journey?.steps || []).length + 1;
              const newStep: SiteJourneyStep = {
                id: `step_${Date.now()}`,
                stepNumber: `0${nextStepNum}`,
                titleAr: 'خطوة تنفيذ جديدة',
                titleTr: 'Yeni Süreç Adımı',
                descAr: 'وصف واضح لما يتم إنجازه في هذه المرحلة لضمان أعلى جودة.',
                descTr: 'Bu aşamada yapılan işlemlerin kısa açıklaması.',
                icon: 'fa-check-circle',
              };
              setConfig((prev) => ({
                ...prev,
                journey: {
                  ...prev.journey,
                  steps: [...(prev.journey?.steps || []), newStep],
                },
              }));
            }}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <i className="fas fa-plus text-xs"></i>
            <span>{isTr ? 'Yeni Adım Ekle' : 'إضافة خطوة جديدة'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {(config.journey?.steps || []).map((step, sIdx) => (
            <div key={step.id || sIdx} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-amber-500 text-slate-950 font-mono font-black text-xs flex items-center justify-center">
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
                        setConfig((prev) => ({ ...prev, journey: { ...prev.journey, steps: newSteps } }));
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
                        setConfig((prev) => ({ ...prev, journey: { ...prev.journey, steps: newSteps } }));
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
                      setConfig((prev) => ({ ...prev, journey: { ...prev.journey, steps: updated } }));
                    }}
                    className="text-rose-500 hover:text-rose-700 text-xs font-bold cursor-pointer px-1.5 py-0.5 rounded-md bg-rose-50 border border-rose-200"
                  >
                    <i className="fas fa-trash-alt"></i>
                  </button>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">
                  {isTr ? 'Adım Başlığı' : 'عنوان الخطوة'}
                </label>
                <input
                  type="text"
                  value={(isTr ? step.titleTr : step.titleAr) || ''}
                  onChange={(e) => {
                    const newSteps = [...(config.journey?.steps || [])];
                    newSteps[sIdx] = { ...newSteps[sIdx], [isTr ? 'titleTr' : 'titleAr']: e.target.value };
                    setConfig((prev) => ({ ...prev, journey: { ...prev.journey, steps: newSteps } }));
                  }}
                  className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-bold"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">
                  {isTr ? 'Açıklama' : 'الشرح والتفاصيل'}
                </label>
                <textarea
                  rows={3}
                  value={(isTr ? step.descTr : step.descAr) || ''}
                  onChange={(e) => {
                    const newSteps = [...(config.journey?.steps || [])];
                    newSteps[sIdx] = { ...newSteps[sIdx], [isTr ? 'descTr' : 'descAr']: e.target.value };
                    setConfig((prev) => ({ ...prev, journey: { ...prev.journey, steps: newSteps } }));
                  }}
                  className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ========================================================
          SECTION 6: TESTIMONIALS ("ماذا يقول عملاؤنا")
         ======================================================== */}
      <div id="cms-section-testimonials" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '07',
          'ماذا يقول عملاؤنا (التقييمات الحقيقية)',
          'Müşterilerimiz Ne Diyor? (Yorumlar)',
          'إدارة آراء وتقييمات العملاء المعروضة في الصفحة الرئيسية — إضافة، تعديل، وحذف فوري.',
          'Ana sayfada görünen gerçek müşteri yorumlarını ekleyin, düzenleyin veya silin.',
          'fa-comments'
        )}

        {/* Pending Customer Reviews Moderation Queue */}
        {(() => {
          const pendingReviews = liveStoreReviews.filter((r) => r.moderationStatus === 'pending');
          if (pendingReviews.length === 0) return null;
          return (
            <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-8 h-8 rounded-xl bg-orange-600 text-white flex items-center justify-center text-sm shadow-xs">
                    <i className="fas fa-bell"></i>
                  </span>
                  <div>
                    <h4 className="text-xs sm:text-sm font-black text-amber-950">
                      {isTr
                        ? `Onay Bekleyen Müşteri Yorumları (${pendingReviews.length})`
                        : `تقييمات عملاء جديدة بانتظار موافقتك للنشر (${pendingReviews.length})`}
                    </h4>
                    <p className="text-[11px] text-amber-800">
                      {isTr
                        ? 'Bu yorumlar siz onaylayana kadar sitede görünmez.'
                        : 'لا تظهر هذه التقييمات لزوار الموقع إلا بعد ضغطك على «موافقة ونشر».'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pendingReviews.map((rev) => (
                  <div key={rev.id} className="bg-white border border-amber-200 rounded-xl p-3.5 space-y-2.5 shadow-2xs">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-black text-slate-900">{rev.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {[rev.role, rev.serviceName, rev.date].filter(Boolean).join(' • ')}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-lg bg-amber-100 text-amber-800 text-xs font-mono font-black">
                        ★ {rev.rating || 5}/5
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                      “{rev.comment}”
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={savingReviewId === rev.id}
                        onClick={async () => {
                          setSavingReviewId(rev.id);
                          try {
                            const approvedRev: StoredProductReview = { ...rev, moderationStatus: 'approved' };
                            await saveStoreReviewByAdmin(approvedRev);
                            setLiveStoreReviews((prev) =>
                              prev.map((r) => (r.id === rev.id ? approvedRev : r))
                            );
                            setSaveStatus({
                              type: 'success',
                              message: isTr
                                ? `"${rev.name}" yorumu onaylandı ve yayınlandı!`
                                : `تمت الموافقة ونشر تقييم "${rev.name}" على الموقع بنجاح!`,
                            });
                          } finally {
                            setSavingReviewId(null);
                          }
                        }}
                        className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <i className="fas fa-check"></i>
                        <span>{isTr ? 'Onayla ve Yayınla' : 'موافقة ونشر على الموقع'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteProductReviewFromFirestore(rev.id);
                          setLiveStoreReviews((prev) => prev.filter((r) => r.id !== rev.id));
                          setSaveStatus({
                            type: 'success',
                            message: isTr ? 'Yorum reddedildi ve silindi.' : 'تم رفض التقييم وحذفه.',
                          });
                        }}
                        className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer"
                      >
                        <i className="fas fa-times me-1"></i>
                        <span>{isTr ? 'Reddet' : 'رفض وحذف'}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="text-xs font-black text-slate-800">
            {(() => {
              const publishedCount = liveStoreReviews.filter(
                (r) => r.moderationStatus !== 'pending' && r.moderationStatus !== 'rejected'
              ).length;
              return isTr
                ? `Yayınlanmış Yorumlar (${publishedCount})`
                : `التقييمات المنشورة حالياً (${publishedCount} تقييم)`;
            })()}
          </h4>
          <button
            type="button"
            onClick={async () => {
              const newRev: StoredProductReview = {
                id: `rev_${Date.now()}`,
                productId: 'STORE_GENERAL',
                userId: 'admin_added',
                name: isTr ? 'Yeni Müşteri' : 'عميل جديد',
                role: isTr ? 'Şirket / Mağaza' : 'شركة / متجر',
                serviceName: isTr ? 'Tabela & Kurumsal Baskı' : 'مطبوعات ولوحات إعلانية',
                city: isTr ? 'Mersin' : 'مرسين',
                rating: 5,
                comment: isTr
                  ? 'Mükemmel kalite ve zamanında teslimat, teşekkürler.'
                  : 'جودة ممتازة والتزام تام بالمواعيد، شكراً لفريق علاء ريكلام.',
                date: new Date().toISOString().split('T')[0],
                moderationStatus: 'approved',
              };
              setSavingReviewId(newRev.id);
              try {
                await saveStoreReviewByAdmin(newRev);
                setSaveStatus({
                  type: 'success',
                  message: isTr ? 'Yeni yorum kaydedildi!' : 'تمت إضافة التقييم الجديد بنجاح!',
                });
              } finally {
                setSavingReviewId(null);
              }
            }}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <i className="fas fa-plus text-xs"></i>
            <span>{isTr ? 'Yeni Yorum Ekle' : 'إضافة تقييم جديد'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {liveStoreReviews
            .filter((r) => r.moderationStatus !== 'pending' && r.moderationStatus !== 'rejected')
            .map((rev) => (
            <div key={rev.id} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-200/70 pb-2">
                <div className="flex items-center gap-1 text-amber-500 text-xs">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() =>
                        setLiveStoreReviews((prev) =>
                          prev.map((r) => (r.id === rev.id ? { ...r, rating: star } : r))
                        )
                      }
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
                          message: isTr ? 'Yorum güncellendi!' : `تم حفظ تقييم "${rev.name}" بنجاح!`,
                        });
                      } finally {
                        setSavingReviewId(null);
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    {savingReviewId === rev.id ? (isTr ? 'Kaydediliyor...' : 'جاري...') : (isTr ? 'Kaydet' : 'حفظ')}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteProductReviewFromFirestore(rev.id);
                      setLiveStoreReviews((prev) => prev.filter((r) => r.id !== rev.id));
                      setSaveStatus({
                        type: 'success',
                        message: isTr ? 'Yorum silindi.' : 'تم حذف التقييم بنجاح.',
                      });
                    }}
                    className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[11px] font-bold cursor-pointer"
                  >
                    <i className="fas fa-trash-alt text-[10px]"></i>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                    {isTr ? 'İsim' : 'اسم العميل'}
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
                    {isTr ? 'Unvan' : 'الصفة / النشاط'}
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
                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-0.5">
                    {isTr ? 'Hizmet' : 'الخدمة'}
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
                    {isTr ? 'Şehir' : 'المدينة'}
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
                    {isTr ? 'Tarih' : 'التاريخ'}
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
                  {isTr ? 'Yorum' : 'نص التقييم'}
                </label>
                <textarea
                  rows={2}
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

      {/* ========================================================
          SECTION 7: FAQ ("الأسئلة الشائعة حول الطباعة والطلب")
         ======================================================== */}
      <div id="cms-section-faq" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '08',
          'الأسئلة الشائعة حول الطباعة والطلب',
          'Sıkça Sorulan Sorular (SSS)',
          'إدارة الأسئلة والأجوبة الظاهرة في أسفل الصفحة الرئيسية — اكتب بلغتك والترجمة للغة الأخرى تتم تلقائياً عند الحفظ.',
          'Ana sayfadaki sıkça sorulan soruları ve cevapları düzenleyin.',
          'fa-question-circle'
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h4 className="text-xs font-black text-slate-800">
            {isTr
              ? `Soru Listesi (${(config.faq?.items || []).length} Soru)`
              : `قائمة الأسئلة الشائعة (${(config.faq?.items || []).length} سؤال)`}
          </h4>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setConfig((prev) => ({
                  ...prev,
                  faq: {
                    ...prev.faq,
                    items: DEFAULT_PRODUCT_FAQS.map((item) => ({ ...item })),
                  },
                }));
              }}
              className="px-3.5 py-2 bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <i className="fas fa-magic text-xs"></i>
              <span>
                {isTr
                  ? `Hazır Soru Paketi (${DEFAULT_PRODUCT_FAQS.length})`
                  : `تعبئة الأسئلة الافتراضية (${DEFAULT_PRODUCT_FAQS.length})`}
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
                  aTr: 'Müşteri için detaylı ve net cevap.',
                };
                setConfig((prev) => ({
                  ...prev,
                  faq: {
                    ...prev.faq,
                    items: [...(prev.faq?.items || []), newFaq],
                  },
                }));
              }}
              className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <i className="fas fa-plus text-xs"></i>
              <span>{isTr ? 'Yeni Soru Ekle' : 'إضافة سؤال جديد'}</span>
            </button>
          </div>
        </div>

        <div className="space-y-3.5">
          {(config.faq?.items || []).map((faqItem, fIdx) => (
            <div key={faqItem.id || fIdx} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
                <span className="text-xs font-black text-slate-800">
                  {isTr ? `Soru #${fIdx + 1}` : `سؤال #${fIdx + 1}`}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={fIdx === 0}
                    onClick={() => {
                      const items = [...(config.faq?.items || [])];
                      if (fIdx <= 0) return;
                      [items[fIdx - 1], items[fIdx]] = [items[fIdx], items[fIdx - 1]];
                      setConfig((prev) => ({ ...prev, faq: { ...prev.faq, items } }));
                    }}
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
                      setConfig((prev) => ({ ...prev, faq: { ...prev.faq, items } }));
                    }}
                    className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:border-slate-400 disabled:opacity-40 text-slate-600 flex items-center justify-center text-[11px] cursor-pointer"
                  >
                    <i className="fas fa-arrow-down"></i>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const updated = (config.faq?.items || []).filter((_, idx) => idx !== fIdx);
                      setConfig((prev) => ({ ...prev, faq: { ...prev.faq, items: updated } }));
                    }}
                    className="w-7 h-7 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-rose-500 hover:text-rose-700 flex items-center justify-center text-xs cursor-pointer"
                  >
                    <i className="fas fa-trash-alt"></i>
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">
                    {isTr ? 'Soru' : 'نص السؤال'}
                  </label>
                  <input
                    type="text"
                    value={(isTr ? faqItem.qTr : faqItem.qAr) || ''}
                    onChange={(e) => {
                      const newFaqs = [...(config.faq?.items || [])];
                      newFaqs[fIdx] = { ...newFaqs[fIdx], [isTr ? 'qTr' : 'qAr']: e.target.value };
                      setConfig((prev) => ({ ...prev, faq: { ...prev.faq, items: newFaqs } }));
                    }}
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-bold"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">
                    {isTr ? 'Cevap' : 'نص الإجابة'}
                  </label>
                  <textarea
                    rows={2}
                    value={(isTr ? faqItem.aTr : faqItem.aAr) || ''}
                    onChange={(e) => {
                      const newFaqs = [...(config.faq?.items || [])];
                      newFaqs[fIdx] = { ...newFaqs[fIdx], [isTr ? 'aTr' : 'aAr']: e.target.value };
                      setConfig((prev) => ({ ...prev, faq: { ...prev.faq, items: newFaqs } }));
                    }}
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 leading-relaxed"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ========================================================
          SECTION 8: FOOTER, CONTACT, SOCIAL & LEGAL POLICIES
         ======================================================== */}
      <div id="cms-section-footerSocial" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '09',
          'الفوتر، بيانات التواصل، والسياسات القانونية',
          'Altbilgi, İletişim ve Yasal Politikalar',
          'نبذة الشركة، أرقام الهاتف والواتساب، العنوان، روابط التواصل الاجتماعي، ونصوص السياسات القانونية في أسفل الموقع.',
          'Şirket tanıtımı, iletişim bilgileri, sosyal medya bağlantıları ve yasal sözleşmeler.',
          'fa-address-book'
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1 md:col-span-3">
            <label className="text-[11px] font-bold text-slate-700 block">
              {isTr ? 'Altbilgi Şirket Tanıtım Metni' : 'نبذة تعريفية عن الشركة في الفوتر'}
            </label>
            <textarea
              rows={2}
              value={(isTr ? config.footerSocial?.aboutTextTr : config.footerSocial?.aboutTextAr) || ''}
              onChange={(e) => {
                const val = e.target.value;
                setConfig((prev) => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), [isTr ? 'aboutTextTr' : 'aboutTextAr']: val },
                }));
              }}
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              {isTr ? 'Telefon Numarası' : 'رقم الهاتف الرسمي'}
            </label>
            <input
              type="text"
              dir="ltr"
              value={config.footerSocial?.phone || ''}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), phone: e.target.value },
                }))
              }
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-mono text-left"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              {isTr ? 'WhatsApp Numarası' : 'رقم الواتساب (بدون +)'}
            </label>
            <input
              type="text"
              dir="ltr"
              value={config.footerSocial?.whatsapp || ''}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), whatsapp: e.target.value },
                }))
              }
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-mono text-emerald-600 text-left"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              {isTr ? 'E-posta' : 'البريد الإلكتروني'}
            </label>
            <input
              type="email"
              dir="ltr"
              value={config.footerSocial?.email || ''}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), email: e.target.value },
                }))
              }
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-mono text-left"
            />
          </div>

          <div className="md:col-span-2">
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              {isTr ? 'Adres' : 'العنوان الجغرافي'}
            </label>
            <input
              type="text"
              value={config.footerSocial?.address || ''}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), address: e.target.value },
                }))
              }
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              {isTr ? 'Google Harita Linki' : 'رابط خريطة جوجل'}
            </label>
            <input
              type="url"
              dir="ltr"
              value={config.footerSocial?.mapsUrl || ''}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), mapsUrl: e.target.value },
                }))
              }
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-mono text-blue-600 text-left"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              <i className="fab fa-instagram text-pink-600 me-1"></i>
              <span>Instagram</span>
            </label>
            <input
              type="url"
              dir="ltr"
              value={config.footerSocial?.instagramUrl || ''}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), instagramUrl: e.target.value },
                }))
              }
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-mono text-left"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              <i className="fab fa-facebook text-blue-600 me-1"></i>
              <span>Facebook</span>
            </label>
            <input
              type="url"
              dir="ltr"
              value={config.footerSocial?.facebookUrl || ''}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), facebookUrl: e.target.value },
                }))
              }
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-mono text-left"
            />
          </div>

          <div>
            <label className="text-[11px] font-bold text-slate-700 block mb-1">
              <i className="fab fa-tiktok text-slate-900 me-1"></i>
              <span>TikTok</span>
            </label>
            <input
              type="url"
              dir="ltr"
              value={config.footerSocial?.tiktokUrl || ''}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  footerSocial: { ...(prev.footerSocial || {}), tiktokUrl: e.target.value },
                }))
              }
              className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5 font-mono text-left"
            />
          </div>
        </div>

        {/* Legal Policies Grid (Single-Language Only) */}
        <div id="cms-section-legalDocs" className="pt-4 border-t border-slate-200 space-y-4">
          <h4 className="text-xs font-black text-slate-900 flex items-center gap-2">
            <i className="fas fa-scale-balanced text-amber-500"></i>
            <span>{isTr ? 'Yasal Sözleşmeler ve Politikalar' : 'الشروط والسياسات القانونية (روابط الفوتر)'}</span>
          </h4>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(
              [
                { key: 'privacy', icon: 'fa-user-shield', ar: '1. سياسة الخصوصية', tr: '1. Gizlilik Politikası' },
                { key: 'terms', icon: 'fa-file-contract', ar: '2. شروط الاستخدام', tr: '2. Kullanım Koşulları' },
                { key: 'sales', icon: 'fa-handshake', ar: '3. عقد البيع عن بعد', tr: '3. Mesafeli Satış Sözleşmesi' },
                { key: 'return', icon: 'fa-undo-alt', ar: '4. سياسة الإرجاع والضمان', tr: '4. İade ve İptal Şartları' },
              ] as const
            ).map((doc) => {
              const fieldKey = isTr ? 'contentTr' : 'contentAr';
              return (
                <div key={doc.key} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
                  <h5 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                    <i className={`fas ${doc.icon} text-amber-500`}></i>
                    <span>{isTr ? doc.tr : doc.ar}</span>
                  </h5>
                  <textarea
                    rows={4}
                    value={config.legalDocs?.[doc.key]?.[fieldKey] || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setConfig((prev) => ({
                        ...prev,
                        legalDocs: {
                          ...prev.legalDocs,
                          [doc.key]: {
                            ...(prev.legalDocs?.[doc.key] || {}),
                            [fieldKey]: val,
                          },
                        },
                      }));
                    }}
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl p-3"
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Floating Bottom Save Bar */}
      <div className="fixed bottom-6 left-1/2 transform -translate-x-1/2 z-40 bg-slate-950/90 backdrop-blur-md text-white px-6 py-3.5 rounded-full shadow-2xl border border-slate-800 flex items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping"></span>
          <span className="text-xs font-black hidden sm:inline">
            {isTr ? 'Ana Sayfa Editörü' : 'محرر الصفحة الرئيسية'}
          </span>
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
              <span>{isTr ? 'Kaydediliyor...' : 'جاري الحفظ...'}</span>
            </>
          ) : (
            <>
              <i className="fas fa-save"></i>
              <span>{isTr ? 'Tümünü Kaydet' : 'حفظ كافة التغييرات'}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
