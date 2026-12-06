import { BankAccountConfig, PaymentPublicConfig, WesternUnionConfig } from '../types';

/**
 * 24-digit suffixes of known dummy/test IBANs that must NEVER be accepted or displayed in production.
 * Stored as 24-digit suffixes (after 'TR') so zero fake IBAN literals exist in source or build bundles.
 */
export const FORBIDDEN_DUMMY_IBAN_SUFFIXES = new Set<string>([
  '000000000000000000000000',
  '120006200000112345678901',
  '560006400000119876543201',
  '880006200000112345678902',
  '820001000903948219238210',
  '111111111111111111111111',
  '999999999999999999999999',
]);

export const SECRET_KEY_NAMES = new Set<string>([
  'GEMINI_API_KEY',
  'RESEND_API_KEY',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
  'SAAS_SECRET_KEY',
  'SHEETS_WEBHOOK_SECRET',
  'GOOGLE_MAPS_SERVER_KEY',
  'EXCHANGE_RATE_API_KEY',
  'IYZICO_API_KEY',
  'IYZICO_SECRET_KEY',
  'PAYTR_MERCHANT_KEY',
  'PAYTR_MERCHANT_SALT',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_CHAT_ID',
  'apiKey',
  'secretKey',
  'merchantKey',
  'merchantSalt',
  'webhookSecret',
  'privateKey',
  'customApiKeys',
]);

export interface IbanValidationResult {
  valid: boolean;
  normalized: string;
  formatted: string;
  reasonAr?: string;
  reasonTr?: string;
}

/**
 * Formats a normalized 26-char Turkish IBAN into groups of 4 characters:
 * TRxx xxxx xxxx xxxx xxxx xxxx xx
 */
export function formatTurkishIban(iban: string): string {
  const clean = String(iban || '').replace(/\s+/g, '').toUpperCase();
  if (!clean) return '';
  return clean.replace(/(.{4})/g, '$1 ').trim();
}

/**
 * Validates a Turkish IBAN:
 * 1. Must start with TR followed by 24 digits (26 chars total).
 * 2. Must not be a known dummy/placeholder IBAN or repeated-digit sequence.
 * 3. Must pass ISO 7064 Mod-97-10 check.
 */
export function validateTurkishIban(rawIban: string): IbanValidationResult {
  const normalized = String(rawIban || '').replace(/\s+/g, '').toUpperCase();

  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      formatted: '',
      reasonAr: 'يرجى إدخال رقم الآيبان (IBAN).',
      reasonTr: 'Lütfen IBAN numarasını giriniz.',
    };
  }

  if (!/^TR\d{24}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      formatted: formatTurkishIban(normalized),
      reasonAr: 'يجب أن يبدأ الآيبان التركي بـ TR ويتكون من 26 خانة (TR + 24 رقماً).',
      reasonTr: 'Türk IBAN numarası TR ile başlamalı ve toplam 26 karakter (TR + 24 rakam) olmalıdır.',
    };
  }

  const digitsSuffix = normalized.slice(2);
  if (
    FORBIDDEN_DUMMY_IBAN_SUFFIXES.has(digitsSuffix) ||
    /^(\d)\1{23}$/.test(digitsSuffix) ||
    digitsSuffix.endsWith('12345678901') ||
    digitsSuffix.endsWith('9876543201')
  ) {
    return {
      valid: false,
      normalized,
      formatted: formatTurkishIban(normalized),
      reasonAr: 'هذا الرقم تجريبي أو وهمي ولا يُسمح بحفظه. يرجى إدخال رقم آيبان بنكي حقيقي.',
      reasonTr: 'Bu IBAN test/örnek numarasıdır ve kaydedilemez. Lütfen gerçek bir IBAN giriniz.',
    };
  }

  // ISO 7064 Mod-97-10 check:
  // Move first 4 chars to the end, replace letters A=10 .. Z=35, then compute mod 97 === 1
  const rearranged = normalized.slice(4) + normalized.slice(0, 4);
  let numericString = '';
  for (let i = 0; i < rearranged.length; i++) {
    const ch = rearranged[i];
    const code = ch.charCodeAt(0);
    if (code >= 65 && code <= 90) {
      numericString += String(code - 55);
    } else {
      numericString += ch;
    }
  }

  try {
    const remainder = BigInt(numericString) % 97n;
    if (remainder !== 1n) {
      return {
        valid: false,
        normalized,
        formatted: formatTurkishIban(normalized),
        reasonAr: 'رقم الآيبان غير صحيح (فشل التحقق الرياضي ISO 7064 Mod-97). تأكد من الأرقام.',
        reasonTr: 'IBAN numarası geçersiz (ISO 7064 Mod-97 kontrolü başarısız). Rakamları kontrol ediniz.',
      };
    }
  } catch {
    return {
      valid: false,
      normalized,
      formatted: formatTurkishIban(normalized),
      reasonAr: 'تعذر التحقق من صيغة الآيبان.',
      reasonTr: 'IBAN formatı doğrulanamadı.',
    };
  }

  return {
    valid: true,
    normalized,
    formatted: formatTurkishIban(normalized),
  };
}

