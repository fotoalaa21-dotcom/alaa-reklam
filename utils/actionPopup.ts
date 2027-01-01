import { Lang } from '../types';

export type ActionPopupCategory =
  | 'order'
  | 'payment'
  | 'upload'
  | 'save'
  | 'cleanup'
  | 'success'
  | 'error'
  | 'info';

export interface ActionPopupDetail {
  label: string;
  value: string;
}

export interface ActionPopupPayload {
  id?: number;
  category?: ActionPopupCategory;
  title?: string;
  message: string;
  details?: ActionPopupDetail[];
  confirmLabel?: string;
  autoDismissMs?: number;
}

const ACTION_POPUP_EVENT = 'alaa-action-completion-popup';

export function triggerActionPopup(payload: ActionPopupPayload): void {
  if (typeof window === 'undefined' || !payload?.message) return;
  window.dispatchEvent(
    new CustomEvent<ActionPopupPayload>(ACTION_POPUP_EVENT, {
      detail: {
        ...payload,
        id: payload.id ?? Date.now(),
      },
    })
  );
}

export function subscribeActionPopup(
  listener: (payload: ActionPopupPayload) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const customEvent = event as CustomEvent<ActionPopupPayload>;
    if (customEvent.detail && customEvent.detail.message) {
      listener(customEvent.detail);
    }
  };
  window.addEventListener(ACTION_POPUP_EVENT, handler);
  return () => window.removeEventListener(ACTION_POPUP_EVENT, handler);
}

export interface ConfirmDialogOptions {
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

export interface ConfirmDialogRequest extends ConfirmDialogOptions {
  id: number;
  message: string;
  resolve: (confirmed: boolean) => void;
}

const CONFIRM_DIALOG_EVENT = 'alaa-confirm-dialog-request';

export function requestConfirm(
  message: string,
  options?: ConfirmDialogOptions
): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    const request: ConfirmDialogRequest = {
      id: Date.now() + Math.floor(Math.random() * 1000),
      message,
      ...options,
      resolve,
    };
    window.dispatchEvent(new CustomEvent<ConfirmDialogRequest>(CONFIRM_DIALOG_EVENT, { detail: request }));
  });
}

export function subscribeConfirmDialog(
  listener: (request: ConfirmDialogRequest) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const customEvent = event as CustomEvent<ConfirmDialogRequest>;
    if (customEvent.detail && typeof customEvent.detail.resolve === 'function') {
      listener(customEvent.detail);
    }
  };
  window.addEventListener(CONFIRM_DIALOG_EVENT, handler);
  return () => window.removeEventListener(CONFIRM_DIALOG_EVENT, handler);
}

const SIGNUP_SUCCESS_EVENT = 'alaa-signup-success-celebration';
const SIGNUP_PENDING_EVENT = 'alaa-signup-pending-state';

export function triggerSignupSuccessModal(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(SIGNUP_SUCCESS_EVENT));
}

export function subscribeSignupSuccessModal(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => listener();
  window.addEventListener(SIGNUP_SUCCESS_EVENT, handler);
  return () => window.removeEventListener(SIGNUP_SUCCESS_EVENT, handler);
}

export function setSignupPendingState(pending: boolean): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<boolean>(SIGNUP_PENDING_EVENT, { detail: pending }));
}

export function subscribeSignupPendingState(listener: (pending: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    listener(Boolean((event as CustomEvent<boolean>).detail));
  };
  window.addEventListener(SIGNUP_PENDING_EVENT, handler);
  return () => window.removeEventListener(SIGNUP_PENDING_EVENT, handler);
}

/**
 * Strips leading emojis/checkmarks so modal copy stays crisp and readable.
 */
function cleanMessageText(raw: string): string {
  return String(raw || '')
    .replace(/^[\s✅🎉🔔☁️📦🛡️✨📊🧾🚀✓⚠️❌🪄🔄↩️🗑️📋📥⏳ℹ️]+/, '')
    .trim();
}

/**
 * Smart classifier that decides whether a `showToast(msg, type)` call represents
 * a meaningful completed operation that deserves a clear centered completion popup,
 * versus a lightweight micro-interaction (add to cart, favorite, clipboard copy)
 * that should stay a non-blocking corner toast.
 */
