/* ============================================================================
   PARENT AREA - sign in, kid profiles, and each child's details
   ----------------------------------------------------------------------------
   The grown-up side of eGeez Classroom, on the website. A parent signs in
   with a username or email and a password, adds their children (a first
   name or nickname, an avatar, an optional age band - nothing else), and
   sees each child's progress, classes, next class time and class link.
   Children never sign in here and never self-register.

   Everything is behind the classroom switch: pages/Parent.jsx renders this
   only when the build has VITE_API_URL and the server says classroom is on.

   This file imports only react, lucide-react and the small modules next to
   it (no router), so the screens are unit-tested from the root vitest run
   (src/platform/websiteParent.test.jsx) as well as by Playwright.

   Every screen has its empty, loading, offline and error states. Dates show
   the Ethiopian date first with a small Gregorian label.
   ========================================================================== */
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, CalendarDays, Check, Copy, KeyRound, LogOut, Pencil, Plus, RefreshCw, Smartphone, Trash2, Video, WifiOff, AlertTriangle } from 'lucide-react'
import { AVATARS, AVATAR_LABELS, AGE_BANDS, ageBandLabel, MAX_KID_NAME, MAX_KIDS, validateKid, validateUsername, formatLinkCode, safeHttpsUrl } from './kidForm.js'
import { ethiopicLabel, gregorianLabel, localStamp, clockLabel } from './ethioDate.js'
import * as api from './parentApi.js'
import { KidPhotoPanel, KidPicture } from './KidPhoto.jsx'
import { ForgotPassword, VerifyEmailNotice, AccountPanel } from './ParentAccount.jsx'

const muted = { color: 'var(--muted)' }
const inputCls = 'w-full rounded-xl px-4 py-3 text-[16px]' // 16px: no iOS zoom on focus
const inputStyle = { background: 'var(--paper)', border: '2px solid var(--line)', color: 'var(--ink)' }
const cardStyle = { background: 'var(--card)', border: '1px solid var(--line)', boxShadow: '0 10px 30px -18px rgba(0,0,0,.35)' }
const OFFLINE_COPY = 'You are offline or the server cannot be reached. Check your connection and try again.'
const humanError = (err, fallback) => (api.isOffline(err) ? OFFLINE_COPY : err?.message || fallback)

