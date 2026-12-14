'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import AppShell from '@/components/AppShell'
import ProfileMenu from '@/components/ProfileMenu'

const LOOKBACK_DAYS = {
  '1d': 1,
  '7d': 7,
  '30d': 30,
}

const ROUTES = { analyze: '/analyze', resume: '/profile' }

const displayFont = 'font-[family-name:var(--font-display)]'

const STATUS_META = {
  not_applied: { label: 'Not Applied', dot: 'bg-[#B9B5A8]' },
  applied: { label: 'Applied', dot: 'bg-[#2F6FED]' },
  oa: { label: 'OA', dot: 'bg-[#B7791F]' },
  interview: { label: 'Interview', dot: 'bg-[#7C4DDB]' },
  rejected: { label: 'Rejected', dot: 'bg-[#C2410C]' },
  offer: { label: 'Offer', dot: 'bg-[#0B6E4F]' },
}

const PIPELINE_STAGES = ['applied', 'oa', 'interview', 'offer']

function getMaxAllowedYears(experienceLevel = 'Fresher') {
  const level = String(experienceLevel || '').toLowerCase().trim()
  if (/fresher|intern|internship|student|entry|new grad/.test(level)) {
    return 0
  }
  const match = level.match(/(\d+)/)
  return match ? Number(match[1]) : 0
}

function getJobTimestamp(job) {
  const raw = job?.scraped_at || job?.posted_date || job?.created_at
  const ts = raw ? new Date(raw).getTime() : NaN
  return Number.isFinite(ts) ? ts : null
}

function isJobAllowedForExperience(item, experienceLevel = 'Fresher') {
  const maxYears = getMaxAllowedYears(experienceLevel)
  const job = item?.jobs || item || {}
  const title = String(job.title || '').toLowerCase()
  const jdText = String(job.jd_text || '').toLowerCase()
  const reasoning = String(item?.reasoning || '').toLowerCase()

  if (maxYears <= 1) {
    if (/\b(principal|staff|senior|sr\.?|lead|director|vp|head of|manager)\b/.test(title)) {
      return false
    }
  }

  const combined = `${title} ${jdText} ${reasoning}`
  const patterns = [
    /\b(\d+)\s*\+\s*(?:years?|yrs?)\b/g,
    /\b\d+\s*(?:-|to)\s*(\d+)\s*(?:years?|yrs?)\b/g,
    /\b(?:minimum|min\.?|at least)\s+(?:of\s+)?(\d+)\s*(?:years?|yrs?)\b/g,
    /\b(\d+)\s*(?:years?|yrs?)\s+(?:of\s+)?(?:experience|exp)\b/g,
  ]

  for (const regex of patterns) {
    for (const match of combined.matchAll(regex)) {
      const yearsReq = Number(match[1])
      if (yearsReq > maxYears) {
        return false
      }
    }
  }

  return true
}

