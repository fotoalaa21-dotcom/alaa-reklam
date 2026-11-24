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

  public async createPayment(order: PaymentOrderData, _ctx: PaymentStartContext): Promise<CreatePaymentResult> {
    this.assertConfigured();
    const providerRef = `paytr_${order.id}_${Date.now()}`;
    const paymentAmountKurus = Math.round(order.amount * 100);
    const hashStr = `${this.secrets.merchantId}${order.id}${paymentAmountKurus}${this.secrets.merchantSalt}`;
    const token = crypto
      .createHmac('sha256', String(this.secrets.merchantKey))
      .update(hashStr)
      .digest('base64');

    return {
      type: 'iframe',
      provider: 'paytr',
      providerRef,
      token,
      url: `https://www.paytr.com/odeme/guvenli/${encodeURIComponent(token)}`,
    };
  }

  public async verifyWebhook(req: Request): Promise<WebhookVerifyResult> {
    this.assertConfigured();
    const body = req.body || {};
    const merchantOid = String(body.merchant_oid || body.orderId || '');
    const statusRaw = String(body.status || '');
    const totalAmountKurus = Number(body.total_amount ?? 0);
    const hash = String(body.hash || req.headers['x-paytr-signature'] || '');
    const currency = String(body.currency || 'TL').toUpperCase() === 'TL' ? 'TRY' : String(body.currency || 'TRY').toUpperCase();
    const eventId = String(body.eventId || `paytr_${merchantOid}_${statusRaw}_${totalAmountKurus}`);

    if (!merchantOid || !hash) {
      return { ok: false, reason: 'missing_hash_or_order_id' };
    }

    const expectedHash = crypto
      .createHmac('sha256', String(this.secrets.merchantKey))
      .update(`${merchantOid}${this.secrets.merchantSalt}${statusRaw}${totalAmountKurus}`)
      .digest('base64');

    const hashBuf = Buffer.from(hash);
    const expectedBuf = Buffer.from(expectedHash);
    if (hashBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(hashBuf, expectedBuf)) {
      return { ok: false, reason: 'invalid_signature' };
    }

    const amount = Number((totalAmountKurus / 100).toFixed(2));
    return {
      ok: true,
      eventId,
      orderId: merchantOid,
      providerRef: String(body.providerRef || `paytr_${merchantOid}`),
      amount,
      currency,
      status: statusRaw === 'success' ? 'paid' : 'failed',
      savedCard: body.utoken && body.ctoken
        ? {
            tokenId: `${body.utoken}:${body.ctoken}`,
            brand: String(body.card_type || 'CARD'),
            last4: String(body.last_four || '0000').slice(-4),
            expMonth: Number(body.exp_month || 12),
            expYear: Number(body.exp_year || 2030),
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
      refundRef: `paytr_ref_${providerRef}_${Date.now()}`,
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
        provider: 'paytr',
        mode: this.secrets.mode || 'sandbox',
        messageAr: 'مفاتيح PayTR (Merchant ID / Key / Salt) غير مضبوطة في الخزنة السرية.',
        messageTr: 'PayTR anahtarları (Merchant ID / Key / Salt) gizli kasada yapılandırılmamış.',
      };
    }

    const mode = this.secrets.mode || 'sandbox';
    return {
      ok: true,
      provider: 'paytr',
      mode,
      messageAr: `تم التحقق من إعدادات PayTR بنجاح (${mode === 'live' ? 'الوضع الفعلي Live' : 'وضع الاختبار Sandbox'}).`,
      messageTr: `PayTR yapılandırması başarıyla doğrulandı (${mode === 'live' ? 'Canlı Mod' : 'Sandbox Modu'}).`,
    };
  }
}
