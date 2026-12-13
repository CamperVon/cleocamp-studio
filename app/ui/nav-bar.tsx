'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import { signOut } from '@/app/login/actions'
import { Wordmark } from './wordmark'
import { MouseFace } from './mouse-face'
import { SearchButton } from './search'

/**
 * Two navs, one list.
 *
 * On a phone this used to be ten links in a strip that scrolled sideways with
 * nothing to say it scrolled, sharing the width with the full wordmark — so
 * what showed was "Home  Produc" and then Sign out. Brandon, 23 Sept 2026:
 * "the buttons at the top are kind of a pain, especially on mobile."
 *
 * So a phone gets a bottom tab bar: the four pages used every day, always
 * visible and under the thumb, and More for the rest. The earlier comment
 * here argued against a hamburger because "a tap target beats a menu you
 * have to open first" — still true, which is why the daily four are tabs and
 * only the occasional pages sit behind More.
 *
 * Desktop got the same split once it showed the same fault a size up: all
 * ten in one row cut off at "Fi" on a laptop-width screen.
 *
 * Sign out lives in More now on a phone. In the top corner it was the easiest thing on
 * the screen to hit by accident, and for anyone signed in from a personal
 * link an accidental tap is a dead end: the password screen, and no password.
 */

type Item = { href: string; label: string; short?: string; icon?: ReactNode; pink?: boolean }

const DAILY: Item[] = [
  { href: '/', label: 'Home', icon: <IconHome /> },
  { href: '/products', label: 'Products', icon: <IconTag /> },
  { href: '/purchase-orders', label: 'Purchase Orders', short: 'POs', icon: <IconDoc /> },
  { href: '/items', label: 'ToDo', icon: <IconCheck /> },
]

// A to Z, kept that way by the sort, so a new tab lands in its place
// (Brandon, 30 Sept 2026: "need to alphabetize the MORE drop down menu").
const OCCASIONAL: Item[] = [
  { href: '/agent-changes', label: 'Agent changes' },
  { href: '/crew', label: 'Cleo Crew' },
  { href: '/connector', label: 'Claude Connector' },
  { href: '/components', label: 'Components' },
  { href: '/customers', label: 'Customers' },
  { href: '/drive', label: 'Drive' },
  { href: '/files', label: 'Files' },
  { href: '/finances', label: 'Finances' },
  { href: '/friends', label: 'Friends of the Brand' },
  { href: '/inbox', label: 'Inbox' },
  { href: '/manual', label: 'Mouse Manual' },
  { href: '/muse', label: 'Muse' },
  { href: '/phones', label: 'Phones' },
  // One-off emails and the like, kept apart so nobody mistakes them for
  // everyday Support (Brandon, 4 Oct 2026: "make it pink").
  { href: '/special', label: 'Special', pink: true },
  { href: '/stylists', label: 'Stylists' },
  { href: '/support', label: 'Support' },
  { href: '/cookie-jar', label: 'The Cookie Jar' },
  { href: '/vendors', label: 'Vendors' },
  { href: '/whats-new', label: "What's New" },
  { href: '/wholesale', label: 'Wholesale' },
].sort((a, b) => a.label.localeCompare(b.label))

// Desktop has room for one more in the row, and Support is used daily now
// (Brandon, 27 Sept 2026: "remove support from the drop down and put at top").
// The phone keeps four tabs; Support stays under More there.
const DESK_ROW: Item[] = [...DAILY, { href: '/support', label: 'Support' }]
const DESK_MORE: Item[] = OCCASIONAL.filter((i) => !DESK_ROW.some((d) => d.href === i.href))

/** A section counts as "here" for itself and anything under it — /po/2378 is Purchase orders. */
function isHere(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/'
  if (href === '/purchase-orders' && pathname.startsWith('/po/')) return true
  return pathname === href || pathname.startsWith(href + '/')
}

/** A small count beside a tab. Nothing at zero: an empty badge is noise. */
function Badge({ n, className = '' }: { n?: number; className?: string }) {
  if (!n) return null
  return (
    <span className={`tnum min-w-[1.1rem] rounded-full bg-accent px-1 text-center text-[10px] font-semibold leading-[1.1rem] text-bg ${className}`}>
      {n > 99 ? '99+' : n}
    </span>
  )
}

