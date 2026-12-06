import React, { useState } from 'react';
import { OrderAuditLog, ActivityLog, Lang } from '../types';

interface OrderAuditLogViewerProps {
  orderAuditLogs: OrderAuditLog[];
  activityLogs: ActivityLog[];
  lang: Lang;
}

export const OrderAuditLogViewer: React.FC<OrderAuditLogViewerProps> = ({
  orderAuditLogs,
  activityLogs,
  lang
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'webhook' | 'admin' | 'whatsapp'>('all');

  const filteredAuditLogs = orderAuditLogs.filter(log => {
    const matchesSearch = 
      log.orderId.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.changedBy.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.action.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (log.note && log.note.toLowerCase().includes(searchTerm.toLowerCase()));

    if (!matchesSearch) return false;

    if (filterType === 'webhook') {
      return log.changedBy.toLowerCase().includes('webhook') || log.changedBy.toLowerCase().includes('gateway');
    }
    if (filterType === 'admin') {
      return !log.changedBy.toLowerCase().includes('webhook') && !log.action.toLowerCase().includes('whatsapp');
    }
    if (filterType === 'whatsapp') {
      return log.action.toLowerCase().includes('whatsapp') || log.changedBy.toLowerCase().includes('whatsapp');
    }

    return true;
  });

  const exportAuditLogs = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(orderAuditLogs, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `Order_Audit_Logs_${new Date().toISOString().split('T')[0]}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  return (
    <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm space-y-6 text-start">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-amber-50 text-amber-600 rounded-xl">
              <i className="fas fa-clipboard-check text-lg"></i>
            </span>
            <h2 className="text-xl font-black text-slate-900">
              {lang === 'ar' ? 'سجل تدقيق وحركة الطلبات الشامل (Order Audit Log)' : 'Sipariş Denetim Günlüğü'}
            </h2>
          </div>
          <p className="text-xs text-slate-500 font-bold mt-1">
            {lang === 'ar' 
              ? 'تتبع دقيق لجميع التغييرات على حالة الطلبات والمستندات ومن قَام بالتعديل وتوقيتها المباشر (Who, What, When, Old & New Values)' 
              : 'Sipariş durumları ve ödeme değişikliklerinin detaylı denetim geçmişi'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportAuditLogs}
            className="py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-xs cursor-pointer"
          >
            <i className="fas fa-download"></i>
            <span>{lang === 'ar' ? 'تصدير سجل التدقيق (JSON)' : 'Denetim Kaydını İndir'}</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <i className="fas fa-search absolute right-3.5 rtl:right-3.5 rtl:left-auto left-3.5 top-3 text-slate-400 text-xs"></i>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={lang === 'ar' ? 'ابحث برقم الطلب، اسم المنفذ، أو الإجراء...' : 'Sipariş No veya kullanıcı ile ara...'}
            className="w-full ps-9 rtl:pl-3 rtl:pr-9 pe-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold focus:outline-hidden focus:ring-2 focus:ring-amber-500/20"
          />
        </div>

        <div className="flex items-center gap-1.5 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0">
          <button
            type="button"
            onClick={() => setFilterType('all')}
            className={`py-1.5 px-3 rounded-lg text-xs font-black transition cursor-pointer ${filterType === 'all' ? 'bg-amber-500 text-slate-950 font-black shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
          >
            {lang === 'ar' ? 'جميع السجلات' : 'Tüm Kayıtlar'} ({orderAuditLogs.length})
          </button>

          <button
            type="button"
            onClick={() => setFilterType('webhook')}
            className={`py-1.5 px-3 rounded-lg text-xs font-black transition cursor-pointer ${filterType === 'webhook' ? 'bg-amber-500 text-slate-950 font-black shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
          >
            <i className="fas fa-bolt text-[10px] ms-1"></i>
            {lang === 'ar' ? 'تعديلات الـ Webhook تلقائياً' : 'Webhook Değişiklikleri'}
          </button>

          <button
            type="button"
            onClick={() => setFilterType('admin')}
            className={`py-1.5 px-3 rounded-lg text-xs font-black transition cursor-pointer ${filterType === 'admin' ? 'bg-amber-500 text-slate-950 font-black shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
          >
            <i className="fas fa-user-shield text-[10px] ms-1"></i>
            {lang === 'ar' ? 'تعديلات الفريق الإداري' : 'Yönetici Değişiklikleri'}
          </button>

          <button
            type="button"
            onClick={() => setFilterType('whatsapp')}
            className={`py-1.5 px-3 rounded-lg text-xs font-black transition cursor-pointer ${filterType === 'whatsapp' ? 'bg-emerald-600 text-white font-black shadow-xs' : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'}`}
          >
            <i className="fab fa-whatsapp text-xs ms-1"></i>
            {lang === 'ar' ? 'إشعارات واتساب' : 'WhatsApp Bildirimleri'}
          </button>
        </div>
      </div>

      {/* Audit Logs List Table */}
      {filteredAuditLogs.length === 0 ? (
        <div className="p-10 text-center bg-slate-50 rounded-2xl border border-slate-100 text-slate-400 space-y-2">
          <i className="fas fa-receipt text-3xl text-slate-300"></i>
          <p className="text-xs font-bold">
            {lang === 'ar' ? 'لا توجد سجلات تدقيق مطابقة للبحث أو المصفاة حالياً' : 'Aramaya uygun denetim kaydı bulunamadı'}
          </p>
        </div>
      ) : (
        <div className="border border-slate-200 rounded-2xl overflow-x-auto shadow-2xs">
          <table className="w-full text-start border-collapse min-w-[750px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-extrabold text-[11px] uppercase tracking-wider">
                <th className="py-3.5 px-4 text-start">{lang === 'ar' ? 'رقم الطلب (Order #)' : 'Sipariş No'}</th>
                <th className="py-3.5 px-4 text-start">{lang === 'ar' ? 'من قَام بالتعديل (Who)' : 'Değiştiren'}</th>
                <th className="py-3.5 px-4 text-start">{lang === 'ar' ? 'نوع الإجراء (What)' : 'İşlem'}</th>
                <th className="py-3.5 px-4 text-start">{lang === 'ar' ? 'القيمة القديمة ← الجديدة' : 'Eski / Yeni Değer'}</th>
                <th className="py-3.5 px-4 text-start">{lang === 'ar' ? 'التوقيت (When)' : 'Zaman'}</th>
                <th className="py-3.5 px-4 text-start">{lang === 'ar' ? 'معلومات الطلب / IP' : 'IP / Req ID'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredAuditLogs.map((log) => {
                const isWebhook = log.changedBy.toLowerCase().includes('webhook') || log.changedBy.toLowerCase().includes('gateway');
                const isWhatsApp = log.action.toLowerCase().includes('whatsapp') || log.changedBy.toLowerCase().includes('whatsapp');
                return (
                  <tr key={log.id} className={`transition-colors ${isWhatsApp ? 'hover:bg-emerald-50/30 bg-emerald-50/10' : 'hover:bg-amber-50/20'}`}>
                    {/* Order ID */}
                    <td className="py-3.5 px-4 font-mono font-black text-amber-700">
                      #{log.orderId.replace('#', '')}
                    </td>

                    {/* Who Changed It */}
                    <td className="py-3.5 px-4 font-bold text-slate-800">
                      <div className="flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${isWhatsApp ? 'bg-emerald-500' : isWebhook ? 'bg-brand' : 'bg-blue-500'}`}></span>
                        <span>{log.changedBy}</span>
                      </div>
                    </td>

                    {/* What Action */}
                    <td className="py-3.5 px-4 font-extrabold text-slate-900">
                      <div className="flex items-center gap-1.5">
                        {isWhatsApp && <i className="fab fa-whatsapp text-emerald-600 text-sm"></i>}
                        <span>{log.action}</span>
                      </div>
                    </td>

                    {/* Old Value vs New Value */}
                    <td className="py-3.5 px-4 font-mono font-bold">
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200">
                          {log.oldValue || 'none'}
                        </span>
                        <i className="fas fa-arrow-right text-[10px] text-slate-400"></i>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {log.newValue || 'updated'}
                        </span>
                      </div>
                    </td>

                    {/* When (Time) */}
                    <td className="py-3.5 px-4 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'tr-TR', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </td>

                    {/* IP Address & Request ID */}
                    <td className="py-3.5 px-4 text-[10px] font-mono text-slate-400">
                      <div>IP: {log.ipAddress || '127.0.0.1'}</div>
                      <div className="truncate max-w-[130px]">Req: {log.requestId || log.id}</div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default OrderAuditLogViewer;
