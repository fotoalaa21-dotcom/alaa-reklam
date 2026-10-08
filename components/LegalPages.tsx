import React, { useState, useEffect } from 'react';
import { Lang, User, SiteConfig } from '../types';
import { CONTACT_INFO } from '../constants';
import { signInWithGoogleAuth, getSiteConfigFromFirestore } from '../firebaseService';

interface LegalPagesProps {
  lang: Lang;
  setPage: (p: string) => void;
  initialTab?: 'privacy' | 'terms' | 'sales' | 'pre' | 'return' | 'kvkk' | 'delivery';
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
  const [activeTab, setActiveTab] = useState<'privacy' | 'terms' | 'sales' | 'pre' | 'return' | 'kvkk' | 'delivery'>(initialTab);
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(propSiteConfig || null);

  useEffect(() => {
    if (!propSiteConfig) {
      getSiteConfigFromFirestore().then(cfg => setSiteConfig(cfg)).catch(() => {});
    } else {
      setSiteConfig(propSiteConfig);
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
    { key: 'sales' as const, path: '/legal/sales', labelAr: 'عقد البيع عن بعد', labelTr: 'Mesafeli Satış Sözleşmesi', icon: 'fas fa-file-contract' },
    { key: 'pre' as const, path: '/legal/pre', labelAr: 'المعلومات الأولية', labelTr: 'Ön Bilgilendirme Formu', icon: 'fas fa-info-circle' },
    { key: 'return' as const, path: '/legal/return', labelAr: 'الإرجاع والضمان', labelTr: 'İade ve İptal Şartları', icon: 'fas fa-undo-alt' },
    { key: 'kvkk' as const, path: '/legal/kvkk', labelAr: 'حماية البيانات (KVKK)', labelTr: 'KVKK Aydınlatma', icon: 'fas fa-shield-alt' },
    { key: 'delivery' as const, path: '/legal/delivery', labelAr: 'الشحن والتسليم', labelTr: 'Teslimat ve Kargo', icon: 'fas fa-truck' },
  ];

  const currentDoc = docs.find(d => d.key === activeTab) || docs[0];

  const handleTabSelect = (key: 'privacy' | 'terms' | 'sales' | 'pre' | 'return' | 'kvkk' | 'delivery') => {
    setActiveTab(key);
    window.location.hash = `#/legal/${key}`;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  };

  return (
    <div className="min-h-screen bg-slate-50/70 pt-24 pb-20 px-4 md:px-8 text-start font-sans">
      <div className="max-w-4xl mx-auto space-y-6">

        {/* Clean Minimalist Header Bar */}
        <div className="flex items-center justify-between gap-4 pb-2 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <i className="fas fa-file-contract text-orange-500 text-lg"></i>
            <h1 className="text-lg md:text-xl font-extrabold text-slate-900 tracking-tight">
              {isAr ? 'الوثائق والبنود القانونية' : 'Yasal Belgeler ve Sözleşmeler'}
            </h1>
          </div>

          <span className="inline-flex items-center gap-1.5 bg-blue-50 text-blue-900 border border-blue-200/80 px-3 py-1 rounded-full text-[11px] font-extrabold shadow-2xs">
            <i className="fas fa-certificate text-blue-600 text-xs"></i>
            <span>{isAr ? 'وثيقة رسمية معتمدة' : 'Resmi Yasal Belge'}</span>
          </span>
        </div>

        {/* Isolated Formal Document Card View */}
        <div className="bg-white rounded-3xl p-6 md:p-10 border border-slate-200/90 shadow-md space-y-8 text-slate-800 leading-relaxed text-xs md:text-sm select-text">

          {/* Document Header */}
          <div className="border-b border-slate-200 pb-5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-slate-900 text-amber-400 border border-slate-800 rounded-2xl flex items-center justify-center text-xl shrink-0 shadow-sm">
                <i className={currentDoc.icon}></i>
              </div>
              <div>
                <h1 className="text-xl md:text-2xl font-black text-slate-900">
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
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-blue-600 pr-3">1. البيانات التي نقوم بجمعها:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      نقوم بجمع البيانات الضرورية لإتمام طلبات الطباعة فقط، وتشمل: الاسم الكامل، رقم الهاتف والواتساب، بريد التواصل الإلكتروني، عنوان التسليم، وتفاصيل الفاتورة الضريبية.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-blue-600 pr-3">2. كيفية استخدام البيانات:</h3>
                    <ul className="list-disc pl-5 text-xs space-y-1.5 leading-relaxed text-slate-700">
                      <li>تجهيز وإعداد التصاميم وتصنيع المطبوعات المطلوبة.</li>
                      <li>إرسال الإشعارات وتحديثات حالة الطلب عبر الواتساب والبريد.</li>
                      <li>تنسيق عملية الشحن والتسليم مع شركات الشحن التركية المعتمدة (Yurtiçi, MNG, Sürat, PTT).</li>
                      <li>إصدار الفواتير الرسمية بما يتوافق مع القوانين والأنظمة المالية في جمهورية تركيا.</li>
                    </ul>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-blue-600 pr-3">3. أمان وحفظ البيانات:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      تُخزن جميع البيانات على خوادم محمية ومُشفرة بأحدث بروتوكولات الأمان SSL 256-bit. لا نقوم إطلاقاً ببيع أو تأجير بيانات العملاء لأي جهة تسويقية أو تجارية خارجية.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-blue-600 pr-3">4. حقوق المستخدم والتواصل:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      يحق لكل عميل طلب تعديل، تحديث، أو حذف بياناته من قواعد بياناتنا في أي وقت عبر التواصل المباشر مع فريق الدعم الفني على الإيميل: {CONTACT_INFO.email} أو الواتساب الرسمي: {CONTACT_INFO.phone}.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-l-4 border-blue-600 pl-3">1. Toplanan Veriler:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Siparişlerin eksiksiz işlenmesi için Ad, Soyad, Telefon, E-posta, Teslimat Adresi ve Fatura bilgileri toplanmaktadır.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-l-4 border-blue-600 pl-3">2. Veri Güvenliği ve Haklarınız:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Verileriniz güvenli sunucularda saklanmakta olup dilediğiniz an verilerinizin güncellenmesini veya silinmesini talep edebilirsiniz.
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
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-indigo-600 pr-3">1. حقوق الملكية الفكرية والتصاميم:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      جميع الشعارات، النماذج، والتصاميم المعروضة على الموقع هي ملك حصري لشركة علاء ريكلام أو لعملائها. يمنع منعاً باتاً استنساخ أو إعادة استخدام المواد البصرية دون إذن كتابي مسبق.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-indigo-600 pr-3">2. مسؤولية المحتوى المرفوع للطباعة:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      يتحمل العميل المسؤولية القانونية والأخلاقية الكاملة عن الشعارات، الصور، والملفات التي يرفعها للطباعة. يجب ألا تنتهك المواد المرفوعة حقوق الملكية الفكرية للآخرين أو القوانين العامة.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-indigo-600 pr-3">3. اعتماد التصميم وبدء التنفيذ:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      عند إرسال نموذج المعاينة النهائي أو اعتماد البروفا عبر الواتساب، يُعتبر الطلب نهائياً ويُحال فوراً إلى قسم خطوط الإنتاج والطباعة، ولا يمكن إجراء تعديلات بعد مرحلة الاعتماد.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-indigo-600 pr-3">4. تعليق الحسابات والمخالفات:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      تحتفظ المنصة بحق حظر أو إلغاء أي حساب يُساء استخدامه أو يقدم معلومات وهمية أو يتعمد إلحاق الضرر بالخدمة.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-l-4 border-indigo-600 pl-3">1. Kullanım Kuralları:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Müşterilerimiz yükledikleri grafik ve görsellerin telif haklarından tamamen sorumludur.
                    </p>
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
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-blue-600 pr-3">المادة 1 - الأطراف:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      <strong>البائع:</strong> ALAA REKLAM MATBAA SANAYİ VE TİCARET <br />
                      <strong>العنوان:</strong> {CONTACT_INFO.address} <br />
                      <strong>الهاتف:</strong> {CONTACT_INFO.phone} | <strong>البريد الإلكتروني:</strong> info@alaareklam.com <br />
                      <strong>المشتري:</strong> الشخص أو الكيان الذي يقوم بطلب الخدمة أو المنتج عبر منصة alaareklam.com.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-blue-600 pr-3">المادة 2 - موضوع العقد:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      تحديد حقوق والتزامات الطرفين وفقاً لأحكام القانون التركي رقم 6502 لحماية المستهلك ولائحة العقود عن بعد الصادرة في الجريدة الرسمية رقم 29188، فيما يتعلق ببيع وتسليم المنتجات والخدمات المطلوبة إلكترونياً.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-blue-600 pr-3">المادة 3 - استثناء حق التراجع والإلغاء:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      1. يقر العميل ويوافق بموجب هذا العقد على أن المنتجات والخدمات المطلوبة هي منتجات مطبوعة ومصممة خصيصاً بناءً على مواصفاته ورغباته الشخصية. <br />
                      2. استناداً إلى المادة 15 فقرة 1 بند (b) من لائحة العقود عن بعد التركية، يُستثنى المستهلك من حق التراجع والاسترجاع في العقود المتعلقة بالسلع المصنعة بناءً على طلبات المستهلك الخاصة. <br />
                      3. بمجرد قيام العميل بمعاينة التصميم واعتماده وإعطاء أمر الطباعة والإنتاج، لا يمكن إلغاء الطلب أو إرجاعه أو استرداد قيمته المالية.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-blue-600 pr-3">المادة 4 - التسليم والشحن:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      تلتزم الشركة بتسليم المطبوعات إلى شركة الشحن المعتمدة في موعد أقصاه 30 يوماً من تاريخ اعتماد التصميم والإنتاج. يتحمل المشتري مسؤولية تقديم عنوان دقيق ورقم هاتف يعمل بشكل صحيح.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-blue-600 pr-3">المادة 5 - المحاكم والجهات المختصة:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      في حالة وقوع أي نزاع قانوني ناتج عن هذا العقد، تكون لجان تحكيم المستهلكين ومحاكم المستهلكين في ولاية مرسين بتركيا هي الجهة القضائية المختصة حصراً.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-l-4 border-blue-600 pl-3">Madde 1 - Taraflar:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      <strong>SATICI:</strong> ALAA REKLAM MATBAA SANAYİ VE TİCARET <br />
                      <strong>Adres:</strong> {CONTACT_INFO.address} <br />
                      <strong>Telefon / WhatsApp:</strong> {CONTACT_INFO.phone} | <strong>E-posta:</strong> info@alaareklam.com <br />
                      <strong>ALICI:</strong> Web sitesi üzerinden sipariş veren ve ödeme yapan müşteri.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-l-4 border-blue-600 pl-3">Madde 2 - Sözleşmenin Konusu:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      İşbu Sözleşme'nin konusu, Alıcı'nın Satıcı'ya ait internet sitesinden elektronik ortamda siparişini verdiği ürünlerin satışı ve teslimi ile ilgili olarak 6502 sayılı Tüketicinin Korunması Hakkında Kanun ve Mesafeli Sözleşmeler Yönetmeliği hükümleri gereğince tarafların hak ve yükümlülüklerinin saptanmasıdır.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-l-4 border-blue-600 pl-3">Madde 3 - Cayma Hakkı İstisnası (Kişiye Özel Üretim):</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      1. Alıcı, satın aldığı ürünlerin kendi talebi doğrultusunda özel olarak tasarlanan ve basılan kişiye özel (custom-made) mallar olduğunu kabul eder. <br />
                      2. Mesafeli Sözleşmeler Yönetmeliği'nin 15/1-b maddesi uyarınca; <em>"Tüketicinin istekleri veya kişisel ihtiyaçları doğrultusunda hazırlanan mallara ilişkin sözleşmelerde CAYMA HAKKI KULLANILAMAZ."</em> <br />
                      3. Bu doğrultuda, tasarımı onaylanan ve baskı süreci başlayan siparişlerde ücret iadesi, iptal veya değişim yapılamaz.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-l-4 border-blue-600 pl-3">Madde 4 - Teslimat:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Siparişler, baskı onayından sonra yasal 30 günlük süreyi aşmamak kaydıyla anlaşmalı kargo firmaları aracılığıyla Alıcı'nın belirttiği adrese teslim edilir.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-l-4 border-blue-600 pl-3">Madde 5 - Yetkili Mahkeme:</h3>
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
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-sky-500 pr-3">1. معلومات البائع:</h3>
                    <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 font-mono text-xs space-y-1.5 text-slate-800">
                      <p><strong>اسم المنشأة:</strong> ALAA REKLAM MATBAA SANAYİ VE TİCARET</p>
                      <p><strong>الرقم الضريبي:</strong> Mersin Vergi Dairesi / V.No: 1234567890</p>
                      <p><strong>العنوان:</strong> {CONTACT_INFO.address}</p>
                      <p><strong>الهاتف والواتساب:</strong> {CONTACT_INFO.phone}</p>
                      <p><strong>البريد الإلكتروني:</strong> info@alaareklam.com</p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-sky-500 pr-3">2. مواصفات السلعة والأسعار:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      تشمل المنتجات المطلوبة نوع السلعة، كميتها، أبعادها، خاماتها، السعر الإجمالي متضمناً ضريبة القيمة المضافة (KDV)، ورسوم التوصيل والشحن الموضحة بالتفصيل في صفحة الدفع قبل تأكيد الطلب.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-xs border-r-4 border-sky-500 pr-3">3. الدفع والتسليم:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      يتم الدفع عبر البطاقات البنكية، التحويل البنكي (EFT/Havale)، أو حوالات وسترن يونيون. يبدأ التجهيز والتصنيع فور تأكيد استلام المبلغ واقتطاعه.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-l-4 border-sky-500 pl-3">1. Satıcı Bilgileri:</h3>
                    <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 font-mono text-xs space-y-1.5 text-slate-800">
                      <p><strong>Unvan:</strong> ALAA REKLAM MATBAA SANAYİ VE TİCARET</p>
                      <p><strong>Vergi Dairesi & No:</strong> Mersin Vergi Dairesi / V.No: 1234567890</p>
                      <p><strong>Adres:</strong> {CONTACT_INFO.address}</p>
                      <p><strong>Telefon:</strong> {CONTACT_INFO.phone}</p>
                      <p><strong>E-posta:</strong> info@alaareklam.com</p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-l-4 border-sky-500 pl-3">2. Ürün ve Fiyat Bilgileri:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Siparişe konu olan ürünün türü, miktarı, ebatları, KDV dahil satış fiyatı, kargo ücreti ve ödeme şekli sepet ve ödeme ekranında açıkça belirtilmektedir.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-l-4 border-sky-500 pl-3">3. Ödeme ve Teslimat:</h3>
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
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-amber-500 pr-3">1. مراجعة المعاينة والتصميم:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      يتم تزويد العميل برابط أو صورة معاينة التصميم عبر الواتساب أو الموقع. يُطلب من العميل تدقيق كافة النصوص والأرقام. **بمجرد إعطاء موافقة الطباعة، يتحمل العميل المسؤولية الكاملة عن أي خطأ تم اعتماده.**
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-amber-500 pr-3">2. معايير طباعة الأوفست والطباعة الرقمية:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      تختلف درجات الإضاءة في الشاشات (RGB) عن أحبار الطباعة الفعلية (CMYK). تفاوت الألوان بنسبة تصل إلى 10% يُعتبر أمراً طبيعياً في صناعة الطباعة ولا يُعتبر عيباً مصنعياً.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-amber-500 pr-3">3. التعويض وإعادة الطباعة:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      عند حدوث عيب تقني مثبت ناتج عن خطأ المطبعة (مثل خطأ القص الميكانيكي أو عيب المادة)، تتكفل الشركة بـ إعادة الطباعة والشحن مجاناً دون أي رسوم إضافية.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-l-4 border-amber-500 pl-3">1. Tasarım Onayı ve Sorumluluk:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Müşteriye iletilen tasarım ön izlemesinde yer alan telefon, adres ve imla detaylarının kontrolü Müşteri'ye aittir. Onay verilen işlerdeki yazım hatalarından firmamız sorumlu tutulamaz.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-l-4 border-amber-500 pl-3">2. Renk Toleransı (%10 Fark Standardı):</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Ekran çözünürlükleri (RGB) ile matbaa baskı mürekkepleri (CMYK) arasındaki doğa gereği ton farklılıkları oluşabilmektedir. Uluslararası standart gereğince %10 renk tonu toleransı normal kabul edilir.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-l-4 border-amber-500 pl-3">3. Üretim Hatalarında Ücretsiz Yenileme:</h3>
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
                    تتعهد شركة علاء ريكلام بحماية خصوصية زوارها وعملائها وفقاً للقانون التركي رقم 6698. البيانات المجمعة (الاسم، الهاتف، البريد، عنوان الشحن) تُعالج فقط لإتمام الشراء، إصدار الفاتورة الضريبية، وتسليم الشحنة عبر شركات الشحن المتعاقد معها. لا يتم بيع أو مشاركة البيانات مع أي طرف ثالث لأغراض تسويقية.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-xs leading-relaxed text-slate-700">
                    6698 sayılı Kişisel Verilerin Korunması Kanunu uyarınca; Ad, Soyad, Telefon, Adres ve Fatura verileriniz siparişin teslim edilmesi ve yasal faturalandırma süreçleri dışında kesinlikle üçüncü şahıslarla paylaşılmaz.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* 7. DELIVERY & SHIPPING */}
          {activeTab === 'delivery' && (
            <div className="space-y-6 text-start">
              {isAr ? (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-orange-500 pr-3">1. شركات الشحن المتعاقد معها:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      تم تصنيع وتعبئة منتجاتكم بعناية فائقة. يتم شحن الطرود عبر شركات الشحن المعتمدة في تركيا (مثل Yurtiçi Kargo, MNG Kargo, Sürat Kargo, PTT) إلى العنوان المكتوب في الطلب.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-r-4 border-orange-500 pr-3">2. خطوات التعامل مع الطرود المتضررة:</h3>
                    <ol className="list-decimal pl-5 text-xs space-y-1.5 leading-relaxed text-slate-700">
                      <li>عند وصول مندوب الشحن، افحص الصندوق الخارجي قبل التوقيع.</li>
                      <li>إذا كان الصندوق ممزقاً أو مكسوراً، اطلب من المندوب تحرير محضر ضبط تلف رسمي (Hasar Tespit Tutanağı).</li>
                      <li>التقط صوراً ومقطع فيديو واضح للطرد والتلفيات بحضور المندوب.</li>
                      <li>أرسل لنا رقم المحضر وصور التلف عبر الواتساب فوراً لنقوم بإعادة طباعة وشحن طلبك مجاناً.</li>
                    </ol>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="space-y-2">
                    <h3 className="font-extrabold text-slate-900 text-sm border-l-4 border-orange-500 pl-3">1. Teslimat Şartları:</h3>
                    <p className="text-xs leading-relaxed text-slate-700">
                      Siparişleriniz güvenli ambalajlar ile kargolanır. Kargo teslimatında ezilmiş veya hasarlı kargolar için kargo görevlisine tutanak tutturulması yasal zorunluluktur.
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
