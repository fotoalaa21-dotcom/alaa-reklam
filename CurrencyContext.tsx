import React, { createContext, useContext, useState, useEffect } from 'react';

export type CurrencyCode = 'TRY' | 'USD' | 'EUR';

export interface ExchangeRates {
  usdToTry: number;
  eurToTry: number;
  isLive: boolean;
  lastUpdated: string;
  isOfflineFallback?: boolean;
}

export interface VisibleCurrencies {
  TRY: boolean;
  USD: boolean;
  EUR: boolean;
}

export interface CurrencySettings {
  isManualOverride: boolean;
  manualUsdToTry: number;
  manualEurToTry: number;
  visibleCurrencies: VisibleCurrencies;
}

interface CurrencyContextType {
  currency: CurrencyCode;
  setCurrency: (c: CurrencyCode) => void;
  rates: ExchangeRates;
  liveRates: ExchangeRates;
  loading: boolean;
  formatPrice: (priceInTRY: number) => string;
  formatPriceVal: (priceInTRY: number) => { amount: number; formatted: string; symbol: string; currency: CurrencyCode };
  usdToTry: number;
  eurToTry: number;
  isLive: boolean;
  refetchRates: () => Promise<void>;
  // Currency Hub controls
  isManualOverride: boolean;
  manualUsdToTry: number;
  manualEurToTry: number;
  visibleCurrencies: VisibleCurrencies;
  updateCurrencySettings: (settings: Partial<CurrencySettings>) => void;
}

const DEFAULT_RATES: ExchangeRates = {
  usdToTry: 34.00,
  eurToTry: 37.00,
  isLive: false,
  lastUpdated: '',
  isOfflineFallback: true,
};

const DEFAULT_SETTINGS: CurrencySettings = {
  isManualOverride: false,
  manualUsdToTry: 34.50,
  manualEurToTry: 37.80,
  visibleCurrencies: {
    TRY: true,
    USD: true,
    EUR: true
  }
};

const CurrencyContext = createContext<CurrencyContextType>({
  currency: 'TRY',
  setCurrency: () => {},
  rates: DEFAULT_RATES,
  liveRates: DEFAULT_RATES,
  loading: false,
  formatPrice: (p) => `${Math.round(p).toLocaleString('en-US')} TL`,
  formatPriceVal: (p) => ({ amount: Math.round(p), formatted: `${Math.round(p).toLocaleString('en-US')} TL`, symbol: 'TL', currency: 'TRY' }),
  usdToTry: 34.00,
  eurToTry: 37.00,
  isLive: false,
  refetchRates: async () => {},
  isManualOverride: false,
  manualUsdToTry: 34.50,
  manualEurToTry: 37.80,
  visibleCurrencies: { TRY: true, USD: true, EUR: true },
  updateCurrencySettings: () => {},
});

export const CurrencyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currency, setCurrencyState] = useState<CurrencyCode>(() => {
    try {
      const saved = localStorage.getItem('alaa_currency');
      if (saved === 'USD' || saved === 'EUR' || saved === 'TRY') return saved;
    } catch (_) {}
    return 'TRY';
  });

  const [settings, setSettings] = useState<CurrencySettings>(() => {
    try {
      const saved = localStorage.getItem('alaa_currency_settings');
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          visibleCurrencies: {
            ...DEFAULT_SETTINGS.visibleCurrencies,
            ...(parsed.visibleCurrencies || {})
          }
        };
      }
    } catch (_) {}
    return DEFAULT_SETTINGS;
  });

  const [liveRates, setLiveRates] = useState<ExchangeRates>(DEFAULT_RATES);
  const [loading, setLoading] = useState(true);

  const setCurrency = (c: CurrencyCode) => {
    // If the currency is hidden by settings, keep TRY
    if (c !== 'TRY' && !settings.visibleCurrencies[c]) {
      c = 'TRY';
    }
    setCurrencyState(c);
    try {
      localStorage.setItem('alaa_currency', c);
    } catch (_) {}
  };

  const updateCurrencySettings = (newSettings: Partial<CurrencySettings>) => {
    setSettings(prev => {
      const updated: CurrencySettings = {
        ...prev,
        ...newSettings,
        visibleCurrencies: {
          ...prev.visibleCurrencies,
          ...(newSettings.visibleCurrencies || {})
        }
      };
      try {
        localStorage.setItem('alaa_currency_settings', JSON.stringify(updated));
      } catch (_) {}
      return updated;
    });
  };

  const fetchRates = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/currency-rates');
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.usdToTry && data.eurToTry) {
          setLiveRates({
            usdToTry: data.usdToTry,
            eurToTry: data.eurToTry,
            isLive: true,
            lastUpdated: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
            isOfflineFallback: false,
          });
          return;
        }
      }

      throw new Error('Could not obtain live exchange rates from backend');
    } catch (err) {
      console.warn('Currency rates API fallback activated:', err);
      setLiveRates({
        usdToTry: 34.20,
        eurToTry: 37.30,
        isLive: false,
        lastUpdated: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
        isOfflineFallback: true,
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRates();
  }, []);

  // Compute effective rates depending on manual override
  const effectiveUsdToTry = settings.isManualOverride 
    ? (settings.manualUsdToTry || 34.50) 
    : (liveRates.usdToTry || 34.00);

  const effectiveEurToTry = settings.isManualOverride 
    ? (settings.manualEurToTry || 37.80) 
    : (liveRates.eurToTry || 37.00);

  const effectiveRates: ExchangeRates = {
    usdToTry: effectiveUsdToTry,
    eurToTry: effectiveEurToTry,
    isLive: settings.isManualOverride ? false : liveRates.isLive,
    lastUpdated: settings.isManualOverride ? 'يدوي (Fixed Override)' : liveRates.lastUpdated,
    isOfflineFallback: liveRates.isOfflineFallback,
  };

  const formatPriceVal = (priceInTRY: number) => {
    const raw = typeof priceInTRY === 'number' && !isNaN(priceInTRY) ? priceInTRY : 0;

    if (currency === 'USD' && settings.visibleCurrencies.USD) {
      const converted = Number((raw / (effectiveUsdToTry || 34.00)).toFixed(2));
      return {
        amount: converted,
        formatted: `${converted.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`,
        symbol: '$',
        currency: 'USD' as CurrencyCode
      };
    }

    if (currency === 'EUR' && settings.visibleCurrencies.EUR) {
      const converted = Number((raw / (effectiveEurToTry || 37.00)).toFixed(2));
      return {
        amount: converted,
        formatted: `${converted.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`,
        symbol: '€',
        currency: 'EUR' as CurrencyCode
      };
    }

    // Default TRY
    const amount = Math.round(raw);
    return {
      amount,
      formatted: `${amount.toLocaleString('en-US')} TL`,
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
        rates: effectiveRates,
        liveRates,
        loading,
        formatPrice,
        formatPriceVal,
        usdToTry: effectiveUsdToTry,
        eurToTry: effectiveEurToTry,
        isLive: effectiveRates.isLive,
        refetchRates: fetchRates,
        isManualOverride: settings.isManualOverride,
        manualUsdToTry: settings.manualUsdToTry,
        manualEurToTry: settings.manualEurToTry,
        visibleCurrencies: settings.visibleCurrencies,
        updateCurrencySettings,
      }}
    >
      {children}
    </CurrencyContext.Provider>
  );
};

export const useCurrency = () => useContext(CurrencyContext);

