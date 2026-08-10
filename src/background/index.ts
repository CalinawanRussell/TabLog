/**
 * TabLog — Background Service Worker
 *
 * Core concept: Every browser tab has its own journey.
 * One TabJourney is created per Chrome tab. As the user navigates within
 * that tab, JourneyPage rows are appended — building the tab's story.
 *
 * Responsibilities:
 *  - Create a TabJourney when a tab opens
 *  - Append a JourneyPage on every URL navigation within a tab
 *  - Track active (focused) time per journey and per page
 *  - Mark journeys closed/abandoned when tabs are closed
 *  - Survive MV3 service worker restarts via DB + alarm-based flushing
 */

import {
  db,
  getSettings,
  initSettings,
  updateSettings,
  applyRetentionPolicy,
  clearAllData,
} from '../db/database';
import { categorize, extractDomain } from '../shared/categorizer';
import type {
  TabJourney,
  JourneyPage,
  JourneyStatus,
  ExtensionMessage,
  StatsResponse,
} from '../shared/types';

// ---------------------------------------------------------------------------
// In-memory state
// ---------------------------------------------------------------------------

/** tabId → DB journey id */
const journeyMap = new Map<number, number>();

/** tabId → current page order index (how many pages have been added) */
const pageOrderMap = new Map<number, number>();

/** Currently focused tabId */
let focusedTabId: number | null = null;

/** When the current focused tab became active */
let focusedSince: number | null = null;

/** Currently focused page id (for per-page active time) */
let focusedPageId: number | null = null;

// ---------------------------------------------------------------------------
// URL utilities
// ---------------------------------------------------------------------------

const SKIP_PREFIXES = [
  'chrome://', 'chrome-extension://', 'about:',
  'edge://', 'data:', 'javascript:', 'blob:',
];

function isTrackableUrl(url: string): boolean {
  if (!url) return false;
  return !SKIP_PREFIXES.some((p) => url.startsWith(p));
}

function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = '';
    return u.toString().replace(/\/$/, '');
  } catch {
    return url;
  }
}

// ---------------------------------------------------------------------------
// Tracking guard
// ---------------------------------------------------------------------------

