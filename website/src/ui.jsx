/* ============================================================================
   UI KIT - the one set of cards, buttons, fields and messages for the site
   ----------------------------------------------------------------------------
   Used by the public pages (through components.jsx), the parent area and the
   teacher dashboard, so all three look and behave the same. The look of the
   buttons lives in tokens.css (.btn).

   Router-free on purpose: the parent and teacher screens are unit-tested
   from the root vitest run, which cannot resolve react-router-dom.
   ========================================================================== */
import { cloneElement, useCallback, useEffect, useId, useRef, useState } from 'react'
import { AlertTriangle, ArrowLeft, Check, Copy, RefreshCw, Share2, Trash2, WifiOff } from 'lucide-react'
import { ethiopicLabel, gregorianLabel } from './parent/ethioDate.js'

export const muted = { color: 'var(--muted)' }
/* 16px font prevents iOS zoom-on-focus; generous padding for touch. */
export const inputCls = 'w-full rounded-xl px-4 py-3 text-base'
export const inputStyle = { backgroundColor: 'var(--paper)', border: '2px solid var(--field-line)', color: 'var(--ink)' }
export const cardStyle = { background: 'var(--card)', border: '1px solid var(--line)', boxShadow: '0 10px 30px -18px rgba(0,0,0,.35)' }
export const insetStyle = { background: 'var(--paper)', border: '1px solid var(--line)' }
export const linkBtnCls = 'inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold underline underline-offset-4'

export function Card({ children, className = '', wash = false, ...rest }) {
  return <div className={`rounded-3xl p-[min(1.25rem,5.2vw)] sm:p-6 ${wash ? 'wash' : ''} ${className}`} style={cardStyle} {...rest}>{children}</div>
}

/** A labelled field. `errId`: the id of the error message when this field is
    the one to fix, so the two are read together. `error` prints that message
    right under the field, where a phone keyboard does not cover it. */
export function Field({ label, hint, errId = '', error = '', children }) {
  const hintId = useId()
  const by = [errId, hint && hintId].filter(Boolean).join(' ') || undefined
  return (
    <div>
      <label className="block">
        <span className="mb-1.5 block text-sm font-bold">{label}</span>
        {by ? cloneElement(children, { 'aria-describedby': by, 'aria-invalid': errId ? true : undefined, style: errId ? { ...children.props.style, borderColor: 'var(--danger)' } : children.props.style }) : children}
      </label>
      {error && <p id={errId} role="alert" className="mt-1 text-sm font-bold" style={{ color: 'var(--danger)' }}>{error}</p>}
      {hint && <p id={hintId} className="mt-1 note" style={muted}>{hint}</p>}
    </div>
  )
}

/** A password with a button to look at what was typed. */
export function PasswordField({ label, errId = '', ...rest }) {
  const id = useId()
  const [show, setShow] = useState(false)
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold">{label}</label>
      <div className="relative">
        <input id={id} {...rest} type={show ? 'text' : 'password'} autoCapitalize="none" spellCheck={false} className={`${inputCls} !pr-20`} style={inputStyle}
          aria-describedby={errId || undefined} aria-invalid={errId ? true : undefined} />
        <button type="button" onClick={() => setShow(!show)} className="absolute inset-y-0 right-1 my-auto h-11 min-w-[44px] rounded-lg px-3 text-sm font-bold underline underline-offset-4">
          {show ? 'Hide' : 'Show'}<span className="sr-only"> password</span>
        </button>
      </div>
    </div>
  )
}

/** Move to the field that needs fixing (by its name attribute). */
export const focusField = (form, name) => form?.elements?.[name]?.focus?.()

/** Moves to the card's heading when sign-in turns into sign-up or back. */
export function useHeadingFocus(what) {
  const ref = useRef(null)
  const was = useRef(what)
  useEffect(() => { if (was.current !== what) ref.current?.focus(); was.current = what }, [what])
  return ref
}

/** Keeps the keyboard's place when a button is swapped for a form: opening
    moves to the form's first field, closing returns to what opened it.
    Returns [ref for the opening button, ref for the form's wrapper]. */
export function useToggleFocus(open) {
  const opener = useRef(null)
  const panel = useRef(null)
  const was = useRef(open)
  useEffect(() => {
    if (open && !was.current) panel.current?.querySelector('input, select, textarea, button')?.focus()
    if (!open && was.current) opener.current?.focus()
    was.current = open
  }, [open])
  return [opener, panel]
}

