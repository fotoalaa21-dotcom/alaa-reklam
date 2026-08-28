import React, { useState, useMemo } from 'react';
import { Order, User, Lang, SupportMessage, Complaint } from '../types';
import { formatOrderId } from '../utils/orderUtils';

interface AdminLiveNotificationsListProps {
  orders: Order[];
  users: User[];
  supportMessages?: SupportMessage[];
  complaints?: Complaint[];
  lang: Lang;
  onSelectOrder?: (order: Order) => void;
  onSelectUser?: (user: User) => void;
  onSwitchTab?: (tab: string) => void;
  showToast?: (msg: string, type: 'success' | 'error' | 'info') => void;
}

export const AdminLiveNotificationsList: React.FC<AdminLiveNotificationsListProps> = ({
  orders = [],
  users = [],
  supportMessages = [],
  complaints = [],
  lang = 'ar',
  onSelectOrder,
  onSelectUser,
  onSwitchTab,
  showToast
}) => {
  const isAr = lang === 'ar';
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<'all' | 'order' | 'user' | 'support' | 'complaint'>('all');
  const [readIds, setReadIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('alaa_admin_read_notifications') || '[]');
    } catch {
      return [];
    }
  });

  const markAsRead = (id: string) => {
    if (!readIds.includes(id)) {
      const updated = [...readIds, id];
      setReadIds(updated);
      localStorage.setItem('alaa_admin_read_notifications', JSON.stringify(updated));
    }
  };

  const markAllAsRead = () => {
    const all = allNotifications.map(n => n.id);
    setReadIds(all);
    localStorage.setItem('alaa_admin_read_notifications', JSON.stringify(all));
    if (showToast) showToast(isAr ? 'تم تحديد جميع الإشعارات كمقروءة' : 'Tüm bildirimler okundu işaretlendi', 'success');
  };

  // Build unified list from all store activities
  const allNotifications = useMemo(() => {
    const list: Array<{
      id: string;
      type: 'order' | 'user' | 'support' | 'complaint';
      title: string;
      subtitle: string;
      desc: string;
      timestamp: string;
      formattedDate: string;
      rawOrder?: Order;
      rawUser?: User;
      isRead: boolean;
      icon: string;
      color: string;
      badgeText: string;
    }> = [];

    // 1. Orders
    orders.forEach(ord => {
      const cleanId = formatOrderId(ord.id);
      const createdStr = ord.createdAt || ord.date || new Date().toISOString();
      list.push({
        id: `ord_${ord.id}`,
        type: 'order',
        title: `${isAr ? 'طلب شراء وتفصيل جديد' : 'Yeni Sipariş'}: ${cleanId}`,
        subtitle: `${ord.customerName || (isAr ? 'عميل' : 'Müşteri')} | ${ord.customerPhone || ''}`,
        desc: `${isAr ? 'عدد المنتجات' : 'Ürün Sayısı'}: ${ord.items?.length || 1} | ${isAr ? 'المبلغ الإجمالي' : 'Toplam'}: ${ord.totalAmount} TL (${ord.paymentStatus === 'paid' ? (isAr ? 'تم الدفع ✅' : 'Ödendi') : (isAr ? 'الدفع معلق ⏳' : 'Bekliyor')})`,
        timestamp: createdStr,
        formattedDate: new Date(createdStr).toLocaleString(isAr ? 'ar-EG-u-nu-latn' : 'tr-TR'),
        rawOrder: ord,
        isRead: readIds.includes(`ord_${ord.id}`),
        icon: 'fas fa-shopping-bag',
        color: 'bg-emerald-500 text-white',
        badgeText: isAr ? 'طلب جديد 📦' : 'Sipariş 📦'
      });
    });

    // 2. Users
    users.forEach(u => {
      const createdStr = u.createdAt || new Date().toISOString();
      list.push({
        id: `usr_${u.id}`,
        type: 'user',
        title: `${isAr ? 'تسجيل زبون جديد' : 'Yeni Müşteri'}: ${u.name || ''} ${u.lastName || ''}`,
        subtitle: `${u.phone || (isAr ? 'بدون هاتف' : 'Telefon yok')} | ${u.email || ''}`,
        desc: `${isAr ? 'المدينة/العنوان' : 'Şehir'}: ${u.city || (isAr ? 'غير محدد' : 'N/A')} - ${isAr ? 'تم تسجيل الدخول وتوثيق الحساب' : 'Hesap Doğrulandı'}`,
        timestamp: createdStr,
        formattedDate: new Date(createdStr).toLocaleString(isAr ? 'ar-EG-u-nu-latn' : 'tr-TR'),
        rawUser: u,
        isRead: readIds.includes(`usr_${u.id}`),
        icon: 'fas fa-user-plus',
        color: 'bg-blue-500 text-white',
        badgeText: isAr ? 'عميل جديد 👤' : 'Müşteri 👤'
      });
    });

    // 3. Support Messages
    supportMessages.forEach(msg => {
      const createdStr = msg.timestamp ? new Date(msg.timestamp).toISOString() : new Date().toISOString();
      list.push({
        id: `sup_${msg.id}`,
        type: 'support',
        title: `${isAr ? 'رسالة استفسار ودعم فني' : 'Destek Mesajı'}`,
        subtitle: `${msg.senderName || (isAr ? 'عميل' : 'Müşteri')}`,
        desc: `${msg.text || ''}`,
        timestamp: createdStr,
        formattedDate: new Date(createdStr).toLocaleString(isAr ? 'ar-EG-u-nu-latn' : 'tr-TR'),
        isRead: readIds.includes(`sup_${msg.id}`),
        icon: 'fas fa-comments',
        color: 'bg-amber-500 text-white',
        badgeText: isAr ? 'محادثة دعم 💬' : 'Destek 💬'
      });
    });

    // 4. Complaints
    complaints.forEach(cmp => {
      const createdStr = cmp.createdAt || new Date().toISOString();
      list.push({
        id: `cmp_${cmp.id}`,
        type: 'complaint',
        title: `${isAr ? 'بلاغ / شكوى جديدة' : 'Yeni Şikayet'}: ${cmp.subject || ''}`,
        subtitle: `${cmp.userName || (isAr ? 'عميل' : 'Müşteri')} | ${cmp.userPhone || ''}`,
        desc: `${cmp.details || ''}`,
        timestamp: createdStr,
        formattedDate: new Date(createdStr).toLocaleString(isAr ? 'ar-EG-u-nu-latn' : 'tr-TR'),
        isRead: readIds.includes(`cmp_${cmp.id}`),
        icon: 'fas fa-exclamation-triangle',
        color: 'bg-red-500 text-white',
        badgeText: isAr ? 'بلاغ شكوى ⚠️' : 'Şikayet ⚠️'
      });
    });

    // Sort newest first
    return list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [orders, users, supportMessages, complaints, readIds, isAr]);

  // Filtered List
  const filtered = useMemo(() => {
    return allNotifications.filter(item => {
      const matchesType = selectedType === 'all' || item.type === selectedType;
      const q = searchQuery.toLowerCase().trim();
      if (!q) return matchesType;
      const matchesSearch = 
        item.title.toLowerCase().includes(q) || 
        item.subtitle.toLowerCase().includes(q) || 
        item.desc.toLowerCase().includes(q);
      return matchesType && matchesSearch;
    });
  }, [allNotifications, selectedType, searchQuery]);

  const unreadCount = allNotifications.filter(n => !n.isRead).length;

  return (
    <div className="space-y-6 text-start animate-fade-in font-sans">
      
      {/* Top Banner & Stats */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 border border-slate-800 rounded-3xl p-6 text-white shadow-xl relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-emerald-500 animate-ping"></span>
              <span className="text-xs font-black uppercase tracking-wider text-amber-400 bg-amber-400/10 px-2.5 py-0.5 rounded-full border border-amber-400/20">
                {isAr ? 'سجل المتجر الحي 24/7' : 'Canlı Mağaza Kayıtları'}
              </span>
            </div>
            <h2 className="text-xl md:text-2xl font-black text-white">
              {isAr ? 'مركز سجل الإشعارات والعمليات الشامل 🔔' : 'Tüm Mağaza Bildirim Günlüğü 🔔'}
            </h2>
            <p className="text-xs text-slate-300 max-w-xl leading-relaxed">
              {isAr 
                ? 'استعراض فوري لكافة الطلبات المستلمة، الزبائن المسجلين، رسائل الدعم الفني والشكاوى مع إمكانية التصفية والمعاينة المباشرة.'
                : 'Tüm siparişler, yeni kullanıcılar, destek mesajları ve şikayetlerin canlı akışı ve detayları.'}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={markAllAsRead}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2.5 rounded-2xl font-black text-xs transition shadow-md cursor-pointer flex items-center gap-2"
            >
              <i className="fas fa-check-double"></i>
              <span>{isAr ? 'تحديد الكل كمقروء' : 'Tümünü Okundu İşaretle'}</span>
            </button>
          </div>
        </div>

        {/* Quick KPI Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-6 border-t border-slate-800">
          <div className="bg-white/5 border border-white/10 rounded-2xl p-3 text-center">
            <span className="text-[10px] text-slate-400 block font-bold">{isAr ? 'غير مقروءة' : 'Okunmamış'}</span>
            <span className="text-lg font-black text-amber-400 font-mono">{unreadCount}</span>
          </div>
          <div className="bg-white/5 border border-white/10 rounded-2xl p-3 text-center">
            <span className="text-[10px] text-slate-400 block font-bold">{isAr ? 'إجمالي الطلبات' : 'Siparişler'}</span>
            <span className="text-lg font-black text-emerald-400 font-mono">{orders.length}</span>
          </div>
          <div className="bg-white/5 border border-white/10 rounded-2xl p-3 text-center">
            <span className="text-[10px] text-slate-400 block font-bold">{isAr ? 'الزبائن المسجلين' : 'Kullanıcılar'}</span>
            <span className="text-lg font-black text-blue-400 font-mono">{users.length}</span>
          </div>
          <div className="bg-white/5 border border-white/10 rounded-2xl p-3 text-center">
            <span className="text-[10px] text-slate-400 block font-bold">{isAr ? 'رسائل الدعم' : 'Mesajlar'}</span>
            <span className="text-lg font-black text-purple-400 font-mono">{supportMessages.length + complaints.length}</span>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white border border-slate-200/90 rounded-3xl p-4 shadow-xs flex flex-col md:flex-row items-center justify-between gap-4">
        
        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0 custom-scrollbar">
          <button
            onClick={() => setSelectedType('all')}
            className={`px-3.5 py-2 rounded-2xl text-xs font-black transition cursor-pointer whitespace-nowrap ${
              selectedType === 'all' ? 'bg-slate-900 text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            🌐 {isAr ? 'الكل' : 'Tümü'} ({allNotifications.length})
          </button>
          <button
            onClick={() => setSelectedType('order')}
            className={`px-3.5 py-2 rounded-2xl text-xs font-black transition cursor-pointer whitespace-nowrap ${
              selectedType === 'order' ? 'bg-emerald-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            📦 {isAr ? 'الطلبات' : 'Siparişler'} ({orders.length})
          </button>
          <button
            onClick={() => setSelectedType('user')}
            className={`px-3.5 py-2 rounded-2xl text-xs font-black transition cursor-pointer whitespace-nowrap ${
              selectedType === 'user' ? 'bg-blue-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            👤 {isAr ? 'الزبائن' : 'Müşteriler'} ({users.length})
          </button>
          <button
            onClick={() => setSelectedType('support')}
            className={`px-3.5 py-2 rounded-2xl text-xs font-black transition cursor-pointer whitespace-nowrap ${
              selectedType === 'support' ? 'bg-amber-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            💬 {isAr ? 'الدعم' : 'Destek'} ({supportMessages.length})
          </button>
          <button
            onClick={() => setSelectedType('complaint')}
            className={`px-3.5 py-2 rounded-2xl text-xs font-black transition cursor-pointer whitespace-nowrap ${
              selectedType === 'complaint' ? 'bg-red-600 text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            ⚠️ {isAr ? 'الشكاوى' : 'Şikayetler'} ({complaints.length})
          </button>
        </div>

        {/* Live Search Input */}
        <div className="relative w-full md:w-72">
          <i className="fas fa-search absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs rtl:left-auto rtl:right-3.5"></i>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isAr ? 'بحث برقم الطلب، الاسم، أو التفاصيل...' : 'Arama yap...'}
            className="w-full bg-slate-50 border border-slate-200 rounded-2xl py-2 px-9 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500 transition font-medium"
          />
          {searchQuery && (
            <button 
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs rtl:right-auto rtl:left-3"
            >
              <i className="fas fa-times"></i>
            </button>
          )}
        </div>
      </div>

      {/* Main Notifications Cards Stream */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-3xl p-12 text-center text-slate-400 space-y-3">
            <i className="far fa-bell-slash text-4xl text-slate-300"></i>
            <p className="text-sm font-bold">
              {isAr ? 'لا توجد إشعارات مطابقة لمعايير البحث حالياً' : 'Eşleşen bildirim bulunamadı'}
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
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center text-base shrink-0 shadow-xs ${item.color}`}>
                  <i className={item.icon}></i>
                </div>

                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200">
                      {item.badgeText}
                    </span>
                    {!item.isRead && (
                      <span className="text-[9px] font-black bg-amber-500 text-slate-950 px-2 py-0.5 rounded-md animate-pulse">
                        {isAr ? 'جديد ⚡' : 'Yeni'}
                      </span>
                    )}
                    <span className="text-[11px] font-mono font-bold text-slate-400">
                      🕒 {item.formattedDate}
                    </span>
                  </div>

                  <h3 className="text-sm font-extrabold text-slate-900 group-hover:text-amber-600 transition">
                    {item.title}
                  </h3>
                  
                  <p className="text-xs text-slate-500 font-bold">
                    👤 {item.subtitle}
                  </p>

                  <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 p-2.5 rounded-xl mt-2 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              </div>

              {/* Right Side: Action Buttons */}
              <div className="flex items-center gap-2 shrink-0 border-t md:border-t-0 pt-3 md:pt-0 border-slate-100">
                {item.type === 'order' && item.rawOrder && (
                  <button
                    onClick={() => onSelectOrder && onSelectOrder(item.rawOrder!)}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black px-4 py-2.5 rounded-xl transition shadow-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <i className="fas fa-box-open"></i>
                    <span>{isAr ? 'عرض تفاصيل الطلب 📦' : 'Sipariş Detayları 📦'}</span>
                  </button>
                )}

                {item.type === 'user' && item.rawUser && (
                  <button
                    onClick={() => onSelectUser && onSelectUser(item.rawUser!)}
                    className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-black px-4 py-2.5 rounded-xl transition shadow-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <i className="fas fa-user-gear"></i>
                    <span>{isAr ? 'ملف العميل 👤' : 'Müşteri Profili 👤'}</span>
                  </button>
                )}

                {(item.type === 'support' || item.type === 'complaint') && (
                  <button
                    onClick={() => onSwitchTab && onSwitchTab(item.type === 'complaint' ? 'complaints' : 'chats')}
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
