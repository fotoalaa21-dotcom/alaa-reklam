import React, { useState, useEffect } from 'react';
import { doc, getDoc, setDoc, getDocs, collection } from 'firebase/firestore';
import { db } from '../firebase';
import { Order, Lang } from '../types';
import { addProductReview } from '../ratings';
import { getSheetsAccessToken, syncOrdersToGoogleSheets } from '../firebaseService';
import { authFetch } from '../utils/authFetch';

interface FeedbackPageProps {
  lang: Lang;
  orderId: string;
  setPage: (page: string) => void;
}

export const FeedbackPage: React.FC<FeedbackPageProps> = ({ lang, orderId, setPage }) => {
  const [order, setOrder] = useState<Order | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<boolean | null>(null);
  const [rating, setRating] = useState<number>(0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [comment, setComment] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [reportedIssue, setReportedIssue] = useState(false);
  const [copiedCoupon, setCopiedCoupon] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const fetchOrder = async () => {
      setIsLoading(true);
      try {
        const orderRef = doc(db, 'orders', orderId);
        const docSnap = await getDoc(orderRef);
        if (docSnap.exists()) {
          const orderData = docSnap.data() as Order;
          setOrder(orderData);
          
          // If already rated
          if (orderData.customerConfirmedReceipt && orderData.rating) {
            setIsSubmitted(true);
            setRating(orderData.rating);
            setComment(orderData.feedbackComment || '');
            setConfirmed(true);
          }
          if (orderData.customerReportedIssue) {
            setReportedIssue(true);
          }
        } else {
          setErrorMsg(lang === 'ar' ? '⚠️ لم نتمكن من العثور على هذا الطلب. يرجى التأكد من الرابط.' : '⚠️ Bu sipariş bulunamadı. Lütfen bağlantıyı kontrol edin.');
        }
      } catch (err) {
        console.error("Error fetching order for rating:", err);
        setErrorMsg(lang === 'ar' ? '❌ حدث خطأ أثناء تحميل بيانات الطلب.' : '❌ Sipariş bilgileri yüklenirken bir hata oluştu.');
      } finally {
        setIsLoading(false);
      }
    };

    if (orderId) {
      fetchOrder();
    }
  }, [orderId, lang]);

  const handleConfirmReceipt = () => {
    setConfirmed(true);
    setReportedIssue(false);
  };

  const handleReportIssue = async () => {
    setIsSubmitting(true);
    try {
      await authFetch(`/api/orders/${orderId}/update-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerReportedIssue: true,
          customerConfirmedReceipt: false,
          status: 'issue_reported',
          issueReportedAt: new Date().toISOString()
        })
      });

      setReportedIssue(true);
      setConfirmed(false);

      // Try to auto sync to Google Sheets if token exists
      const sheetsToken = getSheetsAccessToken();
      if (sheetsToken) {
        const querySnapshot = await getDocs(collection(db, 'orders'));
        const allOrders: Order[] = [];
        querySnapshot.forEach((docSnap) => {
          allOrders.push(docSnap.data() as Order);
        });
        const SPREADSHEET_ID = "1LLil3iz6Mp6OSA3dpEpbPAGtuUK4134BnLQ9MbfJbTQ";
        await syncOrdersToGoogleSheets(SPREADSHEET_ID, allOrders, sheetsToken);
      }

      // Dispatch event to reload dashboard orders
      window.dispatchEvent(new Event('order-placed'));
    } catch (err) {
      console.error("Error reporting issue:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackError(null);
    setValidationErrors({});

    if (rating === 0) {
      setValidationErrors({ rating: true });
      setFeedbackError(lang === 'ar' ? '⚠️ يرجى اختيار تقييم بالنجوم أولاً!' : '⚠️ Lütfen önce bir yıldız puanı seçin!');
      setTimeout(() => {
        const firstErrorEl = document.querySelector('.border-red-500, .ring-red-500, .stars-container');
        if (firstErrorEl) {
          firstErrorEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 50);
      return;
    }

    setIsSubmitting(true);
    try {
      await authFetch(`/api/orders/${orderId}/update-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerConfirmedReceipt: true,
          rating,
          feedbackComment: comment,
          ratingSubmittedAt: new Date().toISOString(),
          customerReportedIssue: false
        })
      });

      // If rating is 4 or 5, automatically push reviews to products to build social proof!
      if (rating >= 4 && order) {
        order.items.forEach((item) => {
          addProductReview(
            item.productId,
            order.customerName || (lang === 'ar' ? 'زبون مؤكد' : 'Onaylı Müşteri'),
            rating,
            comment || (lang === 'ar' ? 'منتج رائع وخدمة توصيل سريعة ومحترفة!' : 'Harika ürün ve çok hızlı teslimat hizmeti!'),
            lang
          );
        });
      }

      // Try to auto sync to Google Sheets if token exists
      const sheetsToken = getSheetsAccessToken();
      if (sheetsToken) {
        const querySnapshot = await getDocs(collection(db, 'orders'));
        const allOrders: Order[] = [];
        querySnapshot.forEach((docSnap) => {
          allOrders.push(docSnap.data() as Order);
        });
        const SPREADSHEET_ID = "1LLil3iz6Mp6OSA3dpEpbPAGtuUK4134BnLQ9MbfJbTQ";
        await syncOrdersToGoogleSheets(SPREADSHEET_ID, allOrders, sheetsToken);
      }

      setIsSubmitted(true);
      window.dispatchEvent(new Event('order-placed'));
    } catch (err) {
      console.error("Error saving feedback:", err);
      setFeedbackError(lang === 'ar' ? '❌ عذراً، فشل في حفظ التقييم.' : '❌ Maalesef değerlendirme kaydedilemedi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center py-12 px-4 text-center">
        <div className="w-12 h-12 border-4 border-slate-900 border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="text-slate-500 text-sm font-bold">
          {lang === 'ar' ? 'جاري تحميل صفحة التقييم وتأكيد الاستلام...' : 'Değerlendirme ve teslimat onay sayfası yükleniyor...'}
        </p>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center py-12 px-4 text-center">
        <div className="w-16 h-16 bg-red-50 text-red-500 rounded-full flex items-center justify-center text-2xl mb-4">⚠️</div>
        <p className="text-slate-800 text-sm font-bold max-w-md">{errorMsg}</p>
        <button
          onClick={() => setPage('home')}
          className="mt-6 px-6 py-2.5 bg-slate-900 text-white text-xs font-black rounded-xl transition hover:bg-slate-800 cursor-pointer"
        >
          {lang === 'ar' ? 'العودة للرئيسية' : 'Anasayfaya Dön'}
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center py-12 px-4">
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-100 shadow-xl overflow-hidden animate-fade-in">
        {/* Brand Banner */}
        <div className="bg-slate-900 p-6 text-center text-white relative">
          <div className="absolute top-4 left-4 right-4 flex justify-between items-center">
            <span className="text-[10px] font-mono tracking-widest text-slate-300">ALAA REKLAM</span>
            <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
              {lang === 'ar' ? 'بوابة الزبائن' : 'Müşteri Portalı'}
            </span>
          </div>
          <div className="w-12 h-12 bg-white/10 rounded-full flex items-center justify-center text-xl mx-auto mb-2 mt-4">
            ⭐️
          </div>
          <h2 className="text-base font-black">
            {lang === 'ar' ? 'تأكيد الاستلام والتقييم' : 'Teslimat Onayı ve Değerlendirme'}
          </h2>
          <p className="text-[11px] text-slate-300 mt-1">
            {lang === 'ar' ? `طلب رقم: ${orderId}` : `Sipariş No: ${orderId}`}
          </p>
        </div>

        {/* Content Area */}
        <div className="p-6 space-y-6">
          {isSubmitted ? (
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 bg-emerald-50 text-emerald-500 rounded-full flex items-center justify-center text-3xl mx-auto animate-bounce">
                🎉
              </div>
              <h3 className="text-sm font-black text-slate-800">
                {lang === 'ar' ? 'شكراً جزيلاً لثقتك وتقييمك!' : 'Güveniniz ve Değerlendirmeniz İçin Teşekkür Ederiz!'}
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                {lang === 'ar'
                  ? 'تم تأكيد استلام الطلب بنجاح ونشر تقييمك لمساعدة مشترين آخرين على اتخاذ القرار.'
                  : 'Sipariş teslimatı başarıyla onaylandı ve değerlendirmeniz diğer alıcılara yardımcı olmak için yayınlandı.'}
              </p>
              
              {/* Stars Summary */}
              <div className="flex justify-center gap-1.5 pt-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <i
                    key={star}
                    className={`fas fa-star text-base ${
                      star <= rating ? 'text-amber-400' : 'text-slate-200'
                    }`}
                  ></i>
                ))}
              </div>

              {/* 🎁 Special 5-Star 10% Discount Coupon Card */}
              {rating === 5 && (
                <div className="bg-gradient-to-br from-amber-500/10 to-orange-500/5 border border-dashed border-orange-400/60 rounded-2xl p-5 text-center space-y-3 relative overflow-hidden animate-scale-up">
                  {/* Decorative circles representing ticket cuts */}
                  <div className="absolute -left-3 top-1/2 -translate-y-1/2 w-6 h-6 bg-white border border-slate-100 rounded-full"></div>
                  <div className="absolute -right-3 top-1/2 -translate-y-1/2 w-6 h-6 bg-white border border-slate-100 rounded-full"></div>
                  
                  <div className="flex items-center justify-center gap-1.5 text-orange-600">
                    <span className="text-sm">🎁</span>
                    <span className="text-[10px] font-black uppercase tracking-widest">
                      {lang === 'ar' ? 'هدية التقييم المميز' : 'Özel Değerlendirme Hediyesi'}
                    </span>
                  </div>

                  <h4 className="text-xs font-black text-slate-800 px-4 leading-normal">
                    {lang === 'ar' 
                      ? 'شكراً لك! خذ كود خصم 10% لطلبك القادم خلال أسبوع: ALAA10' 
                      : 'Teşekkür ederiz! Önümüzdeki bir hafta geçerli %10 indirim kodunuz: ALAA10'}
                  </h4>

                  {/* Coupon Code Copier */}
                  <div className="flex items-center justify-center gap-2 max-w-[240px] mx-auto bg-white rounded-xl border border-slate-200/80 p-1.5 shadow-2xs">
                    <span className="font-mono text-sm font-black tracking-wider text-orange-600 pl-3">
                      ALAA10
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText('ALAA10');
                        setCopiedCoupon(true);
                        setTimeout(() => setCopiedCoupon(false), 2000);
                      }}
                      className={`px-3 py-1.5 text-[10px] font-black rounded-lg transition-all flex items-center gap-1 cursor-pointer ml-auto ${
                        copiedCoupon
                          ? 'bg-emerald-500 text-white shadow-sm'
                          : 'bg-orange-500 hover:bg-orange-600 text-white shadow-xs'
                      }`}
                    >
                      <i className={`fas ${copiedCoupon ? 'fa-check' : 'fa-copy'}`}></i>
                      <span>
                        {copiedCoupon 
                          ? (lang === 'ar' ? 'تم النسخ!' : 'Kopyalandı!') 
                          : (lang === 'ar' ? 'نسخ الكود' : 'Kodu Kopyala')}
                      </span>
                    </button>
                  </div>

                  <span className="text-[11px] text-slate-400 font-bold block">
                    {lang === 'ar' ? '* صالح للاستخدام مرة واحدة خلال 7 أيام' : '* 7 gün boyunca geçerli tek kullanımlık kod'}
                  </span>
                </div>
              )}

              {comment && (
                <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100 text-start">
                  <span className="text-[10px] text-slate-400 font-bold block mb-1">
                    {lang === 'ar' ? 'تعليقك المكتوب:' : 'Yorumunuz:'}
                  </span>
                  <p className="text-xs text-slate-700 italic">"{comment}"</p>
                </div>
              )}

              <button
                onClick={() => setPage('home')}
                className="w-full mt-4 py-3 bg-slate-900 hover:bg-slate-800 text-white text-xs font-black rounded-xl transition cursor-pointer"
              >
                {lang === 'ar' ? 'الذهاب للمتجر' : 'Mağazaya Git'}
              </button>
            </div>
          ) : reportedIssue ? (
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 bg-red-50 text-red-500 rounded-full flex items-center justify-center text-3xl mx-auto">
                🚨
              </div>
              <h3 className="text-sm font-black text-red-600">
                {lang === 'ar' ? 'تم تقديم البلاغ للإدارة!' : 'Şikayetiniz Yönetime İletildi!'}
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed max-w-sm mx-auto">
                {lang === 'ar'
                  ? 'نعتذر بشدة عن أي إزعاج! تم إشعار المسؤولين فورا في لوحة التحكم لمتابعة عدم استلامك للشحنة والتواصل معك.'
                  : 'Olası aksaklık için özür dileriz! Kurye veya teslimat sorununuzu çözmek üzere yöneticilerimiz bilgilendirildi ve sizinle hemen iletişime geçilecektir.'}
              </p>
              <button
                onClick={() => setPage('home')}
                className="w-full mt-4 py-3 bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-black rounded-xl transition cursor-pointer"
              >
                {lang === 'ar' ? 'العودة للمتجر' : 'Mağazaya Dön'}
              </button>
            </div>
          ) : confirmed === null ? (
            /* Phase 1: Confirm Delivery */
            <div className="space-y-5 py-4">
              <h3 className="text-xs font-black text-slate-700 text-start">
                {lang === 'ar' ? 'هل استلمت الطلب فعلاً؟' : 'Siparişi teslim aldınız mı?'}
              </h3>

              {order && (
                <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100 text-start space-y-2">
                  <span className="text-[11px] text-slate-400 font-black block">
                    {lang === 'ar' ? 'محتويات طلبك:' : 'Sipariş İçeriği:'}
                  </span>
                  {order.items.map((item, index) => (
                    <div key={index} className="flex justify-between items-center text-xs text-slate-700">
                      <span>{item.productName} <span className="text-[10px] text-slate-400">({item.quantity}x)</span></span>
                      <span dir="ltr" className="font-bold text-slate-800">{item.price} TL</span>
                    </div>
                  ))}
                  <div className="border-t border-slate-200/50 pt-2 flex justify-between items-center text-xs font-black text-slate-800">
                    <span>{lang === 'ar' ? 'الإجمالي:' : 'Toplam:'}</span>
                    <span dir="ltr" className="text-blue-600">{order.totalAmount} TL</span>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleConfirmReceipt}
                  className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-2xl shadow-lg shadow-emerald-500/10 flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <i className="fas fa-check-circle text-sm"></i>
                  <span>
                    {lang === 'ar' ? 'نعم، استلمت الطلب بحالة جيدة 👍' : 'Evet, siparişi iyi durumda teslim aldım 👍'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleReportIssue}
                  disabled={isSubmitting}
                  className="w-full py-3.5 bg-red-50 hover:bg-red-100 text-red-600 text-xs font-black rounded-2xl border border-red-100 flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <i className="fas fa-exclamation-triangle text-sm"></i>
                  <span>
                    {lang === 'ar' ? 'لم أستلم الطلب ❌' : 'Siparişi teslim almadım ❌'}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            /* Phase 2: Give Rating and Review */
            <form onSubmit={handleSubmitFeedback} className="space-y-5 text-start">
              <div>
                <label className="text-xs font-black text-slate-700 block mb-2">
                  {lang === 'ar' ? 'قيم خدمتنا وجودة الطباعة:' : 'Hizmetimizi ve baskı kalitemizi değerlendirin:'}
                </label>
                
                {/* 5-star interactive rating */}
                <div className={`stars-container flex gap-2.5 justify-center py-4 rounded-2xl border transition ${
                  validationErrors.rating ? 'border-red-500 ring-2 ring-red-100 bg-red-50/30' : 'bg-slate-50 border-slate-200/50'
                }`}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      type="button"
                      key={star}
                      onClick={() => setRating(star)}
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      className="text-2xl transition duration-150 transform hover:scale-125 focus:outline-none cursor-pointer"
                    >
                      <i
                        className={`fas fa-star ${
                          star <= (hoverRating || rating)
                            ? 'text-amber-400'
                            : 'text-slate-200'
                        }`}
                      ></i>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs font-black text-slate-700 block mb-2">
                  {lang === 'ar' ? 'أضف تعليقاً على جودة الطباعة أو سرعة التوصيل:' : 'Baskı kalitesi veya teslimat hızı hakkında yorum ekleyin:'}
                </label>
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={
                    lang === 'ar'
                      ? 'رأيك يهمنا لتطوير خدماتنا...'
                      : 'Hizmetlerimizi geliştirmek için görüşleriniz bizim için çok değerlidir...'
                  }
                  rows={4}
                  className="w-full rounded-2xl border border-slate-200 p-4 text-xs text-slate-700 focus:ring-1 focus:ring-blue-500 outline-none resize-none transition bg-white"
                ></textarea>
              </div>

              {feedbackError && (
                <div className="p-3.5 bg-rose-50 border border-rose-100 rounded-xl text-rose-800 text-xs font-bold mb-4 animate-shake flex items-start gap-2">
                  <i className="fas fa-exclamation-circle text-sm shrink-0 mt-0.5"></i>
                  <div>{feedbackError}</div>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-black rounded-2xl shadow-lg shadow-slate-900/10 flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                ) : (
                  <>
                    <i className="fas fa-paper-plane"></i>
                    <span>{lang === 'ar' ? 'إرسال التقييم وتأكيد الاستلام' : 'Değerlendirmeyi Gönder ve Teslimatı Onayla'}</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
      {feedbackError && (
        <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-[9999] bg-rose-950/95 text-white text-xs font-black px-5 py-3.5 rounded-2xl shadow-2xl flex items-center gap-2.5 border border-rose-500/30 backdrop-blur-md animate-slide-up w-full max-w-xs ring-4 ring-rose-500/10">
          <i className="fas fa-exclamation-circle text-rose-400 text-sm animate-pulse shrink-0"></i>
          <span className="flex-1">{feedbackError}</span>
        </div>
      )}
    </div>
  );
};
