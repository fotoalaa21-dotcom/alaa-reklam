import React, { createContext, useContext, useState, useEffect } from 'react';

export type CurrencyCode = 'TRY' | 'USD' | 'EUR';

export interface ExchangeRates {
  usdToTry: number;
  eurToTry: number;
  isLive: boolean;
  lastUpdated: string;
  isOfflineFallback?: boolean;
}

interface CurrencyContextType {
  currency: CurrencyCode;
  setCurrency: (c: CurrencyCode) => void;
  rates: ExchangeRates;
  loading: boolean;
  formatPrice: (priceInTRY: number) => string;
  formatPriceVal: (priceInTRY: number) => { amount: number; formatted: string; symbol: string; currency: CurrencyCode };
  usdToTry: number;
  eurToTry: number;
  isLive: boolean;
  refetchRates: () => Promise<void>;
}

const DEFAULT_RATES: ExchangeRates = {
  usdToTry: 33.00,
  eurToTry: 36.00,
  isLive: false,
  lastUpdated: '',
  isOfflineFallback: true,
};

const CurrencyContext = createContext<CurrencyContextType>({
  currency: 'TRY',
  setCurrency: () => {},
  rates: DEFAULT_RATES,
  loading: false,
  formatPrice: (p) => `${Math.round(p).toLocaleString('tr-TR')} TL`,
  formatPriceVal: (p) => ({ amount: Math.round(p), formatted: `${Math.round(p).toLocaleString('tr-TR')} TL`, symbol: 'TL', currency: 'TRY' }),
  usdToTry: 33.00,
  eurToTry: 36.00,
  isLive: false,
  refetchRates: async () => {},
});

export const CurrencyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currency, setCurrencyState] = useState<CurrencyCode>(() => {
    try {
      const saved = localStorage.getItem('alaa_currency');
      if (saved === 'USD' || saved === 'EUR' || saved === 'TRY') return saved;
    } catch (_) {}
    return 'TRY';
  });

  const [rates, setRates] = useState<ExchangeRates>(DEFAULT_RATES);
  const [loading, setLoading] = useState(true);

  const setCurrency = (c: CurrencyCode) => {
    setCurrencyState(c);
    try {
      localStorage.setItem('alaa_currency', c);
    } catch (_) {}
  };

  const fetchRates = async () => {
    setLoading(true);
    try {
      // 1. First attempt: Safe backend proxy endpoint
      const res = await fetch('/api/currency-rates');
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.usdToTry && data.eurToTry) {
          setRates({
            usdToTry: data.usdToTry,
            eurToTry: data.eurToTry,
            isLive: true,
            lastUpdated: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            isOfflineFallback: false,
          });
          return;
        }
      }

      // 2. Direct open public endpoint fallback (free, public, no key required)
      const openRes = await fetch('https://open.er-api.com/v6/latest/TRY');
      if (openRes.ok) {
        const openData = await openRes.json();
        if (openData && openData.rates) {
          const usdRate = openData.rates.USD;
          const eurRate = openData.rates.EUR;
          const usdToTry = usdRate ? Number((1 / usdRate).toFixed(2)) : 34.20;
          const eurToTry = eurRate ? Number((1 / eurRate).toFixed(2)) : 37.10;

          setRates({
            usdToTry,
            eurToTry,
            isLive: true,
            lastUpdated: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            isOfflineFallback: false,
          });
          return;
        }
      }

      throw new Error('Could not obtain live exchange rates');
    } catch (err) {
      console.warn('Currency rates API fallback activated:', err);
      setRates({
        usdToTry: 34.00,
        eurToTry: 37.00,
        isLive: false,
        lastUpdated: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        isOfflineFallback: true,
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRates();
  }, []);

  const formatPriceVal = (priceInTRY: number) => {
    const raw = typeof priceInTRY === 'number' && !isNaN(priceInTRY) ? priceInTRY : 0;

    if (currency === 'USD') {
      const converted = Number((raw / (rates.usdToTry || 33.00)).toFixed(2));
      return {
        amount: converted,
        formatted: `$ ${converted.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        symbol: '$',
        currency: 'USD' as CurrencyCode
      };
    }

    if (currency === 'EUR') {
      const converted = Number((raw / (rates.eurToTry || 36.00)).toFixed(2));
      return {
        amount: converted,
        formatted: `€ ${converted.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        symbol: '€',
        currency: 'EUR' as CurrencyCode
      };
    }

    // Default TRY
    const amount = Math.round(raw);
    return {
      amount,
      formatted: `${amount.toLocaleString('tr-TR')} TL`,
      symbol: 'TL',
      currency: 'TRY' as CurrencyCode
    };
  };

  const formatPrice = (priceInTRY: number) => {
    return formatPriceVal(priceInTRY).formatted;
  };

  return (
    <CurrencyContext.Provider
      value={{
        currency,
        setCurrency,
        rates,
        loading,
        formatPrice,
        formatPriceVal,
        usdToTry: rates.usdToTry,
        eurToTry: rates.eurToTry,
        isLive: rates.isLive,
        refetchRates: fetchRates
      }}
    >
      {children}
    </CurrencyContext.Provider>
  );
};

export const useCurrency = () => useContext(CurrencyContext);
