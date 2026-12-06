'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Fraunces, Instrument_Sans } from 'next/font/google'
import { createClient } from '@/lib/supabase'

const display = Fraunces({ subsets: ['latin'], weight: ['400', '600'], style: ['normal', 'italic'] })
const sans = Instrument_Sans({ subsets: ['latin'] })

const POINTS = [
  ['Matched roles', 'Fresher and intern openings ranked against your profile.'],
  ['Analyze a job', 'Break a job description into skills you have and gaps to close.'],
  ['Tailored pitches', 'Parse your resume once and generate versions for specific roles.'],
]

function Logo({ dark = false }) {
  return (
    <span className="flex items-center gap-2">
      <span
        className={`grid h-7 w-7 place-items-center rounded-md ${dark ? 'bg-[#D9F24B] text-[#12130F]' : 'bg-[#12130F] text-[#D9F24B]'}`}
        aria-hidden
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
          <path d="M3 12L8 3l5 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="text-[15px] font-semibold tracking-tight">Job Hunt Agent</span>
    </span>
  )
}

export default function AuthForm({ mode = 'login' }) {
  const isSignUp = mode === 'signup'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)
  const [loading, setLoading] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  const router = useRouter()
  const supabase = createClient()

  // Signed-in users go straight to the dashboard instead of seeing this form.
  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (active && data?.session) router.replace('/dashboard')
    })
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setMessage('')
    setIsError(false)

    if (isSignUp) {
      const { error } = await supabase.auth.signUp({ email, password })
      if (error) {
        setMessage(error.message)
        setIsError(true)
      } else {
        setMessage('Signup successful! Check your email to confirm, then log in.')
        setIsError(false)
      }
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) {
        setMessage(error.message)
        setIsError(true)
      } else {
        router.push('/dashboard')
      }
    }

    setLoading(false)
  }

  const inputClass =
    'w-full rounded-md border border-[#DDD8CB] bg-white px-3.5 py-2.5 text-[15px] outline-none transition placeholder:text-[#9A9C92] focus:border-[#0B6E4F] focus:ring-2 focus:ring-[#0B6E4F]/20'

  return (
    <div className={`${sans.className} grid min-h-screen bg-[#F5F2EA] text-[#12130F] antialiased lg:grid-cols-[1.05fr_1fr]`}>
      {/* Brand panel */}
      <aside className="hidden flex-col justify-between bg-[#12130F] p-12 text-[#F5F2EA] lg:flex">
        <Link href="/" className="w-fit rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#D9F24B]">
          <Logo dark />
        </Link>

        <div>
          <h2 className={`${display.className} max-w-md text-5xl leading-[1.08]`}>
            Your job search, <em className="text-[#D9F24B]">organised.</em>
          </h2>
          <ul className="mt-10 max-w-sm space-y-6">
            {POINTS.map(([title, text]) => (
              <li key={title} className="flex gap-4">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#D9F24B]" aria-hidden />
                <div>
                  <p className="font-medium">{title}</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-white/60">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-white/40">© {new Date().getFullYear()} Job Hunt Agent</p>
      </aside>

      {/* Form panel */}
      <main className="flex flex-col px-6 py-8 sm:px-12">
        <div className="flex items-center justify-between">
          <Link href="/" className="rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0B6E4F] lg:invisible">
            <Logo />
          </Link>
          <Link href="/" className="text-sm text-[#5E6158] hover:text-[#12130F]">
            ← Back to home
          </Link>
        </div>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">
          <h1 className={`${display.className} text-4xl leading-tight`}>
            {isSignUp ? 'Create Account' : 'Welcome Back'}
          </h1>
          <p className="mt-2 text-sm text-[#5E6158]">
            {isSignUp
              ? 'Sign up to start matching fresher and intern roles.'
              : 'Log in to view your matched roles and pitches.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-5">
            <div>
              <label htmlFor="email" className="mb-1.5 block text-sm font-medium">
                Email
              </label>
              <input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-medium">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Minimum 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  autoComplete={isSignUp ? 'new-password' : 'current-password'}
                  className={`${inputClass} pr-16`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-0 rounded-r-md px-3.5 text-xs font-medium text-[#5E6158] hover:text-[#12130F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0B6E4F]"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-[#12130F] py-3 text-[15px] font-medium text-[#F5F2EA] transition hover:bg-[#0B6E4F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6E4F] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-hidden />
              )}
              {loading
                ? isSignUp
                  ? 'Creating account...'
                  : 'Logging in...'
                : isSignUp
                ? 'Sign Up'
                : 'Log In'}
            </button>
          </form>

          <div aria-live="polite" className="min-h-[3rem]">
            {message && (
              <p
                className={`mt-5 rounded-md border px-3.5 py-2.5 text-sm ${
                  isError
                    ? 'border-red-300 bg-red-50 text-red-700'
                    : 'border-[#0B6E4F]/30 bg-[#0B6E4F]/10 text-[#0B6E4F]'
                }`}
              >
                {message}
              </p>
            )}
          </div>

          <p className="mt-4 text-sm text-[#5E6158]">
            {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
            <Link
              href={isSignUp ? '/login' : '/signup'}
              className="rounded font-medium text-[#0B6E4F] underline underline-offset-2 hover:text-[#12130F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0B6E4F]"
            >
              {isSignUp ? 'Log In' : 'Sign Up'}
            </Link>
          </p>
        </div>
      </main>
    </div>
  )
}