async function isTrackingEnabled(domain: string): Promise<boolean> {
  const settings = await getSettings();
  if (settings.trackingPaused) return false;
  if (settings.excludedDomains.some((d) => domain === d || domain.endsWith('.' + d))) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Session group
// ---------------------------------------------------------------------------

async function getCurrentSessionGroupId(): Promise<string> {
  return new Promise((resolve) => {
    chrome.storage.session.get('currentGroupId', (result) => {
      if (result.currentGroupId) {
        resolve(result.currentGroupId as string);
      } else {
        const newId = `sg_${Date.now()}`;
        chrome.storage.session.set({ currentGroupId: newId });
        resolve(newId);
      }
    });
  });
}

// ---------------------------------------------------------------------------
// Journey lookup
// ---------------------------------------------------------------------------

async function getJourneyId(tabId: number): Promise<number | null> {
  if (journeyMap.has(tabId)) return journeyMap.get(tabId)!;

  const journey = await db.tabJourneys
    .where('tabId').equals(tabId)
    .filter((j) => j.status === 'active')
    .last();

  if (journey?.id !== undefined) {
    journeyMap.set(tabId, journey.id);
    // Restore page order from DB
    const pageCount = await db.journeyPages.where('journeyId').equals(journey.id).count();
    pageOrderMap.set(tabId, pageCount);
    return journey.id;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Active time flushing
// ---------------------------------------------------------------------------

async function flushActiveTime(): Promise<void> {
  if (focusedTabId === null || focusedSince === null) return;

  const journeyId = await getJourneyId(focusedTabId);
  if (journeyId === null) return;

  const now = Date.now();
  const elapsed = now - focusedSince;
  if (elapsed < 500) return;

  // Update journey total active time
  await db.tabJourneys.where('id').equals(journeyId).modify((j) => {
    j.activeDuration += elapsed;
    j.lastActiveAt = now;
  });

  // Update current page active time
  if (focusedPageId !== null) {
    await db.journeyPages.where('id').equals(focusedPageId).modify((p) => {
      p.activeDuration += elapsed;
    });
  }

  focusedSince = now;
}

// ---------------------------------------------------------------------------
// Journey creation
// ---------------------------------------------------------------------------

async function createJourney(
  tab: chrome.tabs.Tab,
  openerTabId?: number
): Promise<number | null> {
  const url = tab.url || tab.pendingUrl || '';
  if (!isTrackableUrl(url)) return null;

  const domain = extractDomain(url);
  if (!domain) return null;
  if (!(await isTrackingEnabled(domain))) return null;

  const now = Date.now();
  const sessionGroupId = await getCurrentSessionGroupId();
  const normalizedUrl  = normalizeUrl(url);
  const category       = categorize(domain, url, tab.title || '');

  let openerJourneyId: number | undefined;
  if (openerTabId !== undefined) {
    const oid = await getJourneyId(openerTabId);
    if (oid !== null) openerJourneyId = oid;
  }

  const journey: TabJourney = {
    tabId: tab.id!,
    status: 'active',
    openedAt: now,
    lastActiveAt: now,
    activeDuration: 0,
    pageCount: 0,
    currentUrl: normalizedUrl,
    currentTitle: tab.title || domain,
    currentDomain: domain,
    currentCategory: category,
    openerJourneyId,
    sessionGroupId,
  };

  const journeyId = await db.tabJourneys.add(journey);
  journeyMap.set(tab.id!, journeyId);
  pageOrderMap.set(tab.id!, 0);

  // Add the first page
  await addPage(journeyId, tab.id!, normalizedUrl, domain, tab.title || domain, category, 0, now);

  return journeyId;
}

// ---------------------------------------------------------------------------
// Page addition
// ---------------------------------------------------------------------------

async function addPage(
  journeyId: number,
  tabId: number,
  url: string,
  domain: string,
  title: string,
  category: ReturnType<typeof categorize>,
  order: number,
  visitedAt: number
): Promise<number> {
  const page: JourneyPage = {
    journeyId,
    tabId,
    order,
    url,
    domain,
    title,
    category,
    visitedAt,
    activeDuration: 0,
  };

  const pageId = await db.journeyPages.add(page);

  // Update journey current info and page count
  await db.tabJourneys.update(journeyId, {
    currentUrl: url,
    currentTitle: title,
    currentDomain: domain,
    currentCategory: category,
    pageCount: order + 1,
    lastActiveAt: visitedAt,
  });

  return pageId;
}

// ---------------------------------------------------------------------------
// Navigation within a tab (the core concept)
// ---------------------------------------------------------------------------

async function handleNavigation(
  tabId: number,
  newUrl: string,
  newTitle: string,
  _tab: chrome.tabs.Tab
): Promise<void> {
  const domain = extractDomain(newUrl);
  if (!domain || !(await isTrackingEnabled(domain))) return;

  const journeyId = await getJourneyId(tabId);
  if (journeyId === null) return;

  // Close the currently focused page's active time window
  if (focusedTabId === tabId) {
    await flushActiveTime();
  }

  // Mark previous page as left
  const prevPageCount = pageOrderMap.get(tabId) ?? 0;
  if (prevPageCount > 0) {
    const prevPages = await db.journeyPages
      .where('journeyId').equals(journeyId)
      .filter((p) => p.order === prevPageCount - 1)
      .toArray();
    if (prevPages.length > 0 && prevPages[0].id !== undefined) {
      await db.journeyPages.update(prevPages[0].id, { leftAt: Date.now() });
    }
  }

  // Add the new page
  const now      = Date.now();
  const order    = prevPageCount;
  const category = categorize(domain, newUrl, newTitle);
  const pageId   = await addPage(journeyId, tabId, normalizeUrl(newUrl), domain, newTitle || domain, category, order, now);

  pageOrderMap.set(tabId, order + 1);

  // If this is the focused tab, start tracking the new page
  if (focusedTabId === tabId) {
    focusedPageId = pageId;
    focusedSince  = now;
  }
}

// ---------------------------------------------------------------------------
// Service worker initialization
// ---------------------------------------------------------------------------

async function initialize(): Promise<void> {
  await initSettings();

  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id) continue;

    const existing = await getJourneyId(tab.id);
    if (existing !== null) continue;

    if (tab.url && isTrackableUrl(tab.url)) {
      const newId = await createJourney(tab);
      if (newId !== null) journeyMap.set(tab.id, newId);
    }
  }

  // Restore focus tracking
  const [focused] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (focused?.id) {
    focusedTabId  = focused.id;
    focusedSince  = Date.now();

    // Find the latest page for this tab
    const journeyId = await getJourneyId(focused.id);
    if (journeyId !== null) {
      const pages = await db.journeyPages
        .where('journeyId').equals(journeyId)
        .toArray();
      const lastPage = pages.sort((a, b) => b.order - a.order)[0];
      if (lastPage?.id !== undefined) focusedPageId = lastPage.id;
    }
  }

  await chrome.alarms.create('flush-active-time', { periodInMinutes: 0.5 });
  await chrome.alarms.create('retention-cleanup',  { periodInMinutes: 1440 });
}

// ---------------------------------------------------------------------------
// Chrome event listeners
// ---------------------------------------------------------------------------

chrome.runtime.onInstalled.addListener(() => { void initialize(); });

chrome.runtime.onStartup.addListener(() => {
  chrome.storage.session.remove('currentGroupId');
  void initialize();
});

// ---- Tab created ----
chrome.tabs.onCreated.addListener((tab) => {
  if (!tab.id) return;
  void (async () => {
    if (tab.url && isTrackableUrl(tab.url)) {
      const id = await createJourney(tab, tab.openerTabId);
      if (id !== null) journeyMap.set(tab.id!, id);
    }
  })();
});

// ---- Tab activated ----
chrome.tabs.onActivated.addListener(({ tabId }) => {
  void (async () => {
    await flushActiveTime();

    focusedTabId  = tabId;
    focusedSince  = Date.now();

    // Find the current page for this tab
    const journeyId = await getJourneyId(tabId);
    if (journeyId !== null) {
      await db.tabJourneys.where('id').equals(journeyId).modify((j) => {
        j.lastActiveAt = Date.now();
      });

      const pageOrder = (pageOrderMap.get(tabId) ?? 1) - 1;
      const pages = await db.journeyPages
        .where('journeyId').equals(journeyId)
        .filter((p) => p.order === pageOrder)
        .toArray();
      focusedPageId = pages[0]?.id ?? null;
    } else {
      focusedPageId = null;
    }
  })();
});

// ---- Tab updated ----
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const hasUrl   = !!changeInfo.url;
  const hasTitle = !!changeInfo.title;
  const isDone   = changeInfo.status === 'complete';

  if (!hasUrl && !hasTitle && !isDone) return;
  if (!tab.url || !isTrackableUrl(tab.url)) return;

  void (async () => {
    const domain = extractDomain(tab.url!);
    if (!domain || !(await isTrackingEnabled(domain))) return;

    const journeyId = await getJourneyId(tabId);

    // New URL navigation within the tab
    if (hasUrl) {
      const normalizedNew = normalizeUrl(tab.url!);

      if (journeyId !== null) {
        // Get current page url to check if this is actually a new page
        const currentOrder = (pageOrderMap.get(tabId) ?? 1) - 1;
        const currentPages = await db.journeyPages
          .where('journeyId').equals(journeyId)
          .filter((p) => p.order === currentOrder)
          .toArray();
        const currentPage = currentPages[0];

        // Only add a new page if the URL actually changed
        if (!currentPage || normalizeUrl(currentPage.url) !== normalizedNew) {
          await handleNavigation(tabId, tab.url!, tab.title || domain, tab);
        }
      } else {
        // Journey doesn't exist yet — create it
        const newId = await createJourney(tab, tab.openerTabId);
        if (newId !== null) journeyMap.set(tabId, newId);
      }
      return;
    }

    // Title update on same URL
    if (hasTitle && journeyId !== null) {
      const currentOrder = (pageOrderMap.get(tabId) ?? 1) - 1;
      await db.tabJourneys.update(journeyId, { currentTitle: changeInfo.title! });
      // Update the current page's title too
      const pages = await db.journeyPages
        .where('journeyId').equals(journeyId)
        .filter((p) => p.order === currentOrder)
        .toArray();
      if (pages[0]?.id !== undefined) {
        await db.journeyPages.update(pages[0].id, { title: changeInfo.title! });
      }
    }

    // Page finished loading — create journey if we missed onCreated
    if (isDone && journeyId === null && tab.url && isTrackableUrl(tab.url)) {
      const newId = await createJourney(tab, tab.openerTabId);
      if (newId !== null) {
        journeyMap.set(tabId, newId);
        if (focusedTabId === tabId) focusedSince = Date.now();
      }
    }
  })();
});

