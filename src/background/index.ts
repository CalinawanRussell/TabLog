/**
 * Tab Archaeology — Background Service Worker (Phase 2)
 *
 * Responsibilities:
 *  - Track full tab lifecycle: create, activate, update, close
 *  - Accurately measure active (focused) time per session
 *  - Detect revisits vs. first-visits
 *  - Group related tabs via sessionGroupId
 *  - Track opener relationships (which tab spawned which)
 *  - Guard against duplicate events
 *  - Survive MV3 service worker restarts gracefully
 *  - Periodic active-time flush so no data is lost on sudden SW termination
 *
 * MV3 note: The service worker can be killed at any time by Chrome.
 * We guard against this by:
 *   1. Flushing activeDuration on every meaningful event (not just shutdown)
 *   2. A periodic alarm that flushes every 30 seconds while a tab is active
 *   3. Rebuilding in-memory state from IndexedDB on every restart
 */

import {
  db,
  getSettings,
  initSettings,
  applyRetentionPolicy,
} from '../db/database';
import { categorize, extractDomain } from '../shared/categorizer';
import type {
  TabSession,
  TimelineEvent,
  TabStatus,
  ExtensionMessage,
  StatsResponse,
} from '../shared/types';

// ---------------------------------------------------------------------------
// In-memory state — rebuilt from DB on every SW restart
// ---------------------------------------------------------------------------

/** tabId → DB session id, for currently open tabs */
const activeSessionMap = new Map<number, number>();

/** Currently focused tabId */
let focusedTabId: number | null = null;

/** Timestamp when the current focused tab became active */
let focusedSince: number | null = null;

/**
 * Dedup guard: tracks the last event type recorded per session.
 * Prevents recording identical consecutive events (e.g. double-activation).
 */
const lastEventType = new Map<number, string>();

// ---------------------------------------------------------------------------
// URL / domain utilities
// ---------------------------------------------------------------------------

const SKIP_PREFIXES = [
  'chrome://',
  'chrome-extension://',
  'about:',
  'edge://',
  'data:',
  'javascript:',
  'blob:',
];

function isTrackableUrl(url: string): boolean {
  if (!url) return false;
  return !SKIP_PREFIXES.some((p) => url.startsWith(p));
}

/**
 * Normalize a URL for comparison purposes.
 * Strips trailing slashes and common redundant params.
 */
function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    // Remove fragment — fragments don't represent different pages
    u.hash = '';
    // Normalize trailing slash on bare paths
    if (u.pathname === '/') u.pathname = '/';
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
  if (
    settings.excludedDomains.some(
      (d) => domain === d || domain.endsWith('.' + d)
    )
  )
    return false;
  return true;
}

// ---------------------------------------------------------------------------
// Event recording with dedup
// ---------------------------------------------------------------------------

async function recordEvent(
  event: Omit<TimelineEvent, 'id'>,
  allowDuplicate = false
): Promise<void> {
  const dedupKey = `${event.sessionId}:${event.type}`;

  if (!allowDuplicate && lastEventType.get(event.sessionId) === event.type) {
    return;
  }

  await db.timelineEvents.add(event);
  lastEventType.set(event.sessionId, dedupKey);
}

// ---------------------------------------------------------------------------
// Active time flushing
// ---------------------------------------------------------------------------

/**
 * Write the elapsed active time for the currently focused tab to DB.
 * Called before every focus change and on the periodic flush alarm.
 * Safe to call even if nothing is focused.
 */
async function flushActiveTime(): Promise<void> {
  if (focusedTabId === null || focusedSince === null) return;

  const sessionId = await getSessionId(focusedTabId);
  if (sessionId === null) return;

  const now = Date.now();
  const elapsed = now - focusedSince;

  // Ignore sub-second noise
  if (elapsed < 500) return;

  await db.tabSessions.where('id').equals(sessionId).modify((s) => {
    s.activeDuration += elapsed;
    s.lastActiveAt = now;
  });

  // Reset the clock — next flush measures from now
  focusedSince = now;
}

