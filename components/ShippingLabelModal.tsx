import React, { useState } from 'react';
import { Order, Lang } from '../types';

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
  const [carrier, setCarrier] = useState<string>(order.shippingCarrier || 'Aras');
  const [trackingNumber, setTrackingNumber] = useState<string>(
    order.trackingNumber || `ARAS-${order.id.replace(/[^0-9]/g, '').slice(0, 8) || Math.floor(10000000 + Math.random() * 90000000)}`
  );

  const handlePrint = () => {
    if (onUpdateTracking) {
      onUpdateTracking(carrier, trackingNumber);
    }
    window.print();
  };

  // Generate SVG Barcode lines based on string
  const renderBarcodeSVG = (text: string) => {
    const bars: boolean[] = [];
    const hash = text.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
    
    // Guard patterns
    bars.push(true, false, true, false);
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      const pattern = [(code % 2 === 0), (code % 3 === 0), (code % 5 !== 0), (code % 7 === 0), (code % 4 === 0)];
      bars.push(...pattern, false);
    }
    bars.push(true, false, true, true, false, true);

    return (
      <svg className="w-full h-14" viewBox="0 0 300 60" preserveAspectRatio="none">
        <rect width="300" height="60" fill="white" />
        {bars.map((isBar, idx) => {
          const width = 300 / bars.length;
          return isBar ? (
            <rect key={idx} x={idx * width} y={0} width={width * 0.85} height={50} fill="black" />
          ) : null;
        })}
        <text x="150" y="58" textAnchor="middle" fontSize="10" fontFamily="monospace" fontWeight="bold" fill="#000">
          *{text}*
        </text>
      </svg>
    );
  };

  return (
    <div className="fixed inset-0 z-[999999] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-fadeIn">
      {/* Modal Card */}
      <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-5 print:shadow-none print:p-0 print:border-none my-auto max-h-[90vh] overflow-y-auto custom-scrollbar">
        
        {/* Header Actions (Hidden in Print) */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 print:hidden">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center font-black text-lg">
              🖨️
            </div>
            <div>
              <h3 className="font-black text-slate-800 text-base">
                {lang === 'ar' ? 'طباعة بوليسة الشحن وملصق الطرد' : 'Kargo Barkod ve Teslimat Etiketi'}
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                {lang === 'ar' ? `الطلب #${order.id} - جاهز للطباعة على طابعة الملصقات الحرارية` : `Sipariş #${order.id} - Yazdırmaya Hazır Etiket`}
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

        {/* Carrier Controls (Hidden in Print) */}
        <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 print:hidden">
          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1">
              {lang === 'ar' ? 'شركة الشحن الناقلة:' : 'Kargo Firması:'}
            </label>
            <select
              value={carrier}
              onChange={(e) => setCarrier(e.target.value)}
              className="w-full text-xs font-bold bg-white border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-orange-500 outline-none"
            >
              <option value="Aras">Aras Kargo 🚚</option>
              <option value="Yurtiçi">Yurtiçi Kargo 🚚</option>
              <option value="MNG">MNG Kargo 🚚</option>
              <option value="PTT">PTT Kargo 📦</option>
              <option value="Alaa Express">Alaa Express (توصيل خاص) 🛵</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-bold text-slate-700 block mb-1">
              {lang === 'ar' ? 'رقم التتبع البار كود:' : 'Takip / Takip No:'}
            </label>
            <input
              type="text"
              value={trackingNumber}
              onChange={(e) => setTrackingNumber(e.target.value)}
              className="w-full text-xs font-mono font-bold bg-white border border-slate-300 rounded-xl p-2.5 focus:ring-2 focus:ring-orange-500 outline-none"
            />
          </div>
        </div>

        {/* PRINTABLE SHIPPING LABEL CONTAINER */}
        <div 
          id="printable-shipping-label"
          className="border-2 border-slate-900 rounded-2xl p-5 bg-white text-slate-900 space-y-4 print:border-2 print:border-black print:rounded-none print:p-4 print:m-0 print:w-full"
          style={{ fontFamily: 'sans-serif' }}
        >
          {/* Label Header */}
          <div className="flex items-center justify-between border-b-2 border-black pb-3">
            <div className="flex items-center gap-2">
              <div className="w-10 h-10 bg-black text-white rounded-lg flex items-center justify-center font-black text-xl">
                AR
              </div>
              <div>
                <h2 className="font-extrabold text-sm tracking-tight text-black uppercase">
                  Alaa Reklam & Matbaa
                </h2>
                <p className="text-[10px] text-slate-700 font-bold">
                  Mersin, Turkey | Tel: +90 534 853 43 00
                </p>
              </div>
            </div>
            <div className="text-end">
              <span className="inline-block bg-black text-white font-black text-xs px-3 py-1 rounded uppercase tracking-wider">
                {carrier} KARGO
              </span>
              <p className="text-[9px] font-mono text-slate-600 mt-0.5">
                Ref: #{order.id}
              </p>
            </div>
          </div>

          {/* Barcode Section */}
          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-300 text-center">
            {renderBarcodeSVG(trackingNumber)}
          </div>

          {/* Recipient Box (Large clear font for courier driver) */}
          <div className="border-2 border-black rounded-xl p-3.5 space-y-2 bg-slate-50/50">
            <div className="flex items-center justify-between border-b border-slate-300 pb-1.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                {lang === 'ar' ? 'بيانات المستلم (المستلم):' : 'ALICI BİLGİLERİ (DELIVERY TO):'}
              </span>
              <span className="text-xs font-black bg-orange-100 text-orange-900 px-2 py-0.5 rounded border border-orange-300">
                {order.paymentStatus === 'paid' ? (lang === 'ar' ? 'مدفوع بالكامل ✔️' : 'ÖDENDİ ✔️') : (lang === 'ar' ? 'دفع عند الاستلام 💵' : 'KAPIDA ÖDEME 💵')}
              </span>
            </div>

            <div className="space-y-1 text-start">
              <h3 className="text-base font-black text-black">
                👤 {order.customerName}
              </h3>
              <p className="text-sm font-bold text-black font-mono flex items-center gap-1.5">
                <span>📞</span> <span dir="ltr" className="inline-block">{order.customerPhone}</span>
              </p>
              <p className="text-xs font-semibold text-slate-800 leading-relaxed pt-1 border-t border-slate-200">
                📍 {order.detailedAddress || `${order.neighborhood || ''} ${order.street || ''} No:${order.buildingNo || ''}/${order.doorNo || ''}`}
              </p>
              <p className="text-sm font-black text-black uppercase pt-0.5">
                🏛️ {order.district || 'Fatih'} / {order.city || 'Mersin'}
              </p>
            </div>
          </div>

          {/* Package Contents Summary & QR Code */}
          <div className="grid grid-cols-3 gap-3 items-center pt-1 text-start">
            <div className="col-span-2 space-y-1">
              <span className="text-[10px] font-black text-slate-500 uppercase block">
                {lang === 'ar' ? 'محتويات الطرد:' : 'Paket İçeriği:'}
              </span>
              <div className="text-xs text-slate-800 font-bold space-y-0.5 max-h-16 overflow-hidden">
                {order.items?.map((it, i) => (
                  <div key={i} className="truncate">
                    • {it.quantity}x {it.productName}
                  </div>
                ))}
              </div>
            </div>

            {/* QR Code tracking box */}
            <div className="text-center flex flex-col items-center justify-center p-2 bg-white border border-slate-300 rounded-lg">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=https://alaareklam.com/?tracking=${order.id}`}
                alt="Tracking QR"
                className="w-14 h-14" loading="lazy" decoding="async" />
              <span className="text-[8px] font-mono text-slate-600 font-bold mt-1">
                SCAN TO TRACK
              </span>
            </div>
          </div>

          {/* Bottom Footer Note */}
          <div className="border-t border-slate-300 pt-2 flex items-center justify-between text-[9px] text-slate-500 font-medium">
            <span>تاريخ الشحن: {new Date().toLocaleDateString('tr-TR')}</span>
            <span>طبع بواسطة نظام Alaareklam CRM</span>
          </div>
        </div>

        {/* Action Buttons (Hidden in Print) */}
        <div className="flex items-center justify-end gap-3 pt-2 print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-slate-100 transition cursor-pointer"
          >
            {lang === 'ar' ? 'إلغاء' : 'İptal'}
          </button>
          
          <button
            type="button"
            onClick={handlePrint}
            className="px-6 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-black text-xs shadow-lg shadow-orange-500/20 transition flex items-center gap-2 cursor-pointer"
          >
            <i className="fas fa-print"></i>
            <span>{lang === 'ar' ? 'طباعة البوليسة الآن 🖨️' : 'Etiketi Yazdır 🖨️'}</span>
          </button>
        </div>

      </div>

      {/* Embedded CSS for clean thermal printing */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #printable-shipping-label, #printable-shipping-label * {
            visibility: visible;
          }
          #printable-shipping-label {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            margin: 0;
            padding: 15px;
            border: 2px solid black !important;
          }
        }
      `}</style>
    </div>
  );
};
