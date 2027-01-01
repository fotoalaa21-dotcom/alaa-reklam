import { SECRET_KEY_NAMES } from './paymentSecurity';

export interface BackupSanitizationStats {
  redactedFieldsCount: number;
  excludedCollections: string[];
  excludedDocuments: string[];
}

const EXCLUDED_COLLECTION_NAMES = new Set<string>([
  'sso_codes',
  'subsite_sso_codes',
  'admin_login_fingerprints',
  'sessions',
  'user_sessions',
  'auth_tokens',
  'refresh_tokens',
  'password_resets',
  'otp_codes',
  'fcm_tokens',
  'push_tokens',
  'api_keys',
  'secrets',
  'vault',
  'savedcards',
  'paymentmethods',
]);

const EXCLUDED_COLLECTION_REGEX =
  /(^|[_-])(secret|secrets|vault|token|tokens|session|sessions|password|passwords|credential|credentials|apikey|apikeys|private_?key|sso_?code|fingerprint)/i;

const EXCLUDED_DOC_PATHS = new Set<string>([
  'settings/api_vault',
  'settings/admin_security',
  'settings/financial_secrets',
  'settings/secrets',
  'settings/vault',
  'settings/telegram_bot',
  'settings/telegram_secrets',
  'admin_settings/api_vault',
  'admin_settings/secrets',
  'admin_settings/admin_security',
]);

const EXCLUDED_DOC_ID_REGEX =
  /(^|[_-])(api_?vault|admin_?security|financial_?secrets|secrets|vault|private_?keys?|credentials|telegram_?secrets)$/i;

const SECRET_KEY_NAMES_NORMALIZED = new Set<string>(
  Array.from(SECRET_KEY_NAMES).map((k) => k.toLowerCase().replace(/[^a-z0-9]/g, ''))
);

const EXACT_SENSITIVE_NORMALIZED_KEYS = new Set<string>([
  'pin',
  'pwd',
  'otp',
  'jwt',
  'cvv',
  'cvc',
  'pan',
  'salt',
  'cookie',
  'cookies',
  'authorization',
  'credentials',
  'password',
  'passwd',
  'passcode',
  'passhash',
  'passwordhash',
  'hashedpassword',
  'passwordsalt',
  'pincode',
  'securitypin',
  'adminpin',
  'userpin',
  'loginpin',
  'secret',
  'secrets',
  'secretkey',
  'apisecret',
  'clientsecret',
  'webhooksecret',
  'signingsecret',
  'saassecret',
  'saassecretkey',
  'alaasaasapisecret',
  'sharedsecret',
  'jwtsecret',
  'appsecret',
  'consumersecret',
  'apikey',
  'apikeys',
  'syncapikey',
  'alaasyncapikey',
  'syncapikeyhash',
  'apikeyhash',
  'keyhash',
  'keysalt',
  'privatekey',
  'vapidprivatekey',
  'encryptionkey',
  'decryptionkey',
  'masterkey',
  'merchantkey',
  'merchantsalt',
  'carduserkey',
  'customapikeys',
  'serviceaccount',
  'serviceaccountkey',
  'rawkey',
  'plaintextkey',
  'plainkey',
  'accesskey',
  'secretaccesskey',
  'token',
  'tokens',
  'idtoken',
  'accesstoken',
  'refreshtoken',
  'authtoken',
  'sessiontoken',
  'fcmtoken',
  'fcmtokens',
  'pushtoken',
  'pushtokens',
  'bottoken',
  'telegrambottoken',
  'bearertoken',
  'oauthtoken',
  'verificationtoken',
  'resettoken',
  'cardtoken',
  'paymenttoken',
  'csrftoken',
  'devicetoken',
  'devicetokens',
  'messagingtoken',
  'ssocode',
  'authcode',
  'otpcode',
  'verificationcode',
  'resetcode',
  'backupcodes',
  'recoverycodes',
  'securitycode',
  'cardnumber',
  'fingerprint',
  'fingerprinthash',
]);

// Matches compound field names containing obvious secret/token/password markers
// while avoiding false positives like spinWheel, shipping, couponCode, orderCode, productKey.
const SENSITIVE_KEY_PATTERN =
  /(password|passwd|passcode|passhash|secret|privatekey|apikey|syncapikey|keyhash|keysalt|merchantsalt|merchantkey|encryptionkey|decryptionkey|signingkey|serviceaccount|token|ssocode|authcode|otpcode|verificationcode|resetcode|backupcodes|recoverycodes|securitypin|adminpin|pincode|cardtoken|carduserkey|cardnumber|credentials)/i;

