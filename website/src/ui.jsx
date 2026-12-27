/* ============================================================================
   UI KIT - the one set of cards, buttons, fields and messages for the site
   ----------------------------------------------------------------------------
   Used by the public pages (through components.jsx), the parent area and the
   teacher dashboard, so all three look and behave the same. The look of the
   buttons lives in tokens.css (.btn).

   Router-free on purpose: the parent and teacher screens are unit-tested
   from the root vitest run, which cannot resolve react-router-dom.
   ========================================================================== */
import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ArrowLeft, Check, Copy, RefreshCw, WifiOff } from 'lucide-react'

export const muted = { color: 'var(--muted)' }
/* 16px font prevents iOS zoom-on-focus; generous padding for touch. */
export const inputCls = 'w-full rounded-xl px-4 py-3 text-[16px]'
export const inputStyle = { background: 'var(--paper)', border: '2px solid var(--field-line)', color: 'var(--ink)' }
export const cardStyle = { background: 'var(--card)', border: '1px solid var(--line)', boxShadow: '0 10px 30px -18px rgba(0,0,0,.35)' }
export const insetStyle = { background: 'var(--paper)', border: '1px solid var(--line)' }
export const linkBtnCls = 'inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold underline underline-offset-4'

export function Card({ children, className = '', wash = false, ...rest }) {
  return <div className={`rounded-3xl p-5 sm:p-6 ${wash ? 'wash' : ''} ${className}`} style={cardStyle} {...rest}>{children}</div>
}

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-bold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs" style={muted}>{hint}</span>}
    </label>
  )
}

/** Classes for anything that should look like a button (links included).
    tone: go (the main action), plain (everything else), danger, gold. */
export const btnCls = (tone = 'plain', size = 'sm', className = '') => `btn btn-${tone} ${size === 'sm' ? 'btn-sm' : ''} ${className}`

export function Btn({ children, tone = 'plain', size = 'sm', className = '', ...rest }) {
  return <button type="button" className={btnCls(tone, size, className)} {...rest}>{children}</button>
}

export function CopyBtn({ text, label, tone = 'plain' }) {
  const [state, setState] = useState('')
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState('done') } catch { setState('failed') }
    setTimeout(() => setState(''), 2000)
  }
  return (
    <Btn tone={tone} onClick={copy}>
      {state === 'done' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
      <span aria-live="polite">{state === 'done' ? 'Copied' : state === 'failed' ? 'Could not copy' : label}</span>
    </Btn>
  )
}

export function ErrorNote({ children, onRetry, offline = false }) {
  return (
    <div role="alert" className="rounded-2xl p-4" style={{ border: '2px solid var(--danger)', background: 'var(--card)' }}>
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
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => { ref.current?.focus() }, [])
  const run = async () => {
    setBusy(true); setErr('')
    try { await onYes() } catch (x) { setErr(x?.message || 'That did not work. Try again.'); setBusy(false) }
  }
  return (
    <div ref={ref} tabIndex={-1} role="group" aria-label="Please confirm" className="view-heading rounded-2xl p-3" style={{ border: '2px solid var(--danger)' }} {...rest}>
      <p className="text-sm font-bold">{text}</p>
      {err && <p role="alert" className="mt-2 text-sm font-bold" style={{ color: 'var(--danger)' }}>{err}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Btn tone="danger" disabled={busy} onClick={run}>{busy ? busyText : yes}</Btn>
        <Btn disabled={busy} onClick={onNo}>{no}</Btn>
      </div>
    </div>
  )
}

export function Stat({ label, value }) {
  return (
    <div className="rounded-2xl p-3" style={insetStyle}>
      <dt className="text-xs font-bold" style={muted}>{label}</dt>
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
          {x.label}
        </button>
      ))}
    </div>
  )
}
export function TabPanel({ id, children }) {
  return <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} className="grid min-w-0 grid-cols-1 gap-4 [&>*]:min-w-0">{children}</div>
}

/** Questions and answers that open on tap. The answers stay in the page. */
export function Faq({ items }) {
  return (
    <div className="grid gap-3">
      {items.map(([q, a]) => (
        <details key={q} className="faq">
          <summary>{q}</summary>
          <div className="faq-a">{a}</div>
        </details>
      ))}
    </div>
  )
}
