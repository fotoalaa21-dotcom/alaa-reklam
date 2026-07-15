import React, { useState, useEffect, useMemo } from 'react';
import { 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  Legend 
} from 'recharts';
import { 
  getOrdersFromFirestore, 
  getUsersFromFirestore, 
  saveOrderToFirestore, 
  listenToOrders,
  listenToChatLogs,
  listenToPromoNotifications,
  savePromoNotification,
  deletePromoNotification,
  listenToAllSupportMessages,
  saveSupportMessage
} from '../firebaseService';
import { Order, User, OrderStatus, PaymentStatus, Lang, SupportMessage } from '../types';
import ProductDetailModal from './ProductDetailModal';
import { PRODUCTS_DB } from '../constants';
import { AnimatePresence } from 'motion/react';

interface AdminDashboardProps {
  lang: Lang;
  setPage: (page: string) => void;
}

function AdminDashboard({ lang, setPage }: AdminDashboardProps) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [chatLogs, setChatLogs] = useState<any[]>([]);
  const [selectedChat, setSelectedChat] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<'orders' | 'sales' | 'users' | 'simulator' | 'chats' | 'notifications'>('orders');
  const [selectedAdminProduct, setSelectedAdminProduct] = useState<any | null>(null);

  // States for Promotional Notifications
  const [promoNotifications, setPromoNotifications] = useState<any[]>([]);
  const [promoTitleAr, setPromoTitleAr] = useState('');
  const [promoTitleTr, setPromoTitleTr] = useState('');
  const [promoBodyAr, setPromoBodyAr] = useState('');
  const [promoBodyTr, setPromoBodyTr] = useState('');
  const [promoScheduledTime, setPromoScheduledTime] = useState('');
  const [promoTargetAudience, setPromoTargetAudience] = useState<'all' | 'vip' | 'new'>('all');
  const [promoImageUrl, setPromoImageUrl] = useState('');
  const [promoDiscountCode, setPromoDiscountCode] = useState('');
  
  // States for Support Messages
  const [supportMessages, setSupportMessages] = useState<SupportMessage[]>([]);
  const [selectedSupportUser, setSelectedSupportUser] = useState<User | null>(null);
  const [adminSupportReply, setAdminSupportReply] = useState('');
  const [isSendingReply, setIsSendingReply] = useState(false);
  const [chatsSubTab, setChatsSubTab] = useState<'ai' | 'support'>('support');

  // Custom toast notification system
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'info' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4000);
  };

  useEffect(() => {
    // Set up real-time listener for orders to keep the admin board alive
    const unsubscribeOrders = listenToOrders((updatedOrders) => {
      setOrders(updatedOrders);
      setLoading(false);
    });

    // Set up real-time listener for chat logs
    const unsubscribeChats = listenToChatLogs((logs) => {
      setChatLogs(logs);
    });

    // Set up real-time listener for promotional notifications
    const unsubscribePromos = listenToPromoNotifications((promos) => {
      setPromoNotifications(promos);
    });

    // Set up real-time listener for support messages
    const unsubscribeSupport = listenToAllSupportMessages((msgs) => {
      setSupportMessages(msgs);
    });

    // Fetch users
    const fetchUsers = async () => {
      try {
        const fetchedUsers = await getUsersFromFirestore();
        setUsers(fetchedUsers);
      } catch (err) {
        console.error("Error fetching users for admin:", err);
      }
    };

    fetchUsers();

    return () => {
      unsubscribeOrders();
      unsubscribeChats();
      unsubscribePromos();
      unsubscribeSupport();
    };
  }, []);

  // Update order status with warm user feedback
  const handleUpdateStatus = async (orderId: string, newStatus: OrderStatus) => {
    try {
      const orderToUpdate = orders.find(o => o.id === orderId);
      if (!orderToUpdate) return;

      const updatedOrder: Order = {
        ...orderToUpdate,
        status: newStatus
      };

      await saveOrderToFirestore(updatedOrder);
      
      // Warm, conversational message matches the requested Human-Centric UX
      const statusNamesAr: Record<OrderStatus, string> = {
        received: 'تم الاستلام',
        review: 'قيد التدقيق والتصميم',
        production: 'بدء الإنتاج والطباعة',
        packaging: 'التغليف والتجهيز',
        delivery: 'الشحن والتسليم خارجياً',
        delivered: 'تم التسليم بنجاح للعميل'
      };

      const statusNamesTr: Record<OrderStatus, string> = {
        received: 'Alındı',
        review: 'Tasarım Kontrolü',
        production: 'Üretime Başlandı',
        packaging: 'Paketleme Yapılıyor',
        delivery: 'Kargoya Verildi',
        delivered: 'Teslim Edildi'
      };

      const statusMsg = lang === 'ar' 
        ? `🚀 رائع يا علاء! تم تحديث حالة الطلب بنجاح إلى "${statusNamesAr[newStatus]}".`
        : `🚀 Harika Alaa! Sipariş durumu başarıyla "${statusNamesTr[newStatus]}" olarak güncellendi.`;
        
      showToast(statusMsg, 'success');
    } catch (err) {
      console.error("Error updating order status:", err);
      showToast(lang === 'ar' ? "⚠️ حدث خطأ أثناء تحديث حالة الطلبية." : "⚠️ Sipariş durumu güncellenirken hata oluştu.", 'error');
    }
  };

  // Toggle payment status with interactive validation
  const handleTogglePayment = async (orderId: string) => {
    try {
      const orderToUpdate = orders.find(o => o.id === orderId);
      if (!orderToUpdate) return;

      const nextPayment: PaymentStatus = orderToUpdate.paymentStatus === 'paid' ? 'pending' : 'paid';
      const updatedOrder: Order = {
        ...orderToUpdate,
        paymentStatus: nextPayment
      };

      await saveOrderToFirestore(updatedOrder);
      
      const paymentMsg = lang === 'ar'
        ? (nextPayment === 'paid' 
            ? "💰 رائع! تم تسجيل دفعة مالية كاملة لهذه الطلبية بنجاح." 
            : "ℹ️ تم تغيير حالة الدفع إلى معلّقة / بانتظار التحصيل.")
        : (nextPayment === 'paid'
            ? "💰 Harika! Bu sipariş için ödeme başarıyla onaylandı."
            : "ℹ️ Ödeme durumu askıya alındı / tahsilat bekleniyor.");

      showToast(paymentMsg, 'info');
    } catch (err) {
      console.error("Error toggling payment status:", err);
      showToast(lang === 'ar' ? "⚠️ عذراً، تعذر تحديث حالة الدفع." : "⚠️ Ödeme durumu güncellenemedi.", 'error');
    }
  };

  // Add random mock order for simulation
  const handleCreateMockOrder = async () => {
    try {
      const randomId = 'order-sim-' + Math.floor(Math.random() * 10000);
      const names = ['علاء للطباعة', 'مكتبة الفاتح', 'مطبوعات اسطنبول', 'أكاديمية النجاح', 'مكتب العقارات الحديث'];
      const customerName = names[Math.floor(Math.random() * names.length)];
      const customerPhone = '053' + Math.floor(1000000 + Math.random() * 9000000);
      const customerEmail = Math.random() > 0.4 ? 'fotoalaa21@gmail.com' : 'client.test@example.com';
      
      const products = [
        { name: 'كروت شخصية فاخرة', price: 450, quantity: 1000, img: 'https://images.unsplash.com/photo-1589330694653-ded6df03f754?auto=format&fit=crop&w=400&q=80' },
        { name: 'لوحات مضيئة أكريليك', price: 2800, quantity: 1, img: 'https://images.unsplash.com/photo-1571786256017-aee7a0c009b6?auto=format&fit=crop&w=400&q=80' },
        { name: 'أكياس ورقية صديقة للبيئة', price: 1250, quantity: 500, img: 'https://images.unsplash.com/photo-1596489392289-42533c0631f4?auto=format&fit=crop&w=400&q=80' },
        { name: 'رول اب ستاند إعلاني', price: 950, quantity: 2, img: 'https://images.unsplash.com/photo-1557838923-2985c318be48?auto=format&fit=crop&w=400&q=80' }
      ];

      const selectedProduct = products[Math.floor(Math.random() * products.length)];
      const orderAmount = selectedProduct.price * selectedProduct.quantity;

      const mockOrder: Order = {
        id: randomId,
        customerName,
        customerPhone,
        customerEmail,
        date: new Date().toISOString().split('T')[0],
        status: 'received',
        paymentStatus: Math.random() > 0.5 ? 'paid' : 'pending',
        items: [
          {
            id: 'item-' + Math.floor(Math.random() * 1000),
            productId: 'prod-' + Math.floor(Math.random() * 10),
            productName: selectedProduct.name,
            price: selectedProduct.price,
            quantity: selectedProduct.quantity,
            image: selectedProduct.img,
            note: 'طلب تجريبي سريع عبر واجهة محاكي الطلبات'
          }
        ],
        totalAmount: orderAmount,
        note: 'تم الإنشاء تلقائياً عبر نظام محاكي الطلبات لتجربة التدفق الفوري.'
      };

      await saveOrderToFirestore(mockOrder);
      showToast(lang === 'ar' ? "🎉 يا سلام! تم إنشاء طلب تجريبي فوري في قاعدة البيانات." : "🎉 Süper! Veritabanında anında bir deneme siparişi oluşturuldu.", 'success');
    } catch (err) {
      console.error("Error creating mock order:", err);
      showToast(lang === 'ar' ? "⚠️ تعذر إنشاء طلب تجريبي." : "⚠️ Deneme siparişi oluşturulamadı.", 'error');
    }
  };

  // Human-Centric User Classifications (HR style)
  const getUserClassification = (userEmail: string, userOrders: Order[]) => {
    const totalOrders = userOrders.filter(o => o.customerEmail?.toLowerCase() === userEmail.toLowerCase()).length;
    const totalSpent = userOrders
      .filter(o => o.customerEmail?.toLowerCase() === userEmail.toLowerCase())
      .reduce((sum, o) => sum + o.totalAmount, 0);

    if (userEmail === 'fotoalaa21@gmail.com') {
      return {
        label: lang === 'ar' ? 'المدير العام 👑' : 'Genel Müdür 👑',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-300'
      };
    } else if (totalOrders >= 4 || totalSpent > 8000) {
      return {
        label: lang === 'ar' ? 'شريك دائم ⭐' : 'Daimi Ortak ⭐',
        badgeClass: 'bg-purple-100 text-purple-800 border-purple-300'
      };
    } else if (totalOrders >= 2) {
      return {
        label: lang === 'ar' ? 'عميل نشط 🚀' : 'Aktif Müşteri 🚀',
        badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300'
      };
    } else {
      return {
        label: lang === 'ar' ? 'صديق جديد 🌱' : 'Yeni Dost 🌱',
        badgeClass: 'bg-blue-100 text-blue-800 border-blue-300'
      };
    }
  };

  // Calculations for Sales & Analytics Tab
  const totalRevenue = orders.reduce((sum, o) => sum + o.totalAmount, 0);
  const paidRevenue = orders.filter(o => o.paymentStatus === 'paid').reduce((sum, o) => sum + o.totalAmount, 0);
  const pendingRevenue = orders.filter(o => o.paymentStatus === 'pending').reduce((sum, o) => sum + o.totalAmount, 0);
  const averageOrderValue = orders.length > 0 ? (totalRevenue / orders.length) : 0;

  // Real-time daily calculations based on local date
  const todayStr = new Date().toISOString().split('T')[0];
  const todayOrders = orders.filter(o => o.date === todayStr);
  const todaySales = todayOrders.reduce((sum, o) => sum + o.totalAmount, 0);
  const todayProfit = Math.round(todaySales * 0.4); // 40% clean profit margin typical in advertising

  // Generate daily chart data for the last 7 days for Recharts
  const dailySalesChartData = useMemo(() => {
    const data = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toISOString().split('T')[0];
      
      const dayOrders = orders.filter(o => o.date === dateStr);
      const sales = dayOrders.reduce((sum, o) => sum + o.totalAmount, 0);
      const profit = Math.round(sales * 0.4); // 40% margin
      
      // Formatting the label as day and month
      const dayLabel = d.toLocaleDateString(lang === 'ar' ? 'ar-EG' : 'tr-TR', { day: 'numeric', month: 'short' });
      
      data.push({
        date: dateStr,
        label: dayLabel,
        sales: sales,
        profit: profit,
        count: dayOrders.length,
      });
    }
    return data;
  }, [orders, lang]);

  // Filter orders
  const filteredOrders = orders.filter(order => {
    const matchesSearch = 
      order.customerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      order.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (order.customerPhone && order.customerPhone.includes(searchQuery));
      
    const matchesStatus = statusFilter === 'all' || order.status === statusFilter;
    
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl">
      {/* Visual Toast Notification Banner */}
      {toast && (
        <div className={`fixed bottom-24 right-6 left-6 md:left-auto md:w-96 z-50 p-4 rounded-2xl shadow-2xl border flex items-center gap-3 animate-bounce transition-all duration-300 bg-white text-slate-800 border-slate-200`}>
          <div className="text-xl">
            {toast.type === 'success' ? '🎉' : toast.type === 'error' ? '⚠️' : '💡'}
          </div>
          <p className="text-xs font-bold leading-relaxed">{toast.message}</p>
        </div>
      )}

      {/* Header Area */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 rounded-3xl p-6 md:p-8 text-white shadow-xl relative overflow-hidden mb-8">
        <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500/10 rounded-full blur-3xl"></div>
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <span className="bg-blue-500/20 text-blue-300 text-xs font-black px-3 py-1 rounded-full border border-blue-500/30">
              {lang === 'ar' ? 'المركز الإداري المتكامل' : 'Yönetici Kontrol Merkezi'}
            </span>
            <h1 className="text-2xl md:text-3xl font-black mt-2 tracking-tight">
              {lang === 'ar' ? 'أهلاً بك مجدداً يا علاء! 👋' : 'Tekrar hoş geldin Alaa! 👋'}
            </h1>
            <p className="text-slate-300 text-xs md:text-sm mt-1 max-w-xl">
              {lang === 'ar' 
                ? 'إليك لوحة التحكم الذكية لمتابعة حالة المطبوعات، الحسابات اليومية وتصنيف نشاط الزبائن بكل حب ووضوح.'
                : 'Yayın süreçleri, sipariş durumları ve müşteri ilişkilerini takip edebileceğiniz akıllı yönetim merkezi.'}
            </p>
          </div>

          <div className="flex gap-3">
            <button 
              onClick={handleCreateMockOrder}
              className="bg-white/10 hover:bg-white/20 text-white text-xs font-black py-3 px-5 rounded-xl transition border border-white/15 flex items-center gap-2"
            >
              <i className="fas fa-magic text-amber-300"></i>
              <span>{lang === 'ar' ? 'محاكي طلب سريع' : 'Hızlı Sipariş Simülatörü'}</span>
            </button>
            <button 
              onClick={() => setPage('home')}
              className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-black py-3 px-5 rounded-xl transition shadow-md"
            >
              <i className="fas fa-home"></i>
              <span>{lang === 'ar' ? 'الرئيسية' : 'Ana Sayfa'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Stats Counter Rows */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-slate-400 text-xs font-bold">{lang === 'ar' ? 'إجمالي المبيعات' : 'Toplam Satış'}</span>
            <div className="w-8 h-8 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <i className="fas fa-wallet text-sm"></i>
            </div>
          </div>
          <h4 className="text-xl md:text-2xl font-black text-slate-800 mt-2">{totalRevenue.toLocaleString()} <span className="text-xs font-normal">TL</span></h4>
          <p className="text-[10px] text-emerald-600 mt-1 font-bold">🎉 {orders.length} {lang === 'ar' ? 'طلب مسجل' : 'sipariş'}</p>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-slate-400 text-xs font-bold">{lang === 'ar' ? 'الدفعات المحصلة' : 'Tahsil Edilen'}</span>
            <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center">
              <i className="fas fa-check-circle text-sm"></i>
            </div>
          </div>
          <h4 className="text-xl md:text-2xl font-black text-slate-800 mt-2">{paidRevenue.toLocaleString()} <span className="text-xs font-normal">TL</span></h4>
          <p className="text-[10px] text-slate-400 mt-1">
            {Math.round((paidRevenue / (totalRevenue || 1)) * 100)}% {lang === 'ar' ? 'من إجمالي الأرباح' : 'tahsilat oranı'}
          </p>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-slate-400 text-xs font-bold">{lang === 'ar' ? 'بانتظار التحصيل' : 'Bekleyen Ödemeler'}</span>
            <div className="w-8 h-8 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center">
              <i className="fas fa-hourglass-half text-xs"></i>
            </div>
          </div>
          <h4 className="text-xl md:text-2xl font-black text-slate-800 mt-2">{pendingRevenue.toLocaleString()} <span className="text-xs font-normal">TL</span></h4>
          <p className="text-[10px] text-amber-600 font-bold mt-1">⏳ {lang === 'ar' ? 'تحتاج لمتابعة' : 'takip gerektiriyor'}</p>
        </div>

        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm hover:shadow-md transition">
          <div className="flex items-center justify-between">
            <span className="text-slate-400 text-xs font-bold">{lang === 'ar' ? 'متوسط قيمة الطلب' : 'Ortalama Değer'}</span>
            <div className="w-8 h-8 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <i className="fas fa-chart-pie text-xs"></i>
            </div>
          </div>
          <h4 className="text-xl md:text-2xl font-black text-slate-800 mt-2">{Math.round(averageOrderValue).toLocaleString()} <span className="text-xs font-normal">TL</span></h4>
          <p className="text-[10px] text-slate-400 mt-1">{lang === 'ar' ? 'لكل عملية شراء فردية' : 'her bir alışveriş için'}</p>
        </div>
      </div>

      {/* Tabs Row */}
      <div className="flex border-b border-slate-200 mb-6 gap-2 overflow-x-auto pb-1 scrollbar-none">
        <button 
          onClick={() => setActiveTab('orders')}
          className={`py-3 px-5 text-xs font-black rounded-t-xl transition-all border-b-2 flex items-center gap-2 shrink-0 ${activeTab === 'orders' ? 'border-blue-600 text-blue-600 bg-blue-50/40' : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50'}`}
        >
          <i className="fas fa-shipping-fast text-xs"></i>
          <span>{lang === 'ar' ? 'إدارة وتتبع الطلبيات' : 'Sipariş Yönetimi'}</span>
          <span className="bg-blue-100 text-blue-800 text-[10px] px-1.5 py-0.5 rounded-full">{orders.length}</span>
        </button>

        <button 
          onClick={() => setActiveTab('users')}
          className={`py-3 px-5 text-xs font-black rounded-t-xl transition-all border-b-2 flex items-center gap-2 shrink-0 ${activeTab === 'users' ? 'border-blue-600 text-blue-600 bg-blue-50/40' : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50'}`}
        >
          <i className="fas fa-users text-xs"></i>
          <span>{lang === 'ar' ? 'الزبائن (نظام HR المبسط)' : 'Müşteri Yönetimi (HR)'}</span>
          <span className="bg-slate-100 text-slate-700 text-[10px] px-1.5 py-0.5 rounded-full">{users.length}</span>
        </button>

        <button 
          onClick={() => setActiveTab('sales')}
          className={`py-3 px-5 text-xs font-black rounded-t-xl transition-all border-b-2 flex items-center gap-2 shrink-0 ${activeTab === 'sales' ? 'border-blue-600 text-blue-600 bg-blue-50/40' : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50'}`}
        >
          <i className="fas fa-chart-line text-xs"></i>
          <span>{lang === 'ar' ? 'تقرير الأرباح والحسابات' : 'Gelir & Analiz Raporu'}</span>
        </button>

        <button 
          onClick={() => setActiveTab('simulator')}
          className={`py-3 px-5 text-xs font-black rounded-t-xl transition-all border-b-2 flex items-center gap-2 shrink-0 ${activeTab === 'simulator' ? 'border-blue-600 text-blue-600 bg-blue-50/40' : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50'}`}
        >
          <i className="fas fa-vial text-xs text-amber-500"></i>
          <span>{lang === 'ar' ? 'محاكي الحالات الحيّ' : 'Canlı Simülatör'}</span>
        </button>

        <button 
          onClick={() => setActiveTab('chats')}
          className={`py-3 px-5 text-xs font-black rounded-t-xl transition-all border-b-2 flex items-center gap-2 shrink-0 ${activeTab === 'chats' ? 'border-blue-600 text-blue-600 bg-blue-50/40' : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50'}`}
        >
          <i className="fas fa-comments text-xs text-indigo-500 animate-pulse"></i>
          <span>{lang === 'ar' ? 'سجل محادثات المساعد 🤖' : 'Asistan Sohbet Geçmişi 🤖'}</span>
          <span className="bg-indigo-100 text-indigo-800 text-[10px] px-1.5 py-0.5 rounded-full">{chatLogs.length}</span>
        </button>

        <button 
          onClick={() => setActiveTab('notifications')}
          className={`py-3 px-5 text-xs font-black rounded-t-xl transition-all border-b-2 flex items-center gap-2 shrink-0 ${activeTab === 'notifications' ? 'border-blue-600 text-blue-600 bg-blue-50/40' : 'border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-50'}`}
        >
          <i className="fas fa-bullhorn text-xs text-orange-500 animate-bounce"></i>
          <span>{lang === 'ar' ? 'جدولة العروض الترويجية 🔔' : 'Kampanya Planlayıcı 🔔'}</span>
          <span className="bg-orange-100 text-orange-800 text-[10px] px-1.5 py-0.5 rounded-full">{promoNotifications.length}</span>
        </button>
      </div>

      {/* Dynamic Content Area (Skeleton Shimmer or Real Data) */}
      {loading ? (
        <div className="space-y-6 animate-pulse">
          {/* Shimmer Stats Placeholder */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white border border-slate-200/60 rounded-2xl p-5 space-y-3 shadow-xs">
                <div className="flex justify-between items-center">
                  <div className="h-3 w-16 bg-slate-200 rounded"></div>
                  <div className="w-8 h-8 rounded-full bg-slate-100"></div>
                </div>
                <div className="h-6 w-24 bg-slate-200 rounded"></div>
                <div className="h-2.5 w-12 bg-slate-100 rounded"></div>
              </div>
            ))}
          </div>

          {/* Shimmer List Placeholder */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-6 space-y-5 shadow-xs">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100">
              <div className="space-y-2">
                <div className="h-4.5 w-40 bg-slate-200 rounded"></div>
                <div className="h-3 w-64 bg-slate-100 rounded"></div>
              </div>
              <div className="h-9 w-24 bg-slate-200 rounded-xl"></div>
            </div>
            <div className="space-y-4 pt-2">
              {[1, 2, 3, 4].map((idx) => (
                <div key={idx} className="flex items-center justify-between py-3 border-b border-slate-100/60">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-slate-200"></div>
                    <div className="space-y-2">
                      <div className="h-3.5 w-28 bg-slate-200 rounded"></div>
                      <div className="h-2.5 w-16 bg-slate-100 rounded font-mono"></div>
                    </div>
                  </div>
                  <div className="h-3 w-16 bg-slate-200 rounded"></div>
                  <div className="h-6 w-20 bg-slate-200 rounded-full"></div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* ORDERS TAB */}
          {activeTab === 'orders' && (
            <div className="space-y-6">
              {/* Search & Filters Row */}
              <div className="bg-white border border-slate-200/90 rounded-2xl p-4 flex flex-col md:flex-row gap-4 justify-between items-center shadow-xs">
                <div className="relative w-full md:w-96">
                  <span className="absolute inset-y-0 right-3 flex items-center text-slate-400">
                    <i className="fas fa-search"></i>
                  </span>
                  <input 
                    type="text"
                    placeholder={lang === 'ar' ? 'ابحث باسم الزبون، رقم الطلب، أو الهاتف...' : 'Müşteri adı, sipariş no veya telefon ara...'}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full text-xs pr-10 pl-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                  />
                </div>

                <div className="flex gap-2 w-full md:w-auto overflow-x-auto pb-1 md:pb-0 scrollbar-none">
                  {['all', 'received', 'review', 'production', 'packaging', 'delivery', 'delivered'].map((status) => (
                    <button
                      key={status}
                      onClick={() => setStatusFilter(status)}
                      className={`py-2 px-3.5 text-[11px] font-black rounded-lg transition-all border whitespace-nowrap ${statusFilter === status ? 'bg-slate-900 border-slate-900 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                    >
                      {status === 'all' && (lang === 'ar' ? 'الكل' : 'Tümü')}
                      {status === 'received' && (lang === 'ar' ? 'المستلمة' : 'Alınan')}
                      {status === 'review' && (lang === 'ar' ? 'التصميم والتدقيق' : 'Kontrol')}
                      {status === 'production' && (lang === 'ar' ? 'الإنتاج والطباعة' : 'Üretim')}
                      {status === 'packaging' && (lang === 'ar' ? 'التغليف والتجهيز' : 'Paketleme')}
                      {status === 'delivery' && (lang === 'ar' ? 'الشحن' : 'Kargo')}
                      {status === 'delivered' && (lang === 'ar' ? 'المسلمة' : 'Teslim Edilen')}
                    </button>
                  ))}
                </div>
              </div>

              {/* Orders Cards List */}
              {filteredOrders.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-slate-400">
                  <i className="fas fa-receipt text-4xl mb-3 text-slate-300"></i>
                  <p className="text-xs font-bold">{lang === 'ar' ? 'لا توجد أي طلبيات تطابق الفلتر المختار حالياً.' : 'Seçilen kriterlere uygun sipariş bulunamadı.'}</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-6">
                  {filteredOrders.map((order) => {
                    const userClass = getUserClassification(order.customerEmail || '', orders);
                    return (
                      <div 
                        key={order.id} 
                        className="bg-white border border-slate-200/95 rounded-2xl p-5 shadow-xs hover:shadow-md transition duration-200 flex flex-col lg:flex-row justify-between gap-6"
                      >
                        {/* Left: Info */}
                        <div className="flex-grow space-y-4">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="font-mono text-[10px] font-black bg-slate-100 text-slate-700 px-2.5 py-1 rounded-md border border-slate-200">
                              #{order.id}
                            </span>
                            <span className="text-slate-400 text-xs font-medium">
                              {order.date}
                            </span>
                            <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${userClass.badgeClass}`}>
                              {userClass.label}
                            </span>
                          </div>

                          <div>
                            <h3 className="text-sm font-black text-slate-800 flex items-center gap-1.5">
                              <i className="far fa-user text-slate-400"></i>
                              {order.customerName}
                              {order.customerPhone && (
                                <span className="text-xs text-slate-400 font-medium font-mono">
                                  ({order.customerPhone})
                                </span>
                              )}
                            </h3>
                            {order.customerEmail && (
                              <p className="text-[10px] text-slate-400 mt-0.5 font-mono">{order.customerEmail}</p>
                            )}
                          </div>

                          {/* Ordered Items summary list */}
                          <div className="bg-slate-50/75 border border-slate-100 rounded-xl p-3 space-y-2.5">
                            {order.items?.map((item, idx) => (
                              <div 
                                key={idx} 
                                onClick={() => {
                                  const match = PRODUCTS_DB.find(p => p.id === item.productId || p.nameAr === item.productName || p.nameTr === item.productName);
                                  if (match) {
                                    setSelectedAdminProduct(match);
                                  } else {
                                    // Ad-hoc item for custom products to keep details modal working beautifully
                                    setSelectedAdminProduct({
                                      id: item.productId || 'custom',
                                      catId: 1,
                                      nameAr: item.productName,
                                      nameTr: item.productName,
                                      descAr: item.note || 'منتج مخصص مجهز ومدقق بالكامل.',
                                      descTr: item.note || 'Özel tasarım siparişi ürünü.',
                                      image: item.image,
                                      pricingMode: 'unit',
                                      price: item.price
                                    });
                                  }
                                }}
                                className="flex items-center justify-between text-xs gap-4 cursor-pointer hover:bg-slate-100/80 p-1.5 rounded-xl transition-all"
                                title={lang === 'ar' ? 'انقر لعرض تفاصيل ومواصفات المنتج' : 'Ürün detaylarını görmek için tıklayın'}
                              >
                                <div className="flex items-center gap-2">
                                  <img 
                                    src={item.image} 
                                    alt={item.productName} 
                                    className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0" 
                                    referrerPolicy="no-referrer"
                                  />
                                  <div>
                                    <h4 className="font-bold text-slate-800 flex items-center gap-1">
                                      {item.productName}
                                      <i className="fas fa-external-link-alt text-[9px] text-slate-400"></i>
                                    </h4>
                                    {item.variantName && (
                                      <p className="text-[9px] text-slate-400 mt-0.5 font-medium">({item.variantName})</p>
                                    )}
                                  </div>
                                </div>
                                <div className="text-right shrink-0">
                                  <span className="font-black text-slate-800">{item.quantity}</span>
                                  <span className="text-slate-400 text-[10px] mx-1">x</span>
                                  <span className="font-bold text-slate-600">{item.price} TL</span>
                                </div>
                              </div>
                            ))}
                          </div>

                          {order.note && (
                            <p className="text-[10px] bg-amber-50/50 border border-amber-100 text-slate-600 rounded-lg p-2.5">
                              💬 <span className="font-bold">{lang === 'ar' ? 'ملاحظة الطلب:' : 'Sipariş Notu:'}</span> {order.note}
                            </p>
                          )}
                        </div>

                        {/* Right: Timeline progress and controls */}
                        <div className="lg:w-96 flex flex-col justify-between gap-5 border-t lg:border-t-0 lg:border-r border-slate-100 pt-5 lg:pt-0 lg:pr-6 shrink-0">
                          <div>
                            <div className="flex justify-between items-center mb-2">
                              <span className="text-xs text-slate-400 font-bold">{lang === 'ar' ? 'المرحلة والتدفق الزمني' : 'Mevcut Aşama'}</span>
                              <span className="font-mono text-sm font-black text-blue-600">
                                {order.totalAmount.toLocaleString()} TL
                              </span>
                            </div>

                            {/* Timeline Stepper controls */}
                            <div className="grid grid-cols-6 gap-1 bg-slate-50 border border-slate-100 rounded-xl p-1.5 mb-4">
                              {(['received', 'review', 'production', 'packaging', 'delivery', 'delivered'] as OrderStatus[]).map((st) => {
                                const indexMap: Record<OrderStatus, number> = { received: 0, review: 1, production: 2, packaging: 3, delivery: 4, delivered: 5 };
                                const currentIndex = indexMap[order.status];
                                const thisIndex = indexMap[st];
                                const isPassed = thisIndex <= currentIndex;
                                const isCurrent = st === order.status;

                                const icons: Record<OrderStatus, string> = {
                                  received: 'fa-arrow-down-to-bracket',
                                  review: 'fa-file-signature',
                                  production: 'fa-print',
                                  packaging: 'fa-box-open',
                                  delivery: 'fa-truck-fast',
                                  delivered: 'fa-circle-check'
                                };

                                return (
                                  <button
                                    key={st}
                                    title={st}
                                    onClick={() => handleUpdateStatus(order.id, st)}
                                    className={`py-2 px-1 rounded-lg flex flex-col items-center justify-center transition-all ${
                                      isCurrent 
                                        ? 'bg-blue-600 text-white shadow-xs scale-105' 
                                        : isPassed 
                                          ? 'bg-blue-50 text-blue-600 hover:bg-blue-100' 
                                          : 'bg-white text-slate-300 hover:bg-slate-50 hover:text-slate-500'
                                    }`}
                                  >
                                    <i className={`fas ${icons[st]} text-xs`}></i>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="flex gap-2.5 items-center">
                            {/* Payment Toggle Control */}
                            <button
                              onClick={() => handleTogglePayment(order.id)}
                              className={`flex-grow py-2.5 px-4 rounded-xl text-[10px] font-black uppercase tracking-wider text-center transition border ${
                                order.paymentStatus === 'paid'
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                                  : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                              }`}
                            >
                              <i className={`fas ${order.paymentStatus === 'paid' ? 'fa-wallet' : 'fa-hand-holding-dollar'} text-xs mr-1`}></i>
                              {order.paymentStatus === 'paid' 
                                ? (lang === 'ar' ? 'تم الدفع بنجاح' : 'ÖDENDİ') 
                                : (lang === 'ar' ? 'الدفع معلّق' : 'ÖDEME BEKLİYOR')}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* USERS / HR TAB */}
          {activeTab === 'users' && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-6">
              <div className="flex justify-between items-center">
                <div>
                  <h3 className="text-base font-black text-slate-800">
                    {lang === 'ar' ? 'مؤشر نشاط الزبائن والشركاء' : 'Aktif Müşteriler Listesi'}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    {lang === 'ar' ? 'تصنيف ديناميكي للزبائن حسب الحجم الكلي ومعدلات تكرار الطلب في الشركة.' : 'Daimi, aktif ve yeni müşterileri hacimlerine göre analiz edin.'}
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-100 rounded-xl">
                <table className="w-full text-xs text-right text-slate-600">
                  <thead className="bg-slate-50 text-[10px] font-black text-slate-400 uppercase tracking-wider border-b border-slate-100">
                    <tr>
                      <th className="py-3.5 px-4">{lang === 'ar' ? 'الاسم والبريد الإلكتروني' : 'Müşteri Adı'}</th>
                      <th className="py-3.5 px-4">{lang === 'ar' ? 'الهاتف والمدينة' : 'Telefon & Şehir'}</th>
                      <th className="py-3.5 px-4">{lang === 'ar' ? 'حالة الشريك' : 'Sınıflandırma'}</th>
                      <th className="py-3.5 px-4 text-center">{lang === 'ar' ? 'عدد الطلبات' : 'Sipariş Sayısı'}</th>
                      <th className="py-3.5 px-4 text-left">{lang === 'ar' ? 'إجمالي المشتريات' : 'Toplam Harcama'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => {
                      const userOrders = orders.filter(o => o.customerEmail?.toLowerCase() === u.email?.toLowerCase());
                      const totalSpent = userOrders.reduce((sum, o) => sum + o.totalAmount, 0);
                      const classification = getUserClassification(u.email || '', orders);
                      
                      return (
                        <tr key={u.id} className="hover:bg-slate-50/50 transition duration-150">
                          <td className="py-4 px-4">
                            <div className="flex items-center gap-2.5">
                              {u.photoUrl ? (
                                <img src={u.photoUrl} alt={u.name} className="w-8 h-8 rounded-full border border-slate-200" referrerPolicy="no-referrer" />
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center font-bold">
                                  {u.name.charAt(0)}
                                </div>
                              )}
                              <div>
                                <h4 className="font-black text-slate-800">{u.name}</h4>
                                <p className="text-[10px] text-slate-400 font-mono mt-0.5">{u.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-4 font-mono">
                            <p className="font-bold text-slate-700">{u.phone || '—'}</p>
                            <p className="text-[10px] text-slate-400 mt-0.5">{u.city || u.district ? `${u.city || ''}, ${u.district || ''}` : '—'}</p>
                          </td>
                          <td className="py-4 px-4">
                            <span className={`text-[9px] font-black px-2 py-0.5 rounded-full border ${classification.badgeClass}`}>
                              {classification.label}
                            </span>
                          </td>
                          <td className="py-4 px-4 text-center font-black text-slate-800">
                            {userOrders.length}
                          </td>
                          <td className="py-4 px-4 text-left font-mono font-black text-blue-600">
                            {totalSpent.toLocaleString()} TL
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SALES & REVENUE GRAPH TAB */}
          {activeTab === 'sales' && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-xs space-y-8 animate-fade-in">
              {/* Daily Sales and Profit Summary (قسم المالية اليومي الجديد) */}
              <div>
                <h4 className="text-xs font-black text-slate-400 uppercase tracking-wider mb-3">
                  {lang === 'ar' ? '📊 الملخص المالي للأرباح والمبيعات اليومية' : '📊 Günlük Satış ve Net Kar Özeti'}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {/* Today's Sales Card */}
                  <div className="bg-gradient-to-tr from-blue-50 to-blue-100/50 border border-blue-200/60 rounded-2xl p-4 flex items-center justify-between shadow-xs">
                    <div className="space-y-1">
                      <span className="text-[10px] font-black text-blue-600 block">
                        {lang === 'ar' ? 'مبيعات اليوم' : 'Bugünkü Toplam Ciro'}
                      </span>
                      <h4 className="text-lg font-black text-slate-800">
                        {todaySales.toLocaleString()} <span className="text-xs font-normal">TL</span>
                      </h4>
                      <span className="text-[9px] text-blue-500 font-bold block">
                        {todayOrders.length} {lang === 'ar' ? 'طلبيات جديدة اليوم' : 'bugünkü yeni sipariş'}
                      </span>
                    </div>
                    <div className="w-10 h-10 rounded-full bg-blue-600 text-white flex items-center justify-center shadow-sm">
                      <i className="fas fa-calendar-day text-sm"></i>
                    </div>
                  </div>

                  {/* Today's Profit Card */}
                  <div className="bg-gradient-to-tr from-emerald-50 to-emerald-100/50 border border-emerald-200/60 rounded-2xl p-4 flex items-center justify-between shadow-xs">
                    <div className="space-y-1">
                      <span className="text-[10px] font-black text-emerald-600 block">
                        {lang === 'ar' ? 'الأرباح اليومية الصافية (40%)' : 'Bugünkü Net Kar (Est. %40)'}
                      </span>
                      <h4 className="text-lg font-black text-slate-800">
                        {todayProfit.toLocaleString()} <span className="text-xs font-normal">TL</span>
                      </h4>
                      <span className="text-[9px] text-emerald-600 font-bold block animate-pulse">
                        📈 {lang === 'ar' ? 'أرباح تشغيلية ممتازة' : 'yüksek kârlılık oranı'}
                      </span>
                    </div>
                    <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                      <i className="fas fa-hand-holding-usd text-sm"></i>
                    </div>
                  </div>

                  {/* Today's Active Work Orders */}
                  <div className="bg-gradient-to-tr from-indigo-50 to-indigo-100/50 border border-indigo-200/60 rounded-2xl p-4 flex items-center justify-between shadow-xs">
                    <div className="space-y-1">
                      <span className="text-[10px] font-black text-indigo-600 block">
                        {lang === 'ar' ? 'طلبيات اليوم قيد المعالجة' : 'Bugün İşleme Alınanlar'}
                      </span>
                      <h4 className="text-lg font-black text-slate-800">
                        {todayOrders.filter(o => o.status !== 'delivered').length} <span className="text-xs font-normal">{lang === 'ar' ? 'طلب' : 'adet'}</span>
                      </h4>
                      <span className="text-[9px] text-indigo-500 font-bold block">
                        {lang === 'ar' ? 'بانتظار التحصيل والتسليم' : 'tahsilat & kargo bekleyen'}
                      </span>
                    </div>
                    <div className="w-10 h-10 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow-sm">
                      <i className="fas fa-tasks text-sm"></i>
                    </div>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-6">
                <h3 className="text-base font-black text-slate-800">
                  {lang === 'ar' ? 'تحليل المبيعات وتدفق السيولة' : 'Satış Grafiği & Nakit Akışı'}
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  {lang === 'ar' ? 'مراجعة المبالغ المحصلة والطلبيات معلقة الدفع للموازنة المالية.' : 'Tahsil edilmiş ve beklemede olan sipariş tutarlarının oran analizi.'}
                </p>
              </div>

              {/* Dynamic Recharts Visualization */}
              <div className="bg-slate-50 border border-slate-200/60 rounded-3xl p-5 md:p-6 shadow-xs">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 mb-6">
                  <div>
                    <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider">
                      {lang === 'ar' ? 'تحليل المبيعات والأرباح اليومية (7 أيام)' : 'Günlük Satış & Net Kar Analizi (7 Gün)'}
                    </h4>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {lang === 'ar' ? 'عرض فوري للإيرادات الإجمالية مقابل صافي الربح المتوقع.' : 'Toplam ciro ve tahmin edilen net karın anlık takibi.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 text-[10px] font-bold">
                    <span className="flex items-center gap-1.5 text-blue-600">
                      <span className="w-2.5 h-2.5 rounded-full bg-blue-600"></span>
                      {lang === 'ar' ? 'المبيعات' : 'Satışlar'}
                    </span>
                    <span className="flex items-center gap-1.5 text-emerald-600">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                      {lang === 'ar' ? 'الأرباح صافي' : 'Net Kar'}
                    </span>
                  </div>
                </div>

                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={dailySalesChartData}
                      margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="colorSales" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#2563eb" stopOpacity={0.2}/>
                          <stop offset="95%" stopColor="#2563eb" stopOpacity={0}/>
                        </linearGradient>
                        <linearGradient id="colorProfit" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.2}/>
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis 
                        dataKey="label" 
                        stroke="#94a3b8" 
                        fontSize={10}
                        fontWeight="bold"
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis 
                        stroke="#94a3b8" 
                        fontSize={10}
                        fontWeight="bold"
                        tickLine={false}
                        axisLine={false}
                        tickFormatter={(value) => `${value} ₺`}
                      />
                      <Tooltip 
                        contentStyle={{ 
                          backgroundColor: '#1e293b', 
                          border: 'none', 
                          borderRadius: '12px',
                          color: '#fff',
                          fontSize: '11px',
                          fontWeight: 'bold',
                          boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)'
                        }}
                        formatter={(value: any, name: any) => [
                          `${Number(value).toLocaleString()} TL`,
                          name === 'sales' 
                            ? (lang === 'ar' ? 'المبيعات الإجمالية 💵' : 'Toplam Satış 💵') 
                            : (lang === 'ar' ? 'صافي الربح 📈' : 'Net Kar 📈')
                        ]}
                        labelFormatter={(label) => `📅 ${label}`}
                      />
                      <Area 
                        type="monotone" 
                        dataKey="sales" 
                        stroke="#2563eb" 
                        strokeWidth={2}
                        fillOpacity={1} 
                        fill="url(#colorSales)" 
                      />
                      <Area 
                        type="monotone" 
                        dataKey="profit" 
                        stroke="#10b981" 
                        strokeWidth={2}
                        fillOpacity={1} 
                        fill="url(#colorProfit)" 
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="space-y-6">
                <div>
                  <div className="flex justify-between text-xs font-bold text-slate-500 mb-2">
                    <span>{lang === 'ar' ? 'نسبة التحصيل الفعلي' : 'Tahsilat Oranı'}</span>
                    <span className="text-emerald-600 font-black">
                      {Math.round((paidRevenue / (totalRevenue || 1)) * 100)}%
                    </span>
                  </div>
                  <div className="w-full bg-slate-100 h-4 rounded-full overflow-hidden flex">
                    <div 
                      className="bg-emerald-500 h-full rounded-full transition-all duration-1000" 
                      style={{ width: `${Math.round((paidRevenue / (totalRevenue || 1)) * 100)}%` }}
                    ></div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Revenue Distribution Card */}
                  <div className="border border-slate-100 rounded-2xl p-5 bg-slate-50/50">
                    <h4 className="text-xs font-black text-slate-600 mb-4">{lang === 'ar' ? 'توزع السيولة المالية' : 'Nakit Dağılımı'}</h4>
                    <div className="flex items-center gap-6">
                      <svg className="w-24 h-24 transform -rotate-90 shrink-0" viewBox="0 0 36 36">
                        <circle cx="18" cy="18" r="15.915" fill="none" stroke="#f1f5f9" strokeWidth="4" />
                        <circle 
                          cx="18" cy="18" r="15.915" fill="none" stroke="#10b981" strokeWidth="4" 
                          strokeDasharray={`${Math.round((paidRevenue / (totalRevenue || 1)) * 100)} ${100 - Math.round((paidRevenue / (totalRevenue || 1)) * 100)}`}
                          strokeDashoffset="0"
                        />
                      </svg>
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                          <span className="text-xs font-bold text-slate-600">
                            {lang === 'ar' ? 'محصل بالكامل:' : 'Ödenen:'} {paidRevenue.toLocaleString()} TL
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-slate-200"></span>
                          <span className="text-xs font-bold text-slate-500">
                            {lang === 'ar' ? 'معلق / آجل:' : 'Bekleyen:'} {pendingRevenue.toLocaleString()} TL
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Volume Summary Card */}
                  <div className="border border-slate-100 rounded-2xl p-5 bg-slate-50/50 flex flex-col justify-between">
                    <h4 className="text-xs font-black text-slate-600 mb-2">{lang === 'ar' ? 'نشاط المطبوعات والتسليم' : 'Üretim Oranı'}</h4>
                    <div className="space-y-2">
                      <div className="flex justify-between text-[11px] font-bold text-slate-600">
                        <span>{lang === 'ar' ? 'طلبيات قيد الإنتاج والطباعة:' : 'Üretimde Olanlar:'}</span>
                        <span>{orders.filter(o => o.status === 'production').length}</span>
                      </div>
                      <div className="flex justify-between text-[11px] font-bold text-slate-600">
                        <span>{lang === 'ar' ? 'طلبيات في مرحلة التغليف:' : 'Paketlemede Olanlar:'}</span>
                        <span>{orders.filter(o => o.status === 'packaging').length}</span>
                      </div>
                      <div className="flex justify-between text-[11px] font-bold text-slate-600">
                        <span>{lang === 'ar' ? 'طلبيات تم شحنها وتوصيلها:' : 'Kargolanan / Teslim Edilenler:'}</span>
                        <span>{orders.filter(o => ['delivery', 'delivered'].includes(o.status)).length}</span>
                      </div>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-4 border-t pt-3">
                      {lang === 'ar' ? 'تحديث تلقائي وفوري من خوادم Firestore.' : 'Veriler Firestore üzerinden canlı olarak beslenmektedir.'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SIMULATOR TAB */}
          {activeTab === 'simulator' && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-6">
              <div>
                <h3 className="text-base font-black text-slate-800">
                  {lang === 'ar' ? 'محاكي الحالات وسرعة التحديث' : 'Canlı Aşama Simülatörü'}
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  {lang === 'ar' ? 'أداة تفاعلية للمطور والمدير لإنشاء طلبيات وهمية ونقلها عبر المراحل المختلفة لمشاهدة التغير الفوري.' : 'Deneme siparişleri oluşturup durumlarını ilerleterek anlık güncellemeleri test edin.'}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="border border-slate-100 rounded-2xl p-5 bg-slate-50/50 space-y-4">
                  <h4 className="text-xs font-black text-slate-700">{lang === 'ar' ? 'التحكم السريع بالمحاكاة' : 'Simülasyon İşlemleri'}</h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    {lang === 'ar' 
                      ? 'يمكنك بضغطة زر واحدة إنشاء طلبية جديدة تابعة لحسابك أو حساب عميل تجريبي. سيقوم النظام بحفظها في Firestore مباشرة لتظهر في تتبع الطلب في غضون جزء من الثانية.'
                      : 'Tek bir dokunuşla yeni bir sipariş üretebilirsiniz. Firestore veritabanına anında yazılacak ve sipariş takip ekranında saniyeler içinde belirecektir.'}
                  </p>
                  <button 
                    onClick={handleCreateMockOrder}
                    className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-black py-3 px-4 rounded-xl shadow-md transition-all active:scale-[0.98] flex items-center justify-center gap-2"
                  >
                    <i className="fas fa-plus-circle"></i>
                    <span>{lang === 'ar' ? 'إنشاء طلب تجريبي فوري' : 'Anında Deneme Siparişi Üret'}</span>
                  </button>
                </div>

                <div className="border border-slate-100 rounded-2xl p-5 bg-slate-50/50 space-y-4">
                  <h4 className="text-xs font-black text-slate-700">{lang === 'ar' ? 'متابعة تدفق الحالات الزمني' : 'Aşama İlerleme Mantığı'}</h4>
                  <div className="space-y-2.5">
                    {[
                      { icon: 'fa-arrow-down-to-bracket', text: lang === 'ar' ? 'الاستلام' : 'Alındı' },
                      { icon: 'fa-file-signature', text: lang === 'ar' ? 'التصميم والتدقيق' : 'Kontrol' },
                      { icon: 'fa-print', text: lang === 'ar' ? 'الإنتاج والطباعة' : 'Baskı' },
                      { icon: 'fa-box-open', text: lang === 'ar' ? 'التغليف' : 'Paketleme' },
                      { icon: 'fa-truck-fast', text: lang === 'ar' ? 'الشحن والتسليم' : 'Kargo' },
                      { icon: 'fa-circle-check', text: lang === 'ar' ? 'تم التسليم' : 'Teslim Edildi' }
                    ].map((step, idx) => (
                      <div key={idx} className="flex items-center gap-3 text-xs">
                        <div className="w-6 h-6 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center font-bold">
                          {idx + 1}
                        </div>
                        <i className={`fas ${step.icon} text-slate-400 w-4`}></i>
                        <span className="font-bold text-slate-600">{step.text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* CHATS TAB (سجل المحادثات الذكية) */}
          {activeTab === 'chats' && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-5 md:p-6 shadow-xs space-y-6 animate-fade-in text-start">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4 border-slate-100">
                <div>
                  <h3 className="text-base font-black text-slate-800 flex items-center gap-2">
                    <i className="fas fa-comments text-blue-600"></i>
                    {lang === 'ar' ? 'مركز تواصل ورسائل العملاء 💬' : 'Müşteri İletişim Merkezi 💬'}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    {lang === 'ar' ? 'أجب على رسائل واستفسارات الدعم المباشر، أو تابع أداء وسجل دردشة المساعد الروبوتي الذكي.' : 'Canlı destek mesajlarını yanıtlayın veya yapay zeka asistan sohbet geçmişlerini izleyin.'}
                  </p>
                </div>
              </div>

              {/* Sub-Tabs Selector */}
              <div className="flex gap-4 border-b border-slate-100 pb-1">
                <button
                  type="button"
                  onClick={() => setChatsSubTab('support')}
                  className={`pb-2.5 px-1 text-xs font-black transition-all border-b-2 flex items-center gap-2 cursor-pointer ${
                    chatsSubTab === 'support'
                      ? 'border-blue-600 text-blue-600 font-black'
                      : 'border-transparent text-slate-400 hover:text-slate-600'
                  }`}
                >
                  <i className="fas fa-headset text-sm"></i>
                  <span>{lang === 'ar' ? 'الرسائل والدعم المباشر الفوري 💬' : 'Canlı Destek Mesajları 💬'}</span>
                  {supportMessages.filter(m => m.recipientId === 'admin' && !m.read).length > 0 && (
                    <span className="bg-red-500 text-white text-[9px] px-1.5 py-0.5 rounded-full font-black animate-bounce">
                      {supportMessages.filter(m => m.recipientId === 'admin' && !m.read).length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setChatsSubTab('ai')}
                  className={`pb-2.5 px-1 text-xs font-black transition-all border-b-2 flex items-center gap-2 cursor-pointer ${
                    chatsSubTab === 'ai'
                      ? 'border-blue-600 text-blue-600 font-black'
                      : 'border-transparent text-slate-400 hover:text-slate-600'
                  }`}
                >
                  <i className="fas fa-robot text-sm"></i>
                  <span>{lang === 'ar' ? 'محادثات المساعد الروبوتي 🤖' : 'Robotik Asistan Logları 🤖'}</span>
                </button>
              </div>

              {chatsSubTab === 'support' ? (
                // 1. DIRECT SUPPORT LIVE CHAT SUB-TAB
                (() => {
                  // Generate dynamic active conversations list
                  const uniqueSupportUsers = (() => {
                    const userMap: { [id: string]: { user: User; lastMsg: SupportMessage } } = {};
                    supportMessages.forEach(msg => {
                      const counterpartyId = msg.senderId === 'admin' ? msg.recipientId : msg.senderId;
                      const counterpartyName = msg.senderId === 'admin' ? (users.find(u => u.id === msg.recipientId)?.name || 'Client ' + msg.recipientId.slice(-6)) : msg.senderName;
                      
                      const foundUser = users.find(u => u.id === counterpartyId) || {
                        id: counterpartyId,
                        name: counterpartyName,
                        email: 'Direct Client',
                        phone: 'WhatsApp Support'
                      } as User;

                      if (!userMap[counterpartyId] || new Date(msg.timestamp) > new Date(userMap[counterpartyId].lastMsg.timestamp)) {
                        userMap[counterpartyId] = {
                          user: foundUser,
                          lastMsg: msg
                        };
                      }
                    });
                    return Object.values(userMap).sort((a, b) => b.lastMsg.timestamp.localeCompare(a.lastMsg.timestamp));
                  })();

                  const activeUserMessages = selectedSupportUser 
                    ? supportMessages.filter(m => m.senderId === selectedSupportUser.id || m.recipientId === selectedSupportUser.id)
                    : [];

                  const handleSendSupportReply = async (e: React.FormEvent) => {
                    e.preventDefault();
                    if (!adminSupportReply.trim() || !selectedSupportUser) return;

                    setIsSendingReply(true);
                    const msgId = 'msg_' + Date.now();
                    const msg: SupportMessage = {
                      id: msgId,
                      senderId: 'admin',
                      senderName: 'الدعم الفني / الأستاذ علاء',
                      recipientId: selectedSupportUser.id,
                      text: adminSupportReply.trim(),
                      timestamp: new Date().toISOString(),
                      read: false
                    };

                    try {
                      await saveSupportMessage(msg);
                      setAdminSupportReply('');
                    } catch (err) {
                      console.error(err);
                      showToast(lang === 'ar' ? 'فشل إرسال الرد المباشر.' : 'Cevap gönderilemedi.', 'error');
                    } finally {
                      setIsSendingReply(false);
                    }
                  };

                  const markClientMessagesAsRead = async (userId: string) => {
                    const unreadClientMsgs = supportMessages.filter(m => m.senderId === userId && m.recipientId === 'admin' && !m.read);
                    for (const msg of unreadClientMsgs) {
                      try {
                        await saveSupportMessage({ ...msg, read: true });
                      } catch (e) {
                        console.error(e);
                      }
                    }
                  };

                  return (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-fade-in">
                      {/* Left: Client Threads List */}
                      <div className="lg:col-span-5 space-y-2.5 max-h-[500px] overflow-y-auto pr-1">
                        <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider block mb-2">
                          {lang === 'ar' ? 'قنوات الدعم النشطة:' : 'Aktif Destek Kanalları:'}
                        </span>
                        {uniqueSupportUsers.length === 0 ? (
                          <div className="text-center py-16 text-slate-400 space-y-1">
                            <i className="fas fa-headset text-xl text-slate-300"></i>
                            <p className="text-xs font-bold">{lang === 'ar' ? 'لا توجد رسائل دعم فني واردة بعد.' : 'Henüz gelen canlı destek mesajı yok.'}</p>
                          </div>
                        ) : (
                          uniqueSupportUsers.map(({ user, lastMsg }) => {
                            const isSelected = selectedSupportUser?.id === user.id;
                            const unreadCount = supportMessages.filter(m => m.senderId === user.id && m.recipientId === 'admin' && !m.read).length;

                            return (
                              <button
                                key={user.id}
                                type="button"
                                onClick={() => {
                                  setSelectedSupportUser(user);
                                  markClientMessagesAsRead(user.id);
                                }}
                                className={`w-full text-start p-4 rounded-2xl border transition-all duration-200 flex flex-col gap-2 cursor-pointer ${
                                  isSelected 
                                    ? 'bg-blue-50/60 border-blue-200 ring-2 ring-blue-500/10' 
                                    : 'bg-white hover:bg-slate-50 border-slate-250'
                                }`}
                              >
                                <div className="flex justify-between items-center w-full">
                                  <span className="font-black text-xs text-slate-800 truncate max-w-[180px] flex items-center gap-1.5">
                                    <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                                    {user.name}
                                  </span>
                                  <span className="text-[9px] font-mono font-bold text-slate-400">
                                    {new Date(lastMsg.timestamp).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 truncate w-full italic">
                                  "{lastMsg.text}"
                                </div>
                                <div className="flex justify-between items-center w-full mt-1 border-t border-slate-100 pt-2 text-[10px]">
                                  <span className="text-slate-400 truncate max-w-[180px]">
                                    <i className="fas fa-phone text-[9px] mr-1 text-slate-300"></i> {user.phone}
                                  </span>
                                  {unreadCount > 0 && (
                                    <span className="bg-red-500 text-white font-black px-2 py-0.5 rounded-full text-[9px] shrink-0 animate-pulse">
                                      {unreadCount} {lang === 'ar' ? 'جديدة' : 'yeni'}
                                    </span>
                                  )}
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>

                      {/* Right: Support Active Conversation Transcript */}
                      <div className="lg:col-span-7 border border-slate-200 rounded-2xl overflow-hidden h-[500px] flex flex-col bg-slate-50/50">
                        {selectedSupportUser ? (
                          <>
                            {/* Selected Header */}
                            <div className="bg-white border-b border-slate-200 p-4 flex items-center justify-between shrink-0 shadow-xs">
                              <div>
                                <h4 className="font-black text-xs text-slate-800 flex items-center gap-1.5">
                                  <i className="fas fa-user text-slate-400"></i>
                                  {selectedSupportUser.name}
                                </h4>
                                <p className="text-[10px] text-slate-400 mt-0.5">
                                  {selectedSupportUser.email} | {selectedSupportUser.phone}
                                </p>
                              </div>
                              <span className="text-[9px] text-blue-600 bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-md font-mono font-bold">SUPPORT CONV</span>
                            </div>

                            {/* Message Bubble Transcript */}
                            <div className="flex-grow overflow-y-auto p-4 space-y-3.5 custom-scrollbar bg-[#f8fafc]">
                              {activeUserMessages.map((msg) => {
                                const isMe = msg.senderId === 'admin';
                                return (
                                  <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                                    <span className="text-[9px] text-slate-400 font-bold mb-1 px-1">
                                      {isMe ? (lang === 'ar' ? 'أنت (الدعم الفني)' : 'Siz (Canlı Destek)') : msg.senderName}
                                    </span>
                                    <div className={`max-w-[85%] rounded-2xl p-3 shadow-xs text-xs md:text-sm leading-relaxed ${
                                      isMe 
                                        ? 'bg-[#203a54] text-white rounded-br-none' 
                                        : 'bg-white text-slate-800 rounded-bl-none border border-slate-200/80'
                                    }`}>
                                      <p className="whitespace-pre-wrap">{msg.text}</p>
                                      <span className={`text-[8px] block mt-1.5 font-medium text-right ${isMe ? 'text-blue-200' : 'text-slate-400'}`}>
                                        {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>

                            {/* Reply Input Form */}
                            <form onSubmit={handleSendSupportReply} className="bg-white border-t border-slate-200 p-3 flex gap-2 shrink-0">
                              <input
                                type="text"
                                required
                                value={adminSupportReply}
                                onChange={(e) => setAdminSupportReply(e.target.value)}
                                placeholder={lang === 'ar' ? 'اكتب رد الدعم الفني المباشر هنا...' : 'Canlı destek yanıtınızı yazın...'}
                                className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 outline-none focus:border-blue-600 focus:bg-white transition text-xs text-slate-800"
                              />
                              <button
                                type="submit"
                                disabled={isSendingReply}
                                className="bg-blue-600 hover:bg-blue-700 text-white px-5 rounded-xl flex items-center justify-center gap-1.5 transition active:scale-95 disabled:opacity-50 text-xs font-bold cursor-pointer shrink-0"
                              >
                                {isSendingReply ? (
                                  <i className="fas fa-spinner animate-spin"></i>
                                ) : (
                                  <>
                                    <i className="fas fa-paper-plane text-[10px]"></i>
                                    <span>{lang === 'ar' ? 'إرسال الرد' : 'Gönder'}</span>
                                  </>
                                )}
                              </button>
                            </form>
                          </>
                        ) : (
                          <div className="flex flex-col items-center justify-center h-full space-y-3 text-center p-6 bg-white">
                            <div className="w-14 h-14 bg-blue-50 text-blue-500 flex items-center justify-center rounded-full text-xl animate-pulse">
                              <i className="fas fa-hand-pointer"></i>
                            </div>
                            <div>
                              <h4 className="font-black text-slate-800 text-xs">
                                {lang === 'ar' ? 'حدد قناة دعم فني للمحادثة الفورية' : 'Lütfen konuşmak için bir destek kanalı seçin'}
                              </h4>
                              <p className="text-[10px] text-slate-400 max-w-xs mt-1 leading-normal">
                                {lang === 'ar' ? 'اختر أحد العملاء من القائمة اليمنى لبدء المحادثة ومساعدته فورياً.' : 'Canlı destek sohbetine başlamak için listeden bir müşteri seçin.'}
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : (
                // 2. SMART AI BOT CHAT TRANSCRIPT LOGS SUB-TAB
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start animate-fade-in">
                  
                  {/* Chat List (العمود الأيمن/الأيسر لقائمة الجلسات) */}
                  <div className="lg:col-span-5 space-y-2.5 max-h-[500px] overflow-y-auto pr-1">
                    <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider block mb-2">
                      {lang === 'ar' ? 'جلسات التواصل النشطة:' : 'Aktif Sohbet Oturumları:'}
                    </span>
                    {chatLogs.map((chat) => (
                      <button
                        key={chat.id}
                        type="button"
                        onClick={() => setSelectedChat(chat)}
                        className={`w-full text-start p-4 rounded-2xl border transition-all duration-200 flex flex-col gap-2 cursor-pointer ${
                          selectedChat?.id === chat.id 
                            ? 'bg-indigo-50/60 border-indigo-200 ring-2 ring-indigo-500/10 shadow-xs' 
                            : 'bg-white hover:bg-slate-50 border-slate-250'
                        }`}
                      >
                        <div className="flex justify-between items-center w-full">
                          <span className="font-black text-xs text-slate-800 truncate max-w-[180px]">
                            {chat.userName}
                          </span>
                          <span className="text-[9px] font-mono font-bold text-slate-400">
                            {new Date(chat.updatedAt).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        
                        <div className="text-[11px] text-slate-500 truncate w-full italic">
                          "{chat.lastMessage}"
                        </div>

                        <div className="flex justify-between items-center w-full mt-1 border-t border-slate-100 pt-2 text-[10px]">
                          <span className="text-slate-400 truncate max-w-[180px]">
                            <i className="fas fa-envelope text-[9px] mr-1 text-slate-300"></i> {chat.userEmail || 'Guest'}
                          </span>
                          <span className="bg-indigo-100 text-indigo-800 font-extrabold px-2 py-0.5 rounded text-[9px] shrink-0">
                            {chat.messages?.length || 0} {lang === 'ar' ? 'رسالة' : 'mesaj'}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* Active Transcript Detail View (عرض تفاصيل المحادثة المحددة) */}
                  <div className="lg:col-span-7 border border-slate-200 rounded-2xl overflow-hidden h-[500px] flex flex-col bg-slate-50/50">
                    {selectedChat ? (
                      <>
                        {/* Selected Header */}
                        <div className="bg-white border-b border-slate-200 p-4 flex items-center justify-between shrink-0 shadow-xs">
                          <div>
                            <h4 className="font-black text-xs text-slate-800 flex items-center gap-1.5">
                              <i className="fas fa-user text-slate-400"></i>
                              {selectedChat.userName}
                            </h4>
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              {selectedChat.userEmail} | {selectedChat.userPhone !== 'none' ? selectedChat.userPhone : (lang === 'ar' ? 'لا يوجد رقم هاتف' : 'Telefon Yok')}
                            </p>
                          </div>
                          <span className="text-[9px] text-indigo-600 bg-indigo-50 border border-indigo-100 px-2 py-0.5 rounded-md font-mono font-bold">ID: {selectedChat.id.slice(-6).toUpperCase()}</span>
                        </div>

                        {/* Message Transcript Bubble List */}
                        <div className="flex-grow overflow-y-auto p-4 space-y-3.5 custom-scrollbar">
                          {selectedChat.messages?.map((msg: any, mIdx: number) => (
                            <div key={mIdx} className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}>
                              <span className="text-[9px] text-slate-400 font-bold mb-1 px-1">
                                {msg.sender === 'user' ? (lang === 'ar' ? 'العميل' : 'Müşteri') : (lang === 'ar' ? 'المساعد الذكي' : 'Akıllı Asistan')}
                              </span>
                              <div className={`max-w-[85%] rounded-2xl p-3 shadow-xs text-xs md:text-sm leading-relaxed ${
                                msg.sender === 'user' 
                                  ? 'bg-blue-600 text-white rounded-br-none' 
                                  : 'bg-white text-slate-800 rounded-bl-none border border-slate-200/80'
                              }`}>
                                <p className="whitespace-pre-wrap">{msg.text}</p>
                                <span className={`text-[8px] block mt-1.5 font-medium text-right ${msg.sender === 'user' ? 'text-blue-200' : 'text-slate-400'}`}>
                                  {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="bg-white border-t border-slate-200 p-3 text-center text-[10px] text-slate-400 shrink-0 font-medium">
                          <i className="fas fa-shield-alt text-emerald-500 mr-1"></i> {lang === 'ar' ? 'سجل تواصل مشفر وآمن بالكامل عبر Firestore' : 'Tamamen şifreli ve Firestore üzerinde güvenli arşiv'}
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-col items-center justify-center h-full space-y-3 text-center p-6 bg-white">
                        <div className="w-14 h-14 bg-indigo-50 text-indigo-500 flex items-center justify-center rounded-full text-xl animate-pulse">
                          <i className="fas fa-hand-pointer"></i>
                        </div>
                        <div>
                          <h4 className="font-black text-slate-800 text-xs">
                            {lang === 'ar' ? 'حدد محادثة من القائمة لمشاهدتها' : 'Lütfen detayları görmek için bir sohbet seçin'}
                          </h4>
                          <p className="text-[10px] text-slate-400 max-w-xs mt-1 leading-normal">
                            {lang === 'ar' ? 'اضغط على أي جلسة محادثة لقراءة كامل تفاصيل الحوار المتبادل مع المستشار الذكي.' : 'Müşterinin yapay zeka ile kurduğu diyaloğu okumak için listedeki bir konuşmaya tıklayın.'}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* NOTIFICATIONS TAB (نظام جدولة إشعارات العروض الترويجية) */}
          {activeTab === 'notifications' && (
            <div className="space-y-6 text-start animate-fade-in">
              <div className="bg-white border border-slate-200/90 rounded-3xl p-5 md:p-6 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4 border-slate-100">
                  <div>
                    <h3 className="text-base font-black text-slate-800 flex items-center gap-2">
                      <i className="fas fa-bullhorn text-orange-500 animate-pulse"></i>
                      {lang === 'ar' ? 'نظام جدولة إشعارات العروض الترويجية 🔔' : 'Promosyon ve Kampanya Bildirimleri 🔔'}
                    </h3>
                    <p className="text-xs text-slate-400 mt-1">
                      {lang === 'ar' ? 'صمّم وجدول العروض الترويجية والإعلانات المميزة لعملاء موقع فوتو علاء المسجلين.' : 'Kayıtlı kullanıcılar için özel indirim kodları ve duyurular planlayıp gönderin.'}
                    </p>
                  </div>
                  <div className="text-xs font-bold text-orange-600 bg-orange-50 px-3 py-1.5 rounded-xl border border-orange-100 shrink-0 self-start sm:self-auto">
                    {promoNotifications.length} {lang === 'ar' ? 'عرض مجدول/نشط' : 'kampanya planlandı'}
                  </div>
                </div>

                {/* Grid Form + List */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6">
                  {/* Left: Schedule Form (col-span-5) */}
                  <div className="lg:col-span-5 space-y-4 lg:border-r lg:border-slate-100 lg:pr-8">
                    <h4 className="font-black text-slate-700 text-sm flex items-center gap-2">
                      <i className="fas fa-plus-circle text-blue-600"></i>
                      {lang === 'ar' ? 'إضافة وجدولة عرض جديد' : 'Yeni Kampanya Planla'}
                    </h4>

                    {/* Inputs */}
                    <div className="space-y-3">
                      {/* Arabic Title */}
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">{lang === 'ar' ? 'العنوان باللغة العربية *' : 'Arapça Başlık *'}</label>
                        <input 
                          type="text" 
                          required
                          placeholder="مثلاً: خصم 20% على كروت الفيزيت!"
                          value={promoTitleAr}
                          onChange={(e) => setPromoTitleAr(e.target.value)}
                          className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                        />
                      </div>

                      {/* Turkish Title */}
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">{lang === 'ar' ? 'العنوان باللغة التركية *' : 'Türkçe Başlık *'}</label>
                        <input 
                          type="text" 
                          required
                          placeholder="Örn: Kartvizitlerde %20 İndirim!"
                          value={promoTitleTr}
                          onChange={(e) => setPromoTitleTr(e.target.value)}
                          className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                        />
                      </div>

                      {/* Arabic Body */}
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">{lang === 'ar' ? 'التفاصيل باللغة العربية *' : 'Arapça Detaylar *'}</label>
                        <textarea 
                          required
                          rows={3}
                          placeholder="مثلاً: بمناسبة الصيف، استمتع بخصم حصري على كروت الفيزيت الفاخرة..."
                          value={promoBodyAr}
                          onChange={(e) => setPromoBodyAr(e.target.value)}
                          className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:outline-none resize-none"
                        />
                      </div>

                      {/* Turkish Body */}
                      <div>
                        <label className="block text-[11px] font-bold text-slate-500 mb-1">{lang === 'ar' ? 'التفاصيل باللغة التركية *' : 'Türkçe Detaylar *'}</label>
                        <textarea 
                          required
                          rows={3}
                          placeholder="Örn: Yaza özel, prestijli kurumsal kartvizitlerimizde harika indirim..."
                          value={promoBodyTr}
                          onChange={(e) => setPromoBodyTr(e.target.value)}
                          className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:outline-none resize-none"
                        />
                      </div>

                      {/* Image URL & Discount Code (Flex) */}
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-500 mb-1">{lang === 'ar' ? 'رمز الخصم (اختياري)' : 'Kupon Kodu (İsteğe bağlı)'}</label>
                          <input 
                            type="text" 
                            placeholder="ALAA20"
                            value={promoDiscountCode}
                            onChange={(e) => setPromoDiscountCode(e.target.value)}
                            className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-xl font-mono focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-500 mb-1">{lang === 'ar' ? 'تاريخ ووقت النشر *' : 'Yayın Tarihi *'}</label>
                          <input 
                            type="datetime-local" 
                            required
                            value={promoScheduledTime}
                            onChange={(e) => setPromoScheduledTime(e.target.value)}
                            className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Target Audience & Image Link */}
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-500 mb-1">{lang === 'ar' ? 'الفئة المستهدفة *' : 'Hedef Kitle *'}</label>
                          <select 
                            value={promoTargetAudience}
                            onChange={(e: any) => setPromoTargetAudience(e.target.value)}
                            className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                          >
                            <option value="all">{lang === 'ar' ? 'كل المسجلين 👥' : 'Tüm Üyeler 👥'}</option>
                            <option value="vip">{lang === 'ar' ? 'العملاء المميزون ⭐' : 'VIP Müşteriler ⭐'}</option>
                            <option value="new">{lang === 'ar' ? 'العملاء الجدد 🌱' : 'Yeni Üyeler 🌱'}</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-500 mb-1">{lang === 'ar' ? 'رابط صورة العرض (اختياري)' : 'Görsel URL (İsteğe bağlı)'}</label>
                          <input 
                            type="url" 
                            placeholder="https://images.unsplash.com..."
                            value={promoImageUrl}
                            onChange={(e) => setPromoImageUrl(e.target.value)}
                            className="w-full text-xs p-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Submit Button */}
                      <button
                        type="button"
                        onClick={async () => {
                          if (!promoTitleAr || !promoTitleTr || !promoBodyAr || !promoBodyTr || !promoScheduledTime) {
                            showToast(lang === 'ar' ? 'يرجى ملء جميع الحقول الإلزامية التي تحتوي على علامة (*).' : 'Lütfen (*) işaretli zorunlu alanları doldurun.', 'error');
                            return;
                          }
                          try {
                            const newPromo = {
                              titleAr: promoTitleAr,
                              titleTr: promoTitleTr,
                              bodyAr: promoBodyAr,
                              bodyTr: promoBodyTr,
                              scheduledTime: promoScheduledTime,
                              targetAudience: promoTargetAudience,
                              imageUrl: promoImageUrl || null,
                              discountCode: promoDiscountCode || null,
                              sent: false
                            };
                            await savePromoNotification(newPromo);
                            showToast(lang === 'ar' ? 'تمت جدولة وحفظ العرض الترويجي بنجاح! 🔔' : 'Kampanya başarıyla kaydedildi ve planlandı! 🔔');
                            // Reset
                            setPromoTitleAr('');
                            setPromoTitleTr('');
                            setPromoBodyAr('');
                            setPromoBodyTr('');
                            setPromoScheduledTime('');
                            setPromoTargetAudience('all');
                            setPromoImageUrl('');
                            setPromoDiscountCode('');
                          } catch (err) {
                            console.error(err);
                            showToast(lang === 'ar' ? 'عذراً، فشل حفظ العرض الترويجي.' : 'Kampanya kaydedilemedi.', 'error');
                          }
                        }}
                        className="w-full py-3.5 bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-black text-xs rounded-xl shadow-md transition-all duration-200 mt-2"
                      >
                        <i className="fas fa-calendar-check mr-1"></i> {lang === 'ar' ? 'جدولة ونشر العرض 🔔' : 'Kampanyayı Planla ve Yayınla 🔔'}
                      </button>
                    </div>
                  </div>

                  {/* Right: Scheduled / Sent Promotions list (col-span-7) */}
                  <div className="lg:col-span-7 space-y-4">
                    <h4 className="font-black text-slate-700 text-sm flex items-center gap-2">
                      <i className="fas fa-history text-orange-500"></i>
                      {lang === 'ar' ? 'سجل العروض المجدولة والنشطة' : 'Aktif ve Planlanmış Kampanyalar'}
                    </h4>

                    {promoNotifications.length === 0 ? (
                      <div className="bg-slate-50 border border-slate-150 rounded-2xl p-12 text-center text-slate-400 space-y-2">
                        <i className="fas fa-bullhorn text-3xl text-slate-300"></i>
                        <p className="text-xs font-bold">{lang === 'ar' ? 'لا توجد عروض ترويجية مجدولة حالياً.' : 'Henüz planlanmış bir promosyon yok.'}</p>
                        <p className="text-[10px] text-slate-400">{lang === 'ar' ? 'قم بإنشاء عرضك الأول لمشاهدته وتتبعه هنا.' : 'İlk kampanyanızı oluşturarak burada takip edebilirsiniz.'}</p>
                      </div>
                    ) : (
                      <div className="space-y-4 max-h-[600px] overflow-y-auto pr-1">
                        {promoNotifications.map((promo) => {
                          const isPast = new Date(promo.scheduledTime) <= new Date();
                          return (
                            <div key={promo.id} className="bg-white border border-slate-200 rounded-2xl p-4.5 shadow-xs relative overflow-hidden group flex gap-4">
                              {promo.imageUrl && (
                                <img 
                                  src={promo.imageUrl} 
                                  alt={promo.titleAr} 
                                  className="w-16 h-16 rounded-xl object-cover border border-slate-100 shrink-0 self-start"
                                  referrerPolicy="no-referrer"
                                />
                              )}
                              <div className="flex-grow space-y-2 text-xs">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className={`text-[9px] font-black px-2 py-0.5 rounded-full border ${
                                    promo.targetAudience === 'vip' 
                                      ? 'bg-amber-50 border-amber-200 text-amber-700' 
                                      : promo.targetAudience === 'new' 
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700' 
                                      : 'bg-blue-50 border-blue-200 text-blue-700'
                                  }`}>
                                    {promo.targetAudience === 'vip' 
                                      ? (lang === 'ar' ? 'العملاء المميزون ⭐' : 'VIP ⭐') 
                                      : promo.targetAudience === 'new' 
                                      ? (lang === 'ar' ? 'العملاء الجدد 🌱' : 'Yeni 🌱') 
                                      : (lang === 'ar' ? 'كل العملاء 👥' : 'Tümü 👥')}
                                  </span>

                                  <span className={`text-[9px] font-black px-2 py-0.5 rounded-full border ${
                                    isPast 
                                      ? 'bg-emerald-50 border-emerald-100 text-emerald-600' 
                                      : 'bg-indigo-50 border-indigo-100 text-indigo-600'
                                  }`}>
                                    {isPast ? (lang === 'ar' ? 'نشط / مرسل 🚀' : 'Aktif / Gönderildi 🚀') : (lang === 'ar' ? 'مجدول ⏳' : 'Planlandı ⏳')}
                                  </span>

                                  <span className="text-[10px] text-slate-400 font-mono">
                                    📅 {new Date(promo.scheduledTime).toLocaleString()}
                                  </span>
                                </div>

                                <div className="space-y-1">
                                  <h5 className="font-black text-slate-800 text-sm">
                                    {lang === 'ar' ? promo.titleAr : promo.titleTr}
                                  </h5>
                                  <p className="text-slate-500 leading-relaxed text-[11px]">
                                    {lang === 'ar' ? promo.bodyAr : promo.bodyTr}
                                  </p>
                                </div>

                                {promo.discountCode && (
                                  <div className="flex items-center gap-1.5 mt-1.5">
                                    <span className="text-[10px] text-slate-400">{lang === 'ar' ? 'كوبون الخصم:' : 'Kupon Kodu:'}</span>
                                    <span className="font-mono text-xs font-black bg-slate-100 px-2 py-0.5 rounded-md border text-slate-700 select-all">
                                      {promo.discountCode}
                                    </span>
                                  </div>
                                )}
                              </div>

                              {/* Delete button */}
                              <button
                                onClick={async () => {
                                  if (confirm(lang === 'ar' ? 'هل أنت متأكد من حذف وإلغاء هذا العرض الترويجي؟' : 'Bu kampanyayı silmek istediğinizden emin misiniz?')) {
                                    try {
                                      await deletePromoNotification(promo.id);
                                      showToast(lang === 'ar' ? 'تم حذف العرض الترويجي بنجاح.' : 'Kampanya başarıyla silindi.');
                                    } catch (err) {
                                      console.error(err);
                                      showToast(lang === 'ar' ? 'فشل حذف العرض.' : 'Kampanya silinemedi.', 'error');
                                    }
                                  }
                                }}
                                className="text-slate-300 hover:text-red-500 hover:bg-red-50 p-2 rounded-xl h-9 w-9 flex items-center justify-center transition self-start"
                                title={lang === 'ar' ? 'حذف العرض' : 'Kampanyayı Sil'}
                              >
                                <i className="fas fa-trash text-sm"></i>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      <AnimatePresence>
        {selectedAdminProduct && (
          <ProductDetailModal
            product={selectedAdminProduct}
            lang={lang}
            onClose={() => setSelectedAdminProduct(null)}
            addToCart={() => {}}
            currentUser={null}
            setCurrentUser={() => {}}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

export default React.memo(AdminDashboard);
