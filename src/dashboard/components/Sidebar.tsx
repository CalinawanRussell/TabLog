import type { NavPage } from '../Dashboard'

interface NavItem {
  id: NavPage
  label: string
  icon: string
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview',  label: 'Dashboard',   icon: '📊' },
  { id: 'timeline',  label: 'Timeline',    icon: '🕐' },
  { id: 'graveyard', label: 'Tab Graveyard', icon: '☠' },
  { id: 'analytics', label: 'Analytics',   icon: '📈' },
  { id: 'domains',   label: 'Domains',     icon: '🌐' },
  { id: 'cleanup',   label: 'Cleanup',     icon: '🧹' },
  { id: 'settings',  label: 'Settings',    icon: '⚙️' },
]

interface SidebarProps {
  current: NavPage
  onChange: (page: NavPage) => void
}

export function Sidebar({ current, onChange }: SidebarProps) {
  return (
    <aside className="w-56 shrink-0 bg-slate-800/60 border-r border-slate-700 flex flex-col min-h-screen">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-slate-700">
        <div className="flex items-center gap-2.5">
          <span className="text-2xl">🏺</span>
          <div>
            <h1 className="text-sm font-bold text-slate-100 leading-tight">Tab Archaeology</h1>
            <p className="text-xs text-slate-500">v0.1.0</p>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-0.5">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            onClick={() => onChange(item.id)}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors text-left ${
              current === item.id
                ? 'bg-indigo-600/30 text-indigo-300 font-medium'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/50'
            }`}
          >
            <span className="text-base leading-none">{item.icon}</span>
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      {/* Footer */}
      <div className="px-5 py-4 border-t border-slate-700">
        <p className="text-xs text-slate-600">All data stays on your device.</p>
      </div>
    </aside>
  )
}
