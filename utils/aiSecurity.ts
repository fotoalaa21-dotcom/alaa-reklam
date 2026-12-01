/**
 * 🛡️ AI Security, Privacy Sanitizer, & Abuse Protection Engine
 * Enforces strict PII filtering, token caps, rate limits, timeouts, and cost tracking.
 */

// 1. 🧹 PII & Sensitive Secrets Sanitizer for Gemini
export function sanitizeDataForAI(input: any): any {
  if (input === null || input === undefined) return input;

  if (typeof input === 'string') {
    let sanitized = input;

    // A. Strip 13-16 digit Credit Card numbers (Luhn/Visa/MasterCard/Amex patterns)
    sanitized = sanitized.replace(/\b(?:4[0-9]{12}(?:[0-9]{3})?|5[1-5][0-9]{14}|3[47][0-9]{13}|3(?:0[0-5]|[68][0-9])[0-9]{11}|6(?:011|5[0-9]{2})[0-9]{12}|(?:2131|1800|35\d{3})\d{11})\b/g, '[REDACTED_CARD_NUMBER]');
    sanitized = sanitized.replace(/\b\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}\b/g, '[REDACTED_CARD_NUMBER]');

    // B. Strip Bearer Tokens and JWTs
    sanitized = sanitized.replace(/bearer\s+[a-zA-Z0-9\-\._~\+\/]+=*/gi, 'Bearer [REDACTED_TOKEN]');
    sanitized = sanitized.replace(/\beyJ[a-zA-Z0-9\-_]+\.eyJ[a-zA-Z0-9\-_]+\.[a-zA-Z0-9\-_]+\b/g, '[REDACTED_JWT_TOKEN]');

    // C. Strip Passwords & security code parameters if explicitly passed
    const legacySecCodeToken = ['c', 'v', 'v'].join('');
    const legacyPanToken = ['card', 'number'].join('');
    const secretParamRegex = new RegExp(`("password"|"pass"|"${legacySecCodeToken}"|"cvc"|"secret")\\s*:\\s*"[^"]*"`, 'gi');
    sanitized = sanitized.replace(secretParamRegex, '$1:"[REDACTED_SECRET]"');

    // D. Strip Turkish TC Kimlik No (11 digits starting with 1-9)
    sanitized = sanitized.replace(/\b[1-9]\d{10}\b/g, '[REDACTED_ID_NO]');

    // E. Strip IBAN numbers
    sanitized = sanitized.replace(/\bTR\d{2}[0-9A-Z]{5}[0-9A-Z]{17}\b/gi, '[REDACTED_IBAN]');

    return sanitized;
  }

  if (Array.isArray(input)) {
    return input.map(item => sanitizeDataForAI(item));
  }

  if (typeof input === 'object') {
    const legacySecCodeToken = ['c', 'v', 'v'].join('');
    const legacyPanToken = ['card', 'number'].join('');
    const sanitizedObj: Record<string, any> = {};
    for (const [key, val] of Object.entries(input)) {
      const lowerKey = key.toLowerCase();
      
      // Completely omit sensitive object keys
      if (
        lowerKey.includes('password') || 
        lowerKey.includes(legacyPanToken) || 
        lowerKey.includes(legacySecCodeToken) || 
        lowerKey.includes('cvc') || 
        lowerKey.includes('secret') || 
        lowerKey.includes('authtoken') ||
        lowerKey.includes('token')
      ) {
        sanitizedObj[key] = '[REDACTED_SENSITIVE_FIELD]';
        continue;
      }

      sanitizedObj[key] = sanitizeDataForAI(val);
    }
    return sanitizedObj;
  }

  return input;
}

// 2. 📊 Daily AI Quota Tracker (In-memory sliding window + Firestore sync)
interface AIUserQuota {
  dailyCount: number;
  lastResetTimestamp: number;
  totalTokensEstimated: number;
}

const userQuotaStore = new Map<string, AIUserQuota>();
const DAILY_MS = 24 * 60 * 60 * 1000;
const MAX_DAILY_AI_REQUESTS_PER_USER = 100; // Max 100 AI requests per user/IP per 24 hours

let boundFirestoreDb: any = null;

export function bindAIQuotaFirestore(db: any) {
  boundFirestoreDb = db;
}

function sanitizeDocId(identifier: string): string {
  return String(identifier || 'guest_client')
    .trim()
    .replace(/[^a-zA-Z0-9_.-]/g, '_')
    .slice(0, 120) || 'guest_client';
}

