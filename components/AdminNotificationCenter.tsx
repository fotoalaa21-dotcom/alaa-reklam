import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Order, User, Lang, SupportMessage, Complaint, ContactMessage } from '../types';
import { buildAdminNotifications, AdminNotification } from '../utils/adminNotificationBuilder';
import { useAdminInbox } from '../context/AdminInboxContext';

interface AdminNotificationCenterProps {
  orders: Order[];
  users: User[];
  supportMessages?: SupportMessage[];
  complaints?: Complaint[];
  contactMessages?: ContactMessage[];
  lang: Lang;
  onSelectOrder?: (orderId: string) => void;
  onSelectUser?: (userId: string) => void;
  onSwitchTab?: (tab: any) => void;
}

export type AdminNotificationItem = AdminNotification;

export const AdminNotificationCenter: React.FC<AdminNotificationCenterProps> = ({
  orders = [],
  users = [],
  supportMessages: propSupportMessages,
  complaints: propComplaints,
  contactMessages: propContactMessages,
  lang = 'ar',
  onSelectOrder,
  onSelectUser,
  onSwitchTab
}) => {
  const isAr = lang === 'ar';
  const [isOpen, setIsOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'all' | 'order' | 'user' | 'support' | 'contact' | 'complaint'>('all');
  const containerRef = useRef<HTMLDivElement>(null);

  const inbox = useAdminInbox();
  const effectiveSupport = inbox.supportMessages;
  const effectiveComplaints = inbox.complaints;
  const effectiveContact = inbox.contactMessages;
  const effectiveReadIds = inbox.readIds;

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Construct notifications using the unified builder (Single Source of Truth)
  const { notifications, unreadCount, unreadCountsByType } = useMemo(() => {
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

  const filteredNotifications = useMemo(() => {
    if (activeFilter === 'all') return notifications;
    return notifications.filter(n => n.type === activeFilter);
  }, [notifications, activeFilter]);

  const handleMarkAllRead = () => {
    const allIds = notifications.map(n => n.id);
    inbox.markAllAsRead(allIds);
  };

  const handleItemClick = (item: AdminNotification) => {
    inbox.markAsRead(item.id);
    setIsOpen(false);

    if (item.type === 'order' && item.targetId && onSelectOrder) {
      if (onSwitchTab) onSwitchTab('orders');
      onSelectOrder(item.targetId);
    } else if (item.type === 'user' && onSwitchTab) {
      if (onSwitchTab) onSwitchTab('users');
      if (item.targetId && onSelectUser) {
        const targetUser = users.find(u => u.id === item.targetId);
        if (targetUser) onSelectUser(item.targetId);
      }
    } else if (item.type === 'support' || item.type === 'complaint' || item.type === 'contact') {
      if (onSwitchTab) onSwitchTab('chats');
    }
  };

  return (
    <div 
      ref={containerRef}
      className="relative inline-block"
      onMouseEnter={() => setIsOpen(true)}
    >
      {/* Bell Trigger Button */}
      <button
        type="button"
        onClick={() => {
          if (onSwitchTab) onSwitchTab('live_notifications');
          setIsOpen(false);
        }}
        className="relative h-9 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold rounded-xl transition border border-slate-200/90 flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 z-10"
        title={isAr ? 'انقر للفتح الشامل بصفحة خاصة، أو حرك الماوس للمعاينة السريعة' : 'Tıkla ve Sayfayı Aç veya Üzerine Gel'}
      >
        <i className="fas fa-bell text-amber-500 text-sm"></i>
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 bg-rose-500 text-white text-[11px] font-black min-w-4.5 h-4.5 px-1 rounded-full flex items-center justify-center border-2 border-white shadow-xs animate-pulse">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Mobile backdrop for easy dismissal */}
      {isOpen && (
        <div className="fixed inset-0 bg-slate-950/20 backdrop-blur-2xs z-[99998] sm:hidden" onClick={() => setIsOpen(false)} />
      )}

      {/* Dropdown Menu */}
      {isOpen && (
        <div 
          className={`fixed inset-x-3 top-14 sm:inset-x-auto sm:top-auto sm:absolute ${isAr ? 'sm:left-0 sm:right-auto' : 'sm:right-0 sm:left-auto'} sm:mt-2 w-auto sm:w-[420px] max-w-[calc(100vw-1.5rem)] bg-white rounded-3xl shadow-2xl border border-slate-200/90 overflow-hidden z-[99999] animate-fade-in text-start`}
        >
          {/* Header */}
          <div className="bg-gradient-to-r from-slate-900 to-slate-800 p-4 text-white flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-orange-500/20 text-orange-400 flex items-center justify-center text-sm font-black border border-orange-500/30">
                <i className="fas fa-bell"></i>
              </div>
              <div>
                <h4 className="font-black text-sm">
                  {isAr ? 'مركز الإشعارات الحية' : 'Canlı Bildirim Merkezi'}
                </h4>
                <p className="text-[11px] text-slate-300">
                  {unreadCount > 0 
                    ? (isAr ? `لديك ${unreadCount} إشعار غير مقروء` : `${unreadCount} okunmamış bildirim`)
                    : (isAr ? 'جميع الإشعارات مقروءة' : 'Tümü okundu')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-[11px] font-bold text-orange-400 hover:text-orange-300 hover:underline cursor-pointer bg-slate-800/80 px-2.5 py-1 rounded-lg border border-slate-700"
                >
                  {isAr ? 'تحديد الكل كمقروء' : 'Tümünü Okundu Say'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-slate-400 hover:text-white sm:hidden text-lg"
              >
                ✕
              </button>
            </div>
          </div>

          {/* ⚠️ Critical Red Error Banner in Notification Center */}
          {inbox.inboxError && (
            <div className="bg-rose-50 border-b border-rose-200 p-3 text-rose-900 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-black">⚠️ تعذّر تحميل {inbox.inboxError.collectionName}: ({inbox.inboxError.code})</span>
                <button
                  type="button"
                  onClick={inbox.retryListeners}
                  className="px-2 py-0.5 bg-rose-600 text-white font-bold rounded text-[11px]"
                >
                  إعادة المحاولة
                </button>
              </div>
              {inbox.inboxError.code === 'permission-denied' && (
                <p className="text-[11px] text-rose-700">
                  حسابك لا يملك صلاحية الموظف (Custom Claims). سجّل الخروج ثم الدخول من جديد.
                </p>
              )}
            </div>
          )}

          {/* Quick Category Filter Pills */}
          <div className="bg-slate-50 border-b border-slate-100 p-2 flex items-center gap-1.5 overflow-x-auto scrollbar-none text-[11px]">
            <button
              type="button"
              onClick={() => setActiveFilter('all')}
              className={`px-2.5 py-1 rounded-lg font-bold shrink-0 transition ${
                activeFilter === 'all' 
                  ? 'bg-orange-500 text-white shadow-xs' 
                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200/80'
              }`}
            >
              {isAr ? 'الكل' : 'Tümü'} ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('order')}
              className={`px-2.5 py-1 rounded-lg font-bold shrink-0 transition ${
                activeFilter === 'order' 
                  ? 'bg-emerald-600 text-white shadow-xs' 
                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200/80'
              }`}
            >
              📦 {isAr ? 'الطلبات' : 'Siparişler'} ({unreadCountsByType.order})
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('support')}
              className={`px-2.5 py-1 rounded-lg font-bold shrink-0 transition ${
                activeFilter === 'support' 
                  ? 'bg-amber-600 text-white shadow-xs' 
                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200/80'
              }`}
            >
              💬 {isAr ? 'الدعم' : 'Destek'} ({unreadCountsByType.support})
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('complaint')}
              className={`px-2.5 py-1 rounded-lg font-bold shrink-0 transition ${
                activeFilter === 'complaint' 
                  ? 'bg-rose-600 text-white shadow-xs' 
                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200/80'
              }`}
            >
              ⚠️ {isAr ? 'الشكاوى' : 'Şikayet'} ({unreadCountsByType.complaint})
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('contact')}
              className={`px-2.5 py-1 rounded-lg font-bold shrink-0 transition ${
                activeFilter === 'contact' 
                  ? 'bg-orange-600 text-white shadow-xs' 
                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200/80'
              }`}
            >
              📬 {isAr ? 'تواصل' : 'İletişim'} ({unreadCountsByType.contact})
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('user')}
              className={`px-2.5 py-1 rounded-lg font-bold shrink-0 transition ${
                activeFilter === 'user' 
                  ? 'bg-blue-600 text-white shadow-xs' 
                  : 'bg-white text-slate-600 hover:bg-slate-200 border border-slate-200/80'
              }`}
            >
              👤 {isAr ? 'العملاء' : 'Müşteriler'} ({unreadCountsByType.user})
            </button>
          </div>

          {/* Notifications Scroll List */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100 custom-scrollbar">
            {filteredNotifications.length === 0 ? (
              <div className="py-12 px-4 text-center">
                <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3 text-lg">
                  <i className="fas fa-check-double"></i>
                </div>
                <h5 className="font-bold text-slate-800 text-sm">
                  {isAr ? 'لا توجد إشعارات تطابق الفلتر' : 'Bildirim bulunmuyor'}
                </h5>
                <p className="text-xs text-slate-400 mt-1">
                  {isAr ? 'سيتم التنبيه هنا فوراً عند ورود أي نشاط جديد' : 'Yeni bir hareket olduğunda burada gösterilecektir'}
                </p>
              </div>
            ) : (
              filteredNotifications.map((notif) => (
                <div
                  key={notif.id}
                  onClick={() => handleItemClick(notif)}
                  className={`p-3.5 hover:bg-orange-50/50 transition cursor-pointer flex items-start gap-3 relative ${
                    !notif.isRead ? 'bg-orange-50/30 font-medium' : 'bg-white'
                  }`}
                >
                  {/* Status Indicator Dot */}
                  {!notif.isRead && (
                    <span className={`absolute ${isAr ? 'right-2' : 'left-2'} top-4 w-2 h-2 rounded-full bg-orange-500 animate-ping`} />
                  )}

                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-2xs ${notif.colorClass}`}>
                    <i className={`${notif.icon} text-sm`}></i>
                  </div>

                  <div className="flex-1 min-w-0 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <h5 className="text-xs font-black text-slate-900 truncate">
                        {isAr ? notif.titleAr : notif.titleTr}
                      </h5>
                      <span className="text-[11px] text-slate-400 font-mono shrink-0">
                        {notif.timeAgo}
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-600 line-clamp-2 leading-relaxed">
                      {isAr ? notif.descAr : notif.descTr}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Footer View All Link */}
          <div className="p-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
            <span className="text-[11px] text-slate-500 font-bold">
              {isAr ? 'مزامنة سحابية حية' : 'Canlı Bulut Senkronizasyonu'}
            </span>
            <button
              type="button"
              onClick={() => {
                if (onSwitchTab) onSwitchTab('live_notifications');
                setIsOpen(false);
              }}
              className="text-xs font-black text-orange-600 hover:text-orange-700 flex items-center gap-1 cursor-pointer"
            >
              <span>{isAr ? 'فتح صفحة السجل بالكامل' : 'Tüm Bildirimler'}</span>
              <i className={`fas fa-arrow-${isAr ? 'left' : 'right'} text-[11px]`}></i>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
