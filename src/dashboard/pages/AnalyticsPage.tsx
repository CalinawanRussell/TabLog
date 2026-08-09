// Analytics page — Phase 5 will populate this with real charts.
// Phase 1: structural shell with clear placeholders.

export function AnalyticsPage() {
  return (
    <div className="p-8 max-w-4xl">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-slate-100">Analytics</h2>
        <p className="text-sm text-slate-400 mt-1">
          Patterns, lifespan distributions, and time breakdowns.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {[
          { title: 'Tabs Over Time',          desc: 'How many tabs you open per day' },
          { title: 'Active Browsing Time',     desc: 'Total focused time per day' },
          { title: 'Tab Lifespan Distribution', desc: 'How long tabs typically stay open' },
          { title: 'Category Breakdown',       desc: 'Development, research, entertainment…' },
          { title: 'Activity by Hour',         desc: 'When you browse most' },
          { title: 'Revisit Frequency',        desc: 'Tabs you return to vs one-timers' },
        ].map((card) => (
          <PlaceholderCard key={card.title} title={card.title} desc={card.desc} />
        ))}
      </div>
    </div>
  )
}

function PlaceholderCard({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
      <p className="text-sm font-semibold text-slate-200 mb-1">{title}</p>
      <p className="text-xs text-slate-500 mb-4">{desc}</p>
      <div className="h-28 bg-slate-700/30 rounded-lg flex items-center justify-center">
        <p className="text-xs text-slate-600">Coming in Phase 5</p>
      </div>
    </div>
  )
}
