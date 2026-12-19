import { useState, useEffect, useCallback, useRef } from 'react';
import { CartItem, Product } from '../types';

export type LeadNudgeStage = 'exit' | 'day2' | 'day7';

export interface TrackedLeadItem {
  productId: string;
  nameAr: string;
  nameTr: string;
  price: number;
  image: string;
  source: 'product_view' | 'quote_request';
  firstSeenAt: number;
  lastSeenAt: number;
  stage: 'pending' | 'exit_shown' | 'day2_shown' | 'day7_shown' | 'answered' | 'converted';
  lastNudgedAt?: number;
  answeredAt?: number;
  convertedAt?: number;
}

export interface ActiveLeadNudge {
  lead: TrackedLeadItem;
  stage: LeadNudgeStage;
}

const STORAGE_KEY = 'alaa_lead_nudges_v1';
const SESSION_DISMISS_KEY = 'alaa_lead_nudge_session_dismissed';
const MAX_TRACKED_LEADS = 25;

const EXIT_DELAY_MS = 8000; // 8 seconds after leaving product without adding to cart
const TWO_DAYS_MS = 48 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const COOLDOWN_MS = 12 * 60 * 60 * 1000; // Min 12h between automatic popups for same item

function readTrackedLeads(): TrackedLeadItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeTrackedLeads(leads: TrackedLeadItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(leads.slice(0, MAX_TRACKED_LEADS)));
  } catch {
    // Ignore storage quota issues safely
  }
}

function isProductInCart(cart: CartItem[], productId: string): boolean {
  return cart.some((item) => item.productId === productId || item.id === productId);
}

