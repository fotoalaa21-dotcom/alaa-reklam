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
  SiteFooterSocialConfig
} from '../types';
import { 
  getSiteConfigFromFirestore, 
  saveSiteConfigToFirestore, 
  DEFAULT_SITE_CONFIG 
} from '../firebaseService';
import { uploadToCloudinary } from '../utils/cloudinary';
import { authFetch } from '../utils/authFetch';

interface AdminHomePageCMSProps {
  lang: Lang;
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
            <i className="fas fa-external-link-alt text-[9px]"></i>
            <span>{isAr ? 'عرض بالحجم الكامل' : 'Tam Boyut'}</span>
          </a>
        )}
      </div>

      <div className="relative group rounded-xl overflow-hidden border border-slate-200 bg-slate-900/5 flex items-center justify-center min-h-[120px]">
        {currentUrl ? (
          <img 
            src={currentUrl} 
            alt={label} 
            className={`w-full ${aspectClass} object-cover rounded-xl transition group-hover:opacity-90`}
          />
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

export const AdminHomePageCMS: React.FC<AdminHomePageCMSProps> = ({ lang }) => {
  const isAr = lang === 'ar';

  const [config, setConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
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

  // Active section for sticky jump navigation
  const [activeSectionId, setActiveSectionId] = useState<string>('hero');

  // Load config on mount
  useEffect(() => {
    let isMounted = true;
    getSiteConfigFromFirestore()
      .then((data) => {
        if (isMounted) {
          setConfig(data);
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
      setConfig(DEFAULT_SITE_CONFIG);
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
      alert(isAr ? 'فشل رفع الصورة للسحابة، يرجى المحاولة مرة أخرى.' : 'Resim yüklenemedi, lütfen tekrar deneyin.');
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
      alert(isAr ? 'حدث خطأ أثناء الترجمة الجماعية.' : 'Toplu çeviri sırasında bir hata oluştu.');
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
              className="px-3.5 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 text-xs font-black transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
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
            <span className="text-slate-400 text-[11px] font-black pl-1">{isAr ? 'الانتقال السريع:' : 'Hızlı Geçiş:'}</span>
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
          {/* Top Announcement */}
          <div className="space-y-1.5 md:col-span-2 bg-slate-50 p-4 rounded-2xl border border-slate-200/60">
            <label className="text-xs font-bold text-slate-700 block">
              {isAr ? 'شريط الإعلان العلوي (بالعربية)' : 'Üst Duyuru Metni (Arapça)'}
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
                  {isAr ? 'الترجمة التركية (تتولد تلقائياً بالذكاء الاصطناعي أو يمكن تعديلها):' : 'Türkçe Çeviri:'}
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

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {(config.stats?.stats || []).map((stat, idx) => (
            <div key={stat.id || idx} className="bg-slate-50 border border-slate-200/70 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black text-amber-600 font-mono">#{idx + 1}</span>
                <i className={`fas ${stat.icon || 'fa-award'} text-slate-400`}></i>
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

              {showTurkishOverrides['stats'] && (
                <div>
                  <label className="text-[10px] font-bold text-slate-400 block mb-1">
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
                    className="w-full text-xs bg-slate-100 border border-slate-200 rounded-xl p-2 text-slate-600"
                  />
                </div>
              )}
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
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black text-slate-800">
              {isAr ? 'قائمة بانرات العروض الكبيرة (Promo Banners)' : 'Büyük Tanıtım Bannerları'}
            </h4>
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
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <i className="fas fa-plus text-xs"></i>
              <span>{isAr ? 'إضافة بانر جديد' : 'Yeni Banner Ekle'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {(config.promos?.banners || []).map((banner, bIdx) => (
              <div key={banner.id || bIdx} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                    <span className="text-xs font-black text-slate-800">بانر #{bIdx + 1}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(isAr ? 'هل أنت متأكد من حذف هذا البانر؟' : 'Bu bannerı silmek istediğinize emin misiniz?')) {
                        const updated = (config.promos?.banners || []).filter((_, idx) => idx !== bIdx);
                        setConfig(prev => ({ ...prev, promos: { ...prev.promos, banners: updated } }));
                      }
                    }}
                    className="text-rose-600 hover:text-rose-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <i className="fas fa-trash-alt text-xs"></i>
                    <span>{isAr ? 'حذف' : 'Sil'}</span>
                  </button>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      {isAr ? 'عنوان البانر' : 'Banner Başlığı'}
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
                      {isAr ? 'النص الفرعي' : 'Alt Açıklama'}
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

        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-500">
            {isAr ? `إجمالي الشركاء: ${(config.partners || []).length}` : `Toplam Ortak: ${(config.partners || []).length}`}
          </span>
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
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {(config.partners || []).map((partner: SitePartnerItem, pIdx: number) => (
            <div key={partner.id || pIdx} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
                  <span className="text-[11px] font-black text-slate-700">#{pIdx + 1}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const updated = (config.partners || []).filter((_: any, idx: number) => idx !== pIdx);
                      setConfig(prev => ({ ...prev, partners: updated }));
                    }}
                    className="text-rose-500 hover:text-rose-700 text-xs font-bold cursor-pointer"
                  >
                    <i className="fas fa-trash-alt"></i>
                  </button>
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
          'بطاقات الخدمات الأكثر طلباً المعروضة في الصفحة الرئيسية مع الأسعار، الشارات، والصور الفورية.',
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

        <div className="flex items-center justify-between">
          <h4 className="text-xs font-black text-slate-800">
            {isAr ? 'بطاقات المنتجات الأكثر طلباً' : 'En Çok Satan Ürün Kartları'}
          </h4>
          <button
            type="button"
            onClick={() => {
              const newItem: SiteMostRequestedItem = {
                id: `mr_${Date.now()}`,
                titleAr: 'منتج مميز جديد',
                titleTr: 'Yeni Öne Çıkan Ürün',
                categoryNameAr: 'مطبوعات ورقية',
                categoryNameTr: 'Baskı',
                imageUrl: 'https://images.unsplash.com/photo-1589330694653-dad6d3240a2b?auto=format&fit=crop&w=600&q=80',
                badgeAr: 'الأكثر مبيعاً 🔥',
                badgeTr: 'Çok Satan 🔥',
                price: '150 ₺'
              };
              setConfig(prev => ({
                ...prev,
                mostRequested: {
                  ...prev.mostRequested,
                  items: [...(prev.mostRequested?.items || []), newItem]
                }
              }));
            }}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <i className="fas fa-plus text-xs"></i>
            <span>{isAr ? 'إضافة منتج للأكثر طلباً' : 'Yeni Ürün Ekle'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {(config.mostRequested?.items || []).map((item: SiteMostRequestedItem, mrIdx: number) => (
            <div key={item.id || mrIdx} className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
                <span className="text-xs font-black text-slate-800">#{mrIdx + 1} {item.titleAr}</span>
                <button
                  type="button"
                  onClick={() => {
                    const updated = (config.mostRequested?.items || []).filter((_: any, idx: number) => idx !== mrIdx);
                    setConfig(prev => ({ ...prev, mostRequested: { ...prev.mostRequested, items: updated } }));
                  }}
                  className="text-rose-500 hover:text-rose-700 text-xs font-bold cursor-pointer"
                >
                  <i className="fas fa-trash-alt"></i>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500 block">
                    {isAr ? 'اسم المنتج بالعربية' : 'Ürün Adı (Arapça)'}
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

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500 block">
                    {isAr ? 'السعر الترويجي' : 'Fiyat'}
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
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-black text-amber-600"
                    placeholder="350 ₺ / 1000 قطعة"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500 block">
                    {isAr ? 'التصنيف' : 'Kategori'}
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

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500 block">
                    {isAr ? 'الشارة الترويجية' : 'Rozet'}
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
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                    placeholder="الأكثر مبيعاً 🔥"
                  />
                </div>
              </div>

              {/* Direct Most Requested Image Replacer */}
              <ImageReplacer
                currentUrl={item.imageUrl}
                imageKey={`mr_${mrIdx}`}
                label={isAr ? 'صورة المنتج المعروض' : 'Ürün Görseli'}
                onUpdate={(newUrl) => {
                  const newItems = [...(config.mostRequested?.items || [])];
                  newItems[mrIdx] = { ...newItems[mrIdx], imageUrl: newUrl };
                  setConfig(prev => ({ ...prev, mostRequested: { ...prev.mostRequested, items: newItems } }));
                }}
                aspectClass="aspect-video"
                isUploading={uploadingKey === `mr_${mrIdx}`}
                onDirectUpload={(file) => handleDirectImageReplace(file, `mr_${mrIdx}`, (newUrl) => {
                  const newItems = [...(config.mostRequested?.items || [])];
                  newItems[mrIdx] = { ...newItems[mrIdx], imageUrl: newUrl };
                  setConfig(prev => ({ ...prev, mostRequested: { ...prev.mostRequested, items: newItems } }));
                })}
                isAr={isAr}
              />
            </div>
          ))}
        </div>
      </div>

      {/* ========================================================
          SECTION 6: PORTFOLIO SHOWCASE
         ======================================================== */}
      <div id="cms-section-portfolio" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '06',
          'معرض الأعمال والمشاريع المنفذة (Portfolio Showcase)',
          'Projelerimiz ve Referanslarımız',
          'نماذج حية من مشاريع الأرمات، الديكورات، والتغليف التي نفذتها الشركة.',
          'fa-images',
          'portfolio',
          async () => {
            setTranslatingSection('portfolio');
            const updated = await Promise.all((config.portfolio?.items || []).map(async (item: SitePortfolioItemCMS) => ({
              ...item,
              titleTr: await translateText(item.titleAr, 'Portfolio project title'),
              categoryTr: await translateText(item.categoryAr || '', 'Portfolio category'),
              descTr: await translateText(item.descAr || '', 'Portfolio description')
            })));
            setConfig(prev => ({
              ...prev,
              portfolio: { ...prev.portfolio, items: updated }
            }));
            setTranslatingSection(null);
          }
        )}

        <div className="flex items-center justify-between">
          <h4 className="text-xs font-black text-slate-800">
            {isAr ? 'مشاريع المعرض المميزة' : 'Portföy Proje Listesi'}
          </h4>
          <button
            type="button"
            onClick={() => {
              const newPort: SitePortfolioItemCMS = {
                id: `port_${Date.now()}`,
                titleAr: 'مشروع إعلاني جديد',
                titleTr: 'Yeni Reklam Projesi',
                categoryAr: 'لوحات وأرمات',
                categoryTr: 'Tabela',
                imageUrl: 'https://images.unsplash.com/photo-1563245372-f21724e3856d?auto=format&fit=crop&w=800&q=80',
                descAr: 'تصميم وتركيب احترافي تم تنفيذه بأعلى معايير الجودة.',
                descTr: 'En yüksek kalite standartlarında profesyonel تصميم وتركيب.'
              };
              setConfig(prev => ({
                ...prev,
                portfolio: {
                  ...prev.portfolio,
                  items: [...(prev.portfolio?.items || []), newPort]
                }
              }));
            }}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <i className="fas fa-plus text-xs"></i>
            <span>{isAr ? 'إضافة مشروع للمعرض' : 'Yeni Proje Ekle'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {(config.portfolio?.items || []).map((port: SitePortfolioItemCMS, pIdx: number) => (
            <div key={port.id || pIdx} className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
                <span className="text-xs font-black text-slate-800">#{pIdx + 1} {port.titleAr}</span>
                <button
                  type="button"
                  onClick={() => {
                    const updated = (config.portfolio?.items || []).filter((_: any, idx: number) => idx !== pIdx);
                    setConfig(prev => ({ ...prev, portfolio: { ...prev.portfolio, items: updated } }));
                  }}
                  className="text-rose-500 hover:text-rose-700 text-xs font-bold cursor-pointer"
                >
                  <i className="fas fa-trash-alt"></i>
                </button>
              </div>

              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      {isAr ? 'عنوان المشروع' : 'Proje Başlığı'}
                    </label>
                    <input
                      type="text"
                      value={port.titleAr || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        const newPorts = [...(config.portfolio?.items || [])];
                        newPorts[pIdx] = { ...newPorts[pIdx], titleAr: val };
                        setConfig(prev => ({ ...prev, portfolio: { ...prev.portfolio, items: newPorts } }));
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-bold"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-500 block mb-1">
                      {isAr ? 'التصنيف' : 'Kategori'}
                    </label>
                    <input
                      type="text"
                      value={port.categoryAr || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        const newPorts = [...(config.portfolio?.items || [])];
                        newPorts[pIdx] = { ...newPorts[pIdx], categoryAr: val };
                        setConfig(prev => ({ ...prev, portfolio: { ...prev.portfolio, items: newPorts } }));
                      }}
                      className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-500 block mb-1">
                    {isAr ? 'وصف المشروع' : 'Proje Açıklaması'}
                  </label>
                  <textarea
                    rows={2}
                    value={port.descAr || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      const newPorts = [...(config.portfolio?.items || [])];
                      newPorts[pIdx] = { ...newPorts[pIdx], descAr: val };
                      setConfig(prev => ({ ...prev, portfolio: { ...prev.portfolio, items: newPorts } }));
                    }}
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                  />
                </div>
              </div>

              {/* Direct Portfolio Image Replacer */}
              <ImageReplacer
                currentUrl={port.imageUrl}
                imageKey={`port_${pIdx}`}
                label={isAr ? 'صورة المشروع المنفذ' : 'Proje Görseli'}
                onUpdate={(newUrl) => {
                  const newPorts = [...(config.portfolio?.items || [])];
                  newPorts[pIdx] = { ...newPorts[pIdx], imageUrl: newUrl };
                  setConfig(prev => ({ ...prev, portfolio: { ...prev.portfolio, items: newPorts } }));
                }}
                aspectClass="aspect-video"
                isUploading={uploadingKey === `port_${pIdx}`}
                onDirectUpload={(file) => handleDirectImageReplace(file, `port_${pIdx}`, (newUrl) => {
                  const newPorts = [...(config.portfolio?.items || [])];
                  newPorts[pIdx] = { ...newPorts[pIdx], imageUrl: newUrl };
                  setConfig(prev => ({ ...prev, portfolio: { ...prev.portfolio, items: newPorts } }));
                })}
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
          'مراحل تنفيذ الطلب (1. التصميم، 2. الطباعة والإنتاج، 3. التغليف والتسليم).',
          'fa-route',
          'journey'
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(config.journey?.steps || []).map((step: SiteJourneyStep, sIdx: number) => (
            <div key={step.id || sIdx} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="w-7 h-7 rounded-lg bg-amber-500 text-slate-950 font-black text-xs flex items-center justify-center">
                  0{sIdx + 1}
                </span>
                <i className={`fas ${step.icon || 'fa-check'} text-slate-400 text-sm`}></i>
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">
                  {isAr ? 'عنوان الخطوة' : 'Adım Başlığı'}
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
                  {isAr ? 'الشرح والتفاصيل' : 'Açıklama'}
                </label>
                <textarea
                  rows={3}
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
            </div>
          ))}
        </div>
      </div>

      {/* ========================================================
          SECTION 8: CUSTOMER TESTIMONIALS & REVIEWS
         ======================================================== */}
      <div id="cms-section-testimonials" className="bg-white border border-slate-200/80 rounded-3xl p-6 md:p-8 shadow-xs space-y-6">
        {renderSectionHeader(
          '08',
          'آراء العملاء والتقييمات الحقيقية (Customer Reviews)',
          'Müşteri Yorumları ve Değerlendirmeler',
          'شهادات وتجارب العملاء وأصحاب الشركات عن الجودة وسرعة التوصيل.',
          'fa-comments',
          'testimonials',
          async () => {
            setTranslatingSection('testimonials');
            const updated = await Promise.all((config.testimonials?.items || []).map(async (item: SiteTestimonialItem) => ({
              ...item,
              textTr: await translateText(item.textAr, 'Customer review text')
            })));
            setConfig(prev => ({
              ...prev,
              testimonials: { ...prev.testimonials, items: updated }
            }));
            setTranslatingSection(null);
          }
        )}

        <div className="flex items-center justify-between">
          <h4 className="text-xs font-black text-slate-800">
            {isAr ? 'قائمة آراء العملاء' : 'Müşteri Yorumları Listesi'}
          </h4>
          <button
            type="button"
            onClick={() => {
              const newTest: SiteTestimonialItem = {
                id: `t_${Date.now()}`,
                name: 'اسم العميل',
                role: 'المدير التنفيذي - شركة',
                textAr: 'تعامل راقٍ وجودة طباعة فاخرة جداً والتزام تام بمواعيد التسليم.',
                textTr: 'Mükemmel hizmet ve yüksek baskı kalitesi, zamanında teslimat.',
                stars: 5
              };
              setConfig(prev => ({
                ...prev,
                testimonials: {
                  ...prev.testimonials,
                  items: [...(prev.testimonials?.items || []), newTest]
                }
              }));
            }}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <i className="fas fa-plus text-xs"></i>
            <span>{isAr ? 'إضافة رأي عميل' : 'Yeni Yorum Ekle'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(config.testimonials?.items || []).map((item: SiteTestimonialItem, tIdx: number) => (
            <div key={item.id || tIdx} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
                <div className="flex items-center gap-1 text-amber-500 text-xs">
                  {Array.from({ length: item.stars || 5 }).map((_, i) => (
                    <i key={i} className="fas fa-star"></i>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const updated = (config.testimonials?.items || []).filter((_: any, idx: number) => idx !== tIdx);
                    setConfig(prev => ({ ...prev, testimonials: { ...prev.testimonials, items: updated } }));
                  }}
                  className="text-rose-500 hover:text-rose-700 text-xs font-bold cursor-pointer"
                >
                  <i className="fas fa-trash-alt"></i>
                </button>
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">
                  {isAr ? 'اسم العميل' : 'Müşteri Adı'}
                </label>
                <input
                  type="text"
                  value={item.name || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    const newTests = [...(config.testimonials?.items || [])];
                    newTests[tIdx] = { ...newTests[tIdx], name: val };
                    setConfig(prev => ({ ...prev, testimonials: { ...prev.testimonials, items: newTests } }));
                  }}
                  className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2 font-bold"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">
                  {isAr ? 'الصفة / الشركة' : 'Unvan / Şirket'}
                </label>
                <input
                  type="text"
                  value={item.role || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    const newTests = [...(config.testimonials?.items || [])];
                    newTests[tIdx] = { ...newTests[tIdx], role: val };
                    setConfig(prev => ({ ...prev, testimonials: { ...prev.testimonials, items: newTests } }));
                  }}
                  className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-500 block mb-1">
                  {isAr ? 'نص التقييم (بالعربية)' : 'Yorum Metni'}
                </label>
                <textarea
                  rows={3}
                  value={item.textAr || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    const newTests = [...(config.testimonials?.items || [])];
                    newTests[tIdx] = { ...newTests[tIdx], textAr: val };
                    setConfig(prev => ({ ...prev, testimonials: { ...prev.testimonials, items: newTests } }));
                  }}
                  className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2"
                />
              </div>
            </div>
          ))}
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

        <div className="flex items-center justify-between">
          <h4 className="text-xs font-black text-slate-800">
            {isAr ? 'قائمة الأسئلة الشائعة' : 'SSS Soru ve Cevap Listesi'}
          </h4>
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

        <div className="space-y-4">
          {(config.faq?.items || []).map((faqItem: SiteFAQItem, fIdx: number) => (
            <div key={faqItem.id || fIdx} className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200/60 pb-2">
                <span className="text-xs font-black text-slate-800">سؤال #{fIdx + 1}</span>
                <button
                  type="button"
                  onClick={() => {
                    const updated = (config.faq?.items || []).filter((_: any, idx: number) => idx !== fIdx);
                    setConfig(prev => ({ ...prev, faq: { ...prev.faq, items: updated } }));
                  }}
                  className="text-rose-500 hover:text-rose-700 text-xs font-bold cursor-pointer"
                >
                  <i className="fas fa-trash-alt"></i>
                </button>
              </div>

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
                    rows={2}
                    value={faqItem.aAr || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      const newFaqs = [...(config.faq?.items || [])];
                      newFaqs[fIdx] = { ...newFaqs[fIdx], aAr: val };
                      setConfig(prev => ({ ...prev, faq: { ...prev.faq, items: newFaqs } }));
                    }}
                    className="w-full text-xs bg-white border border-slate-200 rounded-xl p-2.5"
                  />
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
              <i className="fab fa-instagram text-pink-600 mr-1"></i>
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
              <i className="fab fa-facebook text-blue-600 mr-1"></i>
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
              <i className="fab fa-tiktok text-slate-900 mr-1"></i>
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
