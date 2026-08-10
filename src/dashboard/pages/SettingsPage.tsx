import { useEffect, useRef, useState } from 'react'
import { db, getSettings, updateSettings } from '../../db/database'
import type { AppSettings, TabJourney, JourneyPage } from '../../shared/types'

function sendMessage(type: string, payload?: unknown): Promise<void> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type, payload }, () => {
      void chrome.runtime.lastError
      resolve()
    })
  })
}

export function SettingsPage() {
  const [settings, setSettings]       = useState<AppSettings | null>(null)
  const [loading, setLoading]         = useState(true)
  const [saved, setSaved]             = useState(false)
  const [newDomain, setNewDomain]     = useState('')
  const [importError, setImportError] = useState<string | null>(null)
  const [importing, setImporting]     = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    getSettings()
      .then(setSettings)
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  async function save(patch: Partial<AppSettings>) {
    await updateSettings(patch)
    setSettings((prev) => (prev ? { ...prev, ...patch } : prev))
    await sendMessage('UPDATE_SETTINGS', patch)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  async function addExclusion() {
    if (!newDomain.trim() || !settings) return
    const domain = newDomain.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0]
    if (settings.excludedDomains.includes(domain)) return
    await save({ excludedDomains: [...settings.excludedDomains, domain] })
    setNewDomain('')
  }

  async function removeExclusion(domain: string) {
    if (!settings) return
    await save({ excludedDomains: settings.excludedDomains.filter((d) => d !== domain) })
  }

  async function exportJSON() {
    const [journeys, pages, settingsRows] = await Promise.all([
      db.tabJourneys.toArray(),
      db.journeyPages.toArray(),
      db.settings.toArray(),
    ])
    const settingsExport = settingsRows.map(({ id: _, ...s }) => s)
    const payload = {
      version: 3,
      exportedAt: Date.now(),
      journeys,
      pages,
      settings: settingsExport,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href     = url
    a.download = `tablog-export-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function importJSON(file: File) {
    setImportError(null)
    setImporting(true)
    try {
      const text   = await file.text()
      const parsed = JSON.parse(text) as {
        version?: number
        journeys?: TabJourney[]
        pages?: JourneyPage[]
        settings?: Partial<AppSettings>[]
      }

      const journeys: TabJourney[] = parsed.journeys ?? []
      const pages: JourneyPage[]   = parsed.pages    ?? []

      if (!Array.isArray(journeys) || !Array.isArray(pages)) {
        throw new Error('Invalid file format — expected journeys and pages arrays.')
      }

      const existingIds = new Set((await db.tabJourneys.toArray()).map((j) => j.id))
      const existingPageIds = new Set((await db.journeyPages.toArray()).map((p) => p.id))

      const newJourneys = journeys
        .filter((j) => j.id === undefined || !existingIds.has(j.id))
        .map(({ id: _, ...j }) => j)

      const newPages = pages
        .filter((p) => p.id === undefined || !existingPageIds.has(p.id))
        .map(({ id: _, ...p }) => p)

      await db.tabJourneys.bulkAdd(newJourneys as TabJourney[])
      await db.journeyPages.bulkAdd(newPages as JourneyPage[])

      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to import file.')
    } finally {
      setImporting(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  async function deleteAllData() {
    if (!confirm('Delete ALL data recorded by TabLog? This cannot be undone.')) return
    await sendMessage('CLEAR_DATA')
    alert('All data deleted.')
  }

  if (loading || !settings) {
    return (
      <div className="p-8">
        <div className="h-6 w-40 bg-slate-800 rounded animate-pulse mb-4" />
        <div className="space-y-4">
          {[...Array(5)].map((_, i) => (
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
              {settings.trackingPaused ? 'Tracking is currently paused.' : 'Tab journeys are being recorded.'}
            </p>
          </div>
          <Toggle
            checked={!settings.trackingPaused}
            onChange={() => void save({ trackingPaused: !settings.trackingPaused })}
          />
        </div>
      </Section>

      {/* Domain exclusions */}
      <Section title="Domain Exclusions" desc="Domains added here will never be tracked.">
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
              <div key={d} className="flex items-center justify-between bg-slate-700/50 rounded-lg px-3 py-2">
                <span className="text-sm text-slate-300 font-mono">{d}</span>
                <button onClick={() => void removeExclusion(d)} className="text-xs text-red-400 hover:text-red-300">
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
      <Section title="Data Retention" desc="Automatically delete journey data older than this period.">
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

      {/* Abandonment threshold */}
      <Section title="Abandonment Threshold" desc="Tabs with less focused time than this are marked abandoned when closed.">
        <div className="flex items-center gap-3">
          <select
            value={settings.abandonmentThresholdMs}
            onChange={(e) => void save({ abandonmentThresholdMs: Number(e.target.value) })}
            className="bg-slate-700 border border-slate-600 text-sm text-slate-200 rounded-lg px-3 py-2 focus:outline-none"
          >
            <option value={5_000}>5 seconds</option>
            <option value={10_000}>10 seconds</option>
            <option value={30_000}>30 seconds</option>
            <option value={60_000}>1 minute</option>
          </select>
          <p className="text-xs text-slate-500">of focused time</p>
        </div>
      </Section>
      <Section title="Data Management" desc="Export your journey data or restore from a previous export.">
        <div className="flex gap-3 mb-3">
          <button
            onClick={() => void exportJSON()}
            className="flex-1 bg-slate-700 hover:bg-slate-600 text-slate-200 text-sm py-2 rounded-lg transition-colors"
          >
            Export JSON
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
            className="flex-1 bg-slate-700 hover:bg-slate-600 text-slate-200 text-sm py-2 rounded-lg transition-colors disabled:opacity-50"
          >
            {importing ? 'Importing…' : 'Import JSON'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void importJSON(file)
            }}
          />
        </div>
        {importError && (
          <p className="text-xs text-red-400 mb-3 bg-red-900/20 border border-red-800/40 rounded-lg px-3 py-2">
            ⚠ {importError}
          </p>
        )}
        <div className="border-t border-slate-700 pt-3 mt-1">
          <button
            onClick={() => void deleteAllData()}
            className="w-full bg-red-900/40 hover:bg-red-900/60 text-red-400 text-sm py-2 rounded-lg border border-red-800/40 transition-colors"
          >
            Delete All Data
          </button>
        </div>
        <p className="text-xs text-slate-600 mt-2">
          All data is stored only in your browser's IndexedDB. Import merges without overwriting.
        </p>
      </Section>

      {/* About */}
      <Section title="About" desc="">
        <div className="space-y-1 text-xs text-slate-500">
          <p>TabLog v1.0.0</p>
          <p>Installed: {new Date(settings.installedAt).toLocaleDateString()}</p>
          <p>Privacy-first · Local-only · No backend · No accounts</p>
        </div>
      </Section>
    </div>
  )
}

function Section({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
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

function Toggle({ checked, onChange }: { checked: boolean; onChange: () => void }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      className={`relative w-11 h-6 rounded-full transition-colors shrink-0 ${checked ? 'bg-indigo-600' : 'bg-slate-600'}`}
    >
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${checked ? 'translate-x-5' : ''}`} />
    </button>
  )
}
