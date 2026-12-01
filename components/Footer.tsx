import React from 'react';
import { CONTACT_INFO } from '../constants';
import { Lang, SiteConfig } from '../types';
import { DEFAULT_SITE_CONFIG } from '../firebaseService';
import { PWAInstallButton } from './PWAInstallButton';
import { t, tr } from '../translations';

interface FooterProps {
  lang: Lang;
  setPage: (p: string) => void;
  onOpenSitemap?: () => void;
  currentPage?: string;
  siteConfig?: SiteConfig;
}

const Footer: React.FC<FooterProps> = ({ lang, setPage, onOpenSitemap, currentPage, siteConfig }) => {
  const isShopPage = currentPage === 'shop';
  const footerConf = siteConfig?.footer || DEFAULT_SITE_CONFIG.footer;
  const brandDesc = lang === 'ar' 
    ? (footerConf?.brandDescAr || t('footer.brandDesc', 'ar'))
    : lang === 'en'
    ? t('footer.brandDesc', 'en')
    : (footerConf?.brandDescTr || t('footer.brandDesc', 'tr'));

  const contactPhone = siteConfig?.contactInfo?.phone || CONTACT_INFO.phone;
  const contactAddress = (lang === 'ar' ? siteConfig?.contactInfo?.addressAr : lang === 'en' ? (siteConfig?.contactInfo?.addressTr || 'Akdeniz / Mersin, Turkey') : siteConfig?.contactInfo?.addressTr) || CONTACT_INFO.address;
  const contactEmail = siteConfig?.contactInfo?.email || CONTACT_INFO.email;
  const contactWhatsapp = siteConfig?.contactInfo?.whatsapp || CONTACT_INFO.whatsapp;

  const fbUrl = footerConf?.facebookUrl || 'https://facebook.com/alaareklam';
  const igUrl = footerConf?.instagramUrl || 'https://instagram.com/alaareklam';

  return (
    <footer className="bg-white text-slate-700 pt-8 md:pt-14 pb-28 md:pb-10 mt-auto border-t border-slate-200/90 font-sans text-start">
      <div className="w-full max-w-[1680px] mx-auto px-3 sm:px-5 lg:px-8">
        {/* Footer Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 md:gap-10 border-b border-slate-100 pb-8 md:pb-12">
          {/* Column 1: Brand Info */}
          <div className="w-full">
            <div className="flex items-center gap-3 mb-4 md:mb-6">
              <div className="w-10 h-10 bg-orange-500 rounded-xl flex items-center justify-center text-white font-black text-xl shadow-md shadow-orange-500/20">A</div>
              <span className="text-xl font-black text-slate-900">{t('common.appShortName', lang, 'Alaa Reklam')}</span>
            </div>
            <p className="leading-relaxed mb-4 md:mb-6 text-slate-600 text-xs md:text-sm">
              {brandDesc}
            </p>
            <div className="flex gap-3">
              {fbUrl && (
                <a href={fbUrl} target="_blank" rel="noopener noreferrer" className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700 hover:bg-blue-600 hover:text-white transition cursor-pointer shadow-2xs" title="Facebook"><i className="fab fa-facebook-f text-sm"></i></a>
              )}
              {igUrl && (
                <a href={igUrl} target="_blank" rel="noopener noreferrer" className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700 hover:bg-pink-600 hover:text-white transition cursor-pointer shadow-2xs" title="Instagram"><i className="fab fa-instagram text-sm"></i></a>
              )}
              <button onClick={() => setPage('profile')} className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700 hover:bg-orange-500 hover:text-white transition cursor-pointer shadow-2xs" title={lang === 'ar' ? 'المحادثة والدعم المباشر' : 'Canlı Destek'}><i className="fas fa-headset text-sm"></i></button>
              <a href={`https://wa.me/${contactWhatsapp.replace(/\+/g, '')}`} target="_blank" rel="noopener noreferrer" className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-emerald-600 hover:bg-emerald-600 hover:text-white transition cursor-pointer shadow-2xs" title="WhatsApp"><i className="fab fa-whatsapp text-sm"></i></a>
            </div>
          </div>
          
          {/* Columns 2 & 3: Quick Links & Legal Section (Side-by-side on mobile in a 2-column grid) */}
          <div className={`col-span-1 md:col-span-2 lg:col-span-2 grid grid-cols-2 gap-4 sm:gap-6 md:gap-8 lg:gap-10 ${isShopPage ? 'hidden md:grid' : ''}`}>
            {/* Column 2: Quick Links & Sitemap */}
            <div>
              <h3 className="text-slate-900 font-extrabold text-sm md:text-base mb-3 md:mb-6 flex items-center gap-1.5 sm:gap-2">
                <span className="w-1 h-4 sm:h-5 bg-orange-500 rounded-full shrink-0"></span>
                <span>{t('footer.quickLinks', lang, 'Hızlı Linkler')}</span>
              </h3>
              <ul className="space-y-2.5 md:space-y-3 text-xs md:text-sm">
                <li>
                  <button onClick={() => setPage('shop')} className="hover:text-orange-600 transition flex items-center gap-1.5 text-slate-600 cursor-pointer text-start font-medium">
                    {t('nav.catalog', lang, 'Mağaza')}
                  </button>
                </li>
                <li>
                  <button onClick={() => setPage('portfolio')} className="hover:text-orange-600 transition flex items-center gap-1.5 text-slate-600 cursor-pointer font-bold text-start">
                    {t('nav.portfolio', lang, 'Portfolyo')}
                  </button>
                </li>
                <li>
                  <button onClick={() => setPage('about')} className="hover:text-orange-600 transition flex items-center gap-1.5 text-slate-600 cursor-pointer text-start font-medium">
                    {t('nav.aboutUs', lang, 'Hakkımızda')}
                  </button>
                </li>
                <li>
                  <button onClick={() => setPage('faq')} className="hover:text-orange-600 transition flex items-center gap-1.5 text-slate-600 cursor-pointer text-start font-medium">
                    {t('nav.faq', lang, 'Sıkça Sorulan Sorular')}
                  </button>
                </li>
                <li>
                  <button onClick={() => setPage('contact')} className="hover:text-orange-600 transition flex items-center gap-1.5 text-slate-600 cursor-pointer text-start font-medium">
                    {t('nav.contactUs', lang, 'İletişim')}
                  </button>
                </li>
                <li>
                  <button onClick={() => setPage('tracking')} className="hover:text-orange-600 transition flex items-center gap-1.5 text-slate-600 cursor-pointer text-start font-medium">
                    {t('nav.trackShipment', lang, 'Kargo Takip')}
                  </button>
                </li>
              </ul>
            </div>

            {/* Column 3: Legal Section */}
            <div>
              <h3 className="text-slate-900 font-extrabold text-sm md:text-base mb-3 md:mb-6 flex items-center gap-1.5 sm:gap-2 leading-tight">
                <span className="w-1 h-4 sm:h-5 bg-orange-500 rounded-full shrink-0"></span>
                <span>{t('footer.legalAndPolicies', lang, 'Yasal Şartlar ve Politikalar')}</span>
              </h3>
              <ul className="space-y-2 md:space-y-2.5 text-xs md:text-sm">
                <li>
                  <button 
                    type="button"
                    onClick={() => setPage('legal-privacy')} 
                    className="hover:text-orange-600 transition flex items-center gap-1.5 text-slate-700 font-bold text-start cursor-pointer"
                  >
                    <i className="fas fa-user-shield text-[10px] text-orange-600 shrink-0"></i> 
                    <span>{t('footer.privacyPolicy', lang, 'Gizlilik Politikası')}</span>
                  </button>
                </li>
                <li>
                  <button 
                    type="button"
                    onClick={() => setPage('legal-terms')} 
                    className="hover:text-orange-600 transition flex items-center gap-1.5 text-slate-700 font-bold text-start cursor-pointer"
                  >
                    <i className="fas fa-scale-balanced text-[10px] text-orange-600 shrink-0"></i> 
                    <span>{t('footer.termsOfUse', lang, 'Kullanım Koşulları')}</span>
                  </button>
                </li>
                <li>
                  <button 
                    type="button"
                    onClick={() => setPage('legal-sales')} 
                    className="hover:text-orange-600 transition flex items-center gap-1.5 text-slate-600 text-start cursor-pointer font-medium"
                  >
                    <i className="fas fa-file-contract text-[10px] text-orange-500 shrink-0"></i> 
                    <span>{t('footer.distanceSalesContract', lang, 'Mesafeli Satış Sözleşmesi')}</span>
                  </button>
                </li>
                <li>
                  <button 
                    type="button"
                    onClick={() => setPage('legal-pre')} 
                    className="hover:text-orange-600 transition flex items-center gap-1.5 text-slate-600 text-start cursor-pointer font-medium"
                  >
                    <i className="fas fa-info-circle text-[10px] text-orange-500 shrink-0"></i> 
                    <span>{t('footer.preliminaryInfoForm', lang, 'Ön Bilgilendirme Formu')}</span>
                  </button>
                </li>
                <li>
                  <button 
                    type="button"
                    onClick={() => setPage('legal-return')} 
                    className="hover:text-orange-600 transition flex items-center gap-1.5 text-slate-600 text-start cursor-pointer font-medium"
                  >
                    <i className="fas fa-undo-alt text-[10px] text-orange-500 shrink-0"></i> 
                    <span>{t('footer.returnsAndWarranty', lang, 'İade ve İptal Şartları')}</span>
                  </button>
                </li>
                <li>
                  <button 
                    type="button"
                    onClick={() => setPage('legal-delivery')} 
                    className="hover:text-orange-600 transition flex items-center gap-1.5 text-slate-600 text-start cursor-pointer font-medium"
                  >
                    <i className="fas fa-truck text-[10px] text-orange-500 shrink-0"></i> 
                    <span>{lang === 'ar' ? 'سياسة الشحن والتوصيل' : 'Teslimat ve Kargo Politikası'}</span>
                  </button>
                </li>
                <li>
                  <button 
                    type="button"
                    onClick={() => setPage('legal-payment')} 
                    className="hover:text-orange-600 transition flex items-center gap-1.5 text-slate-600 text-start cursor-pointer font-medium"
                  >
                    <i className="fas fa-credit-card text-[10px] text-orange-500 shrink-0"></i> 
                    <span>{lang === 'ar' ? 'سياسة الدفع والفوترة' : 'Ödeme ve Fatura Politikası'}</span>
                  </button>
                </li>
                <li>
                  <button 
                    type="button"
                    onClick={() => setPage('legal-kvkk')} 
                    className="hover:text-orange-600 transition flex items-center gap-1.5 text-slate-600 text-start cursor-pointer font-medium"
                  >
                    <i className="fas fa-shield-alt text-[10px] text-orange-500 shrink-0"></i> 
                    <span>{t('footer.dataProtection', lang, 'KVKK Aydınlatma Metni')}</span>
                  </button>
                </li>
                <li>
                  <button 
                    type="button"
                    onClick={() => window.dispatchEvent(new Event('alaa-open-cookie-settings'))} 
                    className="hover:text-orange-600 transition flex items-center gap-1.5 text-orange-600 font-extrabold text-start cursor-pointer"
                    title={lang === 'ar' ? 'فتح إعدادات تفضيلات الخصوصية وملفات الكوكيز' : 'Gizlilik ve Çerez Tercihlerini Düzenle'}
                  >
                    <i className="fas fa-cookie-bite text-[10px] text-orange-600 shrink-0"></i> 
                    <span>{lang === 'ar' ? 'إعدادات الخصوصية' : 'Gizlilik Ayarları'}</span>
                  </button>
                </li>
              </ul>
            </div>
          </div>

          {/* Column 4: Contact info */}
          <div className={isShopPage ? 'hidden md:block' : ''}>
            <h3 className="text-slate-900 font-extrabold text-sm md:text-base mb-4 md:mb-6 flex items-center gap-2">
              <span className="w-1 h-5 bg-orange-500 rounded-full"></span>
              {t('footer.contactUsTitle', lang, 'Bize Ulaşın')}
            </h3>
            <ul className="space-y-4 text-xs md:text-sm text-slate-600">
              <li className="flex items-start gap-3">
                <div className="w-8 h-8 bg-slate-100 rounded-xl flex items-center justify-center text-orange-600 shrink-0 shadow-2xs"><i className="fas fa-map-marker-alt text-xs"></i></div>
                <span>{contactAddress}</span>
              </li>
              <li className="flex items-start gap-3">
                <div className="w-8 h-8 bg-emerald-50 rounded-xl flex items-center justify-center text-emerald-600 shrink-0 shadow-2xs"><i className="fab fa-whatsapp text-sm"></i></div>
                <a href={`https://wa.me/${contactWhatsapp.replace(/\+/g, '')}`} target="_blank" rel="noopener noreferrer" className="hover:text-emerald-600 transition font-medium" dir="ltr">+{contactWhatsapp.replace(/\+/g, '')}</a>
              </li>
              <li className="flex items-start gap-3">
                <div className="w-8 h-8 bg-slate-100 rounded-xl flex items-center justify-center text-orange-600 shrink-0 shadow-2xs"><i className="fas fa-envelope text-xs"></i></div>
                <span>{contactEmail}</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-6 text-xs text-slate-500 font-medium border-t border-slate-100 mt-4">
          <div>
            {lang === 'ar' ? (
              <>{footerConf?.copyrightTextAr || t('footer.copyright', 'ar')}</>
            ) : lang === 'en' ? (
              <>{t('footer.copyright', 'en')}</>
            ) : (
              <>{footerConf?.copyrightTextTr || t('footer.copyright', 'tr')}</>
            )}
          </div>
          <div className="flex items-center gap-3">
            <PWAInstallButton lang={lang} />
          </div>
        </div>
      </div>
    </footer>
  );
};

export default React.memo(Footer);
