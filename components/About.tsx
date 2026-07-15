
import React from 'react';
import { Lang } from '../types';

interface AboutProps {
  lang: Lang;
}

const About: React.FC<AboutProps> = ({ lang }) => {
  return (
    <div className="container mx-auto px-4 py-12 animate-fade-in">
        <div className="max-w-4xl mx-auto bg-white rounded-3xl shadow-xl overflow-hidden">
            <div className="h-64 bg-blue-900 relative flex items-center justify-center">
                <div className="absolute inset-0 bg-gradient-to-r from-blue-900 to-indigo-800 opacity-90"></div>
                <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1562654501-a0ccc0fc3fb1?auto=format&fit=crop&w=1200&q=80')] bg-cover bg-center mix-blend-overlay opacity-30"></div>
                <div className="relative text-center text-white p-6">
                    <h1 className="text-4xl md:text-5xl font-bold mb-4">{lang === 'ar' ? 'نصنع الجودة منذ 1997' : '1997\'den Beri Kalite Üretiyoruz'}</h1>
                    <p className="text-blue-200 text-lg max-w-2xl mx-auto font-medium">
                        {lang === 'ar' ? 'شغفنا الطباعة، وهدفنا تميزك.' : 'Tutkumuz baskı, amacımız sizin fark edilmeniz.'}
                    </p>
                </div>
            </div>

            <div className="p-8 md:p-12 space-y-12">
                <div className="grid md:grid-cols-2 gap-12 items-center">
                    <div className="space-y-6">
                        <h2 className="text-3xl font-bold text-gray-800 relative inline-block">
                            {lang === 'ar' ? 'شركة علاء الإعلانية' : 'Alaa Reklam Şirketi'}
                            <span className="absolute bottom-0 left-0 w-full h-2 bg-blue-100 -z-10 transform -rotate-1"></span>
                        </h2>
                        <div className="text-gray-600 leading-relaxed text-lg space-y-4">
                            <p>
                                {lang === 'ar' 
                                ? 'تأسست "شركة علاء الاعلانية" لتقديم حلول طباعة ودعاية مبتكرة. اليوم، نفخر بتقديم واحدة من أضخم المنصات الرقمية في هذا المجال.' 
                                : 'Alaa Reklam Şirketi, yenilikçi baskı ve reklam çözümleri sunmak için kuruldu. Bugün, bu alandaki en büyük dijital platformlardan birini sunmaktan gurur duyuyoruz.'}
                            </p>
                            <p>
                                {lang === 'ar' 
                                ? 'منذ انطلاقتنا عام 1997، حرصنا على دمج التكنولوجيا الحديثة مع اللمسة الفنية لنقدم لعملائنا منتجات تفوق توقعاتهم.'
                                : '1997\'deki kuruluşumuzdan bu yana, müşterilerimize beklentilerinin ötesinde ürünler sunmak için modern teknolojiyi sanatsal dokunuşla birleştirmeye özen gösterdik.'}
                            </p>
                        </div>
                        
                        <div className="bg-blue-50 border-r-4 border-blue-600 p-4 rounded-lg">
                            <p className="font-bold text-blue-900 italic">
                                {lang === 'ar' 
                                ? '"نؤمن بأن الطباعة ليست مجرد حبر على ورق، بل هي فن يعكس هوية مشروعك."' 
                                : '"Baskının sadece kağıt üzerinde mürekkep olmadığına, işinizin kimliğini yansıtan bir sanat olduğuna inanıyoruz."'}
                            </p>
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                         <img src="https://images.unsplash.com/photo-1542744173-8e7e53415bb0?auto=format&fit=crop&w=400&q=80" className="rounded-2xl shadow-lg transform translate-y-8" alt="Team" />
                         <img src="https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=400&q=80" className="rounded-2xl shadow-lg" alt="Factory" />
                    </div>
                </div>

                <div className="bg-gray-50 rounded-2xl p-8 text-center border border-gray-100">
                    <h3 className="text-2xl font-bold text-gray-800 mb-6">{lang === 'ar' ? 'لماذا تختارنا؟' : 'Neden Biz?'}</h3>
                    <div className="grid md:grid-cols-3 gap-8">
                        <div>
                            <div className="w-16 h-16 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center text-3xl mx-auto mb-4">
                                <i className="fas fa-print"></i>
                            </div>
                            <h4 className="font-bold text-xl mb-2">{lang === 'ar' ? 'أحدث المعدات' : 'Son Teknoloji'}</h4>
                            <p className="text-gray-500">{lang === 'ar' ? 'نستخدم أحدث ماكينات الطباعة لضمان أفضل النتائج.' : 'En iyi sonuçlar için son teknoloji baskı makineleri kullanıyoruz.'}</p>
                        </div>
                        <div>
                            <div className="w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center text-3xl mx-auto mb-4">
                                <i className="fas fa-palette"></i>
                            </div>
                            <h4 className="font-bold text-xl mb-2">{lang === 'ar' ? 'تصاميم إبداعية' : 'Yaratıcı Tasarım'}</h4>
                            <p className="text-gray-500">{lang === 'ar' ? 'فريق تصميم محترف يحول أفكارك إلى واقع.' : 'Fikirlerinizi gerçeğe dönüştüren profesyonel tasarım ekibi.'}</p>
                        </div>
                        <div>
                            <div className="w-16 h-16 bg-purple-100 text-purple-600 rounded-full flex items-center justify-center text-3xl mx-auto mb-4">
                                <i className="fas fa-headset"></i>
                            </div>
                            <h4 className="font-bold text-xl mb-2">{lang === 'ar' ? 'دعم مستمر' : 'Sürekli Destek'}</h4>
                            <p className="text-gray-500">{lang === 'ar' ? 'خدمة عملاء مميزة ومتابعة ما بعد البيع.' : 'Mükemmel müşteri hizmetleri ve satış sonrası destek.'}</p>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>
  );
};

export default React.memo(About);
