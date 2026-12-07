/**
 * Commercial Logic & Business Rules Engine for Alâ Reklam Matbaa
 * 
 * Rules:
 * 1. Admin Master Commercial Settings Hub:
 *    - KDV (Tax %): Admin-defined percentage (default 20%)
 *    - Free Shipping Threshold: Admin-defined order total (default 500 TL)
 *    - Fixed Shipping Fee: Admin-defined fee for orders below threshold (default 50 TL)
 *    - Custom Design Fee: Admin-defined price. If set to 0 or empty ➡️ shows as FREE (مجاناً / Ücretsiz)
 * 2. Intelligent Holiday & Delivery Logic with Weekend Awareness:
 *    - If shipping address is in Arab Countries (KSA, UAE, etc.): SKIPS Fridays (push Friday to Saturday)
 *    - If shipping address is in Turkey or International (Non-Arab): SKIPS Sundays (push Sunday to Monday)
 *    - Formula: Delivery = Current Date + Production Days (from Excel) + Transit Days (1 for local, 3 for international)
 * 3. Dynamic Real-time Sync:
 *    - ProductPage, CartPage, and Checkout fetch directly from Firestore settings/commercial_settings in real time.
 */

import { useState, useEffect } from 'react';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import {
  isFirestoreQuotaError,
  isFirestoreQuotaExhaustedNow,
  warnFirestoreQuotaOnce,
  fetchStorefrontPublicCache,
  pushStorefrontMetaSnapshotToServer
} from '../firebaseService';
import { db, auth } from '../firebase';

export interface CommercialSettings {
  kdvTaxPercent: number;          // Tax % (e.g. 20, or 0)
  freeShippingThreshold: number;  // Order Total threshold (e.g. 500)
  fixedShippingFee: number;       // Fee if below threshold (e.g. 50)
  customDesignFee: number;        // Price for design service (0 or empty = FREE)
  updatedAt?: string;
}

export interface CommercialPrivateSettings {
  updatedBy?: string;
  updatedAt?: string;
}

export const DEFAULT_COMMERCIAL_SETTINGS: CommercialSettings = {
  kdvTaxPercent: 20,
  freeShippingThreshold: 500,
  fixedShippingFee: 150,
  customDesignFee: 150,
};

const LOCAL_STORAGE_KEY = 'alaa_commercial_settings';
const SETTINGS_COLLECTION = 'settings';
const SETTINGS_DOC_ID = 'commercial_settings';
const PRIVATE_SETTINGS_DOC_ID = 'commercial_private';

function pickPublicCommercialFields(data: Partial<CommercialSettings>): CommercialSettings {
  return {
    kdvTaxPercent: typeof data.kdvTaxPercent === 'number' ? data.kdvTaxPercent : DEFAULT_COMMERCIAL_SETTINGS.kdvTaxPercent,
    freeShippingThreshold: typeof data.freeShippingThreshold === 'number' ? data.freeShippingThreshold : DEFAULT_COMMERCIAL_SETTINGS.freeShippingThreshold,
    fixedShippingFee: typeof data.fixedShippingFee === 'number' ? data.fixedShippingFee : DEFAULT_COMMERCIAL_SETTINGS.fixedShippingFee,
    customDesignFee: typeof data.customDesignFee === 'number' ? data.customDesignFee : DEFAULT_COMMERCIAL_SETTINGS.customDesignFee,
    updatedAt: data.updatedAt,
  };
}

// Cache in memory for instantaneous zero-latency access across calculations
let inMemorySettings: CommercialSettings = (() => {
  try {
    const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (cached) {
      return pickPublicCommercialFields(JSON.parse(cached));
    }
  } catch (_) {}
  return DEFAULT_COMMERCIAL_SETTINGS;
})();

/**
 * Fetch current public commercial settings from Firestore with fast localStorage fallback
 */
export async function fetchCommercialSettingsFromFirestore(): Promise<CommercialSettings> {
  try {
    const ref = doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const merged = pickPublicCommercialFields(snap.data() as Partial<CommercialSettings>);
      inMemorySettings = merged;
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(merged));
      } catch (_) {}
      return merged;
    }
  } catch (error) {
    console.warn("Could not fetch commercial_settings from Firestore, using cached/defaults:", error);
  }
  return inMemorySettings;
}

