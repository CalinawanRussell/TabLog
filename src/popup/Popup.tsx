import { useEffect, useState } from 'react'
import type { StatsResponse, TabJourney } from '../shared/types'
import { CATEGORY_ICONS } from '../shared/categorizer'
import { formatDuration, truncate } from '../shared/utils'

type ViewState = 'loading' | 'ready' | 'paused' | 'error'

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

function openDashboard(hash?: string) {
  const url = chrome.runtime.getURL('dashboard.html') + (hash ? '#' + hash : '')
  chrome.tabs.create({ url })
  window.close()
}

// ---------------------------------------------------------------------------
// Journey row in the popup
// ---------------------------------------------------------------------------

function JourneyRow({ journey }: { journey: TabJourney }) {
  const icon  = CATEGORY_ICONS[journey.currentCategory] ?? '🌐'
  const label = truncate(journey.currentTitle || journey.currentDomain, 30)

  return (
    <div className="flex items-center gap-2 py-1.5 px-2 rounded-md hover:bg-slate-700/50 transition-colors">
      <span className="text-base leading-none shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-slate-200 truncate">{label}</p>
        <p className="text-xs text-slate-500 truncate">{journey.currentDomain}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-xs text-slate-500">{journey.pageCount}p</p>
        {journey.activeDuration > 0 && (
          <p className="text-xs text-slate-600">{formatDuration(journey.activeDuration)}</p>
        )}
      </div>
    </div>
  )
}

function StatBadge({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="flex flex-col items-center bg-slate-700/50 rounded-lg px-3 py-2 flex-1">
      <span className="text-lg font-semibold text-indigo-400 leading-tight">{value}</span>
      <span className="text-xs text-slate-400 mt-0.5 text-center leading-tight">{label}</span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main Popup
// ---------------------------------------------------------------------------

export function Popup() {
  const [view, setView]   = useState<ViewState>('loading')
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

  if (view === 'loading') {
    return (
      <div className="flex items-center justify-center h-32">
        <div className="w-5 h-5 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (view === 'error') {
    return (
      <div className="p-4 text-center">
        <p className="text-sm text-red-400">Could not connect to the extension.</p>
        <p className="text-xs text-slate-500 mt-1">Try reloading the extension.</p>
      </div>
    )
  }

  const activeJourneys = stats?.recentJourneys.filter((j) => j.status === 'active') ?? []

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700">
        <div className="flex items-center gap-2">
          <span className="text-xl">🗂️</span>
          <div>
            <h1 className="text-sm font-semibold text-slate-100 leading-tight">TabLog</h1>
            {view === 'paused' && <span className="text-xs text-amber-400">Tracking paused</span>}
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
          <StatBadge value={stats.activeJourneyCount}           label="Active tabs"    />
          <StatBadge value={stats.todayPageCount}               label="Pages today"    />
          <StatBadge value={formatDuration(stats.todayActiveMs)} label="Active today"  />
        </div>
      )}

      {/* Active journeys */}
      <div className="flex-1 px-2 overflow-auto">
        <p className="text-xs font-medium text-slate-500 uppercase tracking-wide px-2 mb-1">
          Active Journeys
        </p>
        {activeJourneys.length > 0 ? (
          activeJourneys.slice(0, 6).map((journey) => (
            <JourneyRow key={journey.id ?? journey.tabId} journey={journey} />
          ))
        ) : (
          <p className="text-xs text-slate-500 px-2 py-4 text-center">
            No active tab journeys.
          </p>
        )}
      </div>

      {/* Quick nav */}
      <div className="px-3 py-2 border-t border-slate-700 flex gap-1.5">
        {([
          { label: 'Journeys',  hash: 'journeys'  },
          { label: 'Analytics', hash: 'analytics' },
          { label: 'Cleanup',   hash: 'cleanup'   },
        ] as const).map((item) => (
          <button
            key={item.hash}
            onClick={() => openDashboard(item.hash)}
            className="flex-1 text-xs py-1.5 rounded-md bg-slate-700/60 text-slate-400 hover:text-slate-200 hover:bg-slate-700 transition-colors"
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Footer */}
      <div className="px-4 pb-3 pt-1.5">
        <button
          onClick={() => openDashboard()}
          className="w-full bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium py-2 rounded-lg transition-colors"
        >
          Open Dashboard
        </button>
      </div>
    </div>
  )
}
