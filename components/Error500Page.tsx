import React from 'react';
import { RefreshCw, Home } from 'lucide-react';
import { Lang } from '../types';
import { Button, ButtonGroup } from './ui';

interface Error500PageProps {
  lang?: Lang;
  errorId?: string;
  onRetry?: () => void;
  onGoHome?: () => void;
  isAdmin?: boolean;
  technicalError?: any;
}

export const Error500Page: React.FC<Error500PageProps> = ({
  lang = 'ar',
  errorId,
  onRetry,
  onGoHome,
  isAdmin = false,
  technicalError,
}) => {
  const [showDetails, setShowDetails] = React.useState(false);

  const handleReload = () => {
    try {
      sessionStorage.removeItem('alaa_chunk_reload_attempted');
      sessionStorage.removeItem('alaa_chunk_reload_meta');
    } catch (_) {}
    if (onRetry) {
      onRetry();
    } else {
      window.location.reload();
    }
  };

  const handleNavigateHome = () => {
    try {
      sessionStorage.removeItem('alaa_chunk_reload_attempted');
      sessionStorage.removeItem('alaa_chunk_reload_meta');
    } catch (_) {}
    if (onGoHome) {
      onGoHome();
    } else {
      window.location.href = '/';
    }
  };

  const errorMessageText = technicalError
    ? technicalError instanceof Error
      ? technicalError.message
      : String(technicalError)
    : '';

  const pick = (ar: string, trVal: string, en: string) => (lang === 'ar' ? ar : lang === 'en' ? en : trVal);

  return (
    <div className="flex-1 min-h-[calc(100dvh-var(--header-height,148px))] flex items-center justify-center py-6 sm:py-8 px-4 sm:px-6 lg:px-8 bg-slate-50/50 text-slate-800 font-sans">
      <div className="max-w-lg w-full text-center space-y-5 bg-white border border-zinc-200/90 rounded-2xl p-5 sm:p-8 shadow-sm relative overflow-hidden">
        {/* Top Decorative Line */}
        <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-orange-500 to-amber-500" />
        
        {/* Friendly Shopping Icon */}
        <div className="w-20 h-20 bg-orange-50 border border-orange-100 rounded-3xl flex items-center justify-center text-3xl text-orange-500 shadow-xs mx-auto">
          <i className="fas fa-store-alt text-orange-500"></i>
        </div>

        {/* Clean, Warm Customer Message */}
        <div className="space-y-2.5">
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            {pick('نعتذر عن هذا التوقف المؤقت 🙏', 'Geçici Bir Kesinti Yaşandı 🙏', 'Temporary Interruption 🙏')}
          </h1>
          <p className="text-slate-500 text-xs sm:text-sm leading-relaxed max-w-sm mx-auto font-medium">
            {pick(
              'يرجى الضغط على إعادة التحميل أو العودة إلى الصفحة الرئيسية لمتابعة تصفح المنتجات والطلب بكل سهولة.',
              'Lütfen sayfayı yenileyerek veya ana sayfaya dönerek alışverişinize devam edin.',
              'Please reload the page or return to the homepage to continue browsing and ordering.'
            )}
          </p>
        </div>

        {/* Action Buttons — Equal height & symmetric width */}
        <ButtonGroup equalWidth className="pt-2">
          <Button
            type="button"
            size="md"
            variant="default"
            onClick={handleReload}
            className="w-full"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{pick('إعادة تحديث الصفحة', 'Sayfayı Yenile', 'Reload Page')}</span>
          </Button>

          <Button
            type="button"
            size="md"
            variant="dark"
            onClick={handleNavigateHome}
            className="w-full"
          >
            <Home className="w-4 h-4 text-orange-400" />
            <span>{pick('الصفحة الرئيسية', 'Ana Sayfa', 'Homepage')}</span>
          </Button>
        </ButtonGroup>

        {/* Admin-only compact diagnostic drawer */}
        {isAdmin && (errorMessageText || errorId) && (
          <div className="pt-2 text-start">
            <button
              type="button"
              onClick={() => setShowDetails((prev) => !prev)}
              className="text-[11px] font-semibold text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              {showDetails
                ? pick('إخفاء تفاصيل الخطأ التقنية', 'Teknik detayları gizle', 'Hide technical details')
                : pick('عرض تفاصيل الخطأ للمدير', 'Yönetici için hata detayları', 'Show admin error details')}
            </button>
            {showDetails && (
              <div
                dir="ltr"
                className="mt-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-700 break-words space-y-1"
              >
                {errorId && <div className="font-bold text-slate-900">ID: {errorId}</div>}
                {errorMessageText && <div>{errorMessageText}</div>}
              </div>
            )}
          </div>
        )}

        {/* Footer Brand Info */}
        <div className="border-t border-slate-100 pt-4 text-[11px] text-slate-400 font-medium">
          <span>{pick('شركة علاء للطباعة والإعلان', 'Alaa Reklam & Baskı Hizmetleri', 'Alaa Reklam & Printing')}</span>
        </div>
      </div>
    </div>
  );
};

export default Error500Page;
