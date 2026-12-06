export const LRM = '';

export const formatTRY = (n: number | string): string =>
  `${Number(n || 0).toLocaleString('en-US')} TL`;

export const formatPrice = (n: number | string, currency = 'TL'): string => {
  const c = currency === 'TRY' ? 'TL' : (currency === 'USD' ? '$' : (currency === 'EUR' ? '€' : (currency === 'SYP' ? 'ل.س' : currency)));
  return `${Number(n || 0).toLocaleString('en-US')} ${c}`;
};

export const fmtTL = (n: number | string): string =>
  `${Number(n || 0).toLocaleString('en-US')} TL`;

export const fmtUSD = (n: number | string): string =>
  `${Number(n || 0).toLocaleString('en-US')} $`;

export const fmtEUR = (n: number | string): string =>
  `${Number(n || 0).toLocaleString('en-US')} €`;

export const fmtSYP = (n: number | string): string =>
  `${Math.round(Number(n || 0)).toLocaleString('en-US')} ل.س`;
