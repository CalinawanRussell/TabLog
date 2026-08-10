/**
 * Analytics page — secondary feature.
 * Journey-centric analytics: page counts, active time, category breakdown,
 * domain breakdown, activity by hour, and journey depth distribution.
 */
import { useState, useMemo } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, CartesianGrid,
} from 'recharts'
import { useQuery } from '../hooks/useQuery'
import { db } from '../../db/database'
import { CATEGORY_LABELS, CATEGORY_ICONS } from '../../shared/categorizer'
import type { TabCategory } from '../../shared/types'
import { formatDuration, formatShortDate } from '../../shared/utils'

// ---------------------------------------------------------------------------
// Colors
// ---------------------------------------------------------------------------

const INDIGO  = '#6366f1'
const VIOLET  = '#8b5cf6'
const AMBER   = '#f59e0b'
const EMERALD = '#10b981'
const ROSE    = '#f43f5e'
const CYAN    = '#06b6d4'
const PINK    = '#ec4899'
const LIME    = '#84cc16'
const ORANGE  = '#f97316'

const PIE_COLORS = [INDIGO, VIOLET, EMERALD, AMBER, ROSE, CYAN, PINK, LIME, ORANGE]

const CATEGORY_COLORS: Record<TabCategory, string> = {
  development:   INDIGO,
  research:      CYAN,
  education:     EMERALD,
  productivity:  VIOLET,
  social:        PINK,
  entertainment: ROSE,
  shopping:      AMBER,
  news:          ORANGE,
  other:         '#64748b',
}

type AnalyticsRange = 7 | 14 | 30 | 90

function getRange(days: AnalyticsRange): { from: number; to: number } {
  const from = new Date()
  from.setDate(from.getDate() - days)
  from.setHours(0, 0, 0, 0)
  return { from: from.getTime(), to: Date.now() }
}

// ---------------------------------------------------------------------------
// Shared components
// ---------------------------------------------------------------------------

