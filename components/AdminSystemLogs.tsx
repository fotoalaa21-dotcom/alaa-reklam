import React, { useState, useEffect } from 'react';
import { Lang, SystemLog } from '../types';
import { formatDateTimeLatin } from '../utils/localeFormat';
import {
  listenToSystemLogs,
  resolveSystemLogInFirestore,
  deleteSystemLogFromFirestore,
  clearResolvedSystemLogs
} from '../adminFirebaseService';

interface AdminSystemLogsProps {
  lang: Lang;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const AdminSystemLogs: React.FC<AdminSystemLogsProps> = ({ lang, showToast }) => {
  const [logs, setLogs] = useState<SystemLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'unresolved' | 'resolved'>('all');
  const [selectedLog, setSelectedLog] = useState<SystemLog | null>(null);
  const [isClearing, setIsClearing] = useState(false);

  useEffect(() => {
    const unsubscribe = listenToSystemLogs((liveLogs) => {
      setLogs(liveLogs);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const handleToggleResolve = async (log: SystemLog) => {
    try {
      const newStatus = !log.resolved;
      await resolveSystemLogInFirestore(log.id, newStatus);
      if (showToast) {
        showToast(
          lang === 'ar' 
            ? (newStatus ? 'تم تحديد الخطأ كمحلول ✅' : 'تمت إعادة فتح الخطأ') 
            : (newStatus ? 'Hata çözüldü olarak işaretlendi ✅' : 'Hata yeniden açıldı'),
          'success'
        );
      }
    } catch (e) {
      if (showToast) showToast(lang === 'ar' ? 'فشل تحديث حالة الخطأ' : 'Durum güncellenemedi', 'error');
    }
  };

  const handleDelete = async (logId: string) => {
    if (!window.confirm(lang === 'ar' ? 'هل أنت متأكد من حذف هذا السجل نهائياً؟' : 'Bu kaydı kalıcı olarak silmek istediğinizden emin misiniz?')) {
      return;
    }
    try {
      await deleteSystemLogFromFirestore(logId);
      if (selectedLog?.id === logId) setSelectedLog(null);
      if (showToast) showToast(lang === 'ar' ? 'تم حذف السجل بنجاح' : 'Kayıt başarıyla silindi', 'info');
    } catch (e) {
      if (showToast) showToast(lang === 'ar' ? 'فشل حذف السجل' : 'Silme başarısız', 'error');
    }
  };

  const handleClearResolved = async () => {
    if (!window.confirm(lang === 'ar' ? 'هل تريد حذف جميع الأخطاء المحلولة لتوفير المساحة؟' : 'Tüm çözülmüş hataları temizlemek istiyor musunuz?')) {
      return;
    }
    setIsClearing(true);
    try {
      const count = await clearResolvedSystemLogs();
      if (showToast) {
        showToast(
          lang === 'ar' ? `تم مسح ${count} سجل محلول بنجاح 🧹` : `${count} çözülmüş kayıt temizlendi 🧹`,
          'success'
        );
      }
    } catch (e) {
      if (showToast) showToast(lang === 'ar' ? 'فشل تنظيف السجلات' : 'Temizleme başarısız', 'error');
    } finally {
      setIsClearing(false);
    }
  };

  const filteredLogs = logs.filter(log => {
    if (filterStatus === 'unresolved' && log.resolved) return false;
    if (filterStatus === 'resolved' && !log.resolved) return false;
    if (filterType !== 'all' && log.type !== filterType) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchMsg = (log.message || '').toLowerCase().includes(q);
      const matchUrl = (log.url || '').toLowerCase().includes(q);
      const matchEmail = (log.userEmail || '').toLowerCase().includes(q);
      const matchName = (log.userName || '').toLowerCase().includes(q);
      const matchId = (log.id || '').toLowerCase().includes(q);
      if (!matchMsg && !matchUrl && !matchEmail && !matchName && !matchId) return false;
    }
    return true;
  });

  const unresolvedCount = logs.filter(l => !l.resolved).length;
  const resolvedCount = logs.filter(l => l.resolved).length;
  const page404Count = logs.filter(l => l.type === 'page_404').length;
  const criticalCount = logs.filter(l => l.type === 'react_error' || l.type === 'critical_error').length;

  return (
    <div className="space-y-6">
      {/* Top Header & Overview Cards */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-black text-slate-900 flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center text-base">
                🛡️
              </span>
              <span>{lang === 'ar' ? 'سجل أخطاء النظام واستقرار التطبيق (System Logs)' : 'Sistem Hata Günlüğü & Kararlılık'}</span>
            </h2>
            <p className="text-xs font-bold text-slate-500 mt-1">
              {lang === 'ar'
                ? 'تتبع تلقائي وفوري للأخطاء البرمجية وطلبات 404 والتحديات التقنية مع إخفاء التفاصيل عن العميل لأعلى معايير الخصوصية.'
                : 'Müşteri gizliliğini koruyarak teknik hataların ve 404 kayıtlarının Firestore üzerinden anlık takibi.'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleClearResolved}
              disabled={isClearing || resolvedCount === 0}
              className="bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 font-black text-xs px-3.5 py-2.5 rounded-xl transition cursor-pointer flex items-center gap-1.5"
            >
              <i className="fas fa-broom text-slate-500"></i>
              <span>{lang === 'ar' ? 'تنظيف المحلول' : 'Çözülenleri Temizle'}</span>
            </button>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5">
            <div className="text-[11px] font-bold text-slate-500">{lang === 'ar' ? 'إجمالي السجلات' : 'Toplam Kayıt'}</div>
            <div className="text-xl font-black text-slate-900 mt-1">{logs.length}</div>
          </div>

          <div className="bg-rose-50/70 border border-rose-200/80 rounded-2xl p-3.5">
            <div className="text-[11px] font-bold text-rose-700">{lang === 'ar' ? 'أخطاء حرجة / تحتاج مراجعة' : 'Kritik / Çözülmemiş'}</div>
            <div className="text-xl font-black text-rose-600 mt-1">{unresolvedCount}</div>
          </div>

          <div className="bg-amber-50/70 border border-amber-200/80 rounded-2xl p-3.5">
            <div className="text-[11px] font-bold text-amber-700">{lang === 'ar' ? 'زيارات 404 المفقودة' : '404 Ziyaretleri'}</div>
            <div className="text-xl font-black text-amber-600 mt-1">{page404Count}</div>
          </div>

          <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-3.5">
            <div className="text-[11px] font-bold text-emerald-700">{lang === 'ar' ? 'أخطاء تم حلها' : 'Çözülen Hatalar'}</div>
            <div className="text-xl font-black text-emerald-600 mt-1">{resolvedCount}</div>
          </div>
        </div>
      </div>

      {/* Filter & Search Controls */}
      <div className="bg-white rounded-3xl p-4 border border-slate-200 shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="w-full md:w-80 shrink-0 relative">
          <i className="fas fa-search absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none"></i>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={lang === 'ar' ? 'بحث في الرسائل، العناوين، المستخدمين...' : 'Hata, url veya kullanıcı ara...'}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl ps-9 pe-3 py-2 text-xs font-bold text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
          />
        </div>

        <div className="w-full md:w-auto flex flex-wrap items-center gap-2">
          {/* Status filter */}
          <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-bold">
            <button
              onClick={() => setFilterStatus('all')}
              className={`px-3 py-1 rounded-lg transition cursor-pointer ${filterStatus === 'all' ? 'bg-white shadow-2xs text-slate-900' : 'text-slate-600 hover:text-slate-900'}`}
            >
              {lang === 'ar' ? 'الكل' : 'Tümü'}
            </button>
            <button
              onClick={() => setFilterStatus('unresolved')}
              className={`px-3 py-1 rounded-lg transition cursor-pointer ${filterStatus === 'unresolved' ? 'bg-white shadow-2xs text-rose-600' : 'text-slate-600 hover:text-slate-900'}`}
            >
              {lang === 'ar' ? 'النشطة فقط' : 'Aktif'}
            </button>
            <button
              onClick={() => setFilterStatus('resolved')}
              className={`px-3 py-1 rounded-lg transition cursor-pointer ${filterStatus === 'resolved' ? 'bg-white shadow-2xs text-emerald-600' : 'text-slate-600 hover:text-slate-900'}`}
            >
              {lang === 'ar' ? 'المحلولة' : 'Çözülen'}
            </button>
          </div>

          {/* Type filter */}
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="bg-slate-50 border border-slate-200 text-slate-800 text-xs font-bold rounded-xl px-3 py-2 focus:outline-hidden cursor-pointer"
          >
            <option value="all">{lang === 'ar' ? 'جميع الأنواع' : 'Tüm Türler'}</option>
            <option value="firebase_error">{lang === 'ar' ? 'أخطاء Firebase وقاعدة البيانات' : 'Firebase Hataları'}</option>
            <option value="server_error">{lang === 'ar' ? 'أخطاء السيرفر (5xx)' : 'Sunucu Hataları (5xx)'}</option>
            <option value="react_error">{lang === 'ar' ? 'أخطاء واجهة React' : 'React Hataları'}</option>
            <option value="critical_error">{lang === 'ar' ? 'أخطاء حرجة' : 'Kritik Hatalar'}</option>
            <option value="unhandled_rejection">{lang === 'ar' ? 'استثناءات غير معالجة' : 'Unhandled Rejection'}</option>
            <option value="page_404">{lang === 'ar' ? 'صفحات 404' : '404 Sayfaları'}</option>
          </select>
        </div>
      </div>

      {/* Logs Table / List */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-slate-400 font-bold text-xs space-y-2">
            <div className="w-8 h-8 border-3 border-rose-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
            <div>{lang === 'ar' ? 'جاري تحميل سجلات النظام...' : 'Sistem günlükleri yükleniyor...'}</div>
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-14 h-14 bg-emerald-50 text-emerald-600 rounded-3xl flex items-center justify-center text-2xl mx-auto border border-emerald-200">
              ✨
            </div>
            <h3 className="text-sm font-black text-slate-800">
              {lang === 'ar' ? 'لا توجد أخطاء مسجلة تطابق البحث' : 'Aramanızla eşleşen hata kaydı yok'}
            </h3>
            <p className="text-xs text-slate-500">
              {lang === 'ar' ? 'النظام مستقر ويعمل بكفاءة عالية وبدون مشاكل غير معالجة.' : 'Sistem kararlı ve sorunsuz çalışıyor.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredLogs.map((log) => {
              const isSelected = selectedLog?.id === log.id;
              const dateStr = formatDateTimeLatin(log.timestamp, lang);
              
              let typeBadgeBg = 'bg-slate-100 text-slate-700 border-slate-200';
              let typeLabel: string = log.type;
              if (log.type === 'firebase_error') {
                typeBadgeBg = 'bg-orange-100 text-orange-800 border-orange-200';
                typeLabel = lang === 'ar' ? 'خطأ Firebase' : 'Firebase Hatası';
              } else if (log.type === 'server_error') {
                typeBadgeBg = 'bg-rose-100 text-rose-800 border-rose-200';
                typeLabel = lang === 'ar' ? 'خطأ سيرفر' : 'Sunucu Hatası';
              } else if (log.type === 'react_error' || log.type === 'critical_error') {
                typeBadgeBg = 'bg-rose-100 text-rose-800 border-rose-200';
                typeLabel = lang === 'ar' ? 'خطأ برمجي حرج' : 'Kritik Hata';
              } else if (log.type === 'page_404') {
                typeBadgeBg = 'bg-amber-100 text-amber-800 border-amber-200';
                typeLabel = '404 Not Found';
              } else if (log.type === 'unhandled_rejection') {
                typeBadgeBg = 'bg-rose-100 text-rose-800 border-rose-200';
                typeLabel = 'Promise Rejection';
              }

              return (
                <div 
                  key={log.id} 
                  className={`p-4 transition-colors ${isSelected ? 'bg-slate-50' : 'hover:bg-slate-50/60'} ${log.resolved ? 'opacity-70' : ''}`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${typeBadgeBg}`}>
                          {typeLabel}
                        </span>
                        
                        <span className="font-mono text-[11px] font-bold text-slate-400">
                          #{log.id}
                        </span>

                        {log.resolved && (
                          <span className="text-[10px] font-black bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-200">
                            {lang === 'ar' ? 'تم الحل ✓' : 'Çözüldü ✓'}
                          </span>
                        )}

                        <span className="text-[10px] font-bold text-slate-400 mr-auto sm:mr-0">
                          {dateStr}
                        </span>
                      </div>

                      {/* Error Message */}
                      <p className="text-xs sm:text-sm font-black text-slate-900 break-words font-mono">
                        {log.message}
                      </p>

                      {/* Meta Path & User */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 font-bold">
                        {log.url && (
                          <div className="flex items-center gap-1 text-slate-600 truncate max-w-sm min-w-0" title={log.url}>
                            <i className="fas fa-link text-[10px] text-slate-400"></i>
                            <span className="truncate">{log.pathname || log.url}</span>
                          </div>
                        )}

                        {log.userEmail && (
                          <div className="flex items-center gap-1 text-blue-600">
                            <i className="fas fa-user text-[10px]"></i>
                            <span>{log.userName || log.userEmail}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center gap-2 shrink-0 pt-1 sm:pt-0">
                      <button
                        onClick={() => setSelectedLog(isSelected ? null : log)}
                        className={`text-xs font-bold px-3 py-1.5 rounded-xl border transition cursor-pointer flex items-center gap-1.5 ${
                          isSelected 
                            ? 'bg-slate-900 text-white border-slate-900' 
                            : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        <i className={`fas fa-${isSelected ? 'eye-slash' : 'code'} text-[10px]`}></i>
                        <span>{isSelected ? (lang === 'ar' ? 'إخفاء التفاصيل' : 'Gizle') : (lang === 'ar' ? 'التفاصيل والـ Stack' : 'Detay & Stack')}</span>
                      </button>

                      <button
                        onClick={() => handleToggleResolve(log)}
                        title={log.resolved ? (lang === 'ar' ? 'إعادة فتح' : 'Yeniden Aç') : (lang === 'ar' ? 'تحديد كمحلول' : 'Çözüldü İşaretle')}
                        className={`w-8 h-8 rounded-xl border flex items-center justify-center transition cursor-pointer ${
                          log.resolved
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-white text-slate-400 border-slate-200 hover:text-emerald-600 hover:border-emerald-300'
                        }`}
                      >
                        <i className="fas fa-check text-xs"></i>
                      </button>

                      <button
                        onClick={() => handleDelete(log.id)}
                        title={lang === 'ar' ? 'حذف السجل' : 'Kaydı Sil'}
                        className="w-8 h-8 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 hover:border-rose-200 flex items-center justify-center transition cursor-pointer"
                      >
                        <i className="fas fa-trash-alt text-xs"></i>
                      </button>
                    </div>
                  </div>

                  {/* Expanded Stack Trace / Technical Details (Admin View) */}
                  {isSelected && (
                    <div className="mt-4 pt-4 border-t border-slate-200 space-y-3 animate-fadeIn">
                      <div className="bg-slate-900 text-slate-100 rounded-2xl p-4 text-[11px] font-mono space-y-3 select-all">
                        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                          <span className="text-amber-400 font-bold">🔒 Stack Trace & Diagnostics (Admin Only):</span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(JSON.stringify(log, null, 2));
                              if (showToast) showToast(lang === 'ar' ? 'تم نسخ التقرير الكامل للحافظة 📋' : 'Rapor kopyalandı 📋', 'success');
                            }}
                            className="text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-300 px-2.5 py-1 rounded-lg transition cursor-pointer flex items-center gap-1"
                          >
                            <i className="fas fa-copy"></i>
                            <span>Copy JSON</span>
                          </button>
                        </div>

                        {log.stack ? (
                          <pre className="text-slate-300 whitespace-pre-wrap max-h-56 overflow-y-auto custom-scrollbar">
                            {log.stack}
                          </pre>
                        ) : log.componentStack ? (
                          <pre className="text-slate-300 whitespace-pre-wrap max-h-56 overflow-y-auto custom-scrollbar">
                            {log.componentStack}
                          </pre>
                        ) : (
                          <div className="text-slate-500 italic">No stack trace captured for this event.</div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px] text-slate-400 border-t border-slate-800 pt-2 font-sans">
                          <div><strong>Full URL:</strong> {log.url}</div>
                          <div><strong>User Agent:</strong> {log.userAgent}</div>
                          {log.userId && <div><strong>User ID:</strong> {log.userId}</div>}
                          {log.userEmail && <div><strong>User Email:</strong> {log.userEmail}</div>}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminSystemLogs;
