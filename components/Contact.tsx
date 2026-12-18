import React, { useState, useEffect, useRef } from 'react';
import { Lang, User } from '../types';
import { CONTACT_INFO } from '../constants';
import { checkRateLimit, CONTACT_RATE_LIMIT_CONFIG } from '../utils/rateLimiter';
import { CheckCircle2, AlertCircle, Paperclip, X, FileText, Image as ImageIcon, UserCheck } from 'lucide-react';
import { triggerNewContactAlert } from '../utils/adminAlerts';
import { uploadToCloudinary } from '../utils/cloudinary';
import { auth } from '../firebase';
import { tr } from '../translations';
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENT_MB,
  ALLOWED_ATTACHMENT_ACCEPT,
  validateClientAttachmentFile,
} from '../utils/uploadAndCheckoutValidation';
import { compressImageToWebP } from '../utils/imageCompressor';
import { AnimatedSendPlaneIcon, AnimatedOrbitalLoader } from './ui/MicroIcons';

interface ContactProps {
  lang: Lang;
  currentUser?: User | null;
}

interface PendingAttachment {
  id: string;
  name: string;
  type: string;
  size: number;
  previewUrl?: string;
  dataUrl?: string;
  uploadedUrl?: string;
}

const MAX_ATTACHMENTS = 3;
const MAX_FILE_SIZE_BYTES = MAX_ATTACHMENT_BYTES; // 8 MB unified with server

const readSavedUser = (): User | null => {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('alaa_logged_in_user') || sessionStorage.getItem('alaa_logged_in_user');
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return null;
};

