import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Order, Lang } from '../types';
import { useCompanyProfile } from '../utils/companyProfile';

interface ShippingLabelModalProps {
  order: Order;
  lang: Lang;
  onClose: () => void;
  onUpdateTracking?: (carrier: string, trackingNum: string) => void;
}

export const ShippingLabelModal: React.FC<ShippingLabelModalProps> = ({
  order,
  lang,
  onClose,
  onUpdateTracking
}) => {
  const isAr = lang === 'ar';
  const company = useCompanyProfile();

  const getCarrierPrefix = (c: string) => {
    if (c === 'Yurtiçi') return 'YURT-';
    if (c === 'MNG') return 'MNG-';
    if (c === 'PTT') return 'PTT-';
    if (c === 'Özel Dağıtım' || c === 'Internal' || c === 'Driver') return 'LOCAL-';
    return 'ARAS-';
  };

  const initialCarrier = order.shippingCarrier || 'Aras';
  const [carrier, setCarrier] = useState<string>(initialCarrier);
  const [labelSize, setLabelSize] = useState<'thermal' | 'a6' | 'a4'>('thermal');

  const [trackingNumber, setTrackingNumber] = useState<string>(() => {
    if (order.trackingNumber) return order.trackingNumber;
    const cleanDigits = order.id.replace(/[^0-9]/g, '').slice(0, 8) || Math.floor(10000000 + Math.random() * 90000000).toString();
    return `${getCarrierPrefix(initialCarrier)}${cleanDigits}`;
  });

  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const previewBarcodeRef = useRef<SVGSVGElement | null>(null);
  const printBarcodeRef = useRef<SVGSVGElement | null>(null);

  // Address validation: don't allow printing fake addresses
  const hasValidDistrict = Boolean(order.district && order.district.trim() !== '');
  const hasValidCity = Boolean(order.city && order.city.trim() !== '');
  const isAddressComplete = hasValidDistrict && hasValidCity;

  // Handle carrier switch with dynamic prefix
  const handleCarrierChange = (newCarrier: string) => {
    setCarrier(newCarrier);
    const oldPrefix = getCarrierPrefix(carrier);
    const newPrefix = getCarrierPrefix(newCarrier);
    if (trackingNumber.startsWith(oldPrefix)) {
      setTrackingNumber(trackingNumber.replace(oldPrefix, newPrefix));
    }
  };

  // Generate real Code 128 Barcodes lazily
  useEffect(() => {
    if (!trackingNumber.trim()) return;
    let cancelled = false;
    import('jsbarcode')
      .then((mod) => {
        if (cancelled) return;
        const JsBarcode: any = (mod as any).default || mod;
        if (previewBarcodeRef.current) {
          try {
            JsBarcode(previewBarcodeRef.current, trackingNumber.trim(), {
              format: 'CODE128',
              lineColor: '#000000',
              width: 2,
              height: 48,
              displayValue: true,
              font: 'monospace',
              fontSize: 11,
              textMargin: 3,
              margin: 0
            });
          } catch (err) {
            console.warn('Failed to render preview barcode:', err);
          }
        }

        if (printBarcodeRef.current) {
          try {
            JsBarcode(printBarcodeRef.current, trackingNumber.trim(), {
              format: 'CODE128',
              lineColor: '#000000',
              width: 2,
              height: 52,
              displayValue: true,
              font: 'monospace',
              fontSize: 12,
              textMargin: 3,
              margin: 0
            });
          } catch (err) {
            console.warn('Failed to render print barcode:', err);
          }
        }
      })
      .catch((err) => console.warn('Failed to load jsbarcode:', err));
    return () => {
      cancelled = true;
    };
  }, [trackingNumber]);

  // Generate real local QR code for live tracking lazily
  useEffect(() => {
    let cancelled = false;
    const cleanId = order.id.replace('#', '');
    const trackingUrl = `https://alaareklam.com/#/tracking?order=${encodeURIComponent(cleanId)}`;
    import('qrcode')
      .then((QRCode) => {
        if (cancelled) return;
        return QRCode.toDataURL(trackingUrl, {
          width: 128,
          margin: 1,
          color: {
            dark: '#000000',
            light: '#ffffff'
          }
        });
      })
      .then((dataUrl) => {
        if (!cancelled && dataUrl) setQrDataUrl(dataUrl);
      })
      .catch((err) => console.warn('Local QR generation error:', err));
    return () => {
      cancelled = true;
    };
  }, [order.id]);

  const handlePrint = () => {
    if (!isAddressComplete) return;

    if (onUpdateTracking) {
      onUpdateTracking(carrier, trackingNumber);
    }

    // Trigger print
    window.print();
  };

  const getPageStyle = () => {
    if (labelSize === 'thermal') {
      return '@page { size: 100mm 150mm; margin: 4mm; }';
    }
    if (labelSize === 'a6') {
      return '@page { size: 105mm 148mm; margin: 5mm; }';
    }
    return '@page { size: 210mm 297mm; margin: 10mm; }';
  };

  // Reusable label body
  const renderLabelContent = (barcodeSvgRef: React.RefObject<SVGSVGElement | null>) => (
    <div 
      className="border-2 border-black rounded-2xl p-4 bg-white text-slate-900 space-y-3.5 print:border-2 print:border-black print:rounded-none print:p-3 print:m-0 print:w-full"
      style={{ fontFamily: 'sans-serif' }}
    >
      {/* Label Header */}
      <div className="flex items-center justify-between border-b-2 border-black pb-2.5">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 bg-black text-white rounded-lg flex items-center justify-center font-black text-lg">
            AR
          </div>
          <div className="text-start">
            <h2 className="font-extrabold text-xs tracking-tight text-black uppercase">
              {company.legalName}
            </h2>
            <p className="text-[11px] text-slate-700 font-bold">
              {isAr ? company.addressAr : company.addressTr} | Tel: {company.phone}
            </p>
          </div>
        </div>
        <div className="text-end">
          <span className="inline-block bg-black text-white font-black text-xs px-2.5 py-1 rounded uppercase tracking-wider">
            {carrier} KARGO
          </span>
          <p className="text-[11px] font-mono text-slate-700 font-bold mt-0.5">
            Ref: #{order.id}
          </p>
        </div>
      </div>

      {/* Barcode Section: Real Code 128 */}
      <div className="bg-slate-50 p-2 rounded-xl border border-slate-300 flex items-center justify-center">
        <svg ref={barcodeSvgRef} className="max-w-full h-auto" />
      </div>

      {/* Recipient Box */}
      <div className="border-2 border-black rounded-xl p-3 space-y-1.5 bg-slate-50/50">
        <div className="flex items-center justify-between border-b border-slate-300 pb-1.5">
          <span className="text-[11px] font-black uppercase tracking-wider text-slate-600">
            {isAr ? 'بيانات المستلم (ALICI):' : 'ALICI BİLGİLERİ (DELIVERY TO):'}
          </span>
          <span className="text-xs font-black bg-orange-100 text-orange-900 px-2 py-0.5 rounded border border-orange-300">
            {order.paymentStatus === 'paid' ? (isAr ? 'مدفوع بالكامل ✔️' : 'ÖDENDİ ✔️') : (isAr ? 'دفع عند الاستلام 💵' : 'KAPIDA ÖDEME 💵')}
          </span>
        </div>

        <div className="space-y-1 text-start">
          <h3 className="text-sm sm:text-base font-black text-black">
            👤 {order.customerName}
          </h3>
          <p className="text-xs sm:text-sm font-bold text-black font-mono flex items-center gap-1.5">
            <span>📞</span> <span dir="ltr" className="inline-block">{order.customerPhone}</span>
          </p>
          <p className="text-xs font-semibold text-slate-800 leading-relaxed pt-1 border-t border-slate-200">
            📍 {order.detailedAddress || `${order.neighborhood || ''} ${order.street || ''} No:${order.buildingNo || ''}/${order.doorNo || ''}`}
          </p>
          <p className="text-sm font-black text-black uppercase pt-0.5">
            🏛️ {order.district} / {order.city}
          </p>
        </div>
      </div>

      {/* Package Contents Summary & Local QR Code */}
      <div className="grid grid-cols-3 gap-3 items-center pt-1 text-start">
        <div className="col-span-2 space-y-1">
          <span className="text-[11px] font-black text-slate-500 uppercase block">
            {isAr ? 'محتويات الطرد:' : 'Paket İçeriği:'}
          </span>
          <div className="text-xs text-slate-800 font-bold space-y-0.5 max-h-16 overflow-hidden">
            {order.items?.map((it, i) => (
              <div key={i} className="truncate">
                • {it.quantity}x {it.productName}
              </div>
            ))}
          </div>
        </div>

        {/* Local QR Code Box */}
        <div className="text-center flex flex-col items-center justify-center p-2 bg-white border border-slate-300 rounded-lg">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="Tracking QR Code"
              className="w-14 h-14"
              loading="eager"
             decoding="async" width={56} height={56}/>
          ) : (
            <div className="w-14 h-14 bg-slate-100 flex items-center justify-center text-[11px]">QR</div>
          )}
          <span className="text-[11px] font-mono text-slate-700 font-bold mt-1">
            SCAN TO TRACK
          </span>
        </div>
      </div>

      {/* Bottom Footer Note */}
      <div className="border-t border-slate-300 pt-2 flex items-center justify-between text-[11px] text-slate-500 font-medium">
        <span>{isAr ? `تاريخ الشحن: ${new Date().toLocaleDateString('ar-EG-u-nu-latn')}` : `Kargo Tarihi: ${new Date().toLocaleDateString('tr-TR')}`}</span>
        <span>{isAr ? 'طبع بواسطة نظام Alaareklam CRM' : 'Alaareklam CRM ile yazdırıldı'}</span>
      </div>
    </div>
  );

  return (
    <>
      {/* Interactive Modal */}
      <div className="fixed inset-0 z-[999999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-fade-in print:hidden">
        <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-5 my-auto max-h-[90vh] overflow-y-auto custom-scrollbar">
          
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center font-black text-lg">
                🖨️
              </div>
              <div className="text-start">
                <h3 className="font-black text-slate-800 text-base">
                  {isAr ? 'طباعة بوليسة الشحن وملصق الطرد' : 'Kargo Barkod ve Teslimat Etiketi'}
                </h3>
                <p className="text-xs text-slate-500 font-medium">
                  {isAr ? `الطلب #${order.id} - جاهز للطباعة بدقة Code 128 و QR` : `Sipariş #${order.id} - Yazdırmaya Hazır Etiket`}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition font-black cursor-pointer"
            >
              ✕
            </button>
          </div>

          {/* Missing Address Warning */}
          {!isAddressComplete && (
            <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 text-rose-900 space-y-1 text-start">
              <div className="flex items-center gap-2 font-black text-sm text-rose-700">
                <i className="fas fa-exclamation-triangle"></i>
                <span>{isAr ? '⚠️ العنوان ناقص!' : '⚠️ Eksik Teslimat Adresi!'}</span>
              </div>
              <p className="text-xs text-rose-800 leading-relaxed">
                {isAr 
                  ? 'لا يمكن طباعة الملصق لأن بيانات الحي والمدينة غير مكتملة في الطلب. يرجى تعديل عنوان الزبون أولاً لتفادي ضياع الشحنة.' 
                  : 'Siparişte ilçe veya il bilgisi eksik olduğu için etiket yazdırılamaz. Lütfen önce sipariş adresini tamamlayın.'}
              </p>
            </div>
          )}

          {/* Size & Carrier Controls */}
          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-start">
            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                {isAr ? 'شركة الشحن:' : 'Kargo Firması:'}
              </label>
              <select
                value={carrier}
                onChange={(e) => handleCarrierChange(e.target.value)}
                className="w-full text-xs font-bold bg-white border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-orange-500 outline-none cursor-pointer"
              >
                <option value="Aras">Aras Kargo 🚚</option>
                <option value="Yurtiçi">Yurtiçi Kargo 🚚</option>
                <option value="MNG">MNG Kargo 🚚</option>
                <option value="PTT">PTT Kargo 📦</option>
                <option value="Özel Dağıtım">{isAr ? 'توصيل محلي مباشر (مرسين) 🛵' : 'Mersin Yerel Hızlı Teslimat 🛵'}</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                {isAr ? 'مقاس الورق / الملصق:' : 'Yazdırma Boyutu:'}
              </label>
              <select
                value={labelSize}
                onChange={(e) => setLabelSize(e.target.value as any)}
                className="w-full text-xs font-bold bg-white border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-orange-500 outline-none cursor-pointer"
              >
                <option value="thermal">{isAr ? 'طابعة حرارية (100x150 mm) 🖨️' : 'Termal Etiket (100x150 mm) 🖨️'}</option>
                <option value="a6">A6 (105x148 mm)</option>
                <option value="a4">A4 (210x297 mm)</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-slate-700 block mb-1">
                {isAr ? 'رقم التتبع الباركود:' : 'Takip No:'}
              </label>
              <input
                type="text"
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                className="w-full text-xs font-mono font-bold bg-white border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-orange-500 outline-none"
              />
            </div>
          </div>

          {/* Visual Preview Container */}
          <div className="rounded-2xl border border-slate-200 p-2 bg-slate-100">
            {renderLabelContent(previewBarcodeRef)}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-100 transition cursor-pointer"
            >
              {isAr ? 'إلغاء' : 'İptal'}
            </button>
            
            <button
              type="button"
              onClick={handlePrint}
              disabled={!isAddressComplete}
              className={`px-6 py-2.5 rounded-xl text-white font-black text-xs shadow-lg transition flex items-center gap-2 cursor-pointer ${
                isAddressComplete 
                  ? 'bg-orange-600 hover:bg-orange-700 shadow-orange-500/20 active:scale-95' 
                  : 'bg-slate-400 cursor-not-allowed opacity-60'
              }`}
            >
              <i className="fas fa-print"></i>
              <span>{isAr ? 'طباعة البوليسة الآن 🖨️' : 'Etiketi Yazdır 🖨️'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Portaled Print Container Attached to Document Body */}
      {createPortal(
        <div id="printable-shipping-label-portal" className="hidden print:block print:w-full">
          {renderLabelContent(printBarcodeRef)}
        </div>,
        document.body
      )}

      {/* Clean Embedded Print CSS with Size Support */}
      <style>{`
        @media print {
          ${getPageStyle()}
          body * {
            visibility: hidden !important;
          }
          #printable-shipping-label-portal, #printable-shipping-label-portal * {
            visibility: visible !important;
          }
          #printable-shipping-label-portal {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
          }
        }
      `}</style>
    </>
  );
};