export function NavBar({ personName, counts = {} }: { personName: string | null; counts?: Record<string, number> }) {
  const pathname = usePathname()
  const [moreOpen, setMoreOpen] = useState(false)
  const [deskMore, setDeskMore] = useState(false)

  // Escape closes the sheet; so does tapping outside it or any link in it.
  useEffect(() => {
    if (!moreOpen && !deskMore) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setMoreOpen(false)
      setDeskMore(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [moreOpen, deskMore])

  const inMore = OCCASIONAL.some((i) => isHere(pathname, i.href))
  const inDeskMore = DESK_MORE.some((i) => isHere(pathname, i.href))

  return (
    <>
      <header className="z-20 shrink-0 border-b border-line bg-bg/85 backdrop-blur md:sticky md:top-0">
        <div className="mx-auto flex max-w-5xl items-center gap-4 px-4 py-3 sm:px-6">
          {/* Phone: just the mouse. The full wordmark took half the bar. */}
          <Link href="/" className="shrink-0 md:hidden" aria-label="Studio Mouse — home">
            <MouseFace size={32} />
          </Link>
          <Link href="/" className="hidden shrink-0 md:block">
            <Wordmark />
          </Link>

          {/* Desktop: the same split as the phone — the daily four in the row,
              the rest under More. All ten in one row ran out of room on a
              laptop-width screen and cut off at "Fi", the same problem the
              phone had, one size up. */}
          <nav className="hidden items-center gap-1 md:flex">
            {DESK_ROW.map((l) => {
              const here = isHere(pathname, l.href)
              return (
                <Link
                  key={l.href}
                  href={l.href}
                  aria-current={here ? 'page' : undefined}
                  className={
                    'shrink-0 rounded-md px-2.5 py-1.5 text-sm ' +
                    (here ? 'text-ink underline decoration-accent decoration-2 underline-offset-[6px]' : 'text-muted hover:bg-sunk hover:text-ink')
                  }
                >
                  {l.label}
                  <Badge n={counts[l.href]} className="ml-1.5 inline-block align-[1px]" />
                </Link>
              )
            })}
            <div className="relative">
              <button
                type="button"
                onClick={() => setDeskMore((o) => !o)}
                aria-expanded={deskMore}
                className={
                  'shrink-0 rounded-md px-2.5 py-1.5 text-sm ' +
                  (inDeskMore ? 'text-ink underline decoration-accent decoration-2 underline-offset-[6px]' : 'text-muted hover:bg-sunk hover:text-ink')
                }
              >
                More <span aria-hidden className="text-faint">&#9662;</span>
              </button>
              {deskMore ? (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setDeskMore(false)} />
                  <ul className="absolute left-0 top-full z-40 mt-1.5 max-h-[calc(100vh-5rem)] w-52 divide-y divide-line overflow-y-auto border border-line bg-surface py-0.5 shadow-sm">
                    {DESK_MORE.map((l) => {
                      const here = isHere(pathname, l.href)
                      return (
                        <li key={l.href}>
                          <Link
                            href={l.href}
                            aria-current={here ? 'page' : undefined}
                            onClick={() => setDeskMore(false)}
                            className={`block px-4 py-2 text-sm hover:bg-sunk ${here || l.pink ? 'text-accent' : 'text-ink'} ${l.pink ? 'font-medium' : ''}`}
                          >
                            {l.label}
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                </>
              ) : null}
            </div>
            {/* Search, beside More (Brandon, 6 Oct 2026). */}
            <SearchButton className="shrink-0 rounded-md px-2.5 py-1.5 text-muted hover:bg-sunk hover:text-ink" />
          </nav>

          <span className="flex-1" />
          {/* Phone: search at the top right; More is down in the tab bar. */}
          <SearchButton className="-my-1 shrink-0 rounded-md p-1.5 text-ink/65 md:hidden" />
          {personName ? (
            <span className="shrink-0 text-sm text-muted" title="Signed in from your own link">
              {personName}
            </span>
          ) : null}
          <form action={signOut} className="hidden md:block">
            <button className="shrink-0 text-sm text-faint hover:text-ink">Sign out</button>
          </form>
        </div>
      </header>

      {/* ── Phone: tab bar ─────────────────────────────────────── */}
      <nav
        // Pale pink, the quote card's colour, so the page has pink at both
        // ends without shouting. Brandon picked this over a solid pink bar
        // and a white one with pink icons, 23 Sept 2026.
        className="relative z-30 order-last shrink-0 border-t border-accent/20 bg-accent-soft md:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        aria-label="Main"
      >
        <div className="mx-auto flex max-w-md">
          {DAILY.map((l) => {
            const here = isHere(pathname, l.href) && !moreOpen
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={here ? 'page' : undefined}
                onClick={() => setMoreOpen(false)}
                className={`flex flex-1 flex-col items-center gap-1 pb-2 pt-2.5 text-[11px] ${here ? 'font-semibold text-accent' : 'text-ink/65'}`}
              >
                <span className="relative">
                  {l.icon}
                  <Badge n={counts[l.href]} className="absolute -right-3 -top-1.5" />
                </span>
                {l.short ?? l.label}
              </Link>
            )
          })}
          <button
            type="button"
            onClick={() => setMoreOpen((o) => !o)}
            aria-expanded={moreOpen}
            className={`flex flex-1 flex-col items-center gap-1 pb-2 pt-2.5 text-[11px] ${moreOpen || inMore ? 'font-semibold text-accent' : 'text-ink/65'}`}
          >
            <span className="relative">
              <IconMore />
              <Badge n={OCCASIONAL.reduce((n, i) => n + (counts[i.href] ?? 0), 0)} className="absolute -right-3 -top-1.5" />
            </span>
            More
          </button>
        </div>
      </nav>

      {/* ── Phone: the More sheet ──────────────────────────────── */}
      {moreOpen ? (
        <div className="fixed inset-0 z-20 md:hidden" onClick={() => setMoreOpen(false)}>
          <div className="absolute inset-0 bg-ink/20" />
          <div
            // Scrolls. With 18 pages it is taller than a phone, and pinned to the
            // bottom it pushed the first ones (Claude Connector, Cleo Crew,
            // Components, Customers) off the top where nothing could reach them;
            // Cleo could not find Customers (6 Nov 2026).
            className="absolute inset-x-0 bottom-0 max-h-[calc(100dvh-env(safe-area-inset-top)-1.5rem)] overflow-y-auto overscroll-contain border-t border-line bg-surface pb-[calc(4.25rem+env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <ul className="divide-y divide-line">
              {OCCASIONAL.map((l) => {
                const here = isHere(pathname, l.href)
                return (
                  <li key={l.href}>
                    <Link
                      href={l.href}
                      aria-current={here ? 'page' : undefined}
                      onClick={() => setMoreOpen(false)}
                      className={`flex items-center justify-between px-5 py-3.5 text-base ${here || l.pink ? 'text-accent' : 'text-ink'} ${l.pink ? 'font-medium' : ''}`}
                    >
                      {l.label}
                      <Badge n={counts[l.href]} />
                    </Link>
                  </li>
                )
              })}
              <li>
                <form action={signOut}>
                  <button className="block w-full px-5 py-3.5 text-left text-base text-faint">Sign out</button>
                </form>
              </li>
            </ul>
          </div>
        </div>
      ) : null}
    </>
  )
}

// Line icons, drawn to sit with the mouse: one stroke weight, round ends, no fill.
const ic = {
  width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
}
function IconHome() {
  return <svg {...ic}><path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z" /></svg>
}
function IconTag() {
  return <svg {...ic}><path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1 1 0 0 1 0 1.4l-7 7a1 1 0 0 1-1.4 0z" /><circle cx="8" cy="8" r="1.4" /></svg>
}
function IconDoc() {
  return <svg {...ic}><path d="M6 3.5h8.5L19 8v12a.5.5 0 0 1-.5.5h-12A.5.5 0 0 1 6 20z" /><path d="M14.5 3.5V8H19M9 12.5h6M9 16h6" /></svg>
}
function IconCheck() {
  return <svg {...ic}><path d="m4.5 7 1.8 1.8L9.5 5.5M4.5 13.5l1.8 1.8 3.2-3.3M12.5 7.5h7M12.5 14h7M5 19.5h14.5" /></svg>
}
function IconMore() {
  return <svg {...ic}><circle cx="5.5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="18.5" cy="12" r="1.2" /></svg>
}