const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const Contact: React.FC<ContactProps> = ({ lang, currentUser }) => {
  const tr3 = (ar: string, trVal: string, en: string) => tr(ar, trVal, en, lang);
  const resolvedUser = currentUser || readSavedUser();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState(() => {
    const userDefaults = {
      name: resolvedUser?.name || '',
      email: resolvedUser?.email || '',
      phone: resolvedUser?.phone || '',
      subject: '',
      message: '',
    };
    if (typeof window === 'undefined') return userDefaults;
    try {
      const saved = localStorage.getItem('alaa_contact_draft_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          name: parsed.name || userDefaults.name,
          email: parsed.email || userDefaults.email,
          phone: parsed.phone || userDefaults.phone,
          subject: parsed.subject || '',
          message: parsed.message || '',
        };
      }
    } catch (_) {}
    return userDefaults;
  });

  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isDraftSaved, setIsDraftSaved] = useState(false);

  // Automatically detect and prefill customer profile data whenever user logs in or updates profile
  useEffect(() => {
    if (!currentUser) return;
    setFormData((prev) => ({
      ...prev,
      name: prev.name.trim() ? prev.name : (currentUser.name || ''),
      email: prev.email.trim() ? prev.email : (currentUser.email || ''),
      phone: prev.phone.trim() ? prev.phone : (currentUser.phone || ''),
    }));
  }, [currentUser?.id, currentUser?.name, currentUser?.email, currentUser?.phone]);

  // Auto-save draft to localStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem('alaa_contact_draft_v1', JSON.stringify(formData));
      if (formData.message || formData.subject) {
        setIsDraftSaved(true);
        const timer = setTimeout(() => setIsDraftSaved(false), 2500);
        return () => clearTimeout(timer);
      }
    } catch (_) {}
  }, [formData]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const handleFileSelection = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (files.length === 0) return;

    setAttachmentError(null);
    const remainingSlots = MAX_ATTACHMENTS - attachments.length;
    if (remainingSlots <= 0) {
      setAttachmentError(
        tr3(
          `يمكنك إرفاق حتى ${MAX_ATTACHMENTS} ملفات كحد أقصى في الرسالة الواحدة.`,
          `Tek mesajda en fazla ${MAX_ATTACHMENTS} dosya ekleyebilirsiniz.`,
          `You can attach up to ${MAX_ATTACHMENTS} files per message.`
        )
      );
      return;
    }

    const pickedFiles = files.slice(0, remainingSlots);
    const added: PendingAttachment[] = [];

    for (const file of pickedFiles) {
      const check = validateClientAttachmentFile(file, { maxBytes: MAX_FILE_SIZE_BYTES });
      if (!check.valid) {
        setAttachmentError(
          tr3(
            check.errorAr || `الملف "${file.name}" غير مدعوم أو يتجاوز الحد المسموح (${MAX_ATTACHMENT_MB}MB).`,
            check.errorTr || `"${file.name}" dosyası desteklenmiyor veya ${MAX_ATTACHMENT_MB} MB sınırını aşıyor.`,
            check.errorEn || `File "${file.name}" is unsupported or exceeds the ${MAX_ATTACHMENT_MB} MB limit.`
          )
        );
        continue;
      }

      let preparedFile = file;
      if (file.type.startsWith('image/') && file.type !== 'image/svg+xml') {
        preparedFile = await compressImageToWebP(file, {
          maxWidth: 1600,
          maxHeight: 1600,
          quality: 0.80,
          outputFormat: 'image/webp',
        });
      }

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('read_failed'));
        reader.readAsDataURL(preparedFile);
      }).catch(() => '');

      if (!dataUrl) continue;

      const isRasterImage = preparedFile.type.startsWith('image/') && preparedFile.type !== 'image/svg+xml';
      added.push({
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: preparedFile.name,
        type: preparedFile.type || 'application/octet-stream',
        size: preparedFile.size,
        previewUrl: isRasterImage ? dataUrl : undefined,
        dataUrl,
      });
    }

    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added]);
    }
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== id));
    setAttachmentError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.message.trim()) {
      setSubmitStatus({
        type: 'error',
        message: tr3('يرجى ملء الاسم والرسالة على الأقل.', 'Lütfen en azından adınızı ve mesajınızı giriniz.', 'Please fill in at least your name and message.')
      });
      return;
    }

    if (!privacyConsent) {
      setSubmitStatus({
        type: 'error',
        message: tr3(
          'يرجى الموافقة على سياسة الخصوصية وحماية البيانات قبل إرسال الرسالة.',
          'Mesajı göndermeden önce lütfen gizlilik ve KVKK politikasını onaylayın.',
          'Please agree to the privacy policy before sending your message.'
        )
      });
      return;
    }



    // Client-side rate limit check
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
      // Upload attached images/files cleanly (via Cloudinary if logged in, or pass validated dataUrl to /api/contact-submit)
      const preparedAttachments: Array<{
        name: string;
        type: string;
        size: number;
        url?: string;
        dataUrl?: string;
      }> = [];

      for (const att of attachments) {
        let uploadedUrl = att.uploadedUrl;
        if (!uploadedUrl && auth.currentUser && att.dataUrl) {
          try {
            uploadedUrl = await uploadToCloudinary(att.dataUrl, {
              folder: 'contact_attachments',
              filename: att.name,
              tags: ['alaa_reklam', 'contact_form'],
            });
          } catch (_) {
            // Fallback to server-side upload in /api/contact-submit
          }
        }
        preparedAttachments.push({
          name: att.name,
          type: att.type,
          size: att.size,
          url: uploadedUrl,
          dataUrl: uploadedUrl ? undefined : att.dataUrl,
        });
      }

      const payload = {
        ...formData,
        privacyConsent,
        attachments: preparedAttachments,
      };

      const requestHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (auth.currentUser) {
        try {
          const idToken = await auth.currentUser.getIdToken();
          if (idToken) {
            requestHeaders.Authorization = `Bearer ${idToken}`;
          }
        } catch (_) {}
      }

      const res = await fetch('/api/contact-submit', {
        method: 'POST',
        headers: requestHeaders,
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (res.ok && data.success) {
        const attachmentSummary = preparedAttachments.length > 0
          ? ` | 📎 مرفقات: ${preparedAttachments.map((a) => a.name).join(', ')}`
          : '';
        triggerNewContactAlert({
          ...formData,
          message: `${formData.message}${attachmentSummary}`,
        }).catch((err) => console.warn('Contact admin alert error:', err));

        setSubmitStatus({
          type: 'success',
          message: tr3(
            'تم إرسال رسالتك بنجاح! سيتواصل معك فريقنا في أقرب وقت.',
            'Mesajınız başarıyla gönderildi! Ekibimiz en kısa sürede sizinle iletişime geçecektir.',
            'Your message has been sent successfully! Our team will contact you shortly.'
          )
        });

        // Keep recognized customer info pre-filled, clear only subject, message & attachments
        setFormData({
          name: resolvedUser?.name || '',
          email: resolvedUser?.email || '',
          phone: resolvedUser?.phone || '',
          subject: '',
          message: '',
        });
        setAttachments([]);
        setAttachmentError(null);
        setPrivacyConsent(false);
        try {
          localStorage.removeItem('alaa_contact_draft_v1');
        } catch (_) {}
      } else {
        setSubmitStatus({
          type: 'error',
          message: data.error || tr3('فشل إرسال الرسالة. يرجى المحاولة لاحقاً.', 'Mesaj gönderilemedi. Lütfen daha sonra tekrar deneyin.', 'Failed to send message. Please try again later.')
        });
      }
    } catch (_) {
      setSubmitStatus({
        type: 'error',
        message: tr3('حدث خطأ في الاتصال بالشبكة.', 'Ağ bağlantısı hatası oluştu.', 'A network connection error occurred.')
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasAutoRecognizedAccount = Boolean(resolvedUser && (resolvedUser.name || resolvedUser.email || resolvedUser.phone));

  return (
    <div className="w-full max-w-[1680px] mx-auto px-3 sm:px-5 lg:px-8 py-10 md:py-12 animate-fade-in">
      <div className="grid lg:grid-cols-2 gap-10 lg:gap-12">
        {/* Contact Info */}
        <div className="space-y-8">
          <div>
            <h1 className="text-2xl md:text-3xl font-extrabold text-slate-800 mb-3">
              {tr3('تواصل معنا', 'İletişime Geçin', 'Contact Us')}
            </h1>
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
                <h2 className="font-bold text-slate-800 text-base">{tr3('المحادثة المباشرة والدعم الفني', 'Canlı Destek & İletişim', 'Live Support & Chat')}</h2>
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
                <h2 className="font-bold text-slate-800 text-base">{tr3('واتساب المباشر', 'Müşteri WhatsApp', 'Direct WhatsApp')}</h2>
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
                <h2 className="font-bold text-slate-800 text-base">{tr3('موقعنا', 'Konum', 'Our Location')}</h2>
                <p className="text-slate-500 text-xs mb-1">{tr3('تفضل بزيارتنا في مقر الشركة', 'Ofisimizi ziyaret edin', 'Visit our main office')}</p>
                <p className="text-slate-700 text-xs font-medium leading-relaxed">{CONTACT_INFO.address}</p>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl shadow-xs border border-slate-200/80 flex items-start gap-4 transition hover:shadow-md hover:border-amber-200">
              <div className="w-12 h-12 bg-amber-50 text-amber-600 rounded-xl flex items-center justify-center text-2xl shrink-0">
                <i className="fab fa-instagram"></i>
              </div>
              <div>
                <h2 className="font-bold text-slate-800 text-base">Instagram</h2>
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

        {/* Direct Contact & Inquiry Form */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-lg border border-slate-200/80 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
              <h2 className="text-xl md:text-2xl font-extrabold text-slate-800 flex items-center gap-2">
                <span>{tr3('أرسل لنا رسالة مباشرة', 'Bize Doğrudan Mesaj Gönderin', 'Send Us a Direct Message')}</span>
              </h2>
              {isDraftSaved && (
                <span className="text-[11px] bg-emerald-50 text-emerald-700 font-bold px-2.5 py-1 rounded-full border border-emerald-200 inline-flex items-center gap-1 animate-fade-in">
                  <i className="fas fa-cloud text-emerald-600"></i>
                  <span>{tr3('تم حفظ المسودة تلقائياً', 'Taslak Kaydedildi', 'Draft Saved')}</span>
                </span>
              )}
            </div>

            <p className="text-sm text-slate-500 mb-5">
              {tr3(
                'يرجى كتابة تفاصيل طلبك أو استفسارك وسيتواصل معك فريق المبيعات في أسرع وقت.',
                'Lütfen talebinizi veya sorunuzu yazın, satış ekibimiz en kısa sürede sizinle iletişime geçecektir.',
                'Share your request or question and our sales team will get back to you promptly.'
              )}
            </p>

            {/* Auto-Recognized Logged-in Customer Banner */}
            {hasAutoRecognizedAccount && (
              <div className="mb-5 px-3.5 py-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200/80 flex items-center gap-2.5 text-xs text-emerald-800 font-semibold">
                <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  {tr3(
                    `مرحباً ${resolvedUser?.name || ''} — تم التعرف على بيانات حسابك وتعبئتها تلقائياً.`,
                    `Hoş geldiniz ${resolvedUser?.name || ''} — hesap bilgileriniz otomatik olarak dolduruldu.`,
                    `Welcome back ${resolvedUser?.name || ''} — your account details were filled in automatically.`
                  )}
                </span>
              </div>
            )}

            {submitStatus && (
              <div
                className={`p-4 rounded-xl mb-5 flex items-start gap-3 text-sm font-medium ${
                  submitStatus.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border border-rose-200'
                }`}
              >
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
                    placeholder={tr3('الاسم الثلاثي أو اسم الشركة', 'Adınız veya Firma Adı', 'Full name or company')}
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
                  placeholder={tr3('اكتب تفاصيل طلبك، المقاسات، الكمية، أو استفسارك هنا...', 'Talebinizin detaylarını, ölçü ve adedini buraya yazabilirsiniz...', 'Write your inquiry, dimensions, quantity, or order details here...')}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-orange-500 focus:border-transparent transition resize-y"
                ></textarea>

                {/* File & Image Attachment Control right under Message Box */}
                <div className="mt-2.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept={ALLOWED_ATTACHMENT_ACCEPT}
                    onChange={handleFileSelection}
                    className="hidden"
                    id="contact-file-upload"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="contact-file-upload"
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-orange-50 border border-dashed border-slate-300 hover:border-orange-400 text-xs font-bold text-slate-700 hover:text-orange-700 transition cursor-pointer"
                    >
                      <Paperclip className="w-3.5 h-3.5 text-orange-600" />
                      <span>
                        {tr3(
                          'إرفاق صورة أو ملف تصميم (اختياري)',
                          'Görsel veya Tasarım Dosyası Ekle (İsteğe Bağlı)',
                          'Attach Image or Design File (Optional)'
                        )}
                      </span>
                    </label>
                    <span className="text-[11px] text-slate-400 font-medium">
                      {tr3(
                        `AI, CDR, PDF, SVG, JPG, PNG, WebP · حتى ${MAX_ATTACHMENTS} ملفات (${MAX_ATTACHMENT_MB}MB)`,
                        `AI, CDR, PDF, SVG, JPG, PNG, WebP · En fazla ${MAX_ATTACHMENTS} dosya (${MAX_ATTACHMENT_MB}MB)`,
                        `AI, CDR, PDF, SVG, JPG, PNG, WebP · Up to ${MAX_ATTACHMENTS} files (${MAX_ATTACHMENT_MB}MB)`
                      )}
                    </span>
                  </div>

                  {attachmentError && (
                    <p className="mt-2 text-xs font-semibold text-rose-600 flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{attachmentError}</span>
                    </p>
                  )}

                  {attachments.length > 0 && (
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {attachments.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50 border border-slate-200/90"
                        >
                          {att.previewUrl ? (
                            <img
                              src={att.previewUrl}
                              alt={att.name}
                              className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                             loading="lazy" decoding="async" width={40} height={40}/>
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-orange-50 text-orange-600 border border-orange-200/70 flex items-center justify-center shrink-0">
                              {att.type.startsWith('image/') ? (
                                <ImageIcon className="w-4 h-4" />
                              ) : (
                                <FileText className="w-4 h-4" />
                              )}
                            </div>
                          )}
                          <div className="min-w-0 flex-1 text-start">
                            <p className="text-xs font-bold text-slate-800 truncate">{att.name}</p>
                            <p className="text-[10px] text-slate-400 font-mono">{formatFileSize(att.size)}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeAttachment(att.id)}
                            aria-label={tr3('إزالة الملف', 'Dosyayı kaldır', 'Remove file')}
                            className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>



              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={privacyConsent}
                  onChange={(e) => setPrivacyConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-orange-600 cursor-pointer shrink-0"
                />
                <span className="leading-relaxed">
                  {tr3(
                    'أوافق على معالجة بياناتي والمرفقات المرسلة وفق سياسة الخصوصية وحماية البيانات للرد على طلبي.',
                    'Talebinizin yanıtlanması için verilerimin ve eklerimin Gizlilik ve KVKK politikasına uygun olarak işlenmesini onaylıyorum.',
                    'I agree to the processing of my data and attachments under the Privacy Policy to respond to my inquiry.'
                  )}
                </span>
              </label>

              <button
                type="submit"
                disabled={isSubmitting || !privacyConsent}
                className="group w-full py-3 px-6 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl shadow-md shadow-orange-600/20 transition flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer active:scale-[0.99]"
              >
                {isSubmitting ? (
                  <>
                    <AnimatedOrbitalLoader size={20} />
                    <span>{tr3('جارٍ الإرسال...', 'Gönderiliyor...', 'Sending...')}</span>
                  </>
                ) : (
                  <>
                    <AnimatedSendPlaneIcon sent={submitStatus?.type === 'success'} size={19} />
                    <span>{tr3('إرسال الرسالة الآن', 'Mesajı Şimdi Gönder', 'Send Message Now')}</span>
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <i className="fas fa-lock text-emerald-600"></i>
              <span>{tr3('جميع البيانات والمرفقات مشفرة وآمنة وفق معايير الخصوصية', 'Tüm veriler ve dosyalar gizlilik standartlarına göre korunur', 'All details and files are encrypted per privacy standards')}</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default React.memo(Contact);
