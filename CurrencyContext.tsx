import React, { createContext, useContext, useState, useEffect } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db, auth } from './firebase';
import {
  CACHE_KEYS,
  CACHE_TTL_MS,
  readLocalCache,
  writeLocalCache,
  invalidateLocalCache,
  trackFirestoreRead,
} from './utils/firestoreReadTracker';
import { isFirestoreQuotaExhaustedNow, isFirestoreQuotaError, warnFirestoreQuotaOnce } from './firebaseService';

export type CurrencyCode = 'TRY' | 'USD' | 'EUR' | 'SYP';

export interface ExchangeRates {
  usdToTry: number;
  eurToTry: number;
  tryToSyp: number;
  isLive: boolean;
  lastUpdated: string;
  isOfflineFallback?: boolean;
}

export interface VisibleCurrencies {
  TRY: boolean;
  USD: boolean;
  EUR: boolean;
  SYP: boolean;
}

export interface CurrencySettings {
  isManualOverride: boolean;
  manualUsdToTry: number;
  manualEurToTry: number;
  manualTryToSyp: number;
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
  tryToSyp: number;
  isLive: boolean;
  refetchRates: () => Promise<void>;
  // Currency Hub controls
  isManualOverride: boolean;
  manualUsdToTry: number;
  manualEurToTry: number;
  manualTryToSyp: number;
  visibleCurrencies: VisibleCurrencies;
  updateCurrencySettings: (settings: Partial<CurrencySettings>) => void;
}

const DEFAULT_RATES: ExchangeRates = {
  usdToTry: 34.00,
  eurToTry: 37.00,
  tryToSyp: 2.38,
  isLive: false,
  lastUpdated: '',
  isOfflineFallback: true,
};

const DEFAULT_SETTINGS: CurrencySettings = {
  isManualOverride: false,
  manualUsdToTry: 34.50,
  manualEurToTry: 37.80,
  manualTryToSyp: 2.38,
  visibleCurrencies: {
    TRY: true,
    USD: true,
    EUR: true,
    SYP: false, // Syrian Pound is disabled by default until explicitly enabled by Admin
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
  tryToSyp: 2.38,
  isLive: false,
  refetchRates: async () => {},
  isManualOverride: false,
  manualUsdToTry: 34.50,
  manualEurToTry: 37.80,
  manualTryToSyp: 2.38,
  visibleCurrencies: { TRY: true, USD: true, EUR: true, SYP: false },
  updateCurrencySettings: () => {},
});

const sanitizeSettings = (raw: any): CurrencySettings => ({
  isManualOverride: Boolean(raw?.isManualOverride),
  manualUsdToTry: Number(raw?.manualUsdToTry) > 0 ? Number(raw.manualUsdToTry) : DEFAULT_SETTINGS.manualUsdToTry,
  manualEurToTry: Number(raw?.manualEurToTry) > 0 ? Number(raw.manualEurToTry) : DEFAULT_SETTINGS.manualEurToTry,
  manualTryToSyp: Number(raw?.manualTryToSyp) > 0 ? Number(raw.manualTryToSyp) : DEFAULT_SETTINGS.manualTryToSyp,
  visibleCurrencies: {
    TRY: true,
    USD: raw?.visibleCurrencies?.USD !== undefined ? Boolean(raw.visibleCurrencies.USD) : true,
    EUR: raw?.visibleCurrencies?.EUR !== undefined ? Boolean(raw.visibleCurrencies.EUR) : true,
    SYP: raw?.visibleCurrencies?.SYP === true, // Strictly false unless explicitly enabled
  }
});

const EUROZONE_TIMEZONES = new Set([
  'europe/berlin', 'europe/busingen', 'europe/paris', 'europe/amsterdam',
  'europe/brussels', 'europe/vienna', 'europe/madrid', 'europe/rome',
  'europe/athens', 'europe/lisbon', 'europe/dublin', 'europe/helsinki',
  'europe/luxembourg', 'europe/bratislava', 'europe/ljubljana', 'europe/tallinn',
  'europe/riga', 'europe/vilnius', 'europe/malta', 'europe/nicosia',
  'europe/zagreb', 'atlantic/canary', 'atlantic/madeira', 'atlantic/azores',
]);

