// Core data types for Tab Archaeology
// All data is stored locally in IndexedDB — never sent to any server.

export type TabStatus = 'open' | 'closed' | 'abandoned' | 'forgotten';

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

export type TimelineEventType =
  | 'tab_opened'
  | 'tab_activated'
  | 'tab_deactivated'
  | 'tab_updated'
  | 'tab_closed'
  | 'window_focus_gained'
  | 'window_focus_lost';

/**
 * Represents the full lifecycle of a single browser tab.
 * One TabSession is created when a tab opens and updated throughout its life.
 */
export interface TabSession {
  id?: number;              // IndexedDB auto-increment key
  tabId: number;            // Chrome tab ID (recycled, not globally unique)
  url: string;
  domain: string;
  title: string;
  openedAt: number;         // Unix ms — when this session was first created
  closedAt?: number;        // Set when the tab is closed
  lastActiveAt: number;     // Last time this tab was the focused/active tab
  activeDuration: number;   // Total ms the tab was the focused tab
  visitCount: number;       // How many times the tab became active (revisit count)
  status: TabStatus;
  category: TabCategory;
  categoryOverride?: TabCategory;  // User-set override
  sessionGroupId?: string;         // Groups tabs opened in the same browsing session
  openerSessionId?: number;        // DB id of the session that opened this tab (if any)
  openerTabId?: number;            // Chrome tabId of the tab that opened this one
}

/**
 * A single event in the tab timeline.
 * Provides the raw log from which analytics are derived.
 */
export interface TimelineEvent {
  id?: number;
  sessionId: number;        // FK → TabSession.id
  tabId: number;
  type: TimelineEventType;
  timestamp: number;        // Unix ms
  url?: string;
  title?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Settings stored locally.
 */
export interface AppSettings {
  id?: number;
  trackingPaused: boolean;
  excludedDomains: string[];
  retentionDays: number;              // 7 | 30 | 90 | 0 (forever)
  forgottenTabThresholdDays: number;  // Default: 7
  abandonmentThresholdMs: number;     // ms of active time below which a tab is "abandoned"
  installedAt: number;
}

/**
 * Message types between service worker ↔ UI.
 */
export interface ExtensionMessage {
  type:
    | 'GET_STATS'
    | 'GET_RECENT_EVENTS'
    | 'OPEN_DASHBOARD'
    | 'PAUSE_TRACKING'
    | 'RESUME_TRACKING'
    | 'FLUSH'
    | 'PING';
  payload?: unknown;
}

export interface StatsResponse {
  openTabCount: number;
  todayEventCount: number;
  todayActiveMs: number;
  recentSessions: TabSession[];
  trackingPaused: boolean;
}

/**
 * Stored per-session revisit info derived from timeline events.
 * Computed on-demand, not stored — lives here for type safety.
 */
export interface RevisitInfo {
  sessionId: number;
  domain: string;
  revisitCount: number;       // times user returned after leaving
  totalActiveMs: number;
}
