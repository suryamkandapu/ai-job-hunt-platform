'use client'

import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import AppShell from '@/components/AppShell'
import {
  computeCompletion,
  emailName,
  getInitials,
  isValidUrl,
  normalizeUrl,
  prettyUrl,
  profileFromRow,
} from '@/lib/profile'

const displayFont = 'font-[family-name:var(--font-display)]'
const focusRing =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6E4F]'

const EXPERIENCE_LABELS = {
  intern: 'Intern',
  fresher: 'Fresher',
  '1-2yrs': '1–2 years',
  '3+yrs': '3+ years',
}

const LINKS = [
  { field: 'linkedin_url', label: 'LinkedIn', placeholder: 'linkedin.com/in/username', icon: 'linkedin' },
  { field: 'github_url', label: 'GitHub', placeholder: 'github.com/username', icon: 'github' },
  { field: 'portfolio_url', label: 'Portfolio', placeholder: 'yoursite.com', icon: 'globe' },
  { field: 'leetcode_url', label: 'LeetCode', placeholder: 'leetcode.com/u/username', icon: 'LC' },
  { field: 'codechef_url', label: 'CodeChef', placeholder: 'codechef.com/users/username', icon: 'CC' },
  { field: 'codeforces_url', label: 'Codeforces', placeholder: 'codeforces.com/profile/username', icon: 'CF' },
]

const SECTION_FIELDS = {
  personal: ['full_name', 'headline', 'phone', 'location'],
  education: ['college_name', 'degree', 'specialization', 'graduation_year', 'cgpa'],
  professional: [
    'skills',
    'target_roles',
    'preferred_locations',
    'experience_level',
    'min_fit_threshold',
    'experience_details',
    'career_interests',
  ],
  links: LINKS.map((l) => l.field),
  projects: [],
  certifications: [],
}

const ALL_SECTIONS = Object.keys(SECTION_FIELDS)

const clone = (v) => JSON.parse(JSON.stringify(v))

/* ---------- validation / serialization ---------- */

function validate(d, keys) {
  const e = {}
  if (keys.includes('personal')) {
    if (!d.full_name.trim()) e.full_name = 'Full name is required.'
    if (d.phone.trim() && !/^\+?[\d\s\-()]{7,18}$/.test(d.phone.trim())) e.phone = 'Enter a valid phone number.'
    if (d.headline.length > 120) e.headline = 'Keep your headline under 120 characters.'
  }
  if (keys.includes('education')) {
    const y = String(d.graduation_year).trim()
    if (y && !(/^\d{4}$/.test(y) && +y >= 1990 && +y <= 2100)) e.graduation_year = 'Enter a valid year (e.g. 2027).'
    const c = String(d.cgpa).trim()
    if (c && !(Number.isFinite(+c) && +c > 0 && +c <= 100)) e.cgpa = 'Enter a number, e.g. 8.3 (or a percentage).'
  }
  if (keys.includes('links')) {
    LINKS.forEach(({ field }) => {
      if (!isValidUrl(d[field])) e[field] = 'Enter a valid URL.'
    })
  }
  if (keys.includes('projects')) {
    d.projects.forEach((p, i) => {
      if (!p.title?.trim() && (p.tech_stack || p.description || p.github_url || p.live_url)) e[`project_${i}`] = 'Add a title or remove this project.'
      if (!isValidUrl(p.github_url)) e[`project_${i}_github`] = 'Invalid URL.'
      if (!isValidUrl(p.live_url)) e[`project_${i}_live`] = 'Invalid URL.'
    })
  }
  if (keys.includes('certifications')) {
    d.certifications.forEach((c, i) => {
      if (!c.title?.trim() && (c.issuer || c.date_earned || c.credential_url)) e[`cert_${i}`] = 'Add a title or remove this entry.'
      if (!isValidUrl(c.credential_url)) e[`cert_${i}_url`] = 'Invalid URL.'
    })
  }
  return e
}

function serialize(field, value) {
  if (field === 'graduation_year') return String(value).trim() ? parseInt(value, 10) : null
  if (field.endsWith('_url')) return normalizeUrl(value)
  if (typeof value === 'string') return value.trim()
  return value
}

/* ---------- icons ---------- */

function PlatformIcon({ name, className = 'h-5 w-5' }) {
  if (name === 'linkedin')
    return (
      <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
        <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12ZM7.12 20.45H3.56V9h3.56v11.45Z" />
      </svg>
    )
  if (name === 'github')
    return (
      <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
        <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.69 5.39-5.25 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
      </svg>
    )
  if (name === 'globe')
    return (
      <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9S14.5 18.3 12 21c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3Z" />
      </svg>
    )
  return <span className="text-[11px] font-bold tracking-tight">{name}</span>
}

const SECTION_ICONS = {
  personal: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 9c0-4 3.6-7 8-7s8 3 8 7',
  education: 'M12 4 2 9l10 5 10-5-10-5Zm-6 8v4c0 1.5 2.7 3 6 3s6-1.5 6-3v-4',
  professional: 'M4 8h16v11H4V8Zm5 0V5h6v3',
  links: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  projects: 'M4 5h16v14H4V5Zm0 4h16',
  certifications: 'M12 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm-3 0-1 7 4-2 4 2-1-7',
  resume: 'M7 3h7l5 5v13H7V3Zm7 0v5h5',
}

/* ---------- building blocks ---------- */

function Spinner() {
  return <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />
}

