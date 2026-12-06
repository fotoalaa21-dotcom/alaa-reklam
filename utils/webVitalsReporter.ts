/**
 * Lightweight, zero-dependency Core Web Vitals reporter (LCP, CLS, INP, FCP, TTFB).
 * Uses native browser PerformanceObserver API and dispatches a silent beacon
 * on page hide without rendering any UI or blocking main-thread interactions.
 */

type MetricName = 'LCP' | 'CLS' | 'INP' | 'FCP' | 'TTFB';

let initialized = false;

function sendVital(name: MetricName, value: number): void {
  if (!Number.isFinite(value) || value < 0) return;
  try {
    const payload = JSON.stringify({
      name,
      value: Math.round(value * 1000) / 1000,
      path: typeof window !== 'undefined' ? window.location.pathname || '/' : '/',
    });

    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon('/api/observability/vitals', blob);
    } else if (typeof fetch === 'function') {
      fetch('/api/observability/vitals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    }
  } catch {
    // Silent failure: telemetry must never impact user experience
  }
}

export function initWebVitalsReporter(): void {
  if (initialized || typeof window === 'undefined' || typeof performance === 'undefined') {
    return;
  }
  initialized = true;

  let latestLcp: number | null = null;
  let clsTotal = 0;
  let maxInp = 0;
  let fcpReported = false;
  let flushed = false;

  // 1. TTFB from Navigation Timing
  try {
    const navEntries = performance.getEntriesByType?.('navigation') as PerformanceNavigationTiming[] | undefined;
    if (navEntries && navEntries.length > 0) {
      const ttfb = navEntries[0].responseStart - navEntries[0].requestStart;
      if (Number.isFinite(ttfb) && ttfb >= 0 && ttfb < 60_000) {
        sendVital('TTFB', ttfb);
      }
    }
  } catch {
    // ignore unsupported browsers
  }

  if (typeof PerformanceObserver === 'undefined') return;

  // 2. FCP
  try {
    const paintObserver = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!fcpReported && entry.name === 'first-contentful-paint') {
          fcpReported = true;
          sendVital('FCP', entry.startTime);
          paintObserver.disconnect();
        }
      }
    });
    paintObserver.observe({ type: 'paint', buffered: true });
  } catch {
    // ignore
  }

  // 3. LCP
  try {
    const lcpObserver = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last && Number.isFinite(last.startTime)) {
        latestLcp = last.startTime;
      }
    });
    lcpObserver.observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {
    // ignore
  }

  // 4. CLS
  try {
    const clsObserver = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<PerformanceEntry & { hadRecentInput?: boolean; value?: number }>) {
        if (!entry.hadRecentInput && typeof entry.value === 'number') {
          clsTotal += entry.value;
        }
      }
    });
    clsObserver.observe({ type: 'layout-shift', buffered: true });
  } catch {
    // ignore
  }

  // 5. INP approximation via Event Timing
  try {
    const inpObserver = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<PerformanceEntry & { duration?: number; interactionId?: number }>) {
        if (typeof entry.duration === 'number' && entry.duration > maxInp) {
          maxInp = entry.duration;
        }
      }
    });
    inpObserver.observe({ type: 'event', buffered: true } as PerformanceObserverInit);
  } catch {
    // ignore
  }

  const flushMetrics = () => {
    if (flushed) return;
    flushed = true;
    if (latestLcp !== null) sendVital('LCP', latestLcp);
    if (clsTotal >= 0) sendVital('CLS', clsTotal);
    if (maxInp > 0) sendVital('INP', maxInp);
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushMetrics();
    }
  });
  window.addEventListener('pagehide', flushMetrics, { once: true });
}