function timeAgo(ts) {
  if (ts === null) return 'Date unknown'
  const mins = Math.max(0, Math.round((Date.now() - ts) / 60000))
  if (mins < 60) return `${Math.max(1, mins)}m ago`
  const hrs = Math.round(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.round(hrs / 24)
  return `${days}d ago`
}

function fitColor(score) {
  if (score >= 85) return '#0B6E4F'
  if (score >= 70) return '#B7791F'
  return '#5E6158'
}

/* ---------- small presentational pieces ---------- */

function FitRing({ score = 0, size = 56 }) {
  const r = 20
  const c = 2 * Math.PI * r
  const pct = Math.max(0, Math.min(100, score))
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${score}% fit`}>
      <svg viewBox="0 0 48 48" className="-rotate-90" width={size} height={size}>
        <circle cx="24" cy="24" r={r} fill="none" stroke="#E7E2D5" strokeWidth="4" />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          stroke={fitColor(score)}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (c * pct) / 100}
          style={{ transition: 'stroke-dashoffset .8s cubic-bezier(.2,.7,.2,1)' }}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-[13px] font-semibold tabular-nums">{score}</span>
    </div>
  )
}

function Panel({ title, subtitle, action, className = '', children }) {
  return (
    <section className={`rounded-2xl border border-[#DDD8CB] bg-white p-6 ${className}`}>
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-[#5E6158]">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

function EmptyNote({ children }) {
  return (
    <div className="grid min-h-[120px] place-items-center rounded-xl border border-dashed border-[#DDD8CB] bg-[#FBFAF6] px-5 py-7 text-center text-sm text-[#5E6158]">
      {children}
    </div>
  )
}

function StatCard({ label, value, hint }) {
  return (
    <div className="rounded-2xl border border-[#DDD8CB] bg-white p-6">
      <p className="text-xs font-medium uppercase tracking-wider text-[#5E6158]">{label}</p>
      <p className={`${displayFont} mt-3 text-4xl leading-none tabular-nums xl:text-5xl`}>{value}</p>
      <p className="mt-3 text-xs text-[#5E6158]">{hint}</p>
    </div>
  )
}

function SkeletonDashboard() {
  return (
    <div className="mx-auto max-w-[1440px] animate-pulse space-y-8 px-6 py-10 sm:px-10 xl:px-14" aria-busy="true">
      <p className="sr-only" role="status">Loading your matches...</p>
      <div className="h-24 rounded-2xl bg-[#E7E2D5]" />
      <div className="grid grid-cols-2 gap-5 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-36 rounded-2xl bg-[#E7E2D5]" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="h-72 rounded-2xl bg-[#E7E2D5] lg:col-span-2" />
        <div className="h-72 rounded-2xl bg-[#E7E2D5]" />
      </div>
    </div>
  )
}

/* ---------- page ---------- */

export default function DashboardPage() {
  const [allJobs, setAllJobs] = useState([])
  const [experienceLevel, setExperienceLevel] = useState('Fresher')
  const [threshold, setThreshold] = useState(70)
  const [userEmail, setUserEmail] = useState('')
  const [lookback, setLookback] = useState('7d')
  const [sortBy, setSortBy] = useState('fit')
  const [statusFilter, setStatusFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [copiedId, setCopiedId] = useState(null)
  const [expandedId, setExpandedId] = useState(null)
  const [ragByJobId, setRagByJobId] = useState({})
  const [ragLoadingId, setRagLoadingId] = useState(null)

  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    loadDashboard()
  }, [])

  async function loadDashboard() {
    setLoading(true)
    setError('')

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      router.push('/login')
      return
    }
    setUserEmail(user.email || '')

    const { data: profile, error: profileError } = await supabase
      .from('user_profiles')
      .select('min_fit_threshold, experience_level')
      .eq('user_id', user.id)
      .single()

    if (profileError) {
      setError('Could not load your profile. Have you completed onboarding?')
      setLoading(false)
      return
    }

    const minFit = profile?.min_fit_threshold ?? 70
    setThreshold(minFit)
    setExperienceLevel(profile?.experience_level || 'Fresher')

    const { data: scores, error: scoresError } = await supabase
      .from('user_job_scores')
      .select('*, jobs(*)')
      .eq('user_id', user.id)
      .gte('fit_score', minFit)
      .order('fit_score', { ascending: false })

    if (scoresError) {
      setError(scoresError.message)
      setLoading(false)
      return
    }

    const { data: statuses } = await supabase
      .from('application_status')
      .select('job_id, status')
      .eq('user_id', user.id)

    const statusMap = {}
    ;(statuses || []).forEach((s) => {
      statusMap[s.job_id] = s.status
    })

    const jobsWithStatus = (scores || []).map((row) => ({
      ...row,
      status: statusMap[row.job_id] || 'not_applied',
    }))

    setAllJobs(jobsWithStatus)
    setLoading(false)
  }

  const visibleJobs = useMemo(() => {
    const days = LOOKBACK_DAYS[lookback] ?? 7
    const cutoffMs = Date.now() - days * 24 * 60 * 60 * 1000

    return allJobs
      .filter((row) => {
        if (!isJobAllowedForExperience(row, experienceLevel)) {
          return false
        }
        const ts = getJobTimestamp(row.jobs)
        if (ts === null || ts < cutoffMs) {
          return false
        }
        return true
      })
      .sort((a, b) => (b.fit_score ?? 0) - (a.fit_score ?? 0))
  }, [allJobs, experienceLevel, lookback])

  const allowedJobs = useMemo(
    () => allJobs.filter((row) => isJobAllowedForExperience(row, experienceLevel)),
    [allJobs, experienceLevel]
  )

  const listJobs = useMemo(() => {
    let rows = visibleJobs
    if (statusFilter === 'todo') rows = rows.filter((r) => r.status === 'not_applied')
    if (statusFilter === 'pipeline') rows = rows.filter((r) => r.status !== 'not_applied')
    if (sortBy === 'newest') {
      rows = [...rows].sort((a, b) => (getJobTimestamp(b.jobs) ?? 0) - (getJobTimestamp(a.jobs) ?? 0))
    }
    return rows
  }, [visibleJobs, statusFilter, sortBy])

  const stats = useMemo(() => {
    const counts = { not_applied: 0, applied: 0, oa: 0, interview: 0, rejected: 0, offer: 0 }
    allowedJobs.forEach((r) => {
      if (counts[r.status] !== undefined) counts[r.status]++
    })
    const applications = allowedJobs.length - counts.not_applied
    const topFit = visibleJobs.length ? Math.max(...visibleJobs.map((r) => r.fit_score ?? 0)) : null
    return { counts, applications, topFit, interviewStage: counts.oa + counts.interview }
  }, [allowedJobs, visibleJobs])

  const fitBands = useMemo(() => {
    const bands = [
      { label: '90+', test: (s) => s >= 90, count: 0, color: '#0B6E4F' },
      { label: '80–89', test: (s) => s >= 80 && s < 90, count: 0, color: '#4C9A7F' },
      { label: '70–79', test: (s) => s >= 70 && s < 80, count: 0, color: '#B7791F' },
      { label: 'Below 70', test: (s) => s < 70, count: 0, color: '#9A9C92' },
    ]
    visibleJobs.forEach((r) => {
      const b = bands.find((x) => x.test(r.fit_score ?? 0))
      if (b) b.count++
    })
    return bands.filter((b) => b.label !== 'Below 70' || b.count > 0)
  }, [visibleJobs])

  const sources = useMemo(() => {
    const map = {}
    visibleJobs.forEach((r) => {
      const p = r.jobs?.platform || 'Other'
      map[p] = (map[p] || 0) + 1
    })
    return Object.entries(map).sort((a, b) => b[1] - a[1])
  }, [visibleJobs])

  const dailyActivity = useMemo(() => {
    const out = []
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today)
      d.setDate(d.getDate() - i)
      out.push({
        start: d.getTime(),
        label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
        count: 0,
      })
    }
    allowedJobs.forEach((r) => {
      const ts = getJobTimestamp(r.jobs)
      if (ts === null || ts < out[0].start) return
      const idx = out.findIndex((b, i) => ts >= b.start && (i === 13 || ts < out[i + 1].start))
      if (idx >= 0) out[idx].count++
    })
    return out
  }, [allowedJobs])

  async function updateStatus(jobId, newStatus) {
    setActionError('')
    const { data: { user } } = await supabase.auth.getUser()

    const { error: upsertError } = await supabase.from('application_status').upsert({
      user_id: user.id,
      job_id: jobId,
      status: newStatus,
    })

    if (upsertError) {
      setActionError(`Could not update status: ${upsertError.message}`)
      return
    }

    setAllJobs((prev) =>
      prev.map((j) => (j.job_id === jobId ? { ...j, status: newStatus } : j))
    )
  }

  async function handleDeepRag(jobId) {
    if (!jobId) return
    if (ragByJobId[jobId]) {
      setRagByJobId((prev) => {
        const next = { ...prev }
        delete next[jobId]
        return next
      })
      return
    }
    setActionError('')
    setRagLoadingId(jobId)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const res = await fetch('/api/analyze-job-rag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: user?.id,
          job_id: jobId,
          top_k_per_query: 3,
          max_total_chunks: 8,
        }),
      })
      const data = await res.json()
      if (!res.ok || data.ok === false) {
        setActionError(data.error || 'Deep RAG analysis failed.')
      } else {
        setRagByJobId((prev) => ({ ...prev, [jobId]: data.rag_result || data }))
      }
    } catch {
      setActionError('Could not run Deep RAG analysis.')
    } finally {
      setRagLoadingId(null)
    }
  }

  function copyPitch(pitchText, jobId) {
    navigator.clipboard.writeText(pitchText)
    setCopiedId(jobId)
    setTimeout(() => setCopiedId(null), 2000)
  }

  if (loading) {
    return (
      <AppShell userEmail={userEmail}>
        <SkeletonDashboard />
      </AppShell>
    )
  }

  if (error) {
    return (
      <AppShell userEmail={userEmail}>
        <div className="mx-auto grid min-h-[60vh] max-w-md place-items-center px-6">
          <div className="rounded-2xl border border-[#DDD8CB] bg-white p-8 text-center">
            <p role="alert" className="text-sm text-red-700">{error}</p>
            <button
              type="button"
              onClick={loadDashboard}
              className="mt-5 rounded-md bg-[#12130F] px-4 py-2 text-sm font-medium text-[#F5F2EA] hover:bg-[#0B6E4F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6E4F]"
            >
              Try again
            </button>
          </div>
        </div>
      </AppShell>
    )
  }

  const name = userEmail ? userEmail.split('@')[0] : 'there'
  const topMatches = visibleJobs.slice(0, 5)
  const maxDaily = Math.max(1, ...dailyActivity.map((d) => d.count))
  const maxBand = Math.max(1, ...fitBands.map((b) => b.count))
  const maxSource = Math.max(1, ...sources.map((s) => s[1]))
  const pipelineMax = Math.max(1, ...PIPELINE_STAGES.map((s) => stats.counts[s]))
  const lookbackLabel = { '1d': 'last day', '7d': 'last week', '30d': 'last month' }[lookback]

  const focusRing =
    'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6E4F]'

  return (
    <AppShell userEmail={userEmail}>
      <style>{`
        @keyframes rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
        @keyframes grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        @keyframes growY { from { transform: scaleY(0); } to { transform: scaleY(1); } }
        .rise { opacity: 0; animation: rise .5s cubic-bezier(.2,.7,.2,1) forwards; }
        .grow { transform-origin: left; animation: grow .8s cubic-bezier(.2,.7,.2,1) both; }
        .growY { transform-origin: bottom; animation: growY .8s cubic-bezier(.2,.7,.2,1) both; }
        @media (prefers-reduced-motion: reduce) { .rise, .grow, .growY { animation: none; opacity: 1; transform: none; } }
      `}</style>

      <main className="mx-auto max-w-[1440px] space-y-8 px-6 py-10 sm:px-10 xl:px-14">
        {/* Welcome + timeframe + profile menu */}
        <header className="rise flex flex-wrap items-end justify-between gap-6 border-b border-[#DDD8CB] pb-7">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#0B6E4F]">Overview</p>
            <h1 className={`${displayFont} mt-1.5 text-4xl leading-tight md:text-5xl xl:text-[56px]`}>
              Welcome back, <em>{name}</em>
            </h1>
            <p className="mt-2.5 text-sm text-[#5E6158] sm:text-[15px]">
              Showing <span className="font-medium text-[#12130F]">{experienceLevel}</span> roles with a fit of{' '}
              <span className="font-medium tabular-nums text-[#12130F]">{threshold}%</span> or higher.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label="Scraped in" className="flex items-center gap-1 rounded-xl border border-[#DDD8CB] bg-white p-1">
              {[
                { key: '1d', label: 'Last 1 Day' },
                { key: '7d', label: 'Last 1 Week' },
                { key: '30d', label: 'Last 1 Month' },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={lookback === opt.key}
                  onClick={() => setLookback(opt.key)}
                  className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${focusRing} ${
                    lookback === opt.key ? 'bg-[#12130F] text-[#F5F2EA]' : 'text-[#5E6158] hover:bg-[#12130F]/5'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {/* <ProfileMenu /> */}
          </div>
        </header>

        {actionError && (
          <p role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
            {actionError}
          </p>
        )}

        {/* Stats */}
        <div className="rise grid grid-cols-2 gap-5 lg:grid-cols-4" style={{ animationDelay: '60ms' }}>
          <StatCard label="Matched jobs" value={visibleJobs.length} hint={`In the ${lookbackLabel}`} />
          <StatCard label="Top fit" value={stats.topFit === null ? '—' : `${stats.topFit}%`} hint={stats.topFit === null ? 'No matches yet' : 'Best match in this window'} />
          <StatCard label="Applications" value={stats.applications} hint={`${stats.counts.applied} applied · ${stats.counts.offer} offer${stats.counts.offer === 1 ? '' : 's'}`} />
          <StatCard label="In OA / Interview" value={stats.interviewStage} hint="Active processes" />
        </div>

        {/* Top matches + pipeline */}
        <div className="rise grid gap-5 lg:grid-cols-12" style={{ animationDelay: '120ms' }}>
          <Panel
            className="lg:col-span-8"
            title="Top matches"
            subtitle={`Highest fit, ${lookbackLabel}`}
            action={
              visibleJobs.length > 0 && (
                <a href="#matches" className={`rounded text-xs font-semibold text-[#0B6E4F] underline underline-offset-2 ${focusRing}`}>
                  See all {visibleJobs.length}
                </a>
              )
            }
          >
            {topMatches.length === 0 ? (
              <EmptyNote>No matches in this timeframe. Try Last 1 Month, or check back after the next scoring run.</EmptyNote>
            ) : (
              <ol className="divide-y divide-[#EDE9DD]">
                {topMatches.map((row, n) => {
                  const job = row.jobs || {}
                  return (
                    <li key={row.id} className="flex items-center gap-4 py-3.5 first:pt-0 last:pb-0">
                      <span className={`${displayFont} w-6 text-xl text-[#9A9C92] tabular-nums`}>{n + 1}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{job.title || 'Untitled role'}</p>
                        <p className="truncate text-xs text-[#5E6158]">
                          {job.company}{job.platform ? ` · ${job.platform}` : ''}
                        </p>
                      </div>
                      <div className="hidden w-40 sm:block md:w-52">
                        <div className="h-2 overflow-hidden rounded-full bg-[#E7E2D5]">
                          <div className="grow h-full rounded-full" style={{ width: `${row.fit_score}%`, background: fitColor(row.fit_score), animationDelay: `${n * 80}ms` }} />
                        </div>
                      </div>
                      <span className="w-11 text-right text-sm font-semibold tabular-nums" style={{ color: fitColor(row.fit_score) }}>
                        {row.fit_score}%
                      </span>
                    </li>
                  )
                })}
              </ol>
            )}
          </Panel>

          <Panel className="lg:col-span-4" title="Application progress" subtitle="All time, across your matches">
            {stats.applications === 0 ? (
              <EmptyNote>Update a job's status below and your pipeline will build here.</EmptyNote>
            ) : (
              <div className="space-y-4">
                {PIPELINE_STAGES.map((s, n) => (
                  <div key={s}>
                    <div className="mb-1.5 flex items-center justify-between text-sm">
                      <span className="flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-full ${STATUS_META[s].dot}`} aria-hidden />
                        {STATUS_META[s].label}
                      </span>
                      <span className="font-medium tabular-nums">{stats.counts[s]}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[#E7E2D5]">
                      <div className={`grow h-full rounded-full ${STATUS_META[s].dot}`} style={{ width: `${(stats.counts[s] / pipelineMax) * 100}%`, animationDelay: `${n * 90}ms` }} />
                    </div>
                  </div>
                ))}
                {stats.counts.rejected > 0 && (
                  <p className="border-t border-[#EDE9DD] pt-3 text-xs text-[#5E6158]">
                    {stats.counts.rejected} rejected
                  </p>
                )}
              </div>
            )}
          </Panel>
        </div>

        {/* Activity + distribution
        <div className="rise grid gap-5 lg:grid-cols-12" style={{ animationDelay: '180ms' }}>
          <Panel className="lg:col-span-8" title="Recent job discoveries" subtitle="Matched jobs scraped per day, last 14 days">
            {allowedJobs.length === 0 ? (
              <EmptyNote>No matched jobs yet.</EmptyNote>
            ) : (
              <div>
                <div className="flex h-40 items-end gap-2" role="img" aria-label="Bar chart of matched jobs discovered per day over the last 14 days">
                  {dailyActivity.map((d, i) => (
                    <div key={d.start} className="group relative flex h-full flex-1 items-end" title={`${d.label}: ${d.count} job${d.count === 1 ? '' : 's'}`}>
                      <div
                        className="growY w-full rounded-sm bg-[#0B6E4F] transition group-hover:bg-[#12130F]"
                        style={{ height: d.count === 0 ? '3px' : `${(d.count / maxDaily) * 100}%`, opacity: d.count === 0 ? 0.25 : 1, animationDelay: `${i * 30}ms` }}
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-2.5 flex justify-between text-[11px] text-[#5E6158]">
                  <span>{dailyActivity[0].label}</span>
                  <span>Today</span>
                </div>
              </div>
            )}
          </Panel>

          <Panel className="lg:col-span-4" title="Fit distribution" subtitle={`${visibleJobs.length} match${visibleJobs.length === 1 ? '' : 'es'}, ${lookbackLabel}`}>
            {visibleJobs.length === 0 ? (
              <EmptyNote>Nothing to chart yet.</EmptyNote>
            ) : (
              <div className="space-y-4">
                {fitBands.map((b, n) => (
                  <div key={b.label} className="grid grid-cols-[68px_1fr_32px] items-center gap-3 text-sm">
                    <span className="text-[#5E6158] tabular-nums">{b.label}</span>
                    <div className="h-2.5 overflow-hidden rounded-full bg-[#E7E2D5]">
                      <div className="grow h-full rounded-full" style={{ width: `${(b.count / maxBand) * 100}%`, background: b.color, animationDelay: `${n * 80}ms` }} />
                    </div>
                    <span className="text-right font-semibold tabular-nums">{b.count}</span>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>

        {/* Sources + quick actions */}
        {/* <div className="rise grid gap-5 lg:grid-cols-12" style={{ animationDelay: '220ms' }}>
          <Panel className="lg:col-span-4" title="Where matches come from" subtitle={`By platform, ${lookbackLabel}`}>
            {sources.length === 0 ? (
              <EmptyNote>No sources to show yet.</EmptyNote>
            ) : (
              <div className="space-y-3.5">
                {sources.slice(0, 5).map(([platform, count], n) => (
                  <div key={platform}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="truncate">{platform}</span>
                      <span className="font-medium tabular-nums">{count}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[#E7E2D5]">
                      <div className="grow h-full rounded-full bg-[#12130F]" style={{ width: `${(count / maxSource) * 100}%`, animationDelay: `${n * 80}ms` }} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <section className="lg:col-span-8" aria-label="Quick actions">
            <div className="grid h-full gap-5 sm:grid-cols-3">
              {[
                { title: 'Explore jobs', text: 'Browse every match below.', href: '#matches' },
                { title: 'Analyze a job', text: 'Paste a description and compare it to your profile.', href: ROUTES.analyze },
                { title: 'Optimize resume', text: 'Parse or generate a resume for a role.', href: ROUTES.resume },
              ].map((a, n) => {
                const cls = `group flex h-full flex-col justify-between rounded-2xl p-6 transition ${focusRing} ${
                  n === 0
                    ? 'bg-[#12130F] text-[#F5F2EA] hover:bg-[#0B6E4F]'
                    : 'border border-[#DDD8CB] bg-white hover:border-[#12130F]'
                }`
                const body = (
                  <>
                    <div>
                      <p className="text-base font-semibold">{a.title}</p>
                      <p className={`mt-1.5 text-sm leading-relaxed ${n === 0 ? 'text-white/70' : 'text-[#5E6158]'}`}>{a.text}</p>
                    </div>
                    <span className="mt-8 text-lg transition group-hover:translate-x-1" aria-hidden>→</span>
                  </>
                )
                return a.href.startsWith('#') ? (
                  <a key={a.title} href={a.href} className={cls}>{body}</a>
                ) : (
                  <Link key={a.title} href={a.href} className={cls}>{body}</Link>
                )
              })}
            </div>
          </section>
        </div>  */}

        {/* Matches list */}
        <section id="matches" className="scroll-mt-24 pt-2" aria-label="All matches">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className={`${displayFont} text-3xl md:text-4xl`}>All matches</h2>
              <p className="mt-1 text-sm text-[#5E6158]">
                {listJobs.length} job{listJobs.length !== 1 ? 's' : ''} matching your profile
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-[#5E6158]">
                Show
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className={`rounded-lg border border-[#DDD8CB] bg-white px-3 py-2 text-sm text-[#12130F] ${focusRing}`}
                >
                  <option value="all">All</option>
                  <option value="todo">Not applied</option>
                  <option value="pipeline">In pipeline</option>
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm text-[#5E6158]">
                Sort
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className={`rounded-lg border border-[#DDD8CB] bg-white px-3 py-2 text-sm text-[#12130F] ${focusRing}`}
                >
                  <option value="fit">Best fit</option>
                  <option value="newest">Newest</option>
                </select>
              </label>
            </div>
          </div>

          {listJobs.length === 0 && (
            <div className="rounded-2xl border border-dashed border-[#DDD8CB] bg-white p-12 text-center text-sm text-[#5E6158]">
              {visibleJobs.length === 0
                ? 'No jobs matched your threshold and timeframe yet. Try switching to Last 1 Month, lowering your threshold in settings, or checking back after the next scoring run.'
                : 'No jobs match this status filter. Try showing All.'}
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-2">
            {listJobs.map((row) => {
              const job = row.jobs || {}
              const expanded = expandedId === row.id
              return (
                <article key={row.id} className="flex flex-col rounded-2xl border border-[#DDD8CB] bg-white p-6 transition hover:border-[#12130F]/45">
                  <div className="flex items-start gap-4">
                    <FitRing score={row.fit_score ?? 0} />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-lg font-semibold leading-snug">{job.title || 'Untitled role'}</h3>
                      <p className="mt-0.5 text-sm text-[#5E6158]">
                        {job.company}
                        {job.platform ? ` · ${job.platform}` : ''}
                        <span className="mx-1.5 text-[#B9B5A8]" aria-hidden>•</span>
                        {timeAgo(getJobTimestamp(job))}
                      </p>
                    </div>
                    <span
                      className="hidden shrink-0 rounded-full px-3 py-1 text-xs font-semibold sm:inline-block"
                      style={{ background: `${fitColor(row.fit_score)}18`, color: fitColor(row.fit_score) }}
                    >
                      {row.fit_score}% Fit
                    </span>
                  </div>

                  {row.reasoning && <p className="mt-4 text-sm leading-relaxed text-[#3F4139]">{row.reasoning}</p>}

                  {row.pitch_text && (
                    <div className="mt-4">
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : row.id)}
                        aria-expanded={expanded}
                        className={`rounded text-xs font-semibold uppercase tracking-wider text-[#0B6E4F] ${focusRing}`}
                      >
                        {expanded ? '− Hide pitch' : '+ Show pitch'}
                      </button>
                      {expanded && (
                        <div className="rise mt-2.5 rounded-xl border-l-2 border-[#0B6E4F] bg-[#F5F2EA] p-4 text-sm leading-relaxed text-[#3F4139]">
                          {row.pitch_text}
                        </div>
                      )}
                    </div>
                  )}

                  {ragByJobId[row.job_id] && (
                    <div className="mt-4 space-y-3 rounded-xl border border-[#DDD8CB] bg-[#FBFAF6] p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold uppercase tracking-wider text-[#0B6E4F]">
                          Deep RAG Breakdown · Score {ragByJobId[row.job_id]?.analysis?.overall_fit_score ?? row.fit_score}%
                        </span>
                        <span className="text-[#5E6158]">
                          Eligible: {ragByJobId[row.job_id]?.analysis?.eligible ? 'Yes' : 'Check details'}
                        </span>
                      </div>

                      {ragByJobId[row.job_id]?.analysis?.score_breakdown && (
                        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                          {[
                            ['Req Skills', ragByJobId[row.job_id].analysis.score_breakdown.required_skills_score ?? ragByJobId[row.job_id].analysis.score_breakdown.required_skills],
                            ['Pref Skills', ragByJobId[row.job_id].analysis.score_breakdown.preferred_skills_score ?? ragByJobId[row.job_id].analysis.score_breakdown.preferred_skills],
                            ['Projects', ragByJobId[row.job_id].analysis.score_breakdown.project_relevance_score ?? ragByJobId[row.job_id].analysis.score_breakdown.project_relevance],
                            ['Experience', ragByJobId[row.job_id].analysis.score_breakdown.experience_relevance_score ?? ragByJobId[row.job_id].analysis.score_breakdown.experience_relevance],
                            ['Eligibility', ragByJobId[row.job_id].analysis.score_breakdown.eligibility_score ?? ragByJobId[row.job_id].analysis.score_breakdown.eligibility],
                          ].map(([lbl, scoreVal]) => (
                            <div key={lbl} className="rounded border border-[#EDE9DD] bg-white px-2 py-1.5 text-center">
                              <span className="block text-[10px] text-[#5E6158]">{lbl}</span>
                              <span className="font-semibold tabular-nums text-[#12130F]">{scoreVal ?? 0}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {(() => {
                        const analysisObj = ragByJobId[row.job_id]?.analysis || {}
                        const evidenceItems = [
                          ...(analysisObj.relevant_projects || []),
                          ...(analysisObj.relevant_experience || []),
                          ...(analysisObj.verified_evidence || []),
                        ]
                        if (!evidenceItems.length) return null
                        return (
                          <div className="space-y-1.5">
                            <p className="font-semibold uppercase tracking-wider text-[#5E6158]">Verified Evidence</p>
                            {evidenceItems.slice(0, 3).map((ev, i) => (
                              <div key={i} className="rounded border border-[#EDE9DD] bg-white p-2.5">
                                <p className="font-medium text-[#0B6E4F]">
                                  {ev.source_section || ev.section}
                                  {(ev.claim || ev.source_title) ? ` · ${ev.claim || ev.source_title}` : ''}
                                </p>
                                <p className="mt-0.5 italic text-[#3F4139]">“{ev.evidence_quote || ev.quote}”</p>
                              </div>
                            ))}
                          </div>
                        )
                      })()}
                    </div>
                  )}

                  <div className="mt-auto flex flex-wrap items-center gap-2.5 border-t border-[#EDE9DD] pt-4">
                    <button
                      type="button"
                      onClick={() => handleDeepRag(row.job_id)}
                      disabled={ragLoadingId === row.job_id}
                      className={`rounded-lg border border-[#0B6E4F]/35 bg-[#0B6E4F]/10 px-3.5 py-2 text-sm font-medium text-[#0B6E4F] transition hover:bg-[#0B6E4F] hover:text-white disabled:opacity-50 ${focusRing}`}
                    >
                      {ragLoadingId === row.job_id
                        ? 'Running RAG...'
                        : ragByJobId[row.job_id]
                          ? 'Hide RAG'
                          : '✦ Deep RAG'}
                    </button>
                    <button
                      onClick={() => copyPitch(row.pitch_text, row.job_id)}
                      disabled={!row.pitch_text}
                      className={`rounded-lg border border-[#DDD8CB] px-4 py-2 text-sm font-medium transition hover:border-[#12130F] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
                    >
                      {copiedId === row.job_id ? '✓ Copied' : '📋 Copy Pitch'}
                    </button>

                    {job.source_url ? (
                      <a
                        href={job.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`rounded-lg bg-[#12130F] px-4 py-2 text-sm font-medium text-[#F5F2EA] transition hover:bg-[#0B6E4F] ${focusRing}`}
                      >
                        Apply →
                      </a>
                    ) : (
                      <span className="cursor-not-allowed rounded-lg bg-[#E7E2D5] px-4 py-2 text-sm font-medium text-[#9A9C92]" aria-disabled="true">
                        No link
                      </span>
                    )}

                    <label className="ml-auto flex items-center gap-2 text-sm">
                      <span className={`h-2 w-2 rounded-full ${STATUS_META[row.status]?.dot || 'bg-[#B9B5A8]'}`} aria-hidden />
                      <span className="sr-only">Application status</span>
                      <select
                        value={row.status}
                        onChange={(e) => updateStatus(row.job_id, e.target.value)}
                        className={`rounded-lg border border-[#DDD8CB] bg-white px-3 py-2 text-sm ${focusRing}`}
                      >
                        <option value="not_applied">Not Applied</option>
                        <option value="applied">Applied</option>
                        <option value="oa">OA</option>
                        <option value="interview">Interview</option>
                        <option value="rejected">Rejected</option>
                        <option value="offer">Offer</option>
                      </select>
                    </label>
                  </div>
                </article>
              )
            })}
          </div>
        </section>
      </main>
    </AppShell>
  )
}