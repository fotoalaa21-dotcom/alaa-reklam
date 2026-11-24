import type { Request } from 'express';

export type PaymentProviderName = 'none' | 'iyzico' | 'paytr' | 'stripe';

export interface PaymentOrderData {
  id: string;
  userId?: string;
  guestSessionId?: string;
  amount: number;
  currency: 'TRY' | 'USD' | 'EUR';
  customerName: string;
  customerEmail?: string;
  customerPhone: string;
  customerAddress?: string;
  customerCity?: string;
  items?: Array<{
    name: string;
    price: number;
    quantity: number;
  }>;
}

export interface PaymentStartContext {
  ip: string;
  userAgent?: string;
  callbackUrl: string;
  returnUrl: string;
  saveCard?: boolean;
  cardToken?: string;
  userRef?: string;
}

export interface CreatePaymentResult {
  type: 'redirect' | 'iframe';
  url?: string;
  token?: string;
  iframeHtml?: string;
  providerRef: string;
  provider: PaymentProviderName;
}

export interface WebhookVerifyResult {
  ok: boolean;
  reason?: string;
  eventId?: string;
  orderId?: string;
  providerRef?: string;
  amount?: number;
  currency?: string;
  status?: 'paid' | 'failed';
  savedCard?: {
    tokenId: string;
    brand: string;
    last4: string;
    expMonth: number;
    expYear: number;
    userId?: string;
  };
}

export interface PaymentStatusResult {
  providerRef: string;
  status: 'pending_payment' | 'paid' | 'failed' | 'refunded';
  amount?: number;
  currency?: string;
}

export interface RefundResult {
  ok: boolean;
  refundRef?: string;
  reason?: string;
}

export interface TokenizedCardInfo {
  id: string;
  provider: PaymentProviderName;
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
  createdAt: string;
}

export interface ConnectionTestResult {
  ok: boolean;
  provider: PaymentProviderName;
  mode: 'sandbox' | 'live';
  messageAr: string;
  messageTr: string;
}

export class PaymentProviderNotConfiguredError extends Error {
  public readonly statusCode = 503;
  public readonly code = 'not_configured';
  public readonly provider: PaymentProviderName;

  constructor(provider: PaymentProviderName, detail?: string) {
    super(detail || `Payment provider '${provider}' is not configured.`);
    this.name = 'PaymentProviderNotConfiguredError';
    this.provider = provider;
  }
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;
  isConfigured(): boolean;
  createPayment(order: PaymentOrderData, ctx: PaymentStartContext): Promise<CreatePaymentResult>;
  verifyWebhook(req: Request): Promise<WebhookVerifyResult>;
  getStatus(providerRef: string): Promise<PaymentStatusResult>;
  refund(providerRef: string, amount: number): Promise<RefundResult>;
  listSavedCards(userRef: string): Promise<TokenizedCardInfo[]>;
  deleteSavedCard(token: string, userRef?: string): Promise<boolean>;
  testConnection(): Promise<ConnectionTestResult>;
}
