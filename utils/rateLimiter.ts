import { logSystemErrorToFirestore } from '../firebaseService';
import { Lang } from '../types';

export interface RateLimitConfig {
  actionName: string;
  maxAttempts: number;
  windowMs: number; // Duration of window in milliseconds
  lockoutMs?: number; // Lockout duration if limit exceeded
  errorMessageAr?: string;
  errorMessageTr?: string;
}

export interface RateLimitStatus {
  allowed: boolean;
  remainingAttempts: number;
  totalAttempts: number;
  retryAfterSeconds: number;
  errorMessage: string;
}

interface StoredAttemptRecord {
  attempts: number[];
  lockoutUntil?: number;
}

const STORAGE_PREFIX = 'alaa_ratelimit_';

/**
 * Checks and records a rate limit attempt using localStorage with sliding time window.
 */
export function checkRateLimit(
  key: string,
  config: RateLimitConfig,
  lang: Lang = 'ar'
): RateLimitStatus {
  const storageKey = `${STORAGE_PREFIX}${config.actionName}_${key.toLowerCase().trim()}`;
  const now = Date.now();
  const lockoutMs = config.lockoutMs || config.windowMs;

  let record: StoredAttemptRecord = { attempts: [] };
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      record = JSON.parse(raw);
    }
  } catch (_) {
    record = { attempts: [] };
  }

  // 1. Check if currently under active lockout
  if (record.lockoutUntil && record.lockoutUntil > now) {
    const remainingSeconds = Math.ceil((record.lockoutUntil - now) / 1000);
    const msg = lang === 'ar'
      ? (config.errorMessageAr || `تم تجاوز الحد المسموح من المحاولات. يرجى الانتظار ${remainingSeconds} ثانية للمحاولة مجدداً.`)
      : (config.errorMessageTr || `Çok fazla deneme yapıldı. Lütfen ${remainingSeconds} saniye sonra tekrar deneyin.`);
    
    return {
      allowed: false,
      remainingAttempts: 0,
      totalAttempts: record.attempts.length,
      retryAfterSeconds: remainingSeconds,
      errorMessage: msg
    };
  }

  // 2. Filter out attempts outside the sliding window
  const windowStart = now - config.windowMs;
  const recentAttempts = (record.attempts || []).filter(ts => ts > windowStart);

  // 3. Check if max attempts reached
  if (recentAttempts.length >= config.maxAttempts) {
    const lockoutUntil = now + lockoutMs;
    record.attempts = recentAttempts;
    record.lockoutUntil = lockoutUntil;

    try {
      localStorage.setItem(storageKey, JSON.stringify(record));
    } catch (_) {}

    const remainingSeconds = Math.ceil(lockoutMs / 1000);
    const msg = lang === 'ar'
      ? (config.errorMessageAr || `تم حظر المحاولات مؤقتاً لأسباب أمنية. يرجى الانتظار ${remainingSeconds} ثانية.`)
      : (config.errorMessageTr || `Güvenlik nedeniyle işlemler geçici olarak durduruldu. Lütfen ${remainingSeconds} saniye bekleyin.`);

    // Auto-log suspicious brute-force activity to Firestore system_logs
    try {
      logSystemErrorToFirestore({
        type: 'critical_error',
        message: `🛡️ [Security Rate Limit Exceeded] Action: ${config.actionName}, Target: ${key}, Total Attempts: ${recentAttempts.length + 1}`,
        friendlyMessage: msg,
        metadata: {
          action: config.actionName,
          targetKey: key,
          maxAllowed: config.maxAttempts,
          lockoutDurationSec: remainingSeconds
        }
      });
    } catch (_) {}

    return {
      allowed: false,
      remainingAttempts: 0,
      totalAttempts: recentAttempts.length,
      retryAfterSeconds: remainingSeconds,
      errorMessage: msg
    };
  }

  // 4. Record new attempt
  recentAttempts.push(now);
  record.attempts = recentAttempts;
  delete record.lockoutUntil;

  try {
    localStorage.setItem(storageKey, JSON.stringify(record));
  } catch (_) {}

  const remaining = Math.max(0, config.maxAttempts - recentAttempts.length);
  return {
    allowed: true,
    remainingAttempts: remaining,
    totalAttempts: recentAttempts.length,
    retryAfterSeconds: 0,
    errorMessage: ''
  };
}

/**
 * Resets rate limit for a key upon successful action (e.g., successful login)
 */
export function resetRateLimit(key: string, actionName: string): void {
  try {
    const storageKey = `${STORAGE_PREFIX}${actionName}_${key.toLowerCase().trim()}`;
    localStorage.removeItem(storageKey);
  } catch (_) {}
}

/**
 * Pre-configured rate limiters for core sensitive actions:
 */

// 1. Login Brute-Force Rate Limiter (Max 5 failed attempts per 5 minutes)
export const LOGIN_RATE_LIMIT_CONFIG: RateLimitConfig = {
  actionName: 'auth_login',
  maxAttempts: 5,
  windowMs: 5 * 60 * 1000, // 5 minutes
  lockoutMs: 5 * 60 * 1000,
  errorMessageAr: 'تم تجاوز عدد محاولات الدخول المسموح بها (5 محاولات). تم قفل تسجيل الدخول مؤقتاً لمدة 5 دقائق لحماية حسابك.',
  errorMessageTr: 'İzin verilen giriş denemesi aşıldı (5 deneme). Hesabınızın güvenliği için giriş 5 dakika kilitlendi.'
};

// 2. Spin Wheel Anti-Spam Rate Limiter (Max 10 spins per 5 minutes, min 3s gap)
export const SPIN_WHEEL_RATE_LIMIT_CONFIG: RateLimitConfig = {
  actionName: 'spin_wheel_action',
  maxAttempts: 10,
  windowMs: 5 * 60 * 1000,
  lockoutMs: 2 * 60 * 1000,
  errorMessageAr: 'يرجى التمهل! تم قفل عجلة الحظ مؤقتاً لتفادي التكرار السريع.',
  errorMessageTr: 'Lütfen bekleyin! Çarkıfelek aşırı istek nedeniyle geçici olarak durduruldu.'
};

// 3. Contact Form & Quote Request Rate Limiter (Max 3 submissions per 10 minutes)
export const CONTACT_RATE_LIMIT_CONFIG: RateLimitConfig = {
  actionName: 'contact_form_submit',
  maxAttempts: 3,
  windowMs: 10 * 60 * 1000,
  lockoutMs: 10 * 60 * 1000,
  errorMessageAr: 'لقد قمت بإرسال عدة رسائل مؤخراً. يرجى الانتظار بضع دقائق قبل إرسال رسالة جديدة لتفادي الرسائل المزعجة.',
  errorMessageTr: 'Yakın zamanda birden fazla mesaj gönderdiniz. Spam engellemek için lütfen birkaç dakika bekleyin.'
};
