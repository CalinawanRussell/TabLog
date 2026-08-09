import { useEffect, useState } from 'react'
import { db, getSettings } from '../../db/database'
import type { TabSession } from '../../shared/types'
import type { NavPage } from '../Dashboard'
import { CATEGORY_ICONS } from '../../shared/categorizer'
import { formatDate, formatDuration } from '../../shared/utils'

interface CleanupPageProps {
  onNavigate: (page: NavPage) => void
}

export function CleanupPage({ onNavigate }: CleanupPageProps) {
  const [forgotten, setForgotten] = useState<TabSession[]>([])
  const [loading, setLoading] = useState(true)
  const [threshold, setThreshold] = useState(7)

  useEffect(() => {
    getSettings()
      .then((s) => setThreshold(s.forgottenTabThresholdDays))
      .catch(console.error)
  }, [])

  useEffect(() => {
    const cutoff = Date.now() - threshold * 24 * 60 * 60 * 1000
    db.tabSessions
      .where('status')
      .equals('open')
      .filter((s) => s.lastActiveAt < cutoff)
      .toArray()
      .then(setForgotten)
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [threshold])

  return (
    <div className="p-8 max-w-3xl">
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-slate-100">🧹 Cleanup Suggestions</h2>
        <p className="text-sm text-slate-400 mt-1">
          Tabs you haven't visited in a while. Tab Archaeology never closes anything automatically — you decide.
        </p>
      </div>

      {/* Threshold selector */}
      <div className="flex items-center gap-3 mb-6 bg-slate-800 border border-slate-700 rounded-xl px-5 py-4">
        <p className="text-sm text-slate-300 flex-1">
          Show tabs not active for more than
        </p>
        <select
          value={threshold}
          onChange={(e) => setThreshold(Number(e.target.value))}
          className="bg-slate-700 border border-slate-600 text-sm text-slate-200 rounded-lg px-3 py-1.5 focus:outline-none"
        >
          <option value={3}>3 days</option>
          <option value={7}>7 days</option>
          <option value={14}>14 days</option>
          <option value={30}>30 days</option>
        </select>
      </div>

      {loading ? (
        <CleanupSkeleton />
      ) : forgotten.length === 0 ? (
        <div className="text-center py-20">
          <p className="text-4xl mb-4">✅</p>
          <p className="text-sm font-medium text-slate-300">No forgotten tabs found</p>
          <p className="text-xs text-slate-500 mt-2">
            All open tabs have been active within the last {threshold} days.
          </p>
        </div>
      ) : (
        <>
          <div className="bg-amber-900/20 border border-amber-800/30 rounded-xl px-5 py-3 mb-4">
            <p className="text-sm text-amber-300">
              🧟 <strong>{forgotten.length}</strong> tab{forgotten.length !== 1 ? 's' : ''} haven't been active for more than {threshold} days.
            </p>
            <p className="text-xs text-amber-600 mt-1">
              These are open in Chrome but may no longer be useful.
            </p>
          </div>

          <div className="space-y-2">
            {forgotten.map((s) => (
              <ForgottenTabRow key={s.id ?? s.tabId} session={s} />
            ))}
          </div>

          <div className="mt-6">
            <button
              onClick={() => onNavigate('graveyard')}
              className="text-sm text-indigo-400 hover:text-indigo-300"
            >
              View all closed tabs in the graveyard →
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function ForgottenTabRow({ session }: { session: TabSession }) {
  const icon = CATEGORY_ICONS[session.category] ?? '🌐'
  const daysSince = Math.floor((Date.now() - session.lastActiveAt) / 86_400_000)

  return (
    <div className="flex items-start gap-3 bg-slate-800 border border-slate-700 rounded-xl px-4 py-3">
      <span className="text-lg mt-0.5">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-slate-200 truncate">{session.title || session.url}</p>
        <p className="text-xs text-slate-500 truncate">{session.domain}</p>
        <div className="flex gap-3 mt-1">
          <span className="text-xs text-slate-600">Opened {formatDate(session.openedAt)}</span>
          <span className="text-xs text-amber-600">Last active {daysSince}d ago</span>
          {session.activeDuration > 0 && (
            <span className="text-xs text-slate-600">{formatDuration(session.activeDuration)}</span>
          )}
        </div>
      </div>
      <a
        href={session.url}
        target="_blank"
        rel="noreferrer"
        className="text-xs text-indigo-400 hover:text-indigo-300 shrink-0 mt-1"
      >
        Open
      </a>
    </div>
  )
}

function CleanupSkeleton() {
  return (
    <div className="space-y-2">
      {[...Array(4)].map((_, i) => (
        <div key={i} className="h-16 bg-slate-800 border border-slate-700 rounded-xl animate-pulse" />
      ))}
    </div>
  )
}
