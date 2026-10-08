import React from 'react';
import { Lang } from '../types';

export interface AsyncStateViewProps {
  isLoading?: boolean;
  error?: string | null;
  isEmpty?: boolean;
  lang?: Lang;
  loadingMessage?: string;
  errorMessage?: string;
  emptyTitle?: string;
  emptySubtitle?: string;
  emptyIcon?: string;
  onRetry?: () => void;
  onEmptyAction?: () => void;
  emptyActionLabel?: string;
  children: React.ReactNode;
}

export const AsyncStateView: React.FC<AsyncStateViewProps> = ({
  isLoading = false,
  error = null,
  isEmpty = false,
  lang = 'ar',
  loadingMessage,
  errorMessage,
  emptyTitle,
  emptySubtitle,
  emptyIcon = 'fa-box-open',
  onRetry,
  onEmptyAction,
  emptyActionLabel,
  children
}) => {
  const isAr = lang === 'ar';

  // 1. LOADING STATE
  if (isLoading) {
    return (
      <div className="py-16 px-6 text-center bg-white border border-slate-100 rounded-3xl my-4 shadow-2xs space-y-4 animate-fade-in">
        <div className="inline-flex items-center justify-center w-16 h-16 bg-orange-50 text-orange-500 rounded-2xl border border-orange-100">
          <i className="fas fa-spinner fa-spin text-2xl text-orange-500"></i>
        </div>
        <p className="text-xs font-black text-slate-700 font-mono">
          {loadingMessage || (isAr ? 'جاري التحميل ومعالجة البيانات...' : 'Yükleniyor, lütfen bekleyin...')}
        </p>
      </div>
    );
  }

  // 2. ERROR STATE
  if (error) {
    return (
      <div className="py-12 px-6 text-center bg-rose-50/60 border border-rose-200/80 rounded-3xl my-4 space-y-4 animate-scale-up">
        <div className="inline-flex items-center justify-center w-16 h-16 bg-rose-100 text-rose-600 rounded-2xl">
          <i className="fas fa-triangle-exclamation text-2xl"></i>
        </div>
        <div className="space-y-1 max-w-md mx-auto">
          <h4 className="text-sm font-black text-rose-950">
            {isAr ? 'حدث خطأ غير متوقع' : 'Beklenmeyen bir hata oluştu'}
          </h4>
          <p className="text-xs text-rose-700 font-bold leading-relaxed">
            {errorMessage || error || (isAr ? 'حدث خطأ مؤقت. يرجى المحاولة مرة أخرى.' : 'Geçici bir hata oluştu. Lütfen tekrar deneyin.')}
          </p>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="py-2.5 px-6 bg-rose-600 hover:bg-rose-700 active:scale-95 text-white font-black text-xs rounded-xl shadow-xs transition flex items-center gap-2 mx-auto cursor-pointer"
          >
            <i className="fas fa-rotate-right"></i>
            <span>{isAr ? 'إعادة المحاولة (Retry)' : 'Tekrar Dene'}</span>
          </button>
        )}
      </div>
    );
  }

  // 3. EMPTY STATE
  if (isEmpty) {
    return (
      <div className="py-16 px-6 text-center bg-slate-50/70 border border-slate-200/80 rounded-3xl my-4 space-y-4 animate-fade-in">
        <div className="inline-flex items-center justify-center w-16 h-16 bg-slate-100 text-slate-400 rounded-2xl border border-slate-200">
          <i className={`fas ${emptyIcon} text-2xl text-slate-400`}></i>
        </div>
        <div className="space-y-1 max-w-md mx-auto">
          <h4 className="text-sm font-black text-slate-800">
            {emptyTitle || (isAr ? 'لا توجد بيانات متاحة حالياً' : 'Henüz veri bulunmuyor')}
          </h4>
          {emptySubtitle && (
            <p className="text-xs text-slate-500 font-bold">
              {emptySubtitle}
            </p>
          )}
        </div>
        {onEmptyAction && (
          <button
            type="button"
            onClick={onEmptyAction}
            className="py-2.5 px-6 bg-slate-900 hover:bg-slate-800 active:scale-95 text-white font-black text-xs rounded-xl shadow-xs transition flex items-center gap-2 mx-auto cursor-pointer"
          >
            <i className="fas fa-plus"></i>
            <span>{emptyActionLabel || (isAr ? 'إضافة جديد' : 'Yeni Ekle')}</span>
          </button>
        )}
      </div>
    );
  }

  // 4. SUCCESS STATE
  return <>{children}</>;
};

export default AsyncStateView;