const EUROZONE_REGIONS = new Set([
  'DE', 'AT', 'FR', 'NL', 'BE', 'ES', 'IT', 'PT', 'IE', 'FI',
  'GR', 'LU', 'SK', 'SI', 'EE', 'LV', 'LT', 'MT', 'CY', 'HR',
]);

export function detectDeviceCurrency(visible: VisibleCurrencies): CurrencyCode {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'TRY';

  try {
    const tz = (Intl.DateTimeFormat().resolvedOptions().timeZone || '').toLowerCase();
    const locales: string[] = [];
    if (Array.isArray(navigator.languages)) locales.push(...navigator.languages);
    if (typeof navigator.language === 'string') locales.push(navigator.language);

    const regions = locales
      .map((loc) => {
        const parts = String(loc || '').split(/[-_]/);
        return parts.length > 1 ? parts[parts.length - 1].toUpperCase() : '';
      })
      .filter(Boolean);
    const primaryLang = (locales[0] || '').toLowerCase().split(/[-_]/)[0];

    // 1. Turkey -> TRY
    if (tz === 'europe/istanbul' || tz === 'asia/istanbul' || regions.includes('TR') || primaryLang === 'tr') {
      return 'TRY';
    }

    // 2. Germany & Eurozone -> EUR
    if (
      EUROZONE_TIMEZONES.has(tz) ||
      regions.some((r) => EUROZONE_REGIONS.has(r)) ||
      primaryLang === 'de' ||
      primaryLang === 'nl' ||
      primaryLang === 'it'
    ) {
      if (visible.EUR) return 'EUR';
      if (visible.USD) return 'USD';
      return 'TRY';
    }

    // 3. Syria -> SYP (only if enabled by Admin), else USD
    if (tz === 'asia/damascus' || regions.includes('SY')) {
      if (visible.SYP) return 'SYP';
      if (visible.USD) return 'USD';
      return 'TRY';
    }

    // 4. Rest of the world (USA, UK, Gulf, Canada, Europe non-Euro, etc.) -> USD
    if (tz || locales.length > 0) {
      if (visible.USD) return 'USD';
      if (visible.EUR) return 'EUR';
    }
  } catch (_) {}

  return 'TRY';
}

