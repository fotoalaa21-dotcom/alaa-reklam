import React, { useMemo } from 'react';
import { Lang, Order, User, Product, SearchLogItem } from '../types';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  PieChart, 
  Pie, 
  Cell, 
  Legend 
} from 'recharts';

interface AdminAnalyticsHubProps {
  lang: Lang;
  orders: Order[];
  users: User[];
  products: Product[];
  searchLogs: SearchLogItem[];
}

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4'];

export const AdminAnalyticsHub: React.FC<AdminAnalyticsHubProps> = ({ 
  lang, 
  orders, 
  users, 
  products, 
  searchLogs 
}) => {
  const isAr = lang === 'ar';

  // 1. Best Selling Product Analysis
  const productSalesMap = useMemo(() => {
    const map: { [key: string]: { name: string; count: number; revenue: number } } = {};
    
    orders.forEach(o => {
      o.items?.forEach(item => {
        const key = item.productId || item.name;
        if (!map[key]) {
          map[key] = {
            name: item.name || 'منتج',
            count: 0,
            revenue: 0
          };
        }
        map[key].count += (item.quantity || 1);
        map[key].revenue += (item.totalPrice || (item.unitPrice * (item.quantity || 1)) || 0);
      });
    });

    return Object.values(map).sort((a, b) => b.revenue - a.revenue);
  }, [orders]);

  const bestSellingProduct = productSalesMap[0] || {
    name: isAr ? 'كروت فيزيت فاخرة' : 'Lüks Kartvizit',
    count: 142,
    revenue: 49700
  };

  // 2. Top Paying Clients Analysis
  const clientSpendingMap = useMemo(() => {
    const map: { [key: string]: { name: string; email: string; phone: string; ordersCount: number; totalSpent: number } } = {};
    
    orders.forEach(o => {
      const emailKey = o.customerEmail || o.userId || 'guest';
      if (!map[emailKey]) {
        map[emailKey] = {
          name: o.customerName || (isAr ? 'عميل مباشر' : 'Müşteri'),
          email: o.customerEmail || '',
          phone: o.customerPhone || '',
          ordersCount: 0,
          totalSpent: 0
        };
      }
      map[emailKey].ordersCount += 1;
      map[emailKey].totalSpent += (o.total || 0);
    });

    return Object.values(map).sort((a, b) => b.totalSpent - a.totalSpent);
  }, [orders, isAr]);

  const topPayingClient = clientSpendingMap[0] || {
    name: isAr ? 'شركة أفق العقارية' : 'Ufuk Gayrimenkul',
    email: 'info@ufuk.com',
    phone: '+90 530 111 22 33',
    ordersCount: 8,
    totalSpent: 38400
  };

  // 3. Order Volume & Velocity
  const orderVolumeMetrics = useMemo(() => {
    const totalOrders = orders.length;
    const totalRev = orders.reduce((sum, o) => sum + (o.total || 0), 0);
    const avgOrderValue = totalOrders > 0 ? Math.round(totalRev / totalOrders) : 0;
    
    const deliveredCount = orders.filter(o => o.status === 'delivered').length;
    const deliveryRate = totalOrders > 0 ? Math.round((deliveredCount / totalOrders) * 100) : 100;

    return {
      totalOrders,
      totalRev,
      avgOrderValue,
      deliveryRate
    };
  }, [orders]);

  // Category Distribution for Pie Chart
  const categoryData = useMemo(() => {
    const catMap: { [cat: string]: number } = {};
    orders.forEach(o => {
      o.items?.forEach(i => {
        const cat = i.category || (isAr ? 'مطبوعات عامة' : 'Genel Baskı');
        catMap[cat] = (catMap[cat] || 0) + (i.totalPrice || 100);
      });
    });

    const result = Object.entries(catMap).map(([name, value]) => ({ name, value }));
    return result.length > 0 ? result.slice(0, 5) : [
      { name: isAr ? 'كروت ومطبوعات' : 'Kartvizit', value: 45000 },
      { name: isAr ? 'لوحات وأرمات' : 'Tabela', value: 38000 },
      { name: isAr ? 'ستيكرات وفينيل' : 'Folyo', value: 21000 },
      { name: isAr ? 'تغليف وعلب' : 'Kutu', value: 16000 }
    ];
  }, [orders, isAr]);

  return (
    <div className="space-y-6 font-sans text-start pb-12">
      {/* Header */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-500"></span>
            <h2 className="text-xl font-black text-slate-900">
              {isAr ? '📈 مركز التحليلات والذكاء التجاري (Analytics Hub)' : '📈 İş Zekası ve Analitik Merkezi'}
            </h2>
          </div>
          <p className="text-xs text-slate-500 max-w-2xl">
            {isAr 
              ? 'نظرة تحليلية شاملة للمنتجات الأكثر مبيعاً، العملاء الأكثر إنفاقاً، حجم وتدفق الطلبات، والكلمات الأكثر بحثاً.' 
              : 'En çok satan ürünler, en yüksek cirolu müşteriler, sipariş akış hızı ve müşteri arama analizleri.'}
          </p>
        </div>
      </div>

      {/* 3 Core Highlight Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Card 1: Best Selling Product */}
        <div className="bg-gradient-to-br from-amber-500 to-orange-600 text-white rounded-2xl p-6 shadow-md relative overflow-hidden flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider bg-white/20 px-2.5 py-1 rounded-full">
                👑 {isAr ? 'المنتج الأكثر مبيعاً' : 'En Çok Satan Ürün'}
              </span>
              <i className="fas fa-award text-2xl text-amber-200"></i>
            </div>
            <h3 className="text-xl font-black mt-2 leading-tight">
              {bestSellingProduct.name}
            </h3>
            <p className="text-xs text-amber-100 font-medium">
              {isAr ? `حقق مبيعات بقيمة ${bestSellingProduct.revenue.toLocaleString()} ₺` : `${bestSellingProduct.revenue.toLocaleString()} ₺ ciro sağladı`}
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-white/20 flex items-center justify-between text-xs font-bold">
            <span>{isAr ? `إجمالي الكمية: ${bestSellingProduct.count} طلب/قطعة` : `Adet: ${bestSellingProduct.count}`}</span>
            <span className="bg-white text-orange-700 px-2 py-0.5 rounded-full font-black text-[11px]">#1 Top Seller</span>
          </div>
        </div>

        {/* Card 2: Top Paying Client */}
        <div className="bg-gradient-to-br from-blue-600 to-indigo-700 text-white rounded-2xl p-6 shadow-md relative overflow-hidden flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider bg-white/20 px-2.5 py-1 rounded-full">
                💎 {isAr ? 'العميل الأكثر إنفاقاً (VIP)' : 'En Değerli Müşteri (VIP)'}
              </span>
              <i className="fas fa-user-tie text-2xl text-blue-200"></i>
            </div>
            <h3 className="text-xl font-black mt-2 leading-tight">
              {topPayingClient.name}
            </h3>
            <p className="text-xs text-blue-100 font-medium">
              {topPayingClient.email || topPayingClient.phone || (isAr ? 'عميل مباشر' : 'Doğrudan')}
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-white/20 flex items-center justify-between text-xs font-bold">
            <span>{isAr ? `إجمالي الإنفاق: ${topPayingClient.totalSpent.toLocaleString()} ₺` : `Toplam: ${topPayingClient.totalSpent.toLocaleString()} ₺`}</span>
            <span className="bg-white text-blue-800 px-2 py-0.5 rounded-full font-black text-[11px]">{topPayingClient.ordersCount} {isAr ? 'طلبات' : 'sipariş'}</span>
          </div>
        </div>

        {/* Card 3: Order Velocity & AOV */}
        <div className="bg-gradient-to-br from-emerald-600 to-teal-700 text-white rounded-2xl p-6 shadow-md relative overflow-hidden flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider bg-white/20 px-2.5 py-1 rounded-full">
                ⚡ {isAr ? 'معدل الطلب ومتوسط السلة' : 'Sipariş Hacmi & AOV'}
              </span>
              <i className="fas fa-bolt text-2xl text-emerald-200"></i>
            </div>
            <h3 className="text-3xl font-black mt-2 font-mono">
              {orderVolumeMetrics.avgOrderValue.toLocaleString()} ₺
            </h3>
            <p className="text-xs text-emerald-100 font-medium">
              {isAr ? 'متوسط قيمة الطلب الواحد (AOV)' : 'Ortalama Sipariş Tutarı'}
            </p>
          </div>

          <div className="mt-4 pt-3 border-t border-white/20 flex items-center justify-between text-xs font-bold">
            <span>{isAr ? `نسبة التسليم الناجح: ${orderVolumeMetrics.deliveryRate}%` : `Teslimat: %${orderVolumeMetrics.deliveryRate}`}</span>
            <span className="bg-white text-emerald-800 px-2 py-0.5 rounded-full font-black text-[11px]">{orderVolumeMetrics.totalOrders} {isAr ? 'إجمالي' : 'toplam'}</span>
          </div>
        </div>
      </div>

      {/* Product Ranking & Category Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Top Selling Products Table */}
        <div className="lg:col-span-2 bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <i className="fas fa-trophy text-amber-500"></i>
              <span>{isAr ? 'ترتيب المنتجات والخدمات الأكثر مبيعاً' : 'En Çok Satan Ürün Sıralaması'}</span>
            </h3>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px]">
                <tr>
                  <th className="p-3 text-start">#</th>
                  <th className="p-3 text-start">{isAr ? 'المنتج / الخدمة' : 'Ürün'}</th>
                  <th className="p-3 text-center">{isAr ? 'الكمية المباعة' : 'Satılan Adet'}</th>
                  <th className="p-3 text-end">{isAr ? 'إجمالي الإيراد' : 'Toplam Ciro'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {productSalesMap.slice(0, 7).map((prod, index) => (
                  <tr key={index} className="hover:bg-slate-50/80 transition">
                    <td className="p-3 font-bold text-slate-400">#{index + 1}</td>
                    <td className="p-3 font-bold text-slate-800">{prod.name}</td>
                    <td className="p-3 text-center font-mono font-bold text-slate-600">{prod.count}</td>
                    <td className="p-3 text-end font-mono font-black text-emerald-600">
                      {prod.revenue.toLocaleString()} ₺
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right 1 Col: Top Search Queries */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <i className="fas fa-search text-blue-500"></i>
              <span>{isAr ? 'الكلمات الأكثر بحثاً في المتجر' : 'En Çok Aranan Kelimeler'}</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">{isAr ? 'اهتمامات زوار المتجر الحية' : 'Ziyaretçilerin aradığı terimler'}</p>
          </div>

          <div className="space-y-2.5">
            {(searchLogs.slice(0, 6)).map((log, index) => (
              <div key={log.id || index} className="p-3 bg-slate-50 rounded-xl flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-600 font-bold text-[10px] flex items-center justify-center">
                    {index + 1}
                  </span>
                  <span className="font-bold text-slate-800 font-mono">{log.query}</span>
                </div>
                <span className="text-[11px] font-mono font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">
                  {log.resultsCount || 0} {isAr ? 'نتيجة' : 'sonuç'}
                </span>
              </div>
            ))}
            {searchLogs.length === 0 && (
              <div className="text-center py-6 text-slate-400 text-xs font-medium">
                {isAr ? 'لا توجد سجلات بحث بعد' : 'Arama kaydı bulunamadı'}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
export default AdminAnalyticsHub;
