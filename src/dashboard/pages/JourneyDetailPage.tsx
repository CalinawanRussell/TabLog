/**
 * JourneyDetailPage — the per-tab story view.
 *
 * Shows the full ordered history of pages visited within a single tab,
 * with timing, active duration per page, domains, and context.
 */
import { useMemo } from 'react'
import { getJourneyById, queryJourneyPages } from '../../db/queries'
import { useQuery } from '../hooks/useQuery'
import type { TabJourney, JourneyPage } from '../../shared/types'
import { CATEGORY_ICONS, CATEGORY_LABELS } from '../../shared/categorizer'
import { formatDuration, formatDate, formatTime } from '../../shared/utils'

interface JourneyDetailPageProps {
  journeyId: number
  onBack: () => void
}

export function JourneyDetailPage({ journeyId, onBack }: JourneyDetailPageProps) {
  const { data: journey, loading: journeyLoading } = useQuery(
    () => getJourneyById(journeyId),
    [journeyId]
  )

  const { data: pages, loading: pagesLoading } = useQuery(
    () => queryJourneyPages(journeyId),
    [journeyId]
  )

  const loading = journeyLoading || pagesLoading

  const uniqueDomains = useMemo(() => {
    if (!pages) return []
    return [...new Set(pages.map((p) => p.domain))]
  }, [pages])

  if (loading) return <JourneyDetailSkeleton onBack={onBack} />

  if (!journey) {
    return (
      <div className="p-8">
        <BackButton onClick={onBack} />
        <div className="text-center py-20">
          <p className="text-4xl mb-4">⚠️</p>
          <p className="text-sm text-slate-400">Journey not found.</p>
        </div>
      </div>
    )
  }

  const icon = CATEGORY_ICONS[journey.currentCategory] ?? '🌐'
  const totalPages = pages?.length ?? 0

  return (
    <div className="p-8 max-w-3xl">
      {/* Back */}
      <BackButton onClick={onBack} />

      {/* Journey header */}
      <div className="mt-4 mb-8">
        <div className="flex items-start gap-4">
          <span className="text-4xl shrink-0 mt-1">{icon}</span>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-bold text-slate-100 break-words leading-snug">
              {journey.currentTitle || journey.currentDomain}
            </h2>
            <p className="text-sm text-indigo-400 mt-1">{journey.currentDomain}</p>

            {/* Stats strip */}
            <div className="flex flex-wrap gap-x-6 gap-y-1 mt-3 text-xs text-slate-500">
              <span>
                <span className="text-slate-300 font-medium">{totalPages}</span>{' '}
                {totalPages === 1 ? 'page' : 'pages'}
              </span>
              {journey.activeDuration > 0 && (
                <span>
                  <span className="text-slate-300 font-medium">{formatDuration(journey.activeDuration)}</span>{' '}
                  active
                </span>
              )}
              <span>
                <span className="text-slate-300 font-medium">{uniqueDomains.length}</span>{' '}
                {uniqueDomains.length === 1 ? 'domain' : 'domains'}
              </span>
              <span>Opened {formatDate(journey.openedAt)}</span>
              {journey.closedAt && <span>Closed {formatDate(journey.closedAt)}</span>}
              <JourneyStatusBadge status={journey.status} />
            </div>
          </div>
        </div>

        {/* Domain tags */}
        {uniqueDomains.length > 1 && (
          <div className="flex flex-wrap gap-1.5 mt-4 pl-16">
            {uniqueDomains.map((d) => (
              <span key={d} className="text-xs bg-slate-700/60 border border-slate-600 text-slate-400 px-2 py-0.5 rounded-md">
                {d}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* The journey path */}
      {!pages || pages.length === 0 ? (
        <div className="text-center py-12">
          <p className="text-xs text-slate-600">No pages recorded for this journey.</p>
        </div>
      ) : (
        <div className="relative">
          {/* Vertical connector line */}
          <div className="absolute left-[19px] top-5 bottom-5 w-px bg-slate-700/80" />

          <div className="space-y-2">
            {pages.map((page, index) => (
              <PageStep
                key={page.id ?? index}
                page={page}
                index={index}
                isLast={index === pages.length - 1}
                isActive={journey.status === 'active' && index === pages.length - 1}
              />
            ))}
          </div>
        </div>
      )}

      {/* Opener context */}
      {journey.openerJourneyId && (
        <OpenerContext openerJourneyId={journey.openerJourneyId} />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Individual page step in the journey
// ---------------------------------------------------------------------------

function PageStep({
  page,
  index,
  isLast,
  isActive,
}: {
  page: JourneyPage
  index: number
  isLast: boolean
  isActive: boolean
}) {
  const icon     = CATEGORY_ICONS[page.categoryOverride ?? page.category] ?? '🌐'
  const duration = page.leftAt
    ? page.leftAt - page.visitedAt
    : page.activeDuration > 0
      ? page.activeDuration
      : null

  return (
    <div className="flex items-start gap-4">
      {/* Step indicator */}
      <div className="flex flex-col items-center shrink-0 pt-1">
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg z-10 relative ${
            isActive
              ? 'bg-indigo-600/30 border-2 border-indigo-500/60 ring-2 ring-indigo-500/20'
              : isLast
                ? 'bg-slate-700 border border-slate-600'
                : 'bg-slate-800 border border-slate-700'
          }`}
        >
          {isActive ? (
            <span className="text-base">{icon}</span>
          ) : (
            <span className="text-base">{icon}</span>
          )}
        </div>
      </div>

      {/* Page content */}
      <div
        className={`flex-1 min-w-0 pb-4 ${
          isActive
            ? 'bg-indigo-900/10 border border-indigo-800/30 rounded-xl p-4 -ml-1'
            : ''
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-600 font-mono">{index + 1}</span>
              {isActive && (
                <span className="text-xs bg-green-900/30 border border-green-800/40 text-green-400 px-1.5 py-0.5 rounded-full">
                  Current page
                </span>
              )}
            </div>
            <p className={`text-sm font-medium mt-1 break-words leading-snug ${
              isActive ? 'text-slate-100' : 'text-slate-200'
            }`}>
              {page.title || page.domain}
            </p>
            <p className="text-xs text-slate-500 truncate mt-0.5">{page.url}</p>
          </div>

          {/* Right side: time */}
          <div className="text-right shrink-0 text-xs text-slate-600 space-y-0.5">
            <p>{formatTime(page.visitedAt)}</p>
            {duration && duration > 1000 && (
              <p className="text-slate-500">{formatDuration(duration)}</p>
            )}
          </div>
        </div>

        {/* Category */}
        <div className="flex items-center gap-1.5 mt-2">
          <span className="text-xs text-slate-600">
            {CATEGORY_ICONS[page.category]} {CATEGORY_LABELS[page.category]}
          </span>
          {page.domain !== (index === 0 ? '' : page.domain) && index > 0 && (
            <span className="text-xs text-slate-700">· {page.domain}</span>
          )}
        </div>

        {/* Open link */}
        <div className="mt-2">
          <a
            href={page.url}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-indigo-500 hover:text-indigo-300 transition-colors"
          >
            Open ↗
          </a>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Opener context
// ---------------------------------------------------------------------------

function OpenerContext({ openerJourneyId }: { openerJourneyId: number }) {
  const { data: opener } = useQuery(
    () => getJourneyById(openerJourneyId),
    [openerJourneyId]
  )

  if (!opener) return null

  return (
    <div className="mt-8 pt-6 border-t border-slate-700">
      <p className="text-xs font-medium text-slate-500 mb-3 uppercase tracking-wide">
        Opened from
      </p>
      <div className="flex items-center gap-3 bg-slate-800/60 border border-slate-700 rounded-xl p-4">
        <span className="text-xl shrink-0">{CATEGORY_ICONS[opener.currentCategory] ?? '🌐'}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-slate-200 truncate">{opener.currentTitle || opener.currentDomain}</p>
          <p className="text-xs text-slate-500">{opener.currentDomain}</p>
        </div>
        <p className="text-xs text-slate-600 shrink-0">{formatDate(opener.openedAt)}</p>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-300 transition-colors group"
    >
      <span className="group-hover:-translate-x-0.5 transition-transform">←</span>
      Back to Journeys
    </button>
  )
}

function JourneyStatusBadge({ status }: { status: TabJourney['status'] }) {
  const map = {
    active:    { color: 'text-green-400', dot: 'bg-green-500' },
    closed:    { color: 'text-slate-400', dot: 'bg-slate-500' },
    abandoned: { color: 'text-red-400',   dot: 'bg-red-500'   },
  }
  const s = map[status]
  return (
    <span className={`flex items-center gap-1 ${s.color}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {status}
    </span>
  )
}

function JourneyDetailSkeleton({ onBack }: { onBack: () => void }) {
  return (
    <div className="p-8 max-w-3xl">
      <BackButton onClick={onBack} />
      <div className="mt-4 space-y-4 animate-pulse">
        <div className="flex gap-4">
          <div className="w-12 h-12 bg-slate-700 rounded-xl shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="h-5 bg-slate-700 rounded w-3/4" />
            <div className="h-3 bg-slate-800 rounded w-1/3" />
          </div>
        </div>
        <div className="space-y-3 mt-8">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex gap-4">
              <div className="w-10 h-10 bg-slate-700 rounded-xl shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 bg-slate-800 rounded w-2/3" />
                <div className="h-2 bg-slate-800 rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