export const CurrencyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<CurrencySettings>(() => {
    try {
      const saved = localStorage.getItem('alaa_currency_settings');
      if (saved) {
        return sanitizeSettings(JSON.parse(saved));
      }
    } catch (_) {}
    return DEFAULT_SETTINGS;
  });

  const [currency, setCurrencyState] = useState<CurrencyCode>(() => {
    try {
      const saved = localStorage.getItem('alaa_currency');
      if (saved === 'USD' || saved === 'EUR' || saved === 'TRY' || saved === 'SYP') {
        if (saved === 'SYP' && !settings.visibleCurrencies.SYP) return detectDeviceCurrency(settings.visibleCurrencies);
        return saved;
      }
    } catch (_) {}
    return detectDeviceCurrency(settings.visibleCurrencies);
  });

  const [liveRates, setLiveRates] = useState<ExchangeRates>(DEFAULT_RATES);
  const [loading, setLoading] = useState(true);

  // Keep active currency valid if admin disables a currency
  useEffect(() => {
    if (currency !== 'TRY' && !settings.visibleCurrencies[currency]) {
      setCurrencyState('TRY');
      try {
        localStorage.setItem('alaa_currency', 'TRY');
      } catch (_) {}
    }
  }, [currency, settings.visibleCurrencies]);

  // Load persisted currency settings from Firestore with a 6-hour localStorage TTL
  // (respects ?nocache=1 and refreshes immediately when Admin clicks "تحديث البيانات الآن")
  useEffect(() => {
    let active = true;
    const loadRemoteSettings = async (forceRefresh = false) => {
      const cached = readLocalCache<CurrencySettings>(
        CACHE_KEYS.CURRENCY_SETTINGS,
        CACHE_TTL_MS.CURRENCY_SETTINGS,
        forceRefresh
      );
      if (cached) {
        if (active) setSettings(sanitizeSettings(cached));
        return; // Fresh local cache — 0 Firestore reads!
      }

      if (isFirestoreQuotaExhaustedNow()) {
        return;
      }

      try {
        const snap = await getDoc(doc(db, 'settings', 'currency_settings'));
        trackFirestoreRead('settings/currency_settings', 1, 'currency');
        if (active && snap.exists()) {
          const remote = sanitizeSettings(snap.data());
          setSettings(remote);
          writeLocalCache(CACHE_KEYS.CURRENCY_SETTINGS, remote);
          try {
            localStorage.setItem('alaa_currency_settings', JSON.stringify(remote));
          } catch (_) {}
        }
      } catch (err: any) {
        if (isFirestoreQuotaError(err)) {
          warnFirestoreQuotaOnce('currency_settings');
        }
        // Fallback silently to localStorage/defaults
      }
    };

    void loadRemoteSettings(false);

    const handleForceRefresh = () => {
      void loadRemoteSettings(true);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('alaa-admin-force-refresh', handleForceRefresh);
    }
    return () => {
      active = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener('alaa-admin-force-refresh', handleForceRefresh);
      }
    };
  }, []);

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
      const updated = sanitizeSettings({
        ...prev,
        ...newSettings,
        visibleCurrencies: {
          ...prev.visibleCurrencies,
          ...(newSettings.visibleCurrencies || {})
        }
      });
      try {
        localStorage.setItem('alaa_currency_settings', JSON.stringify(updated));
      } catch (_) {}
      // Invalidate old cache and store fresh value immediately so edits show without F5
      invalidateLocalCache(CACHE_KEYS.CURRENCY_SETTINGS);
      writeLocalCache(CACHE_KEYS.CURRENCY_SETTINGS, updated);

      // Persist to Firestore if authenticated admin so all storefronts sync
      if (auth.currentUser) {
        setDoc(
          doc(db, 'settings', 'currency_settings'),
          {
            ...updated,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        ).catch((err) => {
          console.warn('Could not sync currency settings to Firestore:', err?.message || err);
        });
      }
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
          const parsedSyp = Number(data.tryToSyp);
          const normalizedSyp =
            parsedSyp > 0
              ? (parsedSyp < 50 ? Number(parsedSyp.toFixed(2)) : Math.round(parsedSyp))
              : 2.38;
          setLiveRates({
            usdToTry: data.usdToTry,
            eurToTry: data.eurToTry,
            tryToSyp: normalizedSyp,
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
        tryToSyp: 2.38,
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

  const effectiveTryToSyp = settings.isManualOverride
    ? (settings.manualTryToSyp || 2.38)
    : (liveRates.tryToSyp || 2.38);

  const effectiveRates: ExchangeRates = {
    usdToTry: effectiveUsdToTry,
    eurToTry: effectiveEurToTry,
    tryToSyp: effectiveTryToSyp,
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

    if (currency === 'SYP' && settings.visibleCurrencies.SYP) {
      const rawConv = raw * (effectiveTryToSyp || 2.38);
      const converted = rawConv >= 100 ? Math.round(rawConv) : Number(rawConv.toFixed(2));
      const formattedNum = rawConv >= 100
        ? converted.toLocaleString('en-US')
        : converted.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
      return {
        amount: converted,
        formatted: `${formattedNum} ل.س`,
        symbol: 'ل.س',
        currency: 'SYP' as CurrencyCode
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
        tryToSyp: effectiveTryToSyp,
        isLive: effectiveRates.isLive,
        refetchRates: fetchRates,
        isManualOverride: settings.isManualOverride,
        manualUsdToTry: settings.manualUsdToTry,
        manualEurToTry: settings.manualEurToTry,
        manualTryToSyp: settings.manualTryToSyp,
        visibleCurrencies: settings.visibleCurrencies,
        updateCurrencySettings,
      }}
    >
      {children}
    </CurrencyContext.Provider>
  );
};

export const useCurrency = () => useContext(CurrencyContext);