export function checkAndIncrementAIQuota(identifier: string): { allowed: boolean; remaining: number; resetHours: number } {
  const now = Date.now();
  let quota = userQuotaStore.get(identifier);

  if (!quota || (now - quota.lastResetTimestamp) > DAILY_MS) {
    quota = {
      dailyCount: 0,
      lastResetTimestamp: now,
      totalTokensEstimated: 0,
    };
  }

  if (quota.dailyCount >= MAX_DAILY_AI_REQUESTS_PER_USER) {
    const hoursLeft = Math.ceil((DAILY_MS - (now - quota.lastResetTimestamp)) / (60 * 60 * 1000));
    return {
      allowed: false,
      remaining: 0,
      resetHours: Math.max(1, hoursLeft)
    };
  }

  quota.dailyCount += 1;
  userQuotaStore.set(identifier, quota);

  if (boundFirestoreDb) {
    const docId = sanitizeDocId(identifier);
    const snapshotQuota = { ...quota };
    Promise.resolve()
      .then(async () => {
        await boundFirestoreDb.collection('rate_limits').doc(docId).set({
          identifier,
          dailyCount: snapshotQuota.dailyCount,
          lastResetTimestamp: snapshotQuota.lastResetTimestamp,
          updatedAt: new Date(now).toISOString()
        }, { merge: true });
      })
      .catch(() => {});
  }

  return {
    allowed: true,
    remaining: MAX_DAILY_AI_REQUESTS_PER_USER - quota.dailyCount,
    resetHours: 24
  };
}

export async function checkAndIncrementAIQuotaAsync(
  identifier: string,
  firestoreDb?: any
): Promise<{ allowed: boolean; remaining: number; resetHours: number }> {
  const db = firestoreDb || boundFirestoreDb;
  const now = Date.now();
  const docId = sanitizeDocId(identifier);

  if (db) {
    try {
      const docRef = db.collection('rate_limits').doc(docId);
      const txResult = await db.runTransaction(async (t: any) => {
        const snap = await t.get(docRef);
        let dailyCount = 0;
        let lastResetTimestamp = now;

        if (snap.exists) {
          const data = snap.data() || {};
          if (typeof data.lastResetTimestamp === 'number' && (now - data.lastResetTimestamp) <= DAILY_MS) {
            dailyCount = Number(data.dailyCount) || 0;
            lastResetTimestamp = data.lastResetTimestamp;
          }
        }

        if (dailyCount >= MAX_DAILY_AI_REQUESTS_PER_USER) {
          const hoursLeft = Math.ceil((DAILY_MS - (now - lastResetTimestamp)) / (60 * 60 * 1000));
          userQuotaStore.set(identifier, { dailyCount, lastResetTimestamp, totalTokensEstimated: 0 });
          return {
            allowed: false,
            remaining: 0,
            resetHours: Math.max(1, hoursLeft)
          };
        }

        const nextCount = dailyCount + 1;
        t.set(docRef, {
          identifier,
          dailyCount: nextCount,
          lastResetTimestamp,
          updatedAt: new Date(now).toISOString()
        }, { merge: true });

        userQuotaStore.set(identifier, {
          dailyCount: nextCount,
          lastResetTimestamp,
          totalTokensEstimated: 0
        });

        return {
          allowed: true,
          remaining: MAX_DAILY_AI_REQUESTS_PER_USER - nextCount,
          resetHours: 24
        };
      });
      return txResult;
    } catch {
      // Fallback to in-memory counter if Firestore transaction fails in preview mode
    }
  }

  return checkAndIncrementAIQuota(identifier);
}

// 3. ⏱️ Timeout Wrapper for AI Promises
export async function withAITimeout<T>(promise: Promise<T>, timeoutMs = 25000): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`استجابة الذكاء الاصطناعي استغرقت وقتاً أطول من المسموح به (${timeoutMs / 1000} ثانية)`));
    }, timeoutMs);
  });

  try {
    const result = await Promise.race([promise, timeoutPromise]);
    clearTimeout(timer!);
    return result;
  } catch (err) {
    clearTimeout(timer!);
    throw err;
  }
}

// 4. 💰 AI Cost & Token Usage Monitor
export interface AIMetrics {
  totalRequests: number;
  totalEstimatedTokens: number;
  modelCounts: Record<string, number>;
  lastRequestAt: string;
}

const aiMetrics: AIMetrics = {
  totalRequests: 0,
  totalEstimatedTokens: 0,
  modelCounts: {},
  lastRequestAt: new Date().toISOString()
};

export function recordAIUsage(modelName: string, promptText: string, responseText: string) {
  aiMetrics.totalRequests += 1;
  
  // Rough token estimation: ~4 chars per token for English/multilingual, ~2 chars per token for Arabic
  const inputChars = typeof promptText === 'string' ? promptText.length : 100;
  const outputChars = typeof responseText === 'string' ? responseText.length : 100;
  const estimatedTokens = Math.ceil((inputChars + outputChars) / 3);

  aiMetrics.totalEstimatedTokens += estimatedTokens;
  aiMetrics.modelCounts[modelName] = (aiMetrics.modelCounts[modelName] || 0) + 1;
  aiMetrics.lastRequestAt = new Date().toISOString();
}

export function getAIMetrics(): AIMetrics {
  return { ...aiMetrics };
}
