
import React, { useState, useEffect } from 'react';
import { Lang, Product, CartItem } from '../types';
import { CATEGORIES, TESTIMONIALS, CONTACT_INFO, PRODUCTS_DB } from '../constants';
import ProductCard from './ProductCard';

interface HomeWidgetsProps {
  lang: Lang;
  onCategoryClick: (id: number) => void;
}

const FeaturedCategories: React.FC<HomeWidgetsProps> = React.memo(({ lang, onCategoryClick }) => {
  // Ordered sequence exactly as shown in screenshot: Business Cards, Stickers/Vinyl, Signs/Boards, Promo Gifts, Apparel, Packaging
  const featuredIds = [9, 3, 2, 18, 17, 14];
  const featuredCats = featuredIds
    .map(id => CATEGORIES.find(c => c.id === id))
    .filter((c): c is typeof CATEGORIES[0] => !!c);

  return (
    <div className="py-16 bg-[#fafbfc] border-y border-slate-100/80">
      <div className="container mx-auto px-4 max-w-6xl">
        <div className="text-center mb-12">
          <h2 className="text-xl md:text-2xl font-extrabold text-slate-500 tracking-wide uppercase opacity-90">
            {lang === 'ar' ? 'اختصارات سريعة لأهم منتجاتنا' : 'En Popüler Ürünlerimizin Hızlı Kısayolları'}
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
          {featuredCats.map(cat => (
            <button
              key={cat.id}
              onClick={() => onCategoryClick(cat.id)}
              className="flex flex-col items-center justify-center p-8 py-11 bg-[#f8fafc]/60 hover:bg-white border border-[#e2e8f0]/40 hover:border-blue-200/50 rounded-[24px] transition-all duration-300 hover:shadow-xl hover:shadow-slate-100/40 hover:-translate-y-1.5 group cursor-pointer"
            >
              <div className="w-16 h-16 bg-white border border-[#e2e8f0]/30 rounded-full flex items-center justify-center text-blue-600 shadow-md shadow-blue-100/40 mb-6 group-hover:scale-110 transition-transform duration-300">
                <i className={`fas ${cat.icon} text-xl md:text-2xl`}></i>
              </div>
              <span className="font-extrabold text-slate-800 text-sm md:text-base tracking-wide group-hover:text-blue-700 transition-colors">
                {lang === 'ar' ? cat.nameAr : cat.nameTr}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
});

const Testimonials: React.FC<{ lang: Lang }> = React.memo(({ lang }) => {
  return (
    <div className="py-16 bg-slate-50 border-t border-slate-200">
      <div className="container mx-auto px-4">
        <div className="text-center mb-12">
           <span className="text-blue-600 font-bold text-sm tracking-wider uppercase mb-2 block">
             {lang === 'ar' ? 'آراء العملاء' : 'Müşteri Yorumları'}
           </span>
           <h2 className="text-3xl md:text-4xl font-bold text-slate-800">
             {lang === 'ar' ? 'شركاء النجاح يثقون بنا' : 'Başarı Ortaklarımız Bize Güveniyor'}
           </h2>
        </div>

        <div className="grid md:grid-cols-3 gap-8">
          {TESTIMONIALS.map(t => (
            <div key={t.id} className="bg-white p-8 rounded-2xl shadow-sm hover:shadow-md transition border border-slate-100 relative">
              <i className="fas fa-quote-right absolute top-6 right-6 text-blue-100 text-4xl"></i>
              <div className="flex text-amber-400 mb-4 text-sm">
                {[...Array(t.stars)].map((_, i) => <i key={i} className="fas fa-star"></i>)}
              </div>
              <p className="text-slate-600 leading-relaxed mb-6 italic relative z-10">
                "{lang === 'ar' ? t.textAr : t.textTr}"
              </p>
              <div className="flex items-center gap-4">
                  <div className="w-10 h-10 bg-slate-200 rounded-full flex items-center justify-center font-bold text-slate-500">
                     {t.name.charAt(0)}
                  </div>
                  <div>
                     <h4 className="font-bold text-slate-800 text-sm">{t.name}</h4>
                     <span className="text-xs text-slate-400 uppercase tracking-wide">{t.role}</span>
                  </div>
              </div>
            </div>
          ))}
        </div>

        {/* Security & Payment Trust Badges (Under Success Partners) */}
        <div className="mt-16 pt-12 border-t border-slate-200/80 max-w-6xl mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            
            {/* Column 1: Safe Shopping */}
            <div className="bg-[#F8FAFC] border border-slate-200/60 p-6 rounded-2xl flex flex-col items-center justify-center gap-4 shadow-sm hover:shadow-md transition-all duration-300 text-center">
              <h3 className="text-lg font-black text-slate-800 tracking-wide flex items-center justify-center gap-2 select-none">
                <span className="text-blue-600"><i className="fas fa-shield-alt text-xl"></i></span>
                {lang === 'ar' ? 'التسوق الآمن' : 'Güvenli Alışveriş'}
              </h3>
              
              <div className="flex flex-wrap items-center justify-center gap-3 w-full">
                {/* Mastercard */}
                <div className="bg-white p-2 rounded-xl border border-slate-200/80 h-14 w-24 flex items-center justify-center shadow-sm select-none hover:border-orange-400 hover:shadow-md hover:scale-105 transition duration-200" title="Mastercard">
                  <svg viewBox="0 0 100 60" className="h-full w-full">
                    <circle cx="40" cy="25" r="18" fill="#EB001B" />
                    <circle cx="60" cy="25" r="18" fill="#F79E1B" opacity="0.9" />
                    <path d="M 50 10.15 A 18 18 0 0 1 50 39.85 A 18 18 0 0 1 50 10.15 Z" fill="#FF5F00" />
                    <text x="50" y="54" fill="#1E293B" fontSize="7.5" fontWeight="600" fontFamily='"Inter", sans-serif' textAnchor="middle">mastercard</text>
                  </svg>
                </div>

                {/* American Express */}
                <div className="bg-[#0170B9] p-2 rounded-xl border border-blue-500/20 h-14 w-24 flex items-center justify-center shadow-sm select-none hover:shadow-md hover:scale-105 transition duration-200" title="American Express">
                  <svg viewBox="0 0 100 60" className="h-full w-full">
                    <rect width="100" height="60" rx="8" fill="#0170B9" />
                    <rect x="4" y="4" width="92" height="52" rx="6" fill="none" stroke="#66B8E4" strokeWidth="2" />
                    <text x="50" y="24" fill="#FFFFFF" fontSize="10.5" fontWeight="900" fontFamily='"Inter", sans-serif' textAnchor="middle" letterSpacing="1">AMERICAN</text>
                    <text x="50" y="45" fill="#FFFFFF" fontSize="10.5" fontWeight="900" fontFamily='"Inter", sans-serif' textAnchor="middle" letterSpacing="2.5">EXPRESS</text>
                  </svg>
                </div>

                {/* Visa */}
                <div className="bg-white p-2 rounded-xl border border-slate-200/80 h-14 w-24 flex items-center justify-center shadow-sm select-none hover:border-blue-500 hover:shadow-md hover:scale-105 transition duration-200" title="Visa">
                  <svg viewBox="0 0 100 60" className="h-full w-full" fill="#1A1F71">
                    <g transform="translate(6, 12)">
                      <path d="M21.5 5h12l-7.5 25h-12L21.5 5z" fill="#1A1F71" />
                      <path d="M37.5 5c-1.5-.5-3.5-1-5.5-1-5.5 0-9.5 3-9.5 7.5 0 3 2.5 5 5 6.2 2.2 1.1 3 1.8 3 2.8 0 1.5-1.8 2.2-3.5 2.2-2.2 0-3.5-.5-4.5-1l-.6 4c1.2.5 3.2.9 5.2.9 5.5 0 9.2-2.8 9.2-7 0-2.4-1.4-4-4.5-5.5-1.8-1-3-1.6-3-2.6 0-.9 1-1.9 3.2-1.9 1.8 0 3 .4 3.8.8l.6-4.2z" fill="#1A1F71" transform="translate(14, 0)" />
                      <path d="M54.5 5h-9.5c-2.5 0-4.5 1.5-5.5 3.8l-13 31.2h12l2.5-7h15l1.2 7h10.3l-6-35zm-11 19.8l5-13.8 2.8 13.8h-7.8z" fill="#1A1F71" transform="translate(18, 0)" />
                      <path d="M15.5 5L7 22l-1-5.5c-.7-2.8-2.8-5.8-5.5-7.2l.2-.3h14.8z" fill="#F7A800" />
                    </g>
                  </svg>
                </div>

                {/* Troy */}
                <div className="bg-white p-2 rounded-xl border border-slate-200/80 h-14 w-24 flex items-center justify-center shadow-sm select-none hover:border-amber-500 hover:shadow-md hover:scale-105 transition duration-200" title="troy">
                  <svg viewBox="0 0 100 60" className="h-full w-full">
                    <text x="50" y="32" fill="#1E293B" fontSize="28" fontWeight="950" fontStyle="italic" fontFamily='"Inter", sans-serif' textAnchor="middle" letterSpacing="-1">troy</text>
                    <path d="M22 38 C 32 42, 68 42, 78 38" stroke="#F59E0B" strokeWidth="4.5" strokeLinecap="round" fill="none" />
                  </svg>
                </div>
              </div>
            </div>

            {/* Column 2: Safety & Security Certificates */}
            <div className="bg-[#F8FAFC] border border-slate-200/60 p-6 rounded-2xl flex flex-col items-center justify-center gap-4 shadow-sm hover:shadow-md transition-all duration-300 text-center">
              <h3 className="text-lg font-black text-slate-800 tracking-wide flex items-center justify-center gap-2 select-none">
                <span className="text-blue-600"><i className="fas fa-stamp text-xl"></i></span>
                {lang === 'ar' ? 'شهادة السلامة والضمان' : 'Güvenlik ve Kalite Sertifikaları'}
              </h3>
              
              <div className="flex flex-wrap items-center justify-center gap-3 w-full">
                {/* ETBIS */}
                <div className="bg-white p-2 rounded-xl border border-slate-200/80 h-14 w-28 flex items-center justify-center shadow-sm select-none hover:border-red-500 hover:shadow-lg hover:scale-105 transition duration-200" title="ETBİS">
                  <svg viewBox="0 0 100 45" className="h-full w-full">
                    <g transform="translate(6, 4)" fill="#1E293B">
                      <rect width="36" height="36" rx="4" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1" />
                      <rect x="3" y="3" width="9" height="9" />
                      <rect x="5" y="5" width="5" height="5" fill="#FFFFFF" />
                      <rect x="24" y="3" width="9" height="9" />
                      <rect x="26" y="5" width="5" height="5" fill="#FFFFFF" />
                      <rect x="3" y="24" width="9" height="9" />
                      <rect x="5" y="26" width="5" height="5" fill="#FFFFFF" />
                      <rect x="15" y="4" width="6" height="3" />
                      <rect x="15" y="9" width="3" height="6" />
                      <rect x="4" y="15" width="6" height="3" />
                      <rect x="24" y="15" width="3" height="6" />
                      <rect x="15" y="24" width="6" height="3" />
                      <rect x="24" y="24" width="9" height="9" fill="#E11D48" />
                      <g transform="translate(14, 14)" fill="#E11D48">
                        <path d="M1 1h1.5l1.5 4h3.5l1-3h-5.5" stroke="#E11D48" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                        <circle cx="3.5" cy="6.5" r="1" />
                        <circle cx="6.5" cy="6.5" r="1" />
                      </g>
                    </g>
                    <text x="49" y="20" fill="#E11D48" fontSize="13" fontWeight="950" fontFamily="sans-serif">ETBİS</text>
                    <text x="49" y="32" fill="#4B5563" fontSize="7.5" fontWeight="700" fontFamily="sans-serif">'e Kayıtlıdır.</text>
                  </svg>
                </div>

                {/* TR GO */}
                <div className="bg-white p-2 rounded-xl border border-slate-200/80 h-14 w-28 flex items-center justify-center shadow-sm select-none hover:border-cyan-500 hover:shadow-lg hover:scale-105 transition duration-200" title="TR-GO">
                  <svg viewBox="0 0 100 45" className="h-full w-full">
                    <g transform="translate(6, 4)">
                      <circle cx="18" cy="18" r="15" fill="none" stroke="#0ea5e9" strokeWidth="2.5" />
                      <circle cx="18" cy="18" r="11" fill="none" stroke="#22d3ee" strokeWidth="1" />
                      <text x="16" y="24" fill="#0EA5E9" fontSize="11" fontWeight="950" fontFamily="sans-serif" textAnchor="middle">TR</text>
                      <text x="16" y="13" fill="#0EA5E9" fontSize="6.5" fontWeight="950" fontFamily="sans-serif" textAnchor="middle">GO</text>
                      <polygon points="27,11 28,13 30,13 28.5,14.5 29,16.5 27,15 25,16.5 25.5,14.5 24,13 26,13" fill="#0EA5E9" />
                    </g>
                    <text x="46" y="20" fill="#0ea5e9" fontSize="12" fontWeight="950" fontFamily="sans-serif">GÜVEN</text>
                    <text x="46" y="32" fill="#4B5563" fontSize="7.5" fontWeight="700" fontFamily="sans-serif">DAMGASI</text>
                  </svg>
                </div>

                {/* PCI DSS */}
                <div className="bg-white p-2 rounded-xl border border-slate-200/80 h-14 w-28 flex items-center justify-center shadow-sm select-none hover:border-emerald-500 hover:shadow-lg hover:scale-105 transition duration-200" title="PCI DSS">
                  <svg viewBox="0 0 100 45" className="h-full w-full">
                    <g transform="translate(6, 4)">
                      <circle cx="18" cy="18" r="14" fill="#10B981" />
                      <circle cx="18" cy="18" r="12" fill="none" stroke="#FFFFFF" strokeWidth="1" strokeDasharray="2,2" />
                      <path d="M12 18 L16 22 L24 13" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                    </g>
                    <text x="44" y="20" fill="#111827" fontSize="10.5" fontWeight="950" fontFamily="sans-serif">PCI-DSS</text>
                    <text x="44" y="32" fill="#10B981" fontSize="7.5" fontWeight="700" fontFamily="sans-serif">COMPLIANT</text>
                  </svg>
                </div>

                {/* ISO 27001 */}
                <div className="bg-white p-2 rounded-xl border border-slate-200/80 h-14 w-28 flex items-center justify-center shadow-sm select-none hover:border-blue-500 hover:shadow-lg hover:scale-105 transition duration-200" title="ISO 27001">
                  <svg viewBox="0 0 100 45" className="h-full w-full">
                    <g transform="translate(6, 4)">
                      <polygon points="18,4 21.5,10.5 28.5,11.5 23.5,16.5 25,23.5 18,20 11,23.5 12.5,16.5 7.5,11.5 14.5,10.5" fill="#3B82F6" />
                      <circle cx="18" cy="18" r="9" fill="#1E3A8A" />
                      <text x="18" y="20.5" fill="#FFFFFF" fontSize="7.5" fontWeight="950" textAnchor="middle" fontFamily="sans-serif">ISO</text>
                    </g>
                    <text x="44" y="20" fill="#1E3A8A" fontSize="10.5" fontWeight="950" fontFamily="sans-serif">ISO 27001</text>
                    <text x="44" y="32" fill="#3B82F6" fontSize="7.5" fontWeight="700" fontFamily="sans-serif">SECURED</text>
                  </svg>
                </div>
              </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
});

const CLIENT_LOGOS_DATA = [
  {
    name: "Saray Restaurant",
    svg: (
      <svg className="h-8 w-auto text-slate-400 group-hover:text-amber-600 transition-colors duration-300" viewBox="0 0 160 40" fill="currentColor">
        <g transform="translate(5, 5)">
          <path d="M15 2 A 12 12 0 0 0 3 14 A 12 12 0 0 0 15 26 A 12 12 0 0 0 27 14 A 12 12 0 0 0 15 2" className="opacity-30" />
          <path d="M11 9 C 11 9, 13 7, 15 7 C 17 7, 19 9, 19 9 L 19 19 C 19 19, 17 21, 15 21 C 13 21, 11 19, 11 19 Z" />
          <path d="M15 4 L 15 7 M9 14 L 11 14 M19 14 L 21 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </g>
        <text x="42" y="25" fontSize="18" fontWeight="bold" fontFamily="serif" letterSpacing="2">SARAY</text>
        <text x="42" y="34" fontSize="8" fontWeight="bold" fontFamily="sans-serif" letterSpacing="1" className="opacity-60">RESTAURANT</text>
      </svg>
    )
  },
  {
    name: "Golden Real Estate",
    svg: (
      <svg className="h-8 w-auto text-slate-400 group-hover:text-yellow-600 transition-colors duration-300" viewBox="0 0 180 40" fill="currentColor">
        <g transform="translate(5, 4)">
          <circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M16 7 L 8 15 L 11 15 L 11 23 L 15 23 L 15 18 L 17 18 L 17 23 L 21 23 L 21 15 L 24 15 Z" />
        </g>
        <text x="44" y="22" fontSize="16" fontWeight="900" fontFamily="sans-serif" letterSpacing="3">GOLDEN</text>
        <text x="44" y="32" fontSize="8" fontWeight="bold" fontFamily="sans-serif" letterSpacing="1.5" className="opacity-60">REAL ESTATE</text>
      </svg>
    )
  },
  {
    name: "Yıldız Group",
    svg: (
      <svg className="h-8 w-auto text-slate-400 group-hover:text-blue-600 transition-colors duration-300" viewBox="0 0 160 40" fill="currentColor">
        <g transform="translate(5, 5)">
          <polygon points="15,2 18,10 27,10 20,15 23,24 15,18 7,24 10,15 3,10 12,10" />
          <path d="M 2 24 L 28 24" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3,3" />
        </g>
        <text x="42" y="23" fontSize="16" fontWeight="900" fontStyle="italic" fontFamily="sans-serif" letterSpacing="1">YILDIZ</text>
        <text x="42" y="32" fontSize="8" fontWeight="bold" fontFamily="sans-serif" letterSpacing="2" className="opacity-60">HOLDING</text>
      </svg>
    )
  },
  {
    name: "Alp İnşaat",
    svg: (
      <svg className="h-8 w-auto text-slate-400 group-hover:text-emerald-600 transition-colors duration-300" viewBox="0 0 160 40" fill="currentColor">
        <g transform="translate(5, 5)">
          <path d="M4 25 L 12 7 L 20 25 Z" />
          <path d="M15 25 L 21 12 L 27 25 Z" className="opacity-60" />
          <path d="M0 25 L 6 15 L 12 25 Z" className="opacity-80" />
        </g>
        <text x="38" y="23" fontSize="18" fontWeight="900" fontFamily="sans-serif" letterSpacing="2">ALP</text>
        <text x="38" y="32" fontSize="8" fontWeight="bold" fontFamily="sans-serif" letterSpacing="3" className="opacity-60">INSAAT</text>
      </svg>
    )
  },
  {
    name: "Pera Bakery",
    svg: (
      <svg className="h-8 w-auto text-slate-400 group-hover:text-orange-500 transition-colors duration-300" viewBox="0 0 160 40" fill="currentColor">
        <g transform="translate(5, 5)">
          <path d="M15 25 C 10 20, 10 10, 15 3 C 20 10, 20 20, 15 25 Z" className="opacity-30" />
          <circle cx="15" cy="8" r="2" />
          <circle cx="11" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
          <circle cx="11" cy="17" r="2" />
          <circle cx="19" cy="17" r="2" />
          <path d="M15 8 L 15 26" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </g>
        <text x="38" y="23" fontSize="18" fontWeight="bold" fontStyle="italic" fontFamily="serif" letterSpacing="1">Pera</text>
        <text x="38" y="32" fontSize="8" fontWeight="bold" fontFamily="sans-serif" letterSpacing="2.5" className="opacity-60">BAKERY</text>
      </svg>
    )
  },
  {
    name: "Mersin Port",
    svg: (
      <svg className="h-8 w-auto text-slate-400 group-hover:text-cyan-600 transition-colors duration-300" viewBox="0 0 170 40" fill="currentColor">
        <g transform="translate(5, 5)">
          <circle cx="15" cy="7" r="3" fill="none" stroke="currentColor" strokeWidth="2.5" />
          <path d="M15 7 L 15 21" stroke="currentColor" strokeWidth="2.5" />
          <path d="M7 12 L 23 12" stroke="currentColor" strokeWidth="2" />
          <path d="M6 16 C 6 22, 24 22, 24 16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        </g>
        <text x="38" y="22" fontSize="16" fontWeight="900" fontFamily="sans-serif" letterSpacing="1">MERSIN</text>
        <text x="38" y="32" fontSize="8" fontWeight="bold" fontFamily="sans-serif" letterSpacing="4" className="opacity-60">PORT</text>
      </svg>
    )
  }
];

const ClientLogos: React.FC<{ lang: Lang }> = React.memo(({ lang }) => {
    return (
        <div className="py-12 bg-white border-y border-slate-100">
            <div className="container mx-auto px-4">
                <p className="text-center text-slate-400 text-xs font-bold mb-8 uppercase tracking-widest">
                    {lang === 'ar' ? 'نفخر بخدمة كبرى الشركات والمتاجر والماركات المحلية' : 'Büyük Markalara ve Yerel İşletmelere Hizmet Vermekten Gurur Duyuyoruz'}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-6 md:gap-8 items-center justify-center">
                    {CLIENT_LOGOS_DATA.map((logo, idx) => (
                        <div key={idx} className="group flex items-center justify-center p-3 hover:bg-slate-50/80 rounded-xl transition-all duration-300 cursor-pointer border border-transparent hover:border-slate-100 shadow-sm hover:shadow-md hover:-translate-y-0.5" title={logo.name}>
                            {logo.svg}
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
});

const PromoBanner: React.FC<{ lang: Lang }> = React.memo(({ lang }) => {
  return (
    <div className="bg-blue-900 text-white py-12 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-white/5 rounded-full blur-3xl transform translate-x-1/2 -translate-y-1/2"></div>
        <div className="absolute bottom-0 left-0 w-64 h-64 bg-white/5 rounded-full blur-3xl transform -translate-x-1/2 translate-y-1/2"></div>
        
        <div className="container mx-auto px-4 relative z-10 flex flex-col md:flex-row items-center justify-between gap-6 text-center md:text-start">
            <div>
                <h2 className="text-2xl md:text-3xl font-bold mb-2">
                    {lang === 'ar' ? 'لديك تصميم جاهز؟' : 'Tasarımınız Hazır mı?'}
                </h2>
                <p className="text-blue-200 text-lg">
                    {lang === 'ar' 
                        ? 'أرسل ملفك الآن ونحن نتكفل بالباقي بجودة لا تضاهى.' 
                        : 'Dosyanızı şimdi gönderin, gerisini eşsiz kalitemizle biz halledelim.'}
                </p>
            </div>
            <a 
                href={`https://wa.me/${CONTACT_INFO.whatsapp}`} 
                target="_blank" 
                rel="noreferrer"
                className="bg-white text-blue-900 px-8 py-3 rounded-xl font-bold hover:bg-blue-50 transition shadow-lg flex items-center gap-2"
            >
                <i className="fab fa-whatsapp text-xl text-green-500"></i>
                {lang === 'ar' ? 'تواصل معنا' : 'Bize Ulaşın'}
            </a>
        </div>
    </div>
  );
});

// --- New Component: Curated Products for Homepage ---
interface LatestProductsProps {
    lang: Lang;
    onOpenModal: (product: Product) => void;
    onOpenOptionModal?: (product: Product) => void;
    onViewAll: () => void;
    favorites?: string[];
    toggleFavorite?: (id: string) => void;
    addToCart?: (item: CartItem) => void;
}

const LatestProducts: React.FC<LatestProductsProps> = React.memo(({ lang, onOpenModal, onOpenOptionModal, onViewAll, favorites = [], toggleFavorite, addToCart }) => {
    // Select specific diverse products to showcase
    // IDs based on constants.ts: CYP (Card), ROLLUP (Stand), MUG (Gift), LOGO (Design), PAPER-BAG (Packaging), KHT-SERIES (Sign), STICK-SUGAR (Rest), INVIT (Wedding)
    const showcaseIds = ['CYP', 'ROLLUP', 'MUG', 'LOGO', 'PAPER-BAG', 'KHT-SERIES', 'STICK-SUGAR', 'INVIT'];
    
    // Fallback to first 8 if IDs don't match, but prioritize the showcase list
    const displayedProducts = PRODUCTS_DB.filter(p => showcaseIds.includes(p.id));
    
    // If we don't have enough matches (e.g. ID typo), fill with first few items
    const finalDisplay = displayedProducts.length < 4 ? PRODUCTS_DB.slice(0, 8) : displayedProducts;

    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const timer = setTimeout(() => {
            setIsLoading(false);
        }, 600);
        return () => clearTimeout(timer);
    }, []);

    return (
        <div className="container mx-auto px-4 mt-16 mb-12">
            <div className="text-center mb-10">
                <h2 className="text-3xl font-bold text-slate-800 mb-2">
                    {lang === 'ar' ? 'الأكثر طلباً' : 'En Çok Satanlar'}
                </h2>
                <div className="w-16 h-1 bg-blue-500 mx-auto rounded-full mb-4"></div>
                <p className="text-slate-500">
                    {lang === 'ar' ? 'خدماتنا الإعلانية ومطبوعاتنا الأكثر طلباً ورواجاً في تركيا' : "Türkiye'de en çok tercih edilen reklam ve baskı çözümlerimiz"}
                </p>
            </div>

            {isLoading ? (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6 animate-fade-in">
                    {Array.from({ length: 4 }).map((_, i) => (
                        <div key={i} className="bg-white rounded-lg md:rounded-xl p-4 border border-gray-100 animate-pulse space-y-4">
                            <div className="h-48 md:h-60 bg-slate-200 rounded-lg w-full"></div>
                            <div className="h-4 bg-slate-200 rounded w-3/4"></div>
                            <div className="h-3 bg-slate-200 rounded w-1/2"></div>
                            <div className="pt-2 flex justify-between items-center">
                                <div className="h-6 bg-slate-200 rounded w-1/3"></div>
                                <div className="h-8 bg-slate-200 rounded-lg w-1/2"></div>
                            </div>
                        </div>
                    ))}
                </div>
            ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 md:gap-6 animate-fade-in">
                    {finalDisplay.map(product => (
                        <ProductCard 
                            key={product.id} 
                            product={product} 
                            lang={lang} 
                            onOpenModal={onOpenModal}
                            onOpenOptionModal={onOpenOptionModal}
                            isFavorite={favorites.includes(product.id)}
                            toggleFavorite={toggleFavorite}
                            addToCart={addToCart}
                        />
                    ))}
                </div>
            )}

            <div className="text-center mt-12">
                <button 
                    onClick={onViewAll}
                    className="inline-flex items-center gap-2 bg-white border-2 border-blue-600 text-blue-600 px-10 py-3 rounded-full font-bold hover:bg-blue-600 hover:text-white transition-all duration-300 shadow-md hover:shadow-lg"
                >
                    {lang === 'ar' ? 'عرض كل المنتجات' : 'Tüm Ürünleri Gör'}
                    <i className={`fas ${lang === 'ar' ? 'fa-arrow-left' : 'fa-arrow-right'}`}></i>
                </button>
            </div>
        </div>
    );
});

export { FeaturedCategories, Testimonials, ClientLogos, PromoBanner, LatestProducts };

export const ProcessWorkflow: React.FC<{ lang: Lang }> = React.memo(({ lang }) => {
  return (
    <div className="py-20 bg-gradient-to-b from-white to-slate-50/50 overflow-hidden border-t border-slate-100">
      <div className="container mx-auto px-4 max-w-6xl">
        
        {/* Section Header */}
        <div className="text-center mb-16">
          <span className="text-orange-500 font-extrabold text-xs uppercase tracking-widest mb-3 block">
            {lang === 'ar' ? 'رحلة منتجك معنا' : 'Sipariş Süreciniz'}
          </span>
          <h2 className="text-3xl md:text-4xl font-black text-slate-800 tracking-tight">
            {lang === 'ar' ? 'كيف نعمل؟ من الفكرة إلى باب بيتك' : 'Nasıl Çalışıyoruz? Fikirden Kapınıza'}
          </h2>
          <div className="w-16 h-1 bg-gradient-to-r from-orange-500 to-amber-500 mx-auto rounded-full mt-4"></div>
        </div>

        {/* 3 Steps Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative z-10 mb-20">
          
          {/* Card 1: Design */}
          <div className="group bg-white p-8 rounded-3xl border border-slate-100 shadow-sm hover:shadow-xl hover:-translate-y-1.5 transition-all duration-300 relative overflow-hidden flex flex-col justify-between">
            {/* Elegant Number badge */}
            <div className="absolute top-6 right-6 text-6xl font-black text-slate-50 opacity-[0.06] select-none group-hover:opacity-[0.12] transition-opacity duration-300">
              01
            </div>
            
            <div>
              {/* Dynamic SVG Icon */}
              <div className="w-14 h-14 bg-orange-50 rounded-2xl flex items-center justify-center text-orange-500 mb-6 group-hover:scale-110 group-hover:bg-orange-500 group-hover:text-white transition-all duration-300">
                <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                </svg>
              </div>

              <h3 className="text-lg font-black text-slate-800 mb-3 tracking-wide">
                {lang === 'ar' ? '1. تصميم احترافي' : '1. Profesyonel Tasarım'}
              </h3>
              
              <p className="text-slate-500 text-sm leading-relaxed mb-6 font-medium">
                {lang === 'ar' 
                  ? 'نقدم خدمة تصميم الهوية البصرية للعلامة التجارية بالإضافة لتصميم المطبوعات الورقية والإعلانية بكافة أنواعها بما يتوافق مع تطلعاتك وأهدافك التسويقية.' 
                  : 'Kurumsal kimlik tasarımının yanı sıra her türlü basılı ve reklam materyalinizin tasarımını, pazarlama hedeflerinize ve beklentilerinize en uygun şekilde hazırlıyoruz.'}
              </p>
            </div>

            <div className="pt-2 border-t border-slate-50 text-xs font-bold text-orange-500 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
              {lang === 'ar' ? 'إبداع بلا حدود' : 'Sınırsız Yaratıcılık'}
              <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[10px]`}></i>
            </div>
          </div>

          {/* Card 2: Execution */}
          <div className="group bg-white p-8 rounded-3xl border border-slate-100 shadow-sm hover:shadow-xl hover:-translate-y-1.5 transition-all duration-300 relative overflow-hidden flex flex-col justify-between">
            {/* Elegant Number badge */}
            <div className="absolute top-6 right-6 text-6xl font-black text-slate-50 opacity-[0.06] select-none group-hover:opacity-[0.12] transition-opacity duration-300">
              02
            </div>
            
            <div>
              {/* Dynamic SVG Icon */}
              <div className="w-14 h-14 bg-blue-50 rounded-2xl flex items-center justify-center text-blue-500 mb-6 group-hover:scale-110 group-hover:bg-blue-500 group-hover:text-white transition-all duration-300">
                <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                </svg>
              </div>

              <h3 className="text-lg font-black text-slate-800 mb-3 tracking-wide">
                {lang === 'ar' ? '2. تنفيذ بدقة عالية' : '2. Kusursuz Üretim'}
              </h3>
              
              <p className="text-slate-500 text-sm leading-relaxed mb-6 font-medium">
                {lang === 'ar' 
                  ? 'نحوّل أفكارك وتصاميمك إلى واقع ملموس باستخدام أحدث تقنيات الطباعة والإنتاج لضمان تعزيز الهوية البصرية لمنتجاتك والوصول لأكبر عدد من العملاء.' 
                  : 'Fikirlerinizi ve tasarımlarınızı, ürünlerinizin görsel kimliğini güçlemek ve en geniş kitleye ulaşmak için en son baskı ve üretim teknolojilerini kullanarak hayata geçiriyoruz.'}
              </p>
            </div>

            <div className="pt-2 border-t border-slate-50 text-xs font-bold text-blue-500 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
              {lang === 'ar' ? 'أعلى معايير الجودة' : 'En Yüksek Kalite'}
              <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[10px]`}></i>
            </div>
          </div>

          {/* Card 3: Shipping */}
          <div className="group bg-white p-8 rounded-3xl border border-slate-100 shadow-sm hover:shadow-xl hover:-translate-y-1.5 transition-all duration-300 relative overflow-hidden flex flex-col justify-between">
            {/* Elegant Number badge */}
            <div className="absolute top-6 right-6 text-6xl font-black text-slate-50 opacity-[0.06] select-none group-hover:opacity-[0.12] transition-opacity duration-300">
              03
            </div>
            
            <div>
              {/* Dynamic SVG Icon */}
              <div className="w-14 h-14 bg-emerald-50 rounded-2xl flex items-center justify-center text-emerald-500 mb-6 group-hover:scale-110 group-hover:bg-emerald-500 group-hover:text-white transition-all duration-300">
                <svg className="w-7 h-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 17a2 2 0 11-4 0 2 2 0 014 0zM19 17a2 2 0 11-4 0 2 2 0 014 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13 16V6a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h1m8-1a1 1 0 01-1 1H9m4-1V8a1 1 0 011-1h2.586a1 1 0 01.707.293l3.414 3.414a1 1 0 01.293.707V16a1 1 0 01-1 1h-1m-6-1a1 1 0 001 1h1M5 17a2 2 0 104 0m-4 0a2 2 0 114 0m6 0a2 2 0 104 0m-4 0a2 2 0 114 0" />
                </svg>
              </div>

              <h3 className="text-lg font-black text-slate-800 mb-3 tracking-wide">
                {lang === 'ar' ? '3. شحن سريع وآمن' : '3. Güvenli ve Hızlı Sevkiyat'}
              </h3>
              
              <p className="text-slate-500 text-sm leading-relaxed mb-6 font-medium">
                {lang === 'ar' 
                  ? 'نوفر خدمات شحن آمنة وموثوقة من تركيا مباشرة إلى باب منزلك أو مقر شركتك في كافة أنحاء العالم مع تغليف متين يحمي طلبك بالكامل.' 
                  : 'Türkiye\'den siparişlerinizi tüm dünyaya, ürünlerinizi tam olarak koruyan dayanıklı ambalajlarla, doğrudan kapınıza veya ofisinize güvenle gönderiyoruz.'}
              </p>
            </div>

            <div className="pt-2 border-t border-slate-50 text-xs font-bold text-emerald-500 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
              {lang === 'ar' ? 'شحن لجميع أنحاء العالم' : 'Tüm Dünyaya Teslimat'}
              <i className={`fas ${lang === 'ar' ? 'fa-chevron-left' : 'fa-chevron-right'} text-[10px]`}></i>
            </div>
          </div>

        </div>

        {/* Dynamic CTA Glassmorphic Banner */}
        <div className="relative rounded-[32px] overflow-hidden bg-slate-900 text-white p-8 md:p-14 shadow-2xl">
          {/* Glowing Radial Gradients */}
          <div className="absolute top-0 right-0 w-96 h-96 bg-gradient-to-br from-amber-500/20 to-transparent rounded-full blur-3xl -translate-y-1/2 translate-x-1/3 pointer-events-none"></div>
          <div className="absolute bottom-0 left-0 w-96 h-96 bg-gradient-to-tr from-blue-500/10 to-transparent rounded-full blur-3xl translate-y-1/2 -translate-x-1/3 pointer-events-none"></div>
          
          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-8 text-center lg:text-start">
              <span className="inline-flex items-center gap-1.5 bg-amber-500/10 border border-amber-500/20 text-amber-400 font-extrabold text-[11px] uppercase tracking-wider px-3.5 py-1.5 rounded-full mb-5 select-none">
                <i className="fas fa-award"></i>
                {lang === 'ar' ? 'الخبرة والإتقان' : 'Deneyim ve Kusursuzluk'}
              </span>
              
              <h3 className="text-2xl md:text-3.5xl font-black tracking-tight leading-tight mb-4">
                {lang === 'ar' 
                  ? 'الخبرة والإتقان هما أساس كل خدمة نقدمها' 
                  : 'Deneyim ve Kusursuzluk, Sunduğumuz Her Hizmetin Temelidir'}
              </h3>
              
              <p className="text-slate-300 text-sm md:text-base leading-relaxed max-w-2xl font-medium">
                {lang === 'ar'
                  ? 'ننصحك بالاستثمار في الهوية البصرية الاحترافية لمنتجاتك لبناء حضور قوي وقاعدة عملاء حقيقية تدوم طويلاً، مع خدمات تسويق إلكتروني متميزة لضمان ريادتك.'
                  : 'Güçlü bir marka varlığı oluşturmak, pazarlama faaliyetlerinizi ileriye taşımak ve kalıcı bir müşteri kitlesi edinmek için ürünlerinizin kurumsal kimliğine yatırım yapmanızı öneriyoruz.'}
              </p>
            </div>
            
            <div className="lg:col-span-4 flex flex-col sm:flex-row lg:flex-col gap-4 items-center justify-center lg:items-end w-full">
              <a 
                href={`https://wa.me/${CONTACT_INFO.whatsapp}`}
                target="_blank"
                rel="noreferrer"
                className="w-full sm:w-auto lg:w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white font-extrabold text-center px-8 py-4 rounded-2xl shadow-xl shadow-orange-950/20 hover:shadow-orange-500/20 hover:-translate-y-0.5 transition-all duration-300 flex items-center justify-center gap-2"
              >
                <i className="fab fa-whatsapp text-lg"></i>
                {lang === 'ar' ? 'تواصل معنا الآن' : 'Hemen İletişime Geçin'}
              </a>
              
              <span className="text-slate-400 text-xs font-bold flex items-center gap-1 select-none">
                <i className="fas fa-check-circle text-emerald-500"></i>
                {lang === 'ar' ? 'رد سريع خلال دقائق' : 'Dakikalar içinde hızlı dönüş'}
              </span>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
});