/**
 * Staff-only helper: fetch internal commercial metadata from settings/commercial_private
 */
export async function fetchCommercialPrivateFromFirestore(): Promise<CommercialPrivateSettings | null> {
  try {
    if (!auth.currentUser) return null;
    const ref = doc(db, SETTINGS_COLLECTION, PRIVATE_SETTINGS_DOC_ID);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as CommercialPrivateSettings;
      return {
        updatedBy: data.updatedBy,
        updatedAt: data.updatedAt,
      };
    }
  } catch (error) {
    console.warn("Could not fetch commercial_private from Firestore:", error);
  }
  return null;
}

/**
 * Save public commercial settings to settings/commercial_settings and internal audit metadata to settings/commercial_private
 */
export async function saveCommercialSettingsToFirestore(
  settings: Partial<CommercialSettings> & { updatedBy?: string }
): Promise<CommercialSettings> {
  const nowIso = new Date().toISOString();
  const merged: CommercialSettings = {
    kdvTaxPercent: Math.max(0, Number(settings.kdvTaxPercent ?? inMemorySettings.kdvTaxPercent) || 0),
    freeShippingThreshold: Math.max(0, Number(settings.freeShippingThreshold ?? inMemorySettings.freeShippingThreshold) || 0),
    fixedShippingFee: Math.max(0, Number(settings.fixedShippingFee ?? inMemorySettings.fixedShippingFee) || 0),
    customDesignFee: Math.max(0, Number(settings.customDesignFee ?? inMemorySettings.customDesignFee) || 0),
    updatedAt: nowIso,
  };

  inMemorySettings = merged;
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(merged));
    window.dispatchEvent(new CustomEvent('alaa-commercial-settings-updated', { detail: merged }));
  } catch (_) {}

  try {
    const publicRef = doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID);
    await setDoc(publicRef, merged, { merge: false });

    const privateRef = doc(db, SETTINGS_COLLECTION, PRIVATE_SETTINGS_DOC_ID);
    await setDoc(privateRef, {
      updatedBy: settings.updatedBy || auth.currentUser?.email || 'Admin',
      updatedAt: nowIso,
    }, { merge: true });
  } catch (err) {
    console.error("Failed to write commercial_settings to Firestore:", err);
    throw err;
  }

  void pushStorefrontMetaSnapshotToServer({ commercialSettings: merged });
  return merged;
}

// Shared zero-quota hydration so ProductPage / CartPage / Checkout trigger 0 Firestore reads across all visitors
const commercialSubscribers = new Set<(settings: CommercialSettings) => void>();
let hasCommercialServerSync = false;
let commercialSyncInFlight = false;

function ensureSharedCommercialHydrated() {
  if (hasCommercialServerSync || commercialSyncInFlight) return;
  commercialSyncInFlight = true;
  (async () => {
    try {
      // Layer 1: Shared server public cache (0 Firestore reads across all visitors)
      const serverMeta = await fetchStorefrontPublicCache(false);
      if (serverMeta.commercialSettings && typeof serverMeta.commercialSettings === 'object') {
        const merged = pickPublicCommercialFields(serverMeta.commercialSettings);
        inMemorySettings = merged;
        hasCommercialServerSync = true;
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(merged));
        } catch (_) {}
        commercialSubscribers.forEach((cb) => cb(merged));
        return;
      }

      if (isFirestoreQuotaExhaustedNow()) return;

      // Layer 2: Single one-time getDoc only if server cache is cold
      const ref = doc(db, SETTINGS_COLLECTION, SETTINGS_DOC_ID);
      const snap = await getDoc(ref);
      hasCommercialServerSync = true;
      if (snap.exists()) {
        const merged = pickPublicCommercialFields(snap.data() as Partial<CommercialSettings>);
        inMemorySettings = merged;
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(merged));
        } catch (_) {}
        commercialSubscribers.forEach((cb) => cb(merged));
        void pushStorefrontMetaSnapshotToServer({ commercialSettings: merged });
      }
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        warnFirestoreQuotaOnce('commercial_settings');
      } else {
        console.warn("Firestore commercial_settings fetch warning:", err);
      }
    } finally {
      commercialSyncInFlight = false;
    }
  })();
}

