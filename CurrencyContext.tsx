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
  formatPrice: (p) => `TL ${Math.round(p).toLocaleString()}`,
  formatPriceVal: (p) => ({ amount: Math.round(p), formatted: `TL ${Math.round(p).toLocaleString()}`, symbol: 'TL', currency: 'TRY' }),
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
      const res = await fetch('https://v6.exchangerate-api.com/v6/a1568ffb47639ff70b99eea9/latest/TRY');
      if (!res.ok) throw new Error('Failed to fetch exchange rates');
      const data = await res.json();
      
      if (data.result === 'success' && data.conversion_rates) {
        const usdRate = data.conversion_rates.USD;
        const eurRate = data.conversion_rates.EUR;

        // conversion_rates.USD = 1 TRY in USD, so 1 USD = 1 / conversion_rates.USD
        const usdToTry = usdRate ? Number((1 / usdRate).toFixed(2)) : 33.00;
        const eurToTry = eurRate ? Number((1 / eurRate).toFixed(2)) : 36.00;

        setRates({
          usdToTry,
          eurToTry,
          isLive: true,
          lastUpdated: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          isOfflineFallback: false,
        });
      } else {
        throw new Error('API returned non-success result');
      }
    } catch (err) {
      console.warn('Exchange Rate API unavailable, using fallback rates (1 USD = 33 TRY, 1 EUR = 36 TRY):', err);
      setRates({
        usdToTry: 33.00,
        eurToTry: 36.00,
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
      formatted: `TL ${amount.toLocaleString()}`,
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
