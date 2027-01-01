import React from 'react';
import { CONTACT_INFO, OFFICIAL_UMBRELLAS } from '../constants';
import { Lang, SiteConfig } from '../types';
import { DEFAULT_SITE_CONFIG } from '../firebaseService';
import { PWAInstallButton } from './PWAInstallButton';
import { t } from '../translations';
import { getPageUrl, getCategoryUrl } from '../utils/urlRoutes';

interface FooterProps {
  lang: Lang;
  setPage: (p: string) => void;
  setSelectedCategory?: (catId: number | null) => void;
  onOpenSitemap?: () => void;
  currentPage?: string;
  siteConfig?: SiteConfig;
}

const SHORT_CAT_NAMES_AR = [
  'اللوحات والواجهات',
  'الستاندات والأعلام',
  'المطبوعات الورقية',
  'التغليف والعبوات',
  'الهدايا والملابس',
  'الليزر والإيبوكسي',
  'الوكالة الرقمية',
  'التصوير والمونتاج'
];

const SHORT_CAT_NAMES_TR = [
  'Tabela ve Cephe',
  'Display ve Bayrak',
  'Matbaa ve Kurumsal',
  'Ambalaj ve Kutu',
  'Promosyon ve Tekstil',
  'Lazer ve Epoksi',
  'Dijital Ajans',
  'Fotoğrafçılık ve Video'
];

