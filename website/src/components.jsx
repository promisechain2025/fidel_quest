/* Shared site components: header/nav with slide-in mobile menu, footer,
   motion primitives, brand primitives (real logo, tibeb, letter tiles,
   chunk buttons), section scaffolding, and form fields. */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Moon, Sun, Menu, X, ExternalLink } from 'lucide-react'
import { btnCls, Mixed } from './ui.jsx'
import { sessionRole, onSessionChange } from './auth.js'
import { API_URL, APP_URL, APP_STORE_URL, PLAY_STORE_URL, CONTACT_EMAIL, COMPANY_NAME, TELEGRAM_GROUP_URL } from './config.js'
import { t, currentLang, setLang } from './i18n.js'
import { classroomEnabled } from './parent/parentApi.js'

export { Card, Field, Faq, inputCls, inputStyle } from './ui.jsx'

/* HIDDEN AT LAUNCH (owner decision): the toggle must not offer Amharic UI
   without Tigrinya UI - both communities get served together or neither.
   Flip to true once BOTH translation maps in i18n.js are reviewed by
   native speakers. The i18n layer keeps working underneath. */
const SHOW_LANG_TOGGLE = false

/** en <-> am toggle; reloads so every t() call re-evaluates (static site,
    simplest correct reactivity). */
function LangToggle({ className = '' }) {
  if (!SHOW_LANG_TOGGLE) return null
  const next = currentLang() === 'am' ? 'en' : 'am'
  return (
    <button type="button" className={`rounded-lg px-2 py-1.5 text-sm font-black ${className}`}
      style={{ color: 'var(--muted)' }}
      aria-label={next === 'am' ? 'ወደ አማርኛ ቀይር' : 'Switch to English'}
      onClick={() => { setLang(next); window.location.reload() }}>
      {next === 'am' ? 'አማ' : 'EN'}
    </button>
  )
}

export function Tibeb({ className = '' }) {
  return <div className={`tibeb ${className}`} aria-hidden="true" />
}

/** The real brand mark: Anbessa peeking over the letter tile (app icon). */
export function BrandMark({ size = 36, className = '' }) {
  return (
    <img src="/icon-192.png" width={size} height={size} alt="" aria-hidden="true"
      className={`shrink-0 rounded-[24%] ${className}`} style={{ boxShadow: '0 2px 0 rgba(0,0,0,.25)' }} />
  )
}

export function LetterTile({ ch, size = 44, className = '', float = false, delay = 0 }) {
  const tile = (
    <span className={`lt geez ${className}`} style={{ width: size, height: size, fontSize: size * 0.5 }} aria-hidden="true">
      {ch}
    </span>
  )
  if (!float) return tile
  // .lt-float is CSS (tokens.css); reduced motion is handled there.
  return <span className="lt-float" style={{ '--lt-delay': `${delay}s` }}>{tile}</span>
}

/** Scroll-reveal wrapper - once, subtle, honors reduced motion (in CSS).
    Plain IntersectionObserver: this was the only reason framer-motion sat on
    the landing critical path. If the observer is missing, the content shows
    immediately - never hidden by a failure. */
export function Reveal({ children, delay = 0, className = '' }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return undefined
    if (typeof IntersectionObserver === 'undefined') { el.classList.add('is-in'); return undefined }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        // Also reveal anything the reader has already scrolled PAST: a fast
        // flick can coalesce into a single "not intersecting" delivery, and a
        // section that has been and gone must not stay invisible.
        const past = e.boundingClientRect.bottom < (e.rootBounds?.top ?? 0)
        if (e.isIntersecting || past) { e.target.classList.add('is-in'); io.unobserve(e.target) }
      }
    }, { rootMargin: '200px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <div ref={ref} className={`reveal ${className}`} style={delay ? { '--reveal-delay': `${delay}s` } : undefined}>
      {children}
    </div>
  )
}

/** <picture> with a WebP source and the original PNG as the fallback.
    Every raster in public/ has a matching .webp generated at the size it
    actually renders, which is where the page weight was going: the hero shot
    alone was a 160 kB PNG painted into a 298px box. `pic` is
    display:contents so the wrapper never disturbs the layout. */
