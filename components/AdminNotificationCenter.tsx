import React, { useState, useEffect, useMemo } from 'react';
import { Order, User, Lang, SupportMessage, Complaint, ContactMessage } from '../types';
import { formatOrderId } from '../utils/orderUtils';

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

export interface AdminNotificationItem {
  id: string;
  type: 'order' | 'user' | 'quote' | 'support' | 'complaint' | 'contact';
  titleAr: string;
  titleTr: string;
  descAr: string;
  descTr: string;
  timestamp: string;
  timeAgo: string;
  isRead: boolean;
  targetId?: string;
  icon: string;
  colorClass: string;
}

export const AdminNotificationCenter: React.FC<AdminNotificationCenterProps> = ({
  orders = [],
  users = [],
  supportMessages = [],
  complaints = [],
  contactMessages = [],
  lang = 'ar',
  onSelectOrder,
  onSelectUser,
  onSwitchTab
}) => {
  const isAr = lang === 'ar';
  const [isOpen, setIsOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'all' | 'order' | 'user' | 'support'>('all');
  const [readIds, setReadIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('alaa_admin_read_notifications') || '[]');
    } catch {
      return [];
    }
  });

  // Save read state to local storage
  useEffect(() => {
    localStorage.setItem('alaa_admin_read_notifications', JSON.stringify(readIds));
  }, [readIds]);

  // Construct notifications dynamically from live store data
  const notifications = useMemo(() => {
    const list: AdminNotificationItem[] = [];

    // 1. Orders Notifications
    orders.forEach((ord) => {
      const cleanId = formatOrderId(ord.id);
      const isNew = ord.status === 'received' || ord.status === 'pending_payment';
      const orderDate = ord.date || ord.createdAt || new Date().toISOString().split('T')[0];
      
      list.push({
        id: `ord_${ord.id}`,
        type: 'order',
        titleAr: `طلب جديد ${cleanId} من ${ord.customerName || 'عميل'}`,
        titleTr: `Yeni Sipariş ${cleanId} - ${ord.customerName || 'Müşteri'}`,
        descAr: `قام العميل بطلب ${ord.items?.length || 1} منتجات بقيمة إجمالية ${ord.totalAmount || 0} TL (${ord.paymentStatus === 'paid' ? 'تم الدفع ✅' : 'في الانتظار ⏳'})`,
        descTr: `${ord.items?.length || 1} ürün, Toplam ${ord.totalAmount || 0} TL (${ord.paymentStatus === 'paid' ? 'Ödendi' : 'Bekliyor'})`,
        timestamp: orderDate,
        timeAgo: orderDate,
        isRead: readIds.includes(`ord_${ord.id}`),
        targetId: ord.id,
        icon: 'fas fa-shopping-bag',
        colorClass: 'bg-emerald-500 text-white'
      });
    });

    // 2. User Signups / Logins
    users.forEach((u) => {
      const userDate = u.createdAt ? new Date(u.createdAt).toISOString().split('T')[0] : 'أحدث';
      list.push({
        id: `usr_${u.id}`,
        type: 'user',
        titleAr: `تسجيل عميل جديد: ${u.name || ''} ${u.lastName || ''}`,
        titleTr: `Yeni Kullanıcı Kaydı: ${u.name || ''} ${u.lastName || ''}`,
        descAr: `قام العميل بتسجيل الدخول / إنشاء حساب جديد برقم هاتف: ${u.phone || 'غير محدد'} (${u.city || 'تركيا'})`,
        descTr: `Telefon: ${u.phone || 'N/A'}, Şehir: ${u.city || 'Türkiye'}`,
        timestamp: userDate,
        timeAgo: userDate,
        isRead: readIds.includes(`usr_${u.id}`),
        targetId: u.id,
        icon: 'fas fa-user-plus',
        colorClass: 'bg-blue-500 text-white'
      });
    });

    // 3. Contact Form Messages
    contactMessages.forEach((msg) => {
      const msgDate = msg.createdAt ? new Date(msg.createdAt).toISOString().split('T')[0] : 'اليوم';
      list.push({
        id: `contact_${msg.id}`,
        type: 'contact',
        titleAr: `📬 استفسار جديد من: ${msg.name}`,
        titleTr: `📬 Yeni İletişim Mesajı: ${msg.name}`,
        descAr: `الموضوع: ${msg.subject || 'استفسار'} | هاتف: ${msg.phone || 'غير محدد'} | الرسالة: ${msg.message.slice(0, 70)}...`,
        descTr: `Konu: ${msg.subject || 'İletişim'} | Tel: ${msg.phone || 'N/A'} | Mesaj: ${msg.message.slice(0, 70)}...`,
        timestamp: msgDate,
        timeAgo: 'جديد',
        isRead: readIds.includes(`contact_${msg.id}`),
        targetId: msg.id,
        icon: 'fas fa-envelope-open-text',
        colorClass: 'bg-orange-500 text-white'
      });
    });

    // 4. Support & Complaints
    supportMessages.forEach((msg) => {
      list.push({
        id: `sup_${msg.id}`,
        type: 'support',
        titleAr: `رسالة دعم من ${msg.userName || 'مستخدم'}`,
        titleTr: `Destek Mesajı: ${msg.userName || 'Kullanıcı'}`,
        descAr: `الموضوع: ${msg.message?.slice(0, 70)}...`,
        descTr: `Konu: ${msg.message?.slice(0, 70)}...`,
        timestamp: msg.createdAt ? new Date(msg.createdAt).toISOString().split('T')[0] : 'اليوم',
        timeAgo: 'جديد',
        isRead: readIds.includes(`sup_${msg.id}`),
        targetId: msg.id,
        icon: 'fas fa-comment-dots',
        colorClass: 'bg-amber-500 text-white'
      });
    });

    // Sort newest first
    return list;
  }, [orders, users, contactMessages, supportMessages, readIds]);

  const unreadCount = useMemo(() => {
    return notifications.filter(n => !n.isRead).length;
  }, [notifications]);

  const filteredNotifications = useMemo(() => {
    if (activeFilter === 'all') return notifications;
    if (activeFilter === 'order') return notifications.filter(n => n.type === 'order');
    if (activeFilter === 'user') return notifications.filter(n => n.type === 'user');
    return notifications.filter(n => n.type === 'support' || n.type === 'complaint' || n.type === 'quote');
  }, [notifications, activeFilter]);

  const handleMarkAllRead = () => {
    const allIds = notifications.map(n => n.id);
    setReadIds(allIds);
  };

  const handleItemClick = (item: AdminNotificationItem) => {
    if (!readIds.includes(item.id)) {
      setReadIds(prev => [...prev, item.id]);
    }
    setIsOpen(false);

    if (item.type === 'order' && item.targetId && onSelectOrder) {
      if (onSwitchTab) onSwitchTab('orders');
      onSelectOrder(item.targetId);
    } else if (item.type === 'user' && onSwitchTab) {
      onSwitchTab('users');
    } else if ((item.type === 'support' || item.type === 'complaint') && onSwitchTab) {
      onSwitchTab('chats');
    }
  };

  return (
    <div 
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
        className="relative bg-white/10 hover:bg-white/20 text-white p-2.5 rounded-xl transition border border-white/15 flex items-center justify-center cursor-pointer active:scale-95 z-10"
        title={isAr ? 'انقر للفتح الشامل بصفحة خاصة، أو حرك الماوس للمعاينة السريعة' : 'Tıkla ve Sayfayı Aç veya Üzerine Gel'}
      >
        <i className="fas fa-bell text-amber-300 text-base"></i>
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 bg-rose-500 text-white text-[10px] font-black min-w-5 h-5 px-1 rounded-full flex items-center justify-center border-2 border-slate-900 shadow-md animate-pulse">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Backdrop overlay for closing dropdown cleanly without clipping */}
      {isOpen && (
        <div 
          className="fixed inset-0 z-[99998] bg-black/20 backdrop-blur-[1px] transition-opacity"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* Facebook-style Notifications Dropdown Panel */}
      {isOpen && (
        <div className="absolute left-0 sm:left-auto right-0 sm:-right-4 top-full mt-3 w-[calc(100vw-2rem)] sm:w-96 bg-white rounded-3xl shadow-2xl border border-slate-200 z-[99999] overflow-hidden text-slate-800 animate-fade-in text-start max-h-[85vh] flex flex-col">
          
          {/* Header */}
          <div className="bg-slate-900 text-white p-4 flex items-center justify-between border-b border-slate-800 shrink-0">
            <div className="flex items-center gap-2">
              <i className="fas fa-bell text-amber-400 text-base"></i>
              <h3 className="font-black text-sm">
                {isAr ? 'إشعارات المتجر الحية' : 'Mağaza Bildirimleri'}
              </h3>
              {unreadCount > 0 && (
                <span className="bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px] font-bold px-2 py-0.5 rounded-full">
                  {unreadCount} {isAr ? 'جديد' : 'Yeni'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="text-[10px] text-amber-300 hover:text-amber-200 font-bold underline cursor-pointer"
                >
                  {isAr ? 'تحديد الكل كمقروء' : 'Tümünü Okundu İşaretle'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="w-7 h-7 bg-white/10 hover:bg-white/20 text-white rounded-full flex items-center justify-center transition cursor-pointer"
              >
                <i className="fas fa-times text-xs"></i>
              </button>
            </div>
          </div>

          {/* Filter Tabs */}
          <div className="flex items-center gap-1 p-2 bg-slate-50 border-b border-slate-200 text-xs font-bold overflow-x-auto shrink-0">
            <button
              type="button"
              onClick={() => setActiveFilter('all')}
              className={`px-3 py-1.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
                activeFilter === 'all' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              {isAr ? 'الكل' : 'Tümü'} ({notifications.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('order')}
              className={`px-3 py-1.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
                activeFilter === 'order' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              🛒 {isAr ? 'الطلبات' : 'Siparişler'}
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('user')}
              className={`px-3 py-1.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
                activeFilter === 'user' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              👤 {isAr ? 'الزبائن' : 'Müşteriler'}
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('support')}
              className={`px-3 py-1.5 rounded-xl transition cursor-pointer whitespace-nowrap ${
                activeFilter === 'support' ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              💬 {isAr ? 'الرسائل' : 'Mesajlar'}
            </button>
          </div>

          {/* Notification Items List */}
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 custom-scrollbar flex-1 relative">
            {filteredNotifications.length === 0 ? (
              <div className="p-8 text-center text-slate-400 space-y-2">
                <i className="far fa-bell-slash text-3xl text-slate-300"></i>
                <p className="text-xs font-bold">
                  {isAr ? 'لا يوجد إشعارات حالياً' : 'Henüz bildirim yok'}
                </p>
              </div>
            ) : (
              filteredNotifications.map((item) => (
                <div
                  key={item.id}
                  onClick={() => handleItemClick(item)}
                  title={isAr ? 'انقر للانتقال المباشر وتفقد التفاصيل' : 'Tıklayarak detaylara gidin'}
                  className={`p-3.5 hover:bg-amber-50/80 hover:shadow-xs transition duration-150 cursor-pointer flex items-start gap-3 relative group ${
                    !item.isRead ? 'bg-amber-50/40 border-r-4 border-amber-500' : ''
                  }`}
                >
                  <span className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 shadow-xs group-hover:scale-110 transition duration-150 ${item.colorClass}`}>
                    <i className={item.icon}></i>
                  </span>

                  <div className="flex-1 min-w-0 text-start">
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <h4 className="text-xs font-extrabold text-slate-850 truncate group-hover:text-amber-600 transition">
                        {isAr ? item.titleAr : item.titleTr}
                      </h4>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {item.timeAgo}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-snug line-clamp-2 mb-1.5 font-medium">
                      {isAr ? item.descAr : item.descTr}
                    </p>

                    <div className="flex items-center justify-between text-[10px] font-black text-amber-600 group-hover:text-amber-700">
                      <span>{isAr ? 'اضغط للمعاينة والفتح المباشر ↗' : 'Tıkla ve Detayı Aç ↗'}</span>
                      <span className="opacity-0 group-hover:opacity-100 transition text-[9px] bg-amber-100 text-amber-900 px-1.5 py-0.5 rounded-md font-bold">
                        {isAr ? 'معاينة فورية' : 'Önizle'}
                      </span>
                    </div>
                  </div>

                  {!item.isRead && (
                    <span className="w-2.5 h-2.5 bg-amber-500 rounded-full shrink-0 my-auto animate-pulse"></span>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Footer */}
          <div className="p-2.5 bg-slate-50 border-t border-slate-200 text-center shrink-0">
            <button
              type="button"
              onClick={() => {
                if (onSwitchTab) onSwitchTab('live_notifications');
                setIsOpen(false);
              }}
              className="text-xs text-amber-600 hover:text-amber-700 font-black cursor-pointer flex items-center justify-center gap-1.5 w-full py-1 rounded-xl hover:bg-amber-100/50 transition"
            >
              <i className="fas fa-external-link-alt text-[10px]"></i>
              <span>{isAr ? 'فتح صفحة سجل الإشعارات والعمليات الشاملة ←' : 'Tüm Bildirimler Sayfasını Aç ←'}</span>
            </button>
          </div>

        </div>
      )}
    </div>
  );
};
