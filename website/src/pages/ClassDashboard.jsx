/* ============================================================================
   /classes - the web teacher dashboard (gap #1: live roster)
   ----------------------------------------------------------------------------
   Sign in with the existing eGeez teacher account (api/routes/auth.js:
   email + password, verified email; no new service). Then: create and
   manage classes, share the class code + invite link, set homework, and see
   a live roster (refreshes every 30 s) with each student's week, homework
   turned in / missing, and trouble letters.

   An open class has tabs: Students (the daily view, first), Homework,
   Schedule (only while the classroom is on) and Invite. The open class and
   tab are in the address, so Back and refresh work.

   Kid-safe: students are a nickname inside one class. The dashboard never
   sees a child email, birthday, token or free text. English is fine here -
   this is a grown-up page; the kid app is unchanged.
   Needs VITE_API_URL; without it the page says the dashboard is not on.
   ========================================================================== */
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogOut, Plus, Trash2, RefreshCw, Users, BookOpen, AlertTriangle, Check, ShieldCheck, ChevronDown, ChevronRight } from 'lucide-react'
import { CtaButton } from '../components.jsx'
import { BackBtn, BinBtn, Btn, btnCls, Card, ConfirmBox, CopyBtn, DualDate, ErrorNote, Field, Loading, OkNote, PasswordField, ShareLink, Stat, TabPanel, Tabs, Tiles, ViewHeading, cardStyle, focusField, inputCls, inputStyle, insetStyle, linkBtnCls, muted, Mixed, useHeadingFocus, useToggleFocus, weekName } from '../ui.jsx'
import { setUrlParams, useUrlParam } from '../urlView.js'
import { signedIn, login, register, signOut, apiFetch, sessionRole } from '../auth.js'
import { localStamp, clockLabel, weekdayLabel } from '../parent/ethioDate.js'
import { classroomEnabled } from '../parent/parentApi.js'
import { ForgotPassword } from '../parent/ParentAccount.jsx'
import RoleSwitch from '../parent/RoleSwitch.jsx'
import { API_URL, APP_URL, CONTACT_EMAIL } from '../config.js'
import { classInviteUrl, homeworkUrl } from '../classLinks.js'
import { FAMILY_IDS, familyChar } from '../familyIds.js'
import { WEEKS } from '../teacherCurriculum.js'
import Seo from '../Seo.jsx'
import { RosterPhoto } from '../parent/RosterPhoto.jsx'
import ClassSchedule, { NextClassBar, nextTime } from './ClassSchedule.jsx'
import SeatApprovals from './SeatApprovals.jsx'

/* The teacher's own day, not UTC: in the evening in America those differ. */
const today = () => localStamp(new Date().toISOString())
const plusDays = (n) => localStamp(new Date(Date.now() + n * 86400000).toISOString())
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
/** '2027-01-03' -> 'Jan 3' (the year only when it is not this one). */
const shortDay = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', month: 'short', day: 'numeric', ...(d.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }) })
const lastSeen = (d) => (!d ? <span style={muted}>not yet</span> : d === today() ? 'today' : shortDay(d))

