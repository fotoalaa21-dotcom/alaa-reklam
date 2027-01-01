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

export interface PaytrVaultSecrets {
  merchantId?: string;
  merchantKey?: string;
  merchantSalt?: string;
  mode?: 'sandbox' | 'live';
}

export class PaytrPaymentProvider implements PaymentProvider {
  public readonly name = 'paytr' as const;
  private secrets: PaytrVaultSecrets;

  constructor(secrets: PaytrVaultSecrets = {}) {
    this.secrets = secrets;
  }

  public isConfigured(): boolean {
    return Boolean(
      this.secrets.merchantId &&
      this.secrets.merchantId.trim().length >= 4 &&
      this.secrets.merchantKey &&
      this.secrets.merchantKey.trim().length >= 8 &&
      this.secrets.merchantSalt &&
      this.secrets.merchantSalt.trim().length >= 8
    );
  }

  private assertConfigured(): void {
    if (!this.isConfigured()) {
      throw new PaymentProviderNotConfiguredError('paytr', 'PayTR merchant credentials are not configured in settings/api_vault.');
    }
  }

  public readonly isStubAdapter = true;

  private assertLiveAdapterReady(operation: string): never {
    throw new PaymentProviderNotConfiguredError(
      'paytr',
      `PayTR ${operation} is disabled: real PayTR iFrame token API integration is not yet implemented.`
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
        provider: 'paytr',
        mode: this.secrets.mode || 'sandbox',
        messageAr: 'مفاتيح PayTR (Merchant ID / Key / Salt) غير مضبوطة في الخزنة السرية.',
        messageTr: 'PayTR anahtarları (Merchant ID / Key / Salt) gizli kasada yapılandırılmamış.',
      };
    }

    const mode = this.secrets.mode || 'sandbox';
    return {
      ok: false,
      provider: 'paytr',
      mode,
      messageAr: 'مفاتيح PayTR موجودة، لكن ربط iFrame Token API الفعلي غير مفعّل بعد (وضع الحماية Stub).',
      messageTr: 'PayTR anahtarları mevcut ancak canlı iFrame Token API entegrasyonu henüz etkin değil (Stub modu).',
    };
  }
}
