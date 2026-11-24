
import React, { useState, useEffect } from 'react';
import { Lang } from '../types';
import { CONTACT_INFO } from '../constants';
import { checkRateLimit, CONTACT_RATE_LIMIT_CONFIG } from '../utils/rateLimiter';
import { Send, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { triggerNewContactAlert } from '../utils/adminAlerts';
import { tr, t } from '../translations';

interface ContactProps {
  lang: Lang;
}

const Contact: React.FC<ContactProps> = ({ lang }) => {
  const tr3 = (ar: string, trVal: string, en: string) => tr(ar, trVal, en, lang);
  const [formData, setFormData] = useState(() => {
    if (typeof window === 'undefined') return { name: '', email: '', phone: '', subject: '', message: '' };
    try {
      const saved = localStorage.getItem('alaa_contact_draft_v1');
      if (saved) return JSON.parse(saved);
    } catch (_) {}
    return { name: '', email: '', phone: '', subject: '', message: '' };
  });
  const [isDraftSaved, setIsDraftSaved] = useState(false);

  // Auto-save draft to localStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem('alaa_contact_draft_v1', JSON.stringify(formData));
      if (formData.name || formData.message || formData.email || formData.phone) {
        setIsDraftSaved(true);
        const t = setTimeout(() => setIsDraftSaved(false), 2500);
        return () => clearTimeout(t);
      }
    } catch (_) {}
  }, [formData]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.message.trim()) {
      setSubmitStatus({
        type: 'error',
        message: tr3('يرجى ملء الاسم والرسالة على الأقل.', 'Lütfen en azından adınızı ve mesajınızı giriniz.', 'Please fill in at least your name and message.')
      });
      return;
    }

    // 🛡️ Client-side Anti-Spam Rate Limit Check
    const rateCheck = checkRateLimit(formData.email || formData.phone || 'client_contact', CONTACT_RATE_LIMIT_CONFIG, lang);
    if (!rateCheck.allowed) {
      setSubmitStatus({
        type: 'error',
        message: rateCheck.errorMessage
      });
      return;
    }

    setIsSubmitting(true);
    setSubmitStatus(null);

    try {
      const res = await fetch('/api/contact-submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });

      const data = await res.json();
      if (res.ok && data.success) {
        // 🚀 Trigger instant Admin notification & alerts
        triggerNewContactAlert(formData).catch(err => console.warn("Contact admin alert error:", err));

        setSubmitStatus({
          type: 'success',
          message: tr3(
            'تم إرسال رسالتك بنجاح! سيتواصل معك فريقنا في أقرب وقت.', 
            'Mesajınız başarıyla gönderildi! Ekibimiz en kısa sürede sizinle iletişime geçecektir.',
            'Your message has been sent successfully! Our team will contact you shortly.'
          )
        });
        setFormData({ name: '', email: '', phone: '', subject: '', message: '' });
        try {
          localStorage.removeItem('alaa_contact_draft_v1');
        } catch (_) {}
      } else {
        setSubmitStatus({
          type: 'error',
          message: data.error || tr3('فشل إرسال الرسالة. يرجى المحاولة لاحقاً.', 'Mesaj gönderilemedi. Lütfen daha sonra tekrar deneyin.', 'Failed to send message. Please try again later.')
        });
      }
    } catch (err: any) {
      setSubmitStatus({
        type: 'error',
        message: tr3('حدث خطأ في الاتصال بالشبكة.', 'Ağ bağlantısı hatası oluştu.', 'A network connection error occurred.')
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="container mx-auto px-4 py-12 animate-fade-in">
        <div className="grid lg:grid-cols-2 gap-12">
            {/* Contact Info */}
            <div className="space-y-8">
                <div>
                    <h2 className="text-2xl md:text-3xl font-extrabold text-slate-800 mb-3">{tr3('تواصل معنا', 'İletişime Geçin', 'Contact Us')}</h2>
                    <p className="text-base md:text-lg text-slate-600">
                        {tr3('نحن هنا لمساعدتك في أي وقت. لا تتردد في الاتصال بنا.', 'Size her zaman yardımcı olmak için buradayız.', 'We are here to help you anytime. Feel free to contact us.')}
                    </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <div className="bg-white p-5 rounded-2xl shadow-xs border border-slate-200/80 flex items-start gap-4 transition hover:shadow-md hover:border-orange-200">
                        <div className="w-12 h-12 bg-orange-50 text-orange-600 rounded-xl flex items-center justify-center text-2xl shrink-0">
                            <i className="fas fa-headset"></i>
                        </div>
                        <div>
                            <h3 className="font-bold text-slate-800 text-base">{tr3('المحادثة المباشرة والدعم الفني', 'Canlı Destek & İletişim', 'Live Support & Chat')}</h3>
                            <p className="text-slate-500 text-xs mb-1">{tr3('تواصل مباشر ومتابعة لحالة الطلب داخل حسابك', 'Hesabınız üzerinden anlık destek', 'Instant internal support inside your account')}</p>
                            <span className="text-orange-600 font-extrabold block text-sm">
                                {tr3('متاح 24/7 داخل منصتنا', '7/24 Platform İçi Canlı Destek', '24/7 Live Support On Platform')}
                            </span>
                        </div>
                    </div>

                    <div className="bg-white p-5 rounded-2xl shadow-xs border border-slate-200/80 flex items-start gap-4 transition hover:shadow-md hover:border-emerald-200">
                        <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center text-2xl shrink-0">
                            <i className="fab fa-whatsapp"></i>
                        </div>
                        <div>
                            <h3 className="font-bold text-slate-800 text-base">{tr3('واتساب المباشر', 'Müşteri WhatsApp', 'Direct WhatsApp')}</h3>
                            <p className="text-slate-500 text-xs mb-1">{tr3('للاستفسارات والطلب الفوري عبر الواتساب', 'Hızlı whatsapp iletişimi için', 'For instant WhatsApp inquiries')}</p>
                            <a href={`https://wa.me/${CONTACT_INFO.whatsapp}`} target="_blank" rel="noopener noreferrer" className="text-emerald-600 font-extrabold hover:underline dir-ltr block text-sm">
                                +{CONTACT_INFO.whatsapp}
                            </a>
                        </div>
                    </div>

                    <div className="bg-white p-5 rounded-2xl shadow-xs border border-slate-200/80 flex items-start gap-4 transition hover:shadow-md hover:border-orange-200">
                        <div className="w-12 h-12 bg-orange-50 text-orange-600 rounded-xl flex items-center justify-center text-2xl shrink-0">
                            <i className="fas fa-map-marker-alt"></i>
                        </div>
                        <div>
                            <h3 className="font-bold text-slate-800 text-base">{tr3('موقعنا', 'Konum', 'Our Location')}</h3>
                            <p className="text-slate-500 text-xs mb-1">{tr3('تفضل بزيارتنا في مقر الشركة', 'Ofisimizi ziyaret edin', 'Visit our main office')}</p>
                            <p className="text-slate-700 text-xs font-medium leading-relaxed">{CONTACT_INFO.address}</p>
                        </div>
                    </div>

                    <div className="bg-white p-5 rounded-2xl shadow-xs border border-slate-200/80 flex items-start gap-4 transition hover:shadow-md hover:border-amber-200">
                        <div className="w-12 h-12 bg-amber-50 text-amber-600 rounded-xl flex items-center justify-center text-2xl shrink-0">
                            <i className="fab fa-instagram"></i>
                        </div>
                        <div>
                            <h3 className="font-bold text-slate-800 text-base">Instagram</h3>
                            <p className="text-slate-500 text-xs mb-1">{tr3('تابع أحدث أعمالنا', 'Çalışmalarımızı takip edin', 'Follow our latest work')}</p>
                            <a href={`https://instagram.com/${CONTACT_INFO.instagram.replace('@', '')}`} target="_blank" rel="noopener noreferrer" className="text-orange-600 font-bold hover:underline dir-ltr block text-sm">
                                {CONTACT_INFO.instagram}
                            </a>
                        </div>
                    </div>
                </div>

                {/* Map Container */}
                <div className="bg-white rounded-2xl shadow-xs overflow-hidden h-[240px] border border-slate-200 relative">
                     <iframe 
                        src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3195.53987654321!2d34.6!3d36.8!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2zMzbCsDQ4JzAwLjAiTiAzNMKwMzYnMDAuMCJF!5e0!3m2!1sen!2str!4v1620000000000!5m2!1sen!2str" 
                        width="100%" 
                        height="100%" 
                        style={{ border: 0 }} 
                        allowFullScreen={true} 
                        loading="lazy"
                        className="grayscale hover:grayscale-0 transition duration-500"
                     ></iframe>
                     
                     <div className="absolute bottom-3 left-3 right-3 bg-white/95 backdrop-blur-sm p-2 rounded-lg shadow border border-slate-100 text-center text-xs">
                         <p className="text-slate-700 font-medium">
                             <i className="fas fa-clock text-orange-500 mx-1"></i>
                             {tr3('ساعات العمل: 9:00 ص - 8:00 م', 'Çalışma Saatleri: 09:00 - 20:00', 'Working Hours: 9:00 AM - 8:00 PM')}
                         </p>
                     </div>
                </div>
            </div>

            {/* Secure Contact & Inquiry Form with Rate Limiting */}
            <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-lg border border-slate-200/80 flex flex-col justify-between">
                <div>
                    <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
                      <h3 className="text-xl md:text-2xl font-extrabold text-slate-800 flex items-center gap-2">
                        <span>{tr3('أرسل لنا رسالة مباشرة', 'Bize Doğrudan Mesaj Gönderin', 'Send Us a Direct Message')}</span>
                      </h3>
                      <div className="flex items-center gap-2 flex-wrap">
                        {isDraftSaved && (
                          <span className="text-[11px] bg-emerald-50 text-emerald-700 font-bold px-2.5 py-1 rounded-full border border-emerald-200 inline-flex items-center gap-1 animate-fade-in">
                            <i className="fas fa-cloud text-emerald-600"></i>
                            <span>{tr3('💾 تم حفظ المسودة مؤقتاً', '💾 Taslak Kaydedildi', '💾 Draft Saved')}</span>
                          </span>
                        )}
                        <span className="text-xs bg-orange-50 text-orange-700 font-bold px-2.5 py-1 rounded-full border border-orange-200 inline-flex items-center gap-1.5">
                          <i className="fas fa-shield-alt text-orange-600 text-[11px]"></i>
                          <span>{tr3('محمي ضد البريد المزعج', 'Spam Korumalı', 'Spam Protected')}</span>
                        </span>
                      </div>
                    </div>
                    <p className="text-sm text-slate-500 mb-6 flex items-center justify-between">
                      <span>
                        {tr3(
                          'يرجى تعبئة النموذج وسيقوم فريق المبيعات بالتواصل معك في أسرع وقت. يتم حفظ مدخلاتك تلقائياً حتى لا تفقده إذا أغلقت الصفحة بالخطأ.', 
                          'Lütfen formu doldurun, satış ekibimiz iletişime geçecektir. Verileriniz otomatik olarak kaydedilir.',
                          'Please fill out the form. Your inputs are auto-saved to prevent data loss.'
                        )}
                      </span>
                    </p>

                    {submitStatus && (
                      <div className={`p-4 rounded-xl mb-5 flex items-start gap-3 text-sm font-medium ${
                        submitStatus.type === 'success' 
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' 
                          : 'bg-rose-50 text-rose-800 border border-rose-200'
                      }`}>
                        {submitStatus.type === 'success' ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                        )}
                        <p>{submitStatus.message}</p>
                      </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-4">
                      <div className="grid sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            {tr3('الاسم الكامل *', 'Ad Soyad *', 'Full Name *')}
                          </label>
                          <input
                            type="text"
                            required
                            value={formData.name}
                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                            placeholder=""
                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-orange-500 focus:border-transparent transition"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            {tr3('رقم الهاتف', 'Telefon Numarası', 'Phone Number')}
                          </label>
                          <input
                            type="tel"
                            value={formData.phone}
                            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                            placeholder="+90 5XX XXX XX XX"
                            dir="ltr"
                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-orange-500 focus:border-transparent transition"
                          />
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            {tr3('البريد الإلكتروني', 'E-posta', 'Email Address')}
                          </label>
                          <input
                            type="email"
                            value={formData.email}
                            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                            placeholder="name@example.com"
                            dir="ltr"
                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-orange-500 focus:border-transparent transition"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            {tr3('الموضوع / الخدمة', 'Konu / Hizmet', 'Subject / Service')}
                          </label>
                          <input
                            type="text"
                            value={formData.subject}
                            onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                            placeholder={tr3('طلب عرض سعر / استفسار', 'Fiyat teklifi / Bilgi', 'Quote Request / Inquiry')}
                            className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-orange-500 focus:border-transparent transition"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {tr3('نص الرسالة أو تفاصيل الطلب *', 'Mesajınız veya Talep Detayları *', 'Message or Order Details *')}
                        </label>
                        <textarea
                          required
                          rows={4}
                          value={formData.message}
                          onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                          placeholder={tr3('اكتب تفاصيل طلبك أو استفسارك هنا...', 'Talebinizin detaylarını buraya yazabilirsiniz...', 'Write your inquiry or order details here...')}
                          className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-orange-500 focus:border-transparent transition resize-none"
                        ></textarea>
                      </div>

                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full py-3 px-6 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl shadow-md shadow-orange-600/20 transition flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                      >
                        {isSubmitting ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin" />
                            <span>{tr3('جارٍ الإرسال بأمان...', 'Güvenle Gönderiliyor...', 'Sending securely...')}</span>
                          </>
                        ) : (
                          <>
                            <Send className="w-5 h-5" />
                            <span>{tr3('إرسال الرسالة الآن', 'Mesajı Şimdi Gönder', 'Send Message Now')}</span>
                          </>
                        )}
                      </button>
                    </form>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
                  <span className="inline-flex items-center gap-1.5">
                    <i className="fas fa-lock text-emerald-600"></i>
                    <span>{tr3('جميع البيانات مشفرة وآمنة وفق معايير الخصوصية', 'Tüm veriler gizlilik standartlarına göre şifrelenir', 'All data is encrypted and secure per privacy standards')}</span>
                  </span>
                </div>
            </div>
        </div>
    </div>
  );
};

export default React.memo(Contact);

