import React, { useState, useEffect } from 'react';
import { Lang, User, SiteConfig } from '../types';
import { CONTACT_INFO } from '../constants';
import { signInWithGoogleAuth, getSiteConfigFromFirestore } from '../firebaseService';
import { DEFAULT_LEGAL_DOCS } from '../LegalConfig';
import { getCompanyProfile } from '../utils/companyProfile';

type LegalTabKey = 'privacy' | 'terms' | 'cookies' | 'sales' | 'pre' | 'return' | 'kvkk' | 'delivery' | 'payment';

interface LegalPagesProps {
  lang: Lang;
  setPage: (p: string) => void;
  initialTab?: LegalTabKey;
  currentUser?: User | null;
  siteConfig?: SiteConfig;
}

export const LegalPages: React.FC<LegalPagesProps> = ({
  lang,
  setPage,
  initialTab = 'privacy',
  currentUser,
  siteConfig: propSiteConfig
}) => {
  const [activeTab, setActiveTab] = useState<LegalTabKey>(initialTab);
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(propSiteConfig || null);
  const company = getCompanyProfile(siteConfig);

  useEffect(() => {
    if (!propSiteConfig) {
      getSiteConfigFromFirestore()
        .then(cfg => setSiteConfig({ ...cfg, legalDocs: { ...DEFAULT_LEGAL_DOCS, ...(cfg?.legalDocs || {}) } }))
        .catch(() => {});
    } else {
      setSiteConfig({ ...propSiteConfig, legalDocs: { ...DEFAULT_LEGAL_DOCS, ...(propSiteConfig?.legalDocs || {}) } });
    }
  }, [propSiteConfig]);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    const scrollToTop = () => {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };
    scrollToTop();
  }, [activeTab, initialTab]);

  const isAr = lang === 'ar';

  const docs = [
    { key: 'privacy' as const, path: '/legal/privacy', labelAr: 'سياسة الخصوصية', labelTr: 'Gizlilik Politikası', icon: 'fas fa-user-shield' },
    { key: 'terms' as const, path: '/legal/terms', labelAr: 'شروط الاستخدام', labelTr: 'Kullanım Koşulları', icon: 'fas fa-scale-balanced' },
    { key: 'cookies' as const, path: '/legal/cookies', labelAr: 'سياسة الكوكيز', labelTr: 'Çerez Politikası', icon: 'fas fa-cookie-bite' },
    { key: 'sales' as const, path: '/legal/sales', labelAr: 'عقد البيع عن بعد', labelTr: 'Mesafeli Satış Sözleşmesi', icon: 'fas fa-file-contract' },
    { key: 'pre' as const, path: '/legal/pre', labelAr: 'المعلومات الأولية', labelTr: 'Ön Bilgilendirme Formu', icon: 'fas fa-info-circle' },
    { key: 'return' as const, path: '/legal/return', labelAr: 'الإرجاع والضمان', labelTr: 'İade ve İptal Şartları', icon: 'fas fa-undo-alt' },
    { key: 'kvkk' as const, path: '/legal/kvkk', labelAr: 'حماية البيانات (KVKK)', labelTr: 'KVKK Aydınlatma', icon: 'fas fa-shield-alt' },
    { key: 'delivery' as const, path: '/legal/delivery', labelAr: 'الشحن والتسليم', labelTr: 'Teslimat ve Kargo', icon: 'fas fa-truck' },
    { key: 'payment' as const, path: '/legal/payment', labelAr: 'سياسة الدفع والفوترة', labelTr: 'Ödeme ve Fatura Politikası', icon: 'fas fa-credit-card' },
  ];

  const currentDoc = docs.find(d => d.key === activeTab) || docs[0];

  const handleTabSelect = (key: LegalTabKey) => {
    setActiveTab(key);
    try {
      window.history.replaceState(null, '', `/${lang}/legal/${key}`);
    } catch (_) {}
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  };

  return (
    <div className="min-h-screen bg-slate-50/70 pt-24 pb-20 px-4 md:px-8 text-start font-sans">
      <div className="max-w-4xl mx-auto space-y-6">

        {/* Clean Minimalist Header Bar */}
        <div className="flex items-center justify-between gap-4 pb-2 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <i className="fas fa-file-contract text-orange-600 text-lg"></i>
            <span className="text-lg md:text-xl font-extrabold text-slate-900 tracking-tight">
              {isAr ? 'الوثائق والبنود القانونية' : 'Yasal Belgeler ve Sözleşmeler'}
            </span>
          </div>

          <span className="inline-flex items-center gap-1.5 bg-orange-50 text-slate-900 border border-orange-200/80 px-3 py-1 rounded-full text-[11px] font-extrabold shadow-2xs">
            <i className="fas fa-certificate text-orange-600 text-xs"></i>
            <span>{isAr ? 'وثيقة رسمية معتمدة' : 'Resmi Yasal Belge'}</span>
          </span>
        </div>

        {/* Accessible Legal Document Navigation Tabs */}
        <nav aria-label={isAr ? 'قائمة الوثائق القانونية' : 'Yasal Belgeler Menüsü'} className="flex flex-wrap gap-2">
          {docs.map((doc) => {
            const isSelected = activeTab === doc.key;
            return (
              <button
                key={doc.key}
                type="button"
                onClick={() => handleTabSelect(doc.key)}
                aria-current={isSelected ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer border ${
                  isSelected
                    ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-orange-300 hover:text-orange-700'
                }`}
              >
                <i className={`${doc.icon} text-[11px]`} aria-hidden="true"></i>
                <span>{isAr ? doc.labelAr : doc.labelTr}</span>
              </button>
            );
          })}
        </nav>

        {/* Isolated Formal Document Card View */}
        <div className="bg-white rounded-3xl p-6 md:p-10 border border-slate-200/90 shadow-md space-y-8 text-slate-800 leading-relaxed text-xs md:text-sm select-text">

          {/* Document Header */}
          <div className="border-b border-slate-200 pb-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-orange-50 text-orange-600 border border-orange-200 rounded-2xl flex items-center justify-center text-xl shrink-0 shadow-2xs">
                <i className={currentDoc.icon}></i>
              </div>
              <div>
                <h1 className="text-lg md:text-xl font-extrabold text-slate-900">
                  {isAr ? currentDoc.labelAr : currentDoc.labelTr}
                </h1>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  {isAr ? 'شركة علاء ريكلام للطباعة والإعلان' : 'ALAA REKLAM MATBAA SANAYİ VE TİCARET'}
                </p>
              </div>
            </div>
          </div>

          {/* 1. PRIVACY POLICY */}
          {activeTab === 'privacy' && (
            <div className="space-y-6 text-start">
              {isAr ? (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">1. البيانات التي نقوم بجمعها:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      نقوم بجمع البيانات الضرورية لإتمام طلبات الطباعة والدعاية فقط، وتشمل: الاسم الكامل، رقم الهاتف والواتساب، بريد التواصل الإلكتروني، عنوان التسليم، ملفات التصميم المرفوعة، وتفاصيل الفاتورة الضريبية.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">2. كيفية استخدام البيانات:</h2>
                    <ul className="list-disc ps-5 text-xs space-y-1.5 leading-relaxed text-slate-700">
                      <li>تجهيز وإعداد التصاميم وتصنيع المطبوعات المطلوبة.</li>
                      <li>إرسال الإشعارات وتحديثات حالة الطلب عبر البريد الإلكتروني أو الواتساب (مع إمكانية إلغاء الاشتراك من رسائل البريد في أي وقت عبر رابط «إلغاء الاشتراك» أسفل كل رسالة).</li>
                      <li>تنسيق عملية الشحن والتسليم مع شركات الشحن التركية المعتمدة (Yurtiçi Kargo, MNG, Sürat, PTT).</li>
                      <li>إصدار الفواتير الرسمية بما يتوافق مع القوانين والأنظمة المالية في جمهورية تركيا.</li>
                    </ul>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">3. مزودو الخدمات والأطراف الثالثة (Third-Party Tools):</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      لتشغيل المتجر بشكل آمن وسريع، نستعين بالخدمات التقنية الموثوقة التالية وفق اتفاقيات حماية البيانات الخاصة بكل منها:
                    </p>
                    <ul className="list-disc ps-5 text-xs space-y-1.5 leading-relaxed text-slate-700">
                      <li><strong>Google Firebase (Auth, Firestore, Storage, Cloud Messaging):</strong> لتسجيل الدخول الآمن، وحفظ حسابات العملاء والطلبات والإشعارات.</li>
                      <li><strong>بوابات الدفع الإلكتروني (Stripe / PayTR / التحويل البنكي EFT):</strong> لمعالجة المدفوعات بشكل مشفّر (لا نقوم بتخزين أرقام بطاقاتك البنكية على خوادمنا).</li>
                      <li><strong>Google Maps Platform:</strong> لتحديد عناوين التوصيل وحساب مسافة وتكلفة الشحن بدقة.</li>
                      <li><strong>Cloudinary:</strong> لاستضافة وضغط صور المنتجات وملفات التصميم المرفوعة بأمان.</li>
                      <li><strong>Resend:</strong> لإرسال فواتير الطلبات وتحديثات الشحن ورسائل الدعم عبر البريد الإلكتروني.</li>
                      <li><strong>Google Gemini AI &amp; Vapi Voice:</strong> لتشغيل المساعد الذكي والبحث الذكي عند استخدامك لهما اختيارياً.</li>
                      <li><strong>أدوات التحليلات والتسويق (Analytics / Meta Pixel):</strong> لا يتم تفعيلها إطلاقاً إلا بعد موافقتك الصريحة من خلال شريط إعدادات الكوكيز.</li>
                    </ul>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">4. أمان وحفظ البيانات:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      تُخزن جميع البيانات على خوادم محمية ومُشفرة بأحدث بروتوكولات الأمان HTTPS/TLS. لا نقوم إطلاقاً ببيع أو تأجير بيانات العملاء لأي جهة تسويقية أو تجارية خارجية.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">5. حقوق المستخدم وحذف الحساب والبيانات:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      يحق لكل عميل الاطلاع على بياناته أو تعديلها أو حذف حسابه وبياناته نهائياً مباشرة من داخل صفحة «حسابي ← حذف الحساب نهائياً»، أو بالتواصل مع فريق الدعم على البريد: <strong>{company.email}</strong> أو الهاتف/الواتساب: <strong>{company.phone}</strong>.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">1. Toplanan Kişisel Veriler:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Baskı ve reklam siparişlerinizin eksiksiz işlenmesi amacıyla yalnızca gerekli veriler toplanır: Ad, Soyad, Telefon/WhatsApp, E-posta, Teslimat Adresi, yüklenen tasarım dosyaları ve fatura bilgileri.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">2. Verilerin Kullanım Amaçları:</h2>
                    <ul className="list-disc ps-5 text-xs space-y-1.5 leading-relaxed text-slate-700">
                      <li>Tasarım ön izleme, üretim ve matbaa baskı süreçlerinin yürütülmesi.</li>
                      <li>Sipariş ve kargo bilgilendirmelerinin e-posta veya WhatsApp üzerinden iletilmesi (e-posta altındaki abonelikten çıkma bağlantısıyla dilediğiniz an bildirim tercihlerinizi yönetebilirsiniz).</li>
                      <li>Anlaşmalı kargo firmaları (Yurtiçi Kargo, MNG, Sürat, PTT) ile teslimat koordinasyonu ve resmi faturalandırma.</li>
                    </ul>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">3. Kullanılan Üçüncü Taraf Hizmet Sağlayıcıları:</h2>
                    <ul className="list-disc ps-5 text-xs space-y-1.5 leading-relaxed text-slate-700">
                      <li><strong>Google Firebase (Auth, Firestore, Storage, FCM):</strong> Güvenli hesap yönetimi, sipariş kayıtları ve bildirim altyapısı.</li>
                      <li><strong>Ödeme Kuruluşları (Stripe / PayTR / Banka Havalesi):</strong> Güvenli ödeme tahsilatı (kart bilgileriniz sunucularımızda saklanmaz).</li>
                      <li><strong>Google Maps Platform:</strong> Teslimat adresi doğrulama ve kargo mesafesi hesaplama.</li>
                      <li><strong>Cloudinary:</strong> Ürün görselleri ve müşteri tasarım dosyalarının güvenli barındırılması.</li>
                      <li><strong>Resend:</strong> Sipariş, fatura ve destek e-postalarının gönderimi.</li>
                      <li><strong>Google Gemini AI &amp; Vapi:</strong> İsteğe bağlı akıllı arama ve yapay zeka destek asistanı.</li>
                      <li><strong>Analitik ve Pazarlama Araçları (Meta Pixel / Analitik):</strong> Yalnızca çerez bannerı üzerinden açık onay vermeniz halinde etkinleştirilir.</li>
                    </ul>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">4. Veri Güvenliği, Hesap Silme ve Haklarınız:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Verileriniz HTTPS/TLS şifrelemesiyle korunur ve üçüncü taraflara satılmaz. Hesabınızı ve kayıtlı verilerinizi doğrudan «Hesabım &rarr; Hesabı Kalıcı Olarak Sil» bölümünden silebilir veya <strong>{company.email}</strong> / <strong>{company.phone}</strong> üzerinden bizimle iletişime geçebilirsiniz.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 2. TERMS OF USE */}
          {activeTab === 'terms' && (
            <div className="space-y-6 text-start">
              {isAr ? (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">1. حقوق الملكية الفكرية والتصاميم:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      جميع الشعارات، النماذج، والتصاميم المعروضة على الموقع هي ملك حصري لشركة علاء ريكلام أو لعملائها. يمنع منعاً باتاً استنساخ أو إعادة استخدام المواد البصرية دون إذن كتابي مسبق.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">2. مسؤولية المحتوى المرفوع للطباعة:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      يتحمل العميل المسؤولية القانونية والأخلاقية الكاملة عن الشعارات، الصور، والملفات التي يرفعها للطباعة. يجب ألا تنتهك المواد المرفوعة حقوق الملكية الفكرية للآخرين أو القوانين العامة.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">3. اعتماد التصميم وبدء التنفيذ:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      عند إرسال نموذج المعاينة النهائي أو اعتماد البروفا عبر الواتساب، يُعتبر الطلب نهائياً ويُحال فوراً إلى قسم خطوط الإنتاج والطباعة، ولا يمكن إجراء تعديلات بعد مرحلة الاعتماد.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">4. تعليق الحسابات والمخالفات:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      تحتفظ المنصة بحق حظر أو إلغاء أي حساب يُساء استخدامه أو يقدم معلومات وهمية أو يتعمد إلحاق الضرر بالخدمة.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">1. Fikri Mülkiyet Hakları:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Sitede yer alan tüm marka unsurları, özgün şablonlar ve görseller {company.legalName} mülkiyetindedir; yazılı izin olmaksızın kopyalanamaz veya ticari amaçla çoğaltılamaz.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">2. Yüklenen Baskı Dosyalarının Sorumluluğu:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Müşterilerimiz baskı için yükledikleri logo, grafik, metin ve görsellerin telif haklarından ve yasal uygunluğundan tamamen kendileri sorumludur.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">3. Tasarım Onayı ve Üretim Süreci:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Baskı öncesi prova/ön izleme müşteri tarafından onaylandıktan sonra sipariş derhal üretim hattına alınır ve bu aşamadan sonra metin veya tasarım değişikliği yapılamaz.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">4. Hesap Güvenliği ve Kötüye Kullanım:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Yanıltıcı bilgi veren, sistemi suistimal eden veya diğer kullanıcıların haklarını ihlal eden hesapların erişimi askıya alınabilir veya sonlandırılabilir.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 2B. COOKIE POLICY */}
          {activeTab === 'cookies' && (
            <div className="space-y-6 text-start">
              {isAr ? (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">1. ما هي ملفات تعريف الارتباط (Cookies)؟</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      ملفات تعريف الارتباط وتقنيات التخزين المحلي في المتصفح هي ملفات نصية صغيرة تُحفظ على جهازك لضمان عمل المتجر بأمان، وتذكّر سلة المشتريات، واللغة والعملة المفضلة، وتحسين سرعة وجودة التصفح.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">2. أنواع الكوكيز التي نستخدمها:</h2>
                    <ul className="list-disc ps-5 text-xs space-y-2 leading-relaxed text-slate-700">
                      <li><strong>ملفات ضرورية (Essential — نشطة دائماً):</strong> أساسية لتسجيل الدخول، حماية الجلسات، حفظ سلة المشتريات، وإتمام عملية الدفع بأمان.</li>
                      <li><strong>ملفات التخصيص (Personalization — اختيارية):</strong> تحفظ اختيارك للغة (العربية/التركية/الإنجليزية)، والعملة، ونمط التصميم المفضّل.</li>
                      <li><strong>ملفات التحليلات (Analytics — بموافقتك فقط):</strong> تساعدنا على فهم الصفحات الأكثر زيارة وأداء الموقع لتطوير الخدمة دون بيع بياناتك.</li>
                      <li><strong>ملفات التسويق (Marketing — بموافقتك فقط):</strong> مثل Meta Pixel لقياس فاعلية الحملات الإعلانية، ولا تعمل أبداً إذا اخترت «رفض غير الضروري».</li>
                    </ul>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">3. كيفية التحكم في تفضيلات الكوكيز وسحب الموافقة:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      يمكنك تعديل اختياراتك أو سحب موافقتك في أي لحظة عبر زر «إعدادات الخصوصية» أسفل الموقع أو مباشرة من الزر التالي، كما يمكنك مسح الكوكيز من إعدادات متصفحك.
                    </p>
                    <button
                      type="button"
                      onClick={() => window.dispatchEvent(new Event('alaa-open-cookie-settings'))}
                      className="mt-2 inline-flex items-center gap-2 bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl transition cursor-pointer"
                    >
                      <i className="fas fa-sliders-h"></i>
                      <span>فتح مركز إعدادات الكوكيز الآن</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">1. Çerez (Cookie) Nedir?</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Çerezler ve tarayıcı yerel depolama kayıtları; alışveriş sepetinizi korumak, oturum güvenliğini sağlamak ve dil/para birimi tercihlerinizi hatırlamak için cihazınızda saklanan küçük dosyalardır.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">2. Kullandığımız Çerez Kategorileri:</h2>
                    <ul className="list-disc ps-5 text-xs space-y-2 leading-relaxed text-slate-700">
                      <li><strong>Zorunlu Çerezler (Essential):</strong> Giriş güvenliği, sepet yönetimi ve ödeme adımlarının çalışması için her zaman aktiftir.</li>
                      <li><strong>Kişiselleştirme Çerezleri (İsteğe Bağlı):</strong> Dil, para birimi ve görünüm tercihlerinizi hatırlar.</li>
                      <li><strong>Analitik Çerezler (Açık Onay ile):</strong> Site performansını ve kullanıcı deneyimini iyileştirmek için toplu istatistik ölçer.</li>
                      <li><strong>Pazarlama Çerezleri (Açık Onay ile):</strong> Kampanya performansını ölçmek (örn. Meta Pixel) için yalnızca onay vermeniz halinde çalışır.</li>
                    </ul>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">3. Çerez Tercihlerini Yönetme ve Geri Alma:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Tercihlerinizi dilediğiniz zaman sayfa altındaki «Gizlilik Ayarları» bağlantısından veya aşağıdaki butondan değiştirebilir, tarayıcı ayarlarınızdan çerezleri temizleyebilirsiniz.
                    </p>
                    <button
                      type="button"
                      onClick={() => window.dispatchEvent(new Event('alaa-open-cookie-settings'))}
                      className="mt-2 inline-flex items-center gap-2 bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs px-4 py-2.5 rounded-xl transition cursor-pointer"
                    >
                      <i className="fas fa-sliders-h"></i>
                      <span>Çerez Tercihlerini Şimdi Yönet</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. DISTANCE SALES CONTRACT */}
          {activeTab === 'sales' && (
            <div className="space-y-6 text-start">
              {isAr ? (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">المادة 1 - الأطراف:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      <strong>البائع:</strong> {company.legalName} <br />
                      <strong>العنوان:</strong> {company.addressAr} <br />
                      <strong>الهاتف:</strong> {company.phone} | <strong>البريد الإلكتروني:</strong> {company.email} <br />
                      <strong>المشتري:</strong> الشخص أو الكيان الذي يقوم بطلب الخدمة أو المنتج عبر منصة alaareklam.com.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">المادة 2 - موضوع العقد:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      تحديد حقوق والتزامات الطرفين وفقاً لأحكام القانون التركي رقم 6502 لحماية المستهلك ولائحة العقود عن بعد الصادرة في الجريدة الرسمية رقم 29188، فيما يتعلق ببيع وتسليم المنتجات والخدمات المطلوبة إلكترونياً.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">المادة 3 - استثناء حق التراجع والإلغاء:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      1. يقر العميل ويوافق بموجب هذا العقد على أن المنتجات والخدمات المطلوبة هي منتجات مطبوعة ومصممة خصيصاً بناءً على مواصفاته ورغباته الشخصية. <br />
                      2. استناداً إلى المادة 15 فقرة 1 بند (b) من لائحة العقود عن بعد التركية، يُستثنى المستهلك من حق التراجع والاسترجاع في العقود المتعلقة بالسلع المصنعة بناءً على طلبات المستهلك الخاصة. <br />
                      3. بمجرد قيام العميل بمعاينة التصميم واعتماده وإعطاء أمر الطباعة والإنتاج، لا يمكن إلغاء الطلب أو إرجاعه أو استرداد قيمته المالية.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">المادة 4 - التسليم والشحن:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      تلتزم الشركة بتسليم المطبوعات إلى شركة الشحن المعتمدة في موعد أقصاه 30 يوماً من تاريخ اعتماد التصميم والإنتاج. يتحمل المشتري مسؤولية تقديم عنوان دقيق ورقم هاتف يعمل بشكل صحيح.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">المادة 5 - المحاكم والجهات المختصة:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      في حالة وقوع أي نزاع قانوني ناتج عن هذا العقد، تكون لجان تحكيم المستهلكين ومحاكم المستهلكين في ولاية مرسين بتركيا هي الجهة القضائية المختصة حصراً.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">Madde 1 - Taraflar:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      <strong>SATICI:</strong> {company.legalName} <br />
                      <strong>Adres:</strong> {company.addressTr} <br />
                      <strong>Telefon:</strong> {company.phone} | <strong>E-posta:</strong> {company.email} <br />
                      <strong>ALICI:</strong> Web sitesi üzerinden sipariş veren ve ödeme yapan müşteri.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">Madde 2 - Sözleşmenin Konusu:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      İşbu Sözleşme'nin konusu, Alıcı'nın Satıcı'ya ait internet sitesinden elektronik ortamda siparişini verdiği ürünlerin satışı ve teslimi ile ilgili olarak 6502 sayılı Tüketicinin Korunması Hakkında Kanun ve Mesafeli Sözleşmeler Yönetmeliği hükümleri gereğince tarafların hak ve yükümlülüklerinin saptanmasıdır.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">Madde 3 - Cayma Hakkı İstisnası (Kişiye Özel Üretim):</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      1. Alıcı, satın aldığı ürünlerin kendi talebi doğrultusunda özel olarak tasarlanan ve basılan kişiye özel (custom-made) mallar olduğunu kabul eder. <br />
                      2. Mesafeli Sözleşmeler Yönetmeliği'nin 15/1-b maddesi uyarınca; <em>"Tüketicinin istekleri veya kişisel ihtiyaçları doğrultusunda hazırlanan mallara ilişkin sözleşmelerde CAYMA HAKKI KULLANILAMAZ."</em> <br />
                      3. Bu doğrultuda, tasarımı onaylanan ve baskı süreci başlayan siparişlerde ücret iadesi, iptal veya değişim yapılamaz.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">Madde 4 - Teslimat:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Siparişler, baskı onayından sonra yasal 30 günlük süreyi aşmamak kaydıyla anlaşmalı kargo firmaları aracılığıyla Alıcı'nın belirttiği adrese teslim edilir.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">Madde 5 - Yetkili Mahkeme:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      İşbu Sözleşme'den doğan uyuşmazlıklarda Mersin Tüketici Hakem Heyetleri ve Tüketici Mahkemeleri yetkilidir.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 4. PRE-INFORMATION FORM */}
          {activeTab === 'pre' && (
            <div className="space-y-6 text-start">
              {isAr ? (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">1. معلومات البائع:</h2>
                    <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 font-mono text-xs space-y-1.5 text-slate-800">
                      <p><strong>اسم المنشأة:</strong> {company.legalName}</p>
                      <p><strong>الرقم الضريبي:</strong> {company.taxOffice} / V.No: {company.taxNumber}</p>
                      <p><strong>العنوان:</strong> {isAr ? company.addressAr : company.addressTr}</p>
                      <p><strong>الهاتف والواتساب:</strong> {company.phone}</p>
                      <p><strong>البريد الإلكتروني:</strong> {company.email}</p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">2. مواصفات السلعة والأسعار:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      تشمل المنتجات المطلوبة نوع السلعة، كميتها، أبعادها، خاماتها، السعر الإجمالي، ورسوم التوصيل والشحن الموضحة بالتفصيل في صفحة الدفع قبل تأكيد الطلب.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-xs border-r-2 border-orange-600 pe-3">3. الدفع والتسليم:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      يتم الدفع عبر البطاقات البنكية، التحويل البنكي (EFT/Havale)، أو حوالات وسترن يونيون. يبدأ التجهيز والتصنيع فور تأكيد استلام المبلغ واقتطاعه.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">1. Satıcı Bilgileri:</h2>
                    <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 font-mono text-xs space-y-1.5 text-slate-800">
                      <p><strong>Unvan:</strong> {company.legalName}</p>
                      <p><strong>Vergi Dairesi & No:</strong> {company.taxOffice} / V.No: {company.taxNumber}</p>
                      <p><strong>Adres:</strong> {company.addressTr}</p>
                      <p><strong>Telefon:</strong> {company.phone}</p>
                      <p><strong>E-posta:</strong> {company.email}</p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">2. Ürün ve Fiyat Bilgileri:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Siparişe konu olan ürünün türü, miktarı, ebatları, KDV dahil satış fiyatı, kargo ücreti ve ödeme şekli sepet ve ödeme ekranında açıkça belirtilmektedir.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">3. Ödeme ve Teslimat:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Ödemeler kredi kartı, banka havalesi veya anlaşmalı ödeme kanalları ile yapılır. Ödeme onaylandıktan sonra tasarım ve üretim süreci başlar.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 5. RETURN & WARRANTY */}
          {activeTab === 'return' && (
            <div className="space-y-6 text-start">
              {isAr ? (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">1. مراجعة المعاينة والتصميم:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      يتم تزويد العميل برابط أو صورة معاينة التصميم عبر الواتساب أو الموقع. يُطلب من العميل تدقيق كافة النصوص والأرقام. **بمجرد إعطاء موافقة الطباعة، يتحمل العميل المسؤولية الكاملة عن أي خطأ تم اعتماده.**
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">2. معايير طباعة الأوفست والطباعة الرقمية:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      تختلف درجات الإضاءة في الشاشات (RGB) عن أحبار الطباعة الفعلية (CMYK). تفاوت الألوان بنسبة تصل إلى 10% يُعتبر أمراً طبيعياً في صناعة الطباعة ولا يُعتبر عيباً مصنعياً.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">3. التعويض وإعادة الطباعة:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      عند حدوث عيب تقني مثبت ناتج عن خطأ المطبعة (مثل خطأ القص الميكانيكي أو عيب المادة)، تتكفل الشركة بـ إعادة الطباعة والشحن مجاناً دون أي رسوم إضافية.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">1. Tasarım Onayı ve Sorumluluk:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Müşteriye iletilen tasarım ön izlemesinde yer alan telefon, adres ve imla detaylarının kontrolü Müşteri'ye aittir. Onay verilen işlerdeki yazım hatalarından firmamız sorumlu tutulamaz.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">2. Renk Toleransı (%10 Fark Standardı):</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Ekran çözünürlükleri (RGB) ile matbaa baskı mürekkepleri (CMYK) arasındaki doğa gereği ton farklılıkları oluşabilmektedir. Uluslararası standart gereğince %10 renk tonu toleransı normal kabul edilir.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">3. Üretim Hatalarında Ücretsiz Yenileme:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Matbaa kaynaklı kesim hatası veya ayıplı malzeme durumunda ürünleriniz ücretsiz olarak yeniden basılıp adresinize kargolanır.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 6. KVKK */}
          {activeTab === 'kvkk' && (
            <div className="space-y-6 text-start">
              {isAr ? (
                <div className="space-y-4">
                  <p className="text-xs leading-relaxed text-slate-700">
                    تتعهد شركة <strong>{company.legalName}</strong> بصفتها مسؤول البيانات بحماية خصوصية زوارها وعملائها وفقاً للقانون التركي رقم 6698 (KVKK). البيانات المجمعة (الاسم، الهاتف، البريد، عنوان الشحن، وبيانات الفاتورة) تُعالج فقط لإتمام الشراء، إصدار الفاتورة الضريبية، التواصل مع العميل، وتسليم الشحنة عبر شركات الشحن ومزودي البنية التقنية المعتمدين (Firebase، بوابات الدفع، Cloudinary، Google Maps، Resend). لا يتم بيع أو تأجير البيانات مع أي طرف ثالث.
                  </p>
                  <p className="text-xs leading-relaxed text-slate-700">
                    وفقاً للمادة 11 من قانون KVKK، يحق لك معرفة ما إذا كانت بياناتك تُعالج، وطلب تصحيحها أو حذفها أو إتلافها في أي وقت عبر «حذف الحساب» من داخل حسابك أو عبر البريد <strong>{company.email}</strong>.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-xs leading-relaxed text-slate-700">
                    Veri sorumlusu sıfatıyla <strong>{company.legalName}</strong>, 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) uyarınca Ad, Soyad, Telefon, E-posta, Adres ve Fatura verilerinizi yalnızca siparişin üretimi, teslimatı, yasal faturalandırma ve güvenli teknik altyapı (Firebase, ödeme kuruluşları, Cloudinary, Google Maps, Resend) kapsamında işler; kesinlikle üçüncü kişilere satmaz.
                  </p>
                  <p className="text-xs leading-relaxed text-slate-700">
                    KVKK'nın 11. maddesi kapsamındaki bilgi alma, düzeltme ve silme haklarınızı doğrudan «Hesabım &rarr; Hesabı Sil» üzerinden veya <strong>{company.email}</strong> adresine başvurarak kullanabilirsiniz.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* 7. DELIVERY & SHIPPING */}
          {activeTab === 'delivery' && (
            <div className="space-y-8 text-start">
              {isAr ? (
                <div className="space-y-6">
                  {/* Banner Info */}
                  <div className="bg-orange-50/80 border border-orange-200 p-4 rounded-2xl flex items-start gap-3 text-orange-950">
                    <i className="fas fa-truck-fast text-orange-600 text-lg shrink-0 mt-0.5"></i>
                    <div className="text-xs leading-relaxed">
                      <strong className="font-extrabold block text-slate-900 mb-1">سياسة الشحن والتوصيل المعتمدة لدى شركة علاء ريكلام:</strong>
                      تحدد هذه الوثيقة القواعد الرسمية والتنظيمية لعمليات الشحن، رسوم التوصيل، المدد الزمنية، وإجراءات حماية الطرود وضمان سلامة المطبوعات من خطوط الإنتاج حتى التسليم النهائي.
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">1. التغطية الجغرافية ونطاق التوصيل:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      • <strong>الشحن المحلي (داخل تركيا):</strong> نوفر خدمة التوصيل والشحن لكافة الولايات والبلديات في الجمهورية التركية (81 ولاية) انطلاقاً من مقرنا الرئيسي وخطوط إنتاجنا في ولاية مرسين (Mersin).<br />
                      • <strong>الشحن الدولي (خارج تركيا):</strong> نوفر خدمات الشحن الدولي للمطبوعات التجارية والطلبيات الكبرى الموجهة لدول الخليج العربي، أوروبا، والشرق الأوسط بالتنسيق مع شركات النقل الدولي المعتمدة (DHL, FedEx, PTT International Express).
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">2. الفصل التنظيمي بين مدة التصنيع وزمن النقل:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      • <strong>مدة التجهيز والطباعة (Production Lead Time):</strong> هي المدة المستغرقة داخل المطبعة لإعداد الملفات، طباعتها، تجفيف الأحبار، السلفنة، والقص الميكانيكي. تختلف حسب نوع المنتج (المطبوعات الورقية السريعة: 1-2 يوم عمل، الأرمات واللايت بوكس: 3-5 أيام عمل). تبدأ مدة التصنيع رسمياً من لحظة واعتماد تصميم المعاينة واستلام دفعة الطلب.<br />
                      • <strong>زمن النقل والشحن (Courier Transit Time):</strong> هي المدة التي تستغرقها شركة الشحن بعد تسليم الطرد لها، وتتراوح عادة بين 1 إلى 3 أيام عمل للمحافظات والولايات التركية حسب البعد الجغرافي عن مرسين (المحافظات المجاورة: 24 ساعة، المحافظات البعيدة والنائية: حتى 72 ساعة).
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">3. حساب تكاليف ورسوم الشحن (Free Shipping Threshold):</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      • <strong>عروض الشحن المجاني:</strong> تتمتع الطلبات المكتملة التي تتجاوز قيمتها الإجمالية <strong>1500 ليرة تركية (1500 ₺)</strong> بخدمة الشحن المجاني الكلي إلى كافة الولايات التركية.<br />
                      • <strong>الطلبات دون الحد الأدنى:</strong> يتم احتساب رسوم الشحن بناءً على الوزن الفعلي أو الوزن الحجمي (Desi) للشحنة وفق التعرفة الجمركية لشركة الشحن، وتظهر قيمة الشحن بوضوح ومفصلة في شاشة السلة والدفع قبل تأكيد عملية الشراء.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">4. شركات الشحن المتعاقد معها وتتبع الطرد:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      • نتعامل رسمياً مع كبرى شركات الشحن اللوجستي المعتمدة في تركيا: <strong>Yurtiçi Kargo, MNG Kargo, Sürat Kargo, PTT Kargo, Aras Kargo</strong>.<br />
                      • بمجرد تسليم الطرد لشركة الشحن، يتم إصدار رقم تتبع مباشر (Kargo Takip No) وإرساله تلقائياً للعميل عبر الواتساب والبريد الإلكتروني، كما يمكن متابعة حركة الشحنة لحظة بلحظة عبر منصتنا في قسم <button type="button" onClick={() => setPage('tracking')} className="text-orange-600 font-bold underline hover:text-orange-700 cursor-pointer">تتبع الشحنات المباشر</button>.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">5. بروتوكول فحص الشحنة عند الاستلام وضمان التلف (Hasar Tespit Tutanağı):</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      تتغلف جميع المطبوعات والمنتجات بطبقات حماية فقاعية (Bubble Wrap) وصناديق كرتونية متينة لمنع أي أضرار أثناء النقل. ومع ذلك، ينبغي اتباع الخطوات المعتمدة قانونياً لضمان حق العميل الكامل:<br />
                      1. عند وصول المندوب، يجب فحص الكرتون والتغليف الخارجي قبل التوقيع على الاستلام.<br />
                      2. في حال وجود أي كسر، ثقب، ثني، أو تلف ظاهر على الصندوق، يمتنع العميل عن الاستلام ويطلب من المندوب تحرير <strong>"محضر ضبط تلف رسمي" (Hasar Tespit Tutanağı)</strong> فوراً.<br />
                      3. التقاط صور ومقطع فيديو واضح للضرر بحضور المندوب وإرساله عبر الواتساب لخدمة العملاء.<br />
                      4. بمجرد توفر محضر التلف، تتكفل شركة علاء ريكلام بإعادة تصنيع وطباعة الطلب بالكامل وشحنه مجاناً وبأولوية مطلقة.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">6. الطرود المرتجعة وعدم التواجد (Failed Delivery & Wrong Address):</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      • يقوم مندوب الشحن بمحاولتين للوصول إلى العنوان المكتوب. في حال عدم تواجد العميل، يُحفظ الطرد في فرع شركة الشحن الأقرب للعنوان لمدة <strong>3 أيام عمل</strong> ليقوم العميل باستلامه بنفسه.<br />
                      • في حال عدم استلام الطرد خلال فترة الانتظار ورجوعه لمقر الشركة بسبب كتابة عنوان خاطئ أو عدم الرد على اتصالات المندوب، يتحمل العميل رسوم إعادة الشحن للتوصيل المجدد.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">7. الرسوم الجمركية للشحنات الدولية:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      بالنسبة للشحنات المصدرة خارج تركيا، قد تخضع الشحنة لضرائب استيراد أو رسوم جمركية محددة حسب التشريعات الجمركية للدولة المستقبلة. يتحمل المستلم هذه الرسوم ما لم يتم الاتفاق كتابياً على الشحن بشروط (DDP).
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Banner Info TR */}
                  <div className="bg-orange-50/80 border border-orange-200 p-4 rounded-2xl flex items-start gap-3 text-orange-950">
                    <i className="fas fa-truck-fast text-orange-600 text-lg shrink-0 mt-0.5"></i>
                    <div className="text-xs leading-relaxed">
                      <strong className="font-extrabold block text-slate-900 mb-1">ALAA REKLAM Resmi Teslimat ve Kargo Politikası:</strong>
                      İşbu politika, baskı ürünlerinizin üretim süreçlerinden teslimat aşamasına kadar olan tüm kargo, teslimat süreleri, ücretlendirme ve hasarlı ürün prosedürlerini yasal olarak düzenlemektedir.
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">1. Teslimat Bölgeleri ve Kapsam:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      • <strong>Yurtiçi Teslimat:</strong> Türkiye'nin 81 iline Mersin üretim merkezimizden anlaşmalı kargo firmaları ile teslimat yapılmaktadır.<br />
                      • <strong>Uluslararası Teslimat:</strong> Yurt dışı kurumsal siparişleriniz için DHL, FedEx ve PTT International Express ile anlaşmalı kargo hizmeti sunulmaktadır.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">2. Üretim Süresi ve Kargo Süresi Ayrımı:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      • <strong>Üretim Süresi (Baskı ve Hazırlık):</strong> Tasarım onayı ve ödeme yapıldıktan sonra baskı, kuruma, selefon ve kesim işlemleri için geçen süredir (Standart matbaa ürünleri: 1-2 iş günü, Tabela ve Lightbox: 3-5 iş günü).<br />
                      • <strong>Kargo Süresi (Taşıma):</strong> Ürünün kargo firmasına teslim edilmesinden sonra adrese ulaşma süresidir. Mersin merkezimize olan mesafeye bağlı olarak 1-3 iş günü sürer.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">3. Kargo Ücretleri ve Ücretsiz Kargo Limiti:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      • <strong>1500 TL üzerindeki tüm siparişlerde</strong> Türkiye geneli kargo tamamen ücretsizdir.<br />
                      • 1500 TL altındaki siparişlerde kargo ücreti, paketin desi ve ağırlığına göre hesaplanarak ödeme aşamasında sepetinize şeffaf biçimde yansıtılır.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">4. Anlaşmalı Kargo Şirketleri ve Canlı Takip:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      • Resmi anlaşmalı kargolarımız: <strong>Yurtiçi Kargo, MNG Kargo, Sürat Kargo, PTT Kargo, Aras Kargo</strong>.<br />
                      • Kargoya verilen siparişler için Kargo Takip Numarası SMS ve E-posta ile bildirilir. Takip numarası ile sitemiz üzerinden canlı takip yapılabilir.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">5. Hasarlı Kargo Teslimatı ve "Hasar Tespit Tutanağı" Prosedürü:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Tüm ürünler patpat ambalaj ve koruyucu koliler ile paketlenir. Teslimat anında yasal haklarınızı korumak için:<br />
                      1. Kargo paketini teslim alırken dış ambalajda ezilme, yırtılma veya ıslanma olup olmadığını kontrol ediniz.<br />
                      2. Hasar varsa ürünü teslim almayıp kargo görevlisine <strong>"Hasar Tespit Tutanağı"</strong> tutturulması zorunludur.<br />
                      3. Tutanak ve hasarlı paket görsellerini desteğe iletmeniz halinde ürünleriniz öncelikle yeniden basılıp ücretsiz adresinize kargolanır.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">6. İade Gelen Kargolar ve Adreste Bulunamama:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Adreste bulunamama durumunda kargo şubede 3 iş günü bekletilir. Teslim alınmayan veya eksik/yanlış adres sebebiyle iade gelen kargoların yeniden gönderim kargo ücreti Alıcı'ya aittir.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 8. PAYMENT & INVOICING POLICY */}
          {activeTab === 'payment' && (
            <div className="space-y-8 text-start">
              {isAr ? (
                <div className="space-y-6">
                  {/* Banner Info AR */}
                  <div className="bg-emerald-50/80 border border-emerald-200 p-4 rounded-2xl flex items-start gap-3 text-emerald-950">
                    <i className="fas fa-credit-card text-emerald-600 text-lg shrink-0 mt-0.5"></i>
                    <div className="text-xs leading-relaxed">
                      <strong className="font-extrabold block text-slate-900 mb-1">سياسة الدفع الإلكتروني والفوترة الرسمية (ALAA REKLAM):</strong>
                      تُنظم هذه السياسة كافة وسائل الدفع المقبولة، معايير الأمان المتبعة، وآلية إصدار الفواتير الضريبية الرسمية وفق القوانين والأنظمة المالية المعمول بها في جمهورية تركيا.
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">1. وسائل الدفع المعتمدة:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      • <strong>البطاقات الائتمانية والبنكية:</strong> نقبل كافة بطاقات MasterCard, Visa, و Troy الصادرة عن البنوك المحلية والدولية.<br />
                      • <strong>التحويل البنكي المباشر (Havale / EFT):</strong> عبر الحسابات البنكية الرسمية المسجلة باسم شركة (ALAA REKLAM MATBAA SANAYİ VE TİCARET LİMİTED ŞİRKETİ) مع تضمين رقم الطلب في ملاحظات التحويل.<br />
                      • <strong>الدفع عند الاستلام (إن وجد):</strong> متاح لبعض أنواع الطلبات الجاهزة داخل النطاق المحلي.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">2. نظام تجربة واختبار الدفع (Sandbox / Demonstration Mode):</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      • حرصاً على الشفافية وتوضيح طبيعة النظام الحالية: يُحيط المنشور مستخدمي المنصة علماً بأن بوابة الدفع الإلكتروني قد تكون مفعلة في وضع الاختبار الآمن (Test/Sandbox) لأغراض المعاينة واختبار تجربة المستخدم.<br />
                      • لن يتم فرض أي اقتطاع مالي حقيقي أو تسجيل عمليات تجريبية كمعاملات إنتاج فعلي إلا بعد ربط بوابة التاجر الحقيقية وتفعيل الإنتاج بنسبة 100%.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">3. معايير الأمان والحماية (PCI-DSS & SSL):</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      • جميع عمليات الدفع الإلكتروني تتم حصرياً عبر بوابات الدفع المعتمدة وقنوات تشفير عالية الأمان بتشفير SSL 256-Bit وبنية متوافقة مع معايير (PCI-DSS).<br />
                      • لا تقوم منصتنا بتخزين أرقام البطاقات أو رموز الحماية السرية، وتتم المصادقة البنكية مباشرة عبر مزود الخدمة البنكي المعتمد.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">4. الفوترة والضريبة (E-Fatura / E-Arşiv):</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      • تُصدر شركة علاء ريكلام فاتورة ضريبية رسمية (E-Fatura أو E-Arşiv Fatura) معتمدة من رئاسة إدارة الإيرادات التركية (GİB) لكل عملية شراء.<br />
                      • جميع الأسعار المعروضة نهائية وواضحة بالتفصيل عند الشراء.<br />
                      • تُرسل النسخة الإلكترونية من الفاتورة إلى البريد الإلكتروني واللوحة الخاصة بالعميل فور إكمال الطلب.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-r-2 border-orange-600 pe-3">5. تأكيد وإشعارات الاستلام:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      بمجرد تأكيد عملية الدفع أو التحقق من وصول التحويل البنكي، تتغير حالة الطلب فوراً إلى "تم الدفع - قيد الإنتاج"، ويتم إرسال إشعار تأكيد فوري برقم المعاملة وقيمة المبلغ المدفوع.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Banner Info TR */}
                  <div className="bg-emerald-50/80 border border-emerald-200 p-4 rounded-2xl flex items-start gap-3 text-emerald-950">
                    <i className="fas fa-credit-card text-emerald-600 text-lg shrink-0 mt-0.5"></i>
                    <div className="text-xs leading-relaxed">
                      <strong className="font-extrabold block text-slate-900 mb-1">ALAA REKLAM Resmi Ödeme ve Fatura Politikası:</strong>
                      İşbu politika, platformumuz üzerinden gerçekleştireceğiniz ödeme yöntemlerini, güvenlik standartlarını ve T.C. Hazine ve Maliye Bakanlığı mevzuatına uygun faturalandırma süreçlerini düzenler.
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">1. Kabul Edilen Ödeme Yöntemleri:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      • <strong>Kredi / Banka Kartı:</strong> Tüm Visa, MasterCard ve Troy logolu yerli ve yabancı kartlar geçerlidir.<br />
                      • <strong>Banka Havalesi / EFT:</strong> ALAA REKLAM MATBAA SANAYİ VE TİCARET LİMİTED ŞİRKETİ kurumsal banka hesaplarımıza açıklama kısmına sipariş numarası yazılarak yapılabilir.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">2. Test Modu ve Sandbox Bilgilendirmesi:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Sistem ön izleme ve test aşamalarında ödeme adımları güvenli test modunda çalışır. Kullanıcıya açıkça bildirildiği üzere bu modda yapılan işlemler canlı ödeme çekimi oluşturmaz.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">3. Ödeme Güvenliği (PCI-DSS & SSL):</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      • Ödemeler 256-Bit SSL sertifikası ve PCI-DSS standartlarıyla korunan şifreli kanallar üzerinden gerçekleşir.<br />
                      • Tüm kartlı ödemelerde banka doğrulama adımları doğrudan lisanslı ödeme kuruluşu üzerinden yürütülür.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h2 className="font-extrabold text-slate-900 text-sm border-l-2 border-orange-600 ps-3">4. Fatura ve KDV Uygulaması:</h2>
                    <p className="text-xs leading-relaxed text-slate-700">
                      • Tüm satışlarımız yasal olup GİB onaylı E-Fatura / E-Arşiv düzenlenmektedir (%20 KDV dahildir).<br />
                      • Faturanız sipariş sonrası e-posta ve müşteri paneli üzerinden dijital olarak iletilir.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  );
};
