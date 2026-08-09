import { useEffect, useState } from 'react'
import { db } from '../../db/database'
import type { TabSession } from '../../shared/types'
import { CATEGORY_ICONS } from '../../shared/categorizer'
import { formatDate, formatDuration } from '../../shared/utils'

type SortKey = 'openedAt' | 'activeDuration' | 'domain'

export function GraveyardPage() {
  const [sessions, setSessions] = useState<TabSession[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<SortKey>('openedAt')
  const [selected, setSelected] = useState<TabSession | null>(null)

  useEffect(() => {
    db.tabSessions
      .where('status')
      .anyOf(['closed', 'abandoned'])
      .reverse()
      .sortBy('openedAt')
      .then((rows) => setSessions(rows.reverse()))
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  const filtered = sessions
    .filter((s) => {
      if (!search) return true
      const q = search.toLowerCase()
      return s.title?.toLowerCase().includes(q) || s.domain.includes(q) || s.url.includes(q)
    })
    .sort((a, b) => {
      if (sort === 'openedAt') return b.openedAt - a.openedAt
      if (sort === 'activeDuration') return b.activeDuration - a.activeDuration
      return a.domain.localeCompare(b.domain)
    })

  return (
    <div className="p-8 max-w-4xl">
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-slate-100">☠ Tab Graveyard</h2>
        <p className="text-sm text-slate-400 mt-1">
          Tabs you've closed or abandoned. Browse your history without losing anything.
        </p>
      </div>

      {/* Controls */}
      <div className="flex gap-3 mb-6">
        <input
          type="text"
          placeholder="Search by title, domain, or URL…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 bg-slate-800 border border-slate-700 text-sm text-slate-200 placeholder-slate-500 rounded-lg px-4 py-2 focus:outline-none focus:border-indigo-500"
        />
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as SortKey)}
          className="bg-slate-800 border border-slate-700 text-sm text-slate-300 rounded-lg px-3 py-2 focus:outline-none"
        >
          <option value="openedAt">Sort: Newest</option>
          <option value="activeDuration">Sort: Most Active</option>
          <option value="domain">Sort: Domain</option>
        </select>
      </div>

      {loading ? (
        <GraveyardSkeleton />
      ) : filtered.length === 0 ? (
        <EmptyGraveyard hasSearch={!!search} />
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-slate-500 mb-4">
            {filtered.length} tab{filtered.length !== 1 ? 's' : ''} in the graveyard
          </p>
          {filtered.map((s) => (
            <GraveyardRow
              key={s.id ?? s.tabId}
              session={s}
              isSelected={selected?.id === s.id}
              onSelect={() => setSelected(selected?.id === s.id ? null : s)}
            />
          ))}
        </div>
      )}

      {/* Detail panel */}
      {selected && <DetailPanel session={selected} onClose={() => setSelected(null)} />}
    </div>
  )
}

function GraveyardRow({
  session,
  isSelected,
  onSelect,
}: {
  session: TabSession
  isSelected: boolean
  onSelect: () => void
}) {
  const icon = CATEGORY_ICONS[session.category] ?? '🌐'

  return (
    <button
      onClick={onSelect}
      className={`w-full flex items-start gap-4 p-4 rounded-xl border transition-all text-left ${
        isSelected
          ? 'border-indigo-600/60 bg-indigo-900/20'
          : 'border-slate-700 bg-slate-800 hover:border-slate-600'
      }`}
    >
      <span className="text-xl mt-0.5">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-200 truncate">{session.title || session.url}</p>
        <p className="text-xs text-slate-500 truncate">{session.domain}</p>
        <div className="flex items-center gap-3 mt-1.5">
          <span className="text-xs text-slate-600">Opened {formatDate(session.openedAt)}</span>
          {session.activeDuration > 0 && (
            <span className="text-xs text-slate-600">
              Active {formatDuration(session.activeDuration)}
            </span>
          )}
        </div>
      </div>
      <span
        className={`text-xs px-2 py-0.5 rounded-full border shrink-0 mt-0.5 ${
          session.status === 'abandoned'
            ? 'border-red-800/50 bg-red-900/20 text-red-400'
            : 'border-slate-600 bg-slate-700/50 text-slate-400'
        }`}
      >
        {session.status}
      </span>
    </button>
  )
}

function DetailPanel({ session, onClose }: { session: TabSession; onClose: () => void }) {
  return (
    <div className="fixed inset-y-0 right-0 w-80 bg-slate-800 border-l border-slate-700 p-6 shadow-2xl overflow-auto z-10">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-slate-200">Tab Details</h3>
        <button onClick={onClose} className="text-slate-500 hover:text-slate-300 text-lg leading-none">
          ×
        </button>
      </div>

      <div className="space-y-4">
        <div>
          <p className="text-xs text-slate-500 mb-1">Title</p>
          <p className="text-sm text-slate-200 break-words">{session.title || '(no title)'}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500 mb-1">Domain</p>
          <p className="text-sm text-indigo-400">{session.domain}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500 mb-1">URL</p>
          <p className="text-xs text-slate-400 break-all">{session.url}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500 mb-1">Opened</p>
          <p className="text-sm text-slate-300">{formatDate(session.openedAt)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500 mb-1">Last active</p>
          <p className="text-sm text-slate-300">{formatDate(session.lastActiveAt)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500 mb-1">Active time</p>
          <p className="text-sm text-slate-300">
            {session.activeDuration > 0 ? formatDuration(session.activeDuration) : 'Not recorded'}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500 mb-1">Visit count</p>
          <p className="text-sm text-slate-300">{session.visitCount}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500 mb-1">Status</p>
          <span
            className={`text-xs px-2 py-0.5 rounded-full border ${
              session.status === 'abandoned'
                ? 'border-red-800/50 bg-red-900/20 text-red-400'
                : 'border-slate-600 bg-slate-700/50 text-slate-400'
            }`}
          >
            {session.status}
          </span>
        </div>
      </div>

      {/* Open URL action */}
      <div className="mt-6 space-y-2">
        <a
          href={session.url}
          target="_blank"
          rel="noreferrer"
          className="block w-full text-center bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium py-2 rounded-lg transition-colors"
        >
          Open Tab
        </a>
      </div>
    </div>
  )
}

function GraveyardSkeleton() {
  return (
    <div className="space-y-2">
      {[...Array(5)].map((_, i) => (
        <div key={i} className="h-20 bg-slate-800 border border-slate-700 rounded-xl animate-pulse" />
      ))}
    </div>
  )
}

function EmptyGraveyard({ hasSearch }: { hasSearch: boolean }) {
  return (
    <div className="text-center py-20">
      <p className="text-4xl mb-4">☠</p>
      <p className="text-sm font-medium text-slate-300">
        {hasSearch ? 'No tabs match your search' : 'The graveyard is empty'}
      </p>
      <p className="text-xs text-slate-500 mt-2">
        {hasSearch
          ? 'Try different keywords.'
          : 'Closed and abandoned tabs will appear here.'}
      </p>
    </div>
  )
}