export function classifyToastForPopup(
  rawMsg: string,
  type?: string,
  lang: Lang = 'ar'
): ActionPopupPayload | null {
  const msg = String(rawMsg || '').trim();
  if (!msg) return null;

  const lower = msg.toLowerCase();
  const normalizedType = String(type || '').toLowerCase();

  // Do not interrupt lightweight micro-interactions or screens that already display their own detailed modal
  const isMicroToast =
    /أُضيف إلى السلة|تمت الإضافة إلى السلة|إضافة.*السلة|sepete eklendi|added to cart|المفضلة|favori|wishlist|تم النسخ|نُسخ|kopyalandı|copied|تم إزالة.*السلة|sepetten çıkarıldı|اكتملت المزامنة مع drive|google drive tamamlandı|اكتمل الرفع إلى cloudinary|cloudinary.*tamamlandı|تم الإيقاف المؤقت|yükleme.*durduruldu/i.test(
      msg
    );
  if (isMicroToast) return null;

  // Keep transient errors as non-blocking error toast unless explicitly triggered via triggerActionPopup
  if (normalizedType === 'error' || normalizedType === 'warning') {
    return null;
  }

  const cleaned = cleanMessageText(msg);
  const isAr = lang === 'ar';

  // 1. Order completion
  if (
    /تم.*الطلب|طلب جديد|تأكيد الطلب|إنشاء الطلب|إرسال الطلب|sipariş.*oluşturuldu|sipariş.*alındı|sipariş.*onaylandı|yeni sipariş|order.*created|order.*confirmed/i.test(
      msg
    )
  ) {
    return {
      category: 'order',
      title: isAr ? 'تم تأكيد الطلب بنجاح' : 'Sipariş İşlemi Tamamlandı',
      message: cleaned,
    };
  }

  // 2. Payment / Refund / Invoice / Financial operations
  if (
    /الدفع|دفعة|استرجاع|فاتورة|مدفوع|تحويل|سداد|حالة الدفع|ödeme|iade|fatura|tahsilat|refund|payment|paid|invoice/i.test(
      msg
    )
  ) {
    return {
      category: 'payment',
      title: isAr ? 'تمت العملية المالية بنجاح' : 'Ödeme ve Finans İşlemi Tamamlandı',
      message: cleaned,
    };
  }

  // 3. Upload / Sync / Backup / Export / Import
  if (
    /تم الرفع|رفع.*بنجاح|مزامنة|نسخة احتياطية|استعادة|تصدير|استيراد|cloudinary|drive|backup|yedek|dışa aktarıldı|içe aktarıldı|indirildi|excel|csv|sheets/i.test(
      msg
    )
  ) {
    return {
      category: 'upload',
      title: isAr ? 'تم الرفع والمزامنة بنجاح' : 'Yükleme ve Aktarım Tamamlandı',
      message: cleaned,
    };
  }

  // 4. Cleanup / Delete
  if (
    /تنظيف|تم حذف|تم الحذف|تم المسح|مسح.*بنجاح|temizlendi|silindi|purged|deleted/i.test(
      msg
    )
  ) {
    return {
      category: 'cleanup',
      title: isAr ? 'تم التنظيف والحذف بنجاح' : 'Temizleme İşlemi Tamamlandı',
      message: cleaned,
    };
  }

  // 5. General Save / Apply / Fix / Update / Creation / Reply / Explicit success
  const isApplyOrFix =
    /تم تطبيق|تم تصحيح|تم التعديل|تم التحديث|تم استبدال|تم اعتماد|uygulandı|düzeltildi|güncellendi/i.test(
      msg
    );
  if (isApplyOrFix) {
    return {
      category: 'success',
      title: isAr ? 'تم التطبيق والتحديث بنجاح' : 'Uygulama ve Güncelleme Tamamlandı',
      message: cleaned,
    };
  }

  const isCompletionSuccess =
    normalizedType === 'success' ||
    /بنجاح|تم الحفظ|تم إنشاء|تم إرسال|تم تفعيل|تم الرد|تم التسجيل|تم نقل|تم تكرار|تم التراجع|تمت استعادة|✓|✅|başarıyla|kaydedildi|oluşturuldu|gönderildi|tamamlandı|successfully/i.test(
      lower
    );

  if (isCompletionSuccess) {
    return {
      category: 'save',
      title: isAr ? 'تم الإنجاز بنجاح' : 'İşlem Başarıyla Tamamlandı',
      message: cleaned,
    };
  }

  return null;
}