// ---- Tab removed ----
chrome.tabs.onRemoved.addListener((tabId) => {
  void (async () => {
    await flushActiveTime();

    const journeyId = await getJourneyId(tabId);
    if (journeyId !== null) {
      const journey = await db.tabJourneys.get(journeyId);
      const now     = Date.now();

      let status: JourneyStatus = 'closed';
      if (journey) {
        const settings  = await getSettings();
        const tooShort  = journey.activeDuration < settings.abandonmentThresholdMs;
        const wasOldEnough = now - journey.openedAt > 60_000;
        if (tooShort && wasOldEnough) status = 'abandoned';
      }

      await db.tabJourneys.update(journeyId, { closedAt: now, status });

      // Mark last page as left
      const lastOrder = (pageOrderMap.get(tabId) ?? 1) - 1;
      const lastPages = await db.journeyPages
        .where('journeyId').equals(journeyId)
        .filter((p) => p.order === lastOrder)
        .toArray();
      if (lastPages[0]?.id !== undefined) {
        await db.journeyPages.update(lastPages[0].id, { leftAt: now });
      }
    }

    journeyMap.delete(tabId);
    pageOrderMap.delete(tabId);

    if (focusedTabId === tabId) {
      focusedTabId  = null;
      focusedSince  = null;
      focusedPageId = null;
    }
  })();
});

