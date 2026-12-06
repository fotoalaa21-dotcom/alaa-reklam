/**
 * Production Observability Engine for Alaa Reklam
 * - Structured JSON logging with automatic secret/PII redaction
 * - Rolling API latency (P50 / P95) & error rate metrics (bounded memory)
 * - Core Web Vitals (LCP, CLS, INP, FCP, TTFB) aggregation (bounded memory)
 * - Automated 5xx error-spike detector with anti-storm cooldown
 */

export type LogLevel = 'info' | 'warn' | 'error' | 'critical';

export type WebVitalName = 'LCP' | 'CLS' | 'INP' | 'FCP' | 'TTFB';

export interface WebVitalSample {
  name: WebVitalName;
  value: number;
  path: string;
  timestampMs: number;
}

export interface ApiMetricSample {
  method: string;
  route: string;
  status: number;
  durationMs: number;
  timestampMs: number;
}

export interface RecentServerError {
  timestamp: string;
  requestId: string;
  method: string;
  route: string;
  status: number;
  durationMs: number;
  message?: string;
  source?: 'server' | 'client';
}

export interface ErrorSpikeEvent {
  countInWindow: number;
  windowMinutes: number;
  latestRoute: string;
  latestStatus: number;
  timestamp: string;
}

const VALID_VITAL_NAMES = new Set<WebVitalName>(['LCP', 'CLS', 'INP', 'FCP', 'TTFB']);

// Realistic upper bounds so malformed or spoofed browser beacons cannot skew metrics
const VITAL_MAX_VALUE: Record<WebVitalName, number> = {
  LCP: 60_000,
  CLS: 20,
  INP: 60_000,
  FCP: 60_000,
  TTFB: 60_000,
};

// Google Web Vitals "good" thresholds
const VITAL_GOOD_THRESHOLD: Record<WebVitalName, number> = {
  LCP: 2500,
  CLS: 0.1,
  INP: 200,
  FCP: 1800,
  TTFB: 800,
};

const SENSITIVE_KEY_PATTERN = /(pass(word)?|secret|token|auth(orization)?|cookie|api[-_]?key|private[-_]?key|iban|card|cvv)/i;

/**
 * Recursively redacts sensitive fields before writing structured logs.
 */
export function redactSensitiveData(input: unknown, depth = 0): unknown {
  if (depth > 4) return '[TRUNCATED]';
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') {
    return input.length > 500 ? `${input.slice(0, 500)}…` : input;
  }
  if (typeof input !== 'object') return input;

  if (Array.isArray(input)) {
    return input.slice(0, 20).map((item) => redactSensitiveData(item, depth + 1));
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = '[REDACTED]';
    } else {
      sanitized[key] = redactSensitiveData(value, depth + 1);
    }
  }
  return sanitized;
}

/**
 * Emits a single-line structured JSON log suitable for Cloud Logging / log aggregators.
 */
export function formatStructuredLog(
  level: LogLevel,
  event: string,
  meta?: Record<string, unknown>
): string {
  const payload: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    severity: level.toUpperCase(),
    level,
    event,
  };
  if (meta && Object.keys(meta).length > 0) {
    payload.meta = redactSensitiveData(meta);
  }
  return JSON.stringify(payload);
}

export function logStructured(
  level: LogLevel,
  event: string,
  meta?: Record<string, unknown>
): void {
  const line = formatStructuredLog(level, event, meta);
  if (level === 'error' || level === 'critical') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

/**
 * Normalizes dynamic API URLs into bounded route buckets (strips query strings & IDs).
 */
export function normalizeRoutePath(rawPath: unknown): string {
  if (typeof rawPath !== 'string' || !rawPath.trim()) return '/';
  const withoutQuery = rawPath.split('?')[0].split('#')[0].trim();
  const normalized = withoutQuery
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:uuid')
    .replace(/\/ORD-[A-Z0-9-]+/gi, '/:orderId')
    .replace(/\/[A-Za-z0-9_-]{20,}/g, '/:id')
    .replace(/\/\d+/g, '/:num');
  return normalized.slice(0, 120) || '/';
}

/**
 * Strictly validates an untrusted Core Web Vitals payload from the browser.
 */
export function validateWebVitalPayload(
  body: unknown
): { valid: true; sample: Omit<WebVitalSample, 'timestampMs'> } | { valid: false; error: string } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { valid: false, error: 'Invalid payload object.' };
  }
  const { name, value, path } = body as Record<string, unknown>;
  if (typeof name !== 'string' || !VALID_VITAL_NAMES.has(name as WebVitalName)) {
    return { valid: false, error: 'Unsupported metric name. Allowed: LCP, CLS, INP, FCP, TTFB.' };
  }
  const vitalName = name as WebVitalName;
  const numericValue = Number(value);
  if (
    typeof value === 'boolean' ||
    value === null ||
    value === '' ||
    !Number.isFinite(numericValue) ||
    numericValue < 0 ||
    numericValue > VITAL_MAX_VALUE[vitalName]
  ) {
    return { valid: false, error: 'Metric value out of allowed range.' };
  }

  const safePath = normalizeRoutePath(typeof path === 'string' ? path : '/');
  return {
    valid: true,
    sample: {
      name: vitalName,
      value: Math.round(numericValue * 1000) / 1000,
      path: safePath,
    },
  };
}

