/**
 * Escapes HTML special characters to prevent Stored and Reflected XSS
 * in print windows, receipts, and dynamic HTML templates.
 */
export function escapeHtml(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

const TRUSTED_PAYMENT_HOSTS = [
  'iyzipay.com',
  'paytr.com',
  'stripe.com',
];

export function isTrustedPaymentUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return TRUSTED_PAYMENT_HOSTS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
  } catch {
    return false;
  }
}

/**
 * Extracts a safe HTTPS iframe URL from provider embedHtml if it points to a trusted payment gateway.
 */
export function extractSafePaymentIframeUrl(rawHtml: string): string | null {
  if (!rawHtml || typeof rawHtml !== 'string') return null;
  const iframeMatch = rawHtml.match(/<iframe[^>]+src=["']([^"']+)["']/i);
  if (iframeMatch && iframeMatch[1] && isTrustedPaymentUrl(iframeMatch[1])) {
    return iframeMatch[1].trim();
  }
  return null;
}
