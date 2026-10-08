import { Lang } from '../types';

/**
 * Sanitizes technical error messages (FirebaseError, TypeError, 500 Internal Server Error, stack traces)
 * into friendly localized messages for end users, while ensuring raw errors are logged to console/server.
 */
export function sanitizeErrorMessage(error: any, lang: Lang = 'ar'): string {
  // 1. Always log raw technical details for developers/server logs
  console.error('🚨 [Technical Error Logged]:', error);

  const defaultMsgAr = 'حدث خطأ مؤقت. يرجى المحاولة مرة أخرى.';
  const defaultMsgTr = 'Geçici bir hata oluştu. Lütfen tekrar deneyin.';
  const defaultMsgEn = 'A temporary error occurred. Please try again.';

  const getDefaultMsg = () => {
    if (lang === 'tr') return defaultMsgTr;
    if (lang === 'en') return defaultMsgEn;
    return defaultMsgAr;
  };

  if (!error) return getDefaultMsg();

  const rawMessage = typeof error === 'string' 
    ? error 
    : (error.message || error.error || error.reason || String(error));

  const lower = rawMessage.toLowerCase();

  // 2. Technical signatures that MUST be hidden from end-users
  const isTechnicalError = 
    lower.includes('firebaseerror') ||
    lower.includes('typeerror') ||
    lower.includes('referenceerror') ||
    lower.includes('syntaxerror') ||
    lower.includes('rangeerror') ||
    lower.includes('500 internal server error') ||
    lower.includes('500') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('econnrefused') ||
    lower.includes('object object') ||
    lower.includes('uncaught') ||
    lower.includes('stack trace') ||
    lower.includes('auth/internal-error') ||
    lower.includes('firestore/permission-denied') ||
    lower.includes('chunkloaderror') ||
    lower.includes('vite') ||
    lower.includes('unexpected token');

  if (isTechnicalError) {
    return getDefaultMsg();
  }

  // 3. User validation error mapping (if Arabic/Turkish/English validation messages are already user-friendly)
  if (lower.includes('auth/user-not-found') || lower.includes('auth/wrong-password') || lower.includes('auth/invalid-credential')) {
    if (lang === 'tr') return 'E-posta veya şifre hatalı.';
    if (lang === 'en') return 'Invalid email or password.';
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }

  if (lower.includes('auth/email-already-in-use')) {
    if (lang === 'tr') return 'Bu e-posta adresi zaten kullanımda.';
    if (lang === 'en') return 'This email address is already in use.';
    return 'البريد الإلكتروني مستخدم بالفعل.';
  }

  if (lower.includes('auth/too-many-requests')) {
    if (lang === 'tr') return 'Çok fazla başarısız deneme. Lütfen biraz bekleyip tekrar deneyin.';
    if (lang === 'en') return 'Too many attempts. Please try again later.';
    return 'محاولات كثيرة خاطئة. يرجى الانتظار قليلاً والمحاولة مجدداً.';
  }

  // If the message is clean natural text, return it trimmed, otherwise default
  if (rawMessage.length > 0 && rawMessage.length < 200 && !rawMessage.includes('at ') && !rawMessage.includes('http')) {
    return rawMessage;
  }

  return getDefaultMsg();
}