export function useLeadFollowUpNudge(params: {
  activeProduct: Product | null;
  quickAddProduct: Product | null;
  cart: CartItem[];
  currentPage: string;
  suppressed?: boolean;
}) {
  const { activeProduct, quickAddProduct, cart, currentPage, suppressed = false } = params;

  const [activeNudge, setActiveNudge] = useState<ActiveLeadNudge | null>(null);
  const lastViewedProductRef = useRef<Product | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const upsertLead = useCallback((prod: {
    id: string;
    nameAr: string;
    nameTr?: string;
    price?: number;
    image?: string;
    source: 'product_view' | 'quote_request';
  }) => {
    if (!prod?.id) return;
    if (isProductInCart(cart, prod.id)) return;

    const now = Date.now();
    const leads = readTrackedLeads();
    const idx = leads.findIndex((l) => l.productId === prod.id);

    if (idx >= 0) {
      const existing = leads[idx];
      if (existing.stage === 'converted' || existing.stage === 'answered') {
        return;
      }
      leads[idx] = {
        ...existing,
        nameAr: prod.nameAr || existing.nameAr,
        nameTr: prod.nameTr || existing.nameTr,
        price: Number(prod.price ?? existing.price) || 0,
        image: prod.image || existing.image,
        lastSeenAt: now,
      };
    } else {
      leads.unshift({
        productId: prod.id,
        nameAr: prod.nameAr,
        nameTr: prod.nameTr || prod.nameAr,
        price: Number(prod.price) || 0,
        image: prod.image || '',
        source: prod.source,
        firstSeenAt: now,
        lastSeenAt: now,
        stage: 'pending',
      });
    }

    writeTrackedLeads(leads);
  }, [cart]);

  // 1. Track whenever user opens a product page or quick-add configurator
  useEffect(() => {
    const inspected = activeProduct || quickAddProduct;
    if (inspected) {
      lastViewedProductRef.current = inspected;
      upsertLead({
        id: inspected.id,
        nameAr: inspected.nameAr,
        nameTr: inspected.nameTr,
        price: inspected.price,
        image: inspected.image,
        source: 'product_view',
      });
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
      return;
    }

    // User just left the product view without buying/adding to cart
    const leftProd = lastViewedProductRef.current;
    if (!leftProd || suppressed || currentPage === 'admin' || currentPage === 'checkout') return;
    if (isProductInCart(cart, leftProd.id)) return;

    const leads = readTrackedLeads();
    const record = leads.find((l) => l.productId === leftProd.id);
    if (!record || record.stage !== 'pending') return;

    if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    exitTimerRef.current = setTimeout(() => {
      try {
        if (sessionStorage.getItem(SESSION_DISMISS_KEY) === 'true') return;
      } catch {}

      const latestLeads = readTrackedLeads();
      const targetIdx = latestLeads.findIndex((l) => l.productId === leftProd.id);
      if (targetIdx < 0) return;
      const target = latestLeads[targetIdx];
      if (target.stage !== 'pending' || isProductInCart(cart, target.productId)) return;

      latestLeads[targetIdx] = {
        ...target,
        stage: 'exit_shown',
        lastNudgedAt: Date.now(),
      };
      writeTrackedLeads(latestLeads);
      setActiveNudge({ lead: latestLeads[targetIdx], stage: 'exit' });
    }, EXIT_DELAY_MS);

    return () => {
      if (exitTimerRef.current) {
        clearTimeout(exitTimerRef.current);
        exitTimerRef.current = null;
      }
    };
  }, [activeProduct, quickAddProduct, cart, currentPage, suppressed, upsertLead]);

  // 2. Listen to quote requests from QuoteRequestBuilderModal (price-check leads)
  useEffect(() => {
    const handleQuoteTracked = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail?.id) return;
      upsertLead({
        id: String(detail.id),
        nameAr: String(detail.nameAr || 'طلب تسعير مخصص'),
        nameTr: String(detail.nameTr || detail.nameAr || 'Özel Fiyat Teklifi'),
        price: Number(detail.price) || 0,
        image: String(detail.image || ''),
        source: 'quote_request',
      });
    };
    window.addEventListener('alaa-lead-tracked', handleQuoteTracked);
    return () => window.removeEventListener('alaa-lead-tracked', handleQuoteTracked);
  }, [upsertLead]);

  // 3. Auto-mark leads as converted when added to cart or purchased (prevents annoyance)
  useEffect(() => {
    if (!cart || cart.length === 0) return;
    const leads = readTrackedLeads();
    let changed = false;
    const updated = leads.map((lead) => {
      if (lead.stage !== 'converted' && isProductInCart(cart, lead.productId)) {
        changed = true;
        return { ...lead, stage: 'converted' as const, convertedAt: Date.now() };
      }
      return lead;
    });
    if (changed) {
      writeTrackedLeads(updated);
      if (activeNudge && isProductInCart(cart, activeNudge.lead.productId)) {
        setActiveNudge(null);
      }
    }
  }, [cart, activeNudge]);

  useEffect(() => {
    const handlePurchase = (e: Event) => {
      const order = (e as CustomEvent)?.detail?.order;
      const orderedIds = new Set<string>(
        Array.isArray(order?.items)
          ? order.items.map((it: any) => String(it?.productId || it?.id || '')).filter(Boolean)
          : []
      );
      const leads = readTrackedLeads();
      const now = Date.now();
      let changed = false;
      const updated = leads.map((lead) => {
        if (
          lead.stage !== 'converted' &&
          (orderedIds.has(lead.productId) || lead.source === 'quote_request')
        ) {
          changed = true;
          return { ...lead, stage: 'converted' as const, convertedAt: now };
        }
        return lead;
      });
      if (changed) {
        writeTrackedLeads(updated);
        setActiveNudge(null);
      }
    };
    window.addEventListener('alaa-purchase', handlePurchase);
    return () => window.removeEventListener('alaa-purchase', handlePurchase);
  }, []);

  // 4. Check Day-2 (48h) & Day-7 (7d) automatic follow-ups on site return (zero background server cost)
  useEffect(() => {
    if (suppressed || activeProduct || quickAddProduct || activeNudge) return;
    if (currentPage === 'admin' || currentPage === 'checkout') return;

    const timer = setTimeout(() => {
      try {
        if (sessionStorage.getItem(SESSION_DISMISS_KEY) === 'true') return;
      } catch {}

      const now = Date.now();
      const leads = readTrackedLeads();

      // Priority: Day 7 first, then Day 2
      for (let i = 0; i < leads.length; i++) {
        const lead = leads[i];
        if (lead.stage === 'answered' || lead.stage === 'converted') continue;
        if (isProductInCart(cart, lead.productId)) continue;
        if (lead.lastNudgedAt && now - lead.lastNudgedAt < COOLDOWN_MS) continue;

        const age = now - lead.firstSeenAt;
        if (age >= SEVEN_DAYS_MS && lead.stage !== 'day7_shown') {
          leads[i] = { ...lead, stage: 'day7_shown', lastNudgedAt: now };
          writeTrackedLeads(leads);
          setActiveNudge({ lead: leads[i], stage: 'day7' });
          return;
        }

        if (age >= TWO_DAYS_MS && (lead.stage === 'pending' || lead.stage === 'exit_shown')) {
          leads[i] = { ...lead, stage: 'day2_shown', lastNudgedAt: now };
          writeTrackedLeads(leads);
          setActiveNudge({ lead: leads[i], stage: 'day2' });
          return;
        }
      }
    }, 3500);

    return () => clearTimeout(timer);
  }, [suppressed, activeProduct, quickAddProduct, activeNudge, currentPage, cart]);

  const dismissNudge = useCallback((permanentForProduct = false) => {
    if (activeNudge) {
      const leads = readTrackedLeads();
      const idx = leads.findIndex((l) => l.productId === activeNudge.lead.productId);
      if (idx >= 0 && permanentForProduct) {
        leads[idx] = { ...leads[idx], stage: 'answered', answeredAt: Date.now() };
        writeTrackedLeads(leads);
      }
    }
    try {
      sessionStorage.setItem(SESSION_DISMISS_KEY, 'true');
    } catch {}
    setActiveNudge(null);
  }, [activeNudge]);

  const markNudgeAnswered = useCallback((productId: string) => {
    const leads = readTrackedLeads();
    const idx = leads.findIndex((l) => l.productId === productId);
    if (idx >= 0) {
      leads[idx] = { ...leads[idx], stage: 'answered', answeredAt: Date.now() };
      writeTrackedLeads(leads);
    }
    try {
      sessionStorage.setItem(SESSION_DISMISS_KEY, 'true');
    } catch {}
    setActiveNudge(null);
  }, []);

  return {
    activeNudge,
    dismissNudge,
    markNudgeAnswered,
  };
}
