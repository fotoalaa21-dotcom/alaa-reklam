import { IyzicoPaymentProvider } from './providers/iyzico';
import { PaytrPaymentProvider } from './providers/paytr';
import { StripePaymentProvider } from './providers/stripe';
import {
  PaymentProvider,
  PaymentProviderName,
  PaymentProviderNotConfiguredError,
} from './types';

export interface ApiVaultPaymentConfig {
  activeProvider?: PaymentProviderName;
  mode?: 'sandbox' | 'live';
  iyzico?: {
    apiKey?: string;
    secretKey?: string;
    baseUrl?: string;
  };
  paytr?: {
    merchantId?: string;
    merchantKey?: string;
    merchantSalt?: string;
  };
  stripe?: {
    secretKey?: string;
    webhookSecret?: string;
    publishableKey?: string;
  };
}

/**
 * Resolves the active PaymentProvider from public config (`paymentPublic.activeProvider`)
 * and server-only vault secrets (`settings/api_vault`).
 * Defaults to `'none'`, throwing `PaymentProviderNotConfiguredError` (HTTP 503) when `'none'` or unconfigured.
 */
export function resolvePaymentProvider(
  providerName: PaymentProviderName = 'none',
  vault: ApiVaultPaymentConfig = {}
): PaymentProvider {
  if (!providerName || providerName === 'none') {
    throw new PaymentProviderNotConfiguredError('none', 'No active card payment provider is enabled (activeProvider = none).');
  }

  const mode = vault.mode || 'sandbox';

  switch (providerName) {
    case 'iyzico':
      return new IyzicoPaymentProvider({
        apiKey: vault.iyzico?.apiKey || process.env.IYZICO_API_KEY,
        secretKey: vault.iyzico?.secretKey || process.env.IYZICO_SECRET_KEY,
        baseUrl: vault.iyzico?.baseUrl || process.env.IYZICO_BASE_URL,
        mode,
      });
    case 'paytr':
      return new PaytrPaymentProvider({
        merchantId: vault.paytr?.merchantId || process.env.PAYTR_MERCHANT_ID,
        merchantKey: vault.paytr?.merchantKey || process.env.PAYTR_MERCHANT_KEY,
        merchantSalt: vault.paytr?.merchantSalt || process.env.PAYTR_MERCHANT_SALT,
        mode,
      });
    case 'stripe':
      return new StripePaymentProvider({
        secretKey: vault.stripe?.secretKey || process.env.STRIPE_SECRET_KEY,
        webhookSecret: vault.stripe?.webhookSecret || process.env.STRIPE_WEBHOOK_SECRET,
        publishableKey: vault.stripe?.publishableKey || process.env.STRIPE_PUBLISHABLE_KEY,
        mode,
      });
    default:
      throw new PaymentProviderNotConfiguredError('none', `Unsupported payment provider: ${String(providerName)}`);
  }
}

export function getPaymentProvider(
  providerName: PaymentProviderName = 'none',
  vault: ApiVaultPaymentConfig = {}
): PaymentProvider | null {
  if (!providerName || providerName === 'none') {
    return null;
  }
  try {
    return resolvePaymentProvider(providerName, vault);
  } catch (_) {
    return null;
  }
}