function RangeSelector({ value, onChange }: { value: AnalyticsRange; onChange: (r: AnalyticsRange) => void }) {
  return (
    <div className="flex gap-1 bg-slate-800 border border-slate-700 rounded-lg p-1">
      {([7, 14, 30, 90] as AnalyticsRange[]).map((d) => (
        <button
          key={d}
          onClick={() => onChange(d)}
          className={`text-xs px-3 py-1.5 rounded-md transition-colors ${
            value === d ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {d}d
        </button>
      ))}
    </div>
  )
}

function ChartCard({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl p-5">
      <p className="text-sm font-semibold text-slate-200 mb-0.5">{title}</p>
      <p className="text-xs text-slate-500 mb-4">{desc}</p>
      {children}
    </div>
  )
}

function ChartSkeleton() {
  return <div className="h-44 bg-slate-700/30 rounded-lg animate-pulse" />
}

function EmptyChart() {
  return (
    <div className="h-44 flex items-center justify-center">
      <p className="text-xs text-slate-600 text-center">Not enough data yet.</p>
    </div>
  )
}

function CountTooltip({ active, payload, label }: {
  active?: boolean; payload?: Array<{ value: number; name: string; color?: string }>; label?: string
}) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs shadow-xl">
      {label && <p className="text-slate-400 mb-1.5">{label}</p>}
      {payload.map((p) => (
        <p key={p.name} className="text-slate-200 flex items-center gap-1.5">
          {p.color && <span className="w-2 h-2 rounded-full inline-block" style={{ background: p.color }} />}
          {p.name}: <span className="text-indigo-400 font-medium ml-auto pl-3">{p.value}</span>
        </p>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// 1. Daily tabs + pages opened
// ---------------------------------------------------------------------------

function DailyActivityChart({ days }: { days: AnalyticsRange }) {
  const { data, loading } = useQuery(async () => {
    const { from, to } = getRange(days)
    const journeys = await db.tabJourneys
      .where('openedAt').between(from, to, true, true).toArray()

    // Build day buckets
    const buckets = new Map<string, { tabs: number; pages: number; activeMs: number }>()
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      d.setHours(0, 0, 0, 0)
      const key = d.toISOString().slice(0, 10)
      buckets.set(key, { tabs: 0, pages: 0, activeMs: 0 })
    }

    for (const j of journeys) {
      const key = new Date(j.openedAt).toISOString().slice(0, 10)
      const b   = buckets.get(key)
      if (b) { b.tabs++; b.pages += j.pageCount; b.activeMs += j.activeDuration }
    }

    return [...buckets.entries()].map(([date, v]) => ({
      date: formatShortDate(new Date(date + 'T00:00:00').getTime()),
      Tabs: v.tabs,
      Pages: v.pages,
    }))
  }, [days])

  if (loading) return <ChartSkeleton />
  const chartData = data ?? []
  if (chartData.every((d) => d.Tabs === 0)) return <EmptyChart />

  return (
    <ResponsiveContainer width="100%" height={180}>
      <BarChart data={chartData} barSize={days > 30 ? 4 : 8}>
        <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
        <XAxis dataKey="date" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false}
          interval={days <= 14 ? 0 : days <= 30 ? 3 : 8} />
        <YAxis tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} width={24} />
        <Tooltip content={<CountTooltip />} />
        <Bar dataKey="Tabs"  fill={INDIGO}   radius={[3, 3, 0, 0]} />
        <Bar dataKey="Pages" fill={EMERALD}  radius={[3, 3, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}

// ---------------------------------------------------------------------------
// 2. Category breakdown
// ---------------------------------------------------------------------------

function CategoryChart({ days }: { days: AnalyticsRange }) {
  const { data, loading } = useQuery(async () => {
    const { from, to } = getRange(days)
    const journeys = await db.tabJourneys
      .where('openedAt').between(from, to, true, true).toArray()
    const map = new Map<TabCategory, number>()
    for (const j of journeys) {
      map.set(j.currentCategory, (map.get(j.currentCategory) ?? 0) + j.activeDuration)
    }
    return [...map.entries()]
      .filter(([, ms]) => ms > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([cat, ms]) => ({ name: cat, label: CATEGORY_LABELS[cat], icon: CATEGORY_ICONS[cat], ms }))
  }, [days])

  if (loading) return <ChartSkeleton />
  const chartData = data ?? []
  if (chartData.length === 0) return <EmptyChart />

  return (
    <div className="flex items-center gap-3">
      <ResponsiveContainer width={130} height={130}>
        <PieChart>
          <Pie data={chartData} dataKey="ms" nameKey="label"
            cx="50%" cy="50%" innerRadius={36} outerRadius={58} strokeWidth={0}>
            {chartData.map((d, i) => (
              <Cell key={i} fill={CATEGORY_COLORS[d.name as TabCategory] ?? PIE_COLORS[i % PIE_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip
            formatter={(v: number) => formatDuration(v)}
            contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', fontSize: '11px', color: '#e2e8f0' }}
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="flex-1 space-y-1.5 min-w-0">
        {chartData.slice(0, 6).map((d) => (
          <div key={d.name} className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: CATEGORY_COLORS[d.name as TabCategory] }} />
            <span className="text-xs text-slate-300 truncate flex-1">{d.icon} {d.label}</span>
            <span className="text-xs text-slate-500 shrink-0">{formatDuration(d.ms)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// 3. Journey depth distribution
// ---------------------------------------------------------------------------

function JourneyDepthChart({ days }: { days: AnalyticsRange }) {
  const { data, loading } = useQuery(async () => {
    const { from, to } = getRange(days)
    const journeys = await db.tabJourneys
      .where('openedAt').between(from, to, true, true).toArray()

    const buckets = [
      { label: '1 page',    min: 1, max: 1,   count: 0 },
      { label: '2–3 pages', min: 2, max: 3,   count: 0 },
      { label: '4–6 pages', min: 4, max: 6,   count: 0 },
      { label: '7–10',      min: 7, max: 10,  count: 0 },
      { label: '10+',       min: 11, max: Infinity, count: 0 },
    ]

    for (const j of journeys) {
      const b = buckets.find((b) => j.pageCount >= b.min && j.pageCount <= b.max)
      if (b) b.count++
    }

    return buckets
  }, [days])

  if (loading) return <ChartSkeleton />
  const chartData = data ?? []
  if (chartData.every((d) => d.count === 0)) return <EmptyChart />

  return (
    <ResponsiveContainer width="100%" height={180}>
      <BarChart data={chartData} layout="vertical" barSize={12}>
        <CartesianGrid strokeDasharray="3 3" stroke="#334155" horizontal={false} />
        <XAxis type="number" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="label" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} width={74} />
        <Tooltip content={<CountTooltip />} />
        <Bar dataKey="count" name="Journeys" fill={VIOLET} radius={[0, 3, 3, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}

// ---------------------------------------------------------------------------
// 4. Top domains
// ---------------------------------------------------------------------------

function TopDomainsChart({ days }: { days: AnalyticsRange }) {
  const { data, loading } = useQuery(async () => {
    const { from, to } = getRange(days)
    const journeys = await db.tabJourneys
      .where('openedAt').between(from, to, true, true).toArray()
    const map = new Map<string, number>()
    for (const j of journeys) {
      map.set(j.currentDomain, (map.get(j.currentDomain) ?? 0) + j.activeDuration)
    }
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([domain, ms]) => ({ domain: domain.replace(/^www\./, ''), ms }))
  }, [days])

  if (loading) return <ChartSkeleton />
  const chartData = data ?? []
  if (chartData.length === 0) return <EmptyChart />

  return (
    <ResponsiveContainer width="100%" height={180}>
      <BarChart data={chartData} layout="vertical" barSize={10}>
        <CartesianGrid strokeDasharray="3 3" stroke="#334155" horizontal={false} />
        <XAxis type="number" tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false}
          tickFormatter={(v: number) => formatDuration(v)} />
        <YAxis type="category" dataKey="domain" tick={{ fill: '#94a3b8', fontSize: 10 }} axisLine={false} tickLine={false} width={110} />
        <Tooltip
          formatter={(v: number) => [formatDuration(v), 'Active time']}
          contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: '8px', fontSize: '11px', color: '#e2e8f0' }}
        />
        <Bar dataKey="ms" name="Active time" fill={CYAN} radius={[0, 3, 3, 0]} />
      </BarChart>
    </ResponsiveContainer>
  )
}

// ---------------------------------------------------------------------------
// 5. Activity by hour
// ---------------------------------------------------------------------------

function ActivityByHourChart({ days }: { days: AnalyticsRange }) {
  const { data, loading } = useQuery(async () => {
    const { from, to } = getRange(days)
    const pages = await db.journeyPages
      .where('visitedAt').between(from, to, true, true).toArray()

    const hours = new Array(24).fill(0)
    for (const p of pages) {
      const h = new Date(p.visitedAt).getHours()
      hours[h]++
    }
    return hours.map((count, h) => ({
      hour: h === 0 ? '12a' : h < 12 ? `${h}a` : h === 12 ? '12p' : `${h - 12}p`,
      Pages: count,
    }))
  }, [days])

  if (loading) return <ChartSkeleton />
  const chartData = data ?? []
  if (chartData.every((d) => d.Pages === 0)) return <EmptyChart />

  const peak = Math.max(...chartData.map((d) => d.Pages), 1)

  return (
    <ResponsiveContainer width="100%" height={180}>
      <BarChart data={chartData} barSize={9}>
        <CartesianGrid strokeDasharray="3 3" stroke="#334155" vertical={false} />
        <XAxis dataKey="hour" tick={{ fill: '#64748b', fontSize: 9 }} axisLine={false} tickLine={false} interval={1} />
        <YAxis tick={{ fill: '#64748b', fontSize: 10 }} axisLine={false} tickLine={false} width={24} />
        <Tooltip content={<CountTooltip />} />
        <Bar dataKey="Pages" name="Pages visited" radius={[3, 3, 0, 0]}>
          {chartData.map((d, i) => (
            <Cell key={i} fill={AMBER} fillOpacity={0.2 + (d.Pages / peak) * 0.8} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

// ---------------------------------------------------------------------------
// Summary strip
// ---------------------------------------------------------------------------

function SummaryStrip({ days }: { days: AnalyticsRange }) {
  const { data, loading } = useQuery(async () => {
    const { from, to } = getRange(days)
    const journeys = await db.tabJourneys
      .where('openedAt').between(from, to, true, true).toArray()
    if (journeys.length === 0) return null

    const totalMs    = journeys.reduce((s, j) => s + j.activeDuration, 0)
    const abandoned  = journeys.filter((j) => j.status === 'abandoned').length
    const avgPages   = journeys.reduce((s, j) => s + j.pageCount, 0) / journeys.length
    const multiPage  = journeys.filter((j) => j.pageCount > 1).length

    return {
      total: journeys.length,
      avgPages: avgPages.toFixed(1),
      abandonPct: Math.round((abandoned / journeys.length) * 100),
      multiPagePct: Math.round((multiPage / journeys.length) * 100),
      totalMs,
    }
  }, [days])

  if (loading || !data) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
        {[...Array(5)].map((_, i) => (
          <div key={i} className="h-16 bg-slate-800 border border-slate-700 rounded-xl animate-pulse" />
        ))}
      </div>
    )
  }

  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
      <SummaryCard value={data.total}               label="Journeys" />
      <SummaryCard value={data.avgPages}             label="Avg pages / journey" accent />
      <SummaryCard value={`${data.multiPagePct}%`}  label="Multi-page journeys" />
      <SummaryCard value={`${data.abandonPct}%`}    label="Abandoned" />
      <SummaryCard value={formatDuration(data.totalMs)} label="Total active time" />
    </div>
  )
}

function SummaryCard({ value, label, accent = false }: { value: string | number; label: string; accent?: boolean }) {
  return (
    <div className="bg-slate-800 border border-slate-700 rounded-xl px-4 py-3">
      <p className={`text-2xl font-bold ${accent ? 'text-indigo-400' : 'text-slate-100'}`}>{value}</p>
      <p className="text-xs text-slate-400 mt-0.5">{label}</p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export function AnalyticsPage() {
  const [days, setDays] = useState<AnalyticsRange>(30)
  const stableDays = useMemo(() => days, [days])

  return (
    <div className="p-8 max-w-5xl">
      <div className="flex items-start justify-between mb-6 gap-4 flex-wrap">
        <div>
          <h2 className="text-2xl font-bold text-slate-100">Analytics</h2>
          <p className="text-sm text-slate-400 mt-1">Journey patterns and browsing trends.</p>
        </div>
        <RangeSelector value={days} onChange={setDays} />
      </div>

      <SummaryStrip days={stableDays} />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <ChartCard title="Daily Activity" desc={`Tabs opened and pages visited — last ${days} days`}>
          <DailyActivityChart days={stableDays} />
          <div className="flex gap-4 mt-2 justify-end">
            <span className="flex items-center gap-1.5 text-xs text-slate-500">
              <span className="w-3 h-2 rounded-sm bg-indigo-600 inline-block" /> Tabs
            </span>
            <span className="flex items-center gap-1.5 text-xs text-slate-500">
              <span className="w-3 h-2 rounded-sm bg-emerald-600 inline-block" /> Pages
            </span>
          </div>
        </ChartCard>

        <ChartCard title="Category Breakdown" desc="Active time by browsing category">
          <CategoryChart days={stableDays} />
        </ChartCard>

        <ChartCard title="Journey Depth" desc="How many pages deep do your journeys go?">
          <JourneyDepthChart days={stableDays} />
        </ChartCard>

        <ChartCard title="Top Domains" desc="Sites where you spend the most active time">
          <TopDomainsChart days={stableDays} />
        </ChartCard>

        <div className="md:col-span-2">
          <ChartCard title="Activity by Hour" desc="When you browse most">
            <ActivityByHourChart days={stableDays} />
          </ChartCard>
        </div>
      </div>
    </div>
  )
}
