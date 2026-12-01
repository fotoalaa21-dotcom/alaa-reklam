import React from 'react';
import { Lang } from '../types';

interface AboutProps {
  lang: Lang;
  setPage?: (page: string) => void;
}

const About: React.FC<AboutProps> = ({ lang, setPage }) => {
  const isAr = lang === 'ar';

  const handleContactClick = () => {
    if (setPage) {
      setPage('contact');
    } else {
      window.location.hash = '#/contact';
    }
  };

  return (
    <div className="bg-white min-h-screen text-slate-900 py-10 md:py-16 animate-fade-in">
      <div className="w-full max-w-[1680px] mx-auto px-3 sm:px-5 lg:px-8 space-y-16 md:space-y-24">
        
        {/* Hero & Intro Section - Wide & Airy */}
        <div className="text-center max-w-4xl mx-auto space-y-6">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-orange-50 text-orange-600 text-xs font-bold tracking-wide">
            <i className="fas fa-certificate text-orange-500"></i>
            <span>{isAr ? 'منذ عام 1997' : '1997\'den Beri'}</span>
          </div>
          
          <h1 className="text-2xl md:text-4xl font-extrabold text-slate-800 tracking-tight leading-tight">
            {isAr ? 'شركة علاء للإعلانات والطباعة الرقمية' : 'Alaa Reklam ve Dijital Baskı Şirketi'}
          </h1>
          
          <p className="text-base md:text-xl text-slate-600 leading-relaxed font-medium max-w-3xl mx-auto">
            {isAr
              ? 'نبتكر حلول الطباعة والحلول الإعلانية المتكاملة بأسلوب عصري يدمج بين الدقة الهندسية والفن الرفيع لتعزيز حضور مشروعك وتميز هويتك.'
              : 'İşinizin kimliğini öne çıkarmak için mühendislik hassasiyetini ve sanatsal dokunuşları birleştiren modern baskı ve reklam çözümleri sunuyoruz.'}
          </p>
        </div>

        {/* Corporate Story & High-Res Image Balance */}
        <div className="grid md:grid-cols-2 gap-10 md:gap-16 items-center">
          <div className="space-y-6 text-slate-700 leading-loose text-base md:text-lg">
            <h2 className="text-2xl md:text-3xl font-bold text-slate-900 border-b border-slate-100 pb-3">
              {isAr ? 'قصة نجاحنا ورؤيتنا' : 'Hikayemiz ve Vizyonumuz'}
            </h2>
            <p>
              {isAr
                ? 'تأسست "شركة علاء الإعلانية" كصرح متكامل في عالم الطباعة والحلول التسويقية. على مدار أكثر من أربعة وعشرين عاماً، عملنا بشغف متواصل لتطوير تقنيات الطباعة الحرارية والمجسمات واللوحات الإعلانية والتغليف.'
                : 'Alaa Reklam Şirketi, baskı ve pazarlama çözümleri dünyasında entegre bir merkez olarak kuruldu. 24 yılı aşkın süredir dijital baskı, açık hava reklamcılığı, ambalaj ve kurumsal kimlik alanlarında aralıksız çalışıyoruz.'}
            </p>
            <p>
              {isAr
                ? 'واليوم، تمثل منصتنا الرقمية أحدث محطة في مسيرتنا، حيث نتيح لعملائنا في جميع أرجاء تركيا رفع تصاميمهم ومتابعة طلباتهم بدقة متناهية وسرعة قياسية.'
                : 'Bugün dijital platformumuz, Türkiye genelindeki müşterilerimizin tasarımlarını yüklemelerini, anlık fiyatlandırma almalarını ve siparişlerini canlı takip etmelerini sağlayan en gelişmiş altyapıyı sunmaktadır.'}
            </p>
            
            <div className="pt-2 flex items-center gap-4 text-sm font-semibold text-orange-600">
              <span className="w-8 h-0.5 bg-orange-500"></span>
              <span>{isAr ? 'جودة معتمدة وشحن آمن لجميع الولايات' : 'Tüm illere garantili ve hızlı teslimat'}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-4">
              <img
                src="https://images.unsplash.com/photo-1562654501-a0ccc0fc3fb1?auto=format&fit=crop&w=600&q=80"
                alt="Digital Printing Technology"
                className="w-full h-56 md:h-72 object-cover rounded-2xl shadow-sm hover:opacity-95 transition duration-300" loading="lazy" decoding="async" />
              <div className="p-5 bg-slate-50 rounded-2xl border border-slate-100">
                <p className="text-2xl font-black text-slate-900">+10,000</p>
                <p className="text-xs text-slate-500 font-medium mt-1">
                  {isAr ? 'مشروع إعلاني وطباعي منجز' : 'Tamamlanan Proje'}
                </p>
              </div>
            </div>

            <div className="space-y-4 pt-6">
              <div className="p-5 bg-orange-50/90 text-slate-800 border border-orange-200/80 rounded-2xl">
                <p className="text-2xl font-extrabold text-orange-600">100%</p>
                <p className="text-xs text-slate-600 font-semibold mt-1">
                  {isAr ? 'ضمان الجودة والدقة' : 'Kalite Garantisi'}
                </p>
              </div>
              <img
                src="https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=600&q=80"
                alt="Factory & Production"
                className="w-full h-56 md:h-72 object-cover rounded-2xl shadow-sm hover:opacity-95 transition duration-300" loading="lazy" decoding="async" />
            </div>
          </div>
        </div>

        {/* Pillars / Features Grid - No Tight Boxing */}
        <div className="py-8 border-t border-b border-slate-100">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h3 className="text-2xl md:text-3xl font-bold text-slate-900">
              {isAr ? 'لماذا يفضل العملاء شركة علاء؟' : 'Neden Alaa Reklam?'}
            </h3>
            <p className="text-slate-500 text-sm mt-2">
              {isAr ? 'ركائز متينة تجعلنا الخيار الأول للمؤسسات والأفراد' : 'Bizi tercih etmeniz için temel nedenler'}
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-8 md:gap-12">
            <div className="space-y-3">
              <div className="w-12 h-12 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center text-xl font-bold">
                <i className="fas fa-print"></i>
              </div>
              <h4 className="text-lg font-bold text-slate-900">
                {isAr ? 'أحدث المعدات اليابانية' : 'Son Teknoloji Ekipmanlar'}
              </h4>
              <p className="text-slate-600 text-sm leading-relaxed">
                {isAr
                  ? 'نعتمد على آلات طباعة رقمية وقص ليزري عالية الدقة تضمن ثبات الألوان ووضوح التفاصيل الصغرى.'
                  : 'En yüksek renk doğruluğu ve keskin detaylar için gelişmiş dijital baskı makineleri kullanıyoruz.'}
              </p>
            </div>

            <div className="space-y-3">
              <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center text-xl font-bold">
                <i className="fas fa-pen-nib"></i>
              </div>
              <h4 className="text-lg font-bold text-slate-900">
                {isAr ? 'فريق تصميم واستشارات هندسية' : 'Uzman Tasarım & Danışmanlık'}
              </h4>
              <p className="text-slate-600 text-sm leading-relaxed">
                {isAr
                  ? 'نساعدك في إعداد وتدقيق ملفات الطباعة واختيار الخامات المناسبة لتحقيق أفضل نتيجة بصرية لمشروعك.'
                  : 'Baskı dosyalarınızı kontrol ediyor, doğru malzeme seçiminde profesyonel rehberlik sunuyoruz.'}
              </p>
            </div>

            <div className="space-y-3">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-xl font-bold">
                <i className="fas fa-truck-fast"></i>
              </div>
              <h4 className="text-lg font-bold text-slate-900">
                {isAr ? 'سرعة التنفيذ والتسليم' : 'Hızlı Üretim ve Teslimat'}
              </h4>
              <p className="text-slate-600 text-sm leading-relaxed">
                {isAr
                  ? 'منظومة عمل متكاملة تضمن تجهيز الشحنات خلال 24-48 ساعة مع إمكانية التتبع الحي المباشر.'
                  : '24-48 saat içerisinde hazırlanan siparişleriniz canlı kargo takibi ile adresinize ulaştırılır.'}
              </p>
            </div>
          </div>
        </div>

        {/* Minimalist Corporate Contact Banner */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-6 py-8">
          <div className="space-y-1 text-center md:text-start">
            <h3 className="text-xl md:text-2xl font-bold text-slate-900">
              {isAr ? 'هل لديك مشروع أو استفسار خاص؟' : 'Projeniz için özel bir teklif mi istiyorsunuz?'}
            </h3>
            <p className="text-slate-500 text-sm">
              {isAr ? 'فريقنا الإستشاري جاهز لمساعدتك في اختيار أفضل المواصفات.' : 'Ekibimiz size yardımcı olmaktan mutluluk duyar.'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleContactClick}
            className="bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm px-6 py-3.5 rounded-xl transition duration-300 shadow-sm shadow-orange-600/20 cursor-pointer shrink-0"
          >
            {isAr ? 'التواصل مع قسم المبيعات' : 'İletişime Geçin'}
          </button>
        </div>

      </div>
    </div>
  );
};

export default React.memo(About);