/**
 * Shared zero-quota listener for commercial settings (server cache first + live admin updates)
 */
export function listenToCommercialSettings(callback: (settings: CommercialSettings) => void): () => void {
  // 1. Immediately emit current in-memory value (0ms latency)
  callback(inMemorySettings);

  // 2. Register in shared singleton subscriber set
  commercialSubscribers.add(callback);
  ensureSharedCommercialHydrated();

  // 3. Window event listener for cross-component and local updates
  const handleLocal = (e: any) => {
    if (e.detail) {
      const merged = pickPublicCommercialFields(e.detail);
      inMemorySettings = merged;
      callback(merged);
    }
  };
  window.addEventListener('alaa-commercial-settings-updated', handleLocal);

  return () => {
    window.removeEventListener('alaa-commercial-settings-updated', handleLocal);
    commercialSubscribers.delete(callback);
  };
}

/**
 * React Hook for dynamic sync with Admin Master Commercial Settings (Zero redundant reads on product switches)
 */
export function useCommercialSettings() {
  const [settings, setSettings] = useState<CommercialSettings>(inMemorySettings);
  const [loading, setLoading] = useState(!hasCommercialServerSync);

  useEffect(() => {
    const unsubscribe = listenToCommercialSettings((newSettings) => {
      setSettings(newSettings);
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  return { settings, loading, inMemorySettings };
}

// --------------------------------------------------------------------------
// 🚚 Dynamic Shipping Calculation
// --------------------------------------------------------------------------

export interface ShippingCalculationResult {
  shippingFee: number;
  isFreeShipping: boolean;
  remainingForFreeShipping: number;
  progressPercent: number;
  threshold: number;
  standardFee: number;
}

export function calculateCommercialShipping(
  orderSubtotal: number,
  settings: Partial<CommercialSettings> = inMemorySettings,
  explicitAllItemsFreeShipping: boolean = false
): ShippingCalculationResult {
  const subtotal = Math.max(0, Number(orderSubtotal) || 0);
  const threshold = Math.max(0, Number(settings.freeShippingThreshold ?? inMemorySettings.freeShippingThreshold) || 0);
  const standardFee = Math.max(0, Number(settings.fixedShippingFee ?? inMemorySettings.fixedShippingFee) || 150);

  const isFree = explicitAllItemsFreeShipping === true;
  const remaining = 0;
  const fee = isFree ? 0 : standardFee;
  const progress = isFree ? 100 : 0;

  return {
    shippingFee: fee,
    isFreeShipping: isFree,
    remainingForFreeShipping: remaining,
    progressPercent: progress,
    threshold,
    standardFee,
  };
}

// --------------------------------------------------------------------------
// 🎨 Design Service Fee Display Helper (Rule: 0 or empty = FREE)
// --------------------------------------------------------------------------

export function getDesignServiceFeeInfo(
  settings: Partial<CommercialSettings> = inMemorySettings,
  isAr: boolean = true
) {
  const fee = Math.max(0, Number(settings.customDesignFee ?? inMemorySettings.customDesignFee) || 0);
  const isFree = fee === 0;

  return {
    fee,
    isFree,
    badgeText: isFree
      ? (isAr ? 'مجاناً 🎁' : 'ÜCRETSİZ 🎁')
      : `+${fee} TL`,
    actionTitle: isFree
      ? (isAr ? 'طلب تصميم احترافي (مجاناً 🎁)' : 'Özel Tasarım İste (ÜCRETSİZ 🎁)')
      : (isAr ? `طلب تصميم احترافي (+${fee} TL) ✨` : `Özel Tasarım İste (+${fee} TL) ✨`),
  };
}

// --------------------------------------------------------------------------
// 🗓️ Intelligent Holiday & Delivery Logic with Weekend Awareness
// --------------------------------------------------------------------------

export const ARAB_COUNTRIES = new Set([
  'SA', 'AE', 'QA', 'KW', 'BH', 'OM', 'EG', 'JO', 'LB', 'IQ', 'SY',
  'PS', 'YE', 'SD', 'LY', 'TN', 'DZ', 'MA', 'MR', 'SO', 'DJ', 'KM'
]);

/**
 * Detects if a country code or name represents an Arab nation
 */
export function isArabDestination(countryCodeOrName?: string): boolean {
  if (!countryCodeOrName) return false;
  const clean = countryCodeOrName.trim().toUpperCase();
  if (ARAB_COUNTRIES.has(clean)) return true;

  const lower = countryCodeOrName.toLowerCase();
  const arabNames = [
    'saudi', 'emirates', 'uae', 'qatar', 'kuwait', 'bahrain', 'oman',
    'egypt', 'jordan', 'lebanon', 'iraq', 'syria', 'palestine', 'yemen',
    'sudan', 'libya', 'tunisia', 'algeria', 'morocco', 'السعودية', 'الإمارات',
    'قطر', 'الكويت', 'البحرين', 'عمان', 'مصر', 'الأردن', 'لبنان', 'العراق',
    'سوريا', 'فلسطين', 'اليمن', 'السودان', 'ليبيا', 'تونس', 'الجزائر', 'المغرب'
  ];
  return arabNames.some(name => lower.includes(name));
}

export interface BusinessDateResult {
  date: Date;
  formattedDateAr: string;
  formattedDateTr: string;
  formattedDateEn: string;
  totalBusinessDays: number;
  productionDays: number;
  transitDays: number;
  isArabCountry: boolean;
  skippedDayNameAr: string;
  skippedDayNameTr: string;
}

/**
 * Intelligent Delivery Date Calculator:
 * Formula: Delivery = Current Date + Production Days (from Excel) + Transit Days (1 for local, 3 for international)
 * Weekend Awareness:
 * - If shipping address is in Arab Countries (KSA, UAE, etc.): SKIPS Fridays (day 5), pushes Friday to Saturday!
 * - If shipping address is in Turkey or International (Non-Arab): SKIPS Sundays (day 0), pushes Sunday to Monday!
 */
export function calculateBusinessDeliveryDate(
  prepDurationStr?: string,
  destinationCity?: string,
  destinationCountry: string = 'TR'
): BusinessDateResult {
  // 1. Resolve Production Days (from Excel / Product specifications)
  let prodMin = 2;
  let prodMax = 3;
  const rawDuration = (prepDurationStr || '').toLowerCase();

  if (rawDuration.includes('24') && rawDuration.includes('48')) {
    prodMin = 1;
    prodMax = 2;
  } else if (rawDuration.includes('24') || rawDuration.includes('ساعة') || rawDuration.includes('saat')) {
    prodMin = 1;
    prodMax = 1;
  } else if (rawDuration.includes('48')) {
    prodMin = 2;
    prodMax = 2;
  } else {
    const nums = rawDuration.match(/\d+/g);
    if (nums && nums.length >= 2) {
      prodMin = Math.max(1, parseInt(nums[0], 10));
      prodMax = Math.max(prodMin, parseInt(nums[1], 10));
    } else if (nums && nums.length === 1) {
      prodMin = Math.max(1, parseInt(nums[0], 10));
      prodMax = prodMin;
    }
  }

  // 2. Resolve Transit Days:
  // Formula rule: Strictly 1 day for local Mersin HQ, 2 days for other Turkish provinces, 3 days for international/Arab countries
  const isArab = isArabDestination(destinationCountry);
  const city = (destinationCity || 'Mersin').toLowerCase();
  const country = (destinationCountry || 'TR').toUpperCase();
  const isMersin = city.includes('mersin') || city.includes('مرسين') || city.includes('ميرسين');

  let transitDays = 1;
  if (isMersin) {
    transitDays = 1; // Strictly 1 Day for Mersin
  } else if (isArab || (country !== 'TR' && country !== 'TURKEY' && country !== 'TÜRKİYE' && country !== 'تركيا')) {
    transitDays = 3; // International transit = 3 days
  } else {
    transitDays = 2; // Outside Mersin province in Turkey = 2 days
  }

  const totalBusinessDays = prodMax + transitDays;

  // 3. Weekend Awareness loop:
  // - Arab Countries: Weekend/Holiday = Friday (day 5) & Saturday (day 6)
  // - Turkey / International Non-Arab: Weekend/Holiday = Saturday (day 6) & Sunday (day 0) [Cargo companies closed/no shipping]
  const date = new Date();
  let addedBusinessDays = 0;

  while (addedBusinessDays < totalBusinessDays) {
    date.setDate(date.getDate() + 1);
    const dayOfWeek = date.getDay();

    if (isArab && (dayOfWeek === 5 || dayOfWeek === 6)) {
      // Skip Friday (5) & Saturday (6) for Arab countries
      continue;
    } else if (!isArab && (dayOfWeek === 6 || dayOfWeek === 0)) {
      // Skip Saturday (6) & Sunday (0) for Turkey & Non-Arab cargo/shipping
      continue;
    } else {
      addedBusinessDays++;
    }
  }

  // 4. Final Landing Day Verification:
  // If the calculated landing date lands on a weekend/holiday, advance to the next working day
  if (isArab) {
    while (date.getDay() === 5 || date.getDay() === 6) {
      date.setDate(date.getDate() + 1);
    }
  } else {
    while (date.getDay() === 6 || date.getDay() === 0) {
      date.setDate(date.getDate() + 1);
    }
  }

  const monthsTr = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const daysTr = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  const monthsAr = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const daysAr = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const monthsEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const daysEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const dayOfWeek = date.getDay();
  const dayOfMonth = date.getDate();
  const monthIdx = date.getMonth();

  const formattedDateTr = `${dayOfMonth} ${monthsTr[monthIdx]} ${daysTr[dayOfWeek]}`;
  const formattedDateAr = `${daysAr[dayOfWeek]} ${dayOfMonth} ${monthsAr[monthIdx]}`;
  const formattedDateEn = `${daysEn[dayOfWeek]}, ${monthsEn[monthIdx]} ${dayOfMonth}`;

  return {
    date,
    formattedDateAr,
    formattedDateTr,
    formattedDateEn,
    totalBusinessDays,
    productionDays: prodMax,
    transitDays,
    isArabCountry: isArab,
    skippedDayNameAr: isArab ? 'الجمعة' : 'الأحد',
    skippedDayNameTr: isArab ? 'Cuma' : 'Pazar',
  };
}

// --------------------------------------------------------------------------
// 🧾 KDV / Tax Explanation Helper
// --------------------------------------------------------------------------

export function getKdvExplanation(taxPercent: number = 0) {
  return {
    taxPercent,
    ar: {
      title: `معلومات الأسعار والفواتير`,
      shortBadge: `المجموع`,
      desc: `جميع الأسعار المعروضة في المتجر نهائية وتشتمل كافة الخصومات والتفاصيل الموضحة عند الشراء.`,
    },
    tr: {
      title: `Fiyat ve Fatura Bilgilendirmesi`,
      shortBadge: `Toplam`,
      desc: `Mağazada gösterilen tüm fiyatlar nettir.`,
    },
    en: {
      title: `Pricing Information`,
      shortBadge: `Total`,
      desc: `All prices listed are final.`,
    }
  };
}

// Backward-compatible constant aliases
export const FREE_SHIPPING_THRESHOLD = inMemorySettings.freeShippingThreshold;
export const STANDARD_SHIPPING_FEE = inMemorySettings.fixedShippingFee;
export const PROFESSIONAL_DESIGN_FEE = inMemorySettings.customDesignFee;
export const KDV_TAX_RATE = inMemorySettings.kdvTaxPercent / 100;
export const KDV_EXPLANATION = getKdvExplanation(inMemorySettings.kdvTaxPercent);
