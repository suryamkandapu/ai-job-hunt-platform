// Shared profile helpers (used by ProfileMenu, the Profile page and the Dashboard)

export const EMPTY_PROFILE = {
  full_name: '',
  headline: '',
  phone: '',
  location: '',
  avatar_url: '',
  college_name: '',
  degree: '',
  specialization: '',
  graduation_year: '',
  cgpa: '',
  skills: [],
  target_roles: [],
  preferred_locations: [],
  experience_level: 'intern',
  min_fit_threshold: 70,
  experience_details: '',
  career_interests: '',
  linkedin_url: '',
  github_url: '',
  portfolio_url: '',
  leetcode_url: '',
  codechef_url: '',
  codeforces_url: '',
  resume_text: '',
  projects: [],
  certifications: [],
}

// Turn a DB row (nulls, missing columns) into a safe, fully-populated profile object.
export function profileFromRow(row, projects = [], certifications = []) {
  const out = { ...EMPTY_PROFILE }
  if (row) {
    for (const key of Object.keys(EMPTY_PROFILE)) {
      if (key === 'projects' || key === 'certifications') continue
      const v = row[key]
      if (v === null || v === undefined) continue
      out[key] = Array.isArray(EMPTY_PROFILE[key]) ? (Array.isArray(v) ? v : []) : v
    }
  }
  out.projects = projects || []
  out.certifications = certifications || []
  return out
}

// "Surya Kandapu" -> "SK". Single name -> first letter. No name -> first letter of email.
export function getInitials(name, email = '') {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  if (parts.length === 1) return parts[0][0].toUpperCase()
  const local = String(email || '').split('@')[0].replace(/[^a-zA-Z]/g, '')
  return (local[0] || '?').toUpperCase()
}

export function emailName(email = '') {
  const local = String(email || '').split('@')[0]
  return local ? local.charAt(0).toUpperCase() + local.slice(1) : ''
}

export function normalizeUrl(value) {
  const v = String(value || '').trim()
  if (!v) return ''
  return /^https?:\/\//i.test(v) ? v : `https://${v}`
}

export function isValidUrl(value) {
  const v = String(value || '').trim()
  if (!v) return true // optional
  try {
    const u = new URL(normalizeUrl(v))
    return u.hostname.includes('.')
  } catch {
    return false
  }
}

export function prettyUrl(value) {
  return String(value || '').replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')
}

const filled = (v) => String(v ?? '').trim().length > 0

// Completion is computed from saved data only. Each item carries equal weight.
export function computeCompletion(p) {
  const items = [
    {
      key: 'personal',
      label: 'Personal information',
      hint: 'Add your full name and phone number.',
      section: 'personal',
      done: filled(p.full_name) && filled(p.phone),
    },
    {
      key: 'headline',
      label: 'Headline & location',
      hint: 'A headline and your city help recruiters place you.',
      section: 'personal',
      done: filled(p.headline) && filled(p.location),
    },
    {
      key: 'education',
      label: 'Education',
      hint: 'Add your college, degree, graduation year and CGPA.',
      section: 'education',
      done:
        filled(p.college_name) && filled(p.degree) && filled(p.graduation_year) && filled(p.cgpa),
    },
    {
      key: 'skills',
      label: 'Technical skills',
      hint: 'Add the skills you want matched against jobs.',
      section: 'professional',
      done: (p.skills || []).length > 0,
    },
    {
      key: 'roles',
      label: 'Preferred job roles',
      hint: 'Tell us which roles you are targeting.',
      section: 'professional',
      done: (p.target_roles || []).length > 0,
    },
    {
      key: 'locations',
      label: 'Preferred locations',
      hint: 'Add at least one city you would work in.',
      section: 'professional',
      done: (p.preferred_locations || []).length > 0,
    },
    {
      key: 'projects',
      label: 'Projects',
      hint: 'Showcase at least one project.',
      section: 'projects',
      done: (p.projects || []).some((x) => filled(x.title)),
    },
    {
      key: 'linkedin',
      label: 'LinkedIn profile',
      hint: 'Add your LinkedIn URL.',
      section: 'links',
      done: filled(p.linkedin_url),
    },
    {
      key: 'github',
      label: 'GitHub profile',
      hint: 'Add your GitHub URL.',
      section: 'links',
      done: filled(p.github_url),
    },
    {
      key: 'resume',
      label: 'Resume',
      hint: 'Upload your resume PDF to unlock better matches.',
      section: 'resume',
      done: filled(p.resume_text),
    },
  ]
  const doneCount = items.filter((i) => i.done).length
  return { items, doneCount, percent: Math.round((doneCount / items.length) * 100) }
}