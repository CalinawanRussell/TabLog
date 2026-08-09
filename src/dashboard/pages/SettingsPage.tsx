import { useEffect, useState } from 'react'
import { db, getSettings, updateSettings } from '../../db/database'
import type { AppSettings } from '../../shared/types'

export function SettingsPage() {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [saved, setSaved] = useState(false)
  const [newDomain, setNewDomain] = useState('')

  useEffect(() => {
    getSettings()
      .then(setSettings)
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  async function save(patch: Partial<AppSettings>) {
    await updateSettings(patch)
    setSettings((prev) => (prev ? { ...prev, ...patch } : prev))
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  async function addExclusion() {
    if (!newDomain.trim() || !settings) return
    const domain = newDomain.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0]
    if (settings.excludedDomains.includes(domain)) return
    const updated = [...settings.excludedDomains, domain]
    await save({ excludedDomains: updated })
    setNewDomain('')
  }

  async function removeExclusion(domain: string) {
    if (!settings) return
    await save({ excludedDomains: settings.excludedDomains.filter((d) => d !== domain) })
  }

  async function deleteAllData() {
    if (!confirm('Delete ALL browsing data recorded by Tab Archaeology? This cannot be undone.')) return
    await db.tabSessions.clear()
    await db.timelineEvents.clear()
    alert('All data deleted.')
  }

  async function exportJSON() {
    const [sessions, events] = await Promise.all([
      db.tabSessions.toArray(),
      db.timelineEvents.toArray(),
    ])
    const blob = new Blob(
      [JSON.stringify({ sessions, events }, null, 2)],
      { type: 'application/json' }
    )
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `tab-archaeology-export-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  if (loading || !settings) {
    return (
      <div className="p-8">
        <div className="h-6 w-40 bg-slate-800 rounded animate-pulse mb-4" />
        <div className="space-y-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-20 bg-slate-800 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="p-8 max-w-2xl">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h2 className="text-2xl font-bold text-slate-100">Settings</h2>
          <p className="text-sm text-slate-400 mt-1">Privacy controls and data management.</p>
        </div>
        {saved && (
          <span className="text-xs text-green-400 bg-green-900/30 border border-green-800/40 px-3 py-1.5 rounded-lg">
            ✓ Saved
          </span>
        )}
      </div>

      {/* Tracking toggle */}
      <Section title="Tracking" desc="Pause tracking without losing existing data.">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-slate-200">Track tab activity</p>
            <p className="text-xs text-slate-500 mt-0.5">
              {settings.trackingPaused
                ? 'Tracking is currently paused.'
                : 'Tab activity is being recorded.'}
            </p>
          </div>
          <button
            onClick={() => save({ trackingPaused: !settings.trackingPaused })}
            className={`relative w-11 h-6 rounded-full transition-colors ${
              settings.trackingPaused ? 'bg-slate-600' : 'bg-indigo-600'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                settings.trackingPaused ? '' : 'translate-x-5'
              }`}
            />
          </button>
        </div>
      </Section>

      {/* Domain exclusions */}
      <Section
        title="Domain Exclusions"
        desc="Domains you add here will never be tracked."
      >
        <div className="flex gap-2 mb-3">
          <input
            type="text"
            placeholder="e.g. gmail.com"
            value={newDomain}
            onChange={(e) => setNewDomain(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void addExclusion()}
            className="flex-1 bg-slate-700 border border-slate-600 text-sm text-slate-200 placeholder-slate-500 rounded-lg px-3 py-2 focus:outline-none focus:border-indigo-500"
          />
          <button
            onClick={() => void addExclusion()}
            className="bg-indigo-600 hover:bg-indigo-500 text-white text-sm px-4 py-2 rounded-lg transition-colors"
          >
            Add
          </button>
        </div>
        {settings.excludedDomains.length > 0 ? (
          <div className="space-y-1">
            {settings.excludedDomains.map((d) => (
              <div
                key={d}
                className="flex items-center justify-between bg-slate-700/50 rounded-lg px-3 py-2"
              >
                <span className="text-sm text-slate-300">{d}</span>
                <button
                  onClick={() => void removeExclusion(d)}
                  className="text-xs text-red-400 hover:text-red-300"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-600">No exclusions set.</p>
        )}
      </Section>

      {/* Data retention */}
      <Section title="Data Retention" desc="Automatically delete data older than this period.">
        <div className="flex items-center gap-3">
          <select
            value={settings.retentionDays}
            onChange={(e) => void save({ retentionDays: Number(e.target.value) })}
            className="bg-slate-700 border border-slate-600 text-sm text-slate-200 rounded-lg px-3 py-2 focus:outline-none"
          >
            <option value={7}>7 days</option>
            <option value={30}>30 days</option>
            <option value={90}>90 days</option>
            <option value={0}>Keep forever</option>
          </select>
          <p className="text-xs text-slate-500">
            {settings.retentionDays === 0
              ? 'Data is kept indefinitely.'
              : `Data older than ${settings.retentionDays} days is deleted automatically.`}
          </p>
        </div>
      </Section>

      {/* Forgotten tab threshold */}
      <Section
        title="Forgotten Tab Threshold"
        desc="Tabs inactive longer than this appear in Cleanup suggestions."
      >
        <div className="flex items-center gap-3">
          <select
            value={settings.forgottenTabThresholdDays}
            onChange={(e) => void save({ forgottenTabThresholdDays: Number(e.target.value) })}
            className="bg-slate-700 border border-slate-600 text-sm text-slate-200 rounded-lg px-3 py-2 focus:outline-none"
          >
            <option value={3}>3 days</option>
            <option value={7}>7 days</option>
            <option value={14}>14 days</option>
            <option value={30}>30 days</option>
          </select>
        </div>
      </Section>

      {/* Data management */}
      <Section title="Data Management" desc="Export or delete your locally stored data.">
        <div className="flex gap-3">
          <button
            onClick={() => void exportJSON()}
            className="flex-1 bg-slate-700 hover:bg-slate-600 text-slate-200 text-sm py-2 rounded-lg transition-colors"
          >
            Export JSON
          </button>
          <button
            onClick={() => void deleteAllData()}
            className="flex-1 bg-red-900/40 hover:bg-red-900/60 text-red-400 text-sm py-2 rounded-lg border border-red-800/40 transition-colors"
          >
            Delete All Data
          </button>
        </div>
        <p className="text-xs text-slate-600 mt-2">
          You own your data. It is stored only in your browser's IndexedDB.
        </p>
      </Section>

      {/* About */}
      <Section title="About" desc="">
        <div className="space-y-1 text-xs text-slate-500">
          <p>Tab Archaeology v0.1.0</p>
          <p>Installed: {new Date(settings.installedAt).toLocaleDateString()}</p>
          <p>Privacy-first · Local-only · No backend · No accounts</p>
        </div>
      </Section>
    </div>
  )
}

function Section({
  title,
  desc,
  children,
}: {
  title: string
  desc: string
  children: React.ReactNode
}) {
  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl p-5 mb-4">
      <div className="mb-4">
        <p className="text-sm font-semibold text-slate-200">{title}</p>
        {desc && <p className="text-xs text-slate-500 mt-0.5">{desc}</p>}
      </div>
      {children}
    </div>
  )
}
