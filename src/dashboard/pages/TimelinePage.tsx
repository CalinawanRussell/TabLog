import { useEffect, useState, useMemo } from 'react'
import { db } from '../../db/database'
import type { TabSession } from '../../shared/types'
import { CATEGORY_ICONS } from '../../shared/categorizer'
import { formatTime, formatDuration, relativeDay, startOfDay, daysAgo } from '../../shared/utils'

type Range = 'today' | 'yesterday' | '7days' | '30days'

function getRangeStart(range: Range): number {
  switch (range) {
    case 'today':     return startOfDay()
    case 'yesterday': return startOfDay(daysAgo(1))
    case '7days':     return startOfDay(daysAgo(7))
    case '30days':    return startOfDay(daysAgo(30))
  }
}

export function TimelinePage() {
  const [sessions, setSessions] = useState<TabSession[]>([])
  const [range, setRange] = useState<Range>('today')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    setLoading(true)
    const since = getRangeStart(range)
    db.tabSessions
      .where('openedAt')
      .aboveOrEqual(since)
      .reverse()
      .sortBy('openedAt')
      .then((rows) => {
        // reverse() + sortBy gives descending order
        setSessions(rows.reverse())
      })
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [range])

  // Group by day label
  const grouped = useMemo(() => {
    const map = new Map<string, TabSession[]>()
    for (const s of sessions) {
      const day = relativeDay(s.openedAt)
      if (!map.has(day)) map.set(day, [])
      map.get(day)!.push(s)
    }
    return map
  }, [sessions])

  return (
    <div className="p-8 max-w-3xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-100">Timeline</h2>
          <p className="text-sm text-slate-400 mt-1">Your browsing activity over time.</p>
        </div>

        {/* Range selector */}
        <div className="flex gap-1 bg-slate-800 border border-slate-700 rounded-lg p-1">
          {(['today', 'yesterday', '7days', '30days'] as Range[]).map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`text-xs px-3 py-1.5 rounded-md transition-colors ${
                range === r
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {r === 'today' ? 'Today' : r === 'yesterday' ? 'Yesterday' : r === '7days' ? '7 days' : '30 days'}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <TimelineSkeleton />
      ) : sessions.length === 0 ? (
        <EmptyTimeline />
      ) : (
        <div className="space-y-8">
          {[...grouped.entries()].map(([day, daySessions]) => (
            <div key={day}>
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest mb-3">
                {day}
              </p>
              <div className="relative">
                {/* Vertical line */}
                <div className="absolute left-3 top-0 bottom-0 w-px bg-slate-700" />
                <div className="space-y-1 pl-8">
                  {daySessions.map((s) => (
                    <TimelineRow key={s.id ?? s.tabId} session={s} />
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function TimelineRow({ session }: { session: TabSession }) {
  const icon = CATEGORY_ICONS[session.category] ?? '🌐'
  const statusColor =
    session.status === 'abandoned'
      ? 'text-red-400'
      : session.status === 'open'
      ? 'text-green-400'
      : 'text-slate-500'

  return (
    <div className="flex items-start gap-3 py-2 px-3 rounded-lg hover:bg-slate-800/60 transition-colors group">
      {/* Dot on the timeline */}
      <div className="absolute -left-5 w-2.5 h-2.5 rounded-full bg-slate-600 group-hover:bg-indigo-500 transition-colors mt-1.5 -ml-px" />

      <span className="text-base leading-tight mt-0.5">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-slate-200 truncate">{session.title || session.domain}</p>
        <p className="text-xs text-slate-500 truncate">{session.domain}</p>
      </div>
      <div className="text-right shrink-0 space-y-0.5">
        <p className="text-xs text-slate-500">{formatTime(session.openedAt)}</p>
        {session.activeDuration > 0 && (
          <p className="text-xs text-slate-600">{formatDuration(session.activeDuration)}</p>
        )}
        <p className={`text-xs ${statusColor}`}>{session.status}</p>
      </div>
    </div>
  )
}

function TimelineSkeleton() {
  return (
    <div className="space-y-3">
      {[...Array(6)].map((_, i) => (
        <div key={i} className="flex gap-3 items-center animate-pulse">
          <div className="w-8 h-8 bg-slate-800 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <div className="h-3 bg-slate-800 rounded w-3/4" />
            <div className="h-2 bg-slate-800 rounded w-1/2" />
          </div>
        </div>
      ))}
    </div>
  )
}

function EmptyTimeline() {
  return (
    <div className="text-center py-20">
      <p className="text-4xl mb-4">🕐</p>
      <p className="text-sm font-medium text-slate-300">Nothing recorded yet</p>
      <p className="text-xs text-slate-500 mt-2">
        Browse some tabs and come back to see your timeline.
      </p>
    </div>
  )
}
