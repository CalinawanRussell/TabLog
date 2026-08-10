import { useState, useCallback, useEffect } from 'react'
import { db, getSettings, updateSettings } from '../../db/database'
import { useQuery } from '../hooks/useQuery'
import type { TabJourney } from '../../shared/types'
import type { NavPage } from '../Dashboard'
import { CATEGORY_ICONS } from '../../shared/categorizer'
import { formatDate, formatDuration } from '../../shared/utils'

interface CleanupPageProps {
  onNavigate: (page: NavPage) => void
}

export function CleanupPage({ onNavigate }: CleanupPageProps) {
  const [threshold, setThreshold] = useState(7)
  const [dismissed, setDismissed] = useState<Set<number>>(new Set())

  useEffect(() => {
    getSettings()
      .then((s) => setThreshold(s.forgottenTabThresholdDays))
      .catch(console.error)
  }, [])

  async function handleThresholdChange(val: number) {
    setThreshold(val)
    await updateSettings({ forgottenTabThresholdDays: val })
  }

  const { data: allForgotten, loading, refetch } = useQuery(async () => {
    const cutoff = Date.now() - threshold * 86_400_000
    return db.tabJourneys
      .where('status').equals('active')
      .filter((j) => j.lastActiveAt < cutoff)
      .toArray()
      .then((rows) => rows.sort((a, b) => a.lastActiveAt - b.lastActiveAt))
  }, [threshold])

  const forgotten = (allForgotten ?? []).filter(
    (j) => j.id === undefined || !dismissed.has(j.id)
  )

  const dismiss = useCallback((id: number) => {
    setDismissed((prev) => new Set([...prev, id]))
  }, [])

  const dismissAll = useCallback(() => {
    const ids = (allForgotten ?? []).map((j) => j.id).filter((id): id is number => id !== undefined)
    setDismissed((prev) => new Set([...prev, ...ids]))
  }, [allForgotten])

  return (
    <div className="p-8 max-w-3xl">
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-slate-100">🧹 Cleanup</h2>
        <p className="text-sm text-slate-400 mt-1">
          Tabs you haven't visited in a while. TabLog never closes anything automatically — you decide.
        </p>
      </div>

      {/* Threshold selector */}
      <div className="flex items-center gap-3 mb-6 bg-slate-800 border border-slate-700 rounded-xl px-5 py-4">
        <p className="text-sm text-slate-300 flex-1">Show tabs not active for more than</p>
        <select
          value={threshold}
          onChange={(e) => void handleThresholdChange(Number(e.target.value))}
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
        <EmptyState threshold={threshold} onNavigate={onNavigate} />
      ) : (
        <>
          <div className="flex items-center justify-between mb-3">
            <div className="bg-amber-900/20 border border-amber-800/30 rounded-xl px-5 py-3 flex-1 mr-3">
              <p className="text-sm text-amber-300">
                🧟 <strong>{forgotten.length}</strong> tab{forgotten.length !== 1 ? 's' : ''} inactive
                for more than {threshold} day{threshold !== 1 ? 's' : ''}.
              </p>
              <p className="text-xs text-amber-600 mt-0.5">Still open in Chrome but may no longer be useful.</p>
            </div>
            <button
              onClick={dismissAll}
              className="text-xs text-slate-500 hover:text-slate-300 shrink-0 transition-colors"
            >
              Dismiss all
            </button>
          </div>

          <div className="space-y-2">
            {forgotten.map((j) => (
              <ForgottenTabRow
                key={j.id ?? j.tabId}
                journey={j}
                onDismiss={() => j.id !== undefined && dismiss(j.id)}
                onViewJourney={() => onNavigate('journeys')}
              />
            ))}
          </div>

          <div className="mt-6 flex items-center gap-4">
            <button
              onClick={() => onNavigate('journeys')}
              className="text-sm text-indigo-400 hover:text-indigo-300 transition-colors"
            >
              View all journeys →
            </button>
            <button
              onClick={() => { setDismissed(new Set()); void refetch() }}
              className="text-xs text-slate-600 hover:text-slate-400 transition-colors ml-auto"
            >
              Refresh list
            </button>
          </div>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Row
// ---------------------------------------------------------------------------

function ForgottenTabRow({
  journey, onDismiss,
}: {
  journey: TabJourney
  onDismiss: () => void
  onViewJourney: () => void
}) {
  const icon      = CATEGORY_ICONS[journey.currentCategory] ?? '🌐'
  const daysSince = Math.floor((Date.now() - journey.lastActiveAt) / 86_400_000)

  async function markClosed() {
    if (!journey.id) return
    await db.tabJourneys.update(journey.id, { status: 'closed', closedAt: Date.now() })
    onDismiss()
  }

  return (
    <div className="flex items-start gap-3 bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 group">
      <span className="text-lg mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-slate-200 truncate">{journey.currentTitle || journey.currentUrl}</p>
        <p className="text-xs text-slate-500 truncate">{journey.currentDomain}</p>
        <div className="flex gap-3 mt-1 flex-wrap">
          <span className="text-xs text-slate-600">Opened {formatDate(journey.openedAt)}</span>
          <span className="text-xs text-amber-600 font-medium">Last active {daysSince}d ago</span>
          <span className="text-xs text-slate-600">{journey.pageCount} page{journey.pageCount !== 1 ? 's' : ''}</span>
          {journey.activeDuration > 0 && (
            <span className="text-xs text-slate-600">{formatDuration(journey.activeDuration)}</span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0 mt-0.5 opacity-60 group-hover:opacity-100 transition-opacity">
        <a
          href={journey.currentUrl}
          target="_blank"
          rel="noreferrer"
          className="text-xs text-indigo-400 hover:text-indigo-300"
        >
          Open
        </a>
        <span className="text-slate-700">·</span>
        <button
          onClick={() => void markClosed()}
          className="text-xs text-slate-500 hover:text-slate-300"
        >
          Close
        </button>
        <span className="text-slate-700">·</span>
        <button
          onClick={onDismiss}
          className="text-xs text-slate-500 hover:text-slate-300"
        >
          Ignore
        </button>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Skeleton / empty
// ---------------------------------------------------------------------------

function CleanupSkeleton() {
  return (
    <div className="space-y-2">
      {[...Array(4)].map((_, i) => (
        <div key={i} className="h-16 bg-slate-800 border border-slate-700 rounded-xl animate-pulse" />
      ))}
    </div>
  )
}

function EmptyState({ threshold, onNavigate }: { threshold: number; onNavigate: (p: NavPage) => void }) {
  return (
    <div className="text-center py-20">
      <p className="text-4xl mb-4">✅</p>
      <p className="text-sm font-medium text-slate-300">No forgotten tabs</p>
      <p className="text-xs text-slate-500 mt-2 mb-6">
        All open tabs have been active within the last {threshold} days.
      </p>
      <button
        onClick={() => onNavigate('journeys')}
        className="text-sm text-indigo-400 hover:text-indigo-300 transition-colors"
      >
        View all journeys →
      </button>
    </div>
  )
}