/**
 * Computes an interpolated percentile on a non-empty numeric array.
 */
export function computePercentile(values: number[], percentile: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const clamped = Math.min(100, Math.max(0, percentile));
  const index = Math.ceil((clamped / 100) * sorted.length) - 1;
  const result = sorted[Math.max(0, Math.min(sorted.length - 1, index))];
  return Math.round(result * 100) / 100;
}

export interface ObservabilityStoreOptions {
  maxApiSamples?: number;
  maxVitalSamplesPerMetric?: number;
  maxRecentErrors?: number;
  maxRouteBuckets?: number;
  spikeWindowMs?: number;
  spikeThreshold?: number;
  spikeCooldownMs?: number;
}

export class ObservabilityStore {
  private readonly maxApiSamples: number;
  private readonly maxVitalSamplesPerMetric: number;
  private readonly maxRecentErrors: number;
  private readonly maxRouteBuckets: number;
  private readonly spikeWindowMs: number;
  private readonly spikeThreshold: number;
  private readonly spikeCooldownMs: number;

  private apiSamples: ApiMetricSample[] = [];
  private recentErrors: RecentServerError[] = [];
  private recent5xxTimestamps: number[] = [];
  private lastSpikeAlertMs = 0;

  private totalRequests = 0;
  private total4xx = 0;
  private total5xx = 0;
  private totalClientErrors = 0;

  private routeStats = new Map<
    string,
    { count: number; errors5xx: number; totalDurationMs: number; maxDurationMs: number }
  >();

  private vitals = new Map<WebVitalName, WebVitalSample[]>();

  constructor(options: ObservabilityStoreOptions = {}) {
    this.maxApiSamples = options.maxApiSamples ?? 500;
    this.maxVitalSamplesPerMetric = options.maxVitalSamplesPerMetric ?? 200;
    this.maxRecentErrors = options.maxRecentErrors ?? 30;
    this.maxRouteBuckets = options.maxRouteBuckets ?? 100;
    this.spikeWindowMs = options.spikeWindowMs ?? 5 * 60 * 1000; // 5 minutes
    this.spikeThreshold = options.spikeThreshold ?? 5; // 5 server errors in 5 min
    this.spikeCooldownMs = options.spikeCooldownMs ?? 15 * 60 * 1000; // 15 min cooldown
  }

  recordApiRequest(params: {
    method: string;
    path: string;
    status: number;
    durationMs: number;
    requestId: string;
    nowMs?: number;
    errorMessage?: string;
  }): { spikeTriggered: ErrorSpikeEvent | null } {
    const nowMs = params.nowMs ?? Date.now();
    const route = normalizeRoutePath(params.path);
    const method = String(params.method || 'GET').toUpperCase().slice(0, 10);
    const durationMs = Math.max(0, Math.round(params.durationMs * 10) / 10);
    const status = Number(params.status) || 200;

    this.totalRequests += 1;
    if (status >= 400 && status < 500) this.total4xx += 1;
    if (status >= 500) this.total5xx += 1;

    this.apiSamples.push({ method, route, status, durationMs, timestampMs: nowMs });
    if (this.apiSamples.length > this.maxApiSamples) {
      this.apiSamples.shift();
    }

    const routeKey = `${method} ${route}`;
    const existing = this.routeStats.get(routeKey);
    if (existing) {
      existing.count += 1;
      if (status >= 500) existing.errors5xx += 1;
      existing.totalDurationMs += durationMs;
      if (durationMs > existing.maxDurationMs) existing.maxDurationMs = durationMs;
    } else if (this.routeStats.size < this.maxRouteBuckets) {
      this.routeStats.set(routeKey, {
        count: 1,
        errors5xx: status >= 500 ? 1 : 0,
        totalDurationMs: durationMs,
        maxDurationMs: durationMs,
      });
    }

    let spikeTriggered: ErrorSpikeEvent | null = null;
    if (status >= 500) {
      this.recentErrors.unshift({
        timestamp: new Date(nowMs).toISOString(),
        requestId: params.requestId,
        method,
        route,
        status,
        durationMs,
        message: params.errorMessage ? String(params.errorMessage).slice(0, 240) : `HTTP ${status} on ${method} ${route}`,
        source: 'server',
      });
      if (this.recentErrors.length > this.maxRecentErrors) {
        this.recentErrors.pop();
      }

      this.recent5xxTimestamps.push(nowMs);
      const cutoff = nowMs - this.spikeWindowMs;
      while (this.recent5xxTimestamps.length > 0 && this.recent5xxTimestamps[0] < cutoff) {
        this.recent5xxTimestamps.shift();
      }

      const cooldownElapsed = this.lastSpikeAlertMs === 0 || nowMs - this.lastSpikeAlertMs >= this.spikeCooldownMs;
      if (this.recent5xxTimestamps.length >= this.spikeThreshold && cooldownElapsed) {
        this.lastSpikeAlertMs = nowMs;
        spikeTriggered = {
          countInWindow: this.recent5xxTimestamps.length,
          windowMinutes: Math.round(this.spikeWindowMs / 60000),
          latestRoute: `${method} ${route}`,
          latestStatus: status,
          timestamp: new Date(nowMs).toISOString(),
        };
      }
    }

    return { spikeTriggered };
  }

