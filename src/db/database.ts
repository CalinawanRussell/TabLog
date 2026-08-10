import Dexie, { type Table } from 'dexie';
import type { TabJourney, JourneyPage, AppSettings } from '../shared/types';

/**
 * TabLog — local IndexedDB database.
 * All data stays on the user's device. No remote calls ever happen here.
 *
 * Schema v3 — complete rewrite for per-tab journey model.
 *   tabJourneys  — one row per Chrome tab (its full lifetime)
 *   journeyPages — one row per URL navigated within a tab
 *   settings     — single-row app configuration
 */
class TabLogDB extends Dexie {
  tabJourneys!: Table<TabJourney, number>;
  journeyPages!: Table<JourneyPage, number>;
  settings!: Table<AppSettings, number>;

  constructor() {
    super('TabLog');

    this.version(1).stores({
      tabJourneys:  '++id, tabId, status, openedAt, closedAt, lastActiveAt, currentDomain, currentCategory, sessionGroupId, openerJourneyId',
      journeyPages: '++id, journeyId, tabId, order, domain, visitedAt, category',
      settings:     '++id',
    });
  }
}

export const db = new TabLogDB();

// ---------------------------------------------------------------------------
// Settings helpers
// ---------------------------------------------------------------------------

const DEFAULT_SETTINGS: Omit<AppSettings, 'id'> = {
  trackingPaused: false,
  excludedDomains: [],
  retentionDays: 90,
  abandonmentThresholdMs: 10_000,
  forgottenTabThresholdDays: 7,
  installedAt: Date.now(),
};

export async function initSettings(): Promise<AppSettings> {
  const existing = await db.settings.toArray();
  if (existing.length > 0) {
    const s = existing[0];
    const patch: Partial<AppSettings> = {};
    if (s.abandonmentThresholdMs === undefined)
      patch.abandonmentThresholdMs = DEFAULT_SETTINGS.abandonmentThresholdMs;
    if (s.forgottenTabThresholdDays === undefined)
      patch.forgottenTabThresholdDays = DEFAULT_SETTINGS.forgottenTabThresholdDays;
    if (s.retentionDays === undefined)
      patch.retentionDays = DEFAULT_SETTINGS.retentionDays;
    if (s.excludedDomains === undefined)
      patch.excludedDomains = DEFAULT_SETTINGS.excludedDomains;
    if (Object.keys(patch).length > 0) {
      await db.settings.update(s.id!, patch);
      return { ...s, ...patch };
    }
    return s;
  }
  const id = await db.settings.add({ ...DEFAULT_SETTINGS, installedAt: Date.now() });
  return { ...DEFAULT_SETTINGS, id };
}

export async function getSettings(): Promise<AppSettings> {
  return initSettings();
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<void> {
  const settings = await initSettings();
  await db.settings.update(settings.id!, patch);
}

// ---------------------------------------------------------------------------
// Retention policy
// ---------------------------------------------------------------------------

export async function applyRetentionPolicy(): Promise<void> {
  const settings = await getSettings();
  if (settings.retentionDays === 0) return;

  const cutoff = Date.now() - settings.retentionDays * 24 * 60 * 60 * 1000;

  const oldJourneys = await db.tabJourneys
    .where('closedAt')
    .below(cutoff)
    .toArray();

  const oldIds = oldJourneys
    .filter((j) => j.id !== undefined)
    .map((j) => j.id!);

  if (oldIds.length > 0) {
    await db.tabJourneys.bulkDelete(oldIds);
    for (const journeyId of oldIds) {
      await db.journeyPages.where('journeyId').equals(journeyId).delete();
    }
  }
}

export async function clearAllData(): Promise<void> {
  await db.tabJourneys.clear();
  await db.journeyPages.clear();
}
