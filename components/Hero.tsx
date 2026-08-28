import React from 'react';
import { Lang } from '../types';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Card, CardContent } from './ui/card';

interface HeroProps {
  lang: Lang;
  setPage: (p: string) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  onOpenQuoteModal?: () => void;
}

const Hero: React.FC<HeroProps> = ({ lang, setPage, onOpenQuoteModal }) => {
  const isAr = lang === 'ar';

  return (
    <div className="w-full font-sans">
      {/* Top Promotional Announcement Strip */}
      <div className="bg-gradient-to-r from-orange-600 via-amber-600 to-orange-700 text-white py-2 px-4 shadow-inner relative overflow-hidden z-30">
        <div className="container mx-auto max-w-7xl flex flex-col sm:flex-row justify-between items-center gap-2.5 text-center sm:text-start">
          <div className="flex flex-col sm:flex-row items-center gap-2.5">
            <Badge variant="amber" className="text-[10px] uppercase tracking-wider py-0.5">
              {isAr ? 'عرض خاص 🔥' : 'ÖZEL FIRSAT 🔥'}
            </Badge>
            <span className="tracking-tight text-[11px] md:text-xs font-bold text-orange-50">
              {isAr
                ? 'عروض الصيف الأكثر طلباً: أسعار خاصة وشحن مجاني عبر Alaa Logistics لكافة الولايات!'
                : 'Kurumsal Baskılarda Özel Fiyatlar ve Alaa Logistics Ücretsiz Kargo Fırsatı!'}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <Badge variant="secondary" className="bg-black/20 text-amber-200 border-none text-[10px]">
              {isAr ? 'متبقي يومان! ⏳' : 'SON 2 GÜN! ⏳'}
            </Badge>
            <Button
              variant="link"
              size="sm"
              onClick={() => setPage('shop')}
              className="text-white hover:text-amber-200 p-0 h-auto text-[11px] font-black uppercase"
            >
              {isAr ? 'تصفح المنتجات ➔' : 'Keşfet & Satın Al ➔'}
            </Button>
          </div>
        </div>
      </div>

      {/* Hero Body Section */}
      <div className="bg-slate-900 text-white py-12 md:py-20 relative overflow-hidden">
        {/* Background Subtle Gradient Blobs */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-orange-500/10 rounded-full filter blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-amber-500/10 rounded-full filter blur-3xl pointer-events-none" />

        <div className="container mx-auto max-w-7xl px-4 flex flex-col lg:flex-row items-center gap-10 md:gap-14 relative z-10">
          {/* Left Column: Heading, Value Prop, CTAs */}
          <div className="lg:w-1/2 text-center lg:text-start space-y-6">
            <div className="inline-flex items-center gap-2 bg-orange-500/10 border border-orange-500/30 px-3.5 py-1.5 rounded-full text-orange-300 text-xs font-bold backdrop-blur-md">
              <span className="w-2 h-2 rounded-full bg-orange-400 animate-ping" />
              <span>{isAr ? '⭐ مصنعك الإبداعي المباشر للطباعة والدعاية' : '⭐ Doğrudan Baskı ve Reklam Üretim Merkeziniz'}</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black leading-tight tracking-tight text-white">
              {isAr ? 'شريكك الموثوق في عالم' : 'Güvenilir Ortağınız'}{' '}
              <br className="hidden sm:inline" />
              <span className="bg-gradient-to-r from-orange-400 via-amber-300 to-orange-200 bg-clip-text text-transparent">
                {isAr ? 'الطباعة الرقمية واللوحات' : 'Dijital Baskı ve Reklam'}
              </span>
            </h1>

            <p className="text-sm sm:text-base text-slate-300 max-w-xl mx-auto lg:mx-0 leading-relaxed font-normal">
              {isAr
                ? 'نقدم حلولاً طباعية متكاملة بأسعار المصنع المباشرة. تصاميم احترافية، أرمات نيون وCNC، كروت فيزيت فاخرة، وشحن سريع لجميع المدن.'
                : 'Fabrika fiyatlarıyla eksiksiz baskı çözümleri. Profesyonel tasarım, neon ve CNC tabelalar, lüks kartvizitler ve hızlı kargo.'}
            </p>

            {/* CTAs */}
            <div className="flex flex-col sm:flex-row gap-3.5 justify-center lg:justify-start pt-2">
              <Button
                size="lg"
                onClick={() => setPage('shop')}
                className="shadow-lg shadow-orange-500/25 hover:shadow-orange-500/40"
              >
                <i className="fas fa-shopping-bag text-base" />
                <span>{isAr ? 'تصفح المتجر والمطبوعات' : 'Ürün Kataloğunu İncele'}</span>
              </Button>

              <Button
                variant="dark"
                size="lg"
                type="button"
                onClick={() => {
                  if (onOpenQuoteModal) {
                    onOpenQuoteModal();
                  } else {
                    window.dispatchEvent(
                      new CustomEvent('alaa-open-ai-chat', {
                        detail: { initialQuery: isAr ? 'طلب عرض سعر مخصص' : 'Teklif talebi' },
                      })
                    );
                  }
                }}
                className="hover:border-orange-500/50"
              >
                <i className="fas fa-calculator text-orange-400 text-base" />
                <span>{isAr ? 'حاسبة عروض الأسعار 📊' : 'Hızlı Fiyat Teklifi 📊'}</span>
              </Button>
            </div>

            {/* Quick Metrics */}
            <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-800 text-center lg:text-start max-w-lg mx-auto lg:mx-0">
              <div>
                <div className="text-lg sm:text-xl font-black text-white">27+</div>
                <div className="text-[11px] font-medium text-slate-400">{isAr ? 'عاماً من الخبرة' : 'Yıllık Deneyim'}</div>
              </div>
              <div>
                <div className="text-lg sm:text-xl font-black text-orange-400">100%</div>
                <div className="text-[11px] font-medium text-slate-400">{isAr ? 'ضمان الجودة' : 'Kalite Garantisi'}</div>
              </div>
              <div>
                <div className="text-lg sm:text-xl font-black text-amber-400">24/7</div>
                <div className="text-[11px] font-medium text-slate-400">{isAr ? 'دعم مستشار علاء' : 'Canlı Destek'}</div>
              </div>
            </div>
          </div>

          {/* Right Column: High-End Visual Image Showcase Cards */}
          <div className="lg:w-1/2 w-full">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg mx-auto">
              {/* Feature 1: Digital Printing */}
              <Card className="bg-slate-800/90 border-slate-700/80 hover:border-orange-500/80 shadow-2xl overflow-hidden transition-all duration-300 hover:-translate-y-1 group flex flex-col justify-between">
                <div className="relative h-32 w-full overflow-hidden bg-slate-950">
                  <img
                    src="https://images.unsplash.com/photo-1606857521015-7f9fcf423740?auto=format&fit=crop&w=800&q=80"
                    alt={isAr ? 'طباعة ديجيتال وأوفست' : 'Dijital & Ofset Baskı'}
                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/30 to-transparent" />
                  <span className="absolute top-2.5 rtl:right-2.5 ltr:left-2.5 w-9 h-9 rounded-xl bg-slate-900/90 border border-orange-500/40 text-orange-400 flex items-center justify-center text-sm shadow-md backdrop-blur-md">
                    <i className="fas fa-print" />
                  </span>
                </div>
                <CardContent className="p-3.5 bg-slate-900/95 border-t border-slate-800">
                  <h3 className="font-extrabold text-white text-sm mb-1 group-hover:text-orange-400 transition-colors">
                    {isAr ? 'طباعة ديجيتال وأوفست' : 'Dijital & Ofset Baskı'}
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {isAr ? 'ألوان فائقة الدقة وأوراق فاخرة بجميع الأوزان.' : 'Yüksek çözünürlüklü renkler ve lüks kağıt türleri.'}
                  </p>
                </CardContent>
              </Card>

              {/* Feature 2: Signage & Neon */}
              <Card className="bg-slate-800/90 border-slate-700/80 hover:border-amber-500/80 shadow-2xl overflow-hidden transition-all duration-300 hover:-translate-y-1 group flex flex-col justify-between">
                <div className="relative h-32 w-full overflow-hidden bg-slate-950">
                  <img
                    src="https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=800&q=80"
                    alt={isAr ? 'أرمات نيون وواجهات CNC' : 'Neon & CNC Tabelalar'}
                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/30 to-transparent" />
                  <span className="absolute top-2.5 rtl:right-2.5 ltr:left-2.5 w-9 h-9 rounded-xl bg-slate-900/90 border border-amber-500/40 text-amber-400 flex items-center justify-center text-sm shadow-md backdrop-blur-md">
                    <i className="fas fa-lightbulb" />
                  </span>
                </div>
                <CardContent className="p-3.5 bg-slate-900/95 border-t border-slate-800">
                  <h3 className="font-extrabold text-white text-sm mb-1 group-hover:text-amber-400 transition-colors">
                    {isAr ? 'أرمات نيون وواجهات CNC' : 'Neon & CNC Tabelalar'}
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {isAr ? 'تصنيع وتقطيع ليزري دقيق للواجهات والمتاجر.' : 'Hassas lazer kesim ve modern tente çözümleri.'}
                  </p>
                </CardContent>
              </Card>

              {/* Feature 3: Alaa Logistics */}
              <Card className="bg-slate-800/90 border-slate-700/80 hover:border-emerald-500/80 shadow-2xl overflow-hidden transition-all duration-300 hover:-translate-y-1 group flex flex-col justify-between">
                <div className="relative h-32 w-full overflow-hidden bg-slate-950">
                  <img
                    src="https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=800&q=80"
                    alt={isAr ? 'شحن Alaa Logistics' : 'Alaa Logistics Kargo'}
                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/30 to-transparent" />
                  <span className="absolute top-2.5 rtl:right-2.5 ltr:left-2.5 w-9 h-9 rounded-xl bg-slate-900/90 border border-emerald-500/40 text-emerald-400 flex items-center justify-center text-sm shadow-md backdrop-blur-md">
                    <i className="fas fa-shipping-fast" />
                  </span>
                </div>
                <CardContent className="p-3.5 bg-slate-900/95 border-t border-slate-800">
                  <h3 className="font-extrabold text-white text-sm mb-1 group-hover:text-emerald-400 transition-colors">
                    {isAr ? 'شحن Alaa Logistics' : 'Alaa Logistics Kargo'}
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {isAr ? 'تغليف آمن وتسليم سريع لكل المدن.' : 'Güvenli ambalaj ve hızlı adrese teslimat.'}
                  </p>
                </CardContent>
              </Card>

              {/* Feature 4: Alaa Pro Design Studio */}
              <Card className="bg-slate-800/90 border-slate-700/80 hover:border-blue-500/80 shadow-2xl overflow-hidden transition-all duration-300 hover:-translate-y-1 group flex flex-col justify-between">
                <div className="relative h-32 w-full overflow-hidden bg-slate-950">
                  <img
                    src="https://images.unsplash.com/photo-1626785774573-4b7993143a26?auto=format&fit=crop&w=800&q=80"
                    alt={isAr ? 'استوديو التصميم الفوري' : 'Canlı Tasarım Desteği'}
                    className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/30 to-transparent" />
                  <span className="absolute top-2.5 rtl:right-2.5 ltr:left-2.5 w-9 h-9 rounded-xl bg-slate-900/90 border border-blue-500/40 text-blue-400 flex items-center justify-center text-sm shadow-md backdrop-blur-md">
                    <i className="fas fa-palette" />
                  </span>
                </div>
                <CardContent className="p-3.5 bg-slate-900/95 border-t border-slate-800">
                  <h3 className="font-extrabold text-white text-sm mb-1 group-hover:text-blue-400 transition-colors">
                    {isAr ? 'استوديو التصميم الفوري' : 'Canlı Tasarım Desteği'}
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {isAr ? 'مساعدة فورية من فريق المصممين المحترفين.' : 'Profesyonel grafik tasarım ekibi desteği.'}
                  </p>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default React.memo(Hero);
