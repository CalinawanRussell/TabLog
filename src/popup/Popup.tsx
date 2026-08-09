import { useEffect, useState } from 'react'
import type { StatsResponse, TabSession } from '../shared/types'
import { CATEGORY_ICONS } from '../shared/categorizer'
import { formatDuration, truncate } from '../shared/utils'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ViewState = 'loading' | 'ready' | 'paused' | 'error'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sendMessage<T>(type: string): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type }, (response: T) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message))
      } else {
        resolve(response)
      }
    })
  })
}

function openDashboard() {
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') })
  window.close()
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function RecentTab({ session }: { session: TabSession }) {
  const icon = CATEGORY_ICONS[session.category] ?? '🌐'
  const label = truncate(session.title || session.domain, 30)

  return (
    <div className="flex items-center gap-2 py-1.5 px-2 rounded-md hover:bg-slate-700/50 transition-colors">
      <span className="text-base leading-none">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-slate-200 truncate">{label}</p>
        <p className="text-xs text-slate-500 truncate">{session.domain}</p>
      </div>
      {session.activeDuration > 0 && (
        <span className="text-xs text-slate-500 shrink-0">
          {formatDuration(session.activeDuration)}
        </span>
      )}
    </div>
  )
}

function StatBadge({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="flex flex-col items-center bg-slate-700/50 rounded-lg px-3 py-2">
      <span className="text-lg font-semibold text-indigo-400">{value}</span>
      <span className="text-xs text-slate-400 mt-0.5">{label}</span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main Popup
// ---------------------------------------------------------------------------

export function Popup() {
  const [view, setView] = useState<ViewState>('loading')
  const [stats, setStats] = useState<StatsResponse | null>(null)

  useEffect(() => {
    sendMessage<StatsResponse>('GET_STATS')
      .then((res) => {
        setStats(res)
        setView(res.trackingPaused ? 'paused' : 'ready')
      })
      .catch(() => setView('error'))
  }, [])

  async function handlePauseResume() {
    if (!stats) return
    const type = stats.trackingPaused ? 'RESUME_TRACKING' : 'PAUSE_TRACKING'
    await sendMessage(type)
    setStats((prev) => prev ? { ...prev, trackingPaused: !prev.trackingPaused } : prev)
    setView((prev) => (prev === 'paused' ? 'ready' : 'paused'))
  }

  // ---- Loading ----
  if (view === 'loading') {
    return (
      <div className="flex items-center justify-center h-32">
        <div className="w-5 h-5 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  // ---- Error ----
  if (view === 'error') {
    return (
      <div className="p-4 text-center">
        <p className="text-sm text-red-400">Could not connect to the extension.</p>
        <p className="text-xs text-slate-500 mt-1">Try reloading the extension.</p>
      </div>
    )
  }

  // ---- Ready / Paused ----
  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700">
        <div className="flex items-center gap-2">
          <span className="text-xl">🏺</span>
          <div>
            <h1 className="text-sm font-semibold text-slate-100 leading-tight">Tab Archaeology</h1>
            {view === 'paused' && (
              <span className="text-xs text-amber-400">Tracking paused</span>
            )}
          </div>
        </div>
        <button
          onClick={handlePauseResume}
          className={`text-xs px-2 py-1 rounded-md font-medium transition-colors ${
            view === 'paused'
              ? 'bg-green-700/40 text-green-400 hover:bg-green-700/60'
              : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
          }`}
        >
          {view === 'paused' ? 'Resume' : 'Pause'}
        </button>
      </div>

      {/* Stats row */}
      {stats && (
        <div className="flex gap-2 px-4 py-3">
          <StatBadge value={stats.openTabCount} label="Open tabs" />
          <StatBadge value={stats.todayEventCount} label="Today's events" />
          <StatBadge value={formatDuration(stats.todayActiveMs)} label="Active today" />
        </div>
      )}

      {/* Recent sessions */}
      <div className="flex-1 px-2 pb-2">
        <p className="text-xs font-medium text-slate-500 uppercase tracking-wide px-2 mb-1">
          Recent Activity
        </p>
        {stats && stats.recentSessions.length > 0 ? (
          stats.recentSessions.slice(0, 6).map((session) => (
            <RecentTab key={session.id ?? session.tabId} session={session} />
          ))
        ) : (
          <p className="text-xs text-slate-500 px-2 py-4 text-center">
            No activity recorded yet.
          </p>
        )}
      </div>

      {/* Footer — open dashboard */}
      <div className="px-4 pb-3 pt-2 border-t border-slate-700">
        <button
          onClick={openDashboard}
          className="w-full bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium py-2 rounded-lg transition-colors"
        >
          Open Dashboard
        </button>
      </div>
    </div>
  )
}
