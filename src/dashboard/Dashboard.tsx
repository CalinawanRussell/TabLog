import { useState } from 'react'
import { Sidebar } from './components/Sidebar'
import { OverviewPage } from './pages/OverviewPage'
import { TimelinePage } from './pages/TimelinePage'
import { GraveyardPage } from './pages/GraveyardPage'
import { AnalyticsPage } from './pages/AnalyticsPage'
import { DomainsPage } from './pages/DomainsPage'
import { CleanupPage } from './pages/CleanupPage'
import { SettingsPage } from './pages/SettingsPage'

export type NavPage =
  | 'overview'
  | 'timeline'
  | 'graveyard'
  | 'analytics'
  | 'domains'
  | 'cleanup'
  | 'settings'

export function Dashboard() {
  const [page, setPage] = useState<NavPage>('overview')

  return (
    <div className="flex min-h-screen bg-slate-900">
      <Sidebar current={page} onChange={setPage} />
      <main className="flex-1 overflow-auto">
        {page === 'overview'  && <OverviewPage  onNavigate={setPage} />}
        {page === 'timeline'  && <TimelinePage  />}
        {page === 'graveyard' && <GraveyardPage />}
        {page === 'analytics' && <AnalyticsPage />}
        {page === 'domains'   && <DomainsPage   />}
        {page === 'cleanup'   && <CleanupPage   onNavigate={setPage} />}
        {page === 'settings'  && <SettingsPage  />}
      </main>
    </div>
  )
}
