/**
 * TabLog — query layer
 * All reads go through here. Pages import from this file, not directly from Dexie.
 */

import { db, getSettings } from './database';
import type { TabJourney, JourneyPage, TabCategory } from '../shared/types';

// ---------------------------------------------------------------------------
// Journey queries
// ---------------------------------------------------------------------------

/** All active journeys (open tabs), sorted most-recently-active first */
export async function queryActiveJourneys(): Promise<TabJourney[]> {
  return db.tabJourneys
    .where('status')
    .equals('active')
    .toArray()
    .then((rows) => rows.sort((a, b) => b.lastActiveAt - a.lastActiveAt));
}

/** All closed/abandoned journeys, sorted newest first */
export async function queryPastJourneys(filters?: {
  search?: string;
  category?: TabCategory;
  domain?: string;
}): Promise<TabJourney[]> {
  let journeys = await db.tabJourneys
    .where('status')
    .anyOf(['closed', 'abandoned'])
    .toArray();

  if (filters?.search) {
    const q = filters.search.toLowerCase();
    journeys = journeys.filter(
      (j) =>
        j.currentTitle.toLowerCase().includes(q) ||
        j.currentDomain.includes(q) ||
        j.currentUrl.toLowerCase().includes(q)
    );
  }

  if (filters?.category) {
    journeys = journeys.filter((j) => j.currentCategory === filters.category);
  }

  if (filters?.domain) {
    journeys = journeys.filter((j) => j.currentDomain === filters.domain);
  }

  return journeys.sort((a, b) => b.openedAt - a.openedAt);
}

/** All journeys (active + past), for search */
export async function queryAllJourneys(filters?: {
  search?: string;
  category?: TabCategory;
}): Promise<TabJourney[]> {
  let journeys = await db.tabJourneys.toArray();

  if (filters?.search) {
    const q = filters.search.toLowerCase();
    journeys = journeys.filter(
      (j) =>
        j.currentTitle.toLowerCase().includes(q) ||
        j.currentDomain.includes(q) ||
        j.currentUrl.toLowerCase().includes(q)
    );
  }

  if (filters?.category) {
    journeys = journeys.filter((j) => j.currentCategory === filters.category);
  }

  return journeys.sort((a, b) => b.lastActiveAt - a.lastActiveAt);
}

/** Single journey by id */
export async function getJourneyById(id: number): Promise<TabJourney | undefined> {
  return db.tabJourneys.get(id);
}

// ---------------------------------------------------------------------------
// Journey page queries
// ---------------------------------------------------------------------------

/** All pages for a specific journey, in order */
export async function queryJourneyPages(journeyId: number): Promise<JourneyPage[]> {
  return db.journeyPages
    .where('journeyId')
    .equals(journeyId)
    .sortBy('order');
}

// ---------------------------------------------------------------------------
// Overview stats
// ---------------------------------------------------------------------------

export interface OverviewStats {
  activeJourneys: number;
  todayJourneys: number;
  todayPageCount: number;
  todayActiveMs: number;
  totalJourneys: number;
  totalPageCount: number;
  totalActiveMs: number;
  avgPagesPerJourney: number;
  abandonedCount: number;
}

export async function queryOverviewStats(): Promise<OverviewStats> {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayTs = todayStart.getTime();

  const [allJourneys, todayPages, totalPages] = await Promise.all([
    db.tabJourneys.toArray(),
    db.journeyPages.where('visitedAt').aboveOrEqual(todayTs).count(),
    db.journeyPages.count(),
  ]);

  const active    = allJourneys.filter((j) => j.status === 'active');
  const today     = allJourneys.filter((j) => j.openedAt >= todayTs);
  const abandoned = allJourneys.filter((j) => j.status === 'abandoned');

  const todayMs   = today.reduce((sum, j) => sum + j.activeDuration, 0);
  const totalMs   = allJourneys.reduce((sum, j) => sum + j.activeDuration, 0);
  const totalCount = allJourneys.length;

  return {
    activeJourneys:    active.length,
    todayJourneys:     today.length,
    todayPageCount:    todayPages,
    todayActiveMs:     todayMs,
    totalJourneys:     totalCount,
    totalPageCount:    totalPages,
    totalActiveMs:     totalMs,
    avgPagesPerJourney: totalCount > 0 ? Math.round(totalPages / totalCount) : 0,
    abandonedCount:    abandoned.length,
  };
}

// ---------------------------------------------------------------------------
// Tab Hoarding Score
// ---------------------------------------------------------------------------

export interface HoardingScore {
  score: number;           // 0–100
  activeCount: number;
  staleCount: number;      // active but not visited in 7+ days
  deepJourneyCount: number; // journeys with 5+ pages
  reasons: string[];
}

export async function queryHoardingScore(): Promise<HoardingScore> {
  const settings = await getSettings();
  const staleCutoff = Date.now() - 7 * 86_400_000;

  const active = await db.tabJourneys
    .where('status')
    .equals('active')
    .toArray();

  const stale = active.filter((j) => j.lastActiveAt < staleCutoff);
  const deep  = active.filter((j) => j.pageCount >= 5);

  const reasons: string[] = [];
  let score = 0;

  // Too many open tabs
  if (active.length > 30) { score += 30; reasons.push(`${active.length} open tabs`); }
  else if (active.length > 15) { score += 15; reasons.push(`${active.length} open tabs`); }
  else if (active.length > 8) { score += 8; }

  // Stale tabs
  if (stale.length > 10) { score += 30; reasons.push(`${stale.length} tabs inactive for 7+ days`); }
  else if (stale.length > 5) { score += 15; reasons.push(`${stale.length} tabs inactive for 7+ days`); }
  else if (stale.length > 0) { score += 5; }

  // Deep journeys (long chains that were never resolved)
  if (deep.length > 5) { score += 20; reasons.push(`${deep.length} journeys with 5+ pages`); }
  else if (deep.length > 2) { score += 10; }

  // Abandonment-heavy history
  const recentClosed = await db.tabJourneys
    .where('status').anyOf(['closed', 'abandoned'])
    .toArray()
    .then((j) => j.filter((x) => (x.closedAt ?? 0) > Date.now() - 7 * 86_400_000));

  const recentAbandoned = recentClosed.filter((j) => j.status === 'abandoned');
  if (recentClosed.length > 0) {
    const abandonRate = recentAbandoned.length / recentClosed.length;
    if (abandonRate > 0.5) { score += 20; reasons.push(`${Math.round(abandonRate * 100)}% abandonment rate`); }
    else if (abandonRate > 0.3) { score += 10; }
  }

  // Cap at 100 and suppress settings warning (not relevant here)
  void settings;

  return {
    score: Math.min(score, 100),
    activeCount: active.length,
    staleCount: stale.length,
    deepJourneyCount: deep.length,
    reasons,
  };
}
