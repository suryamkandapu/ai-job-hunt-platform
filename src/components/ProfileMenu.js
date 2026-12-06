'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { getInitials } from '@/lib/profile'

const focusRing =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6E4F]'

export default function ProfileMenu() {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [imgFailed, setImgFailed] = useState(false)
  const ref = useRef(null)
  const router = useRouter()
  const supabase = createClient()

  useEffect(() => {
    let active = true
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user || !active) return
      setEmail(user.email || '')
      const { data } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle()
      if (!active) return
      setName(data?.full_name || '')
      setAvatarUrl(data?.avatar_url || '')
    })()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const onClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  async function logout() {
    setOpen(false)
    await supabase.auth.signOut()
    router.push('/login')
    router.refresh()
  }

  const initials = getInitials(name, email)
  const itemCls = `flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-[#12130F] hover:bg-[#12130F]/5 ${focusRing}`

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Open profile menu"
        className={`grid h-10 w-10 place-items-center overflow-hidden rounded-full bg-[#12130F] text-sm font-semibold tracking-wide text-[#F5F2EA] ring-2 ring-transparent transition hover:ring-[#0B6E4F] ${focusRing}`}
      >
        {avatarUrl && !imgFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarUrl} alt="" className="h-full w-full object-cover" onError={() => setImgFailed(true)} />
        ) : (
          initials
        )}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-64 origin-top-right rounded-xl border border-[#DDD8CB] bg-white p-1.5 shadow-[0_12px_32px_-12px_rgba(18,19,15,.25)]"
        >
          <div className="border-b border-[#EDE9DD] px-3 pb-3 pt-2">
            <p className="truncate text-sm font-semibold">{name || 'Your profile'}</p>
            <p className="truncate text-xs text-[#5E6158]">{email}</p>
          </div>

          <div className="py-1.5">
            <Link href="/profile" role="menuitem" onClick={() => setOpen(false)} className={itemCls}>
              <svg viewBox="0 0 24 24" className="h-4 w-4 text-[#5E6158]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" strokeLinecap="round" />
              </svg>
              View Profile
            </Link>
            <Link href="/profile?edit=1" role="menuitem" onClick={() => setOpen(false)} className={itemCls}>
              <svg viewBox="0 0 24 24" className="h-4 w-4 text-[#5E6158]" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                <path d="M4 20h4L19 9l-4-4L4 16v4Z" strokeLinejoin="round" />
              </svg>
              Edit Profile
            </Link>
          </div>

          <div className="border-t border-[#EDE9DD] pt-1.5">
            <button type="button" role="menuitem" onClick={logout} className={`${itemCls} text-[#C2410C]`}>
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                <path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Logout
            </button>
          </div>
        </div>
      )}
    </div>
  )
}