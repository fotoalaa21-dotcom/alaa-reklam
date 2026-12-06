import React, { useEffect, useState, useRef } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { isFirestoreQuotaError, warnFirestoreQuotaOnce } from '../firebaseService';
import { db } from '../firebase';
import { Order, Lang } from '../types';
import { authFetch } from '../utils/authFetch';

interface DriverTrackPageProps {
  lang: Lang;
  orderId: string;
}

export const DriverTrackPage: React.FC<DriverTrackPageProps> = ({ lang, orderId }) => {
  const [order, setOrder] = useState<Order | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isTracking, setIsTracking] = useState(false);
  const [currentCoords, setCurrentCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [lastUpdateTime, setLastUpdateTime] = useState<string | null>(null);
  const [showSignatureModal, setShowSignatureModal] = useState(false);
  const [showSuccessDialog, setShowSuccessDialog] = useState(false);
  const [copied, setCopied] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const lastUpdateRef = useRef<number>(0);

  const initCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Set canvas dimensions based on client bounding rect
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width || 400;
    canvas.height = 200;

    // Fill white background for signature saving
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  useEffect(() => {
    if (showSignatureModal) {
      const timer = setTimeout(() => {
        initCanvas();
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [showSignatureModal]);

  const getEventCoords = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>, canvas: HTMLCanvasElement) => {
    const rect = canvas.getBoundingClientRect();
    if ('touches' in e) {
      if (e.touches.length === 0) return { x: 0, y: 0 };
      return {
        x: e.touches[0].clientX - rect.left,
        y: e.touches[0].clientY - rect.top
      };
    } else {
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top
      };
    }
  };

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setIsDrawing(true);
    const coords = getEventCoords(e, canvas);
    ctx.beginPath();
    ctx.moveTo(coords.x, coords.y);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (e.cancelable) {
      e.preventDefault();
    }

    const coords = getEventCoords(e, canvas);
    ctx.lineTo(coords.x, coords.y);
    ctx.strokeStyle = '#18181b'; // Deep slate ink
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  // Subscribe to order data in real-time
  useEffect(() => {
    setIsLoading(true);
    const orderRef = doc(db, 'orders', orderId);
    const unsubscribe = onSnapshot(orderRef, (docSnap) => {
      setIsLoading(false);
      if (docSnap.exists()) {
        setOrder(docSnap.data() as Order);
      } else {
        setErrorMsg(lang === 'ar' ? '⚠️ الطلب غير موجود.' : '⚠️ Sipariş bulunamadı.');
      }
    }, (err) => {
      setIsLoading(false);
      if (isFirestoreQuotaError(err)) {
        warnFirestoreQuotaOnce('driver-track-order');
        setErrorMsg(lang === 'ar' ? '⚠️ تم الوصول للحد اليومي لقاعدة البيانات مؤقتاً.' : '⚠️ Veritabanı günlük okuma sınırına geçici olarak ulaşıldı.');
      } else {
        setErrorMsg(lang === 'ar' ? '❌ خطأ أثناء جلب تفاصيل الطلب.' : '❌ Sipariş bilgileri alınırken hata oluştu.');
        console.error(err);
      }
    });

    return () => {
      unsubscribe();
      stopTracking();
    };
  }, [orderId, lang]);

  const startTracking = () => {
    if (!navigator.geolocation) {
      setErrorMsg(lang === 'ar' ? '❌ نظام تحديد المواقع غير مدعوم في هذا المتصفح.' : '❌ Geolocation bu tarayıcı tarafından desteklenmiyor.');
      return;
    }

    setErrorMsg(null);
    setIsTracking(true);

    // Request high accuracy location
    const options = {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 10000
    };

    const success = async (position: GeolocationPosition) => {
      const { latitude, longitude } = position.coords;
      setCurrentCoords({ lat: latitude, lng: longitude });

      const now = Date.now();
      // Throttling: only update Firestore if at least 10 seconds (10000 ms) have passed since the last update
      if (now - lastUpdateRef.current >= 10000) {
        lastUpdateRef.current = now;
        try {
          const timestamp = new Date().toISOString();
          await authFetch(`/api/orders/${orderId}/update-status`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              liveLocation: {
                lat: latitude,
                lng: longitude,
                lastUpdated: timestamp
              },
              status: 'delivery'
            })
          });

          setLastUpdateTime(timestamp ? new Date(timestamp).toLocaleTimeString('en-US') : new Date().toLocaleTimeString('en-US'));
        } catch (dbErr) {
          console.error("Failed to update driver liveLocation in Firestore:", dbErr);
        }
      }
    };

    const error = (err: GeolocationPositionError) => {
      console.error("GPS Tracking error:", err);
      let msg = '';
      if (err.code === err.PERMISSION_DENIED) {
        msg = lang === 'ar' ? '❌ يرجى السماح للموقع الجغرافي بالعمل لتفعيل التتبع.' : '❌ Lütfen takip için konum izni verin.';
      } else {
        msg = lang === 'ar' ? `⚠️ عطل في إشارة GPS (${err.message})` : `⚠️ GPS sinyal hatası (${err.message})`;
      }
      setErrorMsg(msg);
      setIsTracking(false);
    };

    // Watch position in real-time
    watchIdRef.current = navigator.geolocation.watchPosition(success, error, options);
  };

  const stopTracking = () => {
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setIsTracking(false);
  };

  const handleToggleTracking = () => {
    if (isTracking) {
      stopTracking();
    } else {
      startTracking();
    }
  };

  const handleArrived = async () => {
    try {
      await authFetch(`/api/orders/${orderId}/update-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          driverArrived: true
        })
      });

      setSuccessMsg(lang === 'ar' ? '📍 تم إرسال إشعار "السائق خارج المنزل" للعميل بنجاح!' : '📍 "Kurye Kapıda" bildirimi müşteriye başarıyla gönderildi!');
      setTimeout(() => setSuccessMsg(null), 6000);
    } catch (err) {
      console.error("Failed to send arrival notice:", err);
      setErrorMsg(lang === 'ar' ? '❌ فشل في إرسال إشعار الوصول.' : '❌ Varış bildirimi gönderilemedi.');
    }
  };

  const handleCompleteDelivery = async () => {
    let signatureBase64 = '';
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        signatureBase64 = canvas.toDataURL('image/png');
      } catch (canvasErr) {
        console.error("Failed to extract data URL from canvas:", canvasErr);
      }
    }

    stopTracking();
    try {
      await authFetch(`/api/orders/${orderId}/update-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: 'delivered',
          liveLocation: null,
          driverArrived: null,
          paymentStatus: 'paid',
          signatureImage: signatureBase64 || null
        })
      });

      setShowSignatureModal(false);
      setShowSuccessDialog(true);
      setSuccessMsg(lang === 'ar' ? '✅ تم إكمال وتوصيل الطلب وحفظ التوقيع بنجاح!' : '✅ Teslimat ve imza başarıyla tamamlandı! GPS konumu temizlendi.');
      setTimeout(() => setSuccessMsg(null), 6000);

      // Trigger standard order-placed reload event
      window.dispatchEvent(new Event('order-placed'));
    } catch (err) {
      console.error("Failed to update delivery to completed:", err);
      setErrorMsg(lang === 'ar' ? '❌ فشل في تحديث حالة التوصيل.' : '❌ Teslimat durumu güncellenemedi.');
    }
  };

  if (isLoading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-12 px-4 text-center">
        <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="text-slate-500 text-sm font-bold">
          {lang === 'ar' ? 'جاري جلب تفاصيل الطلب للشحن...' : 'Sipariş detayları yükleniyor...'}
        </p>
      </div>
    );
  }

  if (errorMsg && !order) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center py-12 px-4 text-center max-w-md mx-auto space-y-4">
        <div className="w-16 h-16 bg-rose-50 text-rose-500 rounded-full flex items-center justify-center text-3xl">⚠️</div>
        <p className="text-slate-700 font-bold text-sm">{errorMsg}</p>
      </div>
    );
  }

  if (!order) return null;

  return (
    <div className="flex-grow bg-slate-50 px-4 py-6 md:py-10 font-sans max-w-xl mx-auto w-full">
      {/* Upper Card Header */}
      <div className="bg-white rounded-3xl border border-slate-100 p-5 md:p-6 shadow-sm space-y-4 mb-4">
        <div className="flex items-center justify-between">
          <span className="text-[10px] bg-slate-100 text-slate-600 px-3 py-1 rounded-full font-black tracking-wider uppercase">
            {lang === 'ar' ? 'كابتن التوصيل 🛵' : 'Kurye Paneli 🛵'}
          </span>
          <span className={`text-[10px] px-3 py-1 rounded-full font-black uppercase ${
            order.status === 'delivered' ? 'bg-emerald-50 text-emerald-700' :
            order.status === 'delivery' ? 'bg-blue-50 text-blue-700 animate-pulse' :
            'bg-amber-50 text-amber-700'
          }`}>
            {order.status === 'delivered' ? (lang === 'ar' ? 'تم التوصيل' : 'Teslim Edildi') :
             order.status === 'delivery' ? (lang === 'ar' ? 'جاري التوصيل الآن' : 'Dağıtımda') :
             (lang === 'ar' ? 'جاهز للتوصيل' : 'Teslimata Hazır')}
          </span>
        </div>

        <div>
          <h2 className="text-sm text-slate-400 font-bold">
            {lang === 'ar' ? 'رقم الطلب' : 'Sipariş No'}
          </h2>
          <p className="text-lg font-black text-slate-800 font-mono">#{order.id.substring(0, 10).toUpperCase()}</p>
        </div>

        <div className="border-t border-slate-50 pt-3 grid grid-cols-2 gap-4 text-start">
          <div>
            <span className="text-[10px] text-slate-400 font-bold block">{lang === 'ar' ? 'العميل' : 'Alıcı'}</span>
            <span className="text-xs font-black text-slate-800 block truncate">{order.customerName}</span>
          </div>
          <div>
            <span className="text-[10px] text-slate-400 font-bold block">{lang === 'ar' ? 'الهاتف' : 'Telefon'}</span>
            <a href={`tel:${order.customerPhone}`} className="text-xs font-black text-blue-600 block hover:underline">
              {order.customerPhone}
            </a>
          </div>
        </div>

        <div className="border-t border-slate-50 pt-3 text-start">
          <span className="text-[10px] text-slate-400 font-bold block">{lang === 'ar' ? '📍 عنوان التسليم' : '📍 Teslimat Adresi'}</span>
          <p className="text-xs font-medium text-slate-700 mt-0.5 leading-relaxed">
            {order.city} / {order.district} {order.neighborhood && `/ ${order.neighborhood}`}
            <br />
            <span className="text-slate-500 text-[11px] font-normal italic block mt-1 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
              {order.detailedAddress || order.street || (lang === 'ar' ? 'لا يوجد تفاصيل إضافية للعنوان' : 'Detaylı adres belirtilmemiş')}
            </span>
          </p>
        </div>

        {order.note && (
          <div className="bg-amber-50/50 border border-amber-200/40 rounded-2xl p-3 text-start">
            <span className="text-[10px] text-amber-800 font-black block">📝 {lang === 'ar' ? 'ملاحظة العميل:' : 'Müşteri Notu:'}</span>
            <span className="text-xs text-slate-600 mt-1 block">{order.note}</span>
          </div>
        )}
      </div>

      {/* Geolocation Control Card */}
      <div className="bg-white rounded-3xl border border-slate-100 p-5 shadow-sm space-y-4 mb-4">
        <h3 className="text-xs font-black text-slate-800 text-start">
          {lang === 'ar' ? '📡 لوحة تحكم التتبع والموقع' : '📡 Canlı Konum ve Takip Paneli'}
        </h3>

        {errorMsg && (
          <div className="p-3 bg-rose-50 border border-rose-100 rounded-2xl text-rose-800 text-[11px] font-bold text-start flex items-start gap-2">
            <i className="fas fa-exclamation-circle mt-0.5 shrink-0"></i>
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-2xl text-emerald-800 text-[11px] font-bold text-start flex items-start gap-2">
            <i className="fas fa-check-circle mt-0.5 shrink-0 text-emerald-600"></i>
            <span>{successMsg}</span>
          </div>
        )}

        {/* Live Diagnostics */}
        <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-100 text-start">
          <div>
            <span className="text-[11px] text-slate-400 font-bold block">{lang === 'ar' ? 'حالة التتبع' : 'Takip Durumu'}</span>
            <div className="flex items-center gap-1.5 mt-1">
              <span className={`w-2 h-2 rounded-full ${isTracking ? 'bg-emerald-500 animate-ping' : 'bg-slate-300'}`}></span>
              <span className="text-xs font-black text-slate-800">
                {isTracking ? (lang === 'ar' ? 'نشط' : 'Aktif') : (lang === 'ar' ? 'متوقف' : 'Durduruldu')}
              </span>
            </div>
          </div>
          <div>
            <span className="text-[11px] text-slate-400 font-bold block">{lang === 'ar' ? 'آخر مزامنة' : 'Son Senkronizasyon'}</span>
            <span className="text-xs font-black text-slate-800 block mt-1">
              {lastUpdateTime || '--:--:--'}
            </span>
          </div>

          {currentCoords && (
            <div className="col-span-2 border-t border-slate-200/50 pt-2.5 mt-1">
              <span className="text-[11px] text-slate-400 font-bold block">{lang === 'ar' ? 'إحداثيات GPS الحالية' : 'Mevcut GPS Koordinatları'}</span>
              <span className="text-xs font-mono text-slate-600 block mt-0.5">
                Lat: {currentCoords.lat.toFixed(6)}, Lng: {currentCoords.lng.toFixed(6)}
              </span>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col gap-3.5 pt-2">
          {order.status !== 'delivered' ? (
            <>
              {/* Button 1: Start/Stop Tracking Toggle */}
              <button
                type="button"
                onClick={handleToggleTracking}
                className={`w-full py-4 px-4 rounded-2xl font-black text-sm transition duration-300 flex items-center justify-center gap-2.5 cursor-pointer shadow-md ${
                  isTracking 
                    ? 'bg-amber-500 hover:bg-amber-600 text-white shadow-amber-500/10' 
                    : 'bg-slate-900 hover:bg-slate-900 text-white shadow-slate-200'
                }`}
              >
                <i className={`fas ${isTracking ? 'fa-pause-circle' : 'fa-play-circle'} text-base`}></i>
                <span>
                  {isTracking 
                    ? (lang === 'ar' ? 'إيقاف التتبع مؤقتاً ⏸️' : 'Takibi Duraklat ⏸️') 
                    : (lang === 'ar' ? 'بدء التوصيل وتشغيل التتبع 🚀' : 'Start Delivery & GPS Tracking 🚀')}
                </span>
              </button>

              {/* Button 2: Arrived */}
              <button
                type="button"
                onClick={handleArrived}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-4 px-4 rounded-2xl font-black text-sm transition duration-300 flex items-center justify-center gap-2.5 cursor-pointer shadow-md shadow-indigo-500/10"
              >
                <i className="fas fa-map-marker-alt text-base"></i>
                <span>
                  {lang === 'ar' ? 'لقد وصلت للموقع 📍' : 'Arrived at Location 📍'}
                </span>
              </button>

              {/* Button 3: Complete / Delivered */}
              <button
                type="button"
                onClick={() => setShowSignatureModal(true)}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-4 px-4 rounded-2xl font-black text-sm transition duration-300 flex items-center justify-center gap-2.5 cursor-pointer shadow-md shadow-emerald-500/10"
              >
                <i className="fas fa-check-circle text-base"></i>
                <span>
                  {lang === 'ar' ? 'تم تسليم الطلب بنجاح ✅' : 'Delivered Successfully ✅'}
                </span>
              </button>
            </>
          ) : (
            <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-4 text-center">
              <span className="text-2xl block mb-1">🎉</span>
              <p className="text-xs font-black text-emerald-800">
                {lang === 'ar' ? 'تم إنهاء مهمة توصيل هذا الطلب بنجاح!' : 'Bu siparişin teslimatı başarıyla tamamlandı!'}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Customer Quick Communication */}
      <div className="bg-white rounded-3xl border border-slate-100 p-5 shadow-sm space-y-3">
        <h4 className="text-xs font-black text-slate-800 text-start">
          {lang === 'ar' ? '💬 اتصال سريع بالعميل' : '💬 Alıcı ile İletişim'}
        </h4>
        <div className="grid grid-cols-2 gap-3">
          <a
            href={`tel:${order.customerPhone}`}
            className="flex items-center justify-center gap-2 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black rounded-xl transition"
          >
            <i className="fas fa-phone-alt"></i>
            <span>{lang === 'ar' ? 'اتصال هاتفي' : 'Telefon Et'}</span>
          </a>
          <a
            href={`https://wa.me/${order.customerPhone.replace(/[^0-9]/g, '')}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 py-3 bg-wa hover:bg-wa-hover text-white text-xs font-black rounded-xl transition"
          >
            <i className="fab fa-whatsapp text-sm"></i>
            <span>WhatsApp</span>
          </a>
        </div>
      </div>

      {/* Signature Capture Modal */}
      {showSignatureModal && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 z-[999999] animate-fade-in">
          <div className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-100 flex flex-col animate-scale-up">
            {/* Header */}
            <div className="p-5 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-slate-800">
                  {lang === 'ar' ? '✍️ توقيع استلام العميل' : '✍️ Customer Delivery Signature'}
                </h3>
                <p className="text-[10px] text-slate-400 font-medium mt-0.5">
                  {lang === 'ar' ? 'يرجى الطلب من العميل التوقيع في المربع أدناه' : 'Please ask the customer to sign in the box below'}
                </p>
              </div>
              <button 
                type="button"
                onClick={() => setShowSignatureModal(false)}
                className="w-8 h-8 rounded-full hover:bg-slate-200 text-slate-400 hover:text-slate-600 flex items-center justify-center transition cursor-pointer"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            {/* Canvas Area */}
            <div className="p-5 flex flex-col items-center">
              <div className="w-full bg-slate-100 p-1.5 rounded-2xl border border-slate-200">
                <canvas
                  ref={canvasRef}
                  onMouseDown={startDrawing}
                  onMouseMove={draw}
                  onMouseUp={stopDrawing}
                  onMouseLeave={stopDrawing}
                  onTouchStart={startDrawing}
                  onTouchMove={draw}
                  onTouchEnd={stopDrawing}
                  className="w-full h-[200px] bg-white rounded-xl border border-slate-200 cursor-crosshair touch-none"
                />
              </div>

              {/* Clear canvas button */}
              <button
                type="button"
                onClick={clearCanvas}
                className="mt-3 text-xs font-black text-slate-500 hover:text-slate-800 flex items-center gap-1 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-lg transition cursor-pointer"
              >
                <i className="fas fa-eraser"></i>
                <span>{lang === 'ar' ? 'مسح التوقيع 🔄' : 'Clear Signature 🔄'}</span>
              </button>
            </div>

            {/* Actions */}
            <div className="p-5 border-t border-slate-100 bg-slate-50 flex gap-3">
              <button
                type="button"
                onClick={() => setShowSignatureModal(false)}
                className="flex-1 py-3 bg-white hover:bg-slate-100 text-slate-700 text-xs font-black rounded-xl border border-slate-200 transition cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleCompleteDelivery}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl transition cursor-pointer shadow-md shadow-emerald-500/10 flex items-center justify-center gap-1.5"
              >
                <i className="fas fa-check-circle"></i>
                <span>{lang === 'ar' ? 'تأكيد وحفظ ✅' : 'Confirm & Save ✅'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Post-Delivery Feedback & Rating Success Dialog */}
      {showSuccessDialog && order && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 z-[999999] animate-fade-in">
          <div className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-100 flex flex-col animate-scale-up">
            <div className="p-6 text-center">
              <div className="w-16 h-16 bg-emerald-50 text-emerald-500 rounded-full flex items-center justify-center text-3xl mx-auto mb-4 animate-bounce">
                🎉
              </div>
              <h3 className="text-base font-black text-slate-800">
                {lang === 'ar' ? 'تم توصيل الطلب بنجاح!' : 'Teslimat Başarıyla Tamamlandı!'}
              </h3>
              <p className="text-xs text-slate-500 font-medium mt-2">
                {lang === 'ar' 
                  ? 'تم حفظ التوقيع الرقمي وإغلاق نظام تتبع السائق. يرجى إرسال رابط التقييم وتأكيد الاستلام للزبون:' 
                  : 'Dijital imza kaydedildi ve kurye takip sistemi kapatıldı. Lütfen teslimat onayı ve değerlendirme bağlantısını müşteriye gönderin:'}
              </p>

              {/* Unique Feedback Link Generator */}
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/60 mt-4 text-start">
                <span className="text-[10px] text-slate-400 font-black block mb-1">
                  {lang === 'ar' ? 'رابط تأكيد الاستلام والتقييم للزبون:' : 'Müşteri Onay ve Değerlendirme Linki:'}
                </span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={`${window.location.origin}${window.location.pathname}#/rate/${orderId}`}
                    className="flex-1 bg-white text-xs font-mono text-slate-600 px-3 py-2 rounded-xl border border-slate-200 outline-none select-all"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}#/rate/${orderId}`);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className={`px-3 py-2 text-xs font-black rounded-xl transition flex items-center gap-1 cursor-pointer ${
                      copied 
                        ? 'bg-emerald-500 text-white' 
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    <i className={`fas ${copied ? 'fa-check' : 'fa-copy'}`}></i>
                    <span>{copied ? (lang === 'ar' ? 'نسخ!' : 'Kopyalandı!') : (lang === 'ar' ? 'نسخ' : 'Kopyala')}</span>
                  </button>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-6 flex flex-col gap-3">
                {/* Send via WhatsApp */}
                <button
                  type="button"
                  onClick={() => {
                    const feedbackUrl = `${window.location.origin}${window.location.pathname}#/rate/${orderId}`;
                    const message = lang === 'ar'
                      ? `شكراً لثقتك بـ علاء ريكلام، تم توصيل طلبك رقم (${orderId})! نرجو منك تأكيد الاستلام وتقييم خدمتنا عبر الرابط التالي: ${feedbackUrl}`
                      : `Alaa Reklam'a güvendiğiniz için teşekkür ederiz, (${orderId}) nolu siparişiniz teslim edildi! Lütfen teslimatı onaylayın ve hizmetimizi buradan değerlendirin: ${feedbackUrl}`;
                    
                    const cleanPhone = order.customerPhone.replace(/\D/g, '');
                    const whatsappUrl = `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(message)}`;
                    window.open(whatsappUrl, '_blank');
                  }}
                  className="w-full py-4 bg-wa hover:bg-wa-hover text-white text-xs font-black rounded-2xl shadow-lg shadow-green-500/10 flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <i className="fab fa-whatsapp text-lg animate-pulse"></i>
                  <span>
                    {lang === 'ar' ? 'إرسال الرابط عبر الواتساب الآن 💬' : 'Linki Şimdi WhatsApp ile Gönder 💬'}
                  </span>
                </button>

                {/* Close dialog */}
                <button
                  type="button"
                  onClick={() => {
                    setShowSuccessDialog(false);
                  }}
                  className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black rounded-xl transition cursor-pointer"
                >
                  {lang === 'ar' ? 'إغلاق ومتابعة' : 'Kapat ve Devam Et'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