// Defense-in-depth value patterns for credentials stored under unexpected keys
const SENSITIVE_VALUE_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/,
  /\bAIza[0-9A-Za-z_-]{20,}\b/,
  /\b(?:sk|rk)_(?:live|test)_[0-9A-Za-z]{16,}\b/,
  /\bwhsec_[0-9A-Za-z]{16,}\b/,
  /\b(?:ghp|gho|ghu|ghs)_[0-9A-Za-z]{20,}\b/,
  /\bgithub_pat_[0-9A-Za-z_]{20,}\b/,
  /\bxox[baprs]-[0-9A-Za-z-]{15,}\b/,
  /\bre_[0-9A-Za-z_]{20,}\b/,
  /^Bearer\s+[A-Za-z0-9._~+/=-]{20,}$/i,
  /^eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}$/,
  /^\d{8,12}:[A-Za-z0-9_-]{30,}$/,
];

export function isExcludedCollection(collectionName: string): boolean {
  const clean = String(collectionName || '').trim().toLowerCase();
  if (!clean) return true;
  if (EXCLUDED_COLLECTION_NAMES.has(clean)) return true;
  return EXCLUDED_COLLECTION_REGEX.test(clean);
}

export function isExcludedDocumentPath(docPath: string): boolean {
  const normalized = String(docPath || '').trim().replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!normalized) return true;
  if (EXCLUDED_DOC_PATHS.has(normalized)) return true;
  const docId = normalized.split('/').pop() || '';
  return EXCLUDED_DOC_ID_REGEX.test(docId);
}

export function isSensitiveFieldKey(key: string): boolean {
  const raw = String(key || '').trim();
  if (!raw) return false;
  const normalized = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!normalized) return false;
  if (SECRET_KEY_NAMES_NORMALIZED.has(normalized)) return true;
  if (EXACT_SENSITIVE_NORMALIZED_KEYS.has(normalized)) return true;
  return SENSITIVE_KEY_PATTERN.test(normalized);
}

export function isSensitiveStringValue(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length < 16) return false;
  return SENSITIVE_VALUE_PATTERNS.some((pattern) => pattern.test(trimmed));
}

/**
 * Recursively serializes Firestore Admin SDK values to portable JSON while
 * omitting passwords, tokens, secret keys, and credential-shaped strings.
 */
export function serializeAndSanitizeValue(
  value: unknown,
  stats?: BackupSanitizationStats,
  depth = 0
): unknown {
  if (depth > 25) return '[MAX_DEPTH_REACHED]';
  if (value === null || value === undefined) return null;

  if (typeof value === 'string') {
    if (isSensitiveStringValue(value)) {
      if (stats) stats.redactedFieldsCount += 1;
      return undefined;
    }
    return value;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }

  if (typeof Buffer !== 'undefined' && Buffer.isBuffer(value)) {
    return { _type: 'Bytes', base64: value.toString('base64') };
  }

  if (value instanceof Uint8Array) {
    const base64 =
      typeof Buffer !== 'undefined'
        ? Buffer.from(value).toString('base64')
        : Array.from(value).join(',');
    return { _type: 'Bytes', base64 };
  }

  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const item of value) {
      const sanitizedItem = serializeAndSanitizeValue(item, stats, depth + 1);
      if (sanitizedItem !== undefined) {
        out.push(sanitizedItem);
      }
    }
    return out;
  }

  if (typeof value === 'object') {
    const obj = value as Record<string, any>;

    // Firestore Timestamp duck-typing
    if (
      typeof obj.toDate === 'function' &&
      typeof obj.seconds === 'number' &&
      typeof obj.nanoseconds === 'number'
    ) {
      try {
        return obj.toDate().toISOString();
      } catch {
        return { _type: 'Timestamp', seconds: obj.seconds, nanoseconds: obj.nanoseconds };
      }
    }

    // Firestore GeoPoint duck-typing
    if (
      typeof obj.latitude === 'number' &&
      typeof obj.longitude === 'number' &&
      Object.keys(obj).length <= 3 &&
      (obj.constructor?.name === 'GeoPoint' ||
        ('_latitude' in obj && '_longitude' in obj))
    ) {
      return {
        _type: 'GeoPoint',
        latitude: obj.latitude,
        longitude: obj.longitude,
      };
    }

    // Firestore DocumentReference duck-typing
    if (
      typeof obj.path === 'string' &&
      typeof obj.id === 'string' &&
      typeof obj.firestore === 'object' &&
      obj.firestore !== null
    ) {
      return {
        _type: 'DocumentReference',
        path: obj.path,
      };
    }

    const sanitizedObj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (v === undefined) continue;
      if (isSensitiveFieldKey(k)) {
        if (stats) stats.redactedFieldsCount += 1;
        continue;
      }
      const nextVal = serializeAndSanitizeValue(v, stats, depth + 1);
      if (nextVal !== undefined) {
        sanitizedObj[k] = nextVal;
      }
    }
    return sanitizedObj;
  }

  return String(value);
}

export function sanitizeBackupDocumentData(
  data: Record<string, unknown> | undefined | null,
  stats?: BackupSanitizationStats
): Record<string, unknown> {
  if (!data || typeof data !== 'object') return {};
  const result = serializeAndSanitizeValue(data, stats, 0);
  if (result && typeof result === 'object' && !Array.isArray(result)) {
    return result as Record<string, unknown>;
  }
  return {};
}
