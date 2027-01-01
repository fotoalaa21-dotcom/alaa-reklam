/**
 * Lightweight per-instance in-memory Firestore usage meter for backend routes,
 * plus dynamic Pacific-midnight quota reset calculation for Europe/Istanbul.
 * NOTE: Counts reflect ONLY this server process since last restart — never total project usage.
 */

export type ServerFirestoreOpType = "read" | "write" | "delete";

export interface RouteFirestoreUsage {
  route: string;
  reads: number;
  writes: number;
  deletes: number;
}

export interface ServerFirestoreMeterSnapshot {
  scope: "backend_instance_memory";
  startedAt: string;
  totalReads: number;
  totalWrites: number;
  totalDeletes: number;
  routes: RouteFirestoreUsage[];
  note: string;
}

export interface NextQuotaResetInfo {
  nextResetUtcIso: string;
  pacificOffsetLabel: "PST (UTC-8)" | "PDT (UTC-7)";
  istanbulDateKey: string;
  istanbulTimeLabel: string;
  istanbulHour: number;
  istanbulMinute: number;
  msUntilReset: number;
}

const MAX_TRACKED_ROUTES = 80;
let meterStartedAt = new Date().toISOString();
let totalReads = 0;
let totalWrites = 0;
let totalDeletes = 0;
const routeMap = new Map<string, { reads: number; writes: number; deletes: number }>();

export function trackServerFirestoreOp(
  routeKey: string,
  op: ServerFirestoreOpType,
  count = 1
): void {
  const safeCount = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  if (safeCount <= 0) return;

  const key = String(routeKey || "unknown").trim().slice(0, 120) || "unknown";
  let bucket = routeMap.get(key);
  if (!bucket) {
    if (routeMap.size >= MAX_TRACKED_ROUTES) {
      bucket = routeMap.get("other") || { reads: 0, writes: 0, deletes: 0 };
      routeMap.set("other", bucket);
    } else {
      bucket = { reads: 0, writes: 0, deletes: 0 };
      routeMap.set(key, bucket);
    }
  }

  if (op === "read") {
    totalReads += safeCount;
    bucket.reads += safeCount;
  } else if (op === "write") {
    totalWrites += safeCount;
    bucket.writes += safeCount;
  } else {
    totalDeletes += safeCount;
    bucket.deletes += safeCount;
  }
}

export function getServerFirestoreMeterSnapshot(): ServerFirestoreMeterSnapshot {
  const routes: RouteFirestoreUsage[] = Array.from(routeMap.entries())
    .map(([route, counts]) => ({
      route,
      reads: counts.reads,
      writes: counts.writes,
      deletes: counts.deletes,
    }))
    .sort((a, b) => b.reads + b.writes + b.deletes - (a.reads + a.writes + a.deletes));

  return {
    scope: "backend_instance_memory",
    startedAt: meterStartedAt,
    totalReads,
    totalWrites,
    totalDeletes,
    routes,
    note: "Per-instance backend counter since last server restart; not total project consumption.",
  };
}

export function resetServerFirestoreMeterForTest(): void {
  meterStartedAt = new Date().toISOString();
  totalReads = 0;
  totalWrites = 0;
  totalDeletes = 0;
  routeMap.clear();
}

function getZoneParts(date: Date, timeZone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  const rawHour = pick("hour");
  return {
    year: pick("year"),
    month: pick("month"),
    day: pick("day"),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: pick("minute"),
    second: pick("second"),
  };
}

function getTimeZoneOffsetMinutes(utcDate: Date, timeZone: string): number {
  const p = getZoneParts(utcDate, timeZone);
  const asUtcMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtcMs - utcDate.getTime()) / 60_000);
}

/**
 * Computes the next midnight in America/Los_Angeles (Pacific Time)
 * and converts it dynamically to Europe/Istanbul time:
 * - Winter (PST, UTC-8) -> 11:00 TRT
 * - Summer (PDT, UTC-7) -> 10:00 TRT
 */
export function computeNextPacificMidnightReset(now: Date = new Date()): NextQuotaResetInfo {
  const pacificNow = getZoneParts(now, "America/Los_Angeles");
  // Next local calendar date in Los Angeles
  const nextLocalMidnightUtcGuess = Date.UTC(pacificNow.year, pacificNow.month - 1, pacificNow.day + 1, 0, 0, 0);
  // First offset estimate (refine once for DST transition days)
  const offset1 = getTimeZoneOffsetMinutes(new Date(nextLocalMidnightUtcGuess), "America/Los_Angeles");
  let resetUtcMs = nextLocalMidnightUtcGuess - offset1 * 60_000;
  const offset2 = getTimeZoneOffsetMinutes(new Date(resetUtcMs), "America/Los_Angeles");
  resetUtcMs = nextLocalMidnightUtcGuess - offset2 * 60_000;

  const resetDate = new Date(resetUtcMs);
  const ist = getZoneParts(resetDate, "Europe/Istanbul");
  const pad = (n: number) => String(n).padStart(2, "0");
  const istanbulDateKey = `${ist.year}-${pad(ist.month)}-${pad(ist.day)}`;
  const istanbulTimeLabel = `${pad(ist.hour)}:${pad(ist.minute)}`;
  const pacificOffsetLabel: "PST (UTC-8)" | "PDT (UTC-7)" = offset2 === -480 ? "PST (UTC-8)" : "PDT (UTC-7)";

  return {
    nextResetUtcIso: resetDate.toISOString(),
    pacificOffsetLabel,
    istanbulDateKey,
    istanbulTimeLabel,
    istanbulHour: ist.hour,
    istanbulMinute: ist.minute,
    msUntilReset: Math.max(0, resetUtcMs - now.getTime()),
  };
}
