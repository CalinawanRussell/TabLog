import Dexie, { type Table } from 'dexie';
import type { TabSession, TimelineEvent, AppSettings } from '../shared/types';

/**
 * Tab Archaeology — local IndexedDB database.
 * All data stays on the user's device. No remote calls ever happen here.
 *
 * Schema versions:
 *   1 — Initial schema
 *   2 — Added openerSessionId, openerTabId to tabSessions;
 *         added abandonmentThresholdMs to settings
 */
class TabArchaeologyDB extends Dexie {
  tabSessions!: Table<TabSession, number>;
  timelineEvents!: Table<TimelineEvent, number>;
  settings!: Table<AppSettings, number>;

  constructor() {
    super('TabArchaeology');

    this.version(1).stores({
      tabSessions:    '++id, tabId, domain, status, category, openedAt, closedAt, lastActiveAt, sessionGroupId',
      timelineEvents: '++id, sessionId, tabId, type, timestamp',
      settings:       '++id',
    });

    // Version 2: add new indexed fields without breaking existing data
    this.version(2).stores({
      tabSessions:    '++id, tabId, domain, status, category, openedAt, closedAt, lastActiveAt, sessionGroupId, openerSessionId',
      timelineEvents: '++id, sessionId, tabId, type, timestamp',
      settings:       '++id',
    });
  }
}

// Singleton — safe to import anywhere in the extension
export const db = new TabArchaeologyDB();

// ---------------------------------------------------------------------------
// Settings helpers
// ---------------------------------------------------------------------------

const DEFAULT_SETTINGS: Omit<AppSettings, 'id'> = {
  trackingPaused: false,
  excludedDomains: [],
  retentionDays: 90,
  forgottenTabThresholdDays: 7,
  abandonmentThresholdMs: 10_000, // < 10s active = abandoned
  installedAt: Date.now(),
};

/** Initialize settings row if it doesn't exist. Returns the current settings. */
export async function initSettings(): Promise<AppSettings> {
  const existing = await db.settings.toArray();
  if (existing.length > 0) {
    // Backfill any new fields added in later versions
    const s = existing[0];
    const patch: Partial<AppSettings> = {};
    if (s.abandonmentThresholdMs === undefined) patch.abandonmentThresholdMs = DEFAULT_SETTINGS.abandonmentThresholdMs;
    if (Object.keys(patch).length > 0) {
      await db.settings.update(s.id!, patch);
      return { ...s, ...patch };
    }
    return s;
  }

  const id = await db.settings.add({ ...DEFAULT_SETTINGS });
  return { ...DEFAULT_SETTINGS, id };
}

/** Get current settings (creates defaults if missing) */
export async function getSettings(): Promise<AppSettings> {
  return initSettings();
}

/** Partial update to settings */
export async function updateSettings(patch: Partial<AppSettings>): Promise<void> {
  const settings = await initSettings();
  await db.settings.update(settings.id!, patch);
}

// ---------------------------------------------------------------------------
// Retention policy
// ---------------------------------------------------------------------------

/** Delete data older than the configured retention window. Safe to run daily. */
export async function applyRetentionPolicy(): Promise<void> {
  const settings = await getSettings();
  if (settings.retentionDays === 0) return; // 0 = keep forever

  const cutoff = Date.now() - settings.retentionDays * 24 * 60 * 60 * 1000;

  // Only delete *closed* sessions — never purge open ones
  const oldSessions = await db.tabSessions
    .where('closedAt')
    .below(cutoff)
    .toArray();

  const oldIds = oldSessions
    .filter((s) => s.id !== undefined)
    .map((s) => s.id!);

  if (oldIds.length > 0) {
    await db.tabSessions.bulkDelete(oldIds);
    for (const sessionId of oldIds) {
      await db.timelineEvents.where('sessionId').equals(sessionId).delete();
    }
  }

  // Clean up orphaned events (e.g. from manually deleted sessions)
  await db.timelineEvents.where('timestamp').below(cutoff).delete();
}

// ---------------------------------------------------------------------------
// Query helpers used by analytics and UI pages
// ---------------------------------------------------------------------------

/** All sessions in a time range (inclusive) */
export async function getSessionsInRange(from: number, to: number): Promise<TabSession[]> {
  return db.tabSessions
    .where('openedAt')
    .between(from, to, true, true)
    .toArray();
}

/** All timeline events in a time range */
export async function getEventsInRange(from: number, to: number): Promise<TimelineEvent[]> {
  return db.timelineEvents
    .where('timestamp')
    .between(from, to, true, true)
    .toArray();
}

/** Sessions for a specific domain */
export async function getSessionsByDomain(domain: string): Promise<TabSession[]> {
  return db.tabSessions.where('domain').equals(domain).toArray();
}

/** Open sessions that haven't been active since `cutoffMs` */
export async function getForgottenSessions(cutoffMs: number): Promise<TabSession[]> {
  return db.tabSessions
    .where('status')
    .equals('open')
    .filter((s) => s.lastActiveAt < cutoffMs)
    .toArray();
}

/** Total active time across all sessions in a time range */
export async function getTotalActiveTimeInRange(from: number, to: number): Promise<number> {
  const sessions = await getSessionsInRange(from, to);
  return sessions.reduce((sum, s) => sum + s.activeDuration, 0);
}