export function Picture({ src, alt = '', className = '', small = '', sizes, ...rest }) {
  // `small`: a second webp, 360 px wide, for narrow columns.
  const webp = small ? `${small} 360w, ${src.replace(/\.png$/, '.webp')} 520w` : src.replace(/\.png$/, '.webp')
  return (
    <picture className="pic">
      <source srcSet={webp} sizes={sizes} type="image/webp" />
      <img src={src} alt={alt} className={className} {...rest} />
    </picture>
  )
}

/** The large site button. tone: green (main action), ghost (secondary), gold. */
export function CtaButton({ href, to, onClick, children, tone = 'ghost', external = false, className = '', type, disabled = false }) {
  const cls = btnCls(tone === 'green' ? 'go' : tone === 'gold' ? 'gold' : 'plain', 'lg', className)
  if (to) return <Link to={to} className={cls}>{children}</Link>
  if (href) return <a href={href} className={cls} target={external ? '_blank' : undefined} rel={external ? 'noreferrer' : undefined}>{children}{external && <ExternalLink className="h-4 w-4" aria-hidden="true" />}</a>
  return <button type={type || 'button'} onClick={onClick} disabled={disabled} className={cls}>{children}</button>
}

/** Which store this visitor's phone uses: 'ios' | 'android' | null (desktop). */
export function detectStore(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent) {
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1)) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  return null
}

/* The two store buttons. On a phone, the visitor's own store goes first and
   gets the solid style, so one tap lands them on the right listing. */
export function StoreButtons({ className = '', center = false }) {
  const store = detectStore()
  const apple = { key: 'ios', href: APP_STORE_URL, top: t('dlOn', 'Download on the'), name: 'App Store', Icon: AppleGlyph }
  const play = { key: 'android', href: PLAY_STORE_URL, top: t('getOn', 'Get it on'), name: 'Google Play', Icon: PlayGlyph }
  const list = store === 'android' ? [play, apple] : [apple, play]
  return (
    <div className={`flex flex-wrap gap-2 sm:gap-3 ${center ? 'justify-center' : 'justify-center md:justify-start'} ${className}`}>
      {list.map(({ key, href, top, name, Icon }) => {
        const mine = store === key
        return (
          <a key={key} href={href} target="_blank" rel="noreferrer" data-store={key}
            className={`inline-flex items-center gap-2 rounded-2xl border-2 px-2.5 py-2 sm:gap-2.5 sm:px-4 hover:brightness-110 ${mine || !store ? 'store-mine' : ''}`}
            style={{ minHeight: 52, ...(mine || !store ? {} : { background: 'var(--card)', color: 'var(--ink)', borderColor: 'var(--field-line)' }) }}>
            <Icon />
            <span className="text-left leading-tight"><span className="block text-xs font-bold opacity-80">{top}</span><span className="block whitespace-nowrap text-base font-black sm:text-lg">{name}</span></span>
          </a>
        )
      })}
    </div>
  )
}
function AppleGlyph() {
  return <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.8 1.2 1.8 2.6 3.1 2.5 1.3-.1 1.7-.8 3.2-.8s1.9.8 3.2.8c1.3 0 2.2-1.2 3-2.4.9-1.4 1.3-2.7 1.4-2.8-.1 0-2.6-1-2.6-3.9zM13.9 5c.7-.8 1.1-2 1-3.1-1 0-2.2.7-2.9 1.5-.6.7-1.2 1.9-1 3 1.1.1 2.2-.6 2.9-1.4z"/></svg>
}
function PlayGlyph() {
  return <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2.5l10.2 9.5L4 21.5c-.4-.2-.6-.6-.6-1.1V3.6c0-.5.2-.9.6-1.1z" fill="#34a853"/><path d="M17.6 8.8L14.2 12 4 2.5c.2-.1.5-.1.8.1l12.8 6.2z" fill="#4285f4"/><path d="M17.6 15.2L4.8 21.4c-.3.2-.6.2-.8.1L14.2 12l3.4 3.2z" fill="#ea4335"/><path d="M21 12c0 .5-.3 1-.8 1.3l-2.6 1.9L14.2 12l3.4-3.2 2.6 1.9c.5.3.8.8.8 1.3z" fill="#fbbc04"/></svg>
}

