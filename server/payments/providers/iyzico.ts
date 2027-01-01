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

export interface IyzicoVaultSecrets {
  apiKey?: string;
  secretKey?: string;
  baseUrl?: string;
  mode?: 'sandbox' | 'live';
}

export class IyzicoPaymentProvider implements PaymentProvider {
  public readonly name = 'iyzico' as const;
  private secrets: IyzicoVaultSecrets;

  constructor(secrets: IyzicoVaultSecrets = {}) {
    this.secrets = secrets;
  }

  public isConfigured(): boolean {
    return Boolean(
      this.secrets.apiKey &&
      this.secrets.apiKey.trim().length >= 8 &&
      this.secrets.secretKey &&
      this.secrets.secretKey.trim().length >= 8
    );
  }

  private assertConfigured(): void {
    if (!this.isConfigured()) {
      throw new PaymentProviderNotConfiguredError('iyzico', 'iyzico API keys are not configured in settings/api_vault.');
    }
  }

  public readonly isStubAdapter = true;

  private assertLiveAdapterReady(operation: string): never {
    throw new PaymentProviderNotConfiguredError(
      'iyzico',
      `iyzico ${operation} is disabled: real iyzipay HTTP API and official signature verification are not yet implemented.`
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
        provider: 'iyzico',
        mode: this.secrets.mode || 'sandbox',
        messageAr: 'مفاتيح iyzico غير مضبوطة في الخزنة السرية (api_vault).',
        messageTr: 'iyzico API anahtarları gizli kasada (api_vault) yapılandırılmamış.',
      };
    }

    const baseUrl = this.secrets.baseUrl || 'https://sandbox-api.iyzipay.com';
    const isSandbox = baseUrl.includes('sandbox') || this.secrets.mode !== 'live';
    return {
      ok: false,
      provider: 'iyzico',
      mode: isSandbox ? 'sandbox' : 'live',
      messageAr: 'مفاتيح iyzico موجودة، لكن ربط API الفعلي وتوقيع الويبهوك الرسمي غير مفعّل بعد (وضع الحماية Stub).',
      messageTr: 'iyzico anahtarları mevcut ancak canlı API entegrasyonu ve resmi webhook doğrulaması henüz etkin değil (Stub modu).',
    };
  }
}