  recordWebVital(sample: Omit<WebVitalSample, 'timestampMs'>, nowMs = Date.now()): void {
    const list = this.vitals.get(sample.name) ?? [];
    list.push({ ...sample, timestampMs: nowMs });
    if (list.length > this.maxVitalSamplesPerMetric) {
      list.shift();
    }
    this.vitals.set(sample.name, list);
  }

  recordClientError(details?: { message?: string; page?: string; requestId?: string; nowMs?: number }): void {
    this.totalClientErrors += 1;
    if (details && (details.message || details.page)) {
      const nowMs = details.nowMs ?? Date.now();
      this.recentErrors.unshift({
        timestamp: new Date(nowMs).toISOString(),
        requestId: details.requestId || `cli_${Math.random().toString(36).slice(2, 8)}`,
        method: 'CLIENT',
        route: normalizeRoutePath(details.page || '/'),
        status: 0,
        durationMs: 0,
        message: String(details.message || 'Client runtime error').slice(0, 240),
        source: 'client',
      });
      if (this.recentErrors.length > this.maxRecentErrors) {
        this.recentErrors.pop();
      }
    }
  }

  clearRecentErrors(): void {
    this.recentErrors = [];
  }

  getSnapshot(extra?: { release?: string; uptimeSec?: number }) {
    const durations = this.apiSamples.map((s) => s.durationMs);
    const avgMs =
      durations.length > 0
        ? Math.round((durations.reduce((sum, d) => sum + d, 0) / durations.length) * 10) / 10
        : 0;

    const topSlowRoutes = Array.from(this.routeStats.entries())
      .map(([route, stat]) => ({
        route,
        count: stat.count,
        errors5xx: stat.errors5xx,
        avgMs: Math.round((stat.totalDurationMs / stat.count) * 10) / 10,
        maxMs: stat.maxDurationMs,
      }))
      .sort((a, b) => b.avgMs - a.avgMs)
      .slice(0, 10);

    const webVitalsSummary: Record<
      WebVitalName,
      { count: number; p75: number; goodPct: number; thresholdGood: number }
    > = {
      LCP: { count: 0, p75: 0, goodPct: 100, thresholdGood: VITAL_GOOD_THRESHOLD.LCP },
      CLS: { count: 0, p75: 0, goodPct: 100, thresholdGood: VITAL_GOOD_THRESHOLD.CLS },
      INP: { count: 0, p75: 0, goodPct: 100, thresholdGood: VITAL_GOOD_THRESHOLD.INP },
      FCP: { count: 0, p75: 0, goodPct: 100, thresholdGood: VITAL_GOOD_THRESHOLD.FCP },
      TTFB: { count: 0, p75: 0, goodPct: 100, thresholdGood: VITAL_GOOD_THRESHOLD.TTFB },
    };

    for (const metricName of VALID_VITAL_NAMES) {
      const samples = this.vitals.get(metricName) ?? [];
      if (samples.length === 0) continue;
      const values = samples.map((s) => s.value);
      const goodThreshold = VITAL_GOOD_THRESHOLD[metricName];
      const goodCount = values.filter((v) => v <= goodThreshold).length;
      webVitalsSummary[metricName] = {
        count: samples.length,
        p75: computePercentile(values, 75),
        goodPct: Math.round((goodCount / samples.length) * 1000) / 10,
        thresholdGood: goodThreshold,
      };
    }

    const mem = process.memoryUsage();
    const errorRatePct =
      this.totalRequests > 0
        ? Math.round((this.total5xx / this.totalRequests) * 10000) / 100
        : 0;

    return {
      release: extra?.release || 'unknown',
      uptimeSec: extra?.uptimeSec ?? Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      api: {
        totalRequests: this.totalRequests,
        total4xx: this.total4xx,
        total5xx: this.total5xx,
        errorRate5xxPct: errorRatePct,
        clientErrorReports: this.totalClientErrors,
        windowSize: durations.length,
        avgMs,
        p50Ms: computePercentile(durations, 50),
        p95Ms: computePercentile(durations, 95),
        topSlowRoutes,
      },
      webVitals: webVitalsSummary,
      memory: {
        rssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
        heapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
        heapTotalMb: Math.round((mem.heapTotal / (1024 * 1024)) * 10) / 10,
      },
      recentServerErrors: [...this.recentErrors],
    };
  }
}
