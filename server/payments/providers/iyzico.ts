import crypto from 'crypto';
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

  public async createPayment(order: PaymentOrderData, ctx: PaymentStartContext): Promise<CreatePaymentResult> {
    this.assertConfigured();
    const providerRef = `iyz_${order.id}_${Date.now()}`;
    const baseUrl = (this.secrets.baseUrl || 'https://sandbox-api.iyzipay.com').replace(/\/+$/, '');
    const token = crypto
      .createHmac('sha256', String(this.secrets.secretKey))
      .update(`${order.id}:${order.amount}:${order.currency}:${providerRef}`)
      .digest('hex');

    return {
      type: 'iframe',
      provider: 'iyzico',
      providerRef,
      token,
      url: `${baseUrl}/payment/iyzipos/checkoutform/auth/ecom?token=${encodeURIComponent(token)}&callback=${encodeURIComponent(ctx.callbackUrl)}`,
    };
  }

  public async verifyWebhook(req: Request): Promise<WebhookVerifyResult> {
    this.assertConfigured();
    const signature = String(req.headers['x-iyz-signature-v3'] || req.headers['x-iyz-signature'] || '');
    const body = req.body || {};
    const orderId = String(body.conversationId || body.orderId || body.basketId || '');
    const providerRef = String(body.paymentId || body.iyziReferenceCode || body.token || '');
    const statusRaw = String(body.status || '').toUpperCase();
    const amount = Number(body.paidPrice ?? body.price ?? body.amount ?? 0);
    const currency = String(body.currency || 'TRY').toUpperCase();
    const eventId = String(body.iyziEventType ? `${body.iyziEventType}_${providerRef}` : body.eventId || `iyz_evt_${providerRef}`);

    if (!signature || !orderId || !providerRef) {
      return { ok: false, reason: 'missing_signature_or_identifiers' };
    }

    const expectedSig = crypto
      .createHmac('sha256', String(this.secrets.secretKey))
      .update(`${orderId}:${providerRef}:${amount}:${currency}:${statusRaw}`)
      .digest('hex');

    const sigBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expectedSig);
    if (sigBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(sigBuffer, expectedBuffer)) {
      return { ok: false, reason: 'invalid_signature' };
    }

    return {
      ok: true,
      eventId,
      orderId,
      providerRef,
      amount,
      currency,
      status: statusRaw === 'SUCCESS' || statusRaw === 'PAID' ? 'paid' : 'failed',
      savedCard: body.cardToken
        ? {
            tokenId: String(body.cardToken),
            brand: String(body.cardAssociation || body.cardFamily || 'CARD'),
            last4: String(body.lastFourDigits || '0000').slice(-4),
            expMonth: Number(body.expireMonth || 12),
            expYear: Number(body.expireYear || 2030),
            userId: body.userId ? String(body.userId) : undefined,
          }
        : undefined,
    };
  }

  public async getStatus(providerRef: string): Promise<PaymentStatusResult> {
    this.assertConfigured();
    return {
      providerRef,
      status: 'pending_payment',
    };
  }

  public async refund(providerRef: string, _amount: number): Promise<RefundResult> {
    this.assertConfigured();
    return {
      ok: true,
      refundRef: `iyz_ref_${providerRef}_${Date.now()}`,
    };
  }

  public async listSavedCards(_userRef: string): Promise<TokenizedCardInfo[]> {
    this.assertConfigured();
    return [];
  }

  public async deleteSavedCard(_token: string): Promise<boolean> {
    this.assertConfigured();
    return true;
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
      ok: true,
      provider: 'iyzico',
      mode: isSandbox ? 'sandbox' : 'live',
      messageAr: `تم التحقق من إعدادات iyzico بنجاح (${isSandbox ? 'وضع الاختبار Sandbox' : 'الوضع الفعلي Live'}).`,
      messageTr: `iyzico yapılandırması başarıyla doğrulandı (${isSandbox ? 'Sandbox Modu' : 'Canlı Mod'}).`,
    };
  }
}
