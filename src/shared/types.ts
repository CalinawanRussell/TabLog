// Core data types for TabLog
// All data is stored locally in IndexedDB — never sent to any server.

export type JourneyStatus = 'active' | 'closed' | 'abandoned';

export type TabCategory =
  | 'development'
  | 'research'
  | 'education'
  | 'shopping'
  | 'entertainment'
  | 'social'
  | 'productivity'
  | 'news'
  | 'other';

/**
 * Represents a single browser tab's lifetime.
 * One TabJourney is created when a tab opens and lives until the tab is closed.
 * It owns an ordered list of JourneyPage records — one per URL navigated to.
 */
export interface TabJourney {
  id?: number;              // IndexedDB auto-increment key
  tabId: number;            // Chrome tab ID (recycled across browser sessions)
  status: JourneyStatus;
  openedAt: number;         // Unix ms — when the tab was first opened
  closedAt?: number;        // Set when the tab is closed
  lastActiveAt: number;     // Last time this tab was the focused tab
  activeDuration: number;   // Total ms this tab was the focused tab
  pageCount: number;        // Number of pages visited (denormalized from JourneyPage count)
  currentUrl: string;       // The tab's current URL
  currentTitle: string;     // The tab's current page title
  currentDomain: string;    // The tab's current domain
  currentCategory: TabCategory;
  openerJourneyId?: number; // DB id of the journey that opened this tab (if any)
  sessionGroupId?: string;  // Groups tabs opened in the same browser session
}

/**
 * A single page visited within a tab's journey.
 * Ordered by `order` (ascending). The last page is the current/final page.
 */
export interface JourneyPage {
  id?: number;
  journeyId: number;        // FK → TabJourney.id
  tabId: number;
  order: number;            // 0-indexed position in the journey
  url: string;
  domain: string;
  title: string;
  category: TabCategory;
  categoryOverride?: TabCategory;
  visitedAt: number;        // Unix ms — when the user navigated to this page
  leftAt?: number;          // When the user navigated away (undefined = current page)
  activeDuration: number;   // Active time spent on this specific page
}

/**
 * Settings stored locally.
 */
export interface AppSettings {
  id?: number;
  trackingPaused: boolean;
  excludedDomains: string[];
  retentionDays: number;                // 7 | 30 | 90 | 0 (forever)
  abandonmentThresholdMs: number;       // ms of active time below which a tab is "abandoned"
  forgottenTabThresholdDays: number;    // days of inactivity before a tab shows in Cleanup
  installedAt: number;
}

/**
 * Message types between service worker ↔ UI.
 */
export interface ExtensionMessage {
  type:
    | 'GET_STATS'
    | 'OPEN_DASHBOARD'
    | 'PAUSE_TRACKING'
    | 'RESUME_TRACKING'
    | 'UPDATE_SETTINGS'
    | 'CLEAR_DATA'
    | 'FLUSH'
    | 'PING';
  payload?: unknown;
}

export interface StatsResponse {
  activeJourneyCount: number;
  todayPageCount: number;
  todayActiveMs: number;
  recentJourneys: TabJourney[];
  trackingPaused: boolean;
}
