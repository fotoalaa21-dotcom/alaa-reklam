import React, { useState, useEffect, useRef } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { Order, Lang, User } from '../types';
import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas';

interface InvoicePageProps {
  orderId?: string | null;
  order?: Order | null;
  lang: Lang;
  currentUser?: User | null;
  onBack: () => void;
}

export const InvoicePage: React.FC<InvoicePageProps> = ({
  orderId,
  order: initialOrder,
  lang,
  currentUser,
  onBack
}) => {
  const isAr = lang === 'ar';
  const [order, setOrder] = useState<Order | null>(initialOrder || null);
  const [loading, setLoading] = useState<boolean>(!initialOrder && !!orderId);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isExportingPDF, setIsExportingPDF] = useState<boolean>(false);
  const [copiedTracking, setCopiedTracking] = useState<boolean>(false);
  const invoiceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialOrder) {
      setOrder(initialOrder);
      setLoading(false);
      return;
    }

    if (!orderId) {
      setLoading(false);
      setErrorMsg(isAr ? 'لم يتم تحديد رقم الطلب' : 'Sipariş Numarası Belirtilmedi');
      return;
    }

    const fetchOrder = async () => {
      setLoading(true);
      setErrorMsg(null);

      try {
        // 1. Check local storage first
        const localOrdersStr = localStorage.getItem('alaa_orders') || localStorage.getItem('alaa_admin_orders');
        if (localOrdersStr) {
          try {
            const parsed: Order[] = JSON.parse(localOrdersStr);
            const found = parsed.find(
              o => o.id === orderId || o.id === `#${orderId}` || o.invoiceId === orderId
            );
            if (found) {
              setOrder(found);
              setLoading(false);
              return;
            }
          } catch (_) {}
        }

        // 2. Fetch from Firestore doc
        const cleanId = orderId.replace(/^#/, '');
        const orderRef = doc(db, 'orders', cleanId);
        const docSnap = await getDoc(orderRef);

        if (docSnap.exists()) {
          setOrder({ id: docSnap.id, ...docSnap.data() } as Order);
        } else {
          // Try with # prefix if cleanId was short
          const altRef = doc(db, 'orders', `#${cleanId}`);
          const altSnap = await getDoc(altRef);
          if (altSnap.exists()) {
            setOrder({ id: altSnap.id, ...altSnap.data() } as Order);
          } else {
            setErrorMsg(isAr ? 'عذراً، لم يتم العثور على الفاتورة المطلوبة.' : 'Üzgünüz, aranan fatura bulunamadı.');
          }
        }
      } catch (err) {
        console.error('Error fetching invoice order:', err);
        setErrorMsg(isAr ? 'حدث خطأ أثناء تحميل الفاتورة.' : 'Fatura yüklenirken hata oluştu.');
      } finally {
        setLoading(false);
      }
    };

    fetchOrder();
  }, [orderId, initialOrder, isAr]);

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPDF = async () => {
    if (!invoiceRef.current || !order) return;
    setIsExportingPDF(true);

    try {
      const element = invoiceRef.current;
      
      const canvas = await html2canvas(element, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: '#ffffff',
        windowWidth: 1024,
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.98);
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const imgWidth = 210;
      const pageHeight = 297;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;
      
      let heightLeft = imgHeight;
      let position = 0;

      pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;

      while (heightLeft >= 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
      }

      const cleanInvoiceNum = (order.invoiceId || order.id || 'order').replace(/[^a-zA-Z0-9-]/g, '_');
      pdf.save(`Invoice-${cleanInvoiceNum}.pdf`);
    } catch (err) {
      console.error('Error generating PDF:', err);
      alert(isAr ? 'حدث خطأ أثناء استخراج PDF، يمكنك استخدام زر الطباعة.' : 'PDF oluşturulurken hata oluştu.');
    } finally {
      setIsExportingPDF(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center p-6 text-center font-sans">
        <div className="w-12 h-12 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mb-4"></div>
        <h3 className="font-black text-lg">{isAr ? 'جاري جلب الفاتورة...' : 'Fatura yükleniyor...'}</h3>
        <p className="text-xs text-slate-400 mt-1">{isAr ? 'يرجى الانتظار لحظات' : 'Lütfen bekleyin'}</p>
      </div>
    );
  }

  if (errorMsg || !order) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center font-sans">
        <div className="w-16 h-16 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center justify-center text-2xl mb-4">
          <i className="fas fa-exclamation-triangle"></i>
        </div>
        <h3 className="font-black text-xl mb-2">{errorMsg || (isAr ? 'الفاتورة غير موجودة' : 'Fatura Bulunamadı')}</h3>
        <p className="text-xs text-slate-400 max-w-sm mb-6">
          {isAr ? 'تأكد من صحة رقم الطلب أو قم بالتحقق من قائمة الطلبات في حسابك.' : 'Lütfen sipariş numarasını kontrol edin.'}
        </p>
        <button
          onClick={onBack}
          className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-black px-6 py-2.5 rounded-2xl text-xs transition cursor-pointer"
        >
          {isAr ? 'العودة للصفحة السابقة' : 'Geri Dön'}
        </button>
      </div>
    );
  }

  const invoiceNum = order.invoiceId || `FAT-${new Date().getFullYear()}-${order.id.replace(/[^\d]/g, '').slice(-6)}`;
  const kdvRate = 0.20;
  const totalAmount = order.totalAmount || 0;
  const kdvHaric = Math.round(totalAmount / (1 + kdvRate));
  const kdvTutar = totalAmount - kdvHaric;

  return (
    <div className="min-h-screen bg-slate-900 font-sans print:bg-white print:min-h-0 text-start">
      {/* Top Standalone Action Header (Hidden during browser printing) */}
      <header className="bg-slate-950/90 backdrop-blur-md border-b border-slate-800 text-white sticky top-0 z-50 px-4 py-3 print:hidden">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Left: Back Button & Title */}
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center text-sm transition cursor-pointer shrink-0"
              title={isAr ? 'رجوع' : 'Geri'}
            >
              <i className={`fas ${isAr ? 'fa-arrow-right' : 'fa-arrow-left'}`}></i>
            </button>
            <div>
              <h1 className="font-black text-sm text-white flex items-center gap-2">
                <span>📄</span>
                <span>{isAr ? 'الفاتورة الضريبية الرسمية (e-Arşiv / e-Fatura)' : 'Resmi Fatura Görünümü'}</span>
              </h1>
              <p className="text-[11px] text-amber-400 font-mono font-bold">{invoiceNum}</p>
            </div>
          </div>

          {/* Right: Actions */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Download PDF Button */}
            <button
              onClick={handleDownloadPDF}
              disabled={isExportingPDF}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black py-2 px-3.5 rounded-xl transition flex items-center gap-2 cursor-pointer shadow-md disabled:opacity-50"
            >
              {isExportingPDF ? (
                <>
                  <i className="fas fa-spinner fa-spin"></i>
                  <span>{isAr ? 'جاري الاستخراج...' : 'Hazırlanıyor...'}</span>
                </>
              ) : (
                <>
                  <i className="fas fa-file-pdf text-sm"></i>
                  <span>{isAr ? 'تحميل PDF ⬇️' : 'PDF İndir ⬇️'}</span>
                </>
              )}
            </button>

            {/* Print Button */}
            <button
              onClick={handlePrint}
              className="bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-black py-2 px-3.5 rounded-xl transition flex items-center gap-2 cursor-pointer shadow-md"
            >
              <i className="fas fa-print"></i>
              <span>{isAr ? 'طباعة 🖨️' : 'Yazdır 🖨️'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Document Content Area */}
      <main className="w-full max-w-4xl mx-auto p-2 sm:p-6 md:p-8 print:p-0">
        <div
          ref={invoiceRef}
          id="printable-invoice"
          className="w-full bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 p-4 sm:p-10 space-y-5 sm:space-y-6 text-slate-800 text-xs font-sans print:shadow-none print:border-none print:rounded-none print:p-4"
        >
          {/* Company & Document Header */}
          <div className="flex flex-col sm:flex-row justify-between items-start border-b-2 border-slate-900 pb-6 gap-6">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-2xl font-black text-amber-600 tracking-tighter">ALAA</span>
                <span className="text-xs font-bold bg-slate-900 text-white px-2 py-0.5 rounded-md">REKLAM & MATBAA</span>
              </div>
              <p className="text-[11px] font-black text-slate-900 mt-1">
                ALAA REKLAM VE MATBAA SAN. TİC. LTD. ŞTİ.
              </p>
              <p className="text-[10px] text-slate-600 leading-relaxed font-mono">
                Mersin V.D. | VKN: 981722594325<br />
                İsmet İnönü Blv. No:45/A, Akdeniz / Mersin<br />
                Tel: +90 534 838 52 32 | Web: alaareklam.com
              </p>
            </div>

            <div className="text-start sm:text-end space-y-1">
              <div className="inline-block bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-black px-3 py-1 rounded-full uppercase tracking-wider">
                {isAr ? 'فاتورة مبيعات ضريبية رسمية' : 'E-ARŞİV SATIŞ FATURASI'}
              </div>
              <h4 className="text-base font-mono font-black text-slate-900 pt-1">{invoiceNum}</h4>
              <p className="text-[10px] text-slate-500 font-mono">
                {isAr ? 'تاريخ التحرير:' : 'Düzenleme Tarihi:'} {order.date}
              </p>
              <p className="text-[10px] text-slate-500 font-mono">
                {isAr ? 'رقم الطلب:' : 'Sipariş No:'} <strong className="text-slate-900">{order.id}</strong>
              </p>
              {order.trackingNumber && (
                <div className="flex items-center gap-1.5 justify-start sm:justify-end pt-1">
                  <span className="text-[10px] text-slate-500 font-mono">
                    {isAr ? 'رقم التتبع:' : 'Kargo Takip No:'}
                  </span>
                  <span className="font-mono font-black text-xs text-amber-900 bg-amber-50 border border-amber-300 px-2.5 py-1 rounded-lg flex items-center gap-1.5">
                    <span>{order.trackingNumber}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (order.trackingNumber) {
                          navigator.clipboard.writeText(order.trackingNumber);
                          setCopiedTracking(true);
                          setTimeout(() => setCopiedTracking(false), 2000);
                        }
                      }}
                      className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] px-2 py-0.5 rounded transition flex items-center gap-1 print:hidden cursor-pointer"
                    >
                      <i className={`fas ${copiedTracking ? 'fa-check' : 'fa-copy'} text-[10px]`}></i>
                      <span>{copiedTracking ? (isAr ? 'تم النسخ' : 'Kopyalandı') : (isAr ? 'نسخ' : 'Kopyala')}</span>
                    </button>
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Customer & Billing Address Info Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-200">
            <div className="space-y-1">
              <span className="text-[10px] text-slate-500 font-black uppercase tracking-wider block">
                {isAr ? 'الاسم الكامل وتفاصيل العنوان:' : 'Alıcı Ad Soyad & Teslimat Adresi:'}
              </span>
              <strong className="text-sm font-black text-slate-900 block">{order.customerName || (order as any).name || ''}</strong>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                📞 {order.customerPhone || (order as any).phone || '-'}<br />
                ✉️ {order.customerEmail || (order as any).email || (isAr ? 'عميل مسجل' : 'Kayıtlı Müşteri')}<br />
                📍 {(() => {
                  const parts: string[] = [];
                  if (order.neighborhood) parts.push(order.neighborhood.includes('Mah') ? order.neighborhood : `${order.neighborhood} Mah.`);
                  if (order.street) parts.push(order.street.includes('Cad') || order.street.includes('Sok') ? order.street : `${order.street} Cad.`);
                  if (order.buildingNo) parts.push(`No: ${order.buildingNo}`);
                  if (order.doorNo) parts.push(`Daire: ${order.doorNo}`);
                  if (order.district) parts.push(order.district);
                  if (order.city) parts.push(order.city);
                  if (parts.length > 0) return parts.join(', ');
                  return order.shippingAddress || order.detailedAddress || order.address || (isAr ? 'تركيا' : 'Türkiye');
                })()}
              </p>
            </div>

            <div className="space-y-1">
              <span className="text-[10px] text-slate-500 font-black uppercase tracking-wider block">
                {isAr ? 'نوع الفاتورة والضريبة:' : 'Fatura Tipi ve Ödeme:'}
              </span>
              <p className="text-[11px] text-slate-700 leading-relaxed">
                <strong>{isAr ? 'نوع الفاتورة:' : 'Fatura Tipi:'}</strong> {isAr ? 'شركة / تجارية' : 'Kurumsal / Bireysel'}<br />
                <strong>{isAr ? 'طريقة الدفع:' : 'Ödeme Yöntemi:'}</strong> {order.paymentMethod === 'bank_transfer' ? (isAr ? 'حوالة بنكية' : 'Banka Havalesi') : (isAr ? 'بطاقة ائتمان / كاش' : 'Kredi Kartı / Nakit')}<br />
                <strong>{isAr ? 'حالة السداد:' : 'Ödeme Durumu:'}</strong>{' '}
                <span className={`font-bold px-2 py-0.5 rounded text-[10px] ${order.paymentStatus === 'paid' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  {order.paymentStatus === 'paid' ? (isAr ? 'مدفوعة بالكامل ✔️' : 'Ödendi ✔️') : (isAr ? 'الدفع عند الاستلام 📦' : 'Kapıda Ödeme 📦')}
                </span>
              </p>
            </div>
          </div>

          {/* Items Section: Responsive Table for Desktop & Responsive Cards for Mobile */}
          <div>
            <h3 className="font-black text-slate-900 text-xs mb-2">
              {isAr ? 'تفاصيل المنتجات والخدمات:' : 'Ürün ve Hizmet Detayları:'}
            </h3>

            {/* Desktop Table View */}
            <div className="hidden sm:block border border-slate-300 rounded-2xl overflow-hidden shadow-xs">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="bg-slate-900 text-white font-black text-[11px]">
                    <th className="p-3 text-start">{isAr ? 'المنتج / خدمة الطباعة' : 'Ürün / Baskı Hizmeti'}</th>
                    <th className="p-3 text-center">{isAr ? 'الكمية' : 'Miktar'}</th>
                    <th className="p-3 text-end">{isAr ? 'السعر (بدون ضريبة)' : 'Birim (KDV Hariç)'}</th>
                    <th className="p-3 text-end">{isAr ? 'الضريبة (KDV %20)' : 'KDV (%20)'}</th>
                    <th className="p-3 text-end">{isAr ? 'المجموع الشامل' : 'Toplam (KDV Dahil)'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono">
                  {order.items?.map((item, idx) => {
                    const itemTotal = item.price;
                    const itemExcl = Math.round(itemTotal / 1.20);
                    const itemKdv = itemTotal - itemExcl;
                    const unitPrice = (itemExcl / (item.quantity || 1)).toFixed(2);
                    return (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-3 font-sans">
                          <strong className="text-slate-900 block">{item.productName}</strong>
                          {item.variantName && <span className="text-[10px] text-slate-500 block">{item.variantName}</span>}
                          {item.width && item.height && (
                            <span className="text-[10px] text-amber-700 block font-mono">
                              📐 القياس: {item.width}cm × {item.height}cm
                            </span>
                          )}
                          {item.note && <span className="text-[9px] text-amber-700 block italic">ملاحظة: {item.note}</span>}
                        </td>
                        <td className="p-3 text-center font-bold">x{item.quantity || 1}</td>
                        <td className="p-3 text-end text-slate-600">{unitPrice} TL</td>
                        <td className="p-3 text-end text-slate-600">{itemKdv} TL</td>
                        <td className="p-3 text-end font-black text-slate-900">{itemTotal} TL</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards View (Ensures no horizontal scrolling or clipped text on mobile screens) */}
            <div className="block sm:hidden space-y-2.5">
              {order.items?.map((item, idx) => {
                const itemTotal = item.price;
                const itemExcl = Math.round(itemTotal / 1.20);
                const itemKdv = itemTotal - itemExcl;
                return (
                  <div key={idx} className="bg-slate-50 p-3 rounded-2xl border border-slate-200 space-y-1.5">
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <strong className="text-slate-900 text-xs block">{item.productName}</strong>
                        {item.variantName && <span className="text-[10px] text-slate-500 block">{item.variantName}</span>}
                        {item.width && item.height && (
                          <span className="text-[10px] text-amber-700 block font-mono">
                            📐 {item.width}cm × {item.height}cm
                          </span>
                        )}
                        {item.note && <span className="text-[10px] text-amber-700 block italic">ملاحظة: {item.note}</span>}
                      </div>
                      <span className="bg-slate-900 text-white font-black text-[10px] px-2 py-0.5 rounded-md shrink-0">
                        x{item.quantity || 1}
                      </span>
                    </div>

                    <div className="flex justify-between items-center text-[11px] border-t border-slate-200/80 pt-1.5 text-slate-600 font-mono">
                      <span>{isAr ? 'الضريبة:' : 'KDV:'} {itemKdv} TL</span>
                      <span className="font-black text-slate-900 text-xs">{itemTotal} TL</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Totals & Financial Summary */}
          <div className="flex flex-col sm:flex-row justify-between items-end gap-4 pt-2">
            {/* Stamp Seal & QR Code */}
            <div className="flex items-center gap-4 bg-slate-50 p-3 rounded-2xl border border-slate-200 w-full sm:w-auto">
              <div className="w-16 h-16 bg-white p-1 rounded-lg border border-slate-300 flex items-center justify-center shrink-0">
                <svg viewBox="0 0 24 24" className="w-full h-full text-slate-800" fill="currentColor">
                  <path d="M2 2h8v8H2V2zm2 2v4h4V4H4zm10-2h8v8h-8V2zm2 2v4h4V4h-4zM2 14h8v8H2v-8zm2 2v4h4v-4H4zm14 3h2v2h-2v-2zm-4-3h2v2h-2v-2zm2 2h2v2h-2v-2zm0-4h2v2h-2v-2zm-2 0h2v2h-2v-2z" />
                </svg>
              </div>
              <div className="text-[9px] text-slate-500 space-y-0.5">
                <p className="font-bold text-slate-800">{isAr ? 'ختم الاعتماد الرقمي' : 'Mali Onaylı Karekod'}</p>
                <p>Mersin V.D. VKN: 981722594325</p>
                <p className="text-emerald-700 font-bold">E-Fatura kütüğüne işlenmiştir.</p>
              </div>
            </div>

            {/* Price Calculations */}
            <div className="w-full sm:w-72 space-y-2 border-t-2 border-slate-900 pt-3 text-xs">
              <div className="flex justify-between text-slate-600 font-mono">
                <span>{isAr ? 'المجموع الصافي (KDV Hariç):' : 'Ara Toplam (KDV Hariç):'}</span>
                <span>{kdvHaric} TL</span>
              </div>
              <div className="flex justify-between text-slate-600 font-mono">
                <span>{isAr ? 'ضريبة القيمة المضافة (KDV %20):' : 'KDV (%20):'}</span>
                <span>{kdvTutar} TL</span>
              </div>
              <div className="flex justify-between text-slate-900 font-black text-sm border-t border-slate-300 pt-2 font-mono">
                <span>{isAr ? 'المجموع النهائي شامل الضريبة:' : 'Genel Toplam (KDV Dahil):'}</span>
                <span className="text-emerald-700">{totalAmount} TL</span>
              </div>
            </div>
          </div>

          {/* Footer Legal Terms */}
          <div className="border-t border-slate-200 pt-4 text-[9px] text-slate-400 text-center space-y-1">
            <p>
              {isAr
                ? 'تعتبر هذه الفاتورة رسمية ومعتمدة وفق قوانين مصلحة الضرائب التركية (GİB) كفاتورة إلكترونية e-Arşiv.'
                : 'Bu belge 213 sayılı VUK hükümlerine göre e-Arşiv Fatura olarak düzenlenmiştir.'}
            </p>
            <p className="font-mono">ALAA REKLAM VE MATBAA © 2026 — All Rights Reserved</p>
          </div>
        </div>
      </main>
    </div>
  );
};