/* Ethiopic text needs a language tag, or a screen reader reads it as English. */
const ETHIOPIC = /([\u1200-\u139F\u2D80-\u2DDF\uAB00-\uAB2F]+(?:[\s·]+[\u1200-\u139F\u2D80-\u2DDF\uAB00-\uAB2F]+)*)/
/** Text with any Ethiopic parts marked as such. Anything but a string passes through. */
export function Mixed({ children, lang = 'am' }) {
  if (typeof children !== 'string') return children
  return children.split(ETHIOPIC).map((x, i) => (i % 2 ? <span key={i} className="geez" lang={lang}>{x}</span> : x))
}

/** One letter to stand for a child when there is no photo: 'Demo Kid A' -> 'A'. */
export const initialOf = (name) => (String(name || '').trim().split(/\s+/).pop()[0] || '?').toUpperCase()

/** Classes for anything that should look like a button (links included).
    tone: go (the main action), plain (everything else), danger, gold. */
export const btnCls = (tone = 'plain', size = 'sm', className = '') => `btn btn-${tone} ${size === 'sm' ? 'btn-sm' : ''} ${className}`

export function Btn({ children, tone = 'plain', size = 'sm', className = '', ...rest }) {
  return <button type="button" className={btnCls(tone, size, className)} {...rest}>{children}</button>
}

export function CopyBtn({ text, label, tone = 'plain' }) {
  const [state, setState] = useState('')
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState('done') } catch { setState('failed'); return }
    setTimeout(() => setState(''), 2000)
  }
  // Some in-app browsers block copying: then show the text itself.
  const picked = useCallback((el) => { el?.focus(); el?.select() }, [])
  return (<>
    <Btn tone={tone} onClick={copy}>
      {state === 'done' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
      <span aria-live="polite">{state === 'done' ? 'Copied' : label}</span>
    </Btn>
    {state === 'failed' && (
      <label className="block w-full basis-full text-sm font-bold">This browser blocked copying. Press and hold the text to copy it.
        <input ref={picked} readOnly value={text} className={`${inputCls} mt-1.5`} style={inputStyle} />
      </label>
    )}
  </>)
}

/** Copy, and on a phone also Share: straight into WhatsApp or Telegram. */
export function ShareLink({ url, text, label, tone = 'plain' }) {
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  const share = () => navigator.share({ text, url }).catch(() => { /* closed the share sheet */ })
  return (
    <div className="flex flex-wrap gap-2">
      {canShare && <Btn tone={tone} onClick={share}><Share2 className="h-4 w-4" aria-hidden="true" /> Share</Btn>}
      <CopyBtn tone={canShare ? 'plain' : tone} text={url} label={label} />
    </div>
  )
}

/** The tick on the corner of a chosen option. */
export const ChosenBadge = () => <Check className="absolute -right-1.5 -top-1.5 h-5 w-5 rounded-full p-0.5" style={{ background: 'var(--go-deep)', color: '#fff' }} strokeWidth={4} aria-hidden="true" />

/** A quiet 44 px bin for one row of a list. The label says what it removes. */
export function BinBtn({ label, onClick }) {
  return <button type="button" aria-label={label} title={label} onClick={onClick} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-[var(--paper)]" style={muted}><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
}

/** Ethiopian date first, Gregorian as the small label. */
export function DualDate({ stamp, className = '' }) {
  if (!stamp) return null
  return (
    <span className={className} data-testid="dual-date">
      <span className="font-bold">{ethiopicLabel(stamp)}</span>{' '}
      <small className="note inline-block font-semibold" style={muted}>({gregorianLabel(stamp)})</small>
    </span>
  )
}

/** Letters as the brand's gold tiles, small. */
export function Tiles({ letters, size = 28 }) {
  return (
    <span className="inline-flex flex-wrap gap-1 align-middle" lang="am">
      {letters.map((ch) => <span key={ch} className="lt geez shrink-0" style={{ width: size, height: size, fontSize: size * 0.55, borderWidth: 1, boxShadow: '0 2px 0 var(--tile-deep)', marginBottom: 2 }}>{ch}</span>)}
    </span>
  )
}

/** 'Week 2 · ሐ መ' -> 'Week 2', for where gold tiles already show the letters. */
export const weekName = (title) => String(title || 'Homework').replace(/^(Week \d+) · [\u1200-\u137F ]+$/, '$1')

