import React from 'react';
import { CONTACT_INFO } from '../constants';
import { Lang } from '../types';

interface FooterProps {
  lang: Lang;
  setPage: (p: string) => void;
  onOpenSitemap?: () => void;
  currentPage?: string;
}

const Footer: React.FC<FooterProps> = ({ lang, setPage, onOpenSitemap, currentPage }) => {
  const isShopPage = currentPage === 'shop';

  return (
    <footer className="bg-slate-900 text-slate-300 pt-8 md:pt-16 pb-28 md:pb-12 mt-auto border-t border-slate-800 font-sans text-start">
      <div className="container mx-auto px-4">
        {/* Footer Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 md:gap-10 border-b border-slate-800 pb-8 md:pb-12">
          {/* Column 1: Brand Info */}
          <div className="w-full">
            <div className="flex items-center gap-3 mb-4 md:mb-6">
              <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center text-white font-black text-xl shadow-lg shadow-blue-500/20">A</div>
              <span className="text-xl font-black text-white">{lang === 'ar' ? 'شركة علاء الإعلانية' : 'Alaa Reklam'}</span>
            </div>
            <p className="leading-relaxed mb-4 md:mb-6 text-slate-400 text-xs md:text-sm">
              {lang === 'ar' 
                ? 'شركة العلاء الإعلانية وجهتك الأولى لخدمات الطباعة، الدعاية، والإعلان بأعلى معايير الجودة والاحترافية في تركيا.' 
                : 'Alaa Reklam Şirketi. Yüksek kalite ve profesyonellik standartlarında baskı ve reklam hizmetleri için ilk adresiniz.'}
            </p>
            <div className="flex gap-3">
              <a href="https://facebook.com/alaareklam" target="_blank" rel="noopener noreferrer" className="w-9 h-9 rounded-xl bg-slate-800 flex items-center justify-center text-slate-300 hover:bg-blue-600 hover:text-white transition cursor-pointer" title="Facebook"><i className="fab fa-facebook-f text-sm"></i></a>
              <a href="https://instagram.com/alaareklam" target="_blank" rel="noopener noreferrer" className="w-9 h-9 rounded-xl bg-slate-800 flex items-center justify-center text-slate-300 hover:bg-pink-600 hover:text-white transition cursor-pointer" title="Instagram"><i className="fab fa-instagram text-sm"></i></a>
              <a href={`https://wa.me/${CONTACT_INFO.whatsapp}`} target="_blank" rel="noopener noreferrer" className="w-9 h-9 rounded-xl bg-slate-800 flex items-center justify-center text-slate-300 hover:bg-green-500 hover:text-white transition cursor-pointer" title="WhatsApp"><i className="fab fa-whatsapp text-sm"></i></a>
              <a href={`tel:${CONTACT_INFO.phone}`} className="w-9 h-9 rounded-xl bg-slate-800 flex items-center justify-center text-slate-300 hover:bg-amber-500 hover:text-slate-950 transition cursor-pointer" title={lang === 'ar' ? 'الاتصال المباشر' : 'Telefon'}><i className="fas fa-phone-alt text-sm"></i></a>
            </div>
          </div>
          
          {/* Column 2: Quick Links & Sitemap */}
          <div className={isShopPage ? 'hidden md:block' : ''}>
            <h3 className="text-white font-black text-base md:text-lg mb-4 md:mb-6 flex items-center gap-2">
              <span className="w-1 h-5 bg-blue-500 rounded-full"></span>
              {lang === 'ar' ? 'روابط سريعة' : 'Hızlı Linkler'}
            </h3>
            <ul className="space-y-3 text-xs md:text-sm">
              <li>
                <button onClick={() => setPage('shop')} className="hover:text-blue-400 transition flex items-center gap-2 text-slate-400 cursor-pointer">
                  {lang === 'ar' ? 'المتجر والمنتجات' : 'Mağaza'}
                </button>
              </li>
              <li>
                <button onClick={() => setPage('portfolio')} className="hover:text-amber-400 transition flex items-center gap-2 text-slate-400 cursor-pointer font-bold">
                  {lang === 'ar' ? 'معرض الأعمال' : 'Portföy Galerisi'}
                </button>
              </li>
              <li>
                <button onClick={() => setPage('about')} className="hover:text-blue-400 transition flex items-center gap-2 text-slate-400 cursor-pointer">
                  {lang === 'ar' ? 'من نحن' : 'Hakkımızda'}
                </button>
              </li>
              <li>
                <button onClick={() => setPage('faq')} className="hover:text-blue-400 transition flex items-center gap-2 text-slate-400 cursor-pointer">
                  {lang === 'ar' ? 'الأسئلة الشائعة' : 'Sıkça Sorulan Sorular'}
                </button>
              </li>
              <li>
                <button onClick={() => setPage('contact')} className="hover:text-blue-400 transition flex items-center gap-2 text-slate-400 cursor-pointer">
                  {lang === 'ar' ? 'اتصل بنا' : 'İletişim'}
                </button>
              </li>
              <li>
                <button onClick={() => setPage('tracking')} className="hover:text-orange-400 transition flex items-center gap-2 text-slate-400 cursor-pointer">
                  {lang === 'ar' ? 'تتبع الشحنات' : 'Kargo Takip'}
                </button>
              </li>
            </ul>
          </div>

          {/* Column 3: Legal Section */}
          <div className={isShopPage ? 'hidden md:block' : ''}>
            <h3 className="text-white font-black text-base md:text-lg mb-4 md:mb-6 flex items-center gap-2">
              <span className="w-1 h-5 bg-orange-500 rounded-full"></span>
              {lang === 'ar' ? 'الشروط والسياسات القانونية' : 'Yasal Şartlar ve Politikalar'}
            </h3>
            <ul className="space-y-2.5 text-xs md:text-sm">
              <li>
                <button 
                  type="button"
                  onClick={() => setPage('legal-privacy')} 
                  className="hover:text-orange-400 transition flex items-center gap-2 text-slate-300 font-bold text-left cursor-pointer"
                >
                  <i className="fas fa-user-shield text-[10px] text-blue-400"></i> {lang === 'ar' ? 'سياسة الخصوصية' : 'Gizlilik Politikası'}
                </button>
              </li>
              <li>
                <button 
                  type="button"
                  onClick={() => setPage('legal-terms')} 
                  className="hover:text-orange-400 transition flex items-center gap-2 text-slate-300 font-bold text-left cursor-pointer"
                >
                  <i className="fas fa-scale-balanced text-[10px] text-indigo-400"></i> {lang === 'ar' ? 'شروط الاستخدام' : 'Kullanım Koşulları'}
                </button>
              </li>
              <li>
                <button 
                  type="button"
                  onClick={() => setPage('legal-sales')} 
                  className="hover:text-orange-400 transition flex items-center gap-2 text-slate-400 text-left cursor-pointer"
                >
                  <i className="fas fa-file-contract text-[10px] text-orange-500"></i> {lang === 'ar' ? 'عقد البيع عن بعد' : 'Mesafeli Satış Sözleşmesi'}
                </button>
              </li>
              <li>
                <button 
                  type="button"
                  onClick={() => setPage('legal-pre')} 
                  className="hover:text-orange-400 transition flex items-center gap-2 text-slate-400 text-left cursor-pointer"
                >
                  <i className="fas fa-info-circle text-[10px] text-orange-500"></i> {lang === 'ar' ? 'نموذج المعلومات الأولية' : 'Ön Bilgilendirme Formu'}
                </button>
              </li>
              <li>
                <button 
                  type="button"
                  onClick={() => setPage('legal-return')} 
                  className="hover:text-orange-400 transition flex items-center gap-2 text-slate-400 text-left cursor-pointer"
                >
                  <i className="fas fa-undo-alt text-[10px] text-orange-500"></i> {lang === 'ar' ? 'سياسة الإرجاع والضمان' : 'İade ve İptal Şartları'}
                </button>
              </li>
              <li>
                <button 
                  type="button"
                  onClick={() => setPage('legal-kvkk')} 
                  className="hover:text-orange-400 transition flex items-center gap-2 text-slate-400 text-left cursor-pointer"
                >
                  <i className="fas fa-shield-alt text-[10px] text-orange-500"></i> {lang === 'ar' ? 'حماية البيانات (KVKK)' : 'KVKK Aydınlatma Metni'}
                </button>
              </li>
            </ul>
          </div>

          {/* Column 4: Contact info */}
          <div className={isShopPage ? 'hidden md:block' : ''}>
            <h3 className="text-white font-black text-base md:text-lg mb-4 md:mb-6 flex items-center gap-2">
              <span className="w-1 h-5 bg-blue-500 rounded-full"></span>
              {lang === 'ar' ? 'تواصل معنا' : 'Bize Ulaşın'}
            </h3>
            <ul className="space-y-4 text-xs md:text-sm text-slate-400">
              <li className="flex items-start gap-3">
                <div className="w-8 h-8 bg-slate-800 rounded-xl flex items-center justify-center text-blue-500 shrink-0"><i className="fas fa-map-marker-alt text-xs"></i></div>
                <span>{CONTACT_INFO.address}</span>
              </li>
              <li className="flex items-start gap-3">
                <div className="w-8 h-8 bg-slate-800 rounded-xl flex items-center justify-center text-blue-500 shrink-0"><i className="fas fa-phone text-xs"></i></div>
                <span dir="ltr">{CONTACT_INFO.phone}</span>
              </li>
              <li className="flex items-start gap-3">
                <div className="w-8 h-8 bg-slate-800 rounded-xl flex items-center justify-center text-blue-500 shrink-0"><i className="fas fa-envelope text-xs"></i></div>
                <span>{CONTACT_INFO.email}</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-6 text-xs text-slate-500 font-medium border-t border-slate-800/40 mt-4">
          <div>
            {lang === 'ar' ? (
              <>&copy; {new Date().getFullYear()} شركة علاء ريكلام للدعاية والإعلان. جميع الحقوق محفوظة. | مرسين، تركيا</>
            ) : (
              <>&copy; {new Date().getFullYear()} Alaa Reklam & Advertising Co. Tüm Hakları Saklıdır. | Mersin, Türkiye</>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
};

export default React.memo(Footer);
