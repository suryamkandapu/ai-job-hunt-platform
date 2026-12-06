'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Fraunces, Instrument_Sans } from 'next/font/google'
import { createClient } from '@/lib/supabase'
import ProfileMenu from './ProfileMenu'

const display = Fraunces({
  subsets: ['latin'],
  weight: ['400', '600'],
  style: ['normal', 'italic'],
  variable: '--font-display',
})
const sans = Instrument_Sans({ subsets: ['latin'] })

const NAV_LINKS = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/analyze', label: 'Analyze' },
  { href: '/profile', label: 'Profile' },
]

export default function AppShell({ userEmail = '', children }) {
  const pathname = usePathname()
  const router = useRouter()
  const supabase = createClient()

  async function handleSignOut() {
    await supabase.auth.signOut()
    router.push('/login')
  }

  return (
    <div className={`${sans.className} ${display.variable} min-h-screen bg-[#F5F2EA] text-[#12130F] antialiased`}>
      <header className="sticky top-0 z-20 border-b border-[#DDD8CB] bg-[#F5F2EA]/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-6 px-6 py-4 sm:px-10 xl:px-14">
          <div className="flex items-center gap-8">
            <Link href="/dashboard" className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-md bg-[#12130F] text-[#D9F24B]" aria-hidden>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <path d="M3 12L8 3l5 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
              <span className="text-base font-semibold tracking-tight">Job Hunt Agent</span>
            </Link>

            <nav aria-label="Primary" className="flex items-center gap-1.5">
              {NAV_LINKS.map((item) => {
                const active = pathname === item.href
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                      active
                        ? 'bg-[#12130F] text-[#F5F2EA]'
                        : 'text-[#5E6158] hover:bg-[#12130F]/5 hover:text-[#12130F]'
                    }`}
                  >
                    {item.label}
                  </Link>
                )
              })}
            </nav>
          </div>

          <div className="flex items-center gap-4">
            <ProfileMenu/>
          </div>
        </div>

      </header>

      {children}
    </div>
  )
}