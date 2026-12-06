'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Fraunces, Instrument_Sans } from 'next/font/google';

const display = Fraunces({ subsets: ['latin'], weight: ['400', '600'], style: ['normal', 'italic'] });
const sans = Instrument_Sans({ subsets: ['latin'] });

// Sign-up and login share one page; ?mode=login opens it on the login form.
const ROUTES = { login: '/login?mode=login', register: '/login' };

const FEATURES = [
  {
    id: 'discover',
    label: 'Discover',
    title: 'Jobs found for you, ranked against your profile',
    body: 'Listings from multiple sources are collected in one place and scored against your skills and goals, so the best fits rise to the top.',
  },
  {
    id: 'analyze',
    label: 'Analyze a job',
    title: 'Paste a job description, see where you stand',
    body: 'Break a posting into required skills, nice-to-haves and signals, then see which ones your profile already covers and which are gaps.',
  },
  {
    id: 'resume',
    label: 'Resume',
    title: 'Parse your resume once, tailor it every time',
    body: 'Upload a resume to build your profile, then generate a version tuned to a specific role without rewriting from scratch.',
  },
  {
    id: 'track',
    label: 'Track',
    title: 'Every application, one pipeline',
    body: 'Save roles, move them through stages and keep your search organised instead of scattered across tabs and spreadsheets.',
  },
];

const STAGES = ['Saved', 'Applied', 'Interview', 'Offer'];

function Logo() {
  return (
    <span className="flex items-center gap-2">
      <span className="grid h-7 w-7 place-items-center rounded-md bg-[#12130F] text-[#D9F24B]" aria-hidden>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
          <path d="M3 12L8 3l5 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <span className="text-[15px] font-semibold tracking-tight"></span>
    </span>
  );
}

function Nav() {
  return (
    <header className="sticky top-0 z-30 border-b border-[#DDD8CB] bg-[#F5F2EA]/90 backdrop-blur">
      <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5" aria-label="Main">
        <Link href="/" className="rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0B6E4F]">
          <Logo />
        </Link>
        <div className="hidden items-center gap-8 text-sm text-[#5E6158] md:flex">
          <a href="#platform" className="hover:text-[#12130F]">Platform</a>
          <a href="#insights" className="hover:text-[#12130F]">Insights</a>
          <a href="#pipeline" className="hover:text-[#12130F]">Tracking</a>
        </div>
        <div className="flex items-center gap-2">
          <Link href={ROUTES.login} className="rounded-md px-3 py-2 text-sm font-medium hover:bg-[#12130F]/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0B6E4F]">
            Log in
          </Link>
          <Link href={ROUTES.register} className="rounded-md bg-[#12130F] px-4 py-2 text-sm font-medium text-[#F5F2EA] transition hover:bg-[#0B6E4F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6E4F]">
            Get Started
          </Link>
        </div>
      </nav>
    </header>
  );
}

