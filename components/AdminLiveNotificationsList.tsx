import React, { useState, useMemo, useEffect } from 'react';
import { Order, User, Lang, SupportMessage, Complaint, ContactMessage } from '../types';
import { buildAdminNotifications, AdminNotification } from '../utils/adminNotificationBuilder';
import { useAdminInbox } from '../context/AdminInboxContext';
import {
  listenToReviewReports,
  updateReviewReportStatus,
  deleteProductReviewFromFirestore,
  ReviewReportRecord
} from '../adminFirebaseService';

interface AdminLiveNotificationsListProps {
  orders: Order[];
  users: User[];
  supportMessages?: SupportMessage[];
  complaints?: Complaint[];
  contactMessages?: ContactMessage[];
  lang: Lang;
  onSelectOrder?: (order: Order) => void;
  onSelectUser?: (user: User) => void;
  onSwitchTab?: (tab: string) => void;
  showToast?: (msg: string, type: 'success' | 'error' | 'info') => void;
}

export const AdminLiveNotificationsList: React.FC<AdminLiveNotificationsListProps> = ({
  orders = [],
  users = [],
  supportMessages: propSupportMessages,
  complaints: propComplaints,
  contactMessages: propContactMessages,
  lang = 'ar',
  onSelectOrder,
  onSelectUser,
  onSwitchTab,
  showToast
}) => {
  const isAr = lang === 'ar';
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<'all' | 'order' | 'user' | 'support' | 'complaint' | 'contact'>('all');
  const [reviewReports, setReviewReports] = useState<ReviewReportRecord[]>([]);
  const [moderatingReportId, setModeratingReportId] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = listenToReviewReports((items) => setReviewReports(items));
    return () => unsubscribe();
  }, []);

  const openReviewReports = useMemo(
    () => reviewReports.filter((r) => r.status === 'open'),
    [reviewReports]
  );

  const handleDismissReport = async (report: ReviewReportRecord) => {
    setModeratingReportId(report.id);
    try {
      await updateReviewReportStatus(report.id, 'dismissed');
      showToast?.(isAr ? 'تم تجاهل البلاغ وإغلاقه.' : 'Bildirim reddedildi ve kapatıldı.', 'info');
    } catch {
      showToast?.(isAr ? 'تعذّر تحديث حالة البلاغ.' : 'Bildirim durumu güncellenemedi.', 'error');
    } finally {
      setModeratingReportId(null);
    }
  };

  const handleRemoveReportedReview = async (report: ReviewReportRecord) => {
    setModeratingReportId(report.id);
    try {
      if (report.reviewId) {
        await deleteProductReviewFromFirestore(report.reviewId).catch(() => {});
      }
      await updateReviewReportStatus(report.id, 'removed');
      showToast?.(isAr ? 'تم حذف التقييم المخالف وإغلاق البلاغ.' : 'Uygunsuz yorum silindi ve bildirim kapatıldı.', 'success');
    } catch {
      showToast?.(isAr ? 'تعذّر حذف التقييم.' : 'Yorum silinemedi.', 'error');
    } finally {
      setModeratingReportId(null);
    }
  };

  const inbox = useAdminInbox();
  const effectiveSupport = inbox.supportMessages;
  const effectiveComplaints = inbox.complaints;
  const effectiveContact = inbox.contactMessages;
  const effectiveReadIds = inbox.readIds;

  // Build unified list from single source of truth
  const { notifications, unreadCount, countsByType, unreadCountsByType } = useMemo(() => {
    return buildAdminNotifications({
      orders,
      users,
      supportMessages: effectiveSupport,
      complaints: effectiveComplaints,
      contactMessages: effectiveContact,
      readIds: effectiveReadIds,
      lang
    });
  }, [orders, users, effectiveSupport, effectiveComplaints, effectiveContact, effectiveReadIds, lang]);

  const markAsRead = (id: string) => {
    inbox.markAsRead(id);
  };

  const markAllAsRead = () => {
    const allIds = notifications.map(n => n.id);
    inbox.markAllAsRead(allIds);
    if (showToast) {
      showToast(isAr ? 'تم تحديد جميع الإشعارات كمقروءة' : 'Tüm bildirimler okundu işaretlendi', 'success');
    }
  };

  // Filter & Search
  const filtered = useMemo(() => {
    return notifications.filter(item => {
      if (selectedType !== 'all' && item.type !== selectedType) {
        return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const title = isAr ? item.titleAr : item.titleTr;
      const desc = isAr ? item.descAr : item.descTr;
      return title.toLowerCase().includes(q) || desc.toLowerCase().includes(q);
    });
  }, [notifications, selectedType, searchQuery, isAr]);

  return (
    <div className="space-y-6 text-start">
      
      {/* ⚠️ Critical Red Error Alert Banner */}
      {inbox.inboxError && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-2xl p-4 text-rose-900 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-md animate-fade-in">
          <div className="flex items-center gap-3">
            <span className="text-2xl">⚠️</span>
            <div>
              <p className="font-black text-sm">
                {isAr 
                  ? `تعذّر تحميل ${inbox.inboxError.collectionName}: (${inbox.inboxError.code})`
                  : `${inbox.inboxError.collectionName} yüklenemedi: (${inbox.inboxError.code})`}
              </p>
              <p className="text-xs text-rose-700 mt-0.5">
                {inbox.inboxError.code === 'permission-denied'
                  ? (isAr
                      ? 'حسابك لا يملك صلاحية الموظف (Custom Claims). سجّل الخروج ثم الدخول من جديد.'
                      : 'Hesabınız personel yetkisine (Custom Claims) sahip değil. Lütfen çıkış yapıp tekrar giriş yapın.')
                  : inbox.inboxError.message}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={inbox.retryListeners}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-black text-xs rounded-xl transition shadow-xs cursor-pointer shrink-0"
          >
            {isAr ? 'إعادة المحاولة 🔄' : 'Tekrar Dene 🔄'}
          </button>
        </div>
      )}

      {/* 🛡️ Open Reported Reviews Moderation Panel */}
      {openReviewReports.length > 0 && (
        <div className="bg-rose-50/70 border border-rose-200 rounded-3xl p-5 space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-sm font-black text-rose-950 flex items-center gap-2">
              <i className="fas fa-flag text-rose-600"></i>
              <span>
                {isAr
                  ? `بلاغات التقييمات والمحتوى (${openReviewReports.length})`
                  : `Bildirilen Yorumlar (${openReviewReports.length})`}
              </span>
            </h3>
            <span className="text-[11px] font-bold text-rose-700">
              {isAr ? 'تحتاج مراجعة الإدارة' : 'Yönetici incelemesi bekliyor'}
            </span>
          </div>
          <div className="space-y-2.5">
            {openReviewReports.map((rep) => (
              <div
                key={rep.id}
                className="bg-white border border-rose-200/80 rounded-2xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap text-[11px]">
                    <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 font-black uppercase">
                      {rep.reason}
                    </span>
                    <span className="font-bold text-slate-700">{rep.reviewerName || (isAr ? 'مستخدم' : 'Kullanıcı')}</span>
                    <span className="text-slate-400 font-mono">#{rep.productId}</span>
                  </div>
                  {rep.reviewSnippet && (
                    <p className="text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-xl p-2 leading-relaxed">
                      "{rep.reviewSnippet}"
                    </p>
                  )}
                  {rep.details && (
                    <p className="text-[11px] text-rose-700 font-semibold">
                      {isAr ? 'ملاحظة المبلّغ:' : 'Bildirim notu:'} {rep.details}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={moderatingReportId === rep.id}
                    onClick={() => handleDismissReport(rep)}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer disabled:opacity-50"
                  >
                    {isAr ? 'تجاهل البلاغ' : 'Reddet'}
                  </button>
                  <button
                    type="button"
                    disabled={moderatingReportId === rep.id}
                    onClick={() => handleRemoveReportedReview(rep)}
                    className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                  >
                    {isAr ? 'حذف التقييم' : 'Yorumu Sil'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Header and Quick Stats */}
      <div className="bg-white border border-slate-200/90 rounded-3xl p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center text-lg font-black">
              🔔
            </div>
            <div>
              <h2 className="text-lg font-black text-slate-900">
                {isAr ? 'سجل الإشعارات والأحداث الحية' : 'Canlı Bildirim ve Aktivite Günlüğü'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isAr ? 'متابعة حية لكافة عمليات المتجر (طلبات جديدة، عملاء، شكاوى، استفسارات، ودعم فني)' : 'Tüm mağaza hareketlerini canlı ve eşzamanlı takip edin.'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="bg-slate-50 border border-slate-200 px-3.5 py-1.5 rounded-xl text-xs font-black text-slate-700">
            {isAr ? 'غير مقروءة:' : 'Okunmamış:'}{' '}
            <span className="text-amber-600 font-mono text-sm">{unreadCount}</span>
          </div>

          <button
            onClick={markAllAsRead}
            disabled={unreadCount === 0}
            className="bg-slate-900 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-black px-4 py-2.5 rounded-xl transition shadow-xs flex items-center gap-2 cursor-pointer"
          >
            <i className="fas fa-check-double text-amber-400"></i>
            <span>{isAr ? 'تحديد الكل كمقروء' : 'Tümünü Okundu Say'}</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs & Search Controls */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-3">
          
          {/* Filter Pills */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setSelectedType('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
                selectedType === 'all'
                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {isAr ? 'الكل' : 'Tümü'} ({countsByType.all})
            </button>

            <button
              onClick={() => setSelectedType('order')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer ${
                selectedType === 'order'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <i className="fas fa-shopping-bag"></i>
              <span>{isAr ? 'الطلبات' : 'Siparişler'}</span>
              <span className="font-mono text-[11px] bg-black/10 px-1.5 rounded-full">
                {countsByType.order}
              </span>
            </button>

            <button
              onClick={() => setSelectedType('support')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer ${
                selectedType === 'support'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <i className="fas fa-comment-dots"></i>
              <span>{isAr ? 'الدعم الفني' : 'Destek'}</span>
              <span className="font-mono text-[11px] bg-black/10 px-1.5 rounded-full">
                {countsByType.support}
              </span>
            </button>

            <button
              onClick={() => setSelectedType('complaint')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer ${
                selectedType === 'complaint'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <i className="fas fa-exclamation-triangle"></i>
              <span>{isAr ? 'الشكاوى' : 'Şikayetler'}</span>
              <span className="font-mono text-[11px] bg-black/10 px-1.5 rounded-full">
                {countsByType.complaint}
              </span>
            </button>

            <button
              onClick={() => setSelectedType('contact')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer ${
                selectedType === 'contact'
                  ? 'bg-orange-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <i className="fas fa-envelope-open-text"></i>
              <span>{isAr ? 'رسائل تواصل' : 'İletişim'}</span>
              <span className="font-mono text-[11px] bg-black/10 px-1.5 rounded-full">
                {countsByType.contact}
              </span>
            </button>

            <button
              onClick={() => setSelectedType('user')}
              className={`px-3 py-1.5 rounded-xl text-xs font-black transition flex items-center gap-1.5 cursor-pointer ${
                selectedType === 'user'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <i className="fas fa-user-plus"></i>
              <span>{isAr ? 'العملاء' : 'Kullanıcılar'}</span>
              <span className="font-mono text-[11px] bg-black/10 px-1.5 rounded-full">
                {countsByType.user}
              </span>
            </button>
          </div>

          {/* Search Input */}
          <div className="relative w-full sm:w-64 shrink-0">
            <i className="fas fa-search absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none"></i>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isAr ? 'بحث في الإشعارات...' : 'Bildirimlerde ara...'}
              className="w-full ps-9 pe-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-amber-500/20"
            />
          </div>
        </div>
      </div>

      {/* Notifications Cards Stream */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-3xl p-12 text-center shadow-xs">
            <div className="w-14 h-14 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mx-auto mb-3 text-xl">
              <i className="fas fa-bell-slash"></i>
            </div>
            <h3 className="text-base font-black text-slate-800">
              {isAr ? 'لا توجد إشعارات تطابق اختيارك' : 'Bildirim bulunamadı'}
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              {isAr ? 'لا توجد أنشطة مسجلة في هذا القسم حالياً، سيتم التحديث تلقائياً فور وجود أي حركة.' : 'Bu filtrelere uygun bir hareket bulunmuyor.'}
            </p>
          </div>
        ) : (
          filtered.map(item => (
            <div
              key={item.id}
              onClick={() => markAsRead(item.id)}
              className={`bg-white border rounded-2xl p-4 md:p-5 transition shadow-xs hover:shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4 relative group ${
                !item.isRead ? 'border-amber-400 bg-amber-50/20 shadow-amber-500/5' : 'border-slate-200/90'
              }`}
            >
              {/* Left Side: Badge & Info */}
              <div className="flex items-start gap-3.5 min-w-0">
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center text-base shrink-0 shadow-xs ${item.colorClass}`}>
                  <i className={item.icon}></i>
                </div>

                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-black uppercase px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200">
                      {isAr ? item.badgeTextAr : item.badgeTextTr}
                    </span>
                    {!item.isRead && (
                      <span className="text-[11px] font-black bg-amber-500 text-slate-950 px-2 py-0.5 rounded-md animate-pulse">
                        {isAr ? 'جديد ⚡' : 'Yeni'}
                      </span>
                    )}
                    <span className="text-[11px] font-mono font-bold text-slate-400">
                      🕒 {new Date(item.timestamp).toLocaleString(isAr ? 'ar-EG-u-nu-latn' : 'tr-TR')}
                    </span>
                  </div>

                  <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-amber-600 transition">
                    {isAr ? item.titleAr : item.titleTr}
                  </h3>

                  <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 p-2.5 rounded-xl mt-2 leading-relaxed">
                    {isAr ? item.descAr : item.descTr}
                  </p>
                </div>
              </div>

              {/* Right Side: Action Buttons */}
              <div className="flex items-center gap-2 shrink-0 border-t md:border-t-0 pt-3 md:pt-0 border-slate-100">
                {item.type === 'order' && item.rawOrder && onSelectOrder && (
                  <button
                    onClick={() => onSelectOrder(item.rawOrder!)}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black px-4 py-2.5 rounded-xl transition shadow-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <i className="fas fa-box-open"></i>
                    <span>{isAr ? 'عرض تفاصيل الطلب 📦' : 'Sipariş Detayları 📦'}</span>
                  </button>
                )}

                {item.type === 'user' && item.rawUser && onSelectUser && (
                  <button
                    onClick={() => onSelectUser(item.rawUser!)}
                    className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-black px-4 py-2.5 rounded-xl transition shadow-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <i className="fas fa-user-gear"></i>
                    <span>{isAr ? 'ملف العميل 👤' : 'Müşteri Profili 👤'}</span>
                  </button>
                )}

                {(item.type === 'support' || item.type === 'complaint' || item.type === 'contact') && onSwitchTab && (
                  <button
                    onClick={() => onSwitchTab('chats')}
                    className="bg-amber-600 hover:bg-amber-500 text-white text-xs font-black px-4 py-2.5 rounded-xl transition shadow-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <i className="fas fa-comment-alt"></i>
                    <span>{isAr ? 'فتح المحادثة والرد 💬' : 'Mesaja Git 💬'}</span>
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

    </div>
  );
};
