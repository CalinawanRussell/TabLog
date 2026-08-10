import { useState, useEffect } from 'react'
import { Sidebar } from './components/Sidebar'
import { OverviewPage } from './pages/OverviewPage'
import { JourneysPage } from './pages/JourneysPage'
import { JourneyDetailPage } from './pages/JourneyDetailPage'
import { AnalyticsPage } from './pages/AnalyticsPage'
import { CleanupPage } from './pages/CleanupPage'
import { SettingsPage } from './pages/SettingsPage'

export type NavPage =
  | 'overview'
  | 'journeys'
  | 'analytics'
  | 'cleanup'
  | 'settings'

export function Dashboard() {
  const [page, setPage] = useState<NavPage>(() => {
    const hash  = window.location.hash.replace('#', '') as NavPage
    const valid: NavPage[] = ['overview', 'journeys', 'analytics', 'cleanup', 'settings']
    return valid.includes(hash) ? hash : 'overview'
  })

  // When viewing a journey detail, store the journey id here
  const [detailJourneyId, setDetailJourneyId] = useState<number | null>(null)

  useEffect(() => {
    window.location.hash = page
  }, [page])

  function navigate(dest: NavPage) {
    setDetailJourneyId(null)
    setPage(dest)
  }

  function openJourneyDetail(journeyId: number) {
    setDetailJourneyId(journeyId)
  }

  function closeJourneyDetail() {
    setDetailJourneyId(null)
  }

  return (
    <div className="flex min-h-screen bg-slate-900">
      <Sidebar current={page} onChange={navigate} />
      <main className="flex-1 overflow-auto">
        {/* Journey detail overlays the journeys page */}
        {detailJourneyId !== null ? (
          <JourneyDetailPage
            journeyId={detailJourneyId}
            onBack={closeJourneyDetail}
          />
        ) : (
          <>
            {page === 'overview'  && <OverviewPage  onNavigate={navigate} />}
            {page === 'journeys'  && <JourneysPage  onViewJourney={openJourneyDetail} />}
            {page === 'analytics' && <AnalyticsPage />}
            {page === 'cleanup'   && <CleanupPage   onNavigate={navigate} />}
            {page === 'settings'  && <SettingsPage  />}
          </>
        )}
      </main>
    </div>
  )
}