const Footer: React.FC<FooterProps> = ({ lang, setPage, setSelectedCategory, siteConfig }) => {
  const footerConf = siteConfig?.footer || DEFAULT_SITE_CONFIG.footer;
  const brandDesc = lang === 'ar'
    ? (footerConf?.brandDescAr || t('footer.brandDesc', 'ar'))
    : lang === 'en'
    ? t('footer.brandDesc', 'en')
    : (footerConf?.brandDescTr || t('footer.brandDesc', 'tr'));

  const contactAddress = (lang === 'ar'
    ? siteConfig?.contactInfo?.addressAr
    : lang === 'en'
    ? (siteConfig?.contactInfo?.addressTr || 'Akdeniz / Mersin, Turkey')
    : siteConfig?.contactInfo?.addressTr) || CONTACT_INFO.address;
  const contactEmail = siteConfig?.contactInfo?.email || CONTACT_INFO.email;
  const contactWhatsapp = siteConfig?.contactInfo?.whatsapp || CONTACT_INFO.whatsapp;

  const fbUrl = footerConf?.facebookUrl || siteConfig?.contactInfo?.facebookUrl || 'https://facebook.com/fotoalaareklam';
  const igUrl = footerConf?.instagramUrl || siteConfig?.contactInfo?.instagramUrl || 'https://instagram.com/fotoalaareklam';
  const tiktokUrl = (footerConf as any)?.tiktokUrl || siteConfig?.contactInfo?.tiktokUrl || 'https://tiktok.com/@fotoalaareklam';

  return (
    <footer className="bg-white text-zinc-600 pt-7 md:pt-9 pb-20 md:pb-6 mt-auto border-t border-zinc-200/90 font-sans text-start">
      <div className="w-full max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-10">
        {/* Compact Balanced Footer Grid (5 Columns) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-6 lg:gap-8 border-b border-zinc-100 pb-6 md:pb-7">
          {/* Column 1: Brand Info & Prioritized Social Links (3 cols) */}
          <div className="lg:col-span-3 space-y-3">
            <div className="flex items-center gap-2.5">
              <img
                src={siteConfig?.hero?.siteLogoUrl?.trim() || '/assets/brand/alaa_brand_icon.jpg?v=2'}
                alt="ALAA REKLAM MATBAA"
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                className="w-9 h-9 rounded-xl object-cover border border-slate-200 shadow-xs shrink-0"
              />
              <span className="text-base font-extrabold tracking-tight text-zinc-950">
                {t('common.appShortName', lang, 'Alaa Reklam')}
              </span>
            </div>
            <p className="leading-relaxed text-zinc-600 text-xs sm:text-[13px] max-w-xs">
              {brandDesc}
            </p>
            {/* Priority order: WhatsApp, Instagram, Facebook, TikTok, Support */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <a
                href={`https://wa.me/${contactWhatsapp.replace(/\+/g, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-emerald-700 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 active:scale-95 transition-all cursor-pointer"
                title="WhatsApp"
                aria-label="WhatsApp"
              >
                <i className="fab fa-whatsapp text-sm"></i>
              </a>
              <a
                href="https://t.me/alaa_reklam_bot"
                target="_blank"
                rel="noopener noreferrer"
                className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-200/80 flex items-center justify-center text-sky-700 hover:bg-sky-600 hover:text-white hover:border-sky-600 active:scale-95 transition-all cursor-pointer"
                title="Telegram Bot (@alaa_reklam_bot)"
                aria-label="Telegram Bot"
              >
                <i className="fab fa-telegram-plane text-sm"></i>
              </a>
              {igUrl && (
                <a
                  href={igUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-9 h-9 rounded-xl bg-zinc-100 border border-zinc-200/80 flex items-center justify-center text-zinc-700 hover:bg-pink-600 hover:text-white hover:border-pink-600 active:scale-95 transition-all cursor-pointer"
                  title="Instagram"
                  aria-label="Instagram"
                >
                  <i className="fab fa-instagram text-sm"></i>
                </a>
              )}
              {fbUrl && (
                <a
                  href={fbUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-9 h-9 rounded-xl bg-zinc-100 border border-zinc-200/80 flex items-center justify-center text-zinc-700 hover:bg-blue-600 hover:text-white hover:border-blue-600 active:scale-95 transition-all cursor-pointer"
                  title="Facebook"
                  aria-label="Facebook"
                >
                  <i className="fab fa-facebook-f text-sm"></i>
                </a>
              )}
              {tiktokUrl && (
                <a
                  href={tiktokUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-9 h-9 rounded-xl bg-zinc-100 border border-zinc-200/80 flex items-center justify-center text-zinc-700 hover:bg-zinc-950 hover:text-white hover:border-zinc-950 active:scale-95 transition-all cursor-pointer"
                  title="TikTok"
                  aria-label="TikTok"
                >
                  <i className="fab fa-tiktok text-sm"></i>
                </a>
              )}
              <a
                href={getPageUrl('profile', lang)}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  e.preventDefault();
                  setPage('profile');
                }}
                className="w-9 h-9 rounded-xl bg-zinc-100 border border-zinc-200/80 flex items-center justify-center text-zinc-700 hover:bg-orange-600 hover:text-white hover:border-orange-600 active:scale-95 transition-all cursor-pointer no-underline"
                title={lang === 'ar' ? 'الدعم المباشر' : lang === 'en' ? 'Support' : 'Canlı Destek'}
                aria-label={lang === 'ar' ? 'الدعم المباشر' : lang === 'en' ? 'Support' : 'Canlı Destek'}
              >
                <i className="fas fa-headset text-sm"></i>
              </a>
            </div>
          </div>

          {/* Column 2: Main Categories with exact requested short market names & CSS alignment (2 cols) */}
          <div className="lg:col-span-2">
            <h3 className="text-zinc-950 font-bold text-sm mb-2.5">
              {lang === 'ar' ? 'الأقسام الرئيسية' : lang === 'en' ? 'Main Categories' : 'Ana Kategoriler'}
            </h3>
            <ul className="space-y-1.5 text-xs sm:text-[13px] text-start w-full">
              {OFFICIAL_UMBRELLAS.map((umb, idx) => {
                const catUrl = getCategoryUrl(-umb.umbrellaId, lang);
                return (
                  <li key={umb.id} className="w-full text-start">
                    <a
                      href={catUrl}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                        e.preventDefault();
                        setPage('shop');
                        if (setSelectedCategory) setSelectedCategory(-umb.umbrellaId);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="hover:text-orange-600 transition-colors text-zinc-600 cursor-pointer text-start block w-full no-underline truncate"
                      title={lang === 'ar' ? umb.nameAr : umb.nameEn}
                    >
                      {lang === 'ar' ? SHORT_CAT_NAMES_AR[idx] : lang === 'en' ? umb.nameEn : SHORT_CAT_NAMES_TR[idx]}
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Column 3: Quick Links (2 cols) */}
          <div className="lg:col-span-2">
            <h3 className="text-zinc-950 font-bold text-sm mb-2.5">
              {t('footer.quickLinks', lang, 'Hızlı Linkler')}
            </h3>
            <ul className="space-y-1.5 text-xs sm:text-[13px] text-start w-full">
              {[
                { p: 'shop', labelAr: 'المتجر والمطبوعات', labelTr: 'Mağaza', labelEn: 'Shop' },
                { p: 'portfolio', labelAr: 'معرض أعمالنا', labelTr: 'Portfolyo', labelEn: 'Portfolio' },
                { p: 'about', labelAr: 'من نحن', labelTr: 'Hakkımızda', labelEn: 'About Us' },
                { p: 'faq', labelAr: 'الأسئلة الشائعة', labelTr: 'Sıkça Sorulan Sorular', labelEn: 'FAQ' },
                { p: 'contact', labelAr: 'اتصل بنا', labelTr: 'İletişim', labelEn: 'Contact' },
                { p: 'tracking', labelAr: 'تتبع الشحنات', labelTr: 'Kargo Takip', labelEn: 'Order Tracking' }
              ].map(item => {
                const pageUrl = getPageUrl(item.p, lang);
                return (
                  <li key={item.p} className="w-full text-start">
                    <a
                      href={pageUrl}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                        e.preventDefault();
                        setPage(item.p);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="hover:text-orange-600 transition-colors text-zinc-600 cursor-pointer text-start block w-full no-underline"
                    >
                      {lang === 'ar' ? item.labelAr : lang === 'en' ? item.labelEn : item.labelTr}
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Column 4: Legal & Policies — Clean Single Vertical Column with exact 8 items (2 cols) */}
          <div className="lg:col-span-2">
            <h3 className="text-zinc-950 font-bold text-sm mb-2.5">
              {t('footer.legalAndPolicies', lang, 'Yasal Şartlar ve Politikalar')}
            </h3>
            <ul className="space-y-1.5 text-xs sm:text-[13px] text-start w-full">
              {[
                { p: 'legal-privacy', labelAr: 'سياسة الخصوصية', labelTr: 'Gizlilik Politikası', labelEn: 'Privacy Policy' },
                { p: 'legal-terms', labelAr: 'شروط الاستخدام', labelTr: 'Kullanım Koşulları', labelEn: 'Terms of Use' },
                { p: 'legal-cookies', labelAr: 'سياسة الكوكيز', labelTr: 'Çerez Politikası', labelEn: 'Cookie Policy' },
                { p: 'legal-sales', labelAr: 'عقد البيع عن بعد', labelTr: 'Mesafeli Satış Sözleşmesi', labelEn: 'Distance Sales Agreement' },
                { p: 'legal-return', labelAr: 'سياسة الإرجاع والاستبدال', labelTr: 'İade ve İptal Şartları', labelEn: 'Return & Refund Policy' },
                { p: 'legal-delivery', labelAr: 'سياسة الشحن والتوصيل', labelTr: 'Teslimat ve Kargo Politikası', labelEn: 'Shipping & Delivery' },
                { p: 'legal-payment', labelAr: 'سياسة الدفع والفوترة', labelTr: 'Ödeme ve Fatura Politikası', labelEn: 'Payment & Billing' },
                { p: 'legal-kvkk', labelAr: 'KVKK', labelTr: 'KVKK Aydınlatma Metni', labelEn: 'KVKK Notice' }
              ].map(item => {
                const pageUrl = getPageUrl(item.p, lang);
                return (
                  <li key={item.p} className="w-full text-start">
                    <a
                      href={pageUrl}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                        e.preventDefault();
                        setPage(item.p);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="hover:text-orange-600 transition-colors text-zinc-600 text-start cursor-pointer block w-full no-underline"
                    >
                      {lang === 'ar' ? item.labelAr : lang === 'en' ? item.labelEn : item.labelTr}
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Column 5: Contact info (3 cols) */}
          <div className="lg:col-span-3">
            <h3 className="text-zinc-950 font-bold text-sm mb-2.5">
              {t('footer.contactUsTitle', lang, 'Bize Ulaşın')}
            </h3>
            <ul className="space-y-2 text-xs sm:text-[13px] text-zinc-600 text-start w-full">
              <li className="leading-relaxed">
                {contactAddress}
              </li>
              <li>
                <a
                  href={`https://wa.me/${contactWhatsapp.replace(/\+/g, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-orange-600 transition-colors font-mono tabular-nums font-semibold text-zinc-900 inline-block no-underline"
                  dir="ltr"
                >
                  +{contactWhatsapp.replace(/\+/g, '')}
                </a>
              </li>
              <li>
                <a href={`mailto:${contactEmail}`} className="hover:text-orange-600 transition-colors no-underline">
                  {contactEmail}
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Centered Copyright & Privacy Settings Action */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4 text-xs text-zinc-500 font-medium text-center">
          <div>
            {t('footer.copyright', lang)}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('alaa-open-cookie-settings'))}
              className="hover:text-orange-600 transition-colors text-zinc-600 font-medium text-xs cursor-pointer bg-transparent border-none p-0"
            >
              {lang === 'ar' ? 'إعدادات الخصوصية' : lang === 'en' ? 'Privacy Settings' : 'Gizlilik Ayarları'}
            </button>
            <PWAInstallButton lang={lang} />
          </div>
        </div>
      </div>
    </footer>
  );
};

export default React.memo(Footer);