function MatchRow({ role, company, score, delay }) {
  return (
    <div className="rise flex items-center gap-4 border-b border-[#DDD8CB] py-3 last:border-0" style={{ animationDelay: `${delay}ms` }}>
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-[#12130F] text-xs font-semibold text-[#D9F24B]">
        {company[0]}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{role}</p>
        <p className="truncate text-xs text-[#5E6158]">{company}</p>
      </div>
      <div className="w-24 shrink-0">
        <div className="mb-1 text-right text-xs font-medium tabular-nums">{score}%</div>
        <div className="h-1.5 overflow-hidden rounded-full bg-[#DDD8CB]">
          <div className="grow h-full rounded-full bg-[#0B6E4F]" style={{ width: `${score}%`, animationDelay: `${delay + 200}ms` }} />
        </div>
      </div>
    </div>
  );
}

function DashboardPreview() {
  return (
    <div className="relative mx-auto mt-16 max-w-5xl">
      <div className="overflow-hidden rounded-xl border border-[#12130F]/15 bg-white shadow-[0_30px_80px_-30px_rgba(18,19,15,0.35)]">
        <div className="flex items-center gap-1.5 border-b border-[#DDD8CB] bg-[#FBFAF6] px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-[#DDD8CB]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#DDD8CB]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#DDD8CB]" />
          <span className="ml-3 text-xs text-[#5E6158]">Dashboard preview</span>
        </div>
        <div className="grid md:grid-cols-[180px_1fr]">
          <aside className="hidden border-r border-[#DDD8CB] bg-[#FBFAF6] p-4 md:block">
            {['Overview', 'Discover', 'Analyze Job', 'Resume', 'Profile'].map((i, n) => (
              <div key={i} className={`mb-1 rounded-md px-3 py-2 text-sm ${n === 0 ? 'bg-[#12130F] text-[#F5F2EA]' : 'text-[#5E6158]'}`}>{i}</div>
            ))}
          </aside>
          <div className="p-5 md:p-7">
            <div className="mb-6 grid grid-cols-3 gap-3">
              {['Discovered', 'Saved', 'Applied'].map((k) => (
                <div key={k} className="rounded-lg border border-[#DDD8CB] p-3">
                  <p className="text-xs text-[#5E6158]">{k}</p>
                  <p className="mt-2 h-2 w-10 rounded bg-[#DDD8CB]" aria-hidden />
                </div>
              ))}
            </div>
            <p className="mb-1 text-xs font-medium uppercase tracking-wider text-[#5E6158]">Top matches</p>
            <MatchRow role="Full-Stack Engineer" company="Sample Co." score={92} delay={100} />
            <MatchRow role="ML Engineer, Applied AI" company="Example Labs" score={84} delay={250} />
            <MatchRow role="Software Engineer I" company="Demo Systems" score={77} delay={400} />
          </div>
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-[#5E6158]">Illustrative preview with sample data. Your dashboard shows your own jobs and matches.</p>
    </div>
  );
}

function FeaturePanel({ id }) {
  if (id === 'discover') {
    return (
      <div>
        <MatchRow role="Backend Engineer" company="Sample Co." score={88} delay={0} />
        <MatchRow role="Data Analyst" company="Example Labs" score={73} delay={100} />
        <MatchRow role="Frontend Developer" company="Demo Systems" score={69} delay={200} />
      </div>
    );
  }
  if (id === 'analyze') {
    const skills = [
      ['React', true], ['Node.js', true], ['SQL', true], ['Docker', false], ['System design', false],
    ];
    return (
      <div className="flex flex-wrap gap-2">
        {skills.map(([s, has]) => (
          <span key={s} className={`rounded-full border px-3 py-1.5 text-sm ${has ? 'border-[#0B6E4F] bg-[#0B6E4F]/10 text-[#0B6E4F]' : 'border-dashed border-[#5E6158] text-[#5E6158]'}`}>
            {has ? '✓ ' : '+ '}{s}
          </span>
        ))}
        <p className="mt-4 w-full text-xs text-[#5E6158]">Solid = covered by your profile. Dashed = gap to address.</p>
      </div>
    );
  }
  if (id === 'resume') {
    return (
      <div className="space-y-3">
        {['Summary', 'Experience', 'Projects', 'Skills'].map((s, n) => (
          <div key={s} className="rise rounded-md border border-[#DDD8CB] p-3" style={{ animationDelay: `${n * 90}ms` }}>
            <p className="text-sm font-medium">{s}</p>
            <div className="mt-2 h-1.5 w-3/4 rounded bg-[#DDD8CB]" />
          </div>
        ))}
      </div>
    );
  }
  return <Pipeline compact />;
}

function Features() {
  const [active, setActive] = useState(FEATURES[0].id);
  const current = FEATURES.find((f) => f.id === active);
  return (
    <section id="platform" className="scroll-mt-20 border-y border-[#DDD8CB] bg-[#FBFAF6] py-24">
      <div className="mx-auto max-w-6xl px-5">
        <p className="text-xs font-medium uppercase tracking-widest text-[#0B6E4F]">The platform</p>
        <h2 className={`${display.className} mt-3 max-w-2xl text-4xl leading-tight md:text-5xl`}>
          Four tools, one search.
        </h2>
        <div className="mt-12 grid gap-10 md:grid-cols-[1fr_1.1fr]">
          <div>
            <div role="tablist" aria-label="Platform capabilities" className="flex flex-wrap gap-2">
              {FEATURES.map((f) => (
                <button
                  key={f.id}
                  role="tab"
                  id={`tab-${f.id}`}
                  aria-selected={active === f.id}
                  aria-controls="feature-panel"
                  onClick={() => setActive(f.id)}
                  className={`rounded-md border px-4 py-2 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6E4F] ${active === f.id ? 'border-[#12130F] bg-[#12130F] text-[#F5F2EA]' : 'border-[#DDD8CB] hover:border-[#12130F]'}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <h3 className="mt-8 text-2xl font-semibold tracking-tight">{current.title}</h3>
            <p className="mt-3 max-w-md leading-relaxed text-[#5E6158]">{current.body}</p>
          </div>
          <div
            id="feature-panel"
            role="tabpanel"
            aria-labelledby={`tab-${active}`}
            key={active}
            className="rise rounded-xl border border-[#DDD8CB] bg-white p-6"
          >
            <FeaturePanel id={active} />
            <p className="mt-5 text-xs text-[#5E6158]">Sample data for illustration.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Insights() {
  const items = [
    ['Skill coverage', 'See which skills show up most in the roles you are matched with, and which ones your profile is missing.'],
    ['Match quality', 'Scores explain why a role fits, so you spend time on the right applications.'],
    ['Search momentum', 'Track discovered, saved and applied roles over time to see whether your search is moving.'],
  ];
  return (
    <section id="insights" className="scroll-mt-20 py-24">
      <div className="mx-auto grid max-w-6xl gap-12 px-5 md:grid-cols-[1fr_1.2fr]">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-[#0B6E4F]">Career insights</p>
          <h2 className={`${display.className} mt-3 text-4xl leading-tight md:text-5xl`}>
            Know <em>why</em> a job fits.
          </h2>
        </div>
        <ul className="divide-y divide-[#DDD8CB] border-y border-[#DDD8CB]">
          {items.map(([t, d], n) => (
            <li key={t} className="flex gap-5 py-6">
              <span className={`${display.className} text-2xl text-[#0B6E4F]`}>0{n + 1}</span>
              <div>
                <h3 className="font-semibold">{t}</h3>
                <p className="mt-1 max-w-md text-sm leading-relaxed text-[#5E6158]">{d}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Pipeline({ compact = false }) {
  return (
    <ol className={`grid gap-3 ${compact ? 'grid-cols-2' : 'grid-cols-2 md:grid-cols-4'}`}>
      {STAGES.map((s, n) => (
        <li key={s} className="rise rounded-lg border border-[#DDD8CB] bg-white p-4" style={{ animationDelay: `${n * 100}ms` }}>
          <p className="text-xs tabular-nums text-[#5E6158]">Stage {n + 1}</p>
          <p className="mt-1 font-medium">{s}</p>
          <div className="mt-4 h-1 rounded-full bg-[#DDD8CB]">
            <div className="h-1 rounded-full bg-[#0B6E4F]" style={{ width: `${(n + 1) * 25}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function Tracking() {
  return (
    <section id="pipeline" className="scroll-mt-20 bg-[#12130F] py-24 text-[#F5F2EA]">
      <div className="mx-auto max-w-6xl px-5">
        <p className="text-xs font-medium uppercase tracking-widest text-[#D9F24B]">Application tracking</p>
        <h2 className={`${display.className} mt-3 max-w-xl text-4xl leading-tight md:text-5xl`}>
          From saved to offer, in one view.
        </h2>
        <div className="mt-12 [&_li]:border-white/15 [&_li]:bg-white/5 [&_p:first-child]:text-white/50 [&_div.bg-\[\#DDD8CB\]]:bg-white/15">
          <Pipeline />
        </div>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="py-24">
      <div className="mx-auto max-w-3xl px-5 text-center">
        <h2 className={`${display.className} text-4xl leading-tight md:text-5xl`}>Start your search with a plan.</h2>
        <p className="mx-auto mt-4 max-w-md text-[#5E6158]">Create your profile, upload your resume and see your first matches.</p>
        <Link href={ROUTES.register} className="mt-8 inline-block rounded-md bg-[#12130F] px-6 py-3 font-medium text-[#F5F2EA] transition hover:bg-[#0B6E4F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6E4F]">
          Get Started
        </Link>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-[#DDD8CB] py-10">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 text-sm text-[#5E6158] md:flex-row">
        <Logo />
        <div className="flex gap-6">
          <a href="#platform" className="hover:text-[#12130F]">Platform</a>
          <Link href={ROUTES.login} className="hover:text-[#12130F]">Log in</Link>
          <Link href={ROUTES.register} className="hover:text-[#12130F]">Register</Link>
        </div>
        <p>© {new Date().getFullYear()} Job Hunt Agent</p>
      </div>
    </footer>
  );
}

export default function Home() {
  return (
    <div className={`${sans.className} min-h-screen bg-[#F5F2EA] text-[#12130F] antialiased`}>
      <style>{`
        @keyframes rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
        @keyframes grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        .rise { opacity: 0; animation: rise .6s cubic-bezier(.2,.7,.2,1) forwards; }
        .grow { transform-origin: left; animation: grow .9s cubic-bezier(.2,.7,.2,1) both; }
        html { scroll-behavior: smooth; }
        @media (prefers-reduced-motion: reduce) {
          .rise, .grow { animation: none; opacity: 1; transform: none; }
          html { scroll-behavior: auto; }
        }
      `}</style>

      <Nav />

      <main>
        <section className="px-5 pb-24 pt-20 md:pt-28">
          <div className="mx-auto max-w-4xl text-center">
            <p className="rise mx-auto inline-flex items-center gap-2 rounded-full border border-[#DDD8CB] bg-white px-3 py-1 text-xs font-medium text-[#5E6158]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#0B6E4F]" /> AI-powered job discovery
            </p>
            <h1 className={`${display.className} rise mt-6 text-5xl leading-[1.05] tracking-tight md:text-7xl`} style={{ animationDelay: '80ms' }}>
              Find the roles that <em className="text-[#0B6E4F]">actually fit</em> you.
            </h1>
            <p className="rise mx-auto mt-6 max-w-xl text-lg leading-relaxed text-[#5E6158]" style={{ animationDelay: '160ms' }}>
              Job Hunt Agent discovers openings, scores them against your profile, analyzes job descriptions and tailors your resume, all in one workspace.
            </p>
            <div className="rise mt-9 flex flex-wrap items-center justify-center gap-3" style={{ animationDelay: '240ms' }}>
              <a href="#platform" className="rounded-md bg-[#12130F] px-6 py-3 font-medium text-[#F5F2EA] transition hover:bg-[#0B6E4F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6E4F]">
                Explore the Platform
              </a>
              <Link href={ROUTES.register} className="rounded-md border border-[#12130F] px-6 py-3 font-medium transition hover:bg-[#12130F] hover:text-[#F5F2EA] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B6E4F]">
                Get Started
              </Link>
            </div>
          </div>
          <DashboardPreview />
        </section>

        <Features />
        <Insights />
        <Tracking />
        <FinalCta />
      </main>

      <Footer />
    </div>
  );
}