function SignIn({ onDone, classroom }) {
  // Sign-up is /classes?new=1, so it can be linked to and Back leaves it.
  const creating = Boolean(useUrlParam('new'))
  const forgot = Boolean(useUrlParam('forgot'))
  const setForgot = (on) => setUrlParams({ forgot: on ? '1' : '' }, { replace: !on })
  const mode = forgot ? 'forgot' : creating ? 'signup' : 'signin'
  const [forgotBtn] = useToggleFocus(mode === 'forgot')
  const [wrong, setWrong] = useState(false)
  const [f, setF] = useState({ name: '', email: '', password: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const signup = mode === 'signup'
  const heading = useHeadingFocus(signup)
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setWrong(false); setBusy(true)
    const form = e.currentTarget
    try {
      if (signup) await register(f.name, f.email, f.password, 'teacher')
      else await login(f.email, f.password)
      setUrlParams({ new: '' }, { replace: true })
      onDone()
    } catch (x) {
      setErr(x.message); setBusy(false)
      if (!signup && x.status === 401) { setWrong(true); focusField(form, 'password') }
    }
  }
  if (mode === 'forgot') return <div className="mx-auto max-w-md"><ForgotPassword email={f.email.includes('@') ? f.email : ''} onBack={() => setForgot(false)} /></div>
  return (
    <Card className="mx-auto max-w-md">
      <h2 ref={heading} tabIndex={-1} className="view-heading text-xl font-black">{signup ? 'Create a teacher account' : 'Sign in'}</h2>
      <p className="mt-1 text-sm" style={muted}>{signup ? 'We email you a link to confirm your address before you can create a class.' : 'For teachers and Sunday schools.'}</p>
      <form onSubmit={submit} className="mt-4 grid gap-3">
        {signup && <Field label="Your name (students see it)"><input required autoComplete="name" className={inputCls} style={inputStyle} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>}
        <Field label={signup ? 'Email' : 'Email or username'} errId={wrong && 'teacher-err'}><input required type={signup ? 'email' : 'text'} autoComplete={signup ? 'email' : 'username'} autoCapitalize="none" spellCheck={false} className={inputCls} style={inputStyle} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <PasswordField label={signup ? 'Password (8 or more characters)' : 'Password'} errId={wrong && 'teacher-err'} name="password" required minLength={signup ? 8 : undefined} autoComplete={signup ? 'new-password' : 'current-password'} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        {err && <ErrorNote id="teacher-err">{err}</ErrorNote>}
        <Btn type="submit" tone="go" disabled={busy}>{busy ? 'One moment…' : signup ? 'Create account' : 'Sign in'}</Btn>
      </form>
      <div className="mt-3 grid justify-items-start">
        <button type="button" className={linkBtnCls} onClick={() => { setErr(''); setF({ ...f, password: '' }); setUrlParams({ new: signup ? '' : '1' }) }}>
          {signup ? 'I already have an account' : 'New teacher? Create an account'}
        </button>
        {!signup && classroom && <button ref={forgotBtn} type="button" className={linkBtnCls} onClick={() => { setErr(''); setForgot(true) }}>Forgot your password?</button>}
      </div>
    </Card>
  )
}

function StatusChip({ h }) {
  const s = h.status === 'done'
    ? { bg: 'var(--go-deep)', fg: '#fff', t: `${h.score}/${h.total}` }
    : h.status === 'missing' ? { bg: 'var(--danger-fill)', fg: '#fff', t: 'Missing' } : { bg: 'var(--tile)', fg: '#3a2a00', t: 'Not yet' }
  return <span className="inline-block rounded-md px-1.5 py-0.5 note font-black" style={{ background: s.bg, color: s.fg, border: '1px solid var(--line)' }}>{s.t}</span>
}

/* The site's 17-week plan, as homework: a title and that week's two families. */
const idOf = (ch) => FAMILY_IDS.find((f) => f[1] === ch)?.[0]
const weekHomework = (w) => ({ title: `Week ${w.week} · ${w.letters}`, familyIds: w.letters.split(' ').map(idOf).filter(Boolean) })

/** A week after the last homework, or after today when none is still due. */
const weekAfter = (last) => (last > today() ? new Date(Date.parse(`${last}T00:00:00Z`) + 7 * 86400000).toISOString().slice(0, 10) : plusDays(7))

function HomeworkForm({ code, classroom, nextWeek = 1, lastDue = '', onMade, onCancel }) {
  const [busy, setBusy] = useState(false)
  const [f, setF] = useState({ ...weekHomework(WEEKS[nextWeek - 1]), count: 10, due: weekAfter(lastDue) })
  const [err, setErr] = useState('')
  // The plan already picked the letters: show them, and all 33 only on request.
  const planned = WEEKS.find((w) => weekHomework(w).title === f.title)
  const [picking, setPicking] = useState(false)
  const letters = useRef(null)
  useEffect(() => { if (picking) letters.current?.focus() }, [picking])
  // Due on the first class day after the last homework, when the class has a
  // schedule: two weeks of the plan never land on one day.
  const dueSet = useRef(false)
  useEffect(() => {
    if (!classroom) return undefined
    let alive = true
    apiFetch(`/api/classroom/classes/${code}`).then((r) => {
      const after = lastDue > today() ? lastDue : today()
      const from = new Date(`${after}T23:59:59`).getTime()
      const day = (r.sessions || []).map((s) => nextTime(s, from)?.start).filter(Boolean).map((ms) => localStamp(new Date(ms).toISOString())).filter((d) => d > after).sort()[0]
      if (alive && day && !dueSet.current) setF((v) => ({ ...v, due: day }))
    }).catch(() => { /* seven days from now stays */ })
    return () => { alive = false }
  }, [code, classroom, lastDue])
  const toggle = (id) => setF({ ...f, familyIds: f.familyIds.includes(id) ? f.familyIds.filter((x) => x !== id) : [...f.familyIds, id] })
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try { const r = await apiFetch(`/api/practice/classes/${code}/homework`, { method: 'POST', body: { ...f, count: Number(f.count) } }); onMade(r.homework) } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="grid gap-3" aria-label="Set homework">
      <Field label="Week of the 17-week plan" hint="Fills in the title and the letters. You can change both.">
        <select className={inputCls} style={inputStyle} value={planned?.week || ''} onChange={(e) => { const w = WEEKS.find((x) => x.week === Number(e.target.value)); setF({ ...f, ...(w ? weekHomework(w) : { title: '', familyIds: [] }) }) }}>
          <option value="">My own homework</option>
          {WEEKS.map((w) => <option key={w.week} value={w.week}>Week {w.week}: {w.letters}{w.week === nextWeek ? ' (next)' : ''}</option>)}
        </select>
      </Field>
      {planned && <a href={`/teachers/guide#week-${planned.week}`} target="_blank" rel="noopener noreferrer" className={`-mt-2 justify-self-start ${linkBtnCls}`}>See the week {planned.week} lesson<span className="sr-only"> (opens in a new tab)</span></a>}
      <Field label="Title"><input className={inputCls} style={inputStyle} placeholder="Week 3 · ሠ ረ" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
      {planned && !picking ? (
        <div>
          <p className="mb-1 text-sm font-bold">Letter families</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1"><Tiles letters={f.familyIds.map(familyChar)} size={40} /><button type="button" className={linkBtnCls} onClick={() => setPicking(true)}>Change letters</button></div>
        </div>
      ) : <fieldset ref={letters} tabIndex={-1} className="view-heading">
        <legend className="mb-1 text-sm font-bold">Letter families</legend>
        <div className="flex flex-wrap gap-1.5">
          {FAMILY_IDS.map(([id, ch]) => (
            <button type="button" key={id} onClick={() => toggle(id)} aria-pressed={f.familyIds.includes(id)} aria-label={`${id}, ${ch}`}
              className={`geez relative h-11 w-11 text-lg font-black ${f.familyIds.includes(id) ? 'lt' : 'rounded-xl'}`} lang="am"
              style={f.familyIds.includes(id) ? undefined : { background: 'var(--paper)', color: 'var(--ink)', border: '1px solid var(--field-line)' }}>{ch}{f.familyIds.includes(id) && <Check className="absolute -right-1.5 -top-1.5 h-4 w-4 rounded-full" style={{ background: 'var(--ink)', color: 'var(--card)' }} strokeWidth={4} aria-hidden="true" />}</button>
          ))}
        </div>
      </fieldset>}
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
        <Field label="Questions"><input required type="number" inputMode="numeric" min={3} max={20} className={inputCls} style={inputStyle} value={f.count} onChange={(e) => setF({ ...f, count: e.target.value })} /></Field>
        <Field label="Due"><input type="date" min={today()} className={inputCls} style={inputStyle} value={f.due} onChange={(e) => { dueSet.current = true; setF({ ...f, due: e.target.value }) }} /></Field>
      </div>
      {err && <ErrorNote>{err}</ErrorNote>}
      {!f.familyIds.length && <p className="text-sm" style={muted}>Pick at least one letter family.</p>}
      <div className="flex flex-wrap gap-2">
        <Btn type="submit" tone="go" disabled={busy || !f.familyIds.length}>{busy ? 'Saving…' : <><Plus className="h-4 w-4" aria-hidden="true" /> Set homework</>}</Btn>
        {onCancel && <Btn onClick={onCancel}>Cancel</Btn>}
      </div>
    </form>
  )
}