export function Section({ eyebrow, title, children, center = false, className = '', mark = '' }) {
  return (
    <section className={`watermark mx-auto w-full max-w-5xl px-5 py-9 sm:px-6 md:py-12 ${className}`} data-mark={mark}>
      <Reveal>
        {eyebrow && <div className={`eyebrow text-xs font-black uppercase tracking-[0.22em] ${center ? 'text-center' : ''}`} style={{ color: 'var(--accent-text)' }}><Mixed>{eyebrow}</Mixed></div>}
        {title && <h2 className={`display-2 mt-2 ${center ? 'text-center' : ''} ${mark ? 'md:max-w-[84%]' : ''}`}>{title}</h2>}
      </Reveal>
      <div className="mt-5 md:mt-7">{children}</div>
    </section>
  )
}

/* Only the public pages in the bar. The logo is Home. Other product pages
   redirect home (see siteAccess.js). */
const NAV = [
  ['/teachers', 'For teachers'],
  ['/pricing', 'Pricing'],
  ['/about', 'About'],
  ['/help', 'Help'],
]
const ALL_NAV = [['/', 'Home'], ...NAV]

function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme !== 'light')
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light' }, [dark])
  // Remembered only when the visitor chooses; until then the device decides.
  const choose = (next) => {
    setDark(next)
    try { localStorage.setItem('egz.site.theme', next ? 'dark' : 'light') } catch { /* private mode */ }
  }
  return [dark, choose]
}

/** The app button in the header and menu. Someone signed in came to use their
    account, so for them it is not the loudest thing on the screen. */
function AppBtn({ mine, size, className = '' }) {
  return <a href={APP_URL} className={btnCls(mine ? 'plain' : 'go', size, className)}>{mine ? t('openApp', 'Open the app') : t('tryFree', 'Try it free')}</a>
}

/** Full-screen mobile menu: scroll-locked, Escape closes, focus starts on
    the close button. */
