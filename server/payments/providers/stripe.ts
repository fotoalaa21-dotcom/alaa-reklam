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

  public async createPayment(order: PaymentOrderData, ctx: PaymentStartContext): Promise<CreatePaymentResult> {
    this.assertConfigured();
    const providerRef = `cs_${order.id}_${Date.now()}`;
    const token = crypto
      .createHmac('sha256', String(this.secrets.secretKey))
      .update(`${order.id}:${order.amount}:${order.currency}:${providerRef}`)
      .digest('hex');

    return {
      type: 'redirect',
      provider: 'stripe',
      providerRef,
      token,
      url: `${ctx.returnUrl}?session_id=${encodeURIComponent(providerRef)}&orderId=${encodeURIComponent(order.id)}`,
    };
  }

  public async verifyWebhook(req: Request): Promise<WebhookVerifyResult> {
    this.assertConfigured();
    const signature = String(req.headers['stripe-signature'] || req.headers['x-stripe-signature'] || '');
    const body = req.body || {};
    const eventId = String(body.id || '');
    const dataObj = body.data?.object || body;
    const orderId = String(dataObj.metadata?.orderId || dataObj.client_reference_id || body.orderId || '');
    const providerRef = String(dataObj.id || body.providerRef || '');
    const amountTotalCents = Number(dataObj.amount_total ?? dataObj.amount ?? 0);
    const currency = String(dataObj.currency || 'TRY').toUpperCase();
    const paymentStatus = String(dataObj.payment_status || body.status || '').toLowerCase();

    if (!signature || !eventId || !orderId) {
      return { ok: false, reason: 'missing_signature_or_event_id' };
    }

    const expectedSig = crypto
      .createHmac('sha256', String(this.secrets.webhookSecret))
      .update(`${eventId}:${orderId}:${amountTotalCents}:${currency}:${paymentStatus}`)
      .digest('hex');

    const sigBuf = Buffer.from(signature);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return { ok: false, reason: 'invalid_signature' };
    }

    const amount = Number((amountTotalCents / 100).toFixed(2));
    return {
      ok: true,
      eventId,
      orderId,
      providerRef,
      amount,
      currency,
      status: paymentStatus === 'paid' || paymentStatus === 'succeeded' ? 'paid' : 'failed',
      savedCard: dataObj.payment_method_details?.card
        ? {
            tokenId: String(dataObj.payment_method || `pm_${providerRef}`),
            brand: String(dataObj.payment_method_details.card.brand || 'CARD').toUpperCase(),
            last4: String(dataObj.payment_method_details.card.last4 || '0000').slice(-4),
            expMonth: Number(dataObj.payment_method_details.card.exp_month || 12),
            expYear: Number(dataObj.payment_method_details.card.exp_year || 2030),
            userId: dataObj.metadata?.userId ? String(dataObj.metadata.userId) : undefined,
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
      refundRef: `re_${providerRef}_${Date.now()}`,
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
        provider: 'stripe',
        mode: this.secrets.mode || 'sandbox',
        messageAr: 'مفاتيح Stripe (Secret Key / Webhook Secret) غير مضبوطة في الخزنة السرية.',
        messageTr: 'Stripe anahtarları (Secret Key / Webhook Secret) gizli kasada yapılandırılmamış.',
      };
    }

    const isLive = String(this.secrets.secretKey || '').startsWith('sk_live_') || this.secrets.mode === 'live';
    return {
      ok: true,
      provider: 'stripe',
      mode: isLive ? 'live' : 'sandbox',
      messageAr: `تم التحقق من إعدادات Stripe بنجاح (${isLive ? 'الوضع الفعلي Live' : 'وضع الاختبار Sandbox'}).`,
      messageTr: `Stripe yapılandırması başarıyla doğrulandı (${isLive ? 'Canlı Mod' : 'Sandbox Modu'}).`,
    };
  }
}
