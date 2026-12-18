import React, { useState } from 'react';
import { Lang, Order, OrderStatus } from '../types';
import { formatOrderId, formatOrderDate } from '../utils/orderUtils';
import { escapeHtml } from '../utils/escapeHtml';

interface AdminProductionHubProps {
  lang: Lang;
  orders: Order[];
  onUpdateOrderStatus?: (orderId: string, newStatus: OrderStatus) => void;
  activeView: 'manufacturing' | 'print_files';
}

export const AdminProductionHub: React.FC<AdminProductionHubProps> = ({ 
  lang, 
  orders, 
  onUpdateOrderStatus,
  activeView 
}) => {
  const isAr = lang === 'ar';
  const [filterMachine, setFilterMachine] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Orders currently in production, review, or packaging
  const productionOrders = orders.filter(o => ['review', 'production', 'packaging'].includes(o.status));

  // Orders with uploaded artwork / print files
  const ordersWithFiles = orders.filter(o => 
    o.designFile || 
    (o.items && o.items.some(i => i.uploadedFile || i.designNote || i.logoUrl))
  );

  const handlePrintWorkOrder = (order: Order) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;
    const itemsHtml = order.items?.map((item, idx) => `
      <tr style="border-bottom: 1px solid #e2e8f0;">
        <td style="padding: 12px; font-weight: bold; text-align: center;">${idx + 1}</td>
        <td style="padding: 12px;">
          <strong style="display: block; font-size: 14px; color: #18181b;">${escapeHtml(item.name || item.productName || '')}</strong>
          ${item.variantName ? `<span style="font-size: 12px; color: #475569;">المواصفات/الخيار: ${escapeHtml(item.variantName)}</span>` : ''}
          ${item.width && item.height ? `<div style="font-size: 12px; color: #2563eb; font-weight: bold; margin-top: 4px;">المقاس المخصص: ${escapeHtml(item.width)} x ${escapeHtml(item.height)} cm</div>` : ''}
        </td>
        <td style="padding: 12px; text-align: center; font-weight: bold; font-size: 15px; color: #0284c7;">${escapeHtml(item.quantity)}</td>
        <td style="padding: 12px; font-size: 12px; color: #334155;">${escapeHtml(item.note || '-')}</td>
      </tr>
    `).join('') || '';

    const rawDesignFile = typeof order.designFile === 'string' ? order.designFile.trim() : '';
    const safeDesignFile = /^https:\/\//i.test(rawDesignFile) ? escapeHtml(rawDesignFile) : '';
    const safeOrderId = escapeHtml(formatOrderId(order.id));
    const safeOrderDate = escapeHtml(formatOrderDate(order.createdAt));

    printWindow.document.write(`
      <!DOCTYPE html>
      <html dir="${isAr ? 'rtl' : 'ltr'}" lang="${escapeHtml(lang)}">
      <head>
        <title>أمر تصنيع وطباعة - ${safeOrderId}</title>
        <style>
          body { font-family: 'Cairo', system-ui, sans-serif; margin: 25px; color: #18181b; }
          .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #18181b; padding-bottom: 12px; margin-bottom: 20px; }
          .title { font-size: 20px; font-weight: 900; }
          .badge { background: #f1f5f9; padding: 6px 12px; border-radius: 8px; font-weight: bold; font-size: 13px; border: 1px solid #cbd5e1; }
          table { width: 100%; border-collapse: collapse; margin-top: 15px; }
          th { background: #f8fafc; padding: 10px; text-align: ${isAr ? 'right' : 'left'}; font-size: 12px; border-bottom: 2px solid #cbd5e1; }
          .footer { margin-top: 40px; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 12px; text-align: center; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="title">مطبعة علاء ريكلام - أمر تشغيل ورشة الطباعة 🖨️</div>
            <div style="font-size: 12px; color: #64748b; margin-top: 4px;">تاريخ الطلب: ${safeOrderDate}</div>
          </div>
          <div class="badge">رقم أمر التشغيل: ${safeOrderId}</div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 40px; text-align: center;">#</th>
              <th>تفاصيل المطبوعات والمواصفات</th>
              <th style="text-align: center; width: 100px;">الكمية</th>
              <th>تعليمات وملاحظات التنفيذ</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>

        ${safeDesignFile ? `
          <div style="margin-top: 25px; padding: 14px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 10px; font-size: 12px;">
            <strong>📁 رابط ملف التصميم الفكتور المرفق للطباعة:</strong><br/>
            <a href="${safeDesignFile}" target="_blank" rel="noopener noreferrer" style="color: #2563eb; font-weight: bold; word-break: break-all;">${safeDesignFile}</a>
          </div>
        ` : ''}

        <div class="footer">
          أمر تشغيل داخلي مخصص لورشة الطباعة والإنتاج فقط - Alâ Reklam Production Slip
        </div>
      </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  return (
    <div className="space-y-6 font-sans text-start pb-12">
      {/* Header */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
            <h2 className="text-xl font-black text-slate-900">
              {activeView === 'manufacturing' 
                ? (isAr ? '🏭 تتبع التصنيع ومراحل الإنتاج (Manufacturing Tracking)' : '🏭 Üretim Aşamaları ve İmalat Takibi')
                : (isAr ? '📁 مكتبة ملفات الطباعة والأصول (Print Files Hub)' : '📁 Baskı Dosyaları ve Vektörel Arşiv')}
            </h2>
          </div>
          <p className="text-xs text-slate-500 max-w-2xl">
            {activeView === 'manufacturing'
              ? (isAr ? 'متابعة مباشرة لماكينات الطباعة اليابانية، قص الليزر الدقيق، كبائن النيون، ومراحل التجهيز والتغليف.' : 'Japon baskı makineleri, lazer kesim ve neon atölyesi canlı üretim kuyruğu.')
              : (isAr ? 'استعراض وتحميل ملفات التصاميم، الصور عالية الدقة (DPI)، وملفات الفكتور المرفوعة من العملاء.' : 'Müşterilerin yüklediği yüksek çözünürlüklü baskı ve PDF/AI dosyalarının indirme merkezi.')}
          </p>
        </div>

        {/* Live Counters */}
        <div className="flex items-center gap-2">
          <div className="bg-blue-50 border border-blue-200/60 px-3.5 py-1.5 rounded-xl text-xs font-bold text-slate-900 flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse"></span>
            <span>{isAr ? `قيد الإنتاج: ${productionOrders.length} طلب` : `Üretimde: ${productionOrders.length}`}</span>
          </div>
        </div>
      </div>

      {/* VIEW 1: MANUFACTURING TRACKING */}
      {activeView === 'manufacturing' && (
        <div className="space-y-6">
          {/* Machines Status Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-white border border-slate-200/90 rounded-2xl shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600">{isAr ? 'ماكينة ميمكي اليابانية' : 'Mimaki Dijital'}</span>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
              </div>
              <div className="text-sm font-black text-slate-900 font-mono">Roland / Mimaki UV</div>
              <div className="text-[11px] text-emerald-600 font-bold flex items-center gap-1">
                <i className="fas fa-check-circle"></i>
                <span>{isAr ? 'جاهزة وتعمل بكفاءة' : 'Çalışıyor'}</span>
              </div>
            </div>

            <div className="p-4 bg-white border border-slate-200/90 rounded-2xl shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600">{isAr ? 'قص وحفر الليزر الدقيق' : 'Lazer Kesim'}</span>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
              </div>
              <div className="text-sm font-black text-slate-900 font-mono">Fiber Laser 1500W</div>
              <div className="text-[11px] text-emerald-600 font-bold flex items-center gap-1">
                <i className="fas fa-check-circle"></i>
                <span>{isAr ? 'قص أكريليك وكروم' : 'Kesimde'}</span>
              </div>
            </div>

            <div className="p-4 bg-white border border-slate-200/90 rounded-2xl shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600">{isAr ? 'طاولة النيون LED' : 'Neon LED'}</span>
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse"></span>
              </div>
              <div className="text-sm font-black text-slate-900 font-mono">Neon Flex Station</div>
              <div className="text-[11px] text-amber-600 font-bold flex items-center gap-1">
                <i className="fas fa-hammer"></i>
                <span>{isAr ? 'تشكيل وتجميع يدوي' : 'Montaj'}</span>
              </div>
            </div>

            <div className="p-4 bg-white border border-slate-200/90 rounded-2xl shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600">{isAr ? 'خط السلفنة والتغليف' : 'Selefon & Paket'}</span>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
              </div>
              <div className="text-sm font-black text-slate-900 font-mono">Thermal Laminator</div>
              <div className="text-[11px] text-emerald-600 font-bold flex items-center gap-1">
                <i className="fas fa-box-open"></i>
                <span>{isAr ? 'سلفنة حرارية مطفية' : 'Hazır'}</span>
              </div>
            </div>
          </div>

          {/* Active Production Queue */}
          <div className="bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-xs font-black text-slate-800">
                {isAr ? `قائمة أوامر التصنيع الحالية (${productionOrders.length} طلب)` : `Aktif Üretim Kuyruğu (${productionOrders.length})`}
              </h3>
            </div>

            <div className="divide-y divide-slate-100">
              {productionOrders.map((order) => (
                <div key={order.id} className="p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 hover:bg-slate-50/60 transition">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-xs text-blue-600 bg-blue-50 px-2 py-0.5 rounded-lg border border-blue-200/60">
                        {formatOrderId(order.id)}
                      </span>
                      <span className="font-bold text-xs text-slate-900">{order.customerName}</span>
                      <span className="text-[11px] text-slate-400 font-mono">({formatOrderDate(order.createdAt)})</span>
                    </div>
                    <p className="text-xs text-slate-600 font-medium">
                      {order.items?.map(i => `${i.name} (x${i.quantity})`).join(', ')}
                    </p>
                  </div>

                  {/* Actions & Status Changer & Work Order Print */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handlePrintWorkOrder(order)}
                      className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-2xs"
                      title={isAr ? 'طباعة أمر تشغيل الورشة' : 'Üretim Fişi Yazdır'}
                    >
                      <i className="fas fa-print text-xs"></i>
                      <span>{isAr ? 'أمر طباعة للمطبعة' : 'Yazdır'}</span>
                    </button>

                    <span className="px-2.5 py-1 rounded-xl text-xs font-black bg-amber-100 text-amber-800 border border-amber-200">
                      {order.status === 'review' ? (isAr ? 'التصميم والتدقيق' : 'Kontrol') :
                       order.status === 'production' ? (isAr ? 'جاري الطباعة والقص' : 'Üretimde') : (isAr ? 'التغليف والتجهيز' : 'Paketleme')}
                    </span>

                    {onUpdateOrderStatus && (
                      <select
                        value={order.status}
                        onChange={(e) => onUpdateOrderStatus(order.id, e.target.value as OrderStatus)}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold border border-slate-300 focus:outline-none cursor-pointer"
                      >
                        <option value="review">{isAr ? 'تحويل للتدقيق' : 'Kontrole Al'}</option>
                        <option value="production">{isAr ? 'بدء الطباعة/التصنيع' : 'Üretime Başla'}</option>
                        <option value="packaging">{isAr ? 'تحويل للتغليف' : 'Paketlemeye Al'}</option>
                        <option value="delivery">{isAr ? 'جاهز للشحن' : 'Kargoya Ver'}</option>
                      </select>
                    )}
                  </div>
                </div>
              ))}

              {productionOrders.length === 0 && (
                <div className="text-center py-12 text-slate-400 text-xs font-bold">
                  {isAr ? 'لا توجد طلبات في مرحلة التصنيع حالياً' : 'Şu anda üretimde sipariş yok'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: PRINT FILES HUB */}
      {activeView === 'print_files' && (
        <div className="bg-white border border-slate-200/80 rounded-2xl shadow-xs p-6 space-y-4">
          <div className="border-b border-slate-100 pb-3">
            <h3 className="text-sm font-black text-slate-900">
              {isAr ? `الملفات المرفقة للطباعة (${ordersWithFiles.length} ملف)` : `Baskı Dosyaları Arşivi (${ordersWithFiles.length})`}
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {ordersWithFiles.map((order) => {
              const rawFileUrl = order.designFile || order.items?.find(i => i.uploadedFile)?.uploadedFile;
              const fileUrl = typeof rawFileUrl === 'string' && /^https?:\/\//i.test(rawFileUrl.trim())
                ? rawFileUrl.trim()
                : '';
              return (
                <div key={order.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-xs text-blue-700 bg-blue-100 px-2 py-0.5 rounded-md">
                        {formatOrderId(order.id)}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">{formatOrderDate(order.createdAt)}</span>
                    </div>

                    <h4 className="text-xs font-bold text-slate-800">{order.customerName}</h4>
                    <p className="text-[11px] text-slate-500 truncate">
                      {order.items?.map(i => i.name).join(', ')}
                    </p>
                  </div>

                  {fileUrl ? (
                    <div className="space-y-2 pt-2 border-t border-slate-200">
                      <div className="h-28 w-full bg-white rounded-xl border border-slate-200 overflow-hidden flex items-center justify-center p-1">
                        {fileUrl.match(/\.(jpeg|jpg|png|webp|gif)(\?|$)/i) || fileUrl.includes('unsplash') ? (
                          <img src={fileUrl} alt="Artwork" className="max-h-full max-w-full object-contain" referrerPolicy="no-referrer"  loading="lazy" decoding="async" width={400} height={400}/>
                        ) : (
                          <div className="flex flex-col items-center justify-center text-slate-400 gap-1">
                            <i className="fas fa-file-pdf text-3xl text-rose-500"></i>
                            <span className="text-[10px] font-mono font-bold">PDF / Vector File</span>
                          </div>
                        )}
                      </div>

                      <a
                        href={fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition"
                      >
                        <i className="fas fa-download text-xs"></i>
                        <span>{isAr ? 'تحميل الملف عالي الدقة' : 'Dosyayı İndir'}</span>
                      </a>
                    </div>
                  ) : (
                    <div className="p-3 bg-white rounded-xl border border-slate-200 text-center text-slate-400 text-xs">
                      {isAr ? 'لا يوجد ملف مرفق' : 'Dosya eklenmemiş'}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
export default AdminProductionHub;
