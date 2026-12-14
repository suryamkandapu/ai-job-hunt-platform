'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase'
import AppShell from '@/components/AppShell'

const displayFont = 'font-[family-name:var(--font-display)]'

const focusRing =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6E4F]'

function fitColor(score) {
  if (score >= 85) return '#0B6E4F'
  if (score >= 70) return '#B7791F'
  return '#5E6158'
}

function timeAgo(raw) {
  const ts = raw ? new Date(raw).getTime() : NaN
  if (!Number.isFinite(ts)) return ''
  const mins = Math.max(0, Math.round((Date.now() - ts) / 60000))
  if (mins < 60) return `${Math.max(1, mins)}m ago`
  const hrs = Math.round(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  return `${Math.round(hrs / 24)}d ago`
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

function Spinner() {
  return (
    <span
      className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
      aria-hidden
    />
  )
}

/* ---------- page ---------- */

export default function AnalyzePage() {
  const [jdText, setJdText] = useState('')
  const [useDeepRag, setUseDeepRag] = useState(true)
  const [sourceUrl, setSourceUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const [copied, setCopied] = useState(false)
  const [userEmail, setUserEmail] = useState('')

  const [savedJobs, setSavedJobs] = useState([])
  const [profile, setProfile] = useState(null)

  const supabase = createClient()

  useEffect(() => {
    loadProfileAndSaved()
  }, [])

  async function loadProfileAndSaved() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    setUserEmail(user.email || '')

    const { data: profileData } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('user_id', user.id)
      .single()
    setProfile(profileData)

    const { data: saved } = await supabase
      .from('manual_jobs')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
    setSavedJobs(saved || [])
  }

  async function handleAnalyze() {
    setLoading(true)
    setError('')
    setResult(null)

    try {
      const { data: { user } } = await supabase.auth.getUser()
      const endpoint = useDeepRag && user?.id ? '/api/analyze-job-rag' : '/api/analyze-job'
      const payload =
        endpoint === '/api/analyze-job-rag'
          ? {
              user_id: user.id,
              jd_text: jdText,
              sourceUrl,
              top_k_per_query: 3,
              max_total_chunks: 8,
            }
          : {
              jdText,
              sourceUrl,
              resumeText: profile?.resume_text,
              skills: profile?.skills,
              targetRoles: profile?.target_roles,
              collegeName: profile?.college_name,
              degree: profile?.degree,
              specialization: profile?.specialization,
              graduationYear: profile?.graduation_year,
              cgpa: profile?.cgpa,
            }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (data.error || data.ok === false) {
        setError(data.error || 'Failed to analyze.')
      } else {
        const ragAnalysis = data.rag_result?.analysis
        const ragRecs = data.rag_result?.resume_recommendations
        const derivedPitch =
          data.pitch ||
          (ragRecs
            ? [
                ragRecs.projects_to_highlight?.length
                  ? `Key projects: ${ragRecs.projects_to_highlight.join(', ')}.`
                  : '',
                ragRecs.skills_to_emphasize?.length
                  ? `Emphasize: ${ragRecs.skills_to_emphasize.join(', ')}.`
                  : '',
              ]
                .filter(Boolean)
                .join(' ')
            : '')

        setResult({
          ...data,
          jdText: data.jdText || jdText,
          sourceUrl: data.sourceUrl || sourceUrl,
          pitch: derivedPitch,
          ragAnalysis,
          ragRecommendations: ragRecs,
        })
      }
    } catch (err) {
      setError('Failed to analyze. Try again.')
    }
    setLoading(false)
  }

  async function handleSave() {
    setSaving(true)
    setError('')
    const { data: { user } } = await supabase.auth.getUser()

    const { error: dbError } = await supabase.from('manual_jobs').insert({
      user_id: user.id,
      title: result.title,
      company: result.company,
      jd_text: result.jdText,
      source_url: result.sourceUrl || null,
      fit_score: result.fit_score,
      reasoning: result.reasoning,
      pitch_text: result.pitch,
      missing_skills: result.missing_skills,
      eligible: result.eligible,
    })

    if (dbError) {
      setError(`Could not save: ${dbError.message}`)
    } else {
      handleDiscard()
      loadProfileAndSaved()
    }
    setSaving(false)
  }

  function handleDiscard() {
    setResult(null)
    setJdText('')
    setSourceUrl('')
    setError('')
  }

  async function handleDelete(id) {
    await supabase.from('manual_jobs').delete().eq('id', id)
    setSavedJobs((prev) => prev.filter((j) => j.id !== id))
  }

  function copyPitch(text) {
    navigator.clipboard.writeText(text)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  async function downloadResume() {
    setDownloading(true)
    setError('')
    try {
      const { data: { user } } = await supabase.auth.getUser()

      const { data: projectsData } = await supabase.from('user_projects').select('*')
      const { data: certsData } = await supabase.from('user_certifications').select('*')

      const res = await fetch('/api/generate-resume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: profile?.full_name,
          email: user.email,
          phone: profile?.phone,
          linkedinUrl: profile?.linkedin_url,
          githubUrl: profile?.github_url,
          portfolioUrl: profile?.portfolio_url,
          resumeText: profile?.resume_text,
          degree: profile?.degree,
          specialization: profile?.specialization,
          collegeName: profile?.college_name,
          graduationYear: profile?.graduation_year,
          cgpa: profile?.cgpa,
          projects: projectsData || [],
          certifications: certsData || [],
          jobTitle: result.title,
          jdText: result.jdText,
        }),
      })

      if (!res.ok) {
        let message = 'Failed to generate resume.'
        try {
          const errData = await res.json()
          message = errData.error || message
        } catch {
          message = `Server error (status ${res.status}). Check terminal for details.`
        }
        setError(message)
        return
      }

      const blob = await res.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'resume-tailored.pdf'
      a.click()
      window.URL.revokeObjectURL(url)
    } catch {
      setError('Failed to generate resume.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <AppShell userEmail={userEmail}>
      <style>{`
        @keyframes rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
        .rise { opacity: 0; animation: rise .5s cubic-bezier(.2,.7,.2,1) forwards; }
        @media (prefers-reduced-motion: reduce) { .rise { animation: none; opacity: 1; transform: none; } }
      `}</style>

      <main className="mx-auto max-w-3xl space-y-6 px-5 py-8 lg:px-8">
        {/* Header */}
        <header className="rise">
          <p className="text-xs font-medium uppercase tracking-widest text-[#0B6E4F]">Analyze</p>
          <h1 className={`${displayFont} mt-1 text-4xl leading-tight md:text-5xl`}>
            Analyze a <em>job</em>
          </h1>
          <p className="mt-2 text-sm text-[#5E6158]">
            Found something on LinkedIn or elsewhere we do not auto-track? Paste it here and see how you fit.
          </p>
        </header>

        {/* Input form */}
        {!result && (
          <section
            className="rise space-y-5 rounded-xl border border-[#DDD8CB] bg-white p-5 md:p-6"
            style={{ animationDelay: '60ms' }}
          >
            <div>
              <label htmlFor="jd" className="mb-2 block text-xs font-medium uppercase tracking-wider text-[#5E6158]">
                Job description
              </label>
              <textarea
                id="jd"
                value={jdText}
                onChange={(e) => setJdText(e.target.value)}
                rows={10}
                placeholder="Paste the full job description here..."
                className={`w-full rounded-lg border border-[#DDD8CB] bg-[#FBFAF6] px-3.5 py-3 text-sm leading-relaxed text-[#12130F] placeholder:text-[#9A9C92] ${focusRing}`}
              />
            </div>

            <div>
              <label htmlFor="url" className="mb-2 block text-xs font-medium uppercase tracking-wider text-[#5E6158]">
                Job link <span className="normal-case tracking-normal text-[#9A9C92]">(optional)</span>
              </label>
              <input
                id="url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://linkedin.com/jobs/..."
                className={`w-full rounded-lg border border-[#DDD8CB] bg-[#FBFAF6] px-3.5 py-2.5 text-sm text-[#12130F] placeholder:text-[#9A9C92] ${focusRing}`}
              />
            </div>

            {error && (
              <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-2.5 text-sm text-red-700">
                {error}
              </p>
            )}

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#DDD8CB] bg-[#FBFAF6] px-3.5 py-2.5 text-sm">
              <div>
                <span className="font-medium text-[#12130F]">Evidence-grounded Deep RAG</span>
                <span className="block text-xs text-[#5E6158]">
                  Retrieves resume &amp; project chunks with verified quotes and 5-part score breakdown
                </span>
              </div>
              <input
                type="checkbox"
                checked={useDeepRag}
                onChange={(e) => setUseDeepRag(e.target.checked)}
                className="h-4 w-4 accent-[#0B6E4F]"
              />
            </label>

            <button
              type="button"
              onClick={handleAnalyze}
              disabled={loading || !jdText.trim()}
              className={`flex w-full items-center justify-center gap-2 rounded-md bg-[#12130F] px-4 py-2.5 text-sm font-medium text-[#F5F2EA] transition hover:bg-[#0B6E4F] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
            >
              {loading && <Spinner />}
              {loading ? 'Analyzing...' : 'Analyze fit'}
            </button>
          </section>
        )}

        {/* Result */}
        {result && (
          <section className="rise rounded-xl border border-[#DDD8CB] bg-white p-5 md:p-6">
            <div className="flex items-start gap-4">
              <FitRing score={result.fit_score ?? 0} />
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold leading-snug">{result.title}</h2>
                <p className="mt-0.5 text-sm text-[#5E6158]">{result.company}</p>
              </div>
              <span
                className="hidden shrink-0 rounded-full px-3 py-1 text-xs font-semibold sm:inline-block"
                style={{ background: `${fitColor(result.fit_score)}18`, color: fitColor(result.fit_score) }}
              >
                {result.fit_score}% Fit
              </span>
            </div>

            {result.reasoning && (
              <p className="mt-4 text-sm leading-relaxed text-[#3F4139]">{result.reasoning}</p>
            )}

            {result.missing_skills?.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-xs font-medium uppercase tracking-wider text-[#5E6158]">Missing skills</p>
                <div className="flex flex-wrap gap-1.5">
                  {result.missing_skills.map((s) => (
                    <span
                      key={s}
                      className="rounded-full border border-[#B7791F]/30 bg-[#B7791F]/10 px-2.5 py-1 text-xs font-medium text-[#8A5A12]"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {result.ragAnalysis?.score_breakdown && (
              <div className="mt-4 grid grid-cols-2 gap-2 rounded-lg border border-[#DDD8CB] bg-[#FBFAF6] p-3.5 sm:grid-cols-5">
                {[
                  ['Req Skills', result.ragAnalysis.score_breakdown.required_skills_score ?? result.ragAnalysis.score_breakdown.required_skills],
                  ['Pref Skills', result.ragAnalysis.score_breakdown.preferred_skills_score ?? result.ragAnalysis.score_breakdown.preferred_skills],
                  ['Projects', result.ragAnalysis.score_breakdown.project_relevance_score ?? result.ragAnalysis.score_breakdown.project_relevance],
                  ['Experience', result.ragAnalysis.score_breakdown.experience_relevance_score ?? result.ragAnalysis.score_breakdown.experience_relevance],
                  ['Eligibility', result.ragAnalysis.score_breakdown.eligibility_score ?? result.ragAnalysis.score_breakdown.eligibility],
                ].map(([label, val]) => (
                  <div key={label} className="rounded bg-white px-2.5 py-2 text-center border border-[#EDE9DD]">
                    <p className="text-[11px] text-[#5E6158]">{label}</p>
                    <p className="mt-0.5 text-sm font-semibold tabular-nums text-[#12130F]">{val ?? 0}</p>
                  </div>
                ))}
              </div>
            )}

            {(() => {
              const evidenceItems = [
                ...(result.ragAnalysis?.relevant_projects || []),
                ...(result.ragAnalysis?.relevant_experience || []),
                ...(result.ragAnalysis?.verified_evidence || []),
              ]
              if (!evidenceItems.length) return null
              return (
                <div className="mt-4 space-y-2">
                  <p className="text-xs font-medium uppercase tracking-wider text-[#5E6158]">Verified resume evidence</p>
                  {evidenceItems.slice(0, 4).map((ev, idx) => (
                    <div key={idx} className="rounded-lg border border-[#EDE9DD] bg-[#FBFAF6] px-3.5 py-2.5 text-xs">
                      <p className="font-semibold text-[#0B6E4F]">
                        {ev.source_section || ev.section}
                        {(ev.claim || ev.source_title) ? ` · ${ev.claim || ev.source_title}` : ''}
                      </p>
                      <p className="mt-1 italic text-[#3F4139]">“{ev.evidence_quote || ev.quote}”</p>
                    </div>
                  ))}
                </div>
              )
            })()}

            {result.pitch && (
              <div className="mt-4 rounded-lg border-l-2 border-[#0B6E4F] bg-[#F5F2EA] p-4 text-sm leading-relaxed text-[#3F4139]">
                {result.pitch}
              </div>
            )}

            {error && (
              <p role="alert" className="mt-4 rounded-md border border-red-300 bg-red-50 px-4 py-2.5 text-sm text-red-700">
                {error}
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#EDE9DD] pt-4">
              <button
                type="button"
                onClick={() => copyPitch(result.pitch)}
                disabled={!result.pitch}
                className={`rounded-md border border-[#DDD8CB] px-4 py-2 text-sm font-medium transition hover:border-[#12130F] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
              >
                {copied ? '✓ Copied' : '📋 Copy Pitch'}
              </button>

              <button
                type="button"
                onClick={downloadResume}
                disabled={downloading}
                className={`flex items-center gap-2 rounded-md border border-[#DDD8CB] px-4 py-2 text-sm font-medium transition hover:border-[#12130F] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
              >
                {downloading && <Spinner />}
                {downloading ? 'Generating...' : '📄 Download Resume'}
              </button>

              {result.sourceUrl && (
                <a
                  href={result.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`rounded-md bg-[#12130F] px-4 py-2 text-sm font-medium text-[#F5F2EA] transition hover:bg-[#0B6E4F] ${focusRing}`}
                >
                  Apply →
                </a>
              )}

              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDiscard}
                  className={`rounded-md px-4 py-2 text-sm font-medium text-[#5E6158] transition hover:bg-[#12130F]/5 ${focusRing}`}
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className={`rounded-md bg-[#0B6E4F] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#12130F] disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`}
                >
                  {saving ? 'Saving...' : '💾 Save'}
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Saved jobs */}
        {savedJobs.length > 0 && (
          <section className="rise pt-4" style={{ animationDelay: '120ms' }} aria-label="Saved jobs">
            <div className="mb-4">
              <h2 className={`${displayFont} text-3xl`}>Saved jobs</h2>
              <p className="mt-1 text-sm text-[#5E6158]">
                {savedJobs.length} job{savedJobs.length !== 1 ? 's' : ''} you analyzed and kept
              </p>
            </div>

            <div className="space-y-3">
              {savedJobs.map((job) => (
                <article
                  key={job.id}
                  className="flex items-center gap-4 rounded-xl border border-[#DDD8CB] bg-white p-4 transition hover:border-[#12130F]/40"
                >
                  <FitRing score={job.fit_score ?? 0} size={44} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{job.title}</p>
                    <p className="truncate text-xs text-[#5E6158]">
                      {job.company}
                      {job.created_at && (
                        <>
                          <span className="mx-1.5 text-[#B9B5A8]" aria-hidden>•</span>
                          {timeAgo(job.created_at)}
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {job.source_url && (
                      <a
                        href={job.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`rounded-md px-3 py-1.5 text-sm font-medium text-[#0B6E4F] underline underline-offset-2 hover:bg-[#0B6E4F]/10 ${focusRing}`}
                      >
                        Apply
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(job.id)}
                      className={`rounded-md px-3 py-1.5 text-sm font-medium text-[#C2410C] hover:bg-[#C2410C]/10 ${focusRing}`}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}
      </main>
    </AppShell>
  )
}