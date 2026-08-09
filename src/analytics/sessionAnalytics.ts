/**
 * Tab Archaeology — Session Analytics
 *
 * Pure functions that derive analytics from stored data.
 * No side effects, no DB writes. All inputs come from DB query results.
 *
 * Phase 2: revisit detection, domain aggregation, abandonment rate.
 * Phase 5 will add charts, journey sequences, and richer breakdowns.
 */

import type { TabSession, TimelineEvent } from '../shared/types';

// ---------------------------------------------------------------------------
// Revisit detection
// ---------------------------------------------------------------------------

/**
 * A "revisit" is when visitCount > 1 on a session.
 * Since visitCount increments on every activation, visitCount = 1 means
 * the tab was opened and activated once but never returned to.
 */
export function getRevisitCount(session: TabSession): number {
  return Math.max(0, session.visitCount - 1);
}

/** Sessions that were revisited at least once */
export function getRevisitedSessions(sessions: TabSession[]): TabSession[] {
  return sessions.filter((s) => s.visitCount > 1);
}

// ---------------------------------------------------------------------------
// Domain aggregation
// ---------------------------------------------------------------------------

export interface DomainStats {
  domain: string;
  sessionCount: number;
  totalActiveMs: number;
  avgActiveMs: number;
  totalVisits: number;
  revisitCount: number;
  abandonedCount: number;
  abandonmentRate: number; // 0–1
}

export function aggregateByDomain(sessions: TabSession[]): DomainStats[] {
  const map = new Map<string, DomainStats>();

  for (const s of sessions) {
    const existing = map.get(s.domain);
    const isAbandoned = s.status === 'abandoned';
    const revisits = getRevisitCount(s);

    if (existing) {
      existing.sessionCount++;
      existing.totalActiveMs += s.activeDuration;
      existing.totalVisits += s.visitCount;
      existing.revisitCount += revisits;
      if (isAbandoned) existing.abandonedCount++;
    } else {
      map.set(s.domain, {
        domain: s.domain,
        sessionCount: 1,
        totalActiveMs: s.activeDuration,
        avgActiveMs: s.activeDuration,
        totalVisits: s.visitCount,
        revisitCount: revisits,
        abandonedCount: isAbandoned ? 1 : 0,
        abandonmentRate: 0,
      });
    }
  }

  // Post-process averages and rates
  for (const stat of map.values()) {
    stat.avgActiveMs = stat.sessionCount > 0 ? stat.totalActiveMs / stat.sessionCount : 0;
    stat.abandonmentRate = stat.sessionCount > 0 ? stat.abandonedCount / stat.sessionCount : 0;
  }

  return [...map.values()].sort((a, b) => b.totalActiveMs - a.totalActiveMs);
}

// ---------------------------------------------------------------------------
// Lifespan distribution
// ---------------------------------------------------------------------------

export type LifespanBucket =
  | 'under_1m'
  | '1_to_5m'
  | '5_to_30m'
  | '30m_to_2h'
  | 'over_2h';

export function getLifespanBucket(session: TabSession): LifespanBucket {
  const ms = session.closedAt
    ? session.closedAt - session.openedAt
    : Date.now() - session.openedAt;

  if (ms < 60_000)          return 'under_1m';
  if (ms < 5 * 60_000)      return '1_to_5m';
  if (ms < 30 * 60_000)     return '5_to_30m';
  if (ms < 2 * 60 * 60_000) return '30m_to_2h';
  return 'over_2h';
}

export const LIFESPAN_LABELS: Record<LifespanBucket, string> = {
  under_1m:   '< 1 min',
  '1_to_5m':  '1–5 min',
  '5_to_30m': '5–30 min',
  '30m_to_2h':'30 min–2 h',
  over_2h:    '> 2 hours',
};

export function buildLifespanDistribution(
  sessions: TabSession[]
): Record<LifespanBucket, number> {
  const dist: Record<LifespanBucket, number> = {
    under_1m: 0,
    '1_to_5m': 0,
    '5_to_30m': 0,
    '30m_to_2h': 0,
    over_2h: 0,
  };
  for (const s of sessions) {
    dist[getLifespanBucket(s)]++;
  }
  return dist;
}

// ---------------------------------------------------------------------------
// Activity by hour
// ---------------------------------------------------------------------------

/** Returns a 24-element array with total active ms per hour of the day */
export function buildActivityByHour(events: TimelineEvent[]): number[] {
  const hours = new Array<number>(24).fill(0);
  for (const e of events) {
    if (e.type === 'tab_activated' || e.type === 'window_focus_gained') {
      const hour = new Date(e.timestamp).getHours();
      hours[hour]++;
    }
  }
  return hours;
}

// ---------------------------------------------------------------------------
// Tabs opened per day
// ---------------------------------------------------------------------------

export interface DailyCount {
  date: string; // 'YYYY-MM-DD'
  count: number;
  activeMs: number;
}

export function buildDailyCounts(sessions: TabSession[], days = 30): DailyCount[] {
  const map = new Map<string, DailyCount>();

  // Pre-fill last N days with zeros
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    d.setHours(0, 0, 0, 0);
    const key = d.toISOString().slice(0, 10);
    map.set(key, { date: key, count: 0, activeMs: 0 });
  }

  for (const s of sessions) {
    const key = new Date(s.openedAt).toISOString().slice(0, 10);
    const existing = map.get(key);
    if (existing) {
      existing.count++;
      existing.activeMs += s.activeDuration;
    }
  }

  return [...map.values()];
}

// ---------------------------------------------------------------------------
// Abandonment rate
// ---------------------------------------------------------------------------

export function getAbandonmentRate(sessions: TabSession[]): number {
  if (sessions.length === 0) return 0;
  const abandoned = sessions.filter((s) => s.status === 'abandoned').length;
  return abandoned / sessions.length;
}

// ---------------------------------------------------------------------------
// Context recovery — "nearby activity" before a session opened
// ---------------------------------------------------------------------------

export interface NearbySession {
  session: TabSession;
  minutesBefore: number;
}

/**
 * Find sessions that were active shortly before `targetSession` opened.
 * Used for "why did I open this?" context recovery.
 * Returns up to `limit` sessions in chronological order.
 */
export function getNearbyPrecedingActivity(
  targetSession: TabSession,
  allSessions: TabSession[],
  windowMs = 30 * 60 * 1000, // 30-minute window
  limit = 5
): NearbySession[] {
  const cutoff = targetSession.openedAt - windowMs;

  return allSessions
    .filter(
      (s) =>
        s.id !== targetSession.id &&
        s.lastActiveAt >= cutoff &&
        s.lastActiveAt <= targetSession.openedAt
    )
    .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
    .slice(0, limit)
    .map((s) => ({
      session: s,
      minutesBefore: Math.round((targetSession.openedAt - s.lastActiveAt) / 60_000),
    }))
    .reverse(); // chronological order
}
