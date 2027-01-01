import React, { useState, useMemo } from 'react';
import { Lang, Order, Product } from '../types';
import { formatTRY } from '../utils/money';
import { triggerActionPopup } from '../utils/actionPopup';
import {
  buildAccountantMonthlyReport,
  downloadAccountantCsv,
  downloadAccountantXlsx,
  getAvailableAccountantMonths,
  getIstanbulMonthKey,
  KdvCalculationMode,
} from '../utils/accountantExport';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend 
} from 'recharts';

interface AdminFinancialPLProps {
  lang: Lang;
  orders: Order[];
  products: Product[];
}

export const AdminFinancialPL: React.FC<AdminFinancialPLProps> = ({ lang, orders, products }) => {
  const isAr = lang === 'ar';
  const [selectedPeriod, setSelectedPeriod] = useState<'all' | 'this_month' | 'last_30_days'>('all');
  const [materialCostRatio, setMaterialCostRatio] = useState<number>(0); // 0 = use real recorded supplier costs

  // Monthly Accountant Export state (zero extra Firestore reads — runs on loaded orders/products)
  const availableMonths = useMemo(() => getAvailableAccountantMonths(orders), [orders]);
  const [exportMonth, setExportMonth] = useState<string>(() => getIstanbulMonthKey(new Date()));
  const [kdvRatePercent, setKdvRatePercent] = useState<number>(20);
  const [kdvMode, setKdvMode] = useState<KdvCalculationMode>('inclusive');
  const [paidOnly, setPaidOnly] = useState<boolean>(true);
  const [isExportingXlsx, setIsExportingXlsx] = useState<boolean>(false);

  const accountantReport = useMemo(
    () =>
      buildAccountantMonthlyReport(orders, products, {
        monthKey: exportMonth,
        kdvRatePercent,
        kdvMode,
        paidOnly,
      }),
    [orders, products, exportMonth, kdvRatePercent, kdvMode, paidOnly]
  );

  const handleExportAccountantXlsx = async () => {
    if (accountantReport.rows.length === 0 || isExportingXlsx) return;
    setIsExportingXlsx(true);
    try {
      await downloadAccountantXlsx(accountantReport, lang);
      triggerActionPopup({
        category: 'upload',
        title: isAr ? 'تم تصدير كشف المحاسب (Excel)' : 'Muhasebe Raporu İndirildi (Excel)',
        message: isAr
          ? `تم تجهيز ملف Excel لشهر ${exportMonth} (${accountantReport.totals.ordersCount} طلب).`
          : `${exportMonth} ayı için Excel raporu hazırlandı (${accountantReport.totals.ordersCount} sipariş).`,
        autoDismissMs: 2800,
      });
    } catch (err) {
      console.error('Accountant XLSX export failed:', err);
      triggerActionPopup({
        category: 'error',
        title: isAr ? 'تعذر تصدير ملف Excel' : 'Excel Dışa Aktarma Hatası',
        message: isAr
          ? 'حدث خطأ أثناء إنشاء ملف Excel. جرّب تصدير CSV أو أعد المحاولة.'
          : 'Excel dosyası oluşturulurken hata oluştu. CSV dışa aktarmayı deneyin.',
        autoDismissMs: 3500,
      });
    } finally {
      setIsExportingXlsx(false);
    }
  };

  const handleExportAccountantCsv = () => {
    if (accountantReport.rows.length === 0) return;
    downloadAccountantCsv(accountantReport, lang);
    triggerActionPopup({
      category: 'upload',
      title: isAr ? 'تم تصدير كشف المحاسب (CSV)' : 'Muhasebe Raporu İndirildi (CSV)',
      message: isAr
        ? `تم تجهيز ملف CSV لشهر ${exportMonth} (${accountantReport.totals.ordersCount} طلب).`
        : `${exportMonth} ayı için CSV raporu hazırlandı (${accountantReport.totals.ordersCount} sipariş).`,
      autoDismissMs: 2800,
    });
  };

  // Helper to compute real recorded cost for an order
  const getOrderRealCost = (o: Order): number => {
    if (!o.items || o.items.length === 0) return 0;
    return o.items.reduce((sum, it: any) => {
      const directCost = Number(it.supplierCost || it.costPrice || it.costPriceTRY || 0);
      if (directCost > 0) return sum + directCost * (it.quantity || 1);
      const matchingProd = products.find(p => p.id === it.productId || p.sku === it.productId);
      const prodCost = Number(matchingProd?.costPriceTRY || matchingProd?.supplier1CostTRY || (matchingProd as any)?.costPrice || 0);
      return sum + (prodCost > 0 ? prodCost * (it.quantity || 1) : 0);
    }, 0);
  };

  // Filter orders by period
  const filteredOrders = useMemo(() => {
    const now = new Date();
    if (selectedPeriod === 'this_month') {
      return orders.filter(o => {
        const d = new Date(o.createdAt);
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      });
    }
    if (selectedPeriod === 'last_30_days') {
      const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      return orders.filter(o => new Date(o.createdAt) >= thirtyDaysAgo);
    }
    return orders;
  }, [orders, selectedPeriod]);

  // Financial Calculations (100% real costs when ratio is 0)
  const metrics = useMemo(() => {
    const totalRevenue = filteredOrders.reduce((sum, o) => sum + (o.total || 0), 0);
    const paidRevenue = filteredOrders
      .filter(o => o.paymentStatus === 'paid')
      .reduce((sum, o) => sum + (o.total || 0), 0);
    const pendingRevenue = totalRevenue - paidRevenue;

    const realItemCosts = filteredOrders.reduce((sum, o) => sum + getOrderRealCost(o), 0);
    const costOfMaterials = materialCostRatio > 0
      ? Math.round(totalRevenue * (materialCostRatio / 100))
      : Math.round(realItemCosts);

    const operationalOverhead = 0;
    const hasRecordedCosts = realItemCosts > 0 || materialCostRatio > 0;
    const grossProfit = hasRecordedCosts ? totalRevenue - costOfMaterials : 0;
    const netProfit = hasRecordedCosts ? grossProfit - operationalOverhead : 0;
    const netProfitMargin = totalRevenue > 0 && hasRecordedCosts ? ((netProfit / totalRevenue) * 100).toFixed(1) : '0';

    return {
      totalRevenue,
      paidRevenue,
      pendingRevenue,
      costOfMaterials,
      operationalOverhead,
      grossProfit,
      netProfit,
      netProfitMargin,
      hasRecordedCosts,
      ordersCount: filteredOrders.length,
      averageOrderValue: filteredOrders.length > 0 ? Math.round(totalRevenue / filteredOrders.length) : 0
    };
  }, [filteredOrders, materialCostRatio, products]);

  // Monthly Financial Trend Data (Last 6 months)
  const monthlyFinancialData = useMemo(() => {
    const monthsMap: { [key: string]: { month: string; revenue: number; costs: number; profit: number } } = {};
    const months = isAr 
      ? ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
      : ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      monthsMap[key] = {
        month: `${months[d.getMonth()]} ${d.getFullYear().toString().slice(2)}`,
        revenue: 0,
        costs: 0,
        profit: 0
      };
    }

    orders.forEach(o => {
      const d = new Date(o.createdAt);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      if (monthsMap[key]) {
        const rev = o.total || 0;
        const realCost = getOrderRealCost(o);
        const cost = materialCostRatio > 0 ? Math.round(rev * (materialCostRatio / 100)) : Math.round(realCost);
        monthsMap[key].revenue += rev;
        monthsMap[key].costs += cost;
        monthsMap[key].profit += (cost > 0 ? (rev - cost) : 0);
      }
    });

    return Object.values(monthsMap);
  }, [orders, materialCostRatio, products, isAr]);

  return (
    <div className="space-y-6 font-sans text-start pb-12">
      {/* Top Header Card */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
            <h2 className="text-xl font-black text-slate-900">
              {isAr ? '📊 تقرير الأرباح والخسائر والمالية (Profit & Loss / P&L)' : '📊 Gelir - Gider ve Net Kâr Raporu (P&L)'}
            </h2>
          </div>
          <p className="text-xs text-slate-500 max-w-2xl">
            {isAr 
              ? 'التحليل المالي المباشر: إجمالي المبيعات، تكلفة المواد الخام والتصنيع، والمصاريف التشغيلية وصافي الأرباح وهوامش الربح.' 
              : 'Canlı finansal tablo: Toplam ciro, malzeme ve üretim maliyetleri, net kâr ve kârlılık oranları.'}
          </p>
        </div>

        {/* Filter Controls */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="bg-slate-100 p-1 rounded-xl flex items-center gap-1 text-xs">
            <button
              onClick={() => setSelectedPeriod('all')}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                selectedPeriod === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isAr ? 'الكل' : 'Tümü'}
            </button>
            <button
              onClick={() => setSelectedPeriod('this_month')}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                selectedPeriod === 'this_month' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isAr ? 'هذا الشهر' : 'Bu Ay'}
            </button>
            <button
              onClick={() => setSelectedPeriod('last_30_days')}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                selectedPeriod === 'last_30_days' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isAr ? 'آخر 30 يوم' : 'Son 30 Gün'}
            </button>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl text-xs">
            <span className="text-slate-500 font-bold">{isAr ? 'نسبة تكلفة المواد:' : 'Malzeme Maliyeti:'}</span>
            <input
              type="number"
              min="0"
              max="90"
              value={materialCostRatio}
              onChange={(e) => setMaterialCostRatio(Math.max(0, Math.min(90, Number(e.target.value) || 0)))}
              className="w-12 bg-white border border-slate-300 rounded px-1.5 py-0.5 text-center font-mono font-bold text-slate-900 focus:outline-none"
            />
            <span className="font-bold text-slate-700">%</span>
          </div>
        </div>
      </div>

      {/* 4 Core Financial KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Revenue */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">{isAr ? 'إجمالي المبيعات' : 'Toplam Ciro'}</span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-sm">
              <i className="fas fa-wallet"></i>
            </div>
          </div>
          <div dir="ltr" className="text-2xl font-black text-slate-900 font-mono text-start">
            {formatTRY(metrics.totalRevenue)}
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
            <span>{isAr ? `المحصل: ${formatTRY(metrics.paidRevenue)}` : `Tahsil: ${formatTRY(metrics.paidRevenue)}`}</span>
            <span className="text-blue-600 font-bold">{metrics.ordersCount} {isAr ? 'طلب' : 'sipariş'}</span>
          </div>
        </div>

        {/* Cost of Materials */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">{isAr ? 'تكلفة المواد والتصنيع' : 'Malzeme ve Üretim'}</span>
            <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center text-sm">
              <i className="fas fa-industry"></i>
            </div>
          </div>
          <div dir="ltr" className="text-2xl font-black text-rose-600 font-mono text-start">
            {formatTRY(metrics.costOfMaterials)}
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
            <span>{materialCostRatio > 0 ? (isAr ? `نسبة محاكاة: ${materialCostRatio}%` : `Oran: %${materialCostRatio}`) : (isAr ? 'حسب تكاليف المنتجات الفعلية' : 'Gerçek ürün maliyetleri')}</span>
            <span className="text-rose-600 font-bold">{isAr ? 'خامات' : 'Hammadde'}</span>
          </div>
        </div>

        {/* Operating Overhead */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">{isAr ? 'المصاريف التشغيلية' : 'İşletme Giderleri'}</span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center text-sm">
              <i className="fas fa-bolt"></i>
            </div>
          </div>
          <div dir="ltr" className="text-2xl font-black text-amber-600 font-mono text-start">
            {formatTRY(metrics.operationalOverhead)}
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2 border-t border-slate-100">
            <span>{isAr ? 'تغليف، كهرباء، شحن' : 'Paketleme, elektrik'}</span>
            <span className="text-amber-600 font-bold">0%</span>
          </div>
        </div>

        {/* Net Profit */}
        <div className="bg-gradient-to-br from-emerald-600 to-teal-700 text-white rounded-2xl p-5 shadow-md space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-100 uppercase tracking-wider">{isAr ? 'صافي الربح الفعلي' : 'Net Kâr'}</span>
            <div className="w-8 h-8 rounded-xl bg-white/20 text-white flex items-center justify-center text-sm">
              <i className="fas fa-chart-line"></i>
            </div>
          </div>
          <div dir="ltr" className="text-2xl font-black text-white font-mono text-start">
            {metrics.hasRecordedCosts ? formatTRY(metrics.netProfit) : '0 TL'}
          </div>
          <div className="flex items-center justify-between text-[11px] text-emerald-100 pt-2 border-t border-emerald-500/40">
            <span>{metrics.hasRecordedCosts ? (isAr ? 'هامش الربح الصافي' : 'Net Kâr Marjı') : (isAr ? 'أدخل تكاليف المنتجات لعرض الربح' : 'Maliyet girin')}</span>
            <span className="bg-white/25 px-2 py-0.5 rounded-full font-black font-mono">
              %{metrics.netProfitMargin}
            </span>
          </div>
        </div>
      </div>

      {/* Financial Charts & Visual Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Monthly Trend Bar Chart */}
        <div className="lg:col-span-2 bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                <i className="fas fa-chart-bar text-emerald-600"></i>
                <span>{isAr ? 'مقارنة الإيرادات والتكاليف والأرباح الشهرية' : 'Aylık Ciro, Gider ve Kâr Karşılaştırması'}</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isAr ? 'تطور الأداء المالي والأرباح الصافية خلال الشهور الماضية' : 'Son 6 ayın gelir, gider ve net kâr trendi'}
              </p>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyFinancialData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} tickFormatter={(val) => `${val / 1000}k`} />
                <Tooltip 
                  formatter={(value: any) => [formatTRY(value), '']}
                  contentStyle={{ backgroundColor: '#18181b', borderRadius: '12px', border: 'none', color: '#fff', fontSize: '12px' }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                <Bar dataKey="revenue" name={isAr ? 'المبيعات (Ciro)' : 'Ciro'} fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="costs" name={isAr ? 'التكاليف (Gider)' : 'Giderler'} fill="#f43f5e" radius={[4, 4, 0, 0]} />
                <Bar dataKey="profit" name={isAr ? 'صافي الربح (Net Kâr)' : 'Net Kâr'} fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right: Profit & Loss Statement Summary */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
              <i className="fas fa-file-invoice text-blue-600"></i>
              <span>{isAr ? 'قائمة الدخل السريعة' : 'Gelir Tablosu Özeti'}</span>
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">{isAr ? 'ملخص بنود الإيرادات والمصروفات' : 'Gelir ve gider kalemleri dökümü'}</p>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 font-bold text-slate-700">
              <span>{isAr ? '1. إجمالي الإيرادات (Gross Sales)' : '1. Toplam Satış Hasılatı'}</span>
              <span dir="ltr" className="font-mono text-blue-600 font-black">{formatTRY(metrics.totalRevenue)}</span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-rose-50/60 font-bold text-rose-700">
              <span>{isAr ? '2. تكلفة المواد والخامات (COGS)' : '2. Hammadde ve Baskı Malzemeleri'}</span>
              <span dir="ltr" className="font-mono text-rose-600 font-black">{formatTRY(metrics.costOfMaterials)}</span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 font-bold text-slate-700">
              <span>{isAr ? '3. مجمل الربح (Gross Profit)' : '3. Brüt Kâr'}</span>
              <span dir="ltr" className="font-mono text-emerald-600 font-black">{formatTRY(metrics.grossProfit)}</span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50/60 font-bold text-amber-800">
              <span>{isAr ? '4. المصاريف التشغيلية (OpEx)' : '4. İşletme ve Lojistik Giderleri'}</span>
              <span dir="ltr" className="font-mono text-amber-700 font-black">{formatTRY(metrics.operationalOverhead)}</span>
            </div>

            <div className="h-px bg-slate-200 my-2"></div>

            <div className="flex items-center justify-between p-3.5 rounded-xl bg-emerald-900 text-white font-black">
              <span>{isAr ? '5. صافي الربح النهائي (Net Profit)' : '5. Nihai Net Kâr'}</span>
              <span dir="ltr" className="font-mono text-emerald-300 text-sm">{formatTRY(metrics.netProfit)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Monthly Accountant Export (Excel / CSV) — Zero extra Firestore reads */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center text-sm shrink-0">
                <i className="fas fa-file-excel"></i>
              </span>
              <span>
                {isAr
                  ? 'تصدير كشف المحاسب الشهري (الطلبات، الضريبة KDV، والموردين)'
                  : 'Aylık Muhasebe Raporu Dışa Aktar (KDV & Tedarikçiler)'}
              </span>
            </h3>
            <p className="text-xs text-slate-500">
              {isAr
                ? 'ملف جاهز للمحاسب يتضمن الصافي قبل الضريبة، قيمة KDV، المجموع النهائي، وتكاليف الموردين للشهر المختار (بدون أي قراءات إضافية لقاعدة البيانات).'
                : 'Seçili ay için KDV hariç matrah, KDV tutarı, genel toplam ve tedarikçi maliyetlerini içeren muhasebeye hazır rapor.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportAccountantXlsx}
              disabled={accountantReport.rows.length === 0 || isExportingXlsx}
              className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-black flex items-center gap-2 transition shadow-xs cursor-pointer disabled:cursor-not-allowed"
            >
              <i className={`fas ${isExportingXlsx ? 'fa-spinner fa-spin' : 'fa-file-excel'}`}></i>
              <span>{isAr ? 'تصدير Excel (.xlsx)' : 'Excel İndir (.xlsx)'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportAccountantCsv}
              disabled={accountantReport.rows.length === 0}
              className="h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-black flex items-center gap-2 transition shadow-xs cursor-pointer disabled:cursor-not-allowed"
            >
              <i className="fas fa-file-csv"></i>
              <span>{isAr ? 'تصدير CSV' : 'CSV İndir'}</span>
            </button>
          </div>
        </div>

        {/* Controls Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Month Selector */}
          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-slate-600">
              {isAr ? 'الشهر المطلوب' : 'Rapor Ayı'}
            </span>
            <div className="relative">
              <select
                value={exportMonth}
                onChange={(e) => setExportMonth(e.target.value)}
                className="w-full h-10 ps-3 pe-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 appearance-none focus:outline-none focus:border-emerald-500 focus:bg-white font-mono"
              >
                {availableMonths.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <i
                className="fas fa-chevron-down absolute end-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 pointer-events-none"
                aria-hidden="true"
              ></i>
            </div>
          </label>

          {/* KDV Rate */}
          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-slate-600">
              {isAr ? 'نسبة الضريبة KDV (%)' : 'KDV Oranı (%)'}
            </span>
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              value={kdvRatePercent}
              onChange={(e) => {
                const v = Number(e.target.value);
                setKdvRatePercent(Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0);
              }}
              dir="ltr"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:outline-none focus:border-emerald-500 focus:bg-white font-mono text-start"
            />
          </label>

          {/* KDV Mode */}
          <label className="block space-y-1">
            <span className="text-[11px] font-bold text-slate-600">
              {isAr ? 'طريقة احتساب الضريبة' : 'KDV Hesaplama'}
            </span>
            <div className="relative">
              <select
                value={kdvMode}
                onChange={(e) => setKdvMode(e.target.value as KdvCalculationMode)}
                className="w-full h-10 ps-3 pe-9 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 appearance-none focus:outline-none focus:border-emerald-500 focus:bg-white"
              >
                <option value="inclusive">
                  {isAr ? 'الأسعار شاملة KDV (استخراج الضريبة)' : 'KDV Dahil (İçinden Ayır)'}
                </option>
                <option value="exclusive">
                  {isAr ? 'الأسعار غير شاملة KDV (إضافة الضريبة)' : 'KDV Hariç (Üzerine Ekle)'}
                </option>
              </select>
              <i
                className="fas fa-chevron-down absolute end-3 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 pointer-events-none"
                aria-hidden="true"
              ></i>
            </div>
          </label>

          {/* Paid Only Toggle */}
          <div className="flex flex-col justify-end">
            <label className="h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-2 cursor-pointer select-none hover:bg-slate-100/80 transition">
              <span className="text-xs font-bold text-slate-700">
                {isAr ? 'الطلبات المدفوعة فقط' : 'Sadece Ödenenler'}
              </span>
              <input
                type="checkbox"
                checked={paidOnly}
                onChange={(e) => setPaidOnly(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* Live Month Preview Strip */}
        {accountantReport.rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-5 text-center text-xs text-slate-500 font-medium">
            {isAr
              ? `لا توجد طلبات مطابقة لشهر ${exportMonth}${paidOnly ? ' بحالة «مدفوع»' : ''}. جرّب اختيار شهر آخر أو إلغاء خيار «المدفوعة فقط».`
              : `${exportMonth} ayı için eşleşen sipariş bulunamadı.`}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
                <div className="text-[11px] font-bold text-slate-500">
                  {isAr ? 'الطلبات المشمولة' : 'Sipariş Adedi'}
                </div>
                <div dir="ltr" className="text-base font-black text-slate-900 font-mono text-start mt-0.5">
                  {accountantReport.totals.ordersCount}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3">
                <div className="text-[11px] font-bold text-slate-500">
                  {isAr ? 'الصافي قبل KDV' : 'KDV Hariç Matrah'}
                </div>
                <div dir="ltr" className="text-base font-black text-slate-900 font-mono text-start mt-0.5">
                  {formatTRY(accountantReport.totals.subtotalBeforeKdv)}
                </div>
              </div>
              <div className="rounded-xl bg-amber-50/70 border border-amber-200/70 p-3">
                <div className="text-[11px] font-bold text-amber-800">
                  {isAr ? `الضريبة KDV (${kdvRatePercent}%)` : `KDV (%${kdvRatePercent})`}
                </div>
                <div dir="ltr" className="text-base font-black text-amber-700 font-mono text-start mt-0.5">
                  {formatTRY(accountantReport.totals.kdvAmount)}
                </div>
              </div>
              <div className="rounded-xl bg-blue-50/70 border border-blue-200/70 p-3">
                <div className="text-[11px] font-bold text-blue-800">
                  {isAr ? 'الإجمالي النهائي' : 'Genel Toplam'}
                </div>
                <div dir="ltr" className="text-base font-black text-blue-700 font-mono text-start mt-0.5">
                  {formatTRY(accountantReport.totals.grandTotal)}
                </div>
              </div>
              <div className="rounded-xl bg-rose-50/70 border border-rose-200/70 p-3 col-span-2 sm:col-span-1">
                <div className="text-[11px] font-bold text-rose-800">
                  {isAr ? 'تكلفة الموردين' : 'Tedarikçi Maliyeti'}
                </div>
                <div dir="ltr" className="text-base font-black text-rose-700 font-mono text-start mt-0.5">
                  {formatTRY(accountantReport.totals.supplierCost)}
                </div>
              </div>
            </div>

            {accountantReport.suppliers.length > 0 && (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3">
                <div className="text-[11px] font-black text-slate-600 mb-2">
                  {isAr
                    ? `ملخص الموردين المضمن في الملف (${accountantReport.suppliers.length})`
                    : `Rapordaki Tedarikçi Özeti (${accountantReport.suppliers.length})`}
                </div>
                <div className="flex flex-wrap gap-2">
                  {accountantReport.suppliers.slice(0, 6).map((sup) => (
                    <div
                      key={sup.supplierName}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-700 flex items-center gap-2"
                    >
                      <span>{sup.supplierName}</span>
                      <span dir="ltr" className="font-mono text-rose-600 font-black">
                        {formatTRY(sup.totalCostTRY)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
export default AdminFinancialPL;