// ---- Window focus changed ----
chrome.windows.onFocusChanged.addListener((windowId) => {
  void (async () => {
    if (windowId === chrome.windows.WINDOW_ID_NONE) {
      await flushActiveTime();
      focusedSince = null;
      return;
    }

    await flushActiveTime();

    const [activeTab] = await chrome.tabs.query({ active: true, windowId });
    if (activeTab?.id) {
      if (focusedTabId !== activeTab.id) {
        focusedTabId  = activeTab.id;
        focusedSince  = Date.now();
        const journeyId = await getJourneyId(activeTab.id);
        if (journeyId !== null) {
          const pageOrder = (pageOrderMap.get(activeTab.id) ?? 1) - 1;
          const pages = await db.journeyPages
            .where('journeyId').equals(journeyId)
            .filter((p) => p.order === pageOrder)
            .toArray();
          focusedPageId = pages[0]?.id ?? null;
        }
      }
    }
  })();
});

// ---------------------------------------------------------------------------
// Alarms
// ---------------------------------------------------------------------------

chrome.alarms.onAlarm.addListener((alarm) => {
  void (async () => {
    if (alarm.name === 'flush-active-time') {
      await flushActiveTime();
    } else if (alarm.name === 'retention-cleanup') {
      await applyRetentionPolicy();
    }
  })();
});

// ---------------------------------------------------------------------------
// Message handler
// ---------------------------------------------------------------------------

chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, _sender, sendResponse: (r: unknown) => void) => {
    void (async () => {
      try {
        switch (message.type) {
          case 'PING':
            sendResponse({ ok: true });
            break;

          case 'FLUSH':
            await flushActiveTime();
            sendResponse({ ok: true });
            break;

          case 'GET_STATS': {
            await flushActiveTime();

            const todayStart = new Date();
            todayStart.setHours(0, 0, 0, 0);
            const todayTs = todayStart.getTime();

            const [activeJourneys, todayPages, recentJourneys, settings, todayJourneys] =
              await Promise.all([
                db.tabJourneys.where('status').equals('active').toArray(),
                db.journeyPages.where('visitedAt').aboveOrEqual(todayTs).count(),
                db.tabJourneys.orderBy('lastActiveAt').reverse().limit(10).toArray(),
                getSettings(),
                db.tabJourneys.where('openedAt').aboveOrEqual(todayTs).toArray(),
              ]);

            const todayActiveMs = todayJourneys.reduce((sum, j) => sum + j.activeDuration, 0);

            const response: StatsResponse = {
              activeJourneyCount: activeJourneys.length,
              todayPageCount:     todayPages,
              todayActiveMs,
              recentJourneys,
              trackingPaused:     settings.trackingPaused,
            };
            sendResponse(response);
            break;
          }

          case 'OPEN_DASHBOARD':
            await chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
            sendResponse({ ok: true });
            break;

          case 'PAUSE_TRACKING':
            await flushActiveTime();
            await updateSettings({ trackingPaused: true });
            focusedSince = null;
            sendResponse({ ok: true });
            break;

          case 'RESUME_TRACKING':
            await updateSettings({ trackingPaused: false });
            if (focusedTabId !== null) focusedSince = Date.now();
            sendResponse({ ok: true });
            break;

          case 'UPDATE_SETTINGS': {
            const patch = (message.payload ?? {}) as Partial<import('../shared/types').AppSettings>;
            await updateSettings(patch);
            if (patch.trackingPaused === true) {
              await flushActiveTime();
              focusedSince = null;
            } else if (patch.trackingPaused === false) {
              if (focusedTabId !== null) focusedSince = Date.now();
            }
            sendResponse({ ok: true });
            break;
          }

          case 'CLEAR_DATA':
            await flushActiveTime();
            await clearAllData();
            journeyMap.clear();
            pageOrderMap.clear();
            focusedTabId  = null;
            focusedSince  = null;
            focusedPageId = null;
            sendResponse({ ok: true });
            break;

          default:
            sendResponse({ error: 'Unknown message type' });
        }
      } catch (err) {
        console.error('[TabLog] Message error:', err);
        sendResponse({ error: String(err) });
      }
    })();
    return true;
  }
);