// ---------------------------------------------------------------------------
// Session group ID
// ---------------------------------------------------------------------------

/**
 * Generate a session group ID.
 * All tabs opened within the same "browsing session" share this ID.
 * A new group starts when Chrome is launched (onStartup).
 * We persist the current group ID in chrome.storage.session (cleared on restart).
 */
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
// Session lookup
// ---------------------------------------------------------------------------

/**
 * Get the DB session id for a tab from in-memory map.
 * If the map is stale (SW restarted), falls back to a DB query.
 */
async function getSessionId(tabId: number): Promise<number | null> {
  if (activeSessionMap.has(tabId)) {
    return activeSessionMap.get(tabId)!;
  }

  // SW restart recovery — find most recent open session for this tabId
  const session = await db.tabSessions
    .where('tabId')
    .equals(tabId)
    .filter((s) => s.status === 'open')
    .last();

  if (session?.id !== undefined) {
    activeSessionMap.set(tabId, session.id);
    return session.id;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Session creation
// ---------------------------------------------------------------------------

async function createSession(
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

  // Resolve opener session id if we know the opener tab
  let openerSessionId: number | undefined;
  if (openerTabId !== undefined) {
    const oSessionId = await getSessionId(openerTabId);
    if (oSessionId !== null) openerSessionId = oSessionId;
  }

  const session: TabSession = {
    tabId: tab.id!,
    url: normalizeUrl(url),
    domain,
    title: tab.title || domain,
    openedAt: now,
    lastActiveAt: now,
    activeDuration: 0,
    visitCount: 0,
    status: 'open',
    category: categorize(domain, url, tab.title || ''),
    sessionGroupId,
    openerSessionId,
    openerTabId,
  };

  const sessionId = await db.tabSessions.add(session);

  await recordEvent(
    {
      sessionId,
      tabId: tab.id!,
      type: 'tab_opened',
      timestamp: now,
      url: session.url,
      title: session.title,
      metadata: openerTabId !== undefined ? { openerTabId, openerSessionId } : undefined,
    },
    true // always record the open event even if it's the "same" type
  );

  return sessionId;
}

// ---------------------------------------------------------------------------
// Service worker initialization
// ---------------------------------------------------------------------------

async function initialize(): Promise<void> {
  await initSettings();

  // Rebuild in-memory map from any tabs Chrome already has open
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id) continue;

    const existing = await getSessionId(tab.id);
    if (existing !== null) {
      activeSessionMap.set(tab.id, existing);
      continue;
    }

    // This tab was open before the extension was installed (or DB was cleared)
    if (tab.url && isTrackableUrl(tab.url)) {
      const newId = await createSession(tab);
      if (newId !== null) activeSessionMap.set(tab.id, newId);
    }
  }

  // Restore focus tracking
  const [focused] = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });
  if (focused?.id) {
    focusedTabId = focused.id;
    focusedSince = Date.now();
  }

  // Periodic flush alarm — guards against data loss on SW termination
  // Chrome may clear existing alarms; re-create idempotently.
  await chrome.alarms.create('flush-active-time', { periodInMinutes: 0.5 }); // every 30s
  await chrome.alarms.create('retention-cleanup', { periodInMinutes: 1440 }); // daily
}

// ---------------------------------------------------------------------------
// Chrome event listeners
// ---------------------------------------------------------------------------

chrome.runtime.onInstalled.addListener(() => {
  void initialize();
});

chrome.runtime.onStartup.addListener(() => {
  // New browser session — create a new session group
  chrome.storage.session.remove('currentGroupId');
  void initialize();
});

// ---- Tab created ----
chrome.tabs.onCreated.addListener((tab) => {
  if (!tab.id) return;

  // chrome.tabs.onCreated fires with minimal info — URL may be empty.
  // We record the opener relationship here if available, and let
  // onUpdated fill in the URL/title once the page starts loading.
  const openerTabId = tab.openerTabId;

  void (async () => {
    // Only create session now if we already have a URL
    if (tab.url && isTrackableUrl(tab.url)) {
      const sessionId = await createSession(tab, openerTabId);
      if (sessionId !== null) activeSessionMap.set(tab.id!, sessionId);
    }
    // Otherwise wait for onUpdated to fire with a real URL
  })();
});

