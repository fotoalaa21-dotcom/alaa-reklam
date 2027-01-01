import type { Request } from 'express';
import {
  ConnectionTestResult,
  CreatePaymentResult,
  PaymentOrderData,
  PaymentProvider,
  PaymentProviderNotConfiguredError,
  PaymentStartContext,
  PaymentStatusResult,
  RefundResult,
  TokenizedCardInfo,
  WebhookVerifyResult,
} from '../types';

export interface StripeVaultSecrets {
  secretKey?: string;
  webhookSecret?: string;
  publishableKey?: string;
  mode?: 'sandbox' | 'live';
}

export class StripePaymentProvider implements PaymentProvider {
  public readonly name = 'stripe' as const;
  private secrets: StripeVaultSecrets;

  constructor(secrets: StripeVaultSecrets = {}) {
    this.secrets = secrets;
  }

  public isConfigured(): boolean {
    return Boolean(
      this.secrets.secretKey &&
      this.secrets.secretKey.trim().length >= 8 &&
      this.secrets.webhookSecret &&
      this.secrets.webhookSecret.trim().length >= 8
    );
  }

  private assertConfigured(): void {
    if (!this.isConfigured()) {
      throw new PaymentProviderNotConfiguredError('stripe', 'Stripe secret/webhook keys are not configured in settings/api_vault.');
    }
  }

  public readonly isStubAdapter = true;

  private assertLiveAdapterReady(operation: string): never {
    throw new PaymentProviderNotConfiguredError(
      'stripe',
      `Stripe ${operation} is disabled: real Stripe API and official rawBody Stripe-Signature verification are not yet implemented.`
    );
  }

  public async createPayment(_order: PaymentOrderData, _ctx: PaymentStartContext): Promise<CreatePaymentResult> {
    this.assertConfigured();
    this.assertLiveAdapterReady('createPayment');
  }

  public async verifyWebhook(_req: Request): Promise<WebhookVerifyResult> {
    this.assertConfigured();
    return { ok: false, reason: 'provider_api_not_implemented' };
  }

  public async getStatus(_providerRef: string): Promise<PaymentStatusResult> {
    this.assertConfigured();
    this.assertLiveAdapterReady('getStatus');
  }

  public async refund(_providerRef: string, _amount: number): Promise<RefundResult> {
    this.assertConfigured();
    return {
      ok: false,
      reason: 'provider_api_not_implemented',
    };
  }

  public async listSavedCards(_userRef: string): Promise<TokenizedCardInfo[]> {
    this.assertConfigured();
    return [];
  }

  public async deleteSavedCard(_token: string): Promise<boolean> {
    this.assertConfigured();
    return false;
  }

  public async testConnection(): Promise<ConnectionTestResult> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        provider: 'stripe',
        mode: this.secrets.mode || 'sandbox',
        messageAr: 'مفاتيح Stripe (Secret Key / Webhook Secret) غير مضبوطة في الخزنة السرية.',
        messageTr: 'Stripe anahtarları (Secret Key / Webhook Secret) gizli kasada yapılandırılmamış.',
      };
    }

    const isLive = String(this.secrets.secretKey || '').startsWith('sk_live_') || this.secrets.mode === 'live';
    return {
      ok: false,
      provider: 'stripe',
      mode: isLive ? 'live' : 'sandbox',
      messageAr: 'مفاتيح Stripe موجودة، لكن ربط API الفعلي والتحقق الرسمي بـ rawBody غير مفعّل بعد (وضع الحماية Stub).',
      messageTr: 'Stripe anahtarları mevcut ancak canlı API entegrasyonu ve resmi rawBody webhook doğrulaması henüz etkin değil (Stub modu).',
    };
  }
}