function MobileMenu({ open, onClose, dark, setDark, accounts, returnRef }) {
  const closeRef = useRef(null)
  const panelRef = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus()
    // aria-modal claims the rest of the page is unavailable, so Tab must not
    // walk out of the overlay into the header and hero behind it.
    const root = document.getElementById('root')
    if (root) { root.setAttribute('aria-hidden', 'true'); root.inert = true }
    const FOCUSABLE = 'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])'
    const onKey = (e) => {
      if (e.key === 'Escape') return onClose()
      if (e.key !== 'Tab') return
      const items = [...(panelRef.current?.querySelectorAll(FOCUSABLE) || [])].filter((el) => el.offsetParent !== null)
      if (!items.length) return
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    window.addEventListener('keydown', onKey)
    // Turning a tablet can make the screen wide enough for the full header,
    // which hides this menu: close it, or the page behind stays locked.
    const wide = window.matchMedia('(min-width: 64rem)')
    const onWide = () => { if (wide.matches) onClose() }
    wide.addEventListener('change', onWide)
    return () => {
      wide.removeEventListener('change', onWide)
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
      if (root) { root.removeAttribute('aria-hidden'); root.inert = false }
      returnRef.current?.focus()
    }
  }, [open, onClose, returnRef])
  // Portal to <body>: keeps this fixed overlay out of the header's stacking
  // context entirely. (It was required when the header used backdrop-filter,
  // which created a containing block; it stays because a sticky, shadowed
  // ancestor is still the wrong place to anchor a full-screen sheet.)
  return createPortal(
    <>
      {open && (
        <div
          className="menu-in fixed inset-0 z-50 flex flex-col overflow-y-auto lg:hidden [&>*]:shrink-0"
          style={{ background: 'var(--paper)' }}
          role="dialog" aria-modal="true" aria-label="Menu"
          ref={panelRef}
        >
          <Tibeb />
          <div className="flex items-center justify-between px-5 py-3">
            <Link to="/" onClick={onClose} className="flex min-h-[44px] items-center gap-2.5 font-black">
              <BrandMark size={34} /> <span className="text-lg">eGeez</span>
            </Link>
            <button ref={closeRef} type="button" onClick={onClose} aria-label="Close menu"
              className="rounded-xl p-3" style={{ color: 'var(--ink)' }}>
              <X className="h-7 w-7" aria-hidden="true" />
            </button>
          </div>
          <nav className="my-auto flex flex-col gap-0.5 px-7 py-2" aria-label="Main">
            {ALL_NAV.map(([to, label], i) => (
              <div key={to} className="menu-item" style={{ '--i': i }}>
                <NavLink to={to} end={to === '/'} onClick={onClose} className="nav-link w-full" style={{ fontSize: '1.4rem', minHeight: 52 }}>{t(to, label)}</NavLink>
              </div>
            ))}
            {accounts.length > 0 && (
              <div className="menu-item mt-3 border-t pt-3" style={{ '--i': ALL_NAV.length, borderColor: 'var(--line)' }}>
                <p className="px-3 text-xs font-black uppercase tracking-[0.18em]" style={{ color: 'var(--muted)' }}>{accounts[0].mine ? 'Your account' : 'Accounts'}</p>
                {accounts.map(({ to, label }) => (
                  <NavLink key={to} to={to} onClick={onClose} className="nav-link w-full" style={{ fontSize: '1.15rem', minHeight: 48 }}>{label}</NavLink>
                ))}
              </div>
            )}
          </nav>
          <div className="flex items-center gap-3 px-7 pb-8 pt-3">
            <AppBtn mine={Boolean(accounts[0]?.mine)} size="lg" className="flex-1" />
            <LangToggle className="border-2 p-3" />
            <button type="button" onClick={() => setDark(!dark)}
              aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="rounded-xl p-3.5" style={{ border: '2px solid var(--line)', color: 'var(--muted)' }}>
              {dark ? <Sun className="h-6 w-6" aria-hidden="true" /> : <Moon className="h-6 w-6" aria-hidden="true" />}
            </button>
          </div>
          <Tibeb />
        </div>
      )}
    </>,
    document.body,
  )
}

/* The parent area appears only when the build has an API AND the server has
   the classroom switched on. With no API this makes no request. */
function useParentLink() {
  const [on, setOn] = useState(null) // null: still asking
  useEffect(() => {
    let alive = true
    classroomEnabled().then((v) => { if (alive) setOn(v) })
    return () => { alive = false }
  }, [])
  return on
}

/** The signed-in role ('parent', 'teacher' or ''), live across sign in/out. */
function useRole() {
  const [role, setRole] = useState(sessionRole)
  useEffect(() => onSessionChange(() => setRole(sessionRole())), [])
  return role
}

/** Where people sign in, or - once signed in - the one place that is theirs.
    Empty on a build without an API. */
export function useAccounts() {
  const parents = useParentLink()
  const role = useRole()
  if (!API_URL) return []
  if (role === 'teacher') return [{ to: '/classes', label: 'My classes', mine: true }]
  if (role === 'parent' && parents) return [{ to: '/parent', label: 'My children', mine: true }]
  return [...(parents ? [{ to: '/parent', label: 'Parent sign in' }] : []), { to: '/classes', label: 'Teacher sign in' }]
}

