
import React from 'react';
import { CONTACT_INFO } from '../constants';
import { Lang } from '../types';

interface FooterProps {
  lang: Lang;
  setPage: (p: string) => void;
}

const Footer: React.FC<FooterProps> = ({ lang, setPage }) => {
  return (
    <footer className="bg-slate-900 text-slate-300 pt-16 pb-8 mt-auto border-t border-slate-800">
      <div className="container mx-auto px-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-12 border-b border-slate-800 pb-12">
          <div>
            <div className="flex items-center gap-3 mb-6">
              <div className="w-10 h-10 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold text-xl">A</div>
              <span className="text-xl font-bold text-white">{lang === 'ar' ? 'شركة علاء الإعلانية' : 'Alaa Reklam'}</span>
            </div>
            <p className="leading-relaxed mb-6 text-slate-400">
              {lang === 'ar' 
                ? 'شركة العلاء الاعلانية وجهتك الأولى لخدمات الطباعة، الدعاية، والإعلان بأعلى معايير الجودة والاحترافية.' 
                : 'Alaa Reklam Şirketi. Yüksek kalite ve profesyonellik standartlarında baskı ve reklam hizmetleri için ilk adresiniz.'}
            </p>
            <div className="flex gap-4">
              <a href="#" className="w-10 h-10 rounded-lg bg-slate-800 flex items-center justify-center hover:bg-blue-600 hover:text-white transition"><i className="fab fa-facebook-f"></i></a>
              <a href="#" className="w-10 h-10 rounded-lg bg-slate-800 flex items-center justify-center hover:bg-pink-600 hover:text-white transition"><i className="fab fa-instagram"></i></a>
              <a href={`https://wa.me/${CONTACT_INFO.whatsapp}`} className="w-10 h-10 rounded-lg bg-slate-800 flex items-center justify-center hover:bg-green-500 hover:text-white transition"><i className="fab fa-whatsapp"></i></a>
            </div>
          </div>
          
          <div>
            <h3 className="text-white font-bold text-lg mb-6 flex items-center gap-2">
              <span className="w-1 h-6 bg-blue-500 rounded"></span>
              {lang === 'ar' ? 'روابط سريعة' : 'Hızlı Linkler'}
            </h3>
            <ul className="space-y-3">
              <li><button onClick={() => setPage('shop')} className="hover:text-blue-400 transition flex items-center gap-2"><i className="fas fa-chevron-right text-xs text-blue-600"></i> {lang === 'ar' ? 'المتجر' : 'Mağaza'}</button></li>
              <li><button onClick={() => setPage('profile')} className="hover:text-blue-400 transition flex items-center gap-2"><i className="fas fa-chevron-right text-xs text-blue-600"></i> {lang === 'ar' ? 'إدارة وتتبع الطلبات 📦' : 'Sipariş Takip & Yönetim 📦'}</button></li>
              <li><button onClick={() => setPage('about')} className="hover:text-blue-400 transition flex items-center gap-2"><i className="fas fa-chevron-right text-xs text-blue-600"></i> {lang === 'ar' ? 'من نحن' : 'Hakkımızda'}</button></li>
              <li><button onClick={() => setPage('contact')} className="hover:text-blue-400 transition flex items-center gap-2"><i className="fas fa-chevron-right text-xs text-blue-600"></i> {lang === 'ar' ? 'اتصل بنا' : 'İletişim'}</button></li>
            </ul>
          </div>

          <div>
            <h3 className="text-white font-bold text-lg mb-6 flex items-center gap-2">
              <span className="w-1 h-6 bg-blue-500 rounded"></span>
              {lang === 'ar' ? 'تواصل معنا' : 'Bize Ulaşın'}
            </h3>
            <ul className="space-y-4">
              <li className="flex items-start gap-4">
                <div className="w-8 h-8 bg-slate-800 rounded flex items-center justify-center text-blue-500 shrink-0"><i className="fas fa-map-marker-alt"></i></div>
                <span>{CONTACT_INFO.address}</span>
              </li>
              <li className="flex items-start gap-4">
                <div className="w-8 h-8 bg-slate-800 rounded flex items-center justify-center text-blue-500 shrink-0"><i className="fas fa-phone"></i></div>
                <span dir="ltr">{CONTACT_INFO.phone}</span>
              </li>
              <li className="flex items-start gap-4">
                <div className="w-8 h-8 bg-slate-800 rounded flex items-center justify-center text-blue-500 shrink-0"><i className="fas fa-envelope"></i></div>
                <span>{CONTACT_INFO.email}</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="text-center pt-8 text-sm text-slate-500">
          &copy; {new Date().getFullYear()} Alaa Advertising Co. All rights reserved.
        </div>
      </div>
    </footer>
  );
};

export default React.memo(Footer);
