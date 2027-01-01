import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Lang, User } from '../types';
import {
  listenToPromoNotifications,
  deletePromoNotification,
  clearAllPromoNotifications,
} from '../firebaseService';

interface NavbarNotificationsPanelProps {
  lang: Lang;
  currentUser: User | null;
  isOpen: boolean;
  onClose: () => void;
  selectedNotificationModal: any | null;
  setSelectedNotificationModal: (promo: any | null) => void;
  setPage: (p: string) => void;
  showToast: (message: string, type?: 'success' | 'info' | 'error') => void;
  onUnreadCountChange?: (count: number) => void;
}

const isTestNotification = (p: any) => {
  if (!p) return true;
  const title = ((p.titleAr || '') + (p.titleTr || '') + (p.title || '')).toLowerCase();
  const body = ((p.bodyAr || '') + (p.bodyTr || '') + (p.body || '')).toLowerCase();
  return (
    title.includes('fcm test') ||
    title.includes('اختبار إشعار') ||
    title.includes('إشعار تجريبي') ||
    body.includes('fcm test') ||
    body.includes('إشعار تجريبي') ||
    body.includes('مطبعة علاء ريكلام للتأكد')
  );
};

const NavbarNotificationsPanel: React.FC<NavbarNotificationsPanelProps> = ({
  lang,
  currentUser,
  isOpen,
  onClose,
  selectedNotificationModal,
  setSelectedNotificationModal,
  setPage,
  showToast,
  onUnreadCountChange,
}) => {
  const isAr = lang === 'ar';
  const isEn = lang === 'en';
  const tr3 = (ar: string, tr: string, en: string) => (isAr ? ar : isEn ? en : tr);

  const [activePromos, setActivePromos] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [notificationSearch, setNotificationSearch] = useState('');
  const [isClearingNotifications, setIsClearingNotifications] = useState(false);
  const [dismissedNotifications, setDismissedNotifications] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('alaa_dismissed_notifications');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Only open the real-time Firestore listener while the Notification Center is actually opened
  useEffect(() => {
    if (!isOpen && !selectedNotificationModal) return;
    setIsLoading(true);
    const unsubscribe = listenToPromoNotifications((promos) => {
      const active = promos.filter((p) => {
        if (isTestNotification(p)) return false;
        if (!p.scheduledTime) return true;
        const parsedTime = Date.parse(p.scheduledTime);
        if (isNaN(parsedTime)) return true;
        return new Date(parsedTime) <= new Date();
      });
      setActivePromos(active);
      setIsLoading(false);
    });
    return () => unsubscribe();
  }, [isOpen, selectedNotificationModal]);

  const userRole = currentUser?.role;
  const isNotificationAdmin = userRole === 'admin' || userRole === 'super_admin' || Boolean(currentUser?.isAdmin);

  const visiblePromos = useMemo(() => {
    let list = activePromos.filter((p) => !dismissedNotifications.includes(p.id));
    if (!isNotificationAdmin) {
      if (currentUser?.email) {
        list = list.filter((p) => !p.targetUserEmail || p.targetUserEmail.toLowerCase() === currentUser.email.toLowerCase());
      } else {
        list = list.filter((p) => !p.targetUserEmail);
      }
    }
    if (!notificationSearch.trim()) return list;

    const q = notificationSearch.trim().toLowerCase();
    return list.filter((p) => {
      const tAr = (p.titleAr || '').toLowerCase();
      const tTr = (p.titleTr || '').toLowerCase();
      const tEn = (p.titleEn || '').toLowerCase();
      const bAr = (p.bodyAr || '').toLowerCase();
      const bTr = (p.bodyTr || '').toLowerCase();
      const bEn = (p.bodyEn || '').toLowerCase();
      const coupon = (p.couponCode || p.discountCode || '').toLowerCase();
      const idStr = (p.id || '').toLowerCase();
      return (
        tAr.includes(q) ||
        tTr.includes(q) ||
        tEn.includes(q) ||
        bAr.includes(q) ||
        bTr.includes(q) ||
        bEn.includes(q) ||
        coupon.includes(q) ||
        idStr.includes(q)
      );
    });
  }, [activePromos, dismissedNotifications, currentUser, isNotificationAdmin, notificationSearch]);

  const unreadPromoCount = useMemo(() => {
    let list = activePromos.filter((p) => !dismissedNotifications.includes(p.id));
    if (!isNotificationAdmin) {
      if (currentUser?.email) {
        list = list.filter((p) => !p.targetUserEmail || p.targetUserEmail.toLowerCase() === currentUser.email.toLowerCase());
      } else {
        list = list.filter((p) => !p.targetUserEmail);
      }
    }
    return list.length;
  }, [activePromos, dismissedNotifications, currentUser, isNotificationAdmin]);

  useEffect(() => {
    if (!isLoading) {
      onUnreadCountChange?.(unreadPromoCount);
    }
  }, [unreadPromoCount, isLoading, onUnreadCountChange]);

  const handleDeleteNotification = async (promoId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = Array.from(new Set([...dismissedNotifications, promoId]));
    setDismissedNotifications(updated);
    localStorage.setItem('alaa_dismissed_notifications', JSON.stringify(updated));
    window.dispatchEvent(new Event('alaa-notifications-dismissed'));
    setActivePromos((prev) => prev.filter((p) => p.id !== promoId));

    if (isNotificationAdmin) {
      try {
        await deletePromoNotification(promoId);
      } catch (err) {
        console.error('Error deleting promo notification from firestore:', err);
      }
    }
    showToast(tr3('تم حذف الإشعار بنجاح.', 'Bildirim silindi.', 'Notification deleted successfully.'), 'info');
  };

  const handleClearAllNotifications = async () => {
    setIsClearingNotifications(true);
    try {
      const currentIds = activePromos.map((p) => p.id);
      const updated = Array.from(new Set([...dismissedNotifications, ...currentIds]));
      setDismissedNotifications(updated);
      localStorage.setItem('alaa_dismissed_notifications', JSON.stringify(updated));
      window.dispatchEvent(new Event('alaa-notifications-dismissed'));
      setActivePromos([]);

      if (isNotificationAdmin && currentIds.length > 0) {
        await clearAllPromoNotifications(currentIds);
      }
      showToast(tr3('تم مسح جميع الإشعارات بنجاح.', 'Tüm bildirimler silindi.', 'All notifications cleared.'), 'success');
    } catch (err) {
      console.error('Error clearing notifications:', err);
      showToast(tr3('حدث خطأ أثناء مسح الإشعارات.', 'Bildirimler silinirken hata oluştu.', 'Error clearing notifications.'), 'error');
    } finally {
      setIsClearingNotifications(false);
    }
  };

  return (
    <>
      {isOpen && (
        <div className="absolute top-full mt-2 end-0 w-[min(24rem,calc(100vw-1.5rem))] sm:w-96 max-w-md bg-white border border-slate-200 shadow-2xl z-[120] p-3.5 sm:p-4 text-start rounded-2xl max-h-[calc(100dvh-var(--header-height,148px)-24px)] flex flex-col animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex justify-between items-center border-b border-slate-100 pb-2.5 mb-2.5">
            <div className="flex items-center gap-2">
              <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                <i className="fas fa-bell text-orange-500"></i>
                <span>{tr3('الإشعارات والتحديثات', 'Bildirimler ve Güncellemeler', 'Notifications & Updates')}</span>
              </h4>
              {unreadPromoCount > 0 && (
                <span className="bg-orange-100 text-orange-800 text-[11px] font-black px-2 py-0.5 rounded-full">
                  {unreadPromoCount} {tr3('جديد', 'Yeni', 'New')}
                </span>
              )}
            </div>

            {visiblePromos.length > 0 && (
              <button
                onClick={handleClearAllNotifications}
                disabled={isClearingNotifications}
                className="text-[10px] text-slate-400 hover:text-red-600 font-bold flex items-center gap-1 transition px-2 py-1 rounded-lg hover:bg-red-50 cursor-pointer active:scale-95 disabled:opacity-50"
                title={tr3('مسح', 'Sil', 'Clear')}
              >
                <i className="far fa-trash-alt text-[10px]"></i>
                <span>{isClearingNotifications ? '...' : tr3('مسح', 'Sil', 'Clear')}</span>
              </button>
            )}
          </div>

          {/* Live Search Input */}
          <div className="relative mb-2.5">
            <i className="fas fa-search absolute start-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none"></i>
            <input
              type="text"
              value={notificationSearch}
              onChange={(e) => setNotificationSearch(e.target.value)}
              placeholder={tr3('ابحث برقم الطلب أو الكلمات...', 'Sipariş no veya kelime ara...', 'Search by order # or keywords...')}
              className="w-full text-xs bg-slate-50 border border-slate-200/90 rounded-xl ps-8 pe-8 py-2 focus:bg-white focus:border-orange-500 focus:outline-none transition shadow-2xs placeholder:text-slate-400"
            />
            {notificationSearch && (
              <button
                type="button"
                onClick={() => setNotificationSearch('')}
                className="absolute end-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs p-1 cursor-pointer"
              >
                <i className="fas fa-times-circle"></i>
              </button>
            )}
          </div>

          <div className="flex-grow overflow-y-auto space-y-2.5 pe-1 divide-y divide-slate-100 max-h-72">
            {isLoading ? (
              <div className="text-center py-8 text-slate-400 text-xs space-y-2">
                <i className="fas fa-spinner fa-spin text-lg text-orange-500"></i>
                <div className="font-bold">{tr3('جاري تحميل الإشعارات...', 'Bildirimler yükleniyor...', 'Loading notifications...')}</div>
              </div>
            ) : visiblePromos.length === 0 ? (
              <div className="text-center py-8 text-slate-400 text-xs space-y-1">
                <i className="far fa-bell-slash text-2xl mb-1 block opacity-60"></i>
                <span className="font-bold">
                  {notificationSearch.trim()
                    ? tr3(
                        `لا توجد نتائج مطابقة لبحثك: "${notificationSearch}"`,
                        `Aramanıza uygun bildirim bulunamadı: "${notificationSearch}"`,
                        `No notifications found matching: "${notificationSearch}"`
                      )
                    : tr3('لا توجد إشعارات حالياً.', 'Henüz bir bildirim yok.', 'No notifications at this time.')}
                </span>
              </div>
            ) : (
              visiblePromos.map((promo) => {
                const isOrder = promo.id?.startsWith('status-') || promo.id?.startsWith('ship-') || promo.titleAr?.includes('طلب') || promo.orderId;
                const isShip = promo.id?.startsWith('ship-');
                return (
                  <div
                    key={promo.id}
                    onClick={() => {
                      setSelectedNotificationModal(promo);
                      onClose();
                    }}
                    className={`p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col gap-1.5 hover:border-orange-300 hover:shadow-xs active:scale-[0.99] ${
                      isOrder
                        ? isShip
                          ? 'bg-orange-50/70 border-orange-100'
                          : 'bg-amber-50/60 border-amber-100'
                        : 'bg-orange-50/60 border-orange-100'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <span className="text-xs font-black text-slate-800 leading-snug hover:text-orange-600 transition flex items-center gap-1.5">
                        <i
                          className={`${
                            isShip ? 'fas fa-truck text-orange-600' : isOrder ? 'fas fa-box-open text-amber-600' : 'fas fa-gift text-orange-500'
                          } text-xs shrink-0`}
                        ></i>
                        <span>{isAr ? promo.titleAr : isEn ? promo.titleEn || promo.titleTr || promo.titleAr : promo.titleTr}</span>
                      </span>
                      <button
                        onClick={(e) => handleDeleteNotification(promo.id, e)}
                        className="text-slate-400 hover:text-red-600 hover:bg-red-50 transition shrink-0 p-1 rounded-lg text-xs"
                        title={tr3('حذف الإشعار', 'Sil', 'Delete')}
                      >
                        <i className="far fa-trash-alt text-[11px]"></i>
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-600 font-medium line-clamp-2 leading-relaxed">
                      {isAr ? promo.bodyAr : isEn ? promo.bodyEn || promo.bodyTr || promo.bodyAr : promo.bodyTr}
                    </p>
                    <div className="flex items-center justify-between text-[10px] text-orange-600 font-bold pt-1 border-t border-orange-100/60">
                      <span className="flex items-center gap-1 hover:underline">
                        <span>{tr3('عرض الإشعار', 'Bildirimi Gör', 'View Notification')}</span>
                        <i className="fas fa-arrow-left rtl:rotate-0 rotate-180 text-[11px]"></i>
                      </span>
                      {(promo.couponCode || promo.discountCode) && (
                        <span className="bg-orange-500 text-white font-black px-1.5 py-0.5 rounded-full text-[11px]">
                          {promo.discountPercent ? `${promo.discountPercent}%` : ''} {tr3('كوبون', 'Kupon', 'Coupon')}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer: View in Profile Link */}
          <div className="pt-2 mt-2 border-t border-slate-100">
            <button
              onClick={() => {
                onClose();
                localStorage.setItem('alaa_active_dashboard_tab', 'notifications');
                window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'notifications' }));
                setPage('profile');
              }}
              className="w-full py-2 px-3 bg-slate-50 hover:bg-orange-50 text-slate-700 hover:text-orange-600 font-black rounded-xl transition text-center flex items-center justify-center gap-2 text-[11px] border border-slate-200/60 cursor-pointer"
            >
              <i className="fas fa-user-circle text-orange-500 text-xs"></i>
              <span>{tr3('عرض كافة الإشعارات والرسائل في الملف الشخصي', 'Profildeki Bildirim ve Mesajları Aç', 'View All in Profile')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Notification Details Modal Popup (portaled to body to escape navbar backdrop-filter containing block) */}
      {selectedNotificationModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[999999] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in text-start">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 text-start shadow-2xl border border-slate-100 relative overflow-hidden animate-scale-up">
            <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-amber-500 via-orange-500 to-red-500"></div>

            <button
              onClick={() => setSelectedNotificationModal(null)}
              aria-label={tr3('إغلاق', 'Kapat', 'Close')}
              className="absolute top-4 left-4 rtl:left-auto rtl:right-4 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition cursor-pointer text-xs"
            >
              <i className="fas fa-times"></i>
            </button>

            <div className="flex items-center gap-3 mb-4 pt-2">
              <div className="w-12 h-12 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center text-xl shrink-0 shadow-inner">
                <i className="fas fa-bell"></i>
              </div>
              <div className="pe-6 rtl:pr-0 rtl:pl-6 min-w-0">
                <span className="inline-block bg-orange-100 text-orange-800 text-[10px] font-black px-2.5 py-0.5 rounded-full mb-1">
                  {tr3('تفاصيل الإشعار والعرض', 'Bildirim Detayı', 'Notification Details')}
                </span>
                <h3 className="text-base font-black text-slate-900 leading-snug truncate">
                  {isAr
                    ? selectedNotificationModal.titleAr
                    : isEn
                    ? selectedNotificationModal.titleEn || selectedNotificationModal.titleTr || selectedNotificationModal.titleAr
                    : selectedNotificationModal.titleTr}
                </h3>
              </div>
            </div>

            <div className="space-y-4 my-4">
              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 text-xs font-medium text-slate-700 leading-relaxed max-h-60 overflow-y-auto whitespace-pre-line">
                {isAr
                  ? selectedNotificationModal.bodyAr
                  : isEn
                  ? selectedNotificationModal.bodyEn || selectedNotificationModal.bodyTr || selectedNotificationModal.bodyAr
                  : selectedNotificationModal.bodyTr}
              </div>

              {(selectedNotificationModal.couponCode || selectedNotificationModal.discountCode) && (
                <div className="bg-gradient-to-r from-orange-500/10 via-amber-500/10 to-orange-500/10 border-2 border-dashed border-orange-300 rounded-2xl p-4 text-center space-y-2">
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    {tr3('كوبون الخصم الحصري', 'Özel İndirim Kuponu', 'Exclusive Discount Coupon')}
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    <span className="text-lg font-mono font-black text-orange-600 bg-white px-4 py-1.5 rounded-xl border border-orange-200 shadow-2xs tracking-wider select-all">
                      {selectedNotificationModal.couponCode || selectedNotificationModal.discountCode}
                    </span>
                    <button
                      onClick={() => {
                        const code = selectedNotificationModal.couponCode || selectedNotificationModal.discountCode;
                        navigator.clipboard.writeText(code);
                        showToast(tr3('تم نسخ كود الخصم بنجاح!', 'Kupon kopyalandı!', 'Coupon code copied!'), 'success');
                      }}
                      className="bg-orange-600 hover:bg-orange-700 text-white font-extrabold text-xs px-3.5 py-2 rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-xs active:scale-95"
                    >
                      <i className="fas fa-copy"></i>
                      <span>{tr3('نسخ', 'Kopyala', 'Copy')}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 pt-2 border-t border-slate-100">
              {selectedNotificationModal.id?.startsWith('status-') ||
              selectedNotificationModal.id?.startsWith('ship-') ||
              selectedNotificationModal.titleAr?.includes('طلب') ||
              selectedNotificationModal.orderId ? (
                <button
                  onClick={() => {
                    setSelectedNotificationModal(null);
                    localStorage.setItem('alaa_active_dashboard_tab', 'orders');
                    window.dispatchEvent(new CustomEvent('alaa-switch-profile-tab', { detail: 'orders' }));
                    setPage('profile');
                  }}
                  className="flex-1 bg-slate-900 hover:bg-slate-800 text-white text-xs font-black py-3 rounded-2xl transition cursor-pointer text-center shadow-md active:scale-95 flex items-center justify-center gap-2"
                >
                  <i className="fas fa-receipt"></i>
                  <span>{tr3('متابعة وتتبع طلباتي', 'Siparişimi Takip Et', 'Track My Orders')}</span>
                </button>
              ) : (
                <button
                  onClick={() => {
                    setSelectedNotificationModal(null);
                    setPage('shop');
                  }}
                  className="flex-1 bg-orange-600 hover:bg-orange-700 text-white text-xs font-black py-3 rounded-2xl transition cursor-pointer text-center shadow-md shadow-orange-600/20 active:scale-95 flex items-center justify-center gap-2"
                >
                  <i className="fas fa-shopping-bag"></i>
                  <span>{tr3('تصفح واستخدم الخصم الآن', 'Alışverişe Başla', 'Shop & Use Discount')}</span>
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export default NavbarNotificationsPanel;