// ---- Tab activated ----
chrome.tabs.onActivated.addListener(({ tabId, windowId: _windowId }) => {
  void (async () => {
    await flushActiveTime();

    // Record deactivation on the previously focused tab
    if (focusedTabId !== null && focusedTabId !== tabId) {
      const prevId = await getSessionId(focusedTabId);
      if (prevId !== null) {
        await recordEvent({
          sessionId: prevId,
          tabId: focusedTabId,
          type: 'tab_deactivated',
          timestamp: Date.now(),
        });
      }
    }

    focusedTabId = tabId;
    focusedSince = Date.now();

    const sessionId = await getSessionId(tabId);
    if (sessionId !== null) {
      // Increment visitCount — this is a revisit if visitCount was already > 0
      await db.tabSessions.where('id').equals(sessionId).modify((s) => {
        s.visitCount += 1;
        s.lastActiveAt = Date.now();
      });

      await recordEvent({
        sessionId,
        tabId,
        type: 'tab_activated',
        timestamp: Date.now(),
      });
    }
  })();
});

// ---- Tab updated ----
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  // We care about URL changes and title changes.
  // status === 'complete' without a URL change is just a reload — handle it.
  const hasUrl = !!changeInfo.url;
  const hasTitle = !!changeInfo.title;
  const isComplete = changeInfo.status === 'complete';

  if (!hasUrl && !hasTitle && !isComplete) return;
  if (!tab.url || !isTrackableUrl(tab.url)) return;

  void (async () => {
    const domain = extractDomain(tab.url!);
    if (!domain || !(await isTrackingEnabled(domain))) return;

    const sessionId = await getSessionId(tabId);

    // ---- URL navigation: close old session, open new one ----
    if (hasUrl && sessionId !== null) {
      const existing = await db.tabSessions.get(sessionId);
      const normalizedNew = normalizeUrl(tab.url!);

      if (existing && normalizeUrl(existing.url) !== normalizedNew) {
        await flushActiveTime();

        const now = Date.now();
        const settings = await getSettings();
        const wasAbandoned =
          existing.activeDuration < settings.abandonmentThresholdMs &&
          now - existing.openedAt > 60_000;

        await db.tabSessions.update(sessionId, {
          closedAt: now,
          status: (wasAbandoned ? 'abandoned' : 'closed') as TabStatus,
        });

        await recordEvent(
          {
            sessionId,
            tabId,
            type: 'tab_closed',
            timestamp: now,
            metadata: { reason: 'navigation', nextUrl: normalizedNew },
          },
          true
        );

        activeSessionMap.delete(tabId);

        const newSessionId = await createSession(tab, tab.openerTabId);
        if (newSessionId !== null) {
          activeSessionMap.set(tabId, newSessionId);
          // Reset focus clock if this is the active tab
          if (focusedTabId === tabId) focusedSince = Date.now();
        }
        return;
      }
    }

    // ---- Title update on the same URL ----
    if (hasTitle && sessionId !== null) {
      await db.tabSessions.update(sessionId, { title: changeInfo.title! });
    }

    // ---- Page finished loading — create session if we missed onCreated ----
    if (isComplete && sessionId === null && tab.url && isTrackableUrl(tab.url)) {
      const newSessionId = await createSession(tab, tab.openerTabId);
      if (newSessionId !== null) {
        activeSessionMap.set(tabId, newSessionId);
        if (focusedTabId === tabId) focusedSince = Date.now();
      }
    }
  })();
});