export function Header() {
  const [dark, setDark] = useTheme()
  const accounts = useAccounts()
  const menuRef = useRef(null)
  const firstPath = useRef(true)
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const { pathname, hash, key } = useLocation()
  // A deep link with a fragment (/teachers#apply) must not be yanked back
  // to the top; and because routes are lazy the target usually does not
  // exist yet on a cold load, so retry briefly until it mounts.
  useEffect(() => {
    setOpen(false)
    if (!hash) {
      window.scrollTo(0, 0)
      // A new page: start keyboard and screen reader users at its content.
      // Not on the first load, where the browser already starts at the top.
      if (firstPath.current) { firstPath.current = false; return undefined }
      const raf = requestAnimationFrame(() => document.getElementById('main')?.focus({ preventScroll: true }))
      return () => cancelAnimationFrame(raf)
    }
    firstPath.current = false
    let tries = 0
    const id = setInterval(() => {
      // getElementById, not querySelector: a data fragment such as /progress#p=<token>
      // is not a valid selector and used to throw on every tick (20x per load).
      let el = null
      try { el = document.getElementById(decodeURIComponent(hash.slice(1))) } catch { /* malformed escape: no target */ }
      if (el) {
        clearInterval(id)
        el.scrollIntoView()
        if (!el.hasAttribute('tabindex')) el.tabIndex = -1
        el.style.outline = 'none'
        el.focus({ preventScroll: true })
      }
      else if (++tries > 20) clearInterval(id)
    }, 50)
    return () => clearInterval(id)
    // `key` changes on every tap, so the same jump link works twice.
  }, [pathname, hash, hash && key])
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  // Signed out: one "Sign in" (the page itself offers parent or teacher).
  // On the teachers pages it opens the teacher side.
  const forTeachers = /^\/(teachers|classes)(\/|$)/.test(pathname)
  const account = accounts[0] && { to: forTeachers && !accounts[0].mine ? '/classes' : accounts[0].to, mine: accounts[0].mine, label: accounts[0].mine ? accounts[0].label : 'Sign in' }
  const onAccount = accounts.some((x) => x.to === pathname)
  // Tapped before the server has said which sign-ins exist: ask, then go to
  // the right one, so a parent never lands on the teacher page.
  const navigate = useNavigate()
  const toAccount = async (e) => {
    if (account.mine || forTeachers || accounts.length > 1) return
    e.preventDefault()
    navigate((await classroomEnabled()) ? '/parent' : '/classes')
  }
  return (
    <header className="site-header sticky top-0 z-40"
      style={{
        // Opaque on purpose. At 90% the page slid visibly underneath - the
        // tibeb border and headings read straight through the bar - and the
        // blur did not hide it against high-contrast content.
        background: 'var(--paper)',
        borderBottom: scrolled ? '1px solid var(--line)' : '1px solid transparent',
        boxShadow: scrolled ? '0 6px 20px -12px rgba(0,0,0,0.45)' : 'none',
        transition: 'border-color .2s ease, box-shadow .2s ease',
      }}>
      <Tibeb />
      <div className="mx-auto flex max-w-5xl items-center gap-1 px-4 sm:px-6"
        style={{ paddingTop: scrolled ? 8 : 12, paddingBottom: scrolled ? 8 : 12, transition: 'padding .2s ease' }}>
        <Link to="/" className="flex h-[46px] min-w-[46px] flex-wrap content-start items-center gap-x-2.5 gap-y-4 overflow-hidden rounded-lg py-1 pr-2 font-black" aria-label="eGeez home">
          <BrandMark size={scrolled ? 32 : 38} />
          <span className="text-lg leading-[38px] tracking-tight">eGeez</span>
        </Link>
        <nav className="ml-auto hidden items-center gap-0.5 lg:flex" aria-label="Main">
          {/* Signed in: their own page first. The rest is in the footer. */}
          {account?.mine && <Link to={account.to} className="nav-link" aria-current={onAccount ? 'page' : undefined}>{account.label}</Link>}
          {account?.mine && account.to === '/classes' && <NavLink to="/teachers/guide" className="nav-link">Teacher guide</NavLink>}
          {NAV.filter(([to]) => !account?.mine || to === '/help').map(([to, label]) => <NavLink key={to} to={to} end={to === '/'} className="nav-link">{t(to, label)}</NavLink>)}
          {account && !account.mine && <Link to={account.to} onClick={toAccount} className="nav-link" aria-current={onAccount ? 'page' : undefined}>{account.label}</Link>}
          <LangToggle />
          <button type="button" onClick={() => setDark(!dark)} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'} className="inline-flex h-11 w-11 items-center justify-center rounded-xl" style={{ color: 'var(--muted)' }}>
            {dark ? <Sun className="h-5 w-5" aria-hidden="true" /> : <Moon className="h-5 w-5" aria-hidden="true" />}
          </button>
          <AppBtn mine={Boolean(account?.mine)} size="sm" className="ml-1.5" />
        </nav>
        {account && <Link to={account.to} onClick={toAccount} className="nav-link ml-auto min-w-0 !text-[length:min(1rem,5vw)] text-center leading-tight lg:hidden" aria-current={onAccount ? 'page' : undefined}>{account.label}</Link>}
        <button ref={menuRef} type="button" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}
          className={`${account ? '' : 'ml-auto'} shrink-0 rounded-xl p-2.5 lg:hidden`} style={{ color: 'var(--ink)' }}>
          <Menu className="h-6 w-6" aria-hidden="true" />
        </button>
      </div>
      <MobileMenu open={open} onClose={() => setOpen(false)} dark={dark} setDark={setDark} accounts={accounts} returnRef={menuRef} />
    </header>
  )
}

