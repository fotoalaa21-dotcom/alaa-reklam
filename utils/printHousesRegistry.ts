export type MatchingMethodology = 'paper_print' | 'turkish_sku_usd_try';

export type CostColumnKey =
  | 'costPriceTRY'
  | 'costPriceUSD'
  | 'supplierTurmatsanCostTRY'
  | 'supplierSentezCostTRY'
  | 'supplierToramanCostTRY'
  | 'supplierVinilturkCostTRY'
  | 'supplierVinilturkCostUSD'
  | 'supplierTeknobaskiCostTRY'
  | 'supplierTeknobaskiCostUSD'
  | 'supplierPrestijCostTRY'
  | 'supplierPrestijCostUSD'
  | 'supplierRifCostTRY'
  | 'supplierRifCostUSD';

export interface CostColumnOption {
  key: CostColumnKey;
  labelAr: string;
  labelTr: string;
  currency: 'TRY' | 'USD';
  shortCode: string;
}

export interface PrintHouseConfig {
  id: string;
  name: string;
  costColumnKey: CostColumnKey;
  usdColumnKey?: CostColumnKey;
  websiteUrl?: string;
  methodology: MatchingMethodology;
  notes?: string;
  isDefault?: boolean;
}

export const PRINT_HOUSES_STORAGE_KEY = 'alaa_print_houses_registry_v1';

export const COST_COLUMN_OPTIONS: CostColumnOption[] = [
  { key: 'supplierTurmatsanCostTRY', labelAr: 'سعر Turmatsan (₺)', labelTr: 'Turmatsan (₺)', currency: 'TRY', shortCode: 'cost_turmatsan' },
  { key: 'supplierToramanCostTRY', labelAr: 'سعر Toraman (₺)', labelTr: 'Toraman (₺)', currency: 'TRY', shortCode: 'cost_toraman' },
  { key: 'supplierSentezCostTRY', labelAr: 'سعر SENTEZ (₺)', labelTr: 'SENTEZ (₺)', currency: 'TRY', shortCode: 'cost_sentez' },
  { key: 'supplierVinilturkCostTRY', labelAr: 'سعر Vinilturk (₺)', labelTr: 'Vinilturk (₺)', currency: 'TRY', shortCode: 'cost_vinilturk_try' },
  { key: 'supplierVinilturkCostUSD', labelAr: 'سعر Vinilturk ($)', labelTr: 'Vinilturk ($)', currency: 'USD', shortCode: 'cost_vinilturk_usd' },
  { key: 'supplierPrestijCostTRY', labelAr: 'سعر Prestij (₺)', labelTr: 'Prestij (₺)', currency: 'TRY', shortCode: 'cost_prestij_try' },
  { key: 'supplierPrestijCostUSD', labelAr: 'سعر Prestij ($)', labelTr: 'Prestij ($)', currency: 'USD', shortCode: 'cost_prestij_usd' },
  { key: 'supplierTeknobaskiCostTRY', labelAr: 'سعر Teknobaskı (₺)', labelTr: 'Teknobaskı (₺)', currency: 'TRY', shortCode: 'cost_teknobaski_try' },
  { key: 'supplierTeknobaskiCostUSD', labelAr: 'سعر Teknobaskı ($)', labelTr: 'Teknobaskı ($)', currency: 'USD', shortCode: 'cost_teknobaski_usd' },
  { key: 'supplierRifCostTRY', labelAr: 'سعر Rif (₺)', labelTr: 'Rif (₺)', currency: 'TRY', shortCode: 'cost_rif_try' },
  { key: 'supplierRifCostUSD', labelAr: 'سعر Rif ($)', labelTr: 'Rif ($)', currency: 'USD', shortCode: 'cost_rif_usd' },
  { key: 'costPriceTRY', labelAr: 'التكلفة العامة (₺)', labelTr: 'Genel Maliyet (₺)', currency: 'TRY', shortCode: 'cost_try' },
  { key: 'costPriceUSD', labelAr: 'التكلفة العامة ($)', labelTr: 'Genel Maliyet ($)', currency: 'USD', shortCode: 'cost_usd' },
];

export const DEFAULT_PRINT_HOUSES: PrintHouseConfig[] = [
  {
    id: 'turmatsan',
    name: 'Turmatsan',
    costColumnKey: 'supplierTurmatsanCostTRY',
    websiteUrl: 'https://turmatsan.com',
    methodology: 'paper_print',
    isDefault: true,
  },
  {
    id: 'toraman',
    name: 'Toraman',
    costColumnKey: 'supplierToramanCostTRY',
    websiteUrl: '',
    methodology: 'paper_print',
    isDefault: true,
  },
  {
    id: 'sentez',
    name: 'SENTEZ',
    costColumnKey: 'supplierSentezCostTRY',
    websiteUrl: '',
    methodology: 'paper_print',
    isDefault: true,
  },
  {
    id: 'vinilturk',
    name: 'Vinilturk',
    costColumnKey: 'supplierVinilturkCostTRY',
    usdColumnKey: 'supplierVinilturkCostUSD',
    websiteUrl: '',
    methodology: 'turkish_sku_usd_try',
    isDefault: true,
  },
  {
    id: 'prestij',
    name: 'Prestij',
    costColumnKey: 'supplierPrestijCostTRY',
    usdColumnKey: 'supplierPrestijCostUSD',
    websiteUrl: '',
    methodology: 'turkish_sku_usd_try',
    isDefault: true,
  },
  {
    id: 'teknobaski',
    name: 'Teknobaskı (تكنو)',
    costColumnKey: 'supplierTeknobaskiCostTRY',
    usdColumnKey: 'supplierTeknobaskiCostUSD',
    websiteUrl: '',
    methodology: 'turkish_sku_usd_try',
    isDefault: true,
  },
  {
    id: 'rif',
    name: 'Rif',
    costColumnKey: 'supplierRifCostTRY',
    usdColumnKey: 'supplierRifCostUSD',
    websiteUrl: '',
    methodology: 'turkish_sku_usd_try',
    isDefault: true,
  },
];

export function sanitizeExternalPortalUrl(raw?: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function getCostColumnShortCode(key: CostColumnKey): string {
  const found = COST_COLUMN_OPTIONS.find((c) => c.key === key);
  return found ? found.shortCode : key;
}

export function getCostColumnOption(key: CostColumnKey): CostColumnOption {
  return COST_COLUMN_OPTIONS.find((c) => c.key === key) || COST_COLUMN_OPTIONS[0];
}

export function loadPrintHousesRegistry(): PrintHouseConfig[] {
  try {
    const raw = localStorage.getItem(PRINT_HOUSES_STORAGE_KEY);
    if (!raw) return DEFAULT_PRINT_HOUSES;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_PRINT_HOUSES;
}

export function savePrintHousesRegistry(list: PrintHouseConfig[]): void {
  try {
    localStorage.setItem(PRINT_HOUSES_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}
