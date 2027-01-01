import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  PackageCheck,
  CreditCard,
  CloudUpload,
  Sparkles,
  AlertCircle,
  Info,
  X,
} from 'lucide-react';
import { Lang } from '../types';
import {
  ActionPopupCategory,
  ActionPopupPayload,
  ConfirmDialogRequest,
  subscribeActionPopup,
  subscribeConfirmDialog,
} from '../utils/actionPopup';

interface ActionCompletionModalProps {
  popup: ActionPopupPayload | null;
  lang: Lang;
  onClose: () => void;
}

const CATEGORY_META: Record<
  ActionPopupCategory,
  {
    Icon: React.ComponentType<{ className?: string }>;
    iconBg: string;
    iconColor: string;
    defaultTitleAr: string;
    defaultTitleTr: string;
    defaultTitleEn: string;
    statusLabelAr: string;
    statusLabelTr: string;
    statusLabelEn: string;
    buttonBg: string;
  }
> = {
  order: {
    Icon: PackageCheck,
    iconBg: 'bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    defaultTitleAr: 'تم تأكيد الطلب بنجاح',
    defaultTitleTr: 'Siparişiniz Başarıyla Alındı',
    defaultTitleEn: 'Order Confirmed',
    statusLabelAr: 'الطلبات',
    statusLabelTr: 'Sipariş',
    statusLabelEn: 'Order',
    buttonBg: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
  payment: {
    Icon: CreditCard,
    iconBg: 'bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    defaultTitleAr: 'تمت العملية المالية بنجاح',
    defaultTitleTr: 'Ödeme İşlemi Tamamlandı',
    defaultTitleEn: 'Payment Completed',
    statusLabelAr: 'المالية والدفع',
    statusLabelTr: 'Ödeme',
    statusLabelEn: 'Payment',
    buttonBg: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
  upload: {
    Icon: CloudUpload,
    iconBg: 'bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800/70',
    iconColor: 'text-sky-600 dark:text-sky-400',
    defaultTitleAr: 'تم الرفع والمزامنة بنجاح',
    defaultTitleTr: 'Yükleme ve Senkronizasyon Tamamlandı',
    defaultTitleEn: 'Upload & Sync Completed',
    statusLabelAr: 'السحابة والملفات',
    statusLabelTr: 'Bulut ve Dosyalar',
    statusLabelEn: 'Cloud & Files',
    buttonBg: 'bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900',
  },
  cleanup: {
    Icon: Sparkles,
    iconBg: 'bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    defaultTitleAr: 'تم التنظيف والحذف بنجاح',
    defaultTitleTr: 'Temizleme İşlemi Tamamlandı',
    defaultTitleEn: 'Cleanup Completed',
    statusLabelAr: 'الصيانة والتنظيف',
    statusLabelTr: 'Temizleme',
    statusLabelEn: 'Cleanup',
    buttonBg: 'bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900',
  },
  save: {
    Icon: CheckCircle2,
    iconBg: 'bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    defaultTitleAr: 'تم الحفظ والإنجاز بنجاح',
    defaultTitleTr: 'İşlem Başarıyla Tamamlandı',
    defaultTitleEn: 'Saved Successfully',
    statusLabelAr: 'تم الإنجاز',
    statusLabelTr: 'Tamamlandı',
    statusLabelEn: 'Completed',
    buttonBg: 'bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900',
  },
  success: {
    Icon: CheckCircle2,
    iconBg: 'bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    defaultTitleAr: 'تمت العملية بنجاح',
    defaultTitleTr: 'İşlem Başarıyla Tamamlandı',
    defaultTitleEn: 'Action Completed',
    statusLabelAr: 'تم الإنجاز',
    statusLabelTr: 'Tamamlandı',
    statusLabelEn: 'Completed',
    buttonBg: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
  error: {
    Icon: AlertCircle,
    iconBg: 'bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/70',
    iconColor: 'text-rose-600 dark:text-rose-400',
    defaultTitleAr: 'تعذر إتمام العملية',
    defaultTitleTr: 'İşlem Tamamlanamadı',
    defaultTitleEn: 'Action Failed',
    statusLabelAr: 'تنبيه',
    statusLabelTr: 'Uyarı',
    statusLabelEn: 'Notice',
    buttonBg: 'bg-rose-600 hover:bg-rose-700 text-white',
  },
  info: {
    Icon: Info,
    iconBg: 'bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700',
    iconColor: 'text-slate-700 dark:text-slate-300',
    defaultTitleAr: 'إشعار النظام',
    defaultTitleTr: 'Sistem Bildirimi',
    defaultTitleEn: 'System Notice',
    statusLabelAr: 'معلومة',
    statusLabelTr: 'Bilgi',
    statusLabelEn: 'Info',
    buttonBg: 'bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900',
  },
};

export const ActionCompletionModal: React.FC<ActionCompletionModalProps> = ({
  popup,
  lang,
  onClose,
}) => {
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!popup) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    const focusTimer = window.setTimeout(() => {
      confirmBtnRef.current?.focus();
    }, 60);
    const autoTimer =
      popup.autoDismissMs && popup.autoDismissMs > 0
        ? window.setTimeout(() => {
            onClose();
          }, popup.autoDismissMs)
        : null;
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.clearTimeout(focusTimer);
      if (autoTimer) window.clearTimeout(autoTimer);
    };
  }, [popup, onClose]);

  if (!popup) return null;

  const isAr = lang === 'ar';
  const isTr = lang === 'tr';
  const category: ActionPopupCategory = popup.category || 'success';
  const meta = CATEGORY_META[category] || CATEGORY_META.success;
  const Icon = meta.Icon;

  const resolvedTitle =
    popup.title ||
    (isAr ? meta.defaultTitleAr : isTr ? meta.defaultTitleTr : meta.defaultTitleEn);

  const statusLabel = isAr
    ? meta.statusLabelAr
    : isTr
      ? meta.statusLabelTr
      : meta.statusLabelEn;

  const confirmText =
    popup.confirmLabel || (isAr ? 'حسناً، تم' : isTr ? 'Tamam' : 'OK, Done');

  // Non-blocking centered auto-dismiss popup (clearly visible in the middle of the screen, no click required)
  if (popup.autoDismissMs && popup.autoDismissMs > 0) {
    const isErr = category === 'error';
    const isInfo = category === 'info';
    const iconWrapClass = isErr
      ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
      : isInfo
        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
        : 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400';

    return (
      <div
        className="fixed inset-0 z-[1000080] pointer-events-none flex items-center justify-center p-4"
        dir={isAr ? 'rtl' : 'ltr'}
        role="status"
        aria-live="polite"
      >
        <div
          className="pointer-events-auto relative flex flex-col items-center text-center gap-2 w-full max-w-sm bg-white/98 dark:bg-slate-900/98 backdrop-blur-sm border border-slate-200 dark:border-slate-700 rounded-2xl shadow-[0_20px_50px_-12px_rgba(15,23,42,0.28)] px-6 py-5 text-slate-900 dark:text-slate-100 animate-toast-center"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : isTr ? 'Kapat' : 'Close'}
            className="absolute top-2.5 end-2.5 w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>

          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${iconWrapClass}`}
          >
            <Icon className="w-6 h-6" />
          </div>

          <div className="min-w-0 space-y-0.5">
            <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-snug">
              {resolvedTitle}
            </h4>
            {popup.message && popup.message !== resolvedTitle && (
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                {popup.message}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[1000050] flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-xs transition-opacity duration-150"
      dir={isAr ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="action-completion-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 sm:p-7 text-slate-900 dark:text-slate-100 transition-transform duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={isAr ? 'إغلاق' : isTr ? 'Kapat' : 'Close'}
          className="absolute top-4 end-4 w-10 h-10 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 dark:focus-visible:outline-white"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex flex-col items-center text-center">
          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-4 ${meta.iconBg}`}
          >
            <Icon className={`w-7 h-7 ${meta.iconColor}`} />
          </div>

          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
            {statusLabel}
          </p>

          <h3
            id="action-completion-modal-title"
            className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white leading-snug max-w-[32ch]"
          >
            {resolvedTitle}
          </h3>

          <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-[42ch] break-words">
            {popup.message}
          </p>

          {Array.isArray(popup.details) && popup.details.length > 0 && (
            <div className="mt-5 w-full border-t border-b border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80 text-start">
              {popup.details.map((row, idx) => (
                <div
                  key={`${row.label}-${idx}`}
                  className="py-2.5 flex items-center justify-between gap-4 text-sm"
                >
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">
                    {row.label}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white tabular-nums truncate">
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="mt-6 w-full">
            <button
              ref={confirmBtnRef}
              type="button"
              onClick={onClose}
              className={`w-full min-h-[44px] px-6 py-2.5 rounded-xl text-sm font-bold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 ${meta.buttonBg}`}
            >
              {confirmText}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const GlobalActionPopupHost: React.FC<{ lang: Lang }> = ({ lang }) => {
  const [popup, setPopup] = useState<ActionPopupPayload | null>(null);
  const [confirmReq, setConfirmReq] = useState<ConfirmDialogRequest | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    return subscribeActionPopup((payload) => {
      setPopup({ ...payload, id: payload.id ?? Date.now() });
    });
  }, []);

  useEffect(() => {
    return subscribeConfirmDialog((req) => {
      setConfirmReq((prev) => {
        if (prev) prev.resolve(false);
        return req;
      });
    });
  }, []);

  useEffect(() => {
    if (!confirmReq) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        confirmReq.resolve(false);
        setConfirmReq(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    const t = window.setTimeout(() => cancelBtnRef.current?.focus(), 40);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.clearTimeout(t);
    };
  }, [confirmReq]);

  const isAr = lang === 'ar';
  const isTr = lang === 'tr';

  const handleResolveConfirm = (accepted: boolean) => {
    if (!confirmReq) return;
    const req = confirmReq;
    setConfirmReq(null);
    req.resolve(accepted);
  };

  return (
    <>
      <ActionCompletionModal
        popup={popup}
        lang={lang}
        onClose={() => setPopup(null)}
      />
      {confirmReq && (
        <div
          className="fixed inset-0 z-[1000090] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          dir={isAr ? 'rtl' : 'ltr'}
          role="dialog"
          aria-modal="true"
          aria-labelledby="alaa-confirm-dialog-title"
          onClick={() => handleResolveConfirm(false)}
        >
          <div
            className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl p-6 text-slate-900 dark:text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5 text-start">
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
                  confirmReq.destructive !== false
                    ? 'bg-rose-50 border-rose-200 text-rose-600'
                    : 'bg-amber-50 border-amber-200 text-amber-600'
                }`}
              >
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <h3
                  id="alaa-confirm-dialog-title"
                  className="text-base font-extrabold text-slate-900 dark:text-white leading-snug"
                >
                  {confirmReq.title ||
                    (isAr ? 'تأكيد الإجراء' : isTr ? 'İşlemi Onayla' : 'Confirm Action')}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line break-words">
                  {confirmReq.message}
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                ref={cancelBtnRef}
                type="button"
                onClick={() => handleResolveConfirm(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold transition cursor-pointer"
              >
                {confirmReq.cancelLabel || (isAr ? 'إلغاء' : isTr ? 'Vazgeç' : 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => handleResolveConfirm(true)}
                className={`min-h-[44px] px-5 py-2 rounded-xl text-white text-xs sm:text-sm font-bold transition cursor-pointer ${
                  confirmReq.destructive !== false
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#ea580c] hover:bg-[#c2410c]'
                }`}
              >
                {confirmReq.confirmLabel || (isAr ? 'تأكيد' : isTr ? 'Onayla' : 'Confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default ActionCompletionModal;