/**
 * Default single disabled empty bank account (Section 1.2)
 */
export const DEFAULT_EMPTY_BANK_ACCOUNT: BankAccountConfig = {
  id: 'bank_default_1',
  bankName: '',
  accountHolder: '',
  iban: '',
  swiftCode: '',
  branchInfo: '',
  currency: 'TRY',
  enabled: false,
  isActive: false,
  sortOrder: 1,
  notesAr: '',
  notesTr: '',
};

export const DEFAULT_WESTERN_UNION_CONFIG: WesternUnionConfig = {
  enabled: false,
  recipientName: '',
  country: '',
  city: '',
  idNumber: '',
  phone: '',
  notesAr: '',
  notesTr: '',
};

export const DEFAULT_PAYMENT_PUBLIC_CONFIG: PaymentPublicConfig = {
  bankTransfer: {
    enabled: true,
    accounts: [{ ...DEFAULT_EMPTY_BANK_ACCOUNT }],
    instructionsAr: 'يرجى كتابة رقم الطلب في حقل الملاحظات عند التحويل وإرفاق الإيصال.',
    instructionsTr: 'Lütfen havale/EFT açıklama kısmına sipariş numaranızı yazınız ve dekontu yükleyiniz.',
  },
  westernUnion: { ...DEFAULT_WESTERN_UNION_CONFIG },
  cashOnDelivery: {
    enabled: false,
    additionalFee: 50,
  },
  activeProvider: 'none',
  providerReady: false,
  providerMode: 'sandbox',
};

/**
 * Returns only bank accounts that are explicitly enabled, have non-empty bankName & accountHolder,
 * and have a valid Turkish IBAN passing ISO 7064 Mod-97.
 */
export function getEnabledValidBankAccounts(accounts?: BankAccountConfig[] | null): BankAccountConfig[] {
  if (!Array.isArray(accounts)) return [];
  return accounts
    .filter((acc) => {
      if (!acc) return false;
      const isEnabled = acc.enabled !== undefined ? Boolean(acc.enabled) : Boolean(acc.isActive);
      if (!isEnabled) return false;
      if (!String(acc.bankName || '').trim() || !String(acc.accountHolder || '').trim()) return false;
      return validateTurkishIban(acc.iban).valid;
    })
    .map((acc, idx) => {
      const check = validateTurkishIban(acc.iban);
      return {
        ...acc,
        enabled: true,
        isActive: true,
        iban: check.formatted,
        sortOrder: typeof acc.sortOrder === 'number' ? acc.sortOrder : idx + 1,
      };
    })
    .sort((a, b) => (a.sortOrder ?? 1) - (b.sortOrder ?? 1));
}

/**
 * Checks whether Western Union is ready to be displayed to customers (Section 1.6)
 */
