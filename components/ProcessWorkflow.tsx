import React from 'react';
import { Lang } from '../types';
import { CONTACT_INFO } from '../constants';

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
                href={`tel:${CONTACT_INFO.phone}`}
                className="w-full sm:w-auto lg:w-full bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-slate-950 font-black text-center px-8 py-4 rounded-2xl shadow-xl shadow-orange-950/20 hover:shadow-orange-500/20 hover:-translate-y-0.5 transition-all duration-300 flex items-center justify-center gap-2"
              >
                <i className="fas fa-phone-alt text-lg"></i>
                {lang === 'ar' ? 'تواصل معنا هاتفياً الآن' : 'Hemen Bizi Arayın'}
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

export default ProcessWorkflow;
