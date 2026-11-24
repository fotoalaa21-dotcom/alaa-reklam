import React, { useState, useEffect } from 'react';
import { Button } from './ui/button';
import { Card, CardContent } from './ui/card';
import { Badge } from './ui/badge';

interface SubscriptionRequest {
  id: string;
  restaurantId: string;
  email: string;
  plan: 'monthly' | 'yearly';
  status: 'pending' | 'approved';
  createdAt: string;
  approvedAt?: string;
}

interface AdminSubscriptionRequestsProps {
  lang: 'ar' | 'tr';
  showToast: (msg: string, type: 'success' | 'error' | 'info') => void;
}

export const AdminSubscriptionRequests: React.FC<AdminSubscriptionRequestsProps> = ({
  lang,
  showToast
}) => {
  const isAr = lang === 'ar';
  const [requests, setRequests] = useState<SubscriptionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const fetchRequests = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('alaa_admin_token') || '';
      const response = await fetch('/api/admin/subscription-requests', {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (!response.ok) throw new Error('Failed to fetch requests');
      const data = await response.json();
      setRequests(data.requests || []);
    } catch (err: any) {
      console.error(err);
      showToast(isAr ? 'فشل تحميل طلبات تجديد الاشتراك' : 'Yenileme talepleri yüklenemedi', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests();
  }, []);

  const handleActivate = async (request: SubscriptionRequest) => {
    try {
      setActionLoadingId(request.id);
      const token = localStorage.getItem('alaa_admin_token') || '';

      // 1. Approve the request and find associated subsite ID
      const approveRes = await fetch(`/api/admin/subscription-requests/${request.id}/approve`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (!approveRes.ok) {
        const errData = await approveRes.json().catch(() => ({}));
        throw new Error(errData.error || 'Approval failed');
      }

      const approveData = await approveRes.json();
      const { subsiteId } = approveData;

      // 2. Trigger the renew endpoint using the subsite ID
      const durationDays = request.plan === 'yearly' ? 365 : 30;
      const renewRes = await fetch(`/api/admin/subsites/${subsiteId}/renew`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          durationDays,
          plan: request.plan
        })
      });

      if (!renewRes.ok) {
        const errData = await renewRes.json().catch(() => ({}));
        throw new Error(errData.error || 'Renewal API failed');
      }

      showToast(
        isAr 
          ? `🎉 تم تفعيل وتجديد اشتراك المطعم (${request.restaurantId}) بنجاح لمدة ${durationDays} يوماً!` 
          : `🎉 Restoran (${request.restaurantId}) aboneliği ${durationDays} gün süreyle başarıyla aktif edildi!`,
        'success'
      );

      // Refresh list
      await fetchRequests();
    } catch (err: any) {
      console.error(err);
      showToast(err.message || (isAr ? 'فشل تفعيل الاشتراك' : 'Abonelik etkinleştirilemedi'), 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-xs space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-slate-100">
        <div>
          <h2 className="text-xl font-black text-slate-950 flex items-center gap-2">
            <i className="fas fa-file-invoice text-emerald-600"></i>
            <span>{isAr ? 'طلبات تجديد اشتراكات المنيو الإلكتروني 📝' : 'Menü Abonelik Yenileme Talepleri'}</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {isAr 
              ? 'مراجعة وتفعيل طلبات الاشتراك السنوية والشهرية المقدمة من العملاء' 
              : 'Müşteriler tarafından gönderilen aylık ve yıllık yenileme taleplerini yönetin'}
          </p>
        </div>
        <Button 
          variant="outline" 
          onClick={fetchRequests} 
          disabled={loading}
          className="rounded-xl border-slate-200 text-slate-700 font-bold text-xs"
        >
          <i className={`fas fa-sync-alt mr-1.5 ${loading ? 'fa-spin' : ''}`}></i>
          <span>{isAr ? 'تحديث القائمة' : 'Yenile'}</span>
        </Button>
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <i className="fas fa-spinner fa-spin text-3xl text-emerald-500"></i>
          <span className="text-xs font-bold text-slate-500">{isAr ? 'جاري تحميل الطلبات...' : 'Talepler yükleniyor...'}</span>
        </div>
      ) : requests.length === 0 ? (
        <div className="text-center py-16 bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200">
          <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center text-slate-400 mx-auto mb-4 text-2xl">
            <i className="fas fa-file-invoice"></i>
          </div>
          <h3 className="font-bold text-slate-800 mb-1">{isAr ? 'لا توجد طلبات معلقة' : 'Abonelik talebi bulunamadı'}</h3>
          <p className="text-xs text-slate-500">{isAr ? 'جميع طلبات التجديد تمت معالجتها بالكامل.' : 'Tüm yenileme talepleri işlendi.'}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-100">
          <table className="w-full text-right rtl:text-right ltr:text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-extrabold uppercase tracking-wider border-b border-slate-100">
              <tr>
                <th className="px-4 py-3">{isAr ? 'رقم الطلب' : 'Talep No'}</th>
                <th className="px-4 py-3">{isAr ? 'معرّف المطعم' : 'Restoran No'}</th>
                <th className="px-4 py-3">{isAr ? 'البريد الإلكتروني' : 'E-posta'}</th>
                <th className="px-4 py-3">{isAr ? 'الباقة المطلوبة' : 'İstenen Plan'}</th>
                <th className="px-4 py-3">{isAr ? 'الحالة' : 'Durum'}</th>
                <th className="px-4 py-3">{isAr ? 'تاريخ التقديم' : 'Tarih'}</th>
                <th className="px-4 py-3 text-center">{isAr ? 'العمليات' : 'İşlemler'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requests.map((req) => (
                <tr key={req.id} className="hover:bg-slate-50/50 transition">
                  <td className="px-4 py-3.5 font-bold text-slate-700">{req.id}</td>
                  <td className="px-4 py-3.5 font-extrabold text-blue-600 font-mono">{req.restaurantId}</td>
                  <td className="px-4 py-3.5 text-slate-600">{req.email}</td>
                  <td className="px-4 py-3.5">
                    <Badge variant="outline" className={req.plan === 'yearly' ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-slate-100 text-slate-700 border-slate-200'}>
                      {req.plan === 'yearly' ? (isAr ? 'سنوي 🎁' : 'Yıllık 🎁') : (isAr ? 'شهري' : 'Aylık')}
                    </Badge>
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge variant="outline" className={req.status === 'approved' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-orange-50 text-orange-700 border-orange-200'}>
                      {req.status === 'approved' ? (isAr ? 'مقبول ومفعّل' : 'Onaylandı') : (isAr ? 'قيد الانتظار' : 'Beklemede')}
                    </Badge>
                  </td>
                  <td className="px-4 py-3.5 text-slate-500 font-mono">{new Date(req.createdAt).toLocaleDateString('en-US')}</td>
                  <td className="px-4 py-3.5 text-center">
                    {req.status === 'pending' ? (
                      <Button
                        size="sm"
                        disabled={actionLoadingId !== null}
                        onClick={() => handleActivate(req)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl px-4 py-1.5 text-[11px] shadow-sm shadow-emerald-600/10"
                      >
                        {actionLoadingId === req.id ? (
                          <span className="flex items-center gap-1">
                            <i className="fas fa-spinner fa-spin"></i>
                            <span>{isAr ? 'جاري التفعيل...' : 'Aktif Ediliyor...'}</span>
                          </span>
                        ) : (
                          <span className="flex items-center gap-1">
                            <i className="fas fa-check-double"></i>
                            <span>{isAr ? 'تفعيل فوري للاشتراك' : 'Hemen Aktif Et'}</span>
                          </span>
                        )}
                      </Button>
                    ) : (
                      <span className="text-slate-400 text-[11px] font-bold">
                        <i className="fas fa-check-circle text-emerald-500 mr-1"></i>
                        {isAr ? `فُعّل بـ ${req.approvedAt ? new Date(req.approvedAt).toLocaleDateString('en-US') : ''}` : 'Tamamlandı'}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
export default AdminSubscriptionRequests;
