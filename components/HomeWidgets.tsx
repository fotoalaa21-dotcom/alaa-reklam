
import React, { useState, useEffect } from 'react';
import { Lang, Product, CartItem, SiteConfig, User } from '../types';
import { CATEGORIES, OFFICIAL_UMBRELLAS, TESTIMONIALS, CONTACT_INFO, PRODUCTS_DB } from '../constants';
import ProductCard from './ProductCard';
import { DEFAULT_SITE_CONFIG } from '../firebaseService';
import { getCategoryName } from '../src/utils/translations';
import { useSiteConfig } from '../SiteConfigContext';

interface HomeWidgetsProps {
  lang: Lang;
  onCategoryClick: (id: number) => void;
}

const FeaturedCategories: React.FC<HomeWidgetsProps> = React.memo(({ lang, onCategoryClick }) => {
  return (
    <div className="py-16 bg-slate-50 border-y border-slate-100/80">
      <div className="container mx-auto px-4 max-w-6xl">
        <div className="text-center mb-12">
          <h2 className="text-lg md:text-xl font-extrabold text-slate-800 tracking-tight">
            {lang === 'ar' ? 'تصفح أقسام منتجاتنا وخدماتنا' : lang === 'en' ? 'Explore Our Product & Service Categories' : 'Ürün ve Hizmet Kategorilerimiz'}
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 md:gap-7">
          {OFFICIAL_UMBRELLAS.map(umb => (
            <button
              key={umb.id}
              onClick={() => onCategoryClick(-umb.umbrellaId)}
              className="flex flex-col items-center justify-center p-7 py-9 bg-slate-50/60 hover:bg-white border border-slate-200/60 hover:border-orange-300 rounded-[24px] transition-all duration-300 hover:shadow-xl hover:shadow-slate-100/40 hover:-translate-y-1.5 group cursor-pointer text-center"
            >
              <div className="w-15 h-15 bg-white border border-slate-200/40 rounded-full flex items-center justify-center text-orange-600 shadow-md shadow-orange-100/40 mb-4 group-hover:scale-110 transition-transform duration-300">
                <i className={`fas ${umb.icon} text-xl`}></i>
              </div>
              <span className="font-extrabold text-slate-900 text-sm md:text-base tracking-wide group-hover:text-orange-700 transition-colors mb-1">
                {lang === 'ar' ? umb.nameAr : lang === 'en' ? umb.nameEn : umb.nameTr}
              </span>
              <span className="text-xs font-bold text-slate-400">
                {lang === 'ar' ? umb.shortNameTr : umb.shortNameAr}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
});

const Testimonials: React.FC<{ lang: Lang; siteConfig?: SiteConfig }> = React.memo(({ lang, siteConfig }) => {
  const isAr = lang === 'ar';
  const testConf = siteConfig?.testimonials || DEFAULT_SITE_CONFIG.testimonials;
  const badge = isAr ? (testConf?.badgeAr || 'آراء العملاء') : (testConf?.badgeTr || 'Müşteri Yorumları');
  const heading = isAr ? (testConf?.headingAr || 'شركاء النجاح يثقون بنا') : (testConf?.headingTr || 'Başarı Ortaklarımız Bize Güveniyor');

  const testimonialsList = (testConf?.items && testConf.items.length > 0)
    ? testConf.items.map((item: any, idx) => ({
        id: item.id || idx + 1,
        name: item.name || (isAr ? 'عميل معتمد' : 'Onaylı Müşteri'),
        role: (isAr ? (item.roleAr || item.role) : (item.roleTr || item.role)) || (isAr ? 'شريك نجاح' : 'Çözüm Ortağı'),
        textAr: item.textAr || item.quoteAr || item.text || '',
        textTr: item.textTr || item.quoteTr || item.text || '',
        stars: item.stars || item.rating || 5
      }))
    : [];

  if (!testimonialsList.length) return null;

  return (
    <div className="pt-8 pb-3 md:py-16 bg-slate-50 border-t border-slate-200">
      <div className="container mx-auto px-4">
        <div className="text-center mb-6 md:mb-12">
           <span className="text-orange-600 font-bold text-xs tracking-wider uppercase mb-1.5 block">
             {badge}
           </span>
           <h2 className="text-xl md:text-2xl font-extrabold text-slate-900">
             {heading}
           </h2>
        </div>

        <div className="grid md:grid-cols-3 gap-6 lg:gap-8">
          {testimonialsList.map((t: any) => (
            <div key={t.id} className="bg-white p-6 sm:p-7 rounded-2xl shadow-sm hover:shadow-md transition border border-slate-200/80 relative flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-1 text-amber-400 text-xs">
                    {[...Array(t.stars || 5)].map((_, i) => (
                      <i key={i} className="fas fa-star"></i>
                    ))}
                    <span className="text-slate-500 font-mono font-bold text-xs ms-1.5">5.0</span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200/60">
                    <i className="fas fa-badge-check text-emerald-600"></i>
                    <span>{isAr ? 'عميل موثّق' : 'Doğrulanmış Müşteri'}</span>
                  </span>
                </div>

                {/* Service Tag */}
                {(t.serviceAr || t.serviceTr) && (
                  <div className="mb-3 inline-block bg-slate-50 border border-slate-200/60 text-slate-700 text-[10px] font-extrabold px-2.5 py-0.5 rounded-lg">
                    <i className="fas fa-print text-orange-500 rtl:ml-1 ltr:mr-1"></i>
                    <span>{isAr ? (t.serviceAr || t.service) : (t.serviceTr || t.service)}</span>
                  </div>
                )}

                <p className="text-slate-700 text-xs sm:text-sm leading-relaxed mb-6 font-medium relative z-10 text-start">
                  "{isAr ? t.textAr : t.textTr}"
                </p>
              </div>

              <div className="flex items-center gap-3 pt-4 border-t border-slate-100 text-start">
                {t.avatar ? (
                  <img
                    src={t.avatar}
                    alt={t.name}
                    className="w-11 h-11 rounded-full object-cover border border-slate-200 shadow-2xs shrink-0"
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                  />
                ) : (
                  <div className="w-11 h-11 bg-orange-100 text-orange-700 rounded-full flex items-center justify-center font-black text-sm shrink-0 border border-orange-200">
                    {t.name.charAt(0)}
                  </div>
                )}
                <div className="min-w-0">
                  <h4 className="font-black text-slate-900 text-xs sm:text-sm truncate">{t.name}</h4>
                  <p className="text-[11px] text-slate-500 font-bold truncate">
                    {isAr ? (t.roleAr || t.role) : (t.roleTr || t.role)}
                  </p>
                  {(t.locationAr || t.locationTr) && (
                    <span className="text-[10px] text-slate-400 font-medium flex items-center gap-1 mt-0.5">
                      <i className="fas fa-map-marker-alt text-[11px] text-orange-500"></i>
                      <span>{isAr ? t.locationAr : t.locationTr}</span>
                      {t.dateAr && <span className="text-slate-300 mx-1">•</span>}
                      {t.dateAr && <span>{isAr ? t.dateAr : t.dateTr}</span>}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Security & Payment Trust Badges (Under Success Partners) */}
        <div className="mt-6 pt-5 md:mt-12 md:pt-8 border-t border-slate-200/80 max-w-6xl mx-auto">
          <div className="space-y-4 md:space-y-0 md:grid md:grid-cols-2 md:gap-6">
            
            {/* Row 1: Safe Shopping (4 Badges in one row on mobile, 4 in grid on desktop) */}
            <div className="bg-slate-50 border border-slate-200/70 p-3 sm:p-4 rounded-xl sm:rounded-2xl shadow-2xs hover:shadow-xs transition-all duration-300 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2.5 sm:gap-4 mb-2.5">
                <h3 className="text-xs sm:text-sm md:text-base font-black text-slate-800 tracking-wide flex items-center justify-center gap-1.5 select-none leading-tight">
                  <span className="text-orange-600"><i className="fas fa-shield-alt text-sm sm:text-base"></i></span>
                  <span>{lang === 'ar' ? 'التسوق والدفع الآمن 100%' : lang === 'en' ? '100% Safe Shopping & Payments' : 'Güvenli Alışveriş ve Ödeme'}</span>
                </h3>
              </div>
              
              <div className="grid grid-cols-4 gap-2 sm:gap-3 w-full">
                {/* Visa */}
                <div className="bg-white p-1 sm:p-2 rounded-lg sm:rounded-xl border border-slate-200/90 h-9 sm:h-12 flex items-center justify-center shadow-2xs select-none hover:border-orange-500 hover:shadow-sm transition duration-200" title="Visa">
                  <svg viewBox="0 0 100 60" className="h-full w-full max-h-6 sm:max-h-8" fill="#1A1F71">
                    <g transform="translate(6, 12)">
                      <path d="M21.5 5h12l-7.5 25h-12L21.5 5z" fill="#1A1F71" />
                      <path d="M37.5 5c-1.5-.5-3.5-1-5.5-1-5.5 0-9.5 3-9.5 7.5 0 3 2.5 5 5 6.2 2.2 1.1 3 1.8 3 2.8 0 1.5-1.8 2.2-3.5 2.2-2.2 0-3.5-.5-4.5-1l-.6 4c1.2.5 3.2.9 5.2.9 5.5 0 9.2-2.8 9.2-7 0-2.4-1.4-4-4.5-5.5-1.8-1-3-1.6-3-2.6 0-.9 1-1.9 3.2-1.9 1.8 0 3 .4 3.8.8l.6-4.2z" fill="#1A1F71" transform="translate(14, 0)" />
                      <path d="M54.5 5h-9.5c-2.5 0-4.5 1.5-5.5 3.8l-13 31.2h12l2.5-7h15l1.2 7h10.3l-6-35zm-11 19.8l5-13.8 2.8 13.8h-7.8z" fill="#1A1F71" transform="translate(18, 0)" />
                      <path d="M15.5 5L7 22l-1-5.5c-.7-2.8-2.8-5.8-5.5-7.2l.2-.3h14.8z" fill="#F7A800" />
                    </g>
                  </svg>
                </div>

                {/* Mastercard */}
                <div className="bg-white p-1 sm:p-2 rounded-lg sm:rounded-xl border border-slate-200/90 h-9 sm:h-12 flex items-center justify-center shadow-2xs select-none hover:border-orange-400 hover:shadow-sm transition duration-200" title="Mastercard">
                  <svg viewBox="0 0 100 60" className="h-full w-full max-h-6 sm:max-h-8">
                    <circle cx="40" cy="25" r="18" fill="#EB001B" />
                    <circle cx="60" cy="25" r="18" fill="#F79E1B" opacity="0.9" />
                    <path d="M 50 10.15 A 18 18 0 0 1 50 39.85 A 18 18 0 0 1 50 10.15 Z" fill="#FF5F00" />
                    <text x="50" y="54" fill="#27272a" fontSize="7.5" fontWeight="600" fontFamily='"Inter", sans-serif' textAnchor="middle">mastercard</text>
                  </svg>
                </div>

                {/* American Express */}
                <div className="bg-[#0170B9] p-1 sm:p-2 rounded-lg sm:rounded-xl border border-blue-500/20 h-9 sm:h-12 flex items-center justify-center shadow-2xs select-none hover:shadow-sm transition duration-200" title="American Express">
                  <svg viewBox="0 0 100 60" className="h-full w-full max-h-6 sm:max-h-8">
                    <rect width="100" height="60" rx="8" fill="#0170B9" />
                    <rect x="4" y="4" width="92" height="52" rx="6" fill="none" stroke="#66B8E4" strokeWidth="2" />
                    <text x="50" y="24" fill="#FFFFFF" fontSize="10.5" fontWeight="900" fontFamily='"Inter", sans-serif' textAnchor="middle" letterSpacing="1">AMERICAN</text>
                    <text x="50" y="45" fill="#FFFFFF" fontSize="10.5" fontWeight="900" fontFamily='"Inter", sans-serif' textAnchor="middle" letterSpacing="2.5">EXPRESS</text>
                  </svg>
                </div>

                {/* Troy */}
                <div className="bg-white p-1 sm:p-2 rounded-lg sm:rounded-xl border border-slate-200/90 h-9 sm:h-12 flex items-center justify-center shadow-2xs select-none hover:border-amber-500 hover:shadow-sm transition duration-200" title="troy">
                  <svg viewBox="0 0 100 60" className="h-full w-full max-h-6 sm:max-h-8">
                    <text x="50" y="32" fill="#27272a" fontSize="28" fontWeight="950" fontStyle="italic" fontFamily='"Inter", sans-serif' textAnchor="middle" letterSpacing="-1">troy</text>
                    <path d="M22 38 C 32 42, 68 42, 78 38" stroke="#F59E0B" strokeWidth="4.5" strokeLinecap="round" fill="none" />
                  </svg>
                </div>
              </div>
            </div>

            {/* Row 2: Safety & Security Certificates (4 Badges in one row on mobile, 4 in grid on desktop) */}
            <div className="bg-slate-50 border border-slate-200/70 p-3 sm:p-4 rounded-xl sm:rounded-2xl shadow-2xs hover:shadow-xs transition-all duration-300 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2.5 sm:gap-4 mb-2.5">
                <h3 className="text-xs sm:text-sm md:text-base font-black text-slate-800 tracking-wide flex items-center justify-center gap-1.5 select-none leading-tight">
                  <span className="text-emerald-600"><i className="fas fa-stamp text-sm sm:text-base"></i></span>
                  <span>{lang === 'ar' ? 'شهادات الجودة والحماية والاعتماد' : lang === 'en' ? 'Quality, Security & Trust Certificates' : 'Güvenlik ve Kalite Sertifikaları'}</span>
                </h3>
              </div>
              
              <div className="grid grid-cols-4 gap-2 sm:gap-3 w-full">
                {/* TR GO */}
                <div className="bg-white p-1 sm:p-2 rounded-lg sm:rounded-xl border border-slate-200/90 h-9 sm:h-12 flex items-center justify-center shadow-2xs select-none hover:border-cyan-500 hover:shadow-sm transition duration-200" title="TR-GO">
                  <svg viewBox="0 0 100 45" className="h-full w-full max-h-6 sm:max-h-8">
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

                {/* ETBIS */}
                <div className="bg-white p-1 sm:p-2 rounded-lg sm:rounded-xl border border-slate-200/90 h-9 sm:h-12 flex items-center justify-center shadow-2xs select-none hover:border-red-500 hover:shadow-sm transition duration-200" title="ETBİS">
                  <svg viewBox="0 0 100 45" className="h-full w-full max-h-6 sm:max-h-8">
                    <g transform="translate(6, 4)" fill="#27272a">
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

                {/* ISO 27001 */}
                <div className="bg-white p-1 sm:p-2 rounded-lg sm:rounded-xl border border-slate-200/90 h-9 sm:h-12 flex items-center justify-center shadow-2xs select-none hover:border-orange-500 hover:shadow-sm transition duration-200" title="ISO 27001">
                  <svg viewBox="0 0 100 45" className="h-full w-full max-h-6 sm:max-h-8">
                    <g transform="translate(6, 4)">
                      <polygon points="18,4 21.5,10.5 28.5,11.5 23.5,16.5 25,23.5 18,20 11,23.5 12.5,16.5 7.5,11.5 14.5,10.5" fill="#3B82F6" />
                      <circle cx="18" cy="18" r="9" fill="#18181b" />
                      <text x="18" y="20.5" fill="#FFFFFF" fontSize="7.5" fontWeight="950" textAnchor="middle" fontFamily="sans-serif">ISO</text>
                    </g>
                    <text x="44" y="20" fill="#18181b" fontSize="10.5" fontWeight="950" fontFamily="sans-serif">ISO 27001</text>
                    <text x="44" y="32" fill="#3B82F6" fontSize="7.5" fontWeight="700" fontFamily="sans-serif">SECURED</text>
                  </svg>
                </div>

                {/* PCI DSS */}
                <div className="bg-white p-1 sm:p-2 rounded-lg sm:rounded-xl border border-slate-200/90 h-9 sm:h-12 flex items-center justify-center shadow-2xs select-none hover:border-emerald-500 hover:shadow-sm transition duration-200" title="PCI DSS">
                  <svg viewBox="0 0 100 45" className="h-full w-full max-h-6 sm:max-h-8">
                    <g transform="translate(6, 4)">
                      <circle cx="18" cy="18" r="14" fill="#10B981" />
                      <circle cx="18" cy="18" r="12" fill="none" stroke="#FFFFFF" strokeWidth="1" strokeDasharray="2,2" />
                      <path d="M12 18 L16 22 L24 13" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                    </g>
                    <text x="44" y="20" fill="#111827" fontSize="10.5" fontWeight="950" fontFamily="sans-serif">PCI-DSS</text>
                    <text x="44" y="32" fill="#10B981" fontSize="7.5" fontWeight="700" fontFamily="sans-serif">COMPLIANT</text>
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
      <svg className="h-8 w-auto text-slate-400 group-hover:text-orange-600 transition-colors duration-300" viewBox="0 0 160 40" fill="currentColor">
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

const ClientLogos: React.FC<{ lang: Lang; siteConfig?: SiteConfig }> = React.memo(() => {
    return null;
});

const SummerOfferWidget: React.FC<{ lang: Lang; onExploreClick?: () => void; siteConfig?: SiteConfig }> = React.memo(({ lang, onExploreClick, siteConfig }) => {
  const isAr = lang === 'ar';
  const promos = siteConfig?.promos || DEFAULT_SITE_CONFIG.promos;
  
  if (promos.summerOfferActive === false) {
    return null;
  }

  const badgeTitle = isAr ? (promos.summerOfferTitleAr || 'عرض الصيف') : (promos.summerOfferTitleTr || 'Yaz Fırsatı');
  const offerText = isAr 
    ? (promos.summerOfferTextAr || 'خصم حقيقي 15% على كافة المطبوعات واللوحات الإعلانية وتصاميم الهوية + شحن مجاني لمرسين!')
    : (promos.summerOfferTextTr || 'Tüm baskı ve tabela ürünlerinde %15 indirim + Mersin içi ücretsiz kargo!');

  return (
    <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 text-slate-950 shadow-md relative overflow-hidden border-b border-amber-400/40 py-3 px-4 z-20">
      <div className="container mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-start">
        <div className="flex items-center gap-2.5 text-xs sm:text-sm font-black text-slate-950">
          <span className="bg-slate-950 text-amber-400 text-[10px] sm:text-xs uppercase px-2.5 py-1 rounded-lg font-black tracking-wider shrink-0 flex items-center gap-1 shadow-xs">
            <i className="fas fa-sun text-amber-400"></i>
            {badgeTitle}
          </span>
          <p className="leading-snug">
            {offerText}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onExploreClick && (
            <button
              onClick={onExploreClick}
              className="bg-white hover:bg-orange-50 text-orange-700 border border-orange-200 font-black text-xs px-3.5 py-1.5 rounded-xl shadow-2xs transition flex items-center gap-1.5 cursor-pointer"
            >
              <span>{isAr ? 'استكشف العروض' : 'Fırsatları İncele'}</span>
              <i className="fas fa-arrow-left text-[10px] rtl:rotate-0 ltr:rotate-180"></i>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('alaa-open-ai-chat', { detail: { initialQuery: isAr ? 'استفسار عن خصم العرض' : 'İndirim hakkında bilgi' } }))}
            className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs px-3.5 py-1.5 rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer"
          >
            <i className="fas fa-headset text-sm"></i>
            <span>{isAr ? 'استفسار مباشر' : 'Canlı Destek'}</span>
          </button>
        </div>
      </div>
    </div>
  );
});

const PromoBanner: React.FC<{ lang: Lang; siteConfig?: SiteConfig }> = React.memo(({ lang, siteConfig }) => {
  const isAr = lang === 'ar';
  const promos = siteConfig?.promos || DEFAULT_SITE_CONFIG.promos;

  const title = isAr ? (promos.ctaBannerTitleAr || 'لديك تصميم جاهز؟') : (promos.ctaBannerTitleTr || 'Tasarımınız Hazır mı?');
  const subtitle = isAr 
    ? (promos.ctaBannerSubtitleAr || 'أرسل ملفك الآن ونحن نتكفل بالباقي بجودة لا تضاهى.')
    : (promos.ctaBannerSubtitleTr || 'Dosyanızı şimdi gönderin, gerisini eşsiz kalitemizle biz halledelim.');
  const buttonText = isAr ? (promos.ctaBannerButtonTextAr || 'تواصل معنا هاتفياً') : (promos.ctaBannerButtonTextTr || 'Bizi Arayın');
  const phone = promos.ctaBannerPhone || CONTACT_INFO.phone;

  return (
    <div className="bg-gradient-to-r from-orange-600 via-orange-500 to-amber-500 text-white py-10 md:py-12 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full blur-3xl transform translate-x-1/2 -translate-y-1/2"></div>
        <div className="absolute bottom-0 left-0 w-64 h-64 bg-white/10 rounded-full blur-3xl transform -translate-x-1/2 translate-y-1/2"></div>
        
        <div className="container mx-auto px-4 relative z-10 flex flex-col md:flex-row items-center justify-between gap-6 text-center md:text-start">
            <div>
                <h2 className="text-xl md:text-2xl font-extrabold mb-1.5 text-white">
                    {title}
                </h2>
                <p className="text-orange-50 text-sm md:text-base font-medium">
                    {subtitle}
                </p>
            </div>
            <a 
                href={`tel:${phone}`} 
                className="bg-white text-orange-600 px-8 py-3 rounded-xl font-extrabold hover:bg-orange-50 transition shadow-md flex items-center gap-2"
            >
                <i className="fas fa-phone text-lg text-orange-600"></i>
                {buttonText}
            </a>
        </div>
    </div>
  );
});

/**
 * Dynamic Home Statistics Counter Widget
 */
const HomeStatisticsWidget: React.FC<{ lang: Lang; siteConfig?: SiteConfig }> = React.memo(({ lang, siteConfig }) => {
  const isAr = lang === 'ar';
  const statsConfig = siteConfig?.stats;

  if (!statsConfig || statsConfig.enabled !== true || !Array.isArray(statsConfig.stats) || statsConfig.stats.length === 0) {
    return null;
  }

  return (
    <div className="py-6 sm:py-8 bg-orange-50/60 text-slate-800 border-y border-orange-200/60 relative overflow-hidden">
      <div className="container mx-auto px-2 sm:px-4 max-w-7xl relative z-10">
        <div className="grid grid-cols-4 gap-1.5 sm:gap-4 text-center">
          {(statsConfig.stats || []).map((st) => (
            <div key={st.id} className="p-2 sm:p-4 rounded-xl sm:rounded-2xl bg-white border border-orange-200/70 shadow-2xs transition hover:-translate-y-1">
              <div className="text-base sm:text-2xl md:text-3xl font-black text-orange-600 mb-0.5 sm:mb-1">
                {st.number}
              </div>
              <div className="text-[10px] sm:text-xs md:text-sm font-bold text-slate-600 leading-tight">
                {isAr ? st.labelAr : st.labelTr}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
});

/**
 * Dynamic Home Visual Banners Widget
 */
const HomeDynamicBanners: React.FC<{ lang: Lang; siteConfig?: SiteConfig; setPage?: (p: string) => void }> = React.memo(({ lang, siteConfig }) => {
  const isAr = lang === 'ar';
  const banners = (siteConfig?.promos?.banners || DEFAULT_SITE_CONFIG.promos.banners || []).filter(b => b.isActive);

  if (!banners.length) return null;

  return (
    <div className="py-10 bg-slate-50 border-b border-slate-200">
      <div className="container mx-auto px-4 max-w-7xl">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {banners.map((banner) => (
            <div
              key={banner.id}
              className="relative rounded-2xl md:rounded-3xl overflow-hidden shadow-md h-44 sm:h-52 md:h-72 border border-slate-200 select-none"
            >
              <img
                src={banner.imageUrl}
                alt={isAr ? banner.titleAr : banner.titleTr}
                className="w-full h-full object-cover"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/60 to-slate-950/15 flex flex-col justify-end p-4 sm:p-6 md:p-8 text-white">
                {banner.badgeAr && (
                  <span className="inline-block px-2.5 py-0.5 md:px-3 md:py-1 bg-amber-500 text-slate-950 text-[10px] md:text-xs font-black rounded-lg w-fit mb-2 shadow-sm">
                    {isAr ? banner.badgeAr : banner.badgeTr || banner.badgeAr}
                  </span>
                )}
                <h3 className="text-base sm:text-xl md:text-2xl font-black text-white leading-snug drop-shadow-sm mb-1.5 line-clamp-1">
                  {isAr ? banner.titleAr : banner.titleTr}
                </h3>
                {banner.subtitleAr && (
                  <p className="text-[11px] sm:text-xs md:text-sm text-slate-100 leading-relaxed drop-shadow-xs line-clamp-2">
                    {isAr ? banner.subtitleAr : banner.subtitleTr}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
});

// --- New Component: Curated Products for Homepage ---
interface LatestProductsProps {
    products?: Product[];
    currentUser?: User | null;
    lang: Lang;
    onOpenModal: (product: Product) => void;
    onOpenOptionModal?: (product: Product) => void;
    onViewAll: () => void;
    favorites?: string[];
    toggleFavorite?: (id: string) => void;
    addToCart?: (item: CartItem) => void;
}

const LatestProducts: React.FC<LatestProductsProps> = React.memo(({ 
    products = [],
    currentUser,
    lang, 
    onOpenModal, 
    onOpenOptionModal, 
    onViewAll, 
    favorites = [], 
    toggleFavorite, 
    addToCart 
}) => {
    const { siteConfig } = useSiteConfig();
    const catalog = (products && products.length > 0) ? products : PRODUCTS_DB;
    const cmsItems = siteConfig?.mostRequested?.items || [];

    const seenIds = new Set<string>();
    const matchedProducts: Product[] = [];

    // 1. First add CMS featured items from siteConfig
    if (cmsItems.length > 0) {
        cmsItems.forEach((item: any) => {
            const itemId = item.id || item.productId || item.sku;
            const found = catalog.find(p => p.id === itemId || p.sku === itemId || (p.id && String(p.id).toUpperCase() === String(itemId).toUpperCase()));
            if (found && !seenIds.has(found.id)) {
                seenIds.add(found.id);
                const enriched = item.badgeAr ? { ...found, marketingBadges: item.badgeAr } : found;
                matchedProducts.push(enriched);
            }
        });
    }

    // 2. Fill remaining slots if < 4
    if (matchedProducts.length < 4) {
        const defaultShowcaseIds = ['CYP', 'ROLLUP', 'MUG', 'LOGO', 'PAPER-BAG', 'KHT-SERIES', 'STICK-SUGAR', 'INVIT'];
        defaultShowcaseIds.forEach(id => {
            const found = catalog.find(p => p.id === id);
            if (found && !seenIds.has(found.id)) {
                seenIds.add(found.id);
                matchedProducts.push(found);
            }
        });
        for (const p of catalog) {
            if (matchedProducts.length >= 8) break;
            if (!seenIds.has(p.id)) {
                seenIds.add(p.id);
                matchedProducts.push(p);
            }
        }
    }

    const finalDisplay = matchedProducts;

    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const timer = setTimeout(() => {
            setIsLoading(false);
        }, 400);
        return () => clearTimeout(timer);
    }, []);

    return (
        <div className="container mx-auto px-4 mt-16 mb-12">
            <div className="text-center mb-10">
                <h2 className="text-xl md:text-2xl font-extrabold text-slate-900 mb-2">
                    {lang === 'ar' ? 'الأكثر طلباً' : lang === 'en' ? 'Bestsellers' : 'En Çok Satanlar'}
                </h2>
                <div className="w-14 h-1 bg-orange-600 mx-auto rounded-full mb-3"></div>
                <p className="text-slate-500 text-sm">
                    {lang === 'ar' ? 'خدماتنا الإعلانية ومطبوعاتنا الأكثر طلباً ورواجاً في تركيا' : lang === 'en' ? 'Our most demanded printing and advertising services in Turkey' : "Türkiye'de en çok tercih edilen reklam ve baskı çözümlerimiz"}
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
                            currentUser={currentUser}
                            onOpenModal={onOpenModal}
                            onOpenOptionModal={onOpenOptionModal}
                            isFavorite={favorites?.some(f => String(f) === String(product.id))}
                            toggleFavorite={toggleFavorite}
                            addToCart={addToCart}
                        />
                    ))}
                </div>
            )}

            <div className="text-center mt-12">
                <button 
                    onClick={onViewAll}
                    className="inline-flex items-center gap-2 bg-white border-2 border-orange-500 text-orange-600 px-8 py-2.5 rounded-full font-bold text-sm hover:bg-orange-600 hover:text-white transition-all duration-300 shadow-xs hover:shadow-md cursor-pointer"
                >
                    {lang === 'ar' ? 'عرض كل المنتجات' : lang === 'en' ? 'View All Products' : 'Tüm Ürünleri Gör'}
                    <i className={`fas ${lang === 'ar' ? 'fa-arrow-left' : 'fa-arrow-right'}`}></i>
                </button>
            </div>
        </div>
    );
});

export { FeaturedCategories, Testimonials, ClientLogos, PromoBanner, LatestProducts, SummerOfferWidget, HomeStatisticsWidget, HomeDynamicBanners };