export function ErrorNote({ children, onRetry, offline = false, id }) {
  return (
    <div id={id} role="alert" className="rounded-2xl p-4" style={{ border: '2px solid var(--danger)', background: 'var(--card)' }}>
      <p className="flex items-start gap-2 text-sm font-bold" style={{ color: 'var(--danger)' }}>
        {offline ? <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
        <span>{children}</span>
      </p>
      {onRetry && <Btn className="mt-3" onClick={onRetry}><RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again</Btn>}
    </div>
  )
}

export function OkNote({ children }) {
  return <p role="status" className="text-sm font-bold" style={{ color: 'var(--go-ink)' }}>{children}</p>
}

export const Loading = ({ children }) => <p role="status" className="py-6 text-center text-sm font-bold" style={muted}>{children}</p>

export function BackBtn({ children, onClick }) {
  return <button type="button" onClick={onClick} className={linkBtnCls}><ArrowLeft className="h-4 w-4" aria-hidden="true" /> {children}</button>
}

/** A heading that takes focus when its view opens, so a keyboard or screen
    reader user starts at the new content instead of the top of the page. */
export function ViewHeading({ children, className = '' }) {
  const ref = useRef(null)
  useEffect(() => {
    if (window.scrollY > 0) window.scrollTo(0, 0)
    ref.current?.focus({ preventScroll: true })
  }, [])
  return <h2 ref={ref} tabIndex={-1} className={`view-heading ${className}`}>{children}</h2>
}

/** Asks before something is deleted, in the page (no browser pop-up). */
export function ConfirmBox({ text, yes, no = 'Keep it', busyText = 'Removing…', onYes, onNo, ...rest }) {
  const ref = useRef(null)
  const [openedBy] = useState(() => document.activeElement)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => { ref.current?.focus() }, [])
  const cancel = () => { openedBy?.focus?.(); onNo() }
  const run = async () => {
    setBusy(true); setErr('')
    const home = ref.current?.closest('[role="tabpanel"]') || document.getElementById('main')
    try {
      await onYes()
      // What was here is gone: carry on from the section it was in.
      setTimeout(() => { if (document.activeElement === document.body) home?.focus({ preventScroll: true }) }, 0)
    } catch (x) { setErr(x?.message || 'That did not work. Try again.'); setBusy(false) }
  }
  return (
    <div ref={ref} tabIndex={-1} role="group" aria-label="Please confirm" className="view-heading rounded-2xl p-3" style={{ border: '2px solid var(--danger)' }} {...rest}>
      <p className="text-sm font-bold">{text}</p>
      {err && <p role="alert" className="mt-2 text-sm font-bold" style={{ color: 'var(--danger)' }}>{err}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Btn tone="danger" disabled={busy} onClick={run}>{busy ? busyText : yes}</Btn>
        <Btn disabled={busy} onClick={cancel}>{no}</Btn>
      </div>
    </div>
  )
}

export function Stat({ label, value }) {
  return (
    <div className="rounded-2xl p-3" style={insetStyle}>
      <dt className="note font-bold" style={muted}>{label}</dt>
      <dd className="mt-0.5 text-lg font-black tabular-nums">{value}</dd>
    </div>
  )
}

/** Tabs with the standard keyboard pattern (arrows, Home, End).
    tabs: [{ id, label, badge }]. Render the open panel with <TabPanel>. */
export function Tabs({ tabs, value, onChange, label }) {
  const refs = useRef({})
  const onKey = (e) => {
    const i = tabs.findIndex((x) => x.id === value)
    const next = { ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i - 1 + tabs.length) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    onChange(tabs[next].id)
    refs.current[tabs[next].id]?.focus()
  }
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKey} className="tabs">
      {tabs.map((x) => (
        <button key={x.id} ref={(el) => { refs.current[x.id] = el }} type="button" role="tab" id={`tab-${x.id}`} aria-controls={`panel-${x.id}`}
          aria-selected={x.id === value} tabIndex={x.id === value ? 0 : -1} className="tab" onClick={() => onChange(x.id)}>
          {x.label}{x.badge > 0 && <> <span className="tab-count">{x.badge}<span className="sr-only"> waiting</span></span></>}
        </button>
      ))}
    </div>
  )
}
export function TabPanel({ id, children }) {
  return <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} tabIndex={-1} className="view-heading grid min-w-0 grid-cols-1 gap-4 [&>*]:min-w-0">{children}</div>
}

/** Questions and answers that open on tap. The answers stay in the page.
    items: [question, answer, id?]. A link to #id arrives with it open. */
export function Faq({ items }) {
  const box = useRef(null)
  useEffect(() => {
    const id = window.location.hash.slice(1)
    const hit = id && [...box.current.querySelectorAll('details')].find((d) => d.id === id)
    if (hit) hit.open = true
  }, [])
  return (
    <div ref={box} className="grid gap-3">
      {items.map(([q, a, id]) => (
        <details key={q} id={id} className="faq">
          <summary><Mixed>{q}</Mixed></summary>
          <div className="faq-a"><Mixed>{a}</Mixed></div>
        </details>
      ))}
    </div>
  )
}
