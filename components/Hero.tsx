import React from 'react';
import { Lang } from '../types';
import { CONTACT_INFO } from '../constants';

interface HeroProps {
  lang: Lang;
  setPage: (p: string) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
}

const Hero: React.FC<HeroProps> = ({ lang, setPage, searchQuery, setSearchQuery }) => {
  return (
    <div className="w-full">
      {/* Trendyol Style Promo Banner Strip */}
      <div className="bg-gradient-to-r from-[#de127b] via-[#82109e] to-[#ff6600] text-white py-2 px-4 shadow-inner relative overflow-hidden z-30">
         <div className="container mx-auto max-w-7xl flex flex-col sm:flex-row justify-between items-center gap-2.5 text-center sm:text-start">
            <div className="flex flex-col sm:flex-row items-center gap-2.5">
               <span className="bg-white text-orange-600 px-2.5 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider shadow-sm animate-pulse">
                  {lang === 'ar' ? 'عرض خاص 🔥' : 'ÖZEL FIRSAT 🔥'}
               </span>
               <span className="tracking-tight text-[11px] md:text-xs font-extrabold">
                  {lang === 'ar' ? 'خصم الصيف الأكثر طلباً: احصل على خصم 15% إضافي باستخدام الكود ALAAPLUS في عربة التسوق!' : 'En Çok Talep Gören Kurumsal Baskılarda Sepette Ek %15 İndirim! Kupon Kodu: ALAAPLUS'}
               </span>
            </div>
            <div className="flex items-center gap-3">
               <span className="bg-black/25 px-2.5 py-0.5 rounded-full text-[10px] tracking-wider uppercase font-extrabold text-white">
                  {lang === 'ar' ? 'متبقي يومان! ⏳' : 'SON 2 GÜN! ⏳'}
               </span>
               <button onClick={() => setPage('shop')} className="underline hover:text-orange-200 transition text-[11px] font-black uppercase shrink-0">
                  {lang === 'ar' ? 'تصفح المنتجات العروض ➔' : 'Keşfet & Satın Al ➔'}
               </button>
            </div>
         </div>
      </div>

      <div className="hero-gradient text-white py-20 md:py-32 relative overflow-hidden">
      <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500 rounded-full mix-blend-multiply filter blur-3xl opacity-20 animate-blob"></div>
      <div className="absolute -bottom-8 -left-8 w-64 h-64 bg-purple-500 rounded-full mix-blend-multiply filter blur-3xl opacity-20 animate-blob animation-delay-2000"></div>
      
      <div className="container mx-auto px-4 flex flex-col md:flex-row items-center gap-12 relative z-10">
        <div className="md:w-1/2 text-center md:text-start space-y-6">
          <span className="inline-block bg-blue-500/20 border border-blue-400/30 px-4 py-1 rounded-full text-blue-200 text-sm font-bold mb-2 backdrop-blur-sm">
            {lang === 'ar' ? '⭐ جودة طباعة لا تضاهى' : '⭐ Rakipsiz Baskı Kalitesi'}
          </span>
          <h1 className="text-4xl md:text-6xl font-extrabold leading-tight">
            {lang === 'ar' ? 'شريكك الأول في عالم' : 'Birinci Ortağınız'} <br/>
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-200 to-cyan-200">
              {lang === 'ar' ? 'الطباعة والإعلان' : 'Baskı ve Reklam'}
            </span>
          </h1>
          <p className="text-lg text-blue-100 max-w-xl mx-auto md:mx-0 leading-relaxed opacity-90 whitespace-pre-line">
            {lang === 'ar' 
              ? 'نقدم حلولاً متكاملة من الفكرة إلى التنفيذ… نحن مصنعك الإبداعي المتكامل.\nتصميم، طباعة، إعلان، تصوير، وتركيب.' 
              : 'Fikirden uygulamaya entegre çözümler... Tam kapsamlı yaratıcı fabrikanızız.\nTasarım, baskı, reklam, fotoğraf ve montaj.'}
          </p>

          <div className="flex flex-col sm:flex-row gap-4 justify-center md:justify-start pt-2 font-sans">
            <button onClick={() => setPage('shop')} className="bg-white text-blue-900 px-8 py-4 rounded-xl font-bold hover:bg-gray-50 transition shadow-lg hover:shadow-xl transform hover:-translate-y-1 flex items-center justify-center gap-2">
              <i className="fas fa-shopping-bag"></i>
              {lang === 'ar' ? 'تصفح المنتجات' : 'Ürünleri İncele'}
            </button>
            <a 
              href={`https://wa.me/${CONTACT_INFO.whatsapp}?text=${encodeURIComponent(lang === 'ar' ? 'مرحباً، أرغب بطلب عرض سعر لـ...' : 'Merhaba, fiyat teklifi almak istiyorum...')}`} 
              target="_blank" 
              rel="noreferrer"
              className="bg-green-500 border border-green-400 text-white px-8 py-4 rounded-xl font-bold hover:bg-green-600 transition flex items-center justify-center gap-2 shadow-lg hover:shadow-green-500/40 animate-pulse"
            >
              <i className="fab fa-whatsapp text-xl"></i>
              {lang === 'ar' ? 'اطلب عرض سعر' : 'Hızlı Teklif Al'}
            </a>
          </div>
        </div>
        {/* Absolute beautiful interactive Bento collage resembling user's image, representing Ala Reklam products */}
        <div className="md:w-1/2 w-full flex flex-col items-center justify-center relative p-4" id="hero-bento-collage">
          {/* Backdrop World map / Connecting curves from Mersin, Turkey to European states */}
          <div className="absolute inset-x-0 -top-6 bottom-0 z-0 opacity-15 pointer-events-none select-none">
            {/* Soft decorative dots & arcs similar to the orange airplane curves */}
            <svg viewBox="0 0 600 400" className="w-full h-full text-blue-300 stroke-current stroke-[2]" fill="none">
              <path d="M 50,220 Q 150,50 350,150 T 550,60" strokeDasharray="6,6" />
              <path d="M 120,380 Q 250,80 480,240" strokeDasharray="6,6" />
              {/* Little Airplane Icons / Markers */}
              <circle cx="350" cy="150" r="4" className="fill-orange-500" />
              <circle cx="120" cy="380" r="4" className="fill-orange-500" />
              <circle cx="480" cy="240" r="4" className="fill-orange-500" />
              <circle cx="550" cy="60" r="4" className="fill-orange-500" />
              <path d="M 345,145 L 355,155 M 355,145 L 345,155" className="stroke-orange-500 stroke-[2.5]" />
            </svg>
          </div>

          <div className="grid grid-cols-2 gap-4 w-full max-w-lg relative z-10">
            {/* Top-Left: Card representing Product Packing & Shipping (Karton Çanta & Ambalaj) */}
            <div className="bg-slate-900/60 border border-white/10 hover:border-orange-500/50 rounded-2xl p-3 shadow-xl backdrop-blur-md transition-all duration-300 transform hover:-translate-y-1 flex flex-col justify-between group">
              <div className="relative rounded-xl overflow-hidden h-36 border border-white/5 bg-slate-800">
                <img 
                  src="https://images.unsplash.com/photo-1513151233558-d860c5398176?auto=format&fit=crop&w=400&q=80" 
                  alt="Packaging" 
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-105 transition-all duration-500"
                />
                {/* Float orange truck icon */}
                <span className="absolute top-2.5 left-2.5 bg-yellow-500 hover:bg-orange-500 text-slate-950 p-2 rounded-xl text-xs font-bold shadow-lg flex items-center justify-center transition-all">
                  <i className="fas fa-truck-moving text-sm"></i>
                </span>
              </div>
              <div className="mt-3">
                <h3 className="font-extrabold text-[#ff6600] text-sm mb-0.5">
                  {lang === 'ar' ? 'تجهيز وتعبئة احترافية' : 'Güvenli Paketleme'}
                </h3>
                <p className="text-[11px] text-gray-300 leading-tight">
                  {lang === 'ar' ? 'نقوم بحفظ وتغليف مطبوعاتك لتوصل بأمان لموقعك.' : 'Tüm reklam ürünlerini hasarsız olarak teslim ediyoruz.'}
                </p>
              </div>
            </div>

            {/* Top-Right: Card representing Customer Profiles grid / "مليون عميل" */}
            <div className="bg-slate-900/60 border border-white/10 hover:border-blue-400/50 rounded-2xl p-3 shadow-xl backdrop-blur-md transition-all duration-300 transform hover:-translate-y-1 flex flex-col justify-between group">
              <div className="grid grid-cols-3 gap-2 p-1 bg-slate-950/40 rounded-xl h-36 items-center justify-items-center relative overflow-hidden">
                {/* 9 Happy customer portraits */}
                {[
                  "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=facearea&facepad=2&w=100&h=100",
                  "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=facearea&facepad=2&w=100&h=100",
                  "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=facearea&facepad=2&w=100&h=100",
                  "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=facearea&facepad=2&w=100&h=100",
                  "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?auto=format&fit=facearea&facepad=2&w=100&h=100",
                  "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?auto=format&fit=facearea&facepad=2&w=100&h=100",
                  "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=facearea&facepad=2&w=100&h=100",
                  "https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=facearea&facepad=2&w=100&h=100",
                  "https://images.unsplash.com/photo-1492562080023-ab3db95bfbce?auto=format&fit=facearea&facepad=2&w=100&h=100",
                ].map((face, index) => (
                  <img 
                    key={index} 
                    src={face} 
                    alt="partner" 
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full border border-blue-500/30 object-cover shadow-md transform hover:scale-110 transition duration-300"
                  />
                ))}
                {/* Floating pill: ملايين الشركاء */}
                <span className="absolute bottom-2 inset-x-2 bg-white text-slate-900 border border-slate-200 py-1 px-2 rounded-full text-[10px] font-black text-center shadow-md flex items-center justify-center gap-1">
                  <i className="fas fa-users text-orange-500"></i>
                  {lang === 'ar' ? 'آلاف الأنشطة التجارية' : 'Binlerce Mutlu İşletme'}
                </span>
              </div>
              <div className="mt-3">
                <h3 className="font-extrabold text-blue-300 text-sm mb-0.5">
                  {lang === 'ar' ? 'شركاء النجاح المعتمدين' : 'Güvenli Çözüm Ortağı'}
                </h3>
                <p className="text-[11px] text-gray-300 leading-tight">
                  {lang === 'ar' ? 'المزود المفضل لأكثر من 5000 علامة تجارية في تركيا.' : 'Türkiye çapında 5000\'den fazla şirketin tercihi.'}
                </p>
              </div>
            </div>

            {/* Bottom-Left: Team creating 3D Sign & Designing on Monitor */}
            <div className="bg-slate-900/60 border border-white/10 hover:border-green-400/50 rounded-2xl p-3 shadow-xl backdrop-blur-md transition-all duration-300 transform hover:-translate-y-1 col-span-2 flex flex-col sm:flex-row gap-4 group">
              <div className="relative rounded-xl overflow-hidden h-32 sm:w-1/2 w-full border border-white/5 bg-slate-800">
                <img 
                  src="https://images.unsplash.com/photo-1581291518633-83b4ebd1d83e?auto=format&fit=crop&w=400&q=80" 
                  alt="Design studio" 
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-105 transition-all duration-500"
                />
                <span className="absolute bottom-2.5 right-2.5 bg-green-500 text-slate-950 p-2 rounded-xl text-xs font-bold shadow-lg flex items-center justify-center">
                  <i className="fas fa-magic text-sm text-white"></i>
                </span>
              </div>
              <div className="flex-1 flex flex-col justify-center">
                <div className="flex items-center gap-1.5 mb-1">
                  <span className="w-2 h-2 rounded-full bg-green-400 animate-ping"></span>
                  <span className="text-[10px] text-green-400 font-bold uppercase tracking-wider">
                    {lang === 'ar' ? 'تصميم مجاني متاح' : 'Ücretsiz Tasarım Desteği'}
                  </span>
                </div>
                <h3 className="font-extrabold text-white text-base mb-1">
                  {lang === 'ar' ? 'استوديو التصميم المتكامل 🎨' : 'Yaratıcı Tasarım Atölyesi'}
                </h3>
                <p className="text-xs text-gray-300 leading-relaxed mb-2">
                  {lang === 'ar' 
                    ? 'فريق متخصص من المصممين المحترفين لتحويل فكرتك إلى تصاميم مبهرة جاهزة للإنتاج الفوري.' 
                    : 'Profesyonel tasarım ekibimiz fikirlerinizi baskıya hazır modern reklamlara dönüştürür.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    </div>
  );
};

export default React.memo(Hero);