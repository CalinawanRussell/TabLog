import { useEffect, useState } from 'react'
import type { NavPage } from '../Dashboard'
import type { StatsResponse } from '../../shared/types'
import { formatDuration } from '../../shared/utils'

interface OverviewPageProps {
  onNavigate: (page: NavPage) => void
}

function StatCard({
  value,
  label,
  sub,
  accent = false,
}: {
  value: string | number
  label: string
  sub?: string
  accent?: boolean
}) {
  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
      <p className={`text-3xl font-bold ${accent ? 'text-indigo-400' : 'text-slate-100'}`}>
        {value}
      </p>
      <p className="text-sm text-slate-400 mt-1">{label}</p>
      {sub && <p className="text-xs text-slate-600 mt-0.5">{sub}</p>}
    </div>
  )
}

function sendMessage<T>(type: string): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type }, (response: T) => {
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message))
      else resolve(response)
    })
  })
}

export function OverviewPage({ onNavigate }: OverviewPageProps) {
  const [stats, setStats] = useState<StatsResponse | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    sendMessage<StatsResponse>('GET_STATS')
      .then(setStats)
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="p-8 max-w-5xl">
      {/* Page header */}
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-slate-100">Dashboard</h2>
        <p className="text-sm text-slate-400 mt-1">
          Your browsing activity at a glance. All data is stored locally on your device.
        </p>
      </div>

      {/* Tracking paused banner */}
      {stats?.trackingPaused && (
        <div className="mb-6 flex items-center gap-3 bg-amber-900/30 border border-amber-700/40 rounded-xl px-5 py-3">
          <span className="text-amber-400 text-lg">⏸</span>
          <div>
            <p className="text-sm font-medium text-amber-300">Tracking is paused</p>
            <p className="text-xs text-amber-500">
              Tab activity is not being recorded. Resume from Settings or the popup.
            </p>
          </div>
        </div>
      )}

      {/* Stats grid */}
      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="bg-slate-800 border border-slate-700 rounded-xl p-5 animate-pulse h-24" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <StatCard value={stats?.openTabCount ?? 0} label="Open tabs" accent />
          <StatCard value={stats?.todayEventCount ?? 0} label="Events today" />
          <StatCard
            value={stats?.todayActiveMs ? formatDuration(stats.todayActiveMs) : '—'}
            label="Active time today"
          />
          <StatCard value="—" label="Abandoned tabs" sub="Available in Phase 5" />
        </div>
      )}

      {/* Recent activity */}
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-5 mb-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-slate-200">Recent Activity</h3>
          <button
            onClick={() => onNavigate('timeline')}
            className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors"
          >
            View full timeline →
          </button>
        </div>

        {stats && stats.recentSessions.length > 0 ? (
          <div className="space-y-1">
            {stats.recentSessions.slice(0, 8).map((s) => (
              <div
                key={s.id ?? s.tabId}
                className="flex items-center gap-3 py-2 px-2 rounded-lg hover:bg-slate-700/40 transition-colors"
              >
                <span className="text-slate-500 text-xs w-20 shrink-0 text-right">
                  {new Date(s.lastActiveAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-200 truncate">{s.title || s.domain}</p>
                  <p className="text-xs text-slate-500">{s.domain}</p>
                </div>
                <span
                  className={`text-xs px-2 py-0.5 rounded-full border shrink-0 ${
                    s.status === 'closed'
                      ? 'bg-slate-700/50 border-slate-600 text-slate-400'
                      : s.status === 'abandoned'
                      ? 'bg-red-900/30 border-red-800/50 text-red-400'
                      : 'bg-green-900/30 border-green-800/50 text-green-400'
                  }`}
                >
                  {s.status}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon="🕐"
            title="No activity recorded yet"
            body="Tab Archaeology will start tracking your browsing as you open and switch tabs."
          />
        )}
      </div>

      {/* Quick links */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {(
          [
            { page: 'timeline',  icon: '🕐', label: 'Browse Timeline',   desc: 'See your full browsing history'    },
            { page: 'graveyard', icon: '☠',  label: 'Tab Graveyard',     desc: 'Review closed & abandoned tabs'   },
            { page: 'analytics', icon: '📈', label: 'Analytics',         desc: 'Patterns and time breakdowns'     },
            { page: 'domains',   icon: '🌐', label: 'Top Domains',       desc: 'Which sites you use most'         },
            { page: 'cleanup',   icon: '🧹', label: 'Cleanup',           desc: 'Review forgotten tabs'            },
            { page: 'settings',  icon: '⚙️', label: 'Settings',          desc: 'Privacy, retention, exclusions'   },
          ] as { page: NavPage; icon: string; label: string; desc: string }[]
        ).map((item) => (
          <button
            key={item.page}
            onClick={() => onNavigate(item.page)}
            className="flex items-start gap-3 bg-slate-800 border border-slate-700 rounded-xl p-4 hover:border-indigo-700/50 hover:bg-slate-700/50 transition-all text-left"
          >
            <span className="text-xl mt-0.5">{item.icon}</span>
            <div>
              <p className="text-sm font-medium text-slate-200">{item.label}</p>
              <p className="text-xs text-slate-500 mt-0.5">{item.desc}</p>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

function EmptyState({ icon, title, body }: { icon: string; title: string; body: string }) {
  return (
    <div className="text-center py-10">
      <p className="text-3xl mb-3">{icon}</p>
      <p className="text-sm font-medium text-slate-300">{title}</p>
      <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">{body}</p>
    </div>
  )
}