export function Footer() {
  const accounts = useAccounts()
  const { pathname } = useLocation()
  // Signing in and the signed-in tools: one short row, not the sales footer.
  if (accounts.some((x) => x.to === pathname)) {
    return (
      <footer className="mt-10" style={{ borderTop: '1px solid var(--line)' }}>
        <nav className="mx-auto flex max-w-5xl flex-wrap items-center justify-center gap-x-6 px-5 py-3 text-sm font-bold" aria-label="Footer" style={{ color: 'var(--muted)' }}>
          {[...(pathname === '/classes' ? [['/teachers/guide', 'Teacher guide']] : []), ['/help', 'Help'], ['/privacy', 'Privacy'], ['/terms', 'Terms']].map(([to, label]) => <Link key={to} to={to} className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded hover:underline">{label}</Link>)}
          <a href={`mailto:${CONTACT_EMAIL}`} className="inline-flex min-h-[44px] items-center break-all rounded hover:underline">{CONTACT_EMAIL}</a>
          <a href={TELEGRAM_GROUP_URL} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center rounded hover:underline">Telegram group<span className="sr-only"> (opens in a new tab)</span></a>
        </nav>
        <Tibeb />
      </footer>
    )
  }
  return (
    <footer className="mt-10" style={{ borderTop: '1px solid var(--line)' }}>
      <div className="mx-auto grid max-w-5xl gap-8 px-5 py-8 sm:px-6 md:grid-cols-[1fr_auto] md:items-start">
        <div className="flex min-w-0 items-start gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-lg font-black">
              <BrandMark size={26} /> eGeez
            </div>
            <p className="mt-1.5 max-w-md text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
              {t('footerLine', 'The fidel app for families. Free to download on the App Store and Google Play. Works offline.')}
            </p>
          </div>
        </div>
        <nav className="grid grid-cols-2 gap-x-10 text-sm font-bold sm:grid-cols-3" aria-label="Footer" style={{ color: 'var(--muted)' }}>
          {[
            [['/', 'Home'], ['/pricing', 'Pricing'], ['/teachers', 'For teachers']],
            [['/help', 'Help'], ...accounts.map((x) => [x.to, x.label])],
            [['/about', 'About'], ['/privacy', 'Privacy'], ['/terms', 'Terms']],
          ].map((group) => (
            <ul key={group[0][0]}>{group.map(([to, label]) => (
              <li key={to}><Link to={to} className="inline-flex min-h-[44px] min-w-[44px] items-center rounded px-1 hover:underline">{t(to, label)}</Link></li>
            ))}</ul>
          ))}
          <a href={`mailto:${CONTACT_EMAIL}`} className="col-span-full inline-flex min-h-[44px] items-center break-all rounded hover:underline">{t('navContact', 'Contact')}: {CONTACT_EMAIL}</a>
          <a href={TELEGRAM_GROUP_URL} target="_blank" rel="noopener noreferrer" className="col-span-full inline-flex min-h-[44px] items-center rounded hover:underline">{t('navTelegram', 'Ask a question on Telegram')}<span className="sr-only"> (opens in a new tab)</span></a>
        </nav>
      </div>
      <p className="pb-6 text-center note" style={{ color: 'var(--muted)' }}>© {new Date().getFullYear()} {COMPANY_NAME} · eGeez</p>
      <Tibeb />
    </footer>
  )
}