export function isWesternUnionReady(wu?: WesternUnionConfig | null): boolean {
  if (!wu || !wu.enabled) return false;
  return Boolean(
    String(wu.recipientName || '').trim() &&
    String(wu.country || '').trim() &&
    String(wu.city || '').trim()
  );
}

/**
 * Explicit allowlist of public keys that are safe even though their field name might match secret patterns
 */
const SAFE_PUBLIC_KEY_PATHS = new Set<string>([
  'vapiVoice.publicKey',
  'systemSettings.vapiVoice.publicKey',
]);

const SECRET_KEY_REGEX = /(secret|salt|merchantkey|apikey|apisecret|webhooksecret|privatekey|token|password|saassecretkey|customapikeys)/i;

/**
 * Recursively scans an object for any forbidden secret keys or values in a public config document.
 * Used by both runtime sanitization verification and automated tests (Section 2.6).
 */
export function assertNoSecretsInPublicConfig(
  docData: unknown,
  currentPath = ''
): { ok: boolean; violations: string[] } {
  const violations: string[] = [];

  function walk(node: unknown, path: string) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((item, index) => walk(item, `${path}[${index}]`));
      return;
    }

    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      const nextPath = path ? `${path}.${key}` : key;
      if (SAFE_PUBLIC_KEY_PATHS.has(nextPath)) {
        continue;
      }

      if (SECRET_KEY_REGEX.test(key)) {
        if (typeof value === 'string' && value.trim() !== '') {
          violations.push(`${nextPath} (non-empty secret string)`);
        } else if (Array.isArray(value) && value.length > 0) {
          violations.push(`${nextPath} (non-empty secret array)`);
        } else {
          violations.push(`${nextPath} (forbidden secret key present in public document)`);
        }
        continue;
      }

      if (value && typeof value === 'object') {
        walk(value, nextPath);
      }
    }
  }

  walk(docData, currentPath);
  return {
    ok: violations.length === 0,
    violations,
  };
}

/**
 * Sanitizes either a SystemSettings object or a full SiteConfig object using an explicit ALLOWLIST
 * before writing to public `site_config`.
 * Guarantees zero API secrets, merchant keys, salts, tokens, or passwords ever enter public Firestore docs (Section 2.1 & 2.3).
 */