function Field({ label, error, optional, children, className = '' }) {
  return (
    <div className={className}>
      <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[#5E6158]">
        {label} {optional && <span className="normal-case tracking-normal text-[#9A9C92]">(optional)</span>}
      </label>
      {children}
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}

const inputCls = (err) =>
  `w-full rounded-lg border bg-[#FBFAF6] px-3.5 py-2.5 text-sm text-[#12130F] placeholder:text-[#9A9C92] ${focusRing} ${
    err ? 'border-red-400' : 'border-[#DDD8CB]'
  }`

function Chip({ children, tone = 'green', onRemove }) {
  const tones = {
    green: 'bg-[#0B6E4F]/10 text-[#0B6E4F] border-[#0B6E4F]/20',
    amber: 'bg-[#B7791F]/10 text-[#8A5A12] border-[#B7791F]/25',
    purple: 'bg-[#7C4DDB]/10 text-[#5B33A8] border-[#7C4DDB]/20',
    ink: 'bg-[#12130F]/5 text-[#12130F] border-[#DDD8CB]',
  }
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${tones[tone]}`}>
      {children}
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`Remove ${children}`} className={`rounded-full leading-none hover:text-red-700 ${focusRing}`}>
          ×
        </button>
      )}
    </span>
  )
}

function TagInput({ label, placeholder, values, onChange, tone }) {
  const [text, setText] = useState('')
  const add = () => {
    const v = text.trim()
    if (v && !values.some((x) => x.toLowerCase() === v.toLowerCase())) onChange([...values, v])
    setText('')
  }
  return (
    <Field label={label}>
      <div className="flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())}
          placeholder={placeholder}
          className={inputCls(false)}
        />
        <button type="button" onClick={add} className={`rounded-lg border border-[#DDD8CB] px-4 text-sm font-medium hover:border-[#12130F] ${focusRing}`}>
          Add
        </button>
      </div>
      {values.length > 0 && (
        <div className="mt-3 flex max-h-40 flex-wrap gap-2 overflow-y-auto">
          {values.map((v) => (
            <Chip key={v} tone={tone} onRemove={() => onChange(values.filter((x) => x !== v))}>
              {v}
            </Chip>
          ))}
        </div>
      )}
    </Field>
  )
}

function Section({ id, title, subtitle, editing, bulk, canEdit, onEdit, onSave, onCancel, saving, error, children, addLabel, onAdd }) {
  return (
    <section id={`sec-${id}`} className="scroll-mt-24 rounded-xl border border-[#DDD8CB] bg-white p-5 transition hover:shadow-[0_8px_24px_-16px_rgba(18,19,15,.3)] md:p-6">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#0B6E4F]/10 text-[#0B6E4F]">
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={SECTION_ICONS[id]} />
            </svg>
          </span>
          <div>
            <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-[#5E6158]">{subtitle}</p>}
          </div>
        </div>
        <div className="flex items-center gap-1">
          {editing && onAdd && (
            <button type="button" onClick={onAdd} className={`rounded-md px-3 py-1.5 text-xs font-medium text-[#0B6E4F] hover:bg-[#0B6E4F]/10 ${focusRing}`}>
              + {addLabel}
            </button>
          )}
          {!editing && onEdit && (
            <button
              type="button"
              onClick={onEdit}
              disabled={!canEdit}
              className={`rounded-md border border-[#DDD8CB] px-3 py-1.5 text-xs font-medium transition hover:border-[#12130F] disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`}
            >
              Edit
            </button>
          )}
        </div>
      </div>

      {children}

      {editing && error && (
        <p role="alert" className="mt-4 rounded-md border border-red-300 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </p>
      )}

      {editing && !bulk && (
        <div className="mt-5 flex justify-end gap-2 border-t border-[#EDE9DD] pt-4">
          <button type="button" onClick={onCancel} disabled={saving} className={`rounded-md px-4 py-2 text-sm font-medium text-[#5E6158] hover:bg-[#12130F]/5 ${focusRing}`}>
            Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className={`flex items-center gap-2 rounded-md bg-[#12130F] px-4 py-2 text-sm font-medium text-[#F5F2EA] hover:bg-[#0B6E4F] disabled:opacity-60 ${focusRing}`}
          >
            {saving && <Spinner />}
            {saving ? 'Saving...' : 'Save changes'}
          </button>
        </div>
      )}
    </section>
  )
}

function InfoRow({ label, value }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wider text-[#5E6158]">{label}</dt>
      <dd className="mt-1 text-sm">{value || <span className="text-[#9A9C92]">Not added</span>}</dd>
    </div>
  )
}

function CompletionRing({ percent, size = 112 }) {
  const r = 44
  const c = 2 * Math.PI * r
  const color = percent >= 80 ? '#0B6E4F' : percent >= 50 ? '#B7791F' : '#C2410C'
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`Profile ${percent}% complete`}>
      <svg viewBox="0 0 100 100" width={size} height={size} className="-rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="#E7E2D5" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (c * percent) / 100}
          style={{ transition: 'stroke-dashoffset .9s cubic-bezier(.2,.7,.2,1), stroke .4s' }}
        />
      </svg>
      <span className={`${displayFont} absolute inset-0 grid place-items-center text-3xl tabular-nums`}>{percent}%</span>
    </div>
  )
}

/* ---------- page ---------- */

function ProfileInner() {
  const supabase = createClient()
  const router = useRouter()
  const searchParams = useSearchParams()
  const fileRef = useRef(null)
  const avatarRef = useRef(null)

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [userEmail, setUserEmail] = useState('')
  const [form, setForm] = useState(() => profileFromRow(null))
  const [draft, setDraft] = useState(null)
  const [editing, setEditing] = useState(null) // null | 'all' | section key
  const [errors, setErrors] = useState({})
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState('')
  const [parsing, setParsing] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [resumeError, setResumeError] = useState('')
  const [avatarFailed, setAvatarFailed] = useState(false)

  useEffect(() => {
    loadProfile()
  }, [])

  // Opened via "Edit Profile" in the avatar menu.
  const editParam = searchParams.get('edit')
  useEffect(() => {
    if (!loading && !loadError && editParam === '1') startEdit('all')
  }, [loading, editParam])

  async function loadProfile() {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      router.push('/login')
      return
    }
    setUserEmail(user.email || '')

    const { data: row, error: pErr } = await supabase.from('user_profiles').select('*').eq('user_id', user.id).maybeSingle()
    if (pErr) {
      setLoadError('Could not load your profile.')
      setLoading(false)
      return
    }
    const { data: projects } = await supabase.from('user_projects').select('*').eq('user_id', user.id).order('created_at', { ascending: true })
    const { data: certs } = await supabase.from('user_certifications').select('*').eq('user_id', user.id).order('created_at', { ascending: true })

    setForm(profileFromRow(row, projects || [], certs || []))
    setAvatarFailed(false)
    setLoading(false)
  }

  const completion = useMemo(() => computeCompletion(form), [form])
  const displayName = form.full_name || emailName(userEmail) || 'Your name'
  const initials = getInitials(form.full_name, userEmail)

  const inEdit = (key) => editing === 'all' || editing === key
  const bulk = editing === 'all'
  const view = form
  const d = draft || form
  const setD = (field, value) => setDraft((prev) => ({ ...prev, [field]: value }))

  function startEdit(key) {
    setDraft(clone(form))
    setErrors({})
    setSaveError('')
    setEditing(key)
    if (key !== 'all') requestAnimationFrame(() => document.getElementById(`sec-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    else window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function cancelEdit() {
    setEditing(null)
    setDraft(null)
    setErrors({})
    setSaveError('')
    if (editParam) router.replace('/profile')
  }

  function goTo(section) {
    if (section === 'resume') {
      document.getElementById('sec-resume')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      return
    }
    if (!editing) startEdit(section)
    else document.getElementById(`sec-${section}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  async function replaceRows(table, userId, rows) {
    const { data: old, error: selErr } = await supabase.from(table).select('id').eq('user_id', userId)
    if (selErr) return selErr
    if (rows.length) {
      const { error: insErr } = await supabase.from(table).insert(rows.map((r) => ({ ...r, user_id: userId })))
      if (insErr) return insErr
    }
    const oldIds = (old || []).map((o) => o.id)
    if (oldIds.length) {
      const { error: delErr } = await supabase.from(table).delete().in('id', oldIds)
      if (delErr) return delErr
    }
    return null
  }

  function syncRagChunks(userId) {
    if (!userId) return
    fetch("/api/sync-rag-chunks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: userId }),
    }).catch(() => {})
  }

  async function save() {
    const keys = bulk ? ALL_SECTIONS : [editing]
    const errs = validate(draft, keys)
    setErrors(errs)
    if (Object.keys(errs).length) {
      setSaveError('Please fix the highlighted fields.')
      return
    }

    setSaving(true)
    setSaveError('')
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const row = {}
      keys.forEach((k) => SECTION_FIELDS[k].forEach((f) => (row[f] = serialize(f, draft[f]))))

      if (Object.keys(row).length) {
        const { error } = await supabase.from('user_profiles').upsert({ user_id: user.id, ...row })
        if (error) throw error
      }
      if (keys.includes('projects')) {
        const rows = draft.projects
          .filter((p) => p.title?.trim())
          .map((p) => ({
            title: p.title.trim(),
            tech_stack: (p.tech_stack || '').trim(),
            description: (p.description || '').trim(),
            github_url: normalizeUrl(p.github_url),
            live_url: normalizeUrl(p.live_url),
          }))
        const error = await replaceRows('user_projects', user.id, rows)
        if (error) throw error
      }
      if (keys.includes('certifications')) {
        const rows = draft.certifications
          .filter((c) => c.title?.trim())
          .map((c) => ({
            title: c.title.trim(),
            issuer: (c.issuer || '').trim(),
            date_earned: (c.date_earned || '').trim(),
            credential_url: normalizeUrl(c.credential_url),
          }))
        const error = await replaceRows('user_certifications', user.id, rows)
        if (error) throw error
      }

      syncRagChunks(user.id)
      await loadProfile()
      setEditing(null)
      setDraft(null)
      if (editParam) router.replace('/profile')
      flash('Profile updated')
    } catch (err) {
      // Keep the draft so nothing the user typed is lost.
      setSaveError(err?.message || 'Could not save your changes. Please try again.')
    }
    setSaving(false)
  }

  function flash(msg) {
    setToast(msg)
    setTimeout(() => setToast(''), 2500)
  }

  async function handleResume(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setParsing(true)
    setResumeError('')
    try {
      const fd = new FormData()
      fd.append('resume', file)
      const res = await fetch('/api/parse-resume', { method: 'POST', body: fd })
      const data = await res.json()
      if (data.error) throw new Error(data.error)

      const { data: { user } } = await supabase.auth.getUser()
      const skills = Array.from(new Set([...form.skills, ...(data.skills || [])]))
      const roles = Array.from(new Set([...form.target_roles, ...(data.suggested_roles || [])]))
      const { error } = await supabase
        .from('user_profiles')
        .upsert({ user_id: user.id, resume_text: data.resumeText, skills, target_roles: roles })
      if (error) throw error
      syncRagChunks(user.id)
      await loadProfile()
      flash('Resume uploaded and parsed')
    } catch (err) {
      setResumeError(err?.message || 'Failed to parse resume.')
    }
    setParsing(false)
    if (fileRef.current) fileRef.current.value = ''
  }

  async function handleAvatar(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/') || file.size > 3 * 1024 * 1024) {
      setSaveError('Choose an image under 3 MB.')
      return
    }
    setUploadingAvatar(true)
    setSaveError('')
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const ext = (file.name.split('.').pop() || 'png').toLowerCase()
      const path = `${user.id}/avatar-${Date.now()}.${ext}`
      const { error: upErr } = await supabase.storage.from('avatars').upload(path, file, { upsert: true })
      if (upErr) throw upErr
      const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path)
      const { error } = await supabase.from('user_profiles').upsert({ user_id: user.id, avatar_url: pub.publicUrl })
      if (error) throw error
      await loadProfile()
      flash('Photo updated')
    } catch (err) {
      setSaveError(`Could not upload photo: ${err?.message || 'unknown error'}`)
    }
    setUploadingAvatar(false)
    if (avatarRef.current) avatarRef.current.value = ''
  }

  const sectionProps = (key) => ({
    id: key,
    editing: inEdit(key),
    bulk,
    canEdit: !editing,
    onEdit: () => startEdit(key),
    onSave: save,
    onCancel: cancelEdit,
    saving,
    error: saveError,
  })

  /* ----- loading / error ----- */

  if (loading) {
    return (
      <AppShell userEmail={userEmail}>
        <div className="mx-auto max-w-5xl animate-pulse space-y-6 px-5 py-8 lg:px-8" aria-busy="true">
          <div className="h-48 rounded-xl bg-[#E7E2D5]" />
          <div className="h-44 rounded-xl bg-[#E7E2D5]" />
          <div className="h-64 rounded-xl bg-[#E7E2D5]" />
        </div>
      </AppShell>
    )
  }

  if (loadError) {
    return (
      <AppShell userEmail={userEmail}>
        <div className="mx-auto grid min-h-[60vh] max-w-md place-items-center px-5">
          <div className="rounded-xl border border-[#DDD8CB] bg-white p-8 text-center">
            <p role="alert" className="text-sm text-red-700">{loadError}</p>
            <button type="button" onClick={() => { setLoading(true); setLoadError(''); loadProfile() }} className={`mt-5 rounded-md bg-[#12130F] px-4 py-2 text-sm font-medium text-[#F5F2EA] hover:bg-[#0B6E4F] ${focusRing}`}>
              Try again
            </button>
          </div>
        </div>
      </AppShell>
    )
  }

  const missing = completion.items.filter((i) => !i.done)
  const activeLinks = LINKS.filter((l) => view[l.field])

  return (
    <AppShell userEmail={userEmail}>
      <style>{`
        @keyframes rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
        .rise { opacity: 0; animation: rise .5s cubic-bezier(.2,.7,.2,1) forwards; }
        @media (prefers-reduced-motion: reduce) { .rise { animation: none; opacity: 1; transform: none; } }
      `}</style>

      <main className={`mx-auto max-w-5xl space-y-6 px-5 py-8 lg:px-8 ${bulk ? 'pb-28' : ''}`}>
        {/* Header card */}
        <header className="rise overflow-hidden rounded-xl border border-[#DDD8CB] bg-white">
          <div className="h-28 bg-[#12130F] bg-[radial-gradient(circle_at_85%_20%,rgba(11,110,79,.55),transparent_55%)] md:h-32" />
          <div className="px-5 pb-6 md:px-8">
            <div className="-mt-12 flex flex-wrap items-end justify-between gap-4">
              <div className="group relative">
                <div className="grid h-24 w-24 place-items-center overflow-hidden rounded-full border-4 border-white bg-[#0B6E4F] text-3xl font-semibold text-white shadow-md">
                  {view.avatar_url && !avatarFailed ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={view.avatar_url} alt={`${displayName} profile`} className="h-full w-full object-cover" onError={() => setAvatarFailed(true)} />
                  ) : (
                    initials
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => avatarRef.current?.click()}
                  disabled={uploadingAvatar}
                  aria-label="Change profile photo"
                  className={`absolute -bottom-1 -right-1 grid h-8 w-8 place-items-center rounded-full border border-[#DDD8CB] bg-white text-[#12130F] shadow transition hover:bg-[#F5F2EA] ${focusRing}`}
                >
                  {uploadingAvatar ? <Spinner /> : (
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M4 8h3l2-3h6l2 3h3v11H4V8Z" />
                      <circle cx="12" cy="13" r="3.5" />
                    </svg>
                  )}
                </button>
                <input ref={avatarRef} type="file" accept="image/*" onChange={handleAvatar} className="sr-only" tabIndex={-1} />
              </div>

              {!editing && (
                <button
                  type="button"
                  onClick={() => startEdit('all')}
                  className={`rounded-md bg-[#12130F] px-5 py-2.5 text-sm font-medium text-[#F5F2EA] transition hover:bg-[#0B6E4F] ${focusRing}`}
                >
                  Edit Profile
                </button>
              )}
            </div>

            <h1 className={`${displayFont} mt-4 text-4xl leading-tight md:text-5xl`}>{displayName}</h1>
            <p className="mt-1 text-[15px] text-[#3F4139]">
              {view.headline || <span className="text-[#9A9C92]">Add a professional headline</span>}
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-[#5E6158]">
              {view.location && <span>📍 {view.location}</span>}
              {userEmail && <span>✉️ {userEmail}</span>}
              {view.phone && <span>📞 {view.phone}</span>}
              {view.college_name && <span>🎓 {view.college_name}</span>}
            </div>

            {activeLinks.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {activeLinks.map((l) => (
                  <a
                    key={l.field}
                    href={normalizeUrl(view[l.field])}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={l.label}
                    className={`grid h-9 w-9 place-items-center rounded-full border border-[#DDD8CB] text-[#12130F] transition hover:border-[#12130F] hover:bg-[#12130F] hover:text-[#F5F2EA] ${focusRing}`}
                  >
                    <PlatformIcon name={l.icon} className="h-4 w-4" />
                  </a>
                ))}
              </div>
            )}
          </div>
        </header>

        {toast && (
          <p role="status" className="rise rounded-md border border-[#0B6E4F]/30 bg-[#0B6E4F]/10 px-4 py-2.5 text-sm font-medium text-[#0B6E4F]">
            ✓ {toast}
          </p>
        )}
        {!editing && saveError && (
          <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-4 py-2.5 text-sm text-red-700">{saveError}</p>
        )}

        {/* Completion */}
        <section className="rise rounded-xl border border-[#DDD8CB] bg-white p-5 md:p-6" style={{ animationDelay: '60ms' }} aria-label="Profile completion">
          <div className="flex flex-wrap items-center gap-6">
            <CompletionRing percent={completion.percent} />
            <div className="min-w-[220px] flex-1">
              <p className="text-xs font-medium uppercase tracking-widest text-[#0B6E4F]">Profile completion</p>
              <h2 className={`${displayFont} mt-1 text-2xl md:text-3xl`}>
                Your profile is <em>{completion.percent}%</em> complete
              </h2>
              <p className="mt-1.5 text-sm text-[#5E6158]">
                {missing.length === 0
                  ? 'Everything is filled in. Your matches will be as accurate as they can be.'
                  : `${missing.length} thing${missing.length === 1 ? '' : 's'} left. A complete profile gives you sharper job matches and better tailored resumes.`}
              </p>
            </div>
          </div>

          <ul className="mt-6 grid gap-2 sm:grid-cols-2">
            {completion.items.map((item) => (
              <li key={item.key} className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 ${item.done ? 'border-[#EDE9DD] bg-[#FBFAF6]' : 'border-[#B7791F]/30 bg-[#B7791F]/5'}`}>
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] ${item.done ? 'bg-[#0B6E4F] text-white' : 'border border-[#B7791F] text-[#B7791F]'}`} aria-hidden>
                  {item.done ? '✓' : '!'}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {item.label} <span className="sr-only">{item.done ? 'completed' : 'missing'}</span>
                  </p>
                  {!item.done && <p className="truncate text-xs text-[#8A5A12]">{item.hint}</p>}
                </div>
                {!item.done && (
                  <button type="button" onClick={() => goTo(item.section)} className={`shrink-0 rounded text-xs font-medium text-[#0B6E4F] underline underline-offset-2 ${focusRing}`}>
                    Add
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>

        {/* Resume */}
        <div className="rise" style={{ animationDelay: '90ms' }}>
          <Section id="resume" title="Resume" subtitle="Used to score jobs and tailor your pitch" editing={false} canEdit={false}>
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-dashed border-[#DDD8CB] bg-[#FBFAF6] px-4 py-4">
              <div className="flex items-center gap-3">
                <span className={`grid h-10 w-10 place-items-center rounded-lg ${view.resume_text ? 'bg-[#0B6E4F]/10 text-[#0B6E4F]' : 'bg-[#E7E2D5] text-[#5E6158]'}`}>
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d={SECTION_ICONS.resume} />
                  </svg>
                </span>
                <div>
                  <p className="text-sm font-medium">{view.resume_text ? 'Resume uploaded' : 'No resume uploaded yet'}</p>
                  <p className="text-xs text-[#5E6158]">
                    {view.resume_text ? 'Upload a new PDF to replace it. New skills are merged in.' : 'Upload a PDF and we will extract your skills and roles.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={parsing}
                className={`flex items-center gap-2 rounded-md border border-[#DDD8CB] bg-white px-4 py-2 text-sm font-medium hover:border-[#12130F] disabled:opacity-60 ${focusRing}`}
              >
                {parsing && <Spinner />}
                {parsing ? 'Parsing...' : view.resume_text ? 'Replace PDF' : 'Upload PDF'}
              </button>
              <input ref={fileRef} type="file" accept=".pdf" onChange={handleResume} className="sr-only" tabIndex={-1} />
            </div>
            {resumeError && <p role="alert" className="mt-3 text-sm text-red-700">{resumeError}</p>}
          </Section>
        </div>

        {/* Personal */}
        <Section {...sectionProps('personal')} title="Personal information" subtitle="How you appear to recruiters">
          {inEdit('personal') ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" error={errors.full_name}>
                <input value={d.full_name} onChange={(e) => setD('full_name', e.target.value)} placeholder="Surya Kandapu" className={inputCls(errors.full_name)} autoComplete="name" />
              </Field>
              <Field label="Email">
                <input value={userEmail} readOnly disabled className={`${inputCls(false)} cursor-not-allowed opacity-60`} />
              </Field>
              <Field label="Professional headline" error={errors.headline} className="sm:col-span-2">
                <input value={d.headline} onChange={(e) => setD('headline', e.target.value)} placeholder="B.Tech CSE (AI & ML) student · Full-stack & ML engineer" className={inputCls(errors.headline)} />
              </Field>
              <Field label="Phone number" error={errors.phone}>
                <input value={d.phone} onChange={(e) => setD('phone', e.target.value)} placeholder="+91 XXXXX XXXXX" inputMode="tel" className={inputCls(errors.phone)} autoComplete="tel" />
              </Field>
              <Field label="Location" error={errors.location}>
                <input value={d.location} onChange={(e) => setD('location', e.target.value)} placeholder="Hyderabad, India" className={inputCls(false)} />
              </Field>
            </div>
          ) : (
            <dl className="grid gap-5 sm:grid-cols-2">
              <InfoRow label="Full name" value={view.full_name} />
              <InfoRow label="Email" value={userEmail} />
              <InfoRow label="Headline" value={view.headline} />
              <InfoRow label="Phone" value={view.phone} />
              <InfoRow label="Location" value={view.location} />
            </dl>
          )}
        </Section>

        {/* Education */}
        <Section {...sectionProps('education')} title="Education" subtitle="Your academic background">
          {inEdit('education') ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="College / University" className="sm:col-span-2">
                <input value={d.college_name} onChange={(e) => setD('college_name', e.target.value)} className={inputCls(false)} />
              </Field>
              <Field label="Degree">
                <input value={d.degree} onChange={(e) => setD('degree', e.target.value)} placeholder="B.Tech" className={inputCls(false)} />
              </Field>
              <Field label="Specialization">
                <input value={d.specialization} onChange={(e) => setD('specialization', e.target.value)} placeholder="Artificial Intelligence and Machine Learning" className={inputCls(false)} />
              </Field>
              <Field label="Graduation year" error={errors.graduation_year}>
                <input type="number" value={d.graduation_year} onChange={(e) => setD('graduation_year', e.target.value)} placeholder="2027" className={inputCls(errors.graduation_year)} />
              </Field>
              <Field label="CGPA / percentage" error={errors.cgpa}>
                <input value={d.cgpa} onChange={(e) => setD('cgpa', e.target.value)} placeholder="8.3" inputMode="decimal" className={inputCls(errors.cgpa)} />
              </Field>
            </div>
          ) : view.college_name || view.degree ? (
            <div className="flex items-start gap-4">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-[#12130F] text-[#F5F2EA]">🎓</span>
              <div className="min-w-0">
                <p className="text-[15px] font-semibold">{view.college_name || 'College not added'}</p>
                <p className="mt-0.5 text-sm text-[#3F4139]">
                  {[view.degree, view.specialization].filter(Boolean).join(' · ') || 'Degree not added'}
                </p>
                <p className="mt-1 text-sm text-[#5E6158]">
                  {view.graduation_year ? `Class of ${view.graduation_year}` : 'Graduation year not added'}
                  {view.cgpa ? <span> <span className="mx-1 text-[#B9B5A8]">•</span> CGPA {view.cgpa}</span> : null}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-[#9A9C92]">No education details added yet.</p>
          )}
        </Section>

        {/* Professional */}
        <Section {...sectionProps('professional')} title="Professional information" subtitle="Skills, target roles and preferences">
          {inEdit('professional') ? (
            <div className="space-y-5">
              <TagInput label="Technical skills" placeholder="e.g. Python" values={d.skills} onChange={(v) => setD('skills', v)} tone="green" />
              <TagInput label="Preferred job roles" placeholder="e.g. AI/ML Intern" values={d.target_roles} onChange={(v) => setD('target_roles', v)} tone="ink" />
              <TagInput label="Preferred locations" placeholder="e.g. Hyderabad" values={d.preferred_locations} onChange={(v) => setD('preferred_locations', v)} tone="purple" />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Experience level">
                  <select value={d.experience_level} onChange={(e) => setD('experience_level', e.target.value)} className={inputCls(false)}>
                    {Object.entries(EXPERIENCE_LABELS).map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </select>
                </Field>
                <Field label={`Minimum fit score: ${d.min_fit_threshold}%`}>
                  <input type="range" min="40" max="95" value={d.min_fit_threshold} onChange={(e) => setD('min_fit_threshold', Number(e.target.value))} className="mt-2 w-full accent-[#0B6E4F]" />
                </Field>
              </div>
              <Field label="Experience / internship details" optional>
                <textarea rows={4} value={d.experience_details} onChange={(e) => setD('experience_details', e.target.value)} placeholder="Internships, freelance work, open-source, hackathons..." className={inputCls(false)} />
              </Field>
              <Field label="Career interests" optional>
                <textarea rows={3} value={d.career_interests} onChange={(e) => setD('career_interests', e.target.value)} placeholder="What kind of problems and teams excite you?" className={inputCls(false)} />
              </Field>
            </div>
          ) : (
            <div className="space-y-6">
              <div>
                <p className="mb-2.5 text-xs font-medium uppercase tracking-wider text-[#5E6158]">Technical skills</p>
                {view.skills.length ? (
                  <div className="flex flex-wrap gap-2">{view.skills.map((s) => <Chip key={s} tone="green">{s}</Chip>)}</div>
                ) : (
                  <p className="text-sm text-[#9A9C92]">No skills added.</p>
                )}
              </div>
              <div className="grid gap-6 sm:grid-cols-2">
                <div>
                  <p className="mb-2.5 text-xs font-medium uppercase tracking-wider text-[#5E6158]">Preferred job roles</p>
                  {view.target_roles.length ? (
                    <div className="flex flex-wrap gap-2">{view.target_roles.map((s) => <Chip key={s} tone="ink">{s}</Chip>)}</div>
                  ) : (
                    <p className="text-sm text-[#9A9C92]">No roles added.</p>
                  )}
                </div>
                <div>
                  <p className="mb-2.5 text-xs font-medium uppercase tracking-wider text-[#5E6158]">Preferred locations</p>
                  {view.preferred_locations.length ? (
                    <div className="flex flex-wrap gap-2">{view.preferred_locations.map((s) => <Chip key={s} tone="purple">{s}</Chip>)}</div>
                  ) : (
                    <p className="text-sm text-[#9A9C92]">No locations added.</p>
                  )}
                </div>
              </div>
              <dl className="grid gap-5 border-t border-[#EDE9DD] pt-5 sm:grid-cols-2">
                <InfoRow label="Experience level" value={EXPERIENCE_LABELS[view.experience_level] || view.experience_level} />
                <InfoRow label="Minimum fit score" value={`${view.min_fit_threshold}%`} />
                <div className="sm:col-span-2">
                  <InfoRow label="Experience / internships" value={view.experience_details && <span className="whitespace-pre-line leading-relaxed text-[#3F4139]">{view.experience_details}</span>} />
                </div>
                <div className="sm:col-span-2">
                  <InfoRow label="Career interests" value={view.career_interests && <span className="whitespace-pre-line leading-relaxed text-[#3F4139]">{view.career_interests}</span>} />
                </div>
              </dl>
            </div>
          )}
        </Section>

        {/* Platform links */}
        <Section {...sectionProps('links')} title="Job platform links" subtitle="Professional and coding profiles">
          {inEdit('links') ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {LINKS.map((l) => (
                <Field key={l.field} label={l.label} error={errors[l.field]} optional={l.field !== 'linkedin_url' && l.field !== 'github_url'}>
                  <input value={d[l.field]} onChange={(e) => setD(l.field, e.target.value)} placeholder={l.placeholder} inputMode="url" className={inputCls(errors[l.field])} />
                </Field>
              ))}
            </div>
          ) : activeLinks.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {LINKS.map((l) =>
                view[l.field] ? (
                  <a
                    key={l.field}
                    href={normalizeUrl(view[l.field])}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`group flex items-center gap-3 rounded-lg border border-[#DDD8CB] px-4 py-3 transition hover:border-[#12130F] ${focusRing}`}
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#12130F] text-[#F5F2EA]">
                      <PlatformIcon name={l.icon} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{l.label}</span>
                      <span className="block truncate text-xs text-[#5E6158]">{prettyUrl(view[l.field])}</span>
                    </span>
                    <span className="text-[#9A9C92] transition group-hover:translate-x-0.5 group-hover:text-[#12130F]" aria-hidden>↗</span>
                  </a>
                ) : null
              )}
            </div>
          ) : (
            <p className="text-sm text-[#9A9C92]">No links added yet.</p>
          )}
        </Section>

        {/* Projects */}
        <Section
          {...sectionProps('projects')}
          title="Projects"
          subtitle="Work you have built and shipped"
          addLabel="Add project"
          onAdd={() => setD('projects', [...d.projects, { title: '', tech_stack: '', description: '', github_url: '', live_url: '' }])}
        >
          {inEdit('projects') ? (
            <div className="space-y-4">
              {d.projects.map((p, i) => {
                const upd = (f, v) => setD('projects', d.projects.map((x, j) => (j === i ? { ...x, [f]: v } : x)))
                return (
                  <div key={i} className="space-y-3 rounded-lg border border-[#DDD8CB] bg-[#FBFAF6] p-4">
                    <div className="flex items-start gap-2">
                      <div className="flex-1">
                        <input value={p.title || ''} onChange={(e) => upd('title', e.target.value)} placeholder="Project title" aria-label="Project title" className={inputCls(errors[`project_${i}`])} />
                        {errors[`project_${i}`] && <p role="alert" className="mt-1 text-xs text-red-700">{errors[`project_${i}`]}</p>}
                      </div>
                      <button type="button" onClick={() => setD('projects', d.projects.filter((_, j) => j !== i))} className={`rounded-md px-3 py-2 text-sm text-[#C2410C] hover:bg-[#C2410C]/10 ${focusRing}`}>
                        Remove
                      </button>
                    </div>
                    <input value={p.tech_stack || ''} onChange={(e) => upd('tech_stack', e.target.value)} placeholder="Tech stack (comma separated)" aria-label="Tech stack" className={inputCls(false)} />
                    <textarea rows={3} value={p.description || ''} onChange={(e) => upd('description', e.target.value)} placeholder="What it does and the impact" aria-label="Description" className={inputCls(false)} />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <input value={p.github_url || ''} onChange={(e) => upd('github_url', e.target.value)} placeholder="GitHub URL (optional)" aria-label="GitHub URL" className={inputCls(errors[`project_${i}_github`])} />
                        {errors[`project_${i}_github`] && <p role="alert" className="mt-1 text-xs text-red-700">{errors[`project_${i}_github`]}</p>}
                      </div>
                      <div>
                        <input value={p.live_url || ''} onChange={(e) => upd('live_url', e.target.value)} placeholder="Live demo URL (optional)" aria-label="Live demo URL" className={inputCls(errors[`project_${i}_live`])} />
                        {errors[`project_${i}_live`] && <p role="alert" className="mt-1 text-xs text-red-700">{errors[`project_${i}_live`]}</p>}
                      </div>
                    </div>
                  </div>
                )
              })}
              {d.projects.length === 0 && <p className="text-sm text-[#9A9C92]">No projects yet. Use “Add project” above.</p>}
            </div>
          ) : view.projects.length ? (
            <div className="grid gap-4 md:grid-cols-2">
              {view.projects.map((p, i) => (
                <article key={p.id ?? i} className="flex flex-col rounded-lg border border-[#DDD8CB] p-4 transition hover:border-[#12130F]/40">
                  <h3 className="text-[15px] font-semibold">{p.title}</h3>
                  {p.tech_stack && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {p.tech_stack.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 8).map((t) => (
                        <Chip key={t} tone="ink">{t}</Chip>
                      ))}
                    </div>
                  )}
                  {p.description && <p className="mt-3 text-sm leading-relaxed text-[#3F4139]">{p.description}</p>}
                  {(p.github_url || p.live_url) && (
                    <div className="mt-auto flex gap-4 pt-4 text-sm font-medium text-[#0B6E4F]">
                      {p.github_url && <a href={normalizeUrl(p.github_url)} target="_blank" rel="noopener noreferrer" className={`rounded underline underline-offset-2 ${focusRing}`}>Code ↗</a>}
                      {p.live_url && <a href={normalizeUrl(p.live_url)} target="_blank" rel="noopener noreferrer" className={`rounded underline underline-offset-2 ${focusRing}`}>Live demo ↗</a>}
                    </div>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#9A9C92]">No projects added yet.</p>
          )}
        </Section>

        {/* Certifications */}
        <Section
          {...sectionProps('certifications')}
          title="Certifications & achievements"
          subtitle="Credentials that back up your skills"
          addLabel="Add"
          onAdd={() => setD('certifications', [...d.certifications, { title: '', issuer: '', date_earned: '', credential_url: '' }])}
        >
          {inEdit('certifications') ? (
            <div className="space-y-4">
              {d.certifications.map((c, i) => {
                const upd = (f, v) => setD('certifications', d.certifications.map((x, j) => (j === i ? { ...x, [f]: v } : x)))
                return (
                  <div key={i} className="space-y-3 rounded-lg border border-[#DDD8CB] bg-[#FBFAF6] p-4">
                    <div className="flex items-start gap-2">
                      <div className="flex-1">
                        <input value={c.title || ''} onChange={(e) => upd('title', e.target.value)} placeholder="Certification / achievement" aria-label="Title" className={inputCls(errors[`cert_${i}`])} />
                        {errors[`cert_${i}`] && <p role="alert" className="mt-1 text-xs text-red-700">{errors[`cert_${i}`]}</p>}
                      </div>
                      <button type="button" onClick={() => setD('certifications', d.certifications.filter((_, j) => j !== i))} className={`rounded-md px-3 py-2 text-sm text-[#C2410C] hover:bg-[#C2410C]/10 ${focusRing}`}>
                        Remove
                      </button>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <input value={c.issuer || ''} onChange={(e) => upd('issuer', e.target.value)} placeholder="Issuer (e.g. AWS, Coursera)" aria-label="Issuer" className={inputCls(false)} />
                      <input value={c.date_earned || ''} onChange={(e) => upd('date_earned', e.target.value)} placeholder="Date (e.g. Jun 2025)" aria-label="Date earned" className={inputCls(false)} />
                    </div>
                    <div>
                      <input value={c.credential_url || ''} onChange={(e) => upd('credential_url', e.target.value)} placeholder="Credential URL (optional)" aria-label="Credential URL" className={inputCls(errors[`cert_${i}_url`])} />
                      {errors[`cert_${i}_url`] && <p role="alert" className="mt-1 text-xs text-red-700">{errors[`cert_${i}_url`]}</p>}
                    </div>
                  </div>
                )
              })}
              {d.certifications.length === 0 && <p className="text-sm text-[#9A9C92]">Nothing yet. Use “Add” above.</p>}
            </div>
          ) : view.certifications.length ? (
            <ul className="divide-y divide-[#EDE9DD]">
              {view.certifications.map((c, i) => (
                <li key={c.id ?? i} className="flex items-center gap-4 py-3 first:pt-0 last:pb-0">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#B7791F]/10 text-[#B7791F]">
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d={SECTION_ICONS.certifications} />
                    </svg>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{c.title}</p>
                    <p className="truncate text-xs text-[#5E6158]">{[c.issuer, c.date_earned].filter(Boolean).join(' · ')}</p>
                  </div>
                  {c.credential_url && (
                    <a href={normalizeUrl(c.credential_url)} target="_blank" rel="noopener noreferrer" className={`shrink-0 rounded text-sm font-medium text-[#0B6E4F] underline underline-offset-2 ${focusRing}`}>
                      View ↗
                    </a>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[#9A9C92]">None added yet.</p>
          )}
        </Section>
      </main>

      {/* Sticky action bar while editing the whole profile */}
      {bulk && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#DDD8CB] bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-3 lg:px-8">
            <p className={`text-sm ${saveError ? 'text-red-700' : 'text-[#5E6158]'}`} role={saveError ? 'alert' : undefined}>
              {saveError || 'Editing your whole profile. Changes are saved when you click Save changes.'}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={cancelEdit} disabled={saving} className={`rounded-md px-4 py-2 text-sm font-medium text-[#5E6158] hover:bg-[#12130F]/5 ${focusRing}`}>
                Cancel
              </button>
              <button type="button" onClick={save} disabled={saving} className={`flex items-center gap-2 rounded-md bg-[#12130F] px-5 py-2 text-sm font-medium text-[#F5F2EA] hover:bg-[#0B6E4F] disabled:opacity-60 ${focusRing}`}>
                {saving && <Spinner />}
                {saving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  )
}

export default function ProfilePage() {
  return (
    <Suspense fallback={null}>
      <ProfileInner />
    </Suspense>
  )
}