/* ---- Students: who practiced, who turned homework in, who needs help ---- */
function Students({ cls, data, load, onInvite }) {
  const [ask, setAsk] = useState(null) // the student about to be removed
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState('') // the student opened on a phone
  const [managing, setManaging] = useState(false) // bins shown in the table
  // The server lists homework oldest first; teachers need the newest.
  const newest = (data.homework || []).map((h, i) => ({ ...h, i })).reverse()
  const hw = all ? newest : newest.slice(0, 3)
  // Whoever may need a word from the teacher comes first.
  const needs = (s) => (s.week.activeMin > 0 ? 0 : 2) + (newest[0] && s.homework[newest[0].i]?.status !== 'done' ? 1 : 0)
  const students = [...data.students].sort((a, b) => needs(b) - needs(a) || a.name.localeCompare(b.name))
  const practiced = students.filter((s) => s.week.activeMin > 0).length
  const askBox = (s) => ask?.id === s.id && (
    <div className="mt-3">
      <ConfirmBox text={`Remove ${ask.name} and their results from this class?`} yes={`Yes, remove ${ask.name}`} no="Keep student"
        onYes={async () => { await apiFetch(`/api/practice/classes/${cls.code}/students/${ask.id}`, { method: 'DELETE' }); setAsk(null); load() }} onNo={() => setAsk(null)} />
    </div>
  )
  return (
    <>
      <SeatApprovals code={cls.code} onChanged={load} />
      <Card>
        <h3 className="flex items-center gap-2 text-lg font-black"><Users className="h-5 w-5" aria-hidden="true" /> Live roster · {plural(students.length, 'student', 'students')}</h3>
        {!students.length && (
          <div className="mt-2">
            <p className="text-sm" style={muted}>No students yet. Share the invite link and they show up here.</p>
            <Btn tone="go" className="mt-3" onClick={onInvite}>Invite students</Btn>
          </div>
        )}
        {students.length > 0 && (
          <dl className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(8.5rem,100%),1fr))] gap-2 sm:max-w-lg">
            <Stat label="Practiced this week" value={`${practiced} of ${students.length}`} />
            <Stat label="Latest homework done" value={hw.length ? `${hw[0].turnedIn} of ${students.length}` : 'None set'} />
          </dl>
        )}
        {students.length > 0 && newest.length > 3 && <button type="button" className={`mt-2 ${linkBtnCls}`} aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show only the latest 3' : `Show all ${newest.length} homework assignments`}</button>}
        {students.length > 3 && <p className="mt-3 text-sm" style={muted}>First: who has not practiced this week or still owes the latest homework.</p>}
        {/* Phones: one row per student, opened for the rest. */}
        <ul className="mt-3 grid grid-cols-1 gap-2 [overflow-wrap:anywhere] md:hidden [&>*]:min-w-0" data-testid="roster-cards">
          {students.map((s) => (
            <li key={s.id} className="rounded-xl px-3 py-2" style={{ border: '1px solid var(--line)' }} data-testid="roster-card">
              <div className="flex items-center gap-3">
                {data.studentPhotos && <RosterPhoto code={cls.code} student={s} />}
                <button type="button" aria-expanded={open === s.id} onClick={() => { setOpen(open === s.id ? '' : s.id); setAsk(null) }} className="flex min-h-[48px] min-w-0 flex-1 items-center gap-2 text-left">
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2"><span className="min-w-0 flex-1 basis-24"><span className="block font-black">{s.name}</span><span className="block note" style={muted}>{s.week.activeMin ? `${s.week.activeMin} min this week` : 'No practice this week'}</span></span>
                  {newest[0] && s.homework[newest[0].i] && <span className="shrink-0 note"><span className="block" style={muted}>Homework</span><StatusChip h={s.homework[newest[0].i]} /></span>}</span>
                  <ChevronDown className={`h-5 w-5 ${open === s.id ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
              </div>
              {open === s.id && <>
                <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t pt-2 text-sm" style={{ borderColor: 'var(--line)' }}>
                  <dt style={muted}>Last active</dt>
                  <dd>{lastSeen(s.lastActive)}</dd>
                  <dt style={muted}>Daily goal</dt>
                  <dd>met on {s.week.daysMetGoal} of 7 days</dd>
                  {s.week.prayerMin > 0 && <><dt style={muted}>Prayer book</dt><dd>{s.week.prayerMin} min</dd></>}
                  <dt style={muted}>Accuracy</dt>
                  <dd>{s.week.accuracy == null ? '–' : `${s.week.accuracy}%`}</dd>
                  {hw.filter((h) => s.homework[h.i]).map((h) => [
                    <dt key={`t${h.seed}`} className="min-w-0 break-words" style={muted}><Mixed>{h.title || 'Homework'}</Mixed></dt>,
                    <dd key={`s${h.seed}`}><StatusChip h={s.homework[h.i]} /></dd>,
                  ])}
                  {s.trouble.length > 0 && <><dt style={muted}>Trouble</dt><dd className="geez text-lg" lang="am">{s.trouble.map(familyChar).join(' ')}</dd></>}
                </dl>
                <button type="button" className={linkBtnCls} style={{ color: 'var(--danger)' }} onClick={() => setAsk(s)}>Remove {s.name}</button>
                {askBox(s)}
              </>}
            </li>
          ))}
        </ul>
        {/* Wider screens: the full table. */}
        {students.length > 0 && (
          <div className="mt-3 hidden overflow-x-auto md:block">
            <table className="w-full min-w-[640px] text-left text-sm" data-testid="roster-table">
              <thead><tr style={muted}>
                <th scope="col" className="py-2 pr-2">Student</th><th scope="col" className="pr-2">Last active</th><th scope="col" className="pr-2">This week</th><th scope="col" className="pr-2">Accuracy</th>
                {hw.map((h) => <th scope="col" key={h.seed} className="max-w-[9rem] break-words pr-2"><Mixed>{h.title}</Mixed></th>)}
                <th scope="col" className="pr-2">Trouble</th>{managing && <th scope="col"><span className="sr-only">Remove</span></th>}
              </tr></thead>
              <tbody>
                {students.map((s) => (<Fragment key={s.id}>
                  <tr style={{ borderTop: '1px solid var(--line)' }}>
                    <th scope="row" className="py-2 pr-2 font-black">{data.studentPhotos ? <span className="flex items-center gap-2"><RosterPhoto code={cls.code} student={s} /><span>{s.name}</span></span> : s.name}</th>
                    <td className="pr-2">{lastSeen(s.lastActive)}</td>
                    <td className="pr-2">{s.week.activeMin} min<div className="note" style={muted}>{s.week.daysMetGoal}/7 days at goal</div>{s.week.prayerMin > 0 && <div className="note" style={muted}>Prayer book: {s.week.prayerMin} min</div>}</td>
                    <td className="pr-2">{s.week.accuracy == null ? '–' : `${s.week.accuracy}%`}</td>
                    {hw.map((h) => <td key={h.seed} className="pr-2">{s.homework[h.i] && <StatusChip h={s.homework[h.i]} />}</td>)}
                    <td className="geez pr-2 text-lg" lang="am">{s.trouble.map(familyChar).join(' ') || <span style={muted}>–</span>}</td>
                    {managing && <td><BinBtn label={`Remove ${s.name}`} onClick={() => setAsk(s)} /></td>}
                  </tr>
                  {ask?.id === s.id && <tr><td colSpan={(managing ? 6 : 5) + hw.length} className="pb-3">{askBox(s)}</td></tr>}
                </Fragment>))}
              </tbody>
            </table>
            <button type="button" className={linkBtnCls} style={muted} aria-pressed={managing} onClick={() => { setManaging(!managing); setAsk(null) }}>{managing ? 'Done' : 'Remove a student'}</button>
          </div>
        )}
      </Card>
      {data.trouble.length > 0 && (
        <Card>
          <h3 className="flex items-center gap-2 text-lg font-black"><AlertTriangle className="h-5 w-5" aria-hidden="true" /> Class trouble letters</h3>
          <p className="mt-1 text-sm" style={muted}>Letters missed most in turned-in homework. Review them in the next live lesson.</p>
          <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {data.trouble.map((x) => (
              <li key={x.id} className="rounded-xl p-2 text-center" style={{ border: '1px solid var(--line)' }}>
                <div className="geez text-3xl font-black" lang="am">{familyChar(x.id)}</div>
                <div className="note" style={muted}>{plural(x.misses, 'miss', 'misses')} · {plural(x.students, 'student', 'students')}</div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  )
}

/** 'Sara, Abel and 3 more' */
const nameList = (names, max = 8) => (names.length > max ? `${names.slice(0, max).join(', ')} and ${names.length - max} more` : names.join(', '))

/** Move a due date without losing the results or the link. */
function DueDate({ code, h, onSaved }) {
  const [open, setOpen] = useState(false)
  const [due, setDue] = useState(h.due)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [btn, form] = useToggleFocus(open)
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('')
    try { await apiFetch(`/api/practice/classes/${code}/homework/${h.seed}`, { method: 'PATCH', body: { due } }); await onSaved(); setOpen(false) } catch (x) { setErr(x.message || 'Could not change the date. Try again.') } finally { setBusy(false) }
  }
  if (!open) return <div className="flex flex-wrap items-center gap-x-3 text-sm"><span style={muted}>Due <DualDate stamp={h.due} /></span><button ref={btn} type="button" className={linkBtnCls} onClick={() => { setDue(h.due); setOpen(true) }}>Change<span className="sr-only"> the due date of <Mixed>{h.title}</Mixed></span></button></div>
  return (
    <form ref={form} onSubmit={save} className="mt-2 grid gap-2" aria-label="Change the due date">
      <Field label="New due date"><input required type="date" className={inputCls} style={inputStyle} value={due} onChange={(e) => setDue(e.target.value)} /></Field>
      {err && <ErrorNote>{err}</ErrorNote>}
      <div className="flex flex-wrap gap-2"><Btn type="submit" tone="go" disabled={busy}>{busy ? 'Saving…' : 'Save date'}</Btn><Btn disabled={busy} onClick={() => setOpen(false)}>Cancel</Btn></div>
    </form>
  )
}

function Homework({ cls, teacher, classroom, data, load }) {
  const hw = (data.homework || []).map((h, i) => ({ ...h, waiting: data.students.filter((s) => s.homework[i] && s.homework[i].status !== 'done').map((s) => s.name) })).reverse() // newest first
  // The week after the latest one set from the plan.
  const lastWeek = Math.max(0, ...hw.map((h) => Number(/^Week (\d+)/.exec(h.title)?.[1] || 0)))
  const nextWeek = Math.min(WEEKS.length, lastWeek + 1)
  // The open form is a Back step (&add=1), so Back closes it, not the class.
  const adding = Boolean(useUrlParam('add'))
  const setAdding = (on) => setUrlParams({ add: on ? '1' : '' }, { replace: !on })
  const [made, setMade] = useState(null)
  const lastDue = hw[0]?.due || ''
  const [ask, setAsk] = useState('')
  const formOpen = adding || !hw.length
  const [addBtn, addForm] = useToggleFocus(adding)
  // Opened straight from the class list: start in the form, not at the title.
  const direct = useRef(adding)
  useEffect(() => { if (direct.current) addForm.current?.querySelector('select')?.focus({ preventScroll: true }) }, [addForm])
  return (
    <Card>
      <h3 className="flex items-center gap-2 text-lg font-black"><BookOpen className="h-5 w-5" aria-hidden="true" /> Homework</h3>
      {!hw.length && <p className="mt-1 text-sm" style={muted}>No homework yet. Pick the letters below and every student gets the same questions.</p>}
      <div className="mt-3" ref={addForm}>
        {formOpen
          ? <HomeworkForm code={cls.code} classroom={classroom} nextWeek={nextWeek} lastDue={lastDue} onMade={(h) => { setMade(h); setAdding(false); load() }} onCancel={hw.length ? () => setAdding(false) : undefined} />
          : <Btn ref={addBtn} tone="go" onClick={() => { setMade(null); setAdding(true) }}><Plus className="h-4 w-4" aria-hidden="true" /> Set new homework</Btn>}
      </div>
      {made && !adding && (
        <div className="mt-4 rounded-2xl p-3" style={insetStyle} data-testid="homework-made">
          <OkNote><Mixed>{made.title}</Mixed> is set. Now send the link to your families.</OkNote>
          <div className="mt-2"><ShareLink tone="go" url={homeworkUrl({ code: cls.code, teacher, homework: made })} text={`${made.title}: homework for ${cls.name}. Open it on your child’s device.`} label="Copy homework link" /></div>
        </div>
      )}
      {hw.length > 0 && (
        <ul className="mt-4 grid grid-cols-1 gap-3 [overflow-wrap:anywhere] [&>*]:min-w-0">
          {hw.map((h) => (
            <li key={h.seed} className="rounded-xl p-3" style={{ border: '1px solid var(--line)' }}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 break-words font-black"><Mixed>{h.familyIds.length ? weekName(h.title) : h.title}</Mixed></span>
                <Tiles letters={h.familyIds.map(familyChar)} />
                <span className="ml-auto"><BinBtn label={`Delete homework ${h.title}`} onClick={() => setAsk(h.seed)} /></span>
              </div>
              <DueDate code={cls.code} h={h} onSaved={load} />
              <div className="text-sm font-bold">{h.turnedIn} of {data.students.length} turned in</div>
              {h.waiting.length > 0 && <div className="text-sm"><b>{h.overdue ? 'Missing' : 'Not yet'}:</b> {nameList(h.waiting)}</div>}
              <div className="mt-2">{ask === h.seed
                ? <ConfirmBox text={`Delete “${h.title}” and its results?`} yes="Yes, delete" no="Keep homework" onYes={async () => { await apiFetch(`/api/practice/classes/${cls.code}/homework/${h.seed}`, { method: 'DELETE' }); setAsk(''); if (made?.seed === h.seed) setMade(null); load() }} onNo={() => setAsk('')} />
                : <ShareLink url={homeworkUrl({ code: cls.code, teacher, homework: h })} text={`${h.title}: homework for ${cls.name}. Open it on your child’s device.`} label="Copy homework link" />}</div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function Invite({ cls, teacher, classroom }) {
  const invite = classInviteUrl({ code: cls.code, teacher, goalMin: cls.goalMin })
  return (
    <>
      <Card>
        <h3 className="flex items-center gap-2 text-lg font-black"><Users className="h-5 w-5" aria-hidden="true" /> Invite students</h3>
        <h4 className="mt-3 font-bold">Invite link: the quickest way, no account needed</h4>
        <p className="mt-1 text-sm" style={muted}>Post it in your class WhatsApp or Telegram group. A grown-up opens it on the child’s device, types a nickname and taps Join. The child is on your roster right away.</p>
        {classroom && <p className="mt-2 text-sm font-bold">These families do not see class times or the class link in eGeez. Send those in your group, or give them the class code below.</p>}
        <div className="mt-3"><ShareLink tone="go" url={invite} text={`Join ${cls.name} on eGeez. Open this on your child’s device, type a nickname and tap Join.`} label="Copy invite link" /></div>
        <h4 className="mt-6 border-t pt-4 font-bold" style={{ borderColor: 'var(--line)' }}>Class code: for parents with an eGeez account</h4>
        <p className="mt-1 text-sm" style={muted}>Send the parent link, or read the code out. You approve each child, and the parent sees class times and progress.</p>
        {classroom && <div className="mt-3"><ShareLink url={`${window.location.origin}/parent?new=1&join=${cls.code}`} text={`Join ${cls.name} on eGeez with a parent account. The class code is filled in for you.`} label="Copy parent link" /></div>}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <span className="max-w-full break-all rounded-2xl px-4 py-2 text-3xl font-black tabular-nums tracking-[0.18em]" style={insetStyle}>{cls.code}</span>
          <CopyBtn text={cls.code} label="Copy code" />
        </div>
        <h4 className="mt-6 border-t pt-4 font-bold" style={{ borderColor: 'var(--line)' }}>After 3 free sessions</h4>
        <p className="mt-1 text-sm" style={muted}>In a browser, each child gets 3 free sessions. Then the family gets the app, or you open the full web app for the whole class with a class unlock code:</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
          <li>In the app, open the Backpack and tap Teacher.</li>
          <li>Under “Unlock the web app for this class”, choose 30, 90 or 180 days and make the code.</li>
          <li>Send that code to your group with the invite link.</li>
        </ol>
        <a href={APP_URL} target="_blank" rel="noopener noreferrer" className={btnCls('plain', 'sm', 'mt-3')}>Open the app</a>
      </Card>
      <Card>
        <h3 className="flex items-center gap-2 text-lg font-black"><ShieldCheck className="h-5 w-5" aria-hidden="true" /> What families share with you</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li>The nickname they type. Ask for a first name or nickname, not a full name.</li>
          <li>Minutes practiced, questions answered and correct, and homework results.</li>
        </ul>
        <p className="mt-2 text-sm" style={muted}>There is no chat, and you never see a child’s email or birthday. Families can leave the class at any time. <a className="font-bold underline" href="/privacy">Privacy page</a></p>
      </Card>
      {CONSENT_NOTICE_APPROVED && <ConsentNotice />}
    </>
  )
}

/** What a teacher wants to know before opening a class: when it meets next,
    how homework is going, and who is waiting. It is an extra: a part that
    cannot load is left out. */
function ClassRow({ cls, classroom, onOpen }) {
  const [d, setD] = useState({})
  useEffect(() => {
    let alive = true
    const add = (x) => { if (alive) setD((v) => ({ ...v, ...x })) }
    const quiet = () => { /* the class page shows load errors */ }
    apiFetch(`/api/practice/classes/${cls.code}/roster`).then((r) => add({ students: r.students.length, hw: r.homework[r.homework.length - 1] })).catch(quiet)
    if (classroom) {
      apiFetch(`/api/classroom/classes/${cls.code}`).then((r) => add({ next: r.sessions.map((s) => nextTime(s)?.start).filter(Boolean).sort((a, b) => a - b)[0] })).catch(quiet)
      apiFetch(`/api/classroom/classes/${cls.code}/seats`).then((r) => add({ waiting: (r.seats || []).filter((s) => s.seat === 'pending').length })).catch(quiet)
    }
    return () => { alive = false }
  }, [cls.code, classroom])
  const at = d.next && new Date(d.next).toISOString()
  const day = at && localStamp(at)
  return (
    <div className="rounded-3xl" style={cardStyle}>
    <button type="button" onClick={() => onOpen()} className="flex w-full min-w-0 items-center gap-3 rounded-3xl p-4 text-left [overflow-wrap:anywhere] hover:brightness-105 sm:p-5">
      <span className="lt geez shrink-0" aria-hidden="true" style={{ width: 48, height: 48, fontSize: 24 }}>{familyChar(d.hw?.familyIds?.[0] || FAMILY_IDS[0][0])}</span>
      <span className="min-w-0 flex-1 text-sm">
        <span id={`c-${cls.code}`} className="block break-words text-lg font-black">{cls.name}</span>
        <span className="block" style={muted}>{d.students != null && `${plural(d.students, 'student', 'students')} · `}Class code <span className="font-black tracking-wider">{cls.code}</span></span>
        {day && <span className="block"><b>Next class:</b> {weekdayLabel(day)}, <DualDate stamp={day} /> <b className="whitespace-nowrap">{clockLabel(at)}</b> your time</span>}
        {d.hw && <span className="block"><b>Latest homework:</b> {d.hw.turnedIn} of {d.students} turned in</span>}
        {d.waiting > 0 && <span className="mt-1 inline-block rounded-md px-2 py-0.5 note font-black text-white" style={{ background: 'var(--danger-fill)' }}>{plural(d.waiting, 'child is', 'children are')} waiting for your approval</span>}
      </span>
      <span className="text-sm font-bold underline max-sm:sr-only">Open</span><ChevronRight className="h-5 w-5 shrink-0 sm:-ml-2" aria-hidden="true" />
    </button>
    {/* The weekly jobs, one tap from here. */}
    <div className="mx-4 flex flex-wrap gap-x-6 border-t py-1 sm:mx-5" style={{ borderColor: 'var(--line)' }}>
      <button type="button" aria-describedby={`c-${cls.code}`} className={linkBtnCls} onClick={() => onOpen('homework', '1')}>Set homework</button>
      <button type="button" aria-describedby={`c-${cls.code}`} className={linkBtnCls} onClick={() => onOpen('invite')}>Invite families</button>
    </div>
    </div>
  )
}

/** Under every tab, closed: the things a teacher rarely needs. */
function ClassSettings({ cls, onSaved, onDeleted }) {
  const [ask, setAsk] = useState(false)
  const [f, setF] = useState({ name: cls.name, goalMin: cls.goalMin })
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setNote(''); setErr('')
    try { await apiFetch(`/api/practice/classes/${cls.code}`, { method: 'PATCH', body: { ...f, goalMin: Number(f.goalMin) } }); await onSaved(); setNote('Saved.') } catch (x) { setErr(x.message || 'Could not save. Try again.') } finally { setBusy(false) }
  }
  return (
    <details className="faq" data-testid="class-settings">
      <summary>Class settings</summary>
      <div className="faq-a">
        <form onSubmit={save} className="grid gap-3" aria-label="Class name and goal" style={{ color: 'var(--ink)' }}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_200px]">
            <Field label="Class name"><input required maxLength={40} className={inputCls} style={inputStyle} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Daily goal (minutes)"><input required type="number" inputMode="numeric" min={5} max={180} className={inputCls} style={inputStyle} value={f.goalMin} onChange={(e) => setF({ ...f, goalMin: e.target.value })} /></Field>
          </div>
          {err && <ErrorNote>{err}</ErrorNote>}
          <div className="flex flex-wrap items-center gap-3"><Btn type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</Btn>{note && <OkNote>{note}</OkNote>}</div>
        </form>
        <p className="mt-6 border-t pt-4" style={{ borderColor: 'var(--line)' }}>Deleting removes the class with all its students and results.</p>
        <div className="mt-3 grid justify-items-start gap-3">
          <Btn tone="danger" onClick={() => setAsk(true)}><Trash2 className="h-4 w-4" aria-hidden="true" /> Delete class</Btn>
          {ask && <ConfirmBox text={`Delete ${cls.name} with all students and results? This cannot be undone.`} yes="Yes, delete the class" no="Keep the class" busyText="Deleting…" onYes={async () => { await apiFetch(`/api/practice/classes/${cls.code}`, { method: 'DELETE' }); onDeleted() }} onNo={() => setAsk(false)} />}
        </div>
      </div>
    </details>
  )
}

function ClassView({ cls, teacher, classroom, onBack, onSaved, onDeleted }) {
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')
  const [at, setAt] = useState(null)
  const [waiting, setWaiting] = useState(0) // families that need an answer, shown on the Students tab
  const load = useCallback(async () => {
    if (classroom) apiFetch(`/api/classroom/classes/${cls.code}/seats`).then((r) => setWaiting((r.seats || []).filter((s) => s.seat === 'pending').length)).catch(() => { /* an extra; the tab shows without a number */ })
    try { setData(await apiFetch(`/api/practice/classes/${cls.code}/roster`)); setAt(new Date()); setErr('') } catch (x) { setErr(x.message) }
  }, [cls.code, classroom])
  useEffect(() => {
    load()
    const fresh = () => { if (!document.hidden) load() } // no requests from a tab nobody is looking at
    const iv = setInterval(fresh, 30000)
    document.addEventListener('visibilitychange', fresh)
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', fresh) }
  }, [load])
  // Asked for by hand: spin, then say so. The 30-second refresh stays silent.
  const [spin, setSpin] = useState(false)
  const [said, setSaid] = useState('')
  const refresh = async () => { if (spin) return; setSpin(true); setSaid(''); await load(); setSpin(false); setSaid('Class updated') }
  const tabs = [{ id: 'students', label: 'Students', badge: waiting }, { id: 'homework', label: 'Homework' }, ...(classroom ? [{ id: 'schedule', label: 'Schedule' }] : []), { id: 'invite', label: 'Invite' }]
  const wanted = useUrlParam('tab')
  const tab = tabs.some((x) => x.id === wanted) ? wanted : 'students'
  // Switching tabs replaces the entry: Back leaves the class, not the tab.
  const setTab = (id) => setUrlParams({ add: '', tab: id === 'students' ? '' : id }, { replace: true })
  const loading = !data && !err && <Loading>Loading the class…</Loading>
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 [&>*]:min-w-0">
      <Seo title={`${tabs.find((x) => x.id === tab).label} · ${cls.name} - eGeez`} description={DESCRIPTION} path="/classes" noindex />
      <div>
        <BackBtn onClick={onBack}>All classes</BackBtn>
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1 basis-44"><ViewHeading className="break-words text-[length:min(1.5rem,9.5vw)] font-black leading-tight sm:text-3xl">{cls.name}</ViewHeading>
          <span className="note" style={muted}>{at ? `Updated ${at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'Updating…'}</span></div>
          <span role="status" className="sr-only">{said}</span>
          <button type="button" onClick={refresh} aria-label="Refresh" aria-busy={spin} className={btnCls('plain', 'sm', 'shrink-0 !px-3')}><RefreshCw className={`h-4 w-4 ${spin ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" /></button>
        </div>
      </div>
      <Tabs tabs={tabs} value={tab} onChange={setTab} label="Class sections" />
      {err && <ErrorNote onRetry={load}>{err}</ErrorNote>}
      <TabPanel id={tab}>
        {/* Below the tabs, so they stay where the thumb left them. */}
        {(tab === 'students' || tab === 'schedule') && <NextClassBar key={tab === 'schedule' ? 'editing' : 'view'} code={cls.code} onSetUp={() => setTab('schedule')} />}
        {tab === 'students' && (data ? <Students cls={cls} data={data} load={load} onInvite={() => setTab('invite')} /> : loading)}
        {tab === 'homework' && (data ? <Homework cls={cls} teacher={teacher} classroom={classroom} data={data} load={load} /> : loading)}
        {tab === 'schedule' && <ClassSchedule code={cls.code} />}
        {tab === 'invite' && <Invite cls={cls} teacher={teacher} classroom={classroom} />}
      </TabPanel>
      <ClassSettings cls={cls} onSaved={onSaved} onDeleted={onDeleted} />
    </div>
  )
}

/* The full consent notice is a DRAFT. It stays out of the page until a lawyer
   has reviewed it and the [CONFIRM] facts are filled in; then set this true. */
const CONSENT_NOTICE_APPROVED = false
function ConsentNotice() {
  return (
    <details className="rounded-2xl p-4" style={{ background: 'var(--card)', border: '1px solid var(--line)' }}>
      <summary className="flex cursor-pointer items-center gap-2 font-black"><ShieldCheck className="h-5 w-5" aria-hidden="true" /> Parent consent notice and privacy note (draft) [LEGAL REVIEW]</summary>
      <div className="mt-3 space-y-3 text-sm leading-relaxed">
        <p className="font-bold">[LEGAL REVIEW] Draft only - not yet reviewed by a lawyer. Send this to parents before they join.</p>
        <p><b>To parents and guardians:</b> Your child’s teacher uses eGeez to follow class progress. If you join the class, the eGeez app on your device will share, with this teacher only:</p>
        <ul className="list-disc pl-5">
          <li>the nickname you type (please use a first name or nickname, not a full name);</li>
          <li>daily learning counts: minutes practised (including prayer-book minutes), sessions, questions answered and correct;</li>
          <li>homework results: score and which letter families were missed.</li>
        </ul>
        <p>We do <b>not</b> collect your child’s email, birthday, voice, location or any free text, and there is no chat. A photo is never required: a parent may choose to add one photo of their child so the teacher can recognise them, and only that parent and the child’s class teacher can see it. You join only by choice, after the grown-up gate.</p>
        <p><b>Your choices:</b> you can leave the class at any time in the app’s grown-up area; the teacher can remove your child, which deletes their results. Deleting a class deletes all its data. Ask us to delete data any time at {CONTACT_EMAIL}.</p>
        <p><b>Privacy note [LEGAL REVIEW]:</b> data is stored by eGeez (PromiseChain [CONFIRM legal name]) on our server [CONFIRM host and region], used only to show this class dashboard, never sold or used for ads, and daily rows older than 62 days are not accepted. [LEGAL REVIEW: COPPA verifiable parental consent method, GDPR-K / UK AADC, retention period, school-official exception, data processing terms for parishes.]</p>
        <p>By joining, I confirm I am the child’s parent or guardian and agree to share the above with the teacher.</p>
      </div>
    </details>
  )
}

function NewClass({ disabled, onCreated, onCancel }) {
  const [form, setForm] = useState({ name: '', goalMin: 20 })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const create = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try { onCreated((await apiFetch('/api/practice/classes', { method: 'POST', body: { ...form, goalMin: Number(form.goalMin) } })).class) } catch (x) { setErr(x.message); setBusy(false) }
  }
  return (
    <Card>
      <h2 className="text-lg font-black">New class</h2>
      <form onSubmit={create} className="mt-3 grid gap-3">
        <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
          <Field label="Class name"><input required maxLength={40} className={inputCls} style={inputStyle} placeholder="Example: St. Mary Sunday school" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Daily goal (minutes)"><input required type="number" inputMode="numeric" min={5} max={180} className={inputCls} style={inputStyle} value={form.goalMin} onChange={(e) => setForm({ ...form, goalMin: e.target.value })} /></Field>
        </div>
        {err && <ErrorNote>{err}</ErrorNote>}
        <div className="flex flex-wrap gap-2">
          <Btn type="submit" tone="go" disabled={disabled || busy}><Plus className="h-4 w-4" aria-hidden="true" /> {busy ? 'Creating…' : 'Create class'}</Btn>
          {onCancel && <Btn onClick={onCancel}>Cancel</Btn>}
        </div>
      </form>
    </Card>
  )
}

const DESCRIPTION = 'Sign in to manage your eGeez classes: class codes, invite links, homework and a live roster of student progress.'

export default function ClassDashboard() {
  const navigate = useNavigate()
  const [authed, setAuthed] = useState(signedIn())
  const [me, setMe] = useState(null)
  const [classes, setClasses] = useState(null) // null = still loading
  const [err, setErr] = useState('')
  const [sent, setSent] = useState(false)
  // The new-class form is a Back step (?add=1).
  const adding = Boolean(useUrlParam('add'))
  const setAdding = (on) => setUrlParams({ add: on ? '1' : '' }, { replace: !on })
  const [classroom, setClassroom] = useState(null) // null until the server has answered
  useEffect(() => { let on = true; classroomEnabled().then((v) => { if (on) setClassroom(v) }); return () => { on = false } }, [])
  const openCode = useUrlParam('class')
  const [newBtn, newForm] = useToggleFocus(adding)

  const refresh = useCallback(async () => {
    try {
      const m = await apiFetch('/api/auth/me'); setMe(m.user || m)
      if ((m.user || m).role !== 'teacher') return
      setClasses((await apiFetch('/api/practice/classes')).classes)
      setErr('')
    } catch (x) { if (x.status === 401) setAuthed(false); else setErr(x.message) }
  }, [])
  useEffect(() => { if (authed && API_URL) refresh() }, [authed, refresh])
  const leave = () => { setUrlParams({ class: '', tab: '', add: '' }, { replace: true }); signOut(); setAuthed(false); setMe(null); setClasses(null) }

  const teacher = authed && me?.role === 'teacher'
  const open = teacher && openCode ? (classes || []).find((c) => c.code === openCode) : null
  // After signing in, or coming back from a class, start at the page title.
  const h1 = useRef(null)
  const view = !authed ? 'signin' : open ? 'class' : teacher && classes ? 'list' : ''
  const lastView = useRef('')
  useEffect(() => {
    if (!view) return
    if (view === 'list' && lastView.current && lastView.current !== 'list') h1.current?.focus({ preventScroll: true })
    lastView.current = view
  }, [view])
  // A parent who signs in here goes straight to their children.
  const signedInNow = () => { if (sessionRole() === 'parent' && classroom) navigate('/parent', { replace: true }); else setAuthed(true) }

  const head = !open && <Seo title="Teacher dashboard - eGeez" description={DESCRIPTION} path="/classes" noindex />
  if (!API_URL) {
    return (<div className="mx-auto max-w-xl px-6 pt-10 text-center">{head}
      <h1 className="display-2">Teacher dashboard - coming soon</h1>
      <p className="lede mt-3" style={muted}>We are getting the online class dashboard ready for parishes and Sunday schools. Until then, Teacher Mode in the app already lets you run a class with links: open the app, go to Backpack, then Teacher.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3"><CtaButton href={APP_URL} tone="green">Open the app</CtaButton><CtaButton href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Teacher dashboard - tell me when it opens')}`} tone="ghost">Tell me when it opens</CtaButton></div>
    </div>)
  }
  return (
    <div className={`mx-auto px-5 pb-10 pt-6 sm:px-6 ${authed ? 'max-w-4xl' : 'max-w-[31rem]'}`}>{head}
      <h1 ref={h1} tabIndex={-1} className={open ? 'sr-only' : 'view-heading display-2'}>{teacher ? 'Your classes' : 'Teacher dashboard'}</h1>
      {!authed && (
        <>
          <p className="mt-2" style={muted}>Run your class: live roster, homework and one invite link.</p>
          {classroom === null ? <div className="mt-5 h-[54px]" /> : classroom && <RoleSwitch active="teacher" />}
          <div className="mt-4"><SignIn classroom={classroom} onDone={signedInNow} /></div>
        </>
      )}
      {authed && me && !teacher && (
        <Card className="mt-4">
          <p className="font-bold">You are signed in with a parent account.</p>
          <p className="mt-1 text-sm" style={muted}>To run classes, sign out and create a teacher account. It needs a different email address from this one.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            {classroom && <CtaButton to="/parent" tone="green">Go to my children</CtaButton>}
            <CtaButton onClick={leave}>Sign out</CtaButton>
          </div>
        </Card>
      )}
      {teacher && !open && (
        <div className="mb-4 mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 flex-1 break-words text-sm" style={muted}>Signed in as <strong style={{ color: 'var(--ink)' }}>{me.name}</strong></p>
          <Btn onClick={leave}><LogOut className="h-4 w-4" aria-hidden="true" /> Sign out</Btn>
        </div>
      )}
      {teacher && !me.emailVerified && (
        <Card className="mb-4">
          <p className="font-bold">Confirm your email to create classes.</p>
          <p className="mt-1 text-sm" style={muted}>We sent a link to {me.email}. Open it, then check again.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn onClick={async () => { try { await apiFetch('/api/auth/resend-verification', { method: 'POST' }); setSent(true) } catch (x) { setErr(x.message) } }}>{sent ? 'Sent. Check your inbox' : 'Send the link again'}</Btn>
            <Btn onClick={refresh}>I confirmed it</Btn>
          </div>
        </Card>
      )}
      {authed && err && <div className="mb-4 mt-4"><ErrorNote onRetry={refresh}>{err}</ErrorNote></div>}
      {authed && !err && (!me || (teacher && !classes)) && <Loading>Loading your classes…</Loading>}
      {open && (
        <ClassView key={open.code} cls={open} teacher={me.name} classroom={classroom}
          onBack={() => setUrlParams({ class: '', tab: '', add: '' })}
          onSaved={refresh}
          onDeleted={() => { setUrlParams({ class: '', tab: '', add: '' }, { replace: true }); refresh() }} />
      )}
      {teacher && classes && !open && (
        <div className="grid gap-3">
          {openCode && <ErrorNote>That class is no longer here.</ErrorNote>}
          {classes.length > 0 && (
            <ul className="grid grid-cols-1 gap-3 [&>*]:min-w-0">
              {classes.map((c) => (
                <li key={c.code}>
                  <ClassRow cls={c} classroom={classroom === true} onOpen={(tab = '', add = '') => setUrlParams({ class: c.code, tab, add })} />
                </li>
              ))}
            </ul>
          )}
          <div ref={newForm}>{adding || !classes.length
            ? <NewClass disabled={!me.emailVerified} onCancel={classes.length ? () => setAdding(false) : undefined}
                onCreated={async (c) => { setAdding(false); await refresh(); setUrlParams({ class: c.code, tab: 'invite' }) }} />
            : <Btn ref={newBtn} onClick={() => setAdding(true)}><Plus className="h-4 w-4" aria-hidden="true" /> New class</Btn>}</div>
        </div>
      )}
    </div>
  )
}
