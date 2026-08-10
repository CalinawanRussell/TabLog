/**
 * JourneysPage — the main experience.
 *
 * Shows all active tab journeys and past (closed) journeys.
 * Each journey card has a "View Journey" button that opens the detail view.
 */
import { useState, useMemo } from 'react'
import { queryActiveJourneys, queryPastJourneys } from '../../db/queries'
import { useQuery } from '../hooks/useQuery'
import type { TabJourney, TabCategory } from '../../shared/types'
import { CATEGORY_ICONS, CATEGORY_LABELS } from '../../shared/categorizer'
import { formatDuration, relativeDay, truncate } from '../../shared/utils'

interface JourneysPageProps {
  onViewJourney: (journeyId: number) => void
}

const ALL_CATEGORIES: TabCategory[] = [
  'development', 'research', 'education', 'shopping',
  'entertainment', 'social', 'productivity', 'news', 'other',
]

export function JourneysPage({ onViewJourney }: JourneysPageProps) {
  const [tab, setTab] = useState<'active' | 'past'>('active')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<TabCategory | ''>('')

  const { data: active, loading: activeLoading } = useQuery(queryActiveJourneys, [])
  const { data: past, loading: pastLoading } = useQuery(
    () => queryPastJourneys({ search: search || undefined, category: category || undefined }),
    [search, category]
  )

  const filteredActive = useMemo(() => {
    if (!active) return []
    let result = active
    if (search) {
      const q = search.toLowerCase()
      result = result.filter(
        (j) => j.currentTitle.toLowerCase().includes(q) || j.currentDomain.includes(q)
      )
    }
    if (category) result = result.filter((j) => j.currentCategory === category)
    return result
  }, [active, search, category])

  const loading = tab === 'active' ? activeLoading : pastLoading
  const items   = tab === 'active' ? filteredActive : (past ?? [])

  // Group past journeys by day
  const grouped = useMemo(() => {
    if (tab !== 'past' || !items.length) return null
    const map = new Map<string, TabJourney[]>()
    for (const j of items) {
      const day = relativeDay(j.openedAt)
      if (!map.has(day)) map.set(day, [])
      map.get(day)!.push(j)
    }
    return map
  }, [tab, items])

  return (
    <div className="p-8 max-w-4xl">
      {/* Header */}
      <div className="mb-6">
        <h2 className="text-2xl font-bold text-slate-100">Journeys</h2>
        <p className="text-sm text-slate-400 mt-1">
          Every tab tells a story. See what happened inside each one.
        </p>
      </div>

      {/* Tabs + search row */}
      <div className="flex items-center gap-3 mb-5 flex-wrap">
        <div className="flex bg-slate-800 border border-slate-700 rounded-lg p-1">
          <button
            onClick={() => setTab('active')}
            className={`text-sm px-4 py-1.5 rounded-md transition-colors ${
              tab === 'active' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Active
            {active && (
              <span className={`ml-2 text-xs px-1.5 py-0.5 rounded-full ${
                tab === 'active' ? 'bg-white/20 text-white' : 'bg-slate-700 text-slate-400'
              }`}>
                {active.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setTab('past')}
            className={`text-sm px-4 py-1.5 rounded-md transition-colors ${
              tab === 'past' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Past
          </button>
        </div>

        <div className="flex-1 min-w-48">
          <input
            type="text"
            placeholder="Search journeys…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 text-sm text-slate-200 placeholder-slate-500 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Category filter pills */}
      <div className="flex flex-wrap gap-1.5 mb-6">
        <button
          onClick={() => setCategory('')}
          className={`text-xs px-3 py-1 rounded-full border transition-colors ${
            !category
              ? 'bg-indigo-600/30 border-indigo-600/60 text-indigo-300'
              : 'border-slate-700 text-slate-500 hover:text-slate-300'
          }`}
        >
          All
        </button>
        {ALL_CATEGORIES.map((c) => (
          <button
            key={c}
            onClick={() => setCategory(category === c ? '' : c)}
            className={`text-xs px-3 py-1 rounded-full border transition-colors ${
              category === c
                ? 'bg-indigo-600/30 border-indigo-600/60 text-indigo-300'
                : 'border-slate-700 text-slate-500 hover:text-slate-300'
            }`}
          >
            {CATEGORY_ICONS[c]} {CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>

      {/* Content */}
      {loading ? (
        <JourneysSkeleton />
      ) : items.length === 0 ? (
        <EmptyState tab={tab} hasFilters={!!(search || category)} />
      ) : tab === 'active' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {items.map((j) => (
            <JourneyCard key={j.id} journey={j} onView={() => onViewJourney(j.id!)} />
          ))}
        </div>
      ) : (
        <div className="space-y-8">
          {[...(grouped ?? new Map()).entries()].map(([day, journeys]: [string, TabJourney[]]) => (
            <div key={day}>
              <div className="flex items-center gap-3 mb-3">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-widest">{day}</p>
                <div className="flex-1 h-px bg-slate-800" />
                <p className="text-xs text-slate-600">{journeys.length} journey{journeys.length !== 1 ? 's' : ''}</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {journeys.map((j) => (
                  <JourneyCard key={j.id} journey={j} onView={() => onViewJourney(j.id!)} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Journey card
// ---------------------------------------------------------------------------

function JourneyCard({ journey, onView }: { journey: TabJourney; onView: () => void }) {
  const icon = CATEGORY_ICONS[journey.currentCategory] ?? '🌐'

  const statusColor = {
    active:    'bg-green-500',
    closed:    'bg-slate-500',
    abandoned: 'bg-red-500',
  }[journey.status]

  const statusLabel = {
    active:    'Active',
    closed:    'Closed',
    abandoned: 'Abandoned',
  }[journey.status]

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl p-5 hover:border-slate-600 transition-all flex flex-col gap-4">
      {/* Header row */}
      <div className="flex items-start gap-3">
        <span className="text-2xl shrink-0 mt-0.5">{icon}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-100 truncate leading-snug">
            {journey.currentTitle || journey.currentDomain}
          </p>
          <p className="text-xs text-indigo-400 mt-0.5 truncate">{journey.currentDomain}</p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className={`w-2 h-2 rounded-full ${statusColor}`} />
          <span className="text-xs text-slate-500">{statusLabel}</span>
        </div>
      </div>

      {/* Stats row */}
      <div className="flex items-center gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1">
          <span className="text-slate-400 font-medium">{journey.pageCount}</span>
          {journey.pageCount === 1 ? 'page' : 'pages'}
        </span>
        {journey.activeDuration > 0 && (
          <span className="flex items-center gap-1">
            <span className="text-slate-400 font-medium">{formatDuration(journey.activeDuration)}</span>
            active
          </span>
        )}
        <span className="ml-auto">{relativeDay(journey.openedAt)}</span>
      </div>

      {/* Page preview — mini path */}
      <PagePreview journeyId={journey.id!} pageCount={journey.pageCount} />

      {/* Action */}
      <button
        onClick={onView}
        className="w-full text-center text-sm font-medium py-2 rounded-lg bg-indigo-600/20 border border-indigo-600/40 text-indigo-300 hover:bg-indigo-600/30 transition-colors"
      >
        View Journey →
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Page preview — shows first 3 pages of the journey as a mini path
// ---------------------------------------------------------------------------

function PagePreview({ journeyId, pageCount }: { journeyId: number; pageCount: number }) {
  const { data: pages } = useQuery(
    async () => {
      const { queryJourneyPages } = await import('../../db/queries')
      return queryJourneyPages(journeyId)
    },
    [journeyId]
  )

  if (!pages || pages.length === 0) return null

  const preview = pages.slice(0, 3)
  const more    = pageCount - preview.length

  return (
    <div className="space-y-1">
      {preview.map((page, i) => (
        <div key={page.id ?? i} className="flex items-center gap-2">
          {i > 0 && <div className="w-3 shrink-0" />}
          {i > 0 && <div className="w-px h-3 bg-slate-700 shrink-0 -mt-2" style={{ marginLeft: 5 }} />}
          <div className="flex items-center gap-1.5 min-w-0">
            {i > 0 && <span className="text-slate-600 text-xs shrink-0">↳</span>}
            <span className="text-xs text-slate-500 truncate">
              {truncate(page.title || page.domain, 36)}
            </span>
          </div>
        </div>
      ))}
      {more > 0 && (
        <p className="text-xs text-slate-600 pl-4">+ {more} more page{more !== 1 ? 's' : ''}</p>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Skeleton / empty
// ---------------------------------------------------------------------------

function JourneysSkeleton() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {[...Array(6)].map((_, i) => (
        <div key={i} className="h-48 bg-slate-800 border border-slate-700 rounded-xl animate-pulse" />
      ))}
    </div>
  )
}

function EmptyState({ tab, hasFilters }: { tab: 'active' | 'past'; hasFilters: boolean }) {
  if (hasFilters) {
    return (
      <div className="text-center py-20">
        <p className="text-4xl mb-4">🔍</p>
        <p className="text-sm font-medium text-slate-300">No journeys match your filters</p>
        <p className="text-xs text-slate-500 mt-2">Try adjusting the search or category.</p>
      </div>
    )
  }

  if (tab === 'active') {
    return (
      <div className="text-center py-20">
        <p className="text-4xl mb-4">🗂️</p>
        <p className="text-sm font-medium text-slate-300">No active journeys</p>
        <p className="text-xs text-slate-500 mt-2 max-w-xs mx-auto">
          Open some tabs and TabLog will start tracking their journeys.
        </p>
      </div>
    )
  }

  return (
    <div className="text-center py-20">
      <p className="text-4xl mb-4">📖</p>
      <p className="text-sm font-medium text-slate-300">No past journeys yet</p>
      <p className="text-xs text-slate-500 mt-2">Closed tabs will appear here.</p>
    </div>
  )
}
