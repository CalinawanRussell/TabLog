import { useEffect, useState } from 'react'
import { db } from '../../db/database'
import type { TabSession } from '../../shared/types'
import { formatDuration } from '../../shared/utils'

interface DomainStat {
  domain: string
  sessionCount: number
  totalActiveDuration: number
  visitCount: number
}

export function DomainsPage() {
  const [stats, setStats] = useState<DomainStat[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    db.tabSessions
      .toArray()
      .then((sessions: TabSession[]) => {
        const map = new Map<string, DomainStat>()
        for (const s of sessions) {
          const existing = map.get(s.domain)
          if (existing) {
            existing.sessionCount++
            existing.totalActiveDuration += s.activeDuration
            existing.visitCount += s.visitCount
          } else {
            map.set(s.domain, {
              domain: s.domain,
              sessionCount: 1,
              totalActiveDuration: s.activeDuration,
              visitCount: s.visitCount,
            })
          }
        }
        const sorted = [...map.values()].sort((a, b) => b.totalActiveDuration - a.totalActiveDuration)
        setStats(sorted)
      })
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  const maxDuration = stats[0]?.totalActiveDuration ?? 1

  return (
    <div className="p-8 max-w-3xl">
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-slate-100">Domains</h2>
        <p className="text-sm text-slate-400 mt-1">Sites you visit most, ranked by active time.</p>
      </div>

      {loading ? (
        <DomainsSkeleton />
      ) : stats.length === 0 ? (
        <EmptyDomains />
      ) : (
        <div className="space-y-2">
          {stats.map((d, i) => (
            <DomainRow key={d.domain} stat={d} rank={i + 1} maxDuration={maxDuration} />
          ))}
        </div>
      )}
    </div>
  )
}

function DomainRow({
  stat,
  rank,
  maxDuration,
}: {
  stat: DomainStat
  rank: number
  maxDuration: number
}) {
  const pct = maxDuration > 0 ? (stat.totalActiveDuration / maxDuration) * 100 : 0

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl px-5 py-4">
      <div className="flex items-center gap-3 mb-2">
        <span className="text-xs text-slate-600 w-5 text-right shrink-0">{rank}</span>
        <p className="text-sm font-medium text-slate-200 flex-1 truncate">{stat.domain}</p>
        <p className="text-sm text-indigo-400 shrink-0">
          {formatDuration(stat.totalActiveDuration)}
        </p>
      </div>
      {/* Bar */}
      <div className="ml-8 h-1 bg-slate-700 rounded-full overflow-hidden">
        <div
          className="h-full bg-indigo-600/60 rounded-full transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="ml-8 flex gap-4 mt-1.5">
        <span className="text-xs text-slate-600">{stat.sessionCount} sessions</span>
        <span className="text-xs text-slate-600">{stat.visitCount} visits</span>
      </div>
    </div>
  )
}

function DomainsSkeleton() {
  return (
    <div className="space-y-2">
      {[...Array(6)].map((_, i) => (
        <div key={i} className="h-16 bg-slate-800 border border-slate-700 rounded-xl animate-pulse" />
      ))}
    </div>
  )
}

function EmptyDomains() {
  return (
    <div className="text-center py-20">
      <p className="text-4xl mb-4">🌐</p>
      <p className="text-sm font-medium text-slate-300">No domain data yet</p>
      <p className="text-xs text-slate-500 mt-2">Browse some tabs and check back.</p>
    </div>
  )
}