function Panel({ children, className = '', ...rest }) {
  return <div className={`rounded-3xl p-5 sm:p-6 ${className}`} style={cardStyle} {...rest}>{children}</div>
}
function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-bold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs" style={muted}>{hint}</span>}
    </label>
  )
}
function Btn({ children, tone = 'plain', className = '', ...rest }) {
  const tones = {
    go: { background: 'var(--go-deep)', color: '#fff', border: '2px solid var(--go-deep)' },
    plain: { background: 'transparent', color: 'var(--ink)', border: '2px solid var(--line)' },
    danger: { background: 'transparent', color: 'var(--danger)', border: '2px solid var(--danger)' },
  }
  return (
    <button type="button" className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-black disabled:opacity-60 ${className}`} style={tones[tone]} {...rest}>
      {children}
    </button>
  )
}
function ErrorNote({ children, onRetry, offline = false }) {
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
const Loading = ({ children }) => <p role="status" className="py-6 text-center text-sm font-bold" style={muted}>{children}</p>

/** Ethiopian date first, Gregorian as the small label. */
export function DualDate({ stamp, className = '' }) {
  if (!stamp) return null
  return (
    <span className={className} data-testid="dual-date">
      <span className="font-bold">{ethiopicLabel(stamp)}</span>{' '}
      <small className="text-xs font-semibold" style={muted}>({gregorianLabel(stamp)})</small>
    </span>
  )
}

const AVATAR_ART = { anbessa: '/art/anbessa-happy.png', kokeb: '/art/kokeb.png' }
const AVATAR_TINT = ['#c99a33', '#3f7a1e', '#3f63a0', '#b23b2e', '#7a4fa0', '#1f8a8a']
export function KidAvatar({ avatar, size = 48 }) {
  const i = Math.max(0, AVATARS.indexOf(avatar))
  const art = AVATAR_ART[avatar]
  if (art) return <img src={art} width={size} height={size} alt="" aria-hidden="true" className="shrink-0 rounded-full" style={{ background: 'var(--paper-2)', width: size, height: size, objectFit: 'contain' }} />
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center justify-center rounded-full font-black text-white" style={{ width: size, height: size, background: AVATAR_TINT[i % AVATAR_TINT.length], fontSize: size * 0.42 }}>
      {(AVATAR_LABELS[avatar] || 'A')[0]}
    </span>
  )
}

/* ---------------------------------------------------------------- sign in */

/** Username-or-email + password. `methods` is where passkey / face sign-in
    will slot in later: each method ends in api.startSession(token). */
export function ParentSignIn({ onDone }) {
  const [mode, setMode] = useState('signin')
  const [forgot, setForgot] = useState(false)
  const [f, setF] = useState({ name: '', email: '', username: '', login: '', password: '' })
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }))
  const submit = async (e) => {
    e.preventDefault()
    setErr(null)
    let username = ''
    if (mode === 'signup') {
      const u = validateUsername(f.username)
      if (u.error) { setErr({ text: u.error }); return }
      username = u.value
    }
    setBusy(true)
    try {
      if (mode === 'signup') await api.createParentAccount({ name: f.name.trim(), email: f.email.trim(), username, password: f.password })
      else await api.signInWithPassword(f.login, f.password)
      onDone()
    } catch (x) {
      setErr({ text: humanError(x, 'Could not sign in. Try again.'), offline: api.isOffline(x) })
    } finally { setBusy(false) }
  }
  const signup = mode === 'signup'
  if (forgot) return <ForgotPassword onBack={() => setForgot(false)} />
  return (
    <Panel className="mx-auto max-w-md" data-testid="parent-signin">
      <h2 className="text-xl font-black">{signup ? 'Create a parent account' : 'Sign in'}</h2>
      <p className="mt-1 text-sm" style={muted}>
        {signup ? 'For parents and guardians. You add your children after this step; children do not make accounts.' : 'For parents and guardians. Use your username or your email.'}
      </p>
      <form onSubmit={submit} className="mt-4 grid gap-3" noValidate={false}>
        {signup ? (
          <>
            <Field label="Your name"><input required maxLength={80} autoComplete="name" className={inputCls} style={inputStyle} value={f.name} onChange={set('name')} /></Field>
            <Field label="Email" hint="We send a confirmation link to this address, and a reset link if you forget your password. Your child never needs an email."><input required type="email" autoComplete="email" className={inputCls} style={inputStyle} value={f.email} onChange={set('email')} /></Field>
            <Field label="Username (optional)" hint="3 to 24 letters, numbers or underscores. You can sign in with it instead of your email."><input autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={24} className={inputCls} style={inputStyle} value={f.username} onChange={set('username')} /></Field>
          </>
        ) : (
          /* "username webauthn" lets a browser offer a saved passkey here
             once passkey sign-in exists; today it is a plain username field. */
          <Field label="Username or email"><input required autoComplete="username webauthn" autoCapitalize="none" spellCheck={false} maxLength={200} className={inputCls} style={inputStyle} value={f.login} onChange={set('login')} /></Field>
        )}
        <Field label={signup ? 'Password (8 or more characters)' : 'Password'}>
          <input required type="password" minLength={signup ? 8 : undefined} maxLength={200} autoComplete={signup ? 'new-password' : 'current-password'} className={inputCls} style={inputStyle} value={f.password} onChange={set('password')} />
        </Field>
        {err && <ErrorNote offline={err.offline}>{err.text}</ErrorNote>}
        <Btn type="submit" tone="go" disabled={busy}>{busy ? 'One moment…' : signup ? 'Create account' : 'Sign in'}</Btn>
      </form>
      <button type="button" className="mt-4 min-h-[44px] text-sm font-bold underline" onClick={() => { setErr(null); setMode(signup ? 'signin' : 'signup') }}>
        {signup ? 'I already have an account' : 'New here? Create a parent account'}
      </button>
      {!signup && (
        <button type="button" className="block min-h-[44px] text-sm font-bold underline" onClick={() => { setErr(null); setForgot(true) }}>
          Forgot your password?
        </button>
      )}
    </Panel>
  )
}

/* --------------------------------------------------------------- kid form */

export function KidForm({ initial = null, onSave, onCancel }) {
  const [f, setF] = useState({ name: initial?.name || '', avatar: initial?.avatar || AVATARS[0], ageBand: initial?.ageBand || '' })
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    const v = validateKid(f)
    if (v.error) { setErr({ text: v.error }); return }
    setErr(null); setBusy(true)
    try { await onSave(v.value) } catch (x) {
      setErr({ text: humanError(x, 'Could not save. Try again.'), offline: api.isOffline(x) })
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} className="grid gap-4" data-testid="kid-form" aria-label={initial ? 'Edit child profile' : 'Add a child'}>
      <Field label="First name or nickname" hint={`This is the name a teacher sees. No last name needed. Up to ${MAX_KID_NAME} characters; the class list shows the first 16.`}>
        <input required maxLength={MAX_KID_NAME} autoComplete="off" className={inputCls} style={inputStyle} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-sm font-bold">Avatar</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {AVATARS.map((a) => (
            <label key={a} className="flex min-h-[48px] cursor-pointer items-center gap-2 rounded-xl px-2.5 py-1.5 text-sm font-bold has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus)]" style={{ border: `2px solid ${f.avatar === a ? 'var(--go)' : 'var(--line)'}`, background: f.avatar === a ? 'var(--go-soft)' : 'transparent', color: f.avatar === a ? 'var(--go-ink)' : 'var(--ink)' }}>
              <input type="radio" name="avatar" className="sr-only" checked={f.avatar === a} onChange={() => setF({ ...f, avatar: a })} />
              <KidAvatar avatar={a} size={28} />{AVATAR_LABELS[a]}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Age range (optional)" hint="A range, not a birthday. It helps a teacher pick the right class.">
        <select className={inputCls} style={inputStyle} value={f.ageBand} onChange={(e) => setF({ ...f, ageBand: e.target.value })}>
          <option value="">Prefer not to say</option>
          {AGE_BANDS.map((b) => <option key={b} value={b}>{ageBandLabel(b)}</option>)}
        </select>
      </Field>
      {err && <ErrorNote offline={err.offline}>{err.text}</ErrorNote>}
      <div className="flex flex-wrap gap-2">
        <Btn type="submit" tone="go" disabled={busy}>{busy ? 'Saving…' : initial ? 'Save changes' : 'Add child'}</Btn>
        {onCancel && <Btn onClick={onCancel} disabled={busy}>Cancel</Btn>}
      </div>
    </form>
  )
}

/* --------------------------------------------------------------- kid list */

export function KidList({ kids, onOpen, onAdd }) {
  if (!kids.length) {
    return (
      <Panel className="text-center" data-testid="kids-empty">
        <img src="/art/anbessa-happy.png" width={96} height={96} alt="" aria-hidden="true" className="mx-auto" />
        <h2 className="mt-3 text-lg font-black">No children yet</h2>
        <p className="mx-auto mt-1 max-w-sm text-sm" style={muted}>Add your first child to see their progress and classes here. You only need a first name or nickname.</p>
        <Btn tone="go" className="mt-4" onClick={onAdd}><Plus className="h-4 w-4" aria-hidden="true" /> Add a child</Btn>
      </Panel>
    )
  }
  return (
    <div>
      <ul className="grid gap-3" data-testid="kid-list">
        {kids.map((k) => (
          <li key={k.id}>
            <button type="button" onClick={() => onOpen(k.id)} className="flex w-full items-center gap-3 rounded-3xl p-4 text-left" style={cardStyle}>
              <KidPicture kid={k} size={52} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-lg font-black">{k.name}</span>
                <span className="block text-sm" style={muted}>{ageBandLabel(k.ageBand)} · {k.classCount === 1 ? '1 class' : `${k.classCount || 0} classes`}</span>
              </span>
              <span className="text-sm font-bold underline">View</span>
            </button>
          </li>
        ))}
      </ul>
      {kids.length < MAX_KIDS && <Btn className="mt-4" onClick={onAdd}><Plus className="h-4 w-4" aria-hidden="true" /> Add another child</Btn>}
    </div>
  )
}

/* ------------------------------------------------------------ kid details */

function CopyCode({ code }) {
  const [done, setDone] = useState(false)
  return (
    <Btn onClick={async () => { try { await navigator.clipboard.writeText(code) } catch { /* old browser: the code is on screen */ } setDone(true); setTimeout(() => setDone(false), 1500) }}>
      {done ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}{done ? 'Copied' : 'Copy code'}
    </Btn>
  )
}

function Stat({ label, value }) {
  return (
    <div className="rounded-2xl p-3" style={{ background: 'var(--paper)', border: '1px solid var(--line)' }}>
      <dt className="text-xs font-bold" style={muted}>{label}</dt>
      <dd className="mt-0.5 text-lg font-black tabular-nums">{value}</dd>
    </div>
  )
}

function ClassCard({ kid, cls, hosts, freshCode, onChanged, onCode }) {
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState(null)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const run = async (what, fn) => {
    setBusy(what); setErr(null)
    try { await fn() } catch (x) { setErr({ text: humanError(x, 'That did not work. Try again.'), offline: api.isOffline(x) }) } finally { setBusy('') }
  }
  const s = cls.next?.session
  // Older servers send no seat state: treat that as approved.
  const waiting = cls.seat === 'pending'
  const declined = cls.seat === 'declined'
  const joinUrl = waiting || declined ? '' : safeHttpsUrl(cls.next?.meeting?.joinUrl, hosts)
  const hw = cls.homework || {}
  // Older servers send no total: done + still due + missing is the same number.
  const hwTotal = hw.total ?? (hw.done || 0) + (hw.due || 0) + (hw.missing || 0)
  const w = cls.week || {}
  return (
    <Panel data-testid="class-card">
      <h3 className="text-lg font-black">{cls.name}</h3>
      {waiting && (
        <p className="mt-3 rounded-2xl p-3 text-sm font-bold" style={{ background: 'var(--paper)', border: '1px dashed var(--line)' }} data-testid="seat-pending" role="status">
          Waiting for the teacher to approve {kid.name}&apos;s seat. The class link and the code to connect {kid.name}&apos;s app appear here after the teacher approves.
        </p>
      )}
      {declined && (
        <p className="mt-3 rounded-2xl p-3 text-sm font-bold" style={{ border: '2px solid var(--danger)' }} data-testid="seat-declined" role="status">
          The teacher did not approve {kid.name}&apos;s seat in this class. You can ask again with the class code below, or leave the class.
        </p>
      )}

      <div className="mt-3 rounded-2xl p-3" style={{ background: 'var(--paper)', border: '1px solid var(--line)' }}>
        <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wider" style={muted}><CalendarDays className="h-4 w-4" aria-hidden="true" /> Next class</p>
        {s ? (
          <>
            <p className="mt-1"><DualDate stamp={localStamp(s.startsAt)} /></p>
            <p className="text-sm font-bold tabular-nums">{clockLabel(s.startsAt)} - {clockLabel(s.endsAt)} <span className="font-semibold" style={muted}>(your local time)</span></p>
            {s.title && <p className="text-sm" style={muted}>{s.title}</p>}
            {joinUrl ? (
              <a href={joinUrl} target="_blank" rel="noopener noreferrer" data-testid="class-link" className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-black" style={{ background: 'var(--go-deep)', color: '#fff' }}>
                <Video className="h-4 w-4" aria-hidden="true" /> Open the class link{cls.next.meeting.label ? ` (${cls.next.meeting.label})` : ''}
              </a>
            ) : (
              <p className="mt-2 text-sm" style={muted}>{waiting ? 'The class link appears after the teacher approves this seat.' : declined ? 'The class link is not shown because the teacher did not approve this seat.' : 'The teacher has not added the class link yet.'}</p>
            )}
            {joinUrl && <p className="mt-2 text-xs" style={muted}>In the app, {kid.name} sees a Join button {cls.next.meeting.joinOpensAt ? `from ${clockLabel(cls.next.meeting.joinOpensAt)}` : 'shortly before class'}. A grown-up check opens it.</p>}
          </>
        ) : (
          <p className="mt-1 text-sm" style={muted}>No class is scheduled yet. The teacher sets the schedule.</p>
        )}
      </div>

      <h4 className="mt-4 text-sm font-black">This week in class</h4>
      {w.from && <p className="text-xs" style={muted}><DualDate stamp={w.from} /> to <DualDate stamp={w.to} /></p>}
      <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Minutes practiced" value={w.minutes ?? 0} />
        <Stat label={`Days at ${w.goalMin || cls.goalMin || 15} min goal`} value={w.daysMetGoal ?? 0} />
        <Stat label="Accuracy" value={w.accuracy == null ? 'No answers yet' : `${w.accuracy}%`} />
        <Stat label="Homework done" value={hwTotal ? `${hw.done ?? 0} of ${hwTotal}` : 'None set yet'} />
      </dl>
      {hw.missing > 0 && <p className="mt-2 text-sm" style={muted} data-testid="homework-missing">{hw.missing === 1 ? '1 homework assignment is past its due date.' : `${hw.missing} homework assignments are past their due date.`}</p>}
      {!w.minutes && <p className="mt-2 text-sm" style={muted}>No practice has synced this week. Practice shows here after {kid.name}&apos;s device is connected and online.</p>}

      {!waiting && !declined && (
      <div className="mt-4 rounded-2xl p-3" style={{ border: '1px dashed var(--line)' }} data-testid="device-box">
        <p className="flex items-center gap-2 text-sm font-black"><Smartphone className="h-4 w-4" aria-hidden="true" /> {cls.deviceLinked ? `${kid.name}'s app is connected` : `Connect ${kid.name}'s app`}</p>
        {freshCode ? (
          <div className="mt-2" role="status">
            <p className="text-sm" style={muted}>One-time code. It works once, for 7 days. We only show it now.</p>
            <p className="mt-1 text-2xl font-black tracking-[0.2em]" data-testid="link-code">{formatLinkCode(freshCode)}</p>
            <div className="mt-2"><CopyCode code={formatLinkCode(freshCode)} /></div>
            <p className="mt-2 text-sm" style={muted}>In the eGeez app: Backpack, then Grown-Ups, then Practice report, then type this code.</p>
            <p className="mt-1 text-sm" style={muted}>If the app already shares with a class from the teacher&apos;s class code, type this code anyway. It moves the profile to this seat; you do not need to stop sharing first.</p>
          </div>
        ) : (
          <>
            <p className="mt-1 text-sm" style={muted}>
              {cls.deviceLinked ? 'Practice from the app shows up here. Changed phones or tablets? Make a new code.'
                : cls.linkCodePending ? 'A code was made but has not been used yet. Lost it? Make a new one; the old one stops working.'
                  : 'Make a one-time code and type it into the eGeez app on your child\'s device.'}
            </p>
            <Btn className="mt-2" disabled={busy === 'code'} onClick={() => run('code', async () => { const r = await api.newLinkCode(kid.id, cls.code); onCode(cls.code, r.linkCode) })}>
              <KeyRound className="h-4 w-4" aria-hidden="true" /> {busy === 'code' ? 'Making a code…' : 'Make a new code'}
            </Btn>
          </>
        )}
      </div>
      )}

      {err && <div className="mt-3"><ErrorNote offline={err.offline}>{err.text}</ErrorNote></div>}

      <div className="mt-4">
        {confirmLeave ? (
          <div className="rounded-2xl p-3" style={{ border: '2px solid var(--danger)' }}>
            <p className="text-sm font-bold">Take {kid.name} out of {cls.name}? Their class practice record is removed. Lesson progress in the app stays.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Btn tone="danger" disabled={busy === 'leave'} onClick={() => run('leave', async () => { await api.leaveClass(kid.id, cls.code); onChanged() })}>{busy === 'leave' ? 'Leaving…' : 'Yes, leave class'}</Btn>
              <Btn onClick={() => setConfirmLeave(false)}>Keep the class</Btn>
            </div>
          </div>
        ) : (
          <button type="button" className="min-h-[44px] text-sm font-bold underline" style={muted} onClick={() => setConfirmLeave(true)}>Leave this class</button>
        )}
      </div>
    </Panel>
  )
}

function JoinClassForm({ kid, onJoined }) {
  const [code, setCode] = useState('')
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    const c = code.toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (c.length < 4) { setErr({ text: 'Type the class code from the teacher.' }); return }
    setBusy(true); setErr(null)
    try { const r = await api.enrolKid(kid.id, c); setCode(''); onJoined(r.class?.code || c, r.linkCode) } catch (x) {
      setErr({ text: humanError(x, 'Could not join that class. Try again.'), offline: api.isOffline(x) })
    } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="grid gap-3 sm:flex sm:items-end" data-testid="join-class">
      <div className="flex-1"><Field label="Class code from the teacher"><input maxLength={12} autoCapitalize="characters" autoComplete="off" spellCheck={false} className={`${inputCls} font-black tracking-widest`} style={inputStyle} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} /></Field></div>
      <Btn type="submit" tone="go" disabled={busy}>{busy ? 'Joining…' : 'Join class'}</Btn>
      {err && <div className="sm:basis-full"><ErrorNote offline={err.offline}>{err.text}</ErrorNote></div>}
    </form>
  )
}

export function KidDetails({ kidId, onBack, onRemoved, onSignedOut }) {
  const [state, setState] = useState({ phase: 'loading' })
  const [editing, setEditing] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [removeErr, setRemoveErr] = useState(null)
  const [removing, setRemoving] = useState(false)
  const [codes, setCodes] = useState({}) // classCode -> one-time code just issued
  const [hosts, setHosts] = useState([]) // hosts a class link may point at
  const [photoVersion, setPhotoVersion] = useState(0) // bumps after a photo change so the picture reloads
  useEffect(() => { let on = true; api.meetingHosts().then((h) => { if (on) setHosts(h) }); return () => { on = false } }, [])
  const alive = useRef(true)
  const load = useCallback(async (quiet) => {
    if (!quiet) setState({ phase: 'loading' })
    try {
      const data = await api.getKid(kidId)
      if (alive.current) setState({ phase: 'ready', data })
    } catch (x) {
      if (!alive.current) return
      if (api.isSignedOut(x)) { onSignedOut(); return }
      setState({ phase: 'error', offline: api.isOffline(x), notFound: x?.status === 404, text: humanError(x, 'Could not load this profile.') })
    }
  }, [kidId, onSignedOut])
  useEffect(() => { alive.current = true; load(false); return () => { alive.current = false } }, [load])

  const back = <button type="button" onClick={onBack} className="inline-flex min-h-[44px] items-center gap-1 text-sm font-bold underline"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> All children</button>
  if (state.phase === 'loading') return <div>{back}<Loading>Loading this profile…</Loading></div>
  if (state.phase === 'error') {
    return <div>{back}<div className="mt-3"><ErrorNote offline={state.offline} onRetry={state.notFound ? undefined : () => load(false)}>{state.notFound ? 'This child profile is no longer here.' : state.text}</ErrorNote></div></div>
  }
  const { kid, classes, progress } = state.data
  return (
    <div className="grid gap-4" data-testid="kid-details">
      {back}
      <Panel>
        {editing ? (
          <>
            <h2 className="mb-3 text-xl font-black">Edit profile</h2>
            <KidForm initial={kid} onCancel={() => setEditing(false)} onSave={async (v) => { await api.updateKid(kid.id, v); setEditing(false); await load(true) }} />
          </>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <KidPicture kid={kid} size={64} version={photoVersion} />
              <div className="min-w-0">
                <h2 className="truncate text-2xl font-black">{kid.name}</h2>
                <p className="text-sm" style={muted}>{ageBandLabel(kid.ageBand)} · {AVATAR_LABELS[kid.avatar] || 'No avatar chosen'}</p>
              </div>
            </div>
            {kid.photo && <KidPhotoPanel kid={kid} onChanged={() => { setPhotoVersion((v) => v + 1); return load(true) }} />}
            <div className="mt-4 flex flex-wrap gap-2">
              <Btn onClick={() => setEditing(true)}><Pencil className="h-4 w-4" aria-hidden="true" /> Edit profile</Btn>
              <Btn tone="danger" onClick={() => { setRemoveErr(null); setConfirmRemove(true) }}><Trash2 className="h-4 w-4" aria-hidden="true" /> Remove profile</Btn>
            </div>
            {confirmRemove && (
              <div className="mt-3 rounded-2xl p-3" style={{ border: '2px solid var(--danger)' }} data-testid="remove-confirm">
                <p className="text-sm font-bold">Remove {kid.name}&apos;s profile from your account? Their class seats{kid.photo?.hasPhoto ? ', their photo' : ''} and the progress saved here are deleted. This cannot be undone. Lessons on their own device are not touched.</p>
                {removeErr && <div className="mt-2"><ErrorNote offline={removeErr.offline}>{removeErr.text}</ErrorNote></div>}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Btn tone="danger" disabled={removing} onClick={async () => { setRemoving(true); try { await api.removeKid(kid.id); onRemoved() } catch (x) { setRemoveErr({ text: humanError(x, 'Could not remove the profile. Try again.'), offline: api.isOffline(x) }); setRemoving(false) } }}>{removing ? 'Removing…' : `Yes, remove ${kid.name}`}</Btn>
                  <Btn disabled={removing} onClick={() => setConfirmRemove(false)}>Keep profile</Btn>
                </div>
              </div>
            )}
          </>
        )}
      </Panel>

      <Panel data-testid="kid-progress">
        <h3 className="text-lg font-black">Learning progress</h3>
        {progress ? (
          <>
            <dl className="mt-2 grid grid-cols-3 gap-2">
              <Stat label="Letters learned" value={progress.letters ?? 0} />
              <Stat label="Day streak" value={progress.streak ?? 0} />
              <Stat label="Journey steps" value={`${progress.nodesDone ?? 0} of ${progress.nodesTotal ?? 0}`} />
            </dl>
            <p className="mt-2 text-xs" style={muted}>Last update: <DualDate stamp={progress.day} /></p>
          </>
        ) : (
          <p className="mt-1 text-sm" style={muted}>No progress has been shared yet. It appears here once {kid.name} is in a class and has practiced with their device connected.</p>
        )}
      </Panel>

      <h3 className="mt-2 text-lg font-black">Classes</h3>
      {classes.length === 0 && <Panel data-testid="classes-empty"><p className="text-sm" style={muted}>{kid.name} is not in a class yet. When a teacher gives you a class code, type it below.</p></Panel>}
      {classes.map((c) => (
        <ClassCard key={c.code} kid={kid} cls={c} hosts={hosts} freshCode={codes[c.code]} onChanged={() => load(true)} onCode={(code, linkCode) => setCodes((v) => ({ ...v, [code]: linkCode }))} />
      ))}
      <Panel>
        <h3 className="mb-3 text-base font-black">Join a class</h3>
        <JoinClassForm kid={kid} onJoined={async (code, linkCode) => { setCodes((v) => ({ ...v, [code]: linkCode })); await load(true) }} />
      </Panel>
    </div>
  )
}

/* -------------------------------------------------------------- dashboard */

export default function ParentDashboard({ onSignedOut }) {
  const [state, setState] = useState({ phase: 'loading' })
  const [view, setView] = useState({ name: 'list' }) // list | add | kid
  const alive = useRef(true)
  const load = useCallback(async () => {
    setState({ phase: 'loading' })
    try {
      const [me, kids] = await Promise.all([api.fetchMe(), api.listKids()])
      if (alive.current) setState({ phase: 'ready', me, kids })
    } catch (x) {
      if (!alive.current) return
      if (api.isSignedOut(x)) { onSignedOut(); return }
      setState({ phase: 'error', offline: api.isOffline(x), text: humanError(x, 'Could not load your children.') })
    }
  }, [onSignedOut])
  useEffect(() => { alive.current = true; load(); return () => { alive.current = false } }, [load])
  const signOut = () => { api.endSession(); onSignedOut() }
  const signOutBtn = <Btn onClick={signOut}><LogOut className="h-4 w-4" aria-hidden="true" /> Sign out</Btn>

  if (state.phase === 'loading') return <Loading>Loading your children…</Loading>
  if (state.phase === 'error') {
    return (
      <div className="grid gap-3" data-testid="dashboard-error">
        <ErrorNote offline={state.offline} onRetry={load}>{state.text}</ErrorNote>
        <div>{signOutBtn}</div>
      </div>
    )
  }
  return (
    <div className="grid gap-4" data-testid="parent-dashboard">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm" style={muted}>Signed in as <strong style={{ color: 'var(--ink)' }}>{state.me?.username || state.me?.name || 'parent'}</strong></p>
        {signOutBtn}
      </div>
      <VerifyEmailNotice me={state.me} onRefresh={load} />
      {view.name === 'list' && <KidList kids={state.kids} onOpen={(id) => setView({ name: 'kid', id })} onAdd={() => setView({ name: 'add' })} />}
      {view.name === 'add' && (
        <Panel>
          <h2 className="mb-3 text-xl font-black">Add a child</h2>
          <KidForm onCancel={() => setView({ name: 'list' })} onSave={async (v) => { const r = await api.createKid(v); await load(); setView(r?.child?.id ? { name: 'kid', id: r.child.id } : { name: 'list' }) }} />
        </Panel>
      )}
      {view.name === 'kid' && <KidDetails kidId={view.id} onBack={() => { setView({ name: 'list' }); load() }} onRemoved={() => { setView({ name: 'list' }); load() }} onSignedOut={onSignedOut} />}
      {view.name === 'list' && <AccountPanel onDeleted={onSignedOut} />}
    </div>
  )
}
