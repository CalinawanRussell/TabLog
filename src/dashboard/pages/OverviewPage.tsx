import { useEffect, useState } from 'react'
import type { NavPage } from '../Dashboard'
import type { StatsResponse } from '../../shared/types'
import { queryOverviewStats, queryHoardingScore, type OverviewStats, type HoardingScore } from '../../db/queries'
import { useQuery } from '../hooks/useQuery'
import { CATEGORY_ICONS } from '../../shared/categorizer'
import { formatDuration, formatTime } from '../../shared/utils'

interface OverviewPageProps {
  onNavigate: (page: NavPage) => void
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
  const [liveStats, setLiveStats] = useState<StatsResponse | null>(null)

  useEffect(() => {
    sendMessage<StatsResponse>('GET_STATS')
      .then(setLiveStats)
      .catch(console.error)
  }, [])

  const { data: overview, loading } = useQuery<OverviewStats>(queryOverviewStats, [])
  const { data: hoarding }          = useQuery<HoardingScore>(queryHoardingScore, [])

  return (
    <div className="p-8 max-w-5xl">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-slate-100">Overview</h2>
        <p className="text-sm text-slate-400 mt-1">
          Every tab has a story. Here's the summary.
        </p>
      </div>

      {/* Paused banner */}
      {liveStats?.trackingPaused && (
        <div className="mb-6 flex items-center gap-3 bg-amber-900/30 border border-amber-700/40 rounded-xl px-5 py-3">
          <span className="text-amber-400 text-lg">⏸</span>
          <div>
            <p className="text-sm font-medium text-amber-300">Tracking is paused</p>
            <p className="text-xs text-amber-500">Resume from Settings or the popup.</p>
          </div>
        </div>
      )}

      {/* Stats grid */}
      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="bg-slate-800 border border-slate-700 rounded-xl p-5 animate-pulse h-24" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <StatCard
            value={liveStats?.activeJourneyCount ?? overview?.activeJourneys ?? 0}
            label="Active tabs"
            accent
            onClick={() => onNavigate('journeys')}
          />
          <StatCard
            value={overview?.todayJourneys ?? 0}
            label="Tabs opened today"
          />
          <StatCard
            value={overview?.todayPageCount ?? 0}
            label="Pages visited today"
          />
          <StatCard
            value={overview?.todayActiveMs ? formatDuration(overview.todayActiveMs) : '—'}
            label="Active time today"
          />
        </div>
      )}

      {/* Secondary stats */}
      {overview && !loading && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <StatCard value={overview.totalJourneys}                       label="Total journeys" />
          <StatCard value={overview.totalPageCount}                      label="Total pages visited" />
          <StatCard value={overview.avgPagesPerJourney}                  label="Avg pages / journey" />
          <StatCard value={formatDuration(overview.totalActiveMs)}       label="All-time active" />
        </div>
      )}

      {/* Tab Hoarding Score */}
      {hoarding && <HoardingScoreCard score={hoarding} />}

      {/* Recent journeys */}
      <div className="bg-slate-800 border border-slate-700 rounded-xl p-5 mb-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-slate-200">Recent Journeys</h3>
          <button
            onClick={() => onNavigate('journeys')}
            className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors"
          >
            View all →
          </button>
        </div>

        {liveStats && liveStats.recentJourneys.length > 0 ? (
          <div className="space-y-1">
            {liveStats.recentJourneys.slice(0, 6).map((j) => (
              <div
                key={j.id ?? j.tabId}
                className="flex items-center gap-3 py-2 px-2 rounded-lg hover:bg-slate-700/40 transition-colors"
              >
                <span className="text-slate-500 text-xs w-16 shrink-0 text-right">
                  {formatTime(j.lastActiveAt)}
                </span>
                <span className="text-base shrink-0">{CATEGORY_ICONS[j.currentCategory] ?? '🌐'}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-200 truncate">{j.currentTitle || j.currentDomain}</p>
                  <p className="text-xs text-slate-500">{j.currentDomain}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className={`w-1.5 h-1.5 rounded-full ${j.status === 'active' ? 'bg-green-500' : j.status === 'abandoned' ? 'bg-red-500' : 'bg-slate-500'}`} />
                  <span className="text-xs text-slate-500">{j.pageCount}p</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-10">
            <p className="text-3xl mb-3">🗂️</p>
            <p className="text-sm font-medium text-slate-300">No journeys yet</p>
            <p className="text-xs text-slate-500 mt-1">Open some tabs and TabLog will start tracking.</p>
          </div>
        )}
      </div>

      {/* Quick links */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {(
          [
            { page: 'journeys',  icon: '🗺️', label: 'Journeys',   desc: 'Your tab stories'            },
            { page: 'analytics', icon: '📈', label: 'Analytics',  desc: 'Patterns and breakdowns'     },
            { page: 'cleanup',   icon: '🧹', label: 'Cleanup',    desc: 'Review forgotten tabs'       },
            { page: 'settings',  icon: '⚙️', label: 'Settings',   desc: 'Privacy and retention'      },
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

// ---------------------------------------------------------------------------
// Tab Hoarding Score card
// ---------------------------------------------------------------------------

function HoardingScoreCard({ score }: { score: HoardingScore }) {
  if (score.activeCount === 0) return null

  const color =
    score.score >= 70 ? 'text-red-400' :
    score.score >= 40 ? 'text-amber-400' :
    'text-green-400'

  const label =
    score.score >= 70 ? 'Heavy hoarder' :
    score.score >= 40 ? 'Moderate hoarder' :
    score.score >= 20 ? 'Light hoarder' :
    'Clean browsing'

  const barColor =
    score.score >= 70 ? 'bg-red-500' :
    score.score >= 40 ? 'bg-amber-500' :
    'bg-green-500'

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl p-5 mb-6">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-slate-200">Tab Hoarding Score</h3>
        <div className="flex items-center gap-2">
          <span className={`text-2xl font-bold ${color}`}>{score.score}</span>
          <span className="text-sm text-slate-500">/100</span>
        </div>
      </div>

      {/* Bar */}
      <div className="h-2 bg-slate-700 rounded-full overflow-hidden mb-3">
        <div
          className={`h-full rounded-full transition-all ${barColor}`}
          style={{ width: `${score.score}%` }}
        />
      </div>

      <div className="flex items-center justify-between">
        <p className={`text-xs font-medium ${color}`}>{label}</p>
        <p className="text-xs text-slate-500">{score.activeCount} open tabs</p>
      </div>

      {score.reasons.length > 0 && (
        <div className="mt-3 space-y-1">
          {score.reasons.map((r, i) => (
            <p key={i} className="text-xs text-slate-500 flex items-center gap-1.5">
              <span className="text-amber-500">·</span> {r}
            </p>
          ))}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Shared components
// ---------------------------------------------------------------------------

function StatCard({
  value, label, accent = false, onClick,
}: {
  value: string | number; label: string; accent?: boolean; onClick?: () => void
}) {
  return (
    <div
      className={`bg-slate-800 border border-slate-700 rounded-xl p-5 ${onClick ? 'cursor-pointer hover:border-indigo-700/50 transition-colors' : ''}`}
      onClick={onClick}
    >
      <p className={`text-3xl font-bold ${accent ? 'text-indigo-400' : 'text-slate-100'}`}>
        {value}
      </p>
      <p className="text-sm text-slate-400 mt-1">{label}</p>
    </div>
  )
}
