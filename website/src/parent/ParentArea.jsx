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
import { BookOpen, CalendarDays, ChevronRight, Flame, KeyRound, LogOut, Pencil, Plus, Smartphone, Video } from 'lucide-react'
import { AVATARS, AVATAR_LABELS, AGE_BANDS, ageBandLabel, MAX_KID_NAME, MAX_KIDS, validateKid, validateUsername, formatLinkCode, safeHttpsUrl } from './kidForm.js'
import { localStamp, clockLabel, weekdayLabel } from './ethioDate.js'
import * as api from './parentApi.js'
import { BackBtn, Btn, btnCls, Card as Panel, ConfirmBox, ChosenBadge, CopyBtn, DualDate, ErrorNote, Field, Loading, PasswordField, ShareLink, Tiles, ViewHeading, cardStyle, focusField, inputCls, inputStyle, insetStyle, linkBtnCls, muted, Mixed, useHeadingFocus, useToggleFocus, weekName } from '../ui.jsx'
import { setUrlParams, useUrlParam } from '../urlView.js'
import { familyChar } from '../familyIds.js'
import { homeworkUrl } from '../classLinks.js'
import { KidPhotoPanel, KidPicture } from './KidPhoto.jsx'
import { ForgotPassword, VerifyEmailNotice, AccountPanel } from './ParentAccount.jsx'

const OFFLINE_COPY = 'You are offline or the server cannot be reached. Check your connection and try again.'
const humanError = (err, fallback) => (api.isOffline(err) ? OFFLINE_COPY : err?.message || fallback)

/** The avatar the family picked: the app's own drawings (src/components/
    ProfileAvatar.jsx), saved as small pictures. Anything unknown is Anbessa. */
export function KidAvatar({ avatar, size = 48 }) {
  return <img src={`/art/avatars/${AVATARS.includes(avatar) ? avatar : AVATARS[0]}.webp`} width={size} height={size} alt="" aria-hidden="true" className="shrink-0 rounded-full" style={{ width: size, height: size }} />
}

/* ---------------------------------------------------------------- sign in */

/** Username-or-email + password. `methods` is where passkey / face sign-in
    will slot in later: each method ends in api.startSession(token). */