// ---- Tab removed ----
chrome.tabs.onRemoved.addListener((tabId, { isWindowClosing }) => {
  void (async () => {
    await flushActiveTime();

    const sessionId = await getSessionId(tabId);
    if (sessionId !== null) {
      const session = await db.tabSessions.get(sessionId);
      const now = Date.now();

      let status: TabStatus = 'closed';
      if (session) {
        const settings = await getSettings();
        const tooShort = session.activeDuration < settings.abandonmentThresholdMs;
        const wasOpen = now - session.openedAt > 60_000;
        if (tooShort && wasOpen) status = 'abandoned';
      }

      await db.tabSessions.update(sessionId, {
        closedAt: now,
        status,
      });

      await recordEvent(
        {
          sessionId,
          tabId,
          type: 'tab_closed',
          timestamp: now,
          metadata: { isWindowClosing },
        },
        true
      );

      activeSessionMap.delete(tabId);
      lastEventType.delete(sessionId);
    }

    if (focusedTabId === tabId) {
      focusedTabId = null;
      focusedSince = null;
    }
  })();
});

// ---- Window focus changed ----
chrome.windows.onFocusChanged.addListener((windowId) => {
  void (async () => {
    if (windowId === chrome.windows.WINDOW_ID_NONE) {
      // Browser lost focus entirely
      await flushActiveTime();
      focusedSince = null;

      if (focusedTabId !== null) {
        const sessionId = await getSessionId(focusedTabId);
        if (sessionId !== null) {
          await recordEvent({
            sessionId,
            tabId: focusedTabId,
            type: 'window_focus_lost',
            timestamp: Date.now(),
          });
        }
      }
      return;
    }

    await flushActiveTime();

    const [activeTab] = await chrome.tabs.query({ active: true, windowId });
    if (activeTab?.id) {
      // Record focus gained if this is a different tab
      if (focusedTabId !== activeTab.id) {
        const sessionId = await getSessionId(activeTab.id);
        if (sessionId !== null) {
          await recordEvent({
            sessionId,
            tabId: activeTab.id,
            type: 'window_focus_gained',
            timestamp: Date.now(),
          });
        }
      }

      focusedTabId = activeTab.id;
      focusedSince = Date.now();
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
// Message handler — popup and dashboard communication
// ---------------------------------------------------------------------------

chrome.runtime.onMessage.addListener(
  (
    message: ExtensionMessage,
    _sender,
    sendResponse: (response: unknown) => void
  ) => {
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

            const [
              openTabs,
              todayEventCount,
              recentSessions,
              settings,
              todaySessions,
            ] = await Promise.all([
              chrome.tabs.query({}),
              db.timelineEvents
                .where('timestamp')
                .aboveOrEqual(todayTs)
                .count(),
              db.tabSessions
                .orderBy('lastActiveAt')
                .reverse()
                .limit(10)
                .toArray(),
              getSettings(),
              db.tabSessions
                .where('openedAt')
                .aboveOrEqual(todayTs)
                .toArray(),
            ]);

            const todayActiveMs = todaySessions.reduce(
              (sum, s) => sum + s.activeDuration,
              0
            );

            const response: StatsResponse = {
              openTabCount: openTabs.length,
              todayEventCount,
              todayActiveMs,
              recentSessions,
              trackingPaused: settings.trackingPaused,
            };
            sendResponse(response);
            break;
          }

          case 'OPEN_DASHBOARD':
            await chrome.tabs.create({
              url: chrome.runtime.getURL('dashboard.html'),
            });
            sendResponse({ ok: true });
            break;

          case 'PAUSE_TRACKING':
            await flushActiveTime();
            await db.settings.toCollection().modify({ trackingPaused: true });
            sendResponse({ ok: true });
            break;

          case 'RESUME_TRACKING':
            await db.settings.toCollection().modify({ trackingPaused: false });
            // Restart focus clock
            if (focusedTabId !== null) focusedSince = Date.now();
            sendResponse({ ok: true });
            break;

          default:
            sendResponse({ error: 'Unknown message type' });
        }
      } catch (err) {
        console.error('[Tab Archaeology] Message error:', err);
        sendResponse({ error: String(err) });
      }
    })();

    return true; // keep message channel open for async response
  }
);