export function sanitizePublicSettings(rawInput: any): Record<string, any> {
  if (!rawInput || typeof rawInput !== 'object') {
    return {
      paymentPublic: { ...DEFAULT_PAYMENT_PUBLIC_CONFIG },
    };
  }

  const isFullSiteConfig = Boolean(
    rawInput.hero || rawInput.systemSettings || rawInput.featuredProducts || rawInput.categories
  );
  const rawSettings = isFullSiteConfig ? (rawInput.systemSettings || rawInput) : rawInput;
  const rawPublicPayment = rawInput.paymentPublic || rawSettings.paymentPublic;

  const rawAccounts: any[] = Array.isArray(rawPublicPayment?.bankTransfer?.accounts)
    ? rawPublicPayment.bankTransfer.accounts
    : Array.isArray(rawSettings.paymentGateways?.bankAccounts)
      ? rawSettings.paymentGateways.bankAccounts
      : [{ ...DEFAULT_EMPTY_BANK_ACCOUNT }];

  const sanitizedAccounts: BankAccountConfig[] = rawAccounts.map((acc: any, idx: number) => {
    const ibanStr = String(acc?.iban || '').trim();
    const check = validateTurkishIban(ibanStr);
    const rawEnabled = acc?.enabled !== undefined ? Boolean(acc.enabled) : Boolean(acc?.isActive);
    const enabled =
      rawEnabled &&
      check.valid &&
      Boolean(String(acc?.bankName || '').trim()) &&
      Boolean(String(acc?.accountHolder || '').trim());
    return {
      id: String(acc?.id || `bank_${idx + 1}`),
      bankName: String(acc?.bankName || '').trim(),
      accountHolder: String(acc?.accountHolder || '').trim(),
      iban: check.valid ? check.formatted : ibanStr,
      swiftCode: String(acc?.swiftCode || '').trim(),
      branchInfo: String(acc?.branchInfo || '').trim(),
      currency: (['TRY', 'USD', 'EUR'].includes(acc?.currency) ? acc.currency : 'TRY') as 'TRY' | 'USD' | 'EUR',
      enabled,
      isActive: enabled,
      sortOrder: typeof acc?.sortOrder === 'number' ? acc.sortOrder : idx + 1,
      notesAr: String(acc?.notesAr || '').trim(),
      notesTr: String(acc?.notesTr || '').trim(),
    };
  });

  const rawWu = rawPublicPayment?.westernUnion || rawSettings.paymentGateways?.westernUnion || {};
  const westernUnion: WesternUnionConfig = {
    enabled: Boolean(rawWu.enabled),
    recipientName: String(rawWu.recipientName || '').trim(),
    country: String(rawWu.country || '').trim(),
    city: String(rawWu.city || '').trim(),
    idNumber: String(rawWu.idNumber || '').trim(),
    phone: String(rawWu.phone || '').trim(),
    notesAr: String(rawWu.notesAr || '').trim(),
    notesTr: String(rawWu.notesTr || '').trim(),
  };

  const activeProviderRaw = rawPublicPayment?.activeProvider || rawSettings.paymentGateways?.activeProvider || 'none';
  const activeProvider = (['none', 'iyzico', 'paytr', 'stripe'].includes(activeProviderRaw)
    ? activeProviderRaw
    : 'none') as 'none' | 'iyzico' | 'paytr' | 'stripe';

  const providerModeRaw = rawPublicPayment?.providerMode || rawPublicPayment?.mode || 'sandbox';
  const providerMode = (['sandbox', 'live'].includes(providerModeRaw) ? providerModeRaw : 'sandbox') as 'sandbox' | 'live';

  const paymentPublic: PaymentPublicConfig = {
    bankTransfer: {
      enabled: rawPublicPayment?.bankTransfer?.enabled ?? true,
      accounts: sanitizedAccounts.length > 0 ? sanitizedAccounts : [{ ...DEFAULT_EMPTY_BANK_ACCOUNT }],
      instructionsAr: String(
        rawPublicPayment?.bankTransfer?.instructionsAr ??
          DEFAULT_PAYMENT_PUBLIC_CONFIG.bankTransfer.instructionsAr
      ),
      instructionsTr: String(
        rawPublicPayment?.bankTransfer?.instructionsTr ??
          DEFAULT_PAYMENT_PUBLIC_CONFIG.bankTransfer.instructionsTr
      ),
    },
    westernUnion,
    cashOnDelivery: {
      enabled: Boolean(
        rawPublicPayment?.cashOnDelivery?.enabled ??
          rawSettings.paymentGateways?.cashOnDelivery?.enabled ??
          false
      ),
      additionalFee: Number(
        rawPublicPayment?.cashOnDelivery?.additionalFee ??
          rawSettings.paymentGateways?.cashOnDelivery?.additionalFee ??
          50
      ),
    },
    activeProvider,
    providerReady: activeProvider === 'none' ? false : Boolean(rawPublicPayment?.providerReady),
    providerMode,
    mode: providerMode,
    lastTestedAt: rawPublicPayment?.lastTestedAt || undefined,
  };

  const sanitizedSystemSettings = {
    paymentPublic,
    paymentGateways: {
      bankAccounts: paymentPublic.bankTransfer.accounts,
      westernUnion: paymentPublic.westernUnion,
      cashOnDelivery: paymentPublic.cashOnDelivery,
      iyzico: {
        enabled: activeProvider === 'iyzico' && paymentPublic.providerReady,
        baseUrl: String(rawSettings.paymentGateways?.iyzico?.baseUrl || 'https://sandbox-api.iyzipay.com'),
      },
      stripe: {
        enabled: activeProvider === 'stripe' && paymentPublic.providerReady,
      },
      paytr: {
        enabled: activeProvider === 'paytr' && paymentPublic.providerReady,
        merchantId: String(rawSettings.paymentGateways?.paytr?.merchantId || ''),
      },
    },
    vapiVoice: {
      enabled: Boolean(rawSettings.vapiVoice?.enabled),
      publicKey: String(rawSettings.vapiVoice?.publicKey || ''),
      assistantId: String(rawSettings.vapiVoice?.assistantId || ''),
    },
    analytics: {
      gaMeasurementId: String(rawSettings.analytics?.gaMeasurementId || ''),
      fbPixelId: String(rawSettings.analytics?.fbPixelId || ''),
      tiktokPixelId: String(rawSettings.analytics?.tiktokPixelId || ''),
      snapPixelId: String(rawSettings.analytics?.snapPixelId || ''),
      googleAdsId: String(rawSettings.analytics?.googleAdsId || ''),
      clarityProjectId: String(rawSettings.analytics?.clarityProjectId || ''),
      gtmContainerId: String(rawSettings.analytics?.gtmContainerId || ''),
      googleSiteVerification: String(rawSettings.analytics?.googleSiteVerification || ''),
      enableAutoEvents: Boolean(rawSettings.analytics?.enableAutoEvents ?? true),
    },
    aiConfig: {
      activeModel: String(rawSettings.aiConfig?.activeModel || 'gemini-2.5-flash'),
      systemInstruction: String(rawSettings.aiConfig?.systemInstruction || ''),
      temperature: Number(rawSettings.aiConfig?.temperature ?? 0.7),
      enableImageGeneration: Boolean(rawSettings.aiConfig?.enableImageGeneration ?? true),
      enableVoiceAssistant: Boolean(rawSettings.aiConfig?.enableVoiceAssistant ?? true),
      enableSmartPricing: Boolean(rawSettings.aiConfig?.enableSmartPricing ?? true),
    },
    printerSettings: {
      paperWidthMm: Number(rawSettings.printerSettings?.paperWidthMm ?? 80),
      autoPrintOnApprove: Boolean(rawSettings.printerSettings?.autoPrintOnApprove ?? false),
      showQrOnReceipt: Boolean(rawSettings.printerSettings?.showQrOnReceipt ?? true),
      receiptFooterText: String(rawSettings.printerSettings?.receiptFooterText || ''),
    },
    googleSheets: {
      enabled: Boolean(rawSettings.googleSheets?.enabled),
      sheetId: String(rawSettings.googleSheets?.sheetId || ''),
      webhookUrl: String(rawSettings.googleSheets?.webhookUrl || ''),
      autoSyncOrders: Boolean(rawSettings.googleSheets?.autoSyncOrders),
      autoSyncProducts: Boolean(rawSettings.googleSheets?.autoSyncProducts),
    },
    enableSpinWheel: Boolean(rawSettings.enableSpinWheel),
    enableAbandonedCart: Boolean(rawSettings.enableAbandonedCart ?? true),
    enableLiveTracking: Boolean(rawSettings.enableLiveTracking ?? true),
  };

  if (!isFullSiteConfig) {
    return sanitizedSystemSettings;
  }

  // Explicit allowlist of public SiteConfig fields
  const allowedSiteConfigKeys = [
    'hero',
    'stats',
    'process',
    'testimonials',
    'featuredProducts',
    'categories',
    'contact',
    'companyProfile',
    'about',
    'faq',
    'seo',
    'socialLinks',
    'footer',
    'banners',
    'curatedBundles',
    'updatedAt',
  ];

  const cleanSiteConfig: Record<string, any> = {};
  for (const key of allowedSiteConfigKeys) {
    if (rawInput[key] !== undefined) {
      cleanSiteConfig[key] = rawInput[key];
    }
  }

  cleanSiteConfig.paymentPublic = paymentPublic;
  cleanSiteConfig.systemSettings = sanitizedSystemSettings;
  return cleanSiteConfig;
}