export function ParentSignIn({ onDone }) {
  // Sign-up is /parent?new=1, so it can be linked to and Back leaves it.
  const mode = useUrlParam('new') ? 'signup' : 'signin'
  const forgot = Boolean(useUrlParam('forgot'))
  const setForgot = (on) => setUrlParams({ forgot: on ? '1' : '' }, { replace: !on })
  const [f, setF] = useState({ name: '', email: '', username: '', login: '', password: '' })
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const [forgotBtn] = useToggleFocus(forgot)
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }))
  const submit = async (e) => {
    e.preventDefault()
    setErr(null)
    const form = e.currentTarget
    let username = ''
    if (mode === 'signup') {
      const u = validateUsername(f.username)
      if (u.error) { setErr({ text: u.error, field: 'username' }); focusField(form, 'username'); return }
      username = u.value
    }
    setBusy(true)
    try {
      if (mode === 'signup') await api.createParentAccount({ name: f.name.trim(), email: f.email.trim(), username, password: f.password })
      else await api.signInWithPassword(f.login, f.password)
      setUrlParams({ new: '' }, { replace: true })
      onDone()
    } catch (x) {
      const wrong = mode === 'signin' && x?.status === 401
      setErr({ text: humanError(x, 'Could not sign in. Try again.'), offline: api.isOffline(x), field: wrong ? 'login' : '' })
      if (wrong) focusField(form, 'password')
    } finally { setBusy(false) }
  }
  const signup = mode === 'signup'
  const heading = useHeadingFocus(signup)
  if (forgot) return <ForgotPassword email={f.login.includes('@') ? f.login : ''} onBack={() => setForgot(false)} />
  return (
    <Panel className="mx-auto max-w-md" data-testid="parent-signin">
      <h2 ref={heading} tabIndex={-1} className="view-heading text-xl font-black">{signup ? 'Create a parent account' : 'Sign in'}</h2>
      <p className="mt-1 text-sm" style={muted}>
        {signup ? 'For parents and guardians. You add your children after this step; children do not make accounts.' : 'For parents and guardians. Use your username or your email.'}
      </p>
      <form onSubmit={submit} className="mt-4 grid gap-3" noValidate={false}>
        {signup ? (
          <>
            <Field label="Your name"><input required maxLength={80} autoComplete="name" className={inputCls} style={inputStyle} value={f.name} onChange={set('name')} /></Field>
            <Field label="Email" hint="We send a confirmation link to this address, and a reset link if you forget your password. Your child never needs an email."><input required type="email" autoComplete="email" className={inputCls} style={inputStyle} value={f.email} onChange={set('email')} /></Field>
            <Field label="Username (optional)" hint="3 to 24 letters, numbers or underscores. You can sign in with it instead of your email." errId={err?.field === 'username' && 'signin-err'}><input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={24} className={inputCls} style={inputStyle} value={f.username} onChange={set('username')} /></Field>
          </>
        ) : (
          /* "username webauthn" lets a browser offer a saved passkey here
             once passkey sign-in exists; today it is a plain username field. */
          <Field label="Username or email" errId={err?.field === 'login' && 'signin-err'}><input name="login" required autoComplete="username webauthn" autoCapitalize="none" spellCheck={false} maxLength={200} className={inputCls} style={inputStyle} value={f.login} onChange={set('login')} /></Field>
        )}
        <PasswordField label={signup ? 'Password (8 or more characters)' : 'Password'} errId={err?.field === 'login' && 'signin-err'} name="password" required minLength={signup ? 8 : undefined} maxLength={200} autoComplete={signup ? 'new-password' : 'current-password'} value={f.password} onChange={set('password')} />
        {err && <ErrorNote id="signin-err" offline={err.offline}>{err.text}</ErrorNote>}
        <Btn type="submit" tone="go" disabled={busy}>{busy ? 'One moment…' : signup ? 'Create account' : 'Sign in'}</Btn>
      </form>
      <button type="button" className={`mt-3 ${linkBtnCls}`} onClick={() => { setErr(null); setF({ ...f, password: '' }); setUrlParams({ new: signup ? '' : '1' }) }}>
        {signup ? 'I already have an account' : 'New here? Create a parent account'}
      </button>
      {!signup && (
        <button ref={forgotBtn} type="button" className={`!flex ${linkBtnCls}`} onClick={() => { setErr(null); setForgot(true) }}>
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
    if (v.error) { setErr({ text: v.error, field: 'name' }); focusField(e.currentTarget, 'name'); return }
    setErr(null); setBusy(true)
    try { await onSave(v.value) } catch (x) {
      setErr({ text: humanError(x, 'Could not save. Try again.'), offline: api.isOffline(x) })
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} className="grid gap-4" data-testid="kid-form" aria-label={initial ? 'Edit child profile' : 'Add a child'}>
      <Field label="First name or nickname" hint={`This is the name a teacher sees. No last name needed. Up to ${MAX_KID_NAME} characters; the class list shows the first 16.`} errId={err?.field === 'name' && 'kid-err'}>
        <input name="name" required maxLength={MAX_KID_NAME} autoComplete="off" className={inputCls} style={inputStyle} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-sm font-bold">Avatar</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {AVATARS.map((a) => (
            <label key={a} className={`choice ${f.avatar === a ? 'is-on' : ''} flex min-h-[56px] cursor-pointer items-center gap-2 px-2.5 py-1.5 text-sm has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus)]`}>
              <input type="radio" name="avatar" className="sr-only" checked={f.avatar === a} onChange={() => setF({ ...f, avatar: a })} />
              <KidAvatar avatar={a} size={40} /><span className="min-w-0 break-words">{AVATAR_LABELS[a]}</span>{f.avatar === a && <ChosenBadge />}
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
      {err && <ErrorNote id="kid-err" offline={err.offline}>{err.text}</ErrorNote>}
      <div className="flex flex-wrap gap-2">
        <Btn type="submit" tone="go" disabled={busy}>{busy ? 'Saving…' : initial ? 'Save changes' : 'Add child'}</Btn>
        {onCancel && <Btn onClick={onCancel} disabled={busy}>Cancel</Btn>}
      </div>
    </form>
  )
}

/* --------------------------------------------------------------- kid list */

/** When this child meets next, on the list, so a parent need not open the
    child to find out. It is an extra: if it cannot load, the row is as before. */
function NextClassLine({ kid }) {
  const [next, setNext] = useState(null)
  const [todo, setTodo] = useState([])
  useEffect(() => {
    if (!kid.classCount) return undefined
    let alive = true
    api.getKid(kid.id).then((d) => {
      const times = (d.classes || []).filter((c) => c.seat !== 'declined').map((c) => c.next?.session?.startsAt).filter(Boolean).sort()
      // Not yet due, soonest first; then past due, most recent first.
      const today = localStamp(new Date().toISOString())
      const all = (d.classes || []).flatMap((c) => c.homework?.todo || []).sort((a, b) => a.due.localeCompare(b.due))
      const due = [...all.filter((h) => h.due >= today), ...all.filter((h) => h.due < today).reverse()]
      if (alive) { setNext(times[0] || null); setTodo(due) }
    }).catch(() => { /* the child's page shows load errors */ })
    return () => { alive = false }
  }, [kid.id, kid.classCount])
  return <>{next && <span className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm"><CalendarDays className="h-4 w-4" aria-hidden="true" /><span className="font-bold">Next class:</span> <span>{weekdayLabel(localStamp(next))}, <DualDate stamp={localStamp(next)} /></span> <span><b>{clockLabel(next)}</b> your time</span></span>}
    {todo[0] && <span className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm"><BookOpen className="h-4 w-4" aria-hidden="true" /><span className="font-bold">Homework:</span> <span><Mixed>{todo[0].title}</Mixed>, {todo[0].due < localStamp(new Date().toISOString()) ? 'was due' : 'due'} <DualDate stamp={todo[0].due} /></span>{todo.length > 1 && <span>and {todo.length - 1} more</span>}</span>}</>
}

export function KidList({ kids, onOpen, onAdd }) {
  if (!kids.length) {
    return (
      <Panel className="text-center" data-testid="kids-empty">
        <img src="/art/anbessa-happy.webp" width={96} height={96} alt="" aria-hidden="true" className="mx-auto" />
        <h2 className="mt-3 text-lg font-black">No children yet</h2>
        <p className="mx-auto mt-1 max-w-sm text-sm" style={muted}>Add your first child to see their progress and classes here. You only need a first name or nickname.</p>
        <Btn tone="go" className="mt-4" onClick={onAdd}><Plus className="h-4 w-4" aria-hidden="true" /> Add a child</Btn>
      </Panel>
    )
  }
  return (
    <div>
      <ul className="grid grid-cols-1 gap-3 [&>*]:min-w-0" data-testid="kid-list">
        {kids.map((k) => (
          <li key={k.id}>
            <button type="button" onClick={() => onOpen(k.id)} className="flex w-full min-w-0 items-center gap-3 rounded-3xl p-4 text-left [overflow-wrap:anywhere] hover:brightness-105 sm:p-5" style={cardStyle}>
              <KidPicture kid={k} size={52} />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-lg font-black">{k.name}</span>
                <span className="block text-sm" style={muted}>{ageBandLabel(k.ageBand)} · {k.classCount === 1 ? '1 class' : `${k.classCount || 0} classes`}</span>
                <NextClassLine kid={k} />
              </span>
              <span className="text-sm font-bold underline max-sm:sr-only">View</span><ChevronRight className="h-5 w-5 shrink-0 sm:-ml-2" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {kids.length < MAX_KIDS && <Btn className="mt-4" onClick={onAdd}><Plus className="h-4 w-4" aria-hidden="true" /> Add another child</Btn>}
    </div>
  )
}

/* ------------------------------------------------------------ kid details */

/** What the child has earned, with a picture: the proud part of the page. */
function Reward({ label, value, art }) {
  return (
    <div className="relative flex min-h-[72px] flex-col justify-center rounded-2xl p-3 pl-[4.6rem]" style={insetStyle}>
      <dt className="note font-bold" style={muted}>{label}</dt>
      <dd className="text-2xl font-black tabular-nums">{value}<span aria-hidden="true" className="absolute left-3 top-1/2 flex w-[46px] -translate-y-1/2 justify-center">{art}</span></dd>
    </div>
  )
}

/** One quiet line of the week. */
const Line = ({ label, value }) => (
  <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b py-1.5 last:border-0" style={{ borderColor: 'var(--line)' }}><dt style={muted}>{label}</dt><dd className="font-black tabular-nums">{value}</dd></div>
)

function ClassCard({ kid, cls, hosts, freshCode, onChanged, onCode }) {
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState(null)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const run = async (what, fn) => {
    setBusy(what); setErr(null)
    try { await fn() } catch (x) { setErr({ text: humanError(x, 'That did not work. Try again.'), offline: api.isOffline(x) }) } finally { setBusy('') }
  }
  // Making a code swaps the button for the code: carry the reader to it.
  const codeBox = useRef(null)
  const hadCode = useRef(freshCode)
  useEffect(() => { if (freshCode && !hadCode.current) codeBox.current?.focus(); hadCode.current = freshCode }, [freshCode])
  const s = cls.next?.session
  // Older servers send no seat state: treat that as approved.
  const waiting = cls.seat === 'pending'
  const declined = cls.seat === 'declined'
  const joinUrl = waiting || declined ? '' : safeHttpsUrl(cls.next?.meeting?.joinUrl, hosts)
  // Green only when it is time to join; six days early it opens an empty room.
  const opens = Date.parse(cls.next?.meeting?.joinOpensAt || '') || Date.parse(s?.startsAt || '') - 15 * 60000
  const joinSoon = Date.now() >= opens
  const hw = cls.homework || {}
  // Older servers send no total: done + still due + missing is the same number.
  const hwTotal = hw.total ?? (hw.done || 0) + (hw.due || 0) + (hw.missing || 0)
  const w = cls.week || {}
  // Homework only reaches the teacher from a connected app, so until then
  // this box comes first.
  const deviceBox = !waiting && !declined && (
      <div className="mt-4 rounded-2xl p-3" style={cls.deviceLinked ? { border: '1px dashed var(--field-line)' } : { border: '2px solid var(--go)', background: 'var(--go-soft)' }} data-testid="device-box">
        <p className="flex items-center gap-2 text-sm font-black"><Smartphone className="h-4 w-4" aria-hidden="true" /> {cls.deviceLinked ? `${kid.name}'s app is connected` : `Next step: connect ${kid.name}'s app`}</p>
        {freshCode ? (
          <div ref={codeBox} tabIndex={-1} className="view-heading mt-2" role="status">
            <p className="text-sm" style={muted}>One-time code. It works once, for 7 days. We only show it now.</p>
            <p className="mt-1 text-2xl font-black tracking-[0.2em]" data-testid="link-code">{formatLinkCode(freshCode)}</p>
            <div className="mt-2"><CopyBtn text={formatLinkCode(freshCode)} label="Copy code" /></div>
            <p className="mt-2 text-sm" style={muted}>In the eGeez app: Backpack, then Parents, then Practice report, then type this code.</p>
            <p className="mt-1 text-sm" style={muted}>If the app already shares with a class from the teacher&apos;s class code, type this code anyway. It moves the profile to this seat; you do not need to stop sharing first.</p>
          </div>
        ) : (
          <>
            <p className="mt-1 text-sm" style={muted}>
              {cls.deviceLinked ? 'Practice from the app shows up here. Changed phones or tablets? Make a new code.'
                : cls.linkCodePending ? <><b style={{ color: 'var(--ink)' }}>You have a code that has not been used yet.</b> In the eGeez app, open Backpack, then Parents, then Practice report, and type it. Lost it? Make a new one; the old one stops working.</>
                  : 'Make a one-time code and type it into the eGeez app on your child\'s device.'}
            </p>
            <Btn tone={cls.deviceLinked || cls.linkCodePending ? 'plain' : 'go'} className="mt-2" disabled={busy === 'code'} onClick={() => run('code', async () => { const r = await api.newLinkCode(kid.id, cls.code); onCode(cls.code, r.linkCode) })}>
              <KeyRound className="h-4 w-4" aria-hidden="true" /> {busy === 'code' ? 'Making a code…' : cls.deviceLinked || cls.linkCodePending ? 'Make a new code' : 'Make a code'}
            </Btn>
          </>
        )}
      </div>
  )
  return (
    <Panel data-testid="class-card">
      <h3 id={`class-${cls.code}`} tabIndex={-1} className="view-heading text-lg font-black">{cls.name}</h3>
      {waiting && (
        <p className="mt-3 rounded-2xl p-3 text-sm font-bold" style={{ background: 'var(--paper)', border: '1px dashed var(--line)' }} data-testid="seat-pending" role="status">
          Waiting for the teacher to approve {kid.name}&apos;s seat. The class link and the code to connect {kid.name}&apos;s app appear here after the teacher approves.
        </p>
      )}
      {declined && (
        <p className="mt-3 rounded-2xl p-3 text-sm font-bold" style={{ border: '2px solid var(--danger)' }} data-testid="seat-declined" role="status">
          The teacher did not approve {kid.name}&apos;s seat in this class. To ask again, tap Join another class and type the class code, or leave the class.
        </p>
      )}

      <div className="mt-3 rounded-2xl p-3" style={{ background: 'var(--paper)', border: '1px solid var(--line)' }}>
        <h4 className="flex items-center gap-2 note font-black uppercase tracking-wider" style={muted}><CalendarDays className="h-4 w-4" aria-hidden="true" /> Next class</h4>
        {s ? (
          <>
            <p className="mt-1">{weekdayLabel(localStamp(s.startsAt))}, <DualDate stamp={localStamp(s.startsAt)} /></p>
            <p className="text-sm font-bold tabular-nums">{clockLabel(s.startsAt)} to {clockLabel(s.endsAt)} <span className="font-semibold" style={muted}>your time</span></p>
            {s.title && <p className="text-sm" style={muted}>{s.title}</p>}
            {joinUrl ? (
              <a href={joinUrl} target="_blank" rel="noopener noreferrer" data-testid="class-link" className={btnCls(joinSoon ? 'go' : 'plain', 'sm', 'mt-3 px-3')}>
                <Video className="h-4 w-4" aria-hidden="true" /> {cls.next.meeting.label ? `Open ${cls.next.meeting.label}` : 'Open the class link'}
              </a>
            ) : (
              <p className="mt-2 text-sm" style={muted}>{waiting ? 'The class link appears after the teacher approves this seat.' : declined ? 'The class link is not shown because the teacher did not approve this seat.' : 'The teacher has not added the class link yet.'}</p>
            )}
            {joinUrl && <p className="mt-2 note" style={muted}>In the app, {kid.name} sees a Join button {cls.next.meeting.joinOpensAt ? `from ${clockLabel(cls.next.meeting.joinOpensAt)}` : 'shortly before class'}. A grown-up check opens it.</p>}
          </>
        ) : (
          <p className="mt-1 text-sm" style={muted}>No class is scheduled yet. The teacher sets the schedule.</p>
        )}
      </div>

      {!cls.deviceLinked && deviceBox}

      {hw.todo?.length > 0 && (
        <div className="mt-3 rounded-2xl p-3" style={insetStyle} data-testid="homework-todo">
          <h4 className="flex items-center gap-2 note font-black uppercase tracking-wider" style={muted}><BookOpen className="h-4 w-4" aria-hidden="true" /> Homework to do</h4>
          {!cls.deviceLinked && <p className="mt-1 text-sm font-bold">{`Connect ${kid.name}'s app first, then open the homework on that same device. Without it, the teacher does not get the result.`}</p>}
          <ul className="mt-1 grid gap-1">
            {hw.todo.map((h) => <li key={h.seed} className="grid gap-1.5 py-1"><span className="flex flex-wrap items-center gap-2"><b><Mixed>{h.familyIds.length ? weekName(h.title) : h.title}</Mixed></b> <Tiles letters={h.familyIds.map(familyChar)} /></span> <span className="text-sm">{h.due < localStamp(new Date().toISOString()) ? <b style={{ color: 'var(--danger)' }}>Past due:</b> : 'Due'} <DualDate stamp={h.due} /></span>
              <div className="flex flex-wrap gap-2"><a href={homeworkUrl({ code: cls.code, homework: h })} target="_blank" rel="noopener noreferrer" className={btnCls(cls.deviceLinked ? 'go' : 'plain', 'sm')}>Open homework</a>
              {cls.deviceLinked && <ShareLink url={homeworkUrl({ code: cls.code, homework: h })} text={`${h.title}: homework for ${kid.name}`} label="Copy homework link" />}</div></li>)}
          </ul>
          {cls.deviceLinked && <p className="mt-1 text-sm" style={muted}>{`Does ${kid.name} use another device? Send the link there.`}</p>}
        </div>
      )}

      <h4 className="mt-4 text-sm font-black">This week in class</h4>
      {w.from && <p className="note" style={muted}><DualDate stamp={w.from} /> to <DualDate stamp={w.to} /></p>}
      <dl className="mt-1 text-sm">
        <Line label="Minutes practiced" value={w.minutes ?? 0} />
        <Line label={`Days at ${w.goalMin || cls.goalMin || 15} min goal`} value={w.daysMetGoal ?? 0} />
        <Line label="Accuracy" value={w.accuracy == null ? 'No answers yet' : `${w.accuracy}%`} />
        <Line label="Homework done" value={hwTotal ? `${hw.done ?? 0} of ${hwTotal}` : 'None set yet'} />
      </dl>
      {hw.missing > 0 && <p className="mt-2 text-sm" style={muted} data-testid="homework-missing">{hw.missing === 1 ? '1 homework assignment is past its due date.' : `${hw.missing} homework assignments are past their due date.`}</p>}
      {!w.minutes && <p className="mt-2 text-sm" style={muted}>No practice has synced this week. Practice shows here after {kid.name}&apos;s device is connected and online.</p>}

      {cls.deviceLinked && deviceBox}

      {err && <div className="mt-3"><ErrorNote offline={err.offline}>{err.text}</ErrorNote></div>}

      <div className="mt-4">
        <button type="button" className={linkBtnCls} style={muted} onClick={() => setConfirmLeave(true)}>Leave this class</button>
        {confirmLeave && <ConfirmBox text={`Take ${kid.name} out of ${cls.name}? Their class practice record is removed. Lesson progress in the app stays.`} yes="Yes, leave class" no="Keep the class" busyText="Leaving…"
          onYes={async () => { try { await api.leaveClass(kid.id, cls.code) } catch (x) { throw new Error(humanError(x, 'That did not work. Try again.')) } await onChanged() }} onNo={() => setConfirmLeave(false)} />}
      </div>
    </Panel>
  )
}

function JoinClassForm({ kid, onJoined, onCancel }) {
  const [code, setCode] = useState(useUrlParam('join').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    const c = code.toUpperCase().replace(/[^A-Z0-9]/g, '')
    if (c.length < 4) { setErr({ text: 'Type the class code from the teacher.' }); focusField(e.currentTarget, 'code'); return }
    const form = e.currentTarget
    setBusy(true); setErr(null)
    try { const r = await api.enrolKid(kid.id, c); setCode(''); onJoined(r.class?.code || c, r.linkCode) } catch (x) {
      setErr({ text: humanError(x, 'Could not join that class. Try again.'), offline: api.isOffline(x) })
      focusField(form, 'code')
    } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="grid gap-3 sm:flex sm:items-end" data-testid="join-class">
      <div className="flex-1"><Field label="Class code from the teacher" errId={err && 'join-err'}><input name="code" maxLength={12} autoCapitalize="characters" autoComplete="off" spellCheck={false} className={`${inputCls} font-black tracking-widest`} style={inputStyle} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} /></Field></div>
      <Btn type="submit" tone="go" disabled={busy}>{busy ? 'Joining…' : 'Join class'}</Btn>
      {onCancel && <Btn onClick={onCancel} disabled={busy}>Cancel</Btn>}
      {err && <div className="sm:basis-full"><ErrorNote id="join-err" offline={err.offline}>{err.text}</ErrorNote></div>}
    </form>
  )
}

export function KidDetails({ kidId, onBack, onRemoved, onSignedOut }) {
  const [state, setState] = useState({ phase: 'loading' })
  // Editing and joining are Back steps: Back closes the form, not the child.
  const form = useUrlParam('form')
  const editing = form === 'edit'
  const setEditing = (on) => setUrlParams({ form: on ? 'edit' : '' }, { replace: !on })
  const invited = useUrlParam('join') // from the teacher's parent link
  const joining = form === 'join' || Boolean(invited)
  const setJoining = (on) => setUrlParams({ form: on ? 'join' : '', join: '' }, { replace: !on })
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [editBtn, editForm] = useToggleFocus(editing)
  const [joinBtn, joinForm] = useToggleFocus(joining)
  const [codes, setCodes] = useState({}) // classCode -> one-time code just issued
  const [hosts, setHosts] = useState([]) // hosts a class link may point at
  const [photoVersion, setPhotoVersion] = useState(0) // bumps after a photo change so the picture reloads
  useEffect(() => { let on = true; api.meetingHosts().then((h) => { if (on) setHosts(h) }); return () => { on = false } }, [])
  const alive = useRef(true)
  // `poll`: nobody asked, so a failure leaves the page as it is.
  const load = useCallback(async (quiet, poll) => {
    if (!quiet) setState({ phase: 'loading' })
    try {
      const data = await api.getKid(kidId)
      if (alive.current) setState({ phase: 'ready', data })
    } catch (x) {
      if (!alive.current) return
      if (api.isSignedOut(x)) { onSignedOut(); return }
      if (poll) return
      setState({ phase: 'error', offline: api.isOffline(x), notFound: x?.status === 404, text: humanError(x, 'Could not load this profile.') })
    }
  }, [kidId, onSignedOut])
  useEffect(() => { alive.current = true; load(false); return () => { alive.current = false } }, [load])
  // The teacher's approval, a new class link and the time to join show by
  // themselves: on coming back to the page, and once a minute while it is open.
  useEffect(() => {
    const fresh = () => { if (!document.hidden) load(true, true) }
    const iv = setInterval(fresh, 60000)
    document.addEventListener('visibilitychange', fresh)
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', fresh) }
  }, [load])
  // After joining, go to the new class card.
  const joined = useRef('')
  useEffect(() => {
    const el = joined.current && document.getElementById(`class-${joined.current}`)
    if (el) { joined.current = ''; el.focus() }
  }, [state])

  const back = <BackBtn onClick={onBack}>All children</BackBtn>
  if (state.phase === 'loading') return <div>{back}<Loading>Loading this profile…</Loading></div>
  if (state.phase === 'error') {
    return <div>{back}<div className="mt-3"><ErrorNote offline={state.offline} onRetry={state.notFound ? undefined : () => load(false)}>{state.notFound ? 'This child profile is no longer here.' : state.text}</ErrorNote></div></div>
  }
  const { kid, classes, progress } = state.data
  return (
    <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0" data-testid="kid-details">
      {back}
      <div className="flex items-center gap-3">
        <KidPicture kid={kid} size={64} version={photoVersion} />
        <div className="min-w-0">
          <ViewHeading className="break-words text-2xl font-black sm:text-3xl">{kid.name}</ViewHeading>
          <p className="text-sm" style={muted}>{ageBandLabel(kid.ageBand)} · {AVATAR_LABELS[kid.avatar] || 'No avatar chosen'}</p>
          {progress && <p className="mt-0.5 text-sm font-bold" data-testid="kid-glance">{progress.letters === 1 ? '1 letter' : `${progress.letters ?? 0} letters`} learned · {progress.streak ?? 0} day streak</p>}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[1.35fr_1fr] [&>*]:min-w-0">
      <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0">
      {classes.map((c) => (
        <ClassCard key={c.code} kid={kid} cls={c} hosts={hosts} freshCode={codes[c.code]} onChanged={() => load(true)} onCode={(code, linkCode) => setCodes((v) => ({ ...v, [code]: linkCode }))} />
      ))}
      {classes.length > 0 && !joining ? (
        <div><Btn ref={joinBtn} onClick={() => setJoining(true)}><Plus className="h-4 w-4" aria-hidden="true" /> Join another class</Btn></div>
      ) : (
        <Panel className={invited ? '-order-1' : ''}><div ref={joinForm}>
          <h3 className="mb-1 text-lg font-black">{classes.length ? 'Join another class' : 'Join a class'}</h3>
          <p className="mb-3 text-sm" style={muted} data-testid={classes.length ? undefined : 'classes-empty'}>{invited ? 'The code from your teacher is filled in. Tap Join class.' : classes.length ? 'Type the class code from the teacher.' : `${kid.name} is not in a class yet. When a teacher gives you a class code, type it here.`}</p>
          <JoinClassForm kid={kid} onCancel={classes.length ? () => setJoining(false) : undefined} onJoined={async (code, linkCode) => { setCodes((v) => ({ ...v, [code]: linkCode })); setJoining(false); joined.current = code; await load(true) }} />
        </div></Panel>
      )}
      </div>
      <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0">
      <Panel data-testid="kid-progress">
        <h3 className="text-lg font-black">Learning progress</h3>
        {progress ? (
          <>
            <dl className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(8.5rem,100%),1fr))] gap-2">
              <Reward label="Letters learned" value={progress.letters ?? 0} art={<span className="lt geez" style={{ width: 46, height: 46, fontSize: 24 }}>ፊ</span>} />
              <Reward label="Day streak" value={progress.streak ?? 0} art={<Flame className="h-9 w-9" style={{ color: 'var(--accent-text)' }} />} />
              <div className="col-span-full rounded-2xl p-3" style={insetStyle}>
                <dt className="note font-bold" style={muted}>Journey steps</dt>
                <dd className="mt-0.5 text-lg font-black tabular-nums">{progress.nodesDone ?? 0} of {progress.nodesTotal ?? 0}
                  <span aria-hidden="true" className="mt-1.5 block h-3 overflow-hidden rounded-full" style={{ background: 'var(--card)', border: '1px solid var(--field-line)' }}>
                    <span className="block h-full rounded-full" style={{ width: `${progress.nodesTotal ? Math.min(100, Math.round((100 * (progress.nodesDone || 0)) / progress.nodesTotal)) : 0}%`, background: 'var(--accent)' }} />
                  </span>
                </dd>
              </div>
            </dl>
            <p className="mt-2 note" style={muted}>Last update: <DualDate stamp={progress.day} /></p>
          </>
        ) : (
          <p className="mt-1 text-sm" style={muted}>No progress has been shared yet. It appears here once {kid.name} is in a class and has practiced with their device connected.</p>
        )}
      </Panel>

      <Panel>
        <h3 className="text-lg font-black">Profile</h3>
        {editing ? (
          <div ref={editForm} className="mt-3">
            <KidForm initial={kid} onCancel={() => setEditing(false)} onSave={async (v) => { await api.updateKid(kid.id, v); setEditing(false); await load(true) }} />
          </div>
        ) : (
          <>
            {kid.photo && <KidPhotoPanel kid={kid} onChanged={() => { setPhotoVersion((v) => v + 1); return load(true) }} />}
            <div className="mt-3 flex flex-wrap gap-2">
              <Btn ref={editBtn} onClick={() => setEditing(true)}><Pencil className="h-4 w-4" aria-hidden="true" /> Edit profile</Btn>
              <button type="button" className={linkBtnCls} style={muted} onClick={() => setConfirmRemove(true)}>Remove profile</button>
            </div>
            {confirmRemove && (
              <div className="mt-3">
                <ConfirmBox data-testid="remove-confirm" text={`Remove ${kid.name}'s profile from your account? Their class seats${kid.photo?.hasPhoto ? ', their photo' : ''} and the progress saved here are deleted. This cannot be undone. Lessons on their own device are not touched.`}
                  yes={`Yes, remove ${kid.name}`} no="Keep profile" onNo={() => setConfirmRemove(false)}
                  onYes={async () => { try { await api.removeKid(kid.id) } catch (x) { throw new Error(humanError(x, 'Could not remove the profile. Try again.')) } onRemoved() }} />
              </div>
            )}
          </>
        )}
      </Panel>
      </div>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------- dashboard */

export default function ParentDashboard({ onSignedOut }) {
  const [state, setState] = useState({ phase: 'loading' })
  // The open screen is in the address, so Back and refresh work.
  const child = useUrlParam('child')
  const invited = useUrlParam('join') // from the teacher's parent link
  const adding = useUrlParam('view') === 'add'
  const view = child ? { name: 'kid', id: child } : { name: adding ? 'add' : 'list' }
  const setView = (v, opts) => setUrlParams({ child: v.name === 'kid' ? v.id : '', view: v.name === 'add' ? 'add' : '', form: '' }, opts)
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
  const signOut = () => { setView({ name: 'list' }, { replace: true }); api.endSession(); onSignedOut() }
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
    <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0" data-testid="parent-dashboard">
      {view.name === 'list' && <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm" style={muted}>Signed in as <strong style={{ color: 'var(--ink)' }}>{state.me?.username || state.me?.name || 'parent'}</strong></p>
        {signOutBtn}
      </div>}
      <VerifyEmailNotice me={state.me} onRefresh={load} />
      {invited && view.name !== 'kid' && <Panel><p className="font-bold" data-testid="class-invite">Your teacher&apos;s class code is ready.</p><p className="mt-1 text-sm" style={muted}>{view.name === 'add' || !state.kids.length ? 'Add your child, and the code is filled in for you on the next page.' : 'Open the child who joins the class. The code is filled in for you.'}</p></Panel>}
      {view.name === 'list' && <KidList kids={state.kids} onOpen={(id) => setView({ name: 'kid', id })} onAdd={() => setView({ name: 'add' })} />}
      {view.name === 'add' && (
        <Panel>
          <ViewHeading className="mb-3 text-xl font-black">Add a child</ViewHeading>
          <KidForm onCancel={() => setView({ name: 'list' })} onSave={async (v) => { const r = await api.createKid(v); await load(); setView(r?.child?.id ? { name: 'kid', id: r.child.id } : { name: 'list' }, { replace: true }) }} />
        </Panel>
      )}
      {view.name === 'kid' && <KidDetails key={view.id} kidId={view.id} onBack={() => { setView({ name: 'list' }); load() }} onRemoved={() => { setView({ name: 'list' }, { replace: true }); load() }} onSignedOut={onSignedOut} />}
      {view.name === 'list' && <AccountPanel onDeleted={onSignedOut} />}
    </div>
  )
}
