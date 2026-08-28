
import React from 'react';
import { Lang } from '../types';
import { CONTACT_INFO } from '../constants';

interface ContactProps {
  lang: Lang;
}

const Contact: React.FC<ContactProps> = ({ lang }) => {
  return (
    <div className="container mx-auto px-4 py-12 animate-fade-in">
        <div className="grid lg:grid-cols-2 gap-12">
            {/* Contact Info */}
            <div className="space-y-8">
                <div>
                    <h2 className="text-4xl font-bold text-gray-800 mb-4">{lang === 'ar' ? 'تواصل معنا' : 'İletişime Geçin'}</h2>
                    <p className="text-xl text-gray-600">
                        {lang === 'ar' ? 'نحن هنا لمساعدتك في أي وقت. لا تتردد في الاتصال بنا.' : 'Size her zaman yardımcı olmak için buradayız.'}
                    </p>
                </div>

                <div className="grid gap-6">
                    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex items-start gap-4 transition hover:shadow-md">
                        <div className="w-12 h-12 bg-green-100 text-green-600 rounded-xl flex items-center justify-center text-2xl shrink-0">
                            <i className="fab fa-whatsapp"></i>
                        </div>
                        <div>
                            <h3 className="font-bold text-gray-800 text-lg">WhatsApp</h3>
                            <p className="text-gray-500 mb-2">{lang === 'ar' ? 'متاح 24/7 للطلبات والدعم المباشر' : 'Hızlı destek için 7/24 açık'}</p>
                            <a href={`https://wa.me/${CONTACT_INFO.whatsapp}`} target="_blank" rel="noreferrer" className="text-green-600 font-extrabold hover:underline dir-ltr block text-base">
                                +{CONTACT_INFO.whatsapp}
                            </a>
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex items-start gap-4 transition hover:shadow-md">
                        <div className="w-12 h-12 bg-amber-100 text-amber-600 rounded-xl flex items-center justify-center text-2xl shrink-0">
                            <i className="fas fa-phone-alt"></i>
                        </div>
                        <div>
                            <h3 className="font-bold text-gray-800 text-lg">{lang === 'ar' ? 'الهاتف المباشر' : 'Müşteri Telefonu'}</h3>
                            <p className="text-gray-500 mb-2">{lang === 'ar' ? 'متاح للاتصالات والاستفسارات الفورية' : 'Hızlı iletişim için direkt hat'}</p>
                            <a href={`tel:${CONTACT_INFO.phone}`} className="text-amber-600 font-extrabold hover:underline dir-ltr block text-base">
                                {CONTACT_INFO.phone}
                            </a>
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex items-start gap-4 transition hover:shadow-md">
                        <div className="w-12 h-12 bg-blue-100 text-blue-600 rounded-xl flex items-center justify-center text-2xl shrink-0">
                            <i className="fas fa-map-marker-alt"></i>
                        </div>
                        <div>
                            <h3 className="font-bold text-gray-800 text-lg">{lang === 'ar' ? 'موقعنا' : 'Konum'}</h3>
                            <p className="text-gray-500 mb-2">{lang === 'ar' ? 'تفضل بزيارتنا في مقر الشركة' : 'Ofisimizi ziyaret edin'}</p>
                            <p className="text-gray-800 font-medium">{CONTACT_INFO.address}</p>
                        </div>
                    </div>

                    <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex items-start gap-4 transition hover:shadow-md">
                        <div className="w-12 h-12 bg-purple-100 text-purple-600 rounded-xl flex items-center justify-center text-2xl shrink-0">
                            <i className="fab fa-instagram"></i>
                        </div>
                        <div>
                            <h3 className="font-bold text-gray-800 text-lg">Instagram</h3>
                            <p className="text-gray-500 mb-2">{lang === 'ar' ? 'تابع أحدث أعمالنا' : 'Çalışmalarımızı takip edin'}</p>
                            <a href={`https://instagram.com/${CONTACT_INFO.instagram.replace('@', '')}`} target="_blank" rel="noreferrer" className="text-purple-600 font-bold hover:underline dir-ltr block">
                                {CONTACT_INFO.instagram}
                            </a>
                        </div>
                    </div>
                </div>
            </div>

            {/* Map Placeholder or Form */}
            <div className="bg-white rounded-3xl shadow-xl overflow-hidden h-[500px] border border-gray-200 relative">
                 {/* Simulate Map */}
                 <iframe 
                    src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3195.53987654321!2d34.6!3d36.8!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2zMzbCsDQ4JzAwLjAiTiAzNMKwMzYnMDAuMCJF!5e0!3m2!1sen!2str!4v1620000000000!5m2!1sen!2str" 
                    width="100%" 
                    height="100%" 
                    style={{ border: 0 }} 
                    allowFullScreen={true} 
                    loading="lazy"
                    className="grayscale hover:grayscale-0 transition duration-500"
                 ></iframe>
                 
                 <div className="absolute bottom-6 left-6 right-6 bg-white p-4 rounded-xl shadow-lg border border-gray-100 text-center">
                     <p className="text-gray-600 font-medium">
                         <i className="fas fa-clock text-blue-500 mx-2"></i>
                         {lang === 'ar' ? 'ساعات العمل: 9:00 ص - 8:00 م' : 'Çalışma Saatleri: 09:00 - 20:00'}
                     </p>
                 </div>
            </div>
        </div>
    </div>
  );
};

export default React.memo(Contact);
