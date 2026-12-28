/* ============================================================================
   Teacher: class schedule and class link (build guide Milestone 4 UI)
   ----------------------------------------------------------------------------
   Shown on the teacher dashboard's class view only while the server says
   classroom.enabled. Uses the existing teacher API:
     GET    /api/classroom/classes/:code             -> {sessions, meeting}
     POST   /api/classroom/classes/:code/sessions    (add)
     DELETE /api/classroom/classes/:code/sessions/:id
     PUT    /api/classroom/classes/:code/meeting     {provider, joinUrl}
     DELETE /api/classroom/classes/:code/meeting
   There is no "update session" endpoint, so editing a class time adds the
   new time first and then removes the old one: if adding fails, the old
   time is kept.
   Times are entered as wall-clock times in the chosen time zone and sent as
   UTC instants. Links must be https on an allowed host (Zoom, Google Meet).
   ========================================================================== */
import { useCallback, useEffect, useState } from 'react'
import { CalendarDays, Pencil, Plus, Trash2, Video } from 'lucide-react'
import { apiFetch } from '../auth.js'
import { classroomConfig, meetingHosts, isOffline } from '../parent/parentApi.js'
import { setUrlParams, useUrlParam } from '../urlView.js'
import { ethiopicLabel, gregorianLabel, localStamp, clockLabel, weekdayLabel } from '../parent/ethioDate.js'
import { BinBtn, Btn, ChosenBadge, btnCls, Card, ConfirmBox, DualDate, ErrorNote, Field, OkNote, cardStyle, focusField, inputCls, inputStyle, linkBtnCls, muted, useToggleFocus } from '../ui.jsx'

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

/* ---- time zone maths (same approach as api/schedule.js) ---- */
function zonedParts(ms, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(ms))
  const n = (type) => Number(parts.find((p) => p.type === type)?.value)
  return { y: n('year'), m: n('month'), d: n('day'), h: n('hour'), mi: n('minute') }
}
export function zonedToUtc(day, time, timeZone) {
  const [y, m, d] = day.split('-').map(Number)
  const [h, mi] = time.split(':').map(Number)
  const wall = Date.UTC(y, m - 1, d, h, mi)
  let guess = wall
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(guess, timeZone)
    const diff = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi) - wall
    if (!diff) break
    guess -= diff
  }
  return guess
}
const pad = (n) => String(n).padStart(2, '0')
function wallFields(iso, timeZone) {
  const p = zonedParts(Date.parse(iso), timeZone)
  return { date: p.y + '-' + pad(p.m) + '-' + pad(p.d), time: pad(p.h) + ':' + pad(p.mi) }
}
const browserZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' } }
const ZONES = (() => {
  try { return Intl.supportedValuesOf('timeZone') } catch { return ['UTC', 'America/Chicago', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Africa/Addis_Ababa', 'Africa/Asmara'] }
})()

/* Where most of our classes are. */
const COMMON_ZONES = ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Toronto', 'Europe/London', 'Europe/Stockholm', 'Europe/Berlin', 'Europe/Rome', 'Africa/Addis_Ababa', 'Africa/Asmara', 'Asia/Dubai', 'Australia/Melbourne']
/** 'America/New_York' -> 'New York' */
const zoneName = (z) => z.split('/').pop().replace(/_/g, ' ')

/** The next time this class meets (or is meeting now), or null. A weekly
    class repeats at the same wall-clock time in its own zone. */
export function nextTime(s, now = Date.now()) {
  const start = Date.parse(s.startsAt)
  const dur = Date.parse(s.endsAt) - start
  if (s.recurrence?.freq !== 'weekly') return start + dur > now ? { start, end: start + dur } : null
  const tz = s.timeZone || 'UTC'
  const first = wallFields(s.startsAt, tz)
  const from = wallFields(new Date(Math.max(now - dur, start)).toISOString(), tz).date
  for (let i = 0; i <= 8; i++) {
    const d = new Date(Date.parse(from + 'T00:00:00Z') + i * 86400000)
    const day = d.toISOString().slice(0, 10)
    if (s.recurrence.until && day > s.recurrence.until) return null
    if (!(s.recurrence.byWeekday || []).includes(d.getUTCDay())) continue
    const at = zonedToUtc(day, first.time, tz)
    if (at >= start && at + dur > now) return { start: at, end: at + dur }
  }
  return null
}

function describeSession(s) {
  const tz = s.timeZone || 'UTC'
  const next = nextTime(s)
  const start = new Date(next ? next.start : s.startsAt)
  const opts = { timeZone: tz, hour: 'numeric', minute: '2-digit' }
  const end = new Date(next ? next.end : s.endsAt)
  const stamp = wallFields(start.toISOString(), tz).date
  const day = weekdayLabel(stamp, 'en-US') + ', ' + ethiopicLabel(stamp) + ' (' + gregorianLabel(stamp) + ')'
  const range = (o) => start.toLocaleTimeString('en-US', o) + ' to ' + end.toLocaleTimeString('en-US', o)
  const time = range(opts)
  // The class is set in its own time zone. If that is not the teacher's, say both.
  const here = range({ hour: 'numeric', minute: '2-digit' })
  const yours = here === time ? '' : here
  let repeat = 'One time'
  if (s.recurrence?.freq === 'weekly') {
    repeat = 'Every ' + (s.recurrence.byWeekday || []).map((d) => WEEKDAYS[d]).join(', ')
    if (s.recurrence.until) repeat += ', until ' + s.recurrence.until
  }
  return { title: s.title || 'Class', when: day + ', ' + time, day, time, yours, repeat, zone: tz.replace(/_/g, ' ') }
}

const blankForm = () => ({ title: '', date: '', start: '', end: '', timeZone: browserZone(), weekly: false, days: [], until: '' })

const HM = /^\d{2}:\d{2}$/
const hourLater = (t) => (HM.test(t) && t < '23:00' ? pad(Number(t.slice(0, 2)) + 1) + t.slice(2) : '')
const weekdayOf = (day) => (DAY_RE.test(day) ? new Date(day + 'T00:00:00Z').getUTCDay() : -1)
/** Fill in what follows from what was typed: a weekly class meets on the
    weekday of its first date, and a class lasts an hour. Never overwrites a
    choice the teacher made. */
export function fillIn(f, patch) {
  const n = { ...f, ...patch }
  if ('start' in patch && (!f.end || f.end === hourLater(f.start))) n.end = hourLater(n.start) || n.end
  const old = weekdayOf(f.date)
  const day = weekdayOf(n.date)
  if (('date' in patch || 'weekly' in patch) && n.weekly && day >= 0 && (!f.days.length || (f.days.length === 1 && f.days[0] === old))) n.days = [day]
  return n
}

/** Client-side checks with plain messages. The server checks again. */
export function validateSessionForm(f) {
  if (!DAY_RE.test(f.date)) return { error: 'Choose the date of the class.', field: 'date' }
  if (!/^\d{2}:\d{2}$/.test(f.start) || !/^\d{2}:\d{2}$/.test(f.end)) return { error: 'Enter a start time and an end time.', field: /^\d{2}:\d{2}$/.test(f.start) ? 'end' : 'start' }
  let startsAt, endsAt
  try { startsAt = zonedToUtc(f.date, f.start, f.timeZone); endsAt = zonedToUtc(f.date, f.end, f.timeZone) } catch { return { error: 'Choose a valid time zone.', field: 'zone' } }
  if (endsAt <= startsAt) return { error: 'The end time must be after the start time.', field: 'end' }
  if (endsAt - startsAt > 8 * 3600000) return { error: 'A class can last at most 8 hours.', field: 'end' }
  let recurrence = null
  if (f.weekly) {
    if (!f.days.length) return { error: 'Pick at least one weekday for a weekly class.', field: 'days' }
    if (f.until && !DAY_RE.test(f.until)) return { error: 'The last day must be a date.', field: 'until' }
    if (f.until && f.until < f.date) return { error: 'The last day cannot be before the first class.', field: 'until' }
    recurrence = { freq: 'weekly', byWeekday: [...f.days].sort((a, b) => a - b), ...(f.until ? { until: f.until } : {}) }
  }
  return { body: { title: f.title.trim(), startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString(), timeZone: f.timeZone, ...(recurrence ? { recurrence } : {}) } }
}

const hostMatches = (host, allowed) => host === allowed || host.endsWith('.' + allowed)
export function validateMeetingLink(provider, raw, hosts) {
  const text = String(raw || '').trim()
  if (!text) return { error: 'Paste the class link.' }
  let url
  try { url = new URL(text) } catch { return { error: 'That does not look like a link. It should start with https://' } }
  if (url.protocol !== 'https:') return { error: 'The class link must start with https://' }
  if (url.username || url.password) return { error: 'The class link must not contain a username or password.' }
  const host = url.hostname.toLowerCase()
  const list = hosts.length ? hosts : ['zoom.us', 'meet.google.com']
  if (!list.some((h) => hostMatches(host, h))) return { error: 'Use a link from ' + list.join(' or ') + '.' }
  const own = provider === 'zoom' ? 'zoom.us' : provider === 'meet' ? 'meet.google.com' : ''
  if (own && !hostMatches(host, own)) return { error: 'That is not a ' + (provider === 'zoom' ? 'Zoom' : 'Google Meet') + ' link.' }
  return { joinUrl: url.toString() }
}
const guessProvider = (raw) => {
  try { const h = new URL(String(raw).trim()).hostname.toLowerCase(); if (hostMatches(h, 'zoom.us')) return 'zoom'; if (hostMatches(h, 'meet.google.com')) return 'meet' } catch { /* not a URL yet */ }
  return 'other'
}

/** One line at the top of a class: when it meets next, and the link to open.
    Hidden while the classroom is off. */
export function NextClassBar({ code, onSetUp }) {
  const [data, setData] = useState(null)
  useEffect(() => {
    let alive = true
    classroomConfig().then((c) => (c.enabled ? apiFetch('/api/classroom/classes/' + code) : null))
      .then((d) => { if (alive) setData(d) }).catch(() => { /* the Schedule tab shows load errors */ })
    return () => { alive = false }
  }, [code])
  if (!data) return null
  const next = data.sessions.map((s) => nextTime(s)).filter(Boolean).sort((a, b) => a.start - b.start)[0]
  const stamp = next && localStamp(new Date(next.start).toISOString())
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-3 rounded-3xl p-3 pl-4 sm:p-4 sm:px-6" style={cardStyle} data-testid="next-class">
      <div className="min-w-0 flex-1 basis-32">
        <p className="flex items-center gap-2 note font-black uppercase tracking-wider" style={muted}><CalendarDays className="h-4 w-4" aria-hidden="true" /> Next class</p>
        {next
          ? <p className="mt-0.5">{weekdayLabel(stamp)}, <DualDate stamp={stamp} /> <span className="sm:whitespace-nowrap max-sm:block"><b>{clockLabel(new Date(next.start).toISOString())}</b> your time</span></p>
          : <p className="mt-0.5 text-sm" style={muted}>No class time is set.</p>}
      </div>
      {next && data.meeting
        ? <a href={data.meeting.joinUrl} target="_blank" rel="noopener noreferrer" className={btnCls(next.start - Date.now() < 15 * 60000 ? 'go' : 'plain', 'sm')}><Video className="h-4 w-4" aria-hidden="true" /> <span>Open{' '}{data.meeting.label.startsWith('Google ') && <span className="max-sm:hidden">Google</span>}{' '}{data.meeting.label.replace(/^Google /, '')}</span></a>
        : <Btn onClick={onSetUp}>{next ? 'Add the class link' : 'Set a class time'}</Btn>}
    </div>
  )
}

export default function ClassSchedule({ code }) {
  const [on, setOn] = useState(false)
  const [data, setData] = useState(null)
  const [loadErr, setLoadErr] = useState('')
  const [hosts, setHosts] = useState([])
  const [form, setForm] = useState(blankForm)
  // The open form is a Back step: &add=1 for a new time, &add=edit for a change.
  const add = useUrlParam('add')
  const [zoneOpen, setZoneOpen] = useState(false)
  const [editId, setEditId] = useState(null)
  const editing = add === 'edit' ? editId : null
  const adding = add === '1'
  const closeForm = () => { setEditId(null); setZoneOpen(false); setUrlParams({ add: '' }, { replace: true }) }
  const [formErr, setFormErr] = useState('')
  const [badField, setBadField] = useState('')
  const [formOk, setFormOk] = useState('')
  const [saving, setSaving] = useState(false)
  const [editLink, setEditLink] = useState(false)
  const [ask, setAsk] = useState('') // 'link', or the id of the class time to remove
  const [link, setLink] = useState({ joinUrl: '' })
  const [linkErr, setLinkErr] = useState('')
  const [linkOk, setLinkOk] = useState('')
  const [linkBusy, setLinkBusy] = useState(false)
  const [addBtn, timeForm] = useToggleFocus(adding || Boolean(editing))
  const [linkBtn, linkForm] = useToggleFocus(editLink)

  useEffect(() => {
    let alive = true
    classroomConfig().then((c) => { if (alive) setOn(c.enabled) })
    meetingHosts().then((h) => { if (alive) setHosts(h) })
    return () => { alive = false }
  }, [])

  const load = useCallback(async () => {
    try {
      const d = await apiFetch('/api/classroom/classes/' + code)
      setData(d); setLoadErr('')
      // A first class time is nearly always weekly.
      if (!d.sessions?.length) setForm((f) => (f.date ? f : { ...f, weekly: true }))
    } catch (x) { setLoadErr(x.message || 'Could not load the schedule.') }
  }, [code])
  useEffect(() => { if (on) load() }, [on, load])

  if (!on) return null

  const base = '/api/classroom/classes/' + code
  const startEdit = (s) => {
    const tz = s.timeZone || 'UTC'
    const a = wallFields(s.startsAt, tz)
    const b = wallFields(s.endsAt, tz)
    setEditId(s.id); setUrlParams({ add: 'edit' })
    setForm({ title: s.title || '', date: a.date, start: a.time, end: b.time, timeZone: tz, weekly: s.recurrence?.freq === 'weekly', days: [...(s.recurrence?.byWeekday || [])], until: s.recurrence?.until || '' })
    setFormErr(''); setFormOk('')
  }
  const cancelEdit = () => { closeForm(); setForm(blankForm()); setFormErr(''); setBadField('') }

  const submitSession = async (e) => {
    e.preventDefault(); setFormErr(''); setFormOk(''); setBadField('')
    const v = validateSessionForm(form)
    if (v.error) { setFormErr(v.error); setBadField(v.field || ''); focusField(e.currentTarget, v.field); return }
    setSaving(true)
    try {
      await apiFetch(base + '/sessions', { method: 'POST', body: v.body })
      if (editing) {
        try { await apiFetch(base + '/sessions/' + editing, { method: 'DELETE' }) } catch {
          setFormErr('The new time was saved, but the old one could not be removed. Delete the old time below.')
        }
      }
      setFormOk(editing ? 'Class time updated.' : 'Class time added.')
      closeForm(); setForm(blankForm())
      await load()
    } catch (x) { setFormErr(x.message || 'Could not save the class time.') } finally { setSaving(false) }
  }
  const removeSession = async (s) => {
    setFormErr(''); setFormOk('')
    await apiFetch(base + '/sessions/' + s.id, { method: 'DELETE' })
    setAsk(''); if (editing === s.id) cancelEdit()
    setFormOk('Class time removed.'); await load()
  }

  const submitLink = async (e) => {
    e.preventDefault(); setLinkErr(''); setLinkOk('')
    const provider = guessProvider(link.joinUrl)
    const v = validateMeetingLink(provider, link.joinUrl, hosts)
    if (v.error) { setLinkErr(v.error); focusField(e.currentTarget, 'link'); return }
    setLinkBusy(true)
    try {
      await apiFetch(base + '/meeting', { method: 'PUT', body: { provider, joinUrl: v.joinUrl } })
      setLinkOk('Class link saved.'); setLink({ joinUrl: '' }); setEditLink(false)
      await load()
    } catch (x) { setLinkErr(x.message || 'Could not save the class link.') } finally { setLinkBusy(false) }
  }
  const removeLink = async () => {
    setLinkErr(''); setLinkOk('')
    await apiFetch(base + '/meeting', { method: 'DELETE' })
    setAsk(''); setEditLink(false); setLinkOk('Class link removed.'); await load()
  }
  const toggleDay = (d) => setForm((f) => ({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d] }))
  const sessions = data?.sessions || []
  const meeting = data?.meeting
  const bad = (name) => (formErr && badField === name ? 'time-err' : '')
  // The forms stay out of the way once there is something to show.
  const formOpen = Boolean(data) && (!sessions.length || adding || Boolean(editing))
  const linkOpen = Boolean(data) && (!meeting || editLink)

  return (
    <div data-testid="class-schedule" className="grid gap-4"><Card>
      <h3 className="flex items-center gap-2 text-lg font-black"><CalendarDays className="h-5 w-5" aria-hidden="true" /> Class times</h3>
      <p className="mt-1 text-sm" style={muted}>Parents see the next class time and the class link in their account. A child whose app is connected through that account also sees a Join button shortly before class. Families who only used your invite link do not see any of this: send them the times in your group.</p>
      {loadErr && <div className="mt-3"><ErrorNote onRetry={load} offline={isOffline({ message: loadErr })}>{loadErr}</ErrorNote></div>}
      <ul className="mt-3 grid gap-2" data-testid="session-list">
        {sessions.map((s) => {
          const d = describeSession(s)
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-2 rounded-xl p-3" style={{ border: '1px solid var(--line)' }} data-testid="session-row">
              <div className="min-w-0 flex-1 basis-48">
                <div className="break-words font-black">{d.title}</div>
                <div className="text-sm">{d.day}</div>
                <div className="text-sm">{d.time}{d.yours && ' class time'}</div>
                {d.yours && <div className="text-sm font-bold">{d.yours} your time</div>}
                <div className="note" style={muted}>{d.repeat} · {d.zone}</div>
              </div>
              <button type="button" onClick={() => startEdit(s)} className={btnCls('plain')} aria-label={'Edit ' + d.title + ', ' + d.when}><Pencil className="h-4 w-4" aria-hidden="true" /> Edit</button>
              <BinBtn label={'Remove ' + d.title + ', ' + d.when} onClick={() => setAsk(s.id)} />
              {ask === s.id && <div className="basis-full"><ConfirmBox text={`Remove ${d.title} (${d.repeat[0].toLowerCase()}${d.repeat.slice(1)})?`} yes="Yes, remove" onYes={() => removeSession(s)} onNo={() => setAsk('')} /></div>}
            </li>
          )
        })}
        {data && !sessions.length && <li className="text-sm" style={muted}>No class times yet. Add one below.</li>}
      </ul>

      {formOk && !formErr && <div className="mt-3"><OkNote>{formOk}</OkNote></div>}
      {data && !formOpen && <Btn ref={addBtn} className="mt-4" onClick={() => { setFormOk(''); setFormErr(''); setForm({ ...blankForm(), weekly: sessions.some((s) => s.recurrence?.freq === 'weekly') }); setUrlParams({ add: '1' }) }}><Plus className="h-4 w-4" aria-hidden="true" /> Add another class time</Btn>}
      {formOpen && <form ref={timeForm} onSubmit={submitSession} className="mt-4 grid gap-3 border-t pt-4" style={{ borderColor: 'var(--line)' }} noValidate aria-label={editing ? 'Edit class time' : 'Add a class time'} data-testid="session-form">
        <div className="font-black">{editing ? 'Edit class time' : 'Add a class time'}</div>
        <Field label="Title (optional)"><input maxLength={60} className={inputCls} style={inputStyle} placeholder="Example: Saturday fidel class" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Date" errId={bad('date')} error={bad('date') && formErr}><input name="date" type="date" className={inputCls} style={inputStyle} value={form.date} onChange={(e) => setForm(fillIn(form, { date: e.target.value }))} /></Field>
          <Field label="Starts" errId={bad('start')} error={bad('start') && formErr}><input name="start" type="time" className={inputCls} style={inputStyle} value={form.start} onChange={(e) => setForm(fillIn(form, { start: e.target.value }))} /></Field>
          <Field label="Ends" errId={bad('end')} error={bad('end') && formErr}><input name="end" type="time" className={inputCls} style={inputStyle} value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} /></Field>
        </div>
        {zoneOpen || bad('zone') ? (
          <Field label="Time zone" errId={bad('zone')} error={bad('zone') && formErr}>
            <select name="zone" autoFocus={zoneOpen} className={inputCls} style={inputStyle} value={form.timeZone} onChange={(e) => setForm({ ...form, timeZone: e.target.value })}>
              <optgroup label="Common">{[...new Set([form.timeZone, browserZone(), ...COMMON_ZONES])].map((z) => <option key={z} value={z}>{zoneName(z)}</option>)}</optgroup>
              <optgroup label="All time zones">{ZONES.filter((z) => !COMMON_ZONES.includes(z) && z !== form.timeZone && z !== browserZone()).map((z) => <option key={z} value={z}>{zoneName(z)}</option>)}</optgroup>
            </select>
          </Field>
        ) : (
          <p className="flex flex-wrap items-center gap-x-3 text-sm"><span>Times are in <b>{zoneName(form.timeZone)}</b> time.</span><button type="button" className={linkBtnCls} onClick={() => setZoneOpen(true)}>Change time zone</button></p>
        )}
        <label className="flex min-h-[44px] items-center gap-2 text-sm font-bold">
          <input type="checkbox" className="h-5 w-5" checked={form.weekly} onChange={(e) => setForm(fillIn(form, { weekly: e.target.checked }))} /> Repeat every week
        </label>
        {form.weekly && (
          <div className="grid gap-3">
            <fieldset aria-describedby={bad('days') || undefined}>
              <legend className="mb-1 text-sm font-bold">On these days</legend>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((w, d) => (
                  <button type="button" key={w} name={d ? undefined : 'days'} aria-pressed={form.days.includes(d)} aria-label={w} onClick={() => toggleDay(d)} className={`choice min-h-[44px] px-3 text-sm ${form.days.includes(d) ? 'is-on' : ''}`}>{w.slice(0, 3)}{form.days.includes(d) && <ChosenBadge />}</button>
                ))}
              </div>
            </fieldset>
            <Field label="Last day (optional)" errId={bad('until')} error={bad('until') && formErr}><input name="until" type="date" className={inputCls} style={inputStyle} value={form.until} onChange={(e) => setForm({ ...form, until: e.target.value })} /></Field>
          </div>
        )}
        {formErr && !['date', 'start', 'end', 'zone', 'until'].includes(badField) && <ErrorNote id="time-err">{formErr}</ErrorNote>}
        <div className="flex flex-wrap gap-2">
          <Btn type="submit" tone="go" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : <><Plus className="h-4 w-4" aria-hidden="true" /> Add class time</>}</Btn>
          {(editing || sessions.length > 0) && <Btn onClick={cancelEdit} disabled={saving}>Cancel</Btn>}
        </div>
      </form>}

      </Card>
      <Card>
        <h3 className="flex items-center gap-2 text-lg font-black"><Video className="h-5 w-5" aria-hidden="true" /> Class link</h3>
        {meeting ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl p-3" style={{ border: '1px solid var(--line)' }} data-testid="meeting-current">
            <div className="min-w-0 flex-1 basis-48"><div className="font-black">{meeting.label}</div><div className="break-all text-sm" style={muted}>{meeting.joinUrl}</div></div>
            <button ref={linkBtn} type="button" onClick={() => { setLink({ joinUrl: meeting.joinUrl }); setLinkErr(''); setLinkOk(''); setEditLink(true) }} className={btnCls('plain')}><Pencil className="h-4 w-4" aria-hidden="true" /> Edit link</button>
            <BinBtn label="Remove link" onClick={() => setAsk('link')} />
          </div>
        ) : data && <p className="mt-2 text-sm" style={muted}>No class link yet.</p>}
        {ask === 'link' && <div className="mt-3"><ConfirmBox text="Remove the class link? Families will not see a link until you add a new one." yes="Yes, remove link" onYes={removeLink} onNo={() => setAsk('')} /></div>}
        {linkOk && !linkErr && <div className="mt-3"><OkNote>{linkOk}</OkNote></div>}
        {linkOpen && <form ref={linkForm} onSubmit={submitLink} className="mt-3 grid gap-3" noValidate aria-label="Class link" data-testid="meeting-form">
            <Field label="Zoom or Google Meet link" hint={'Paste it from Zoom or Meet. Allowed: ' + (hosts.length ? hosts : ['zoom.us', 'meet.google.com']).join(', ')} errId={linkErr && 'link-err'}>
              <input name="link" type="url" inputMode="url" autoCapitalize="none" spellCheck={false} className={inputCls} style={inputStyle} placeholder="https://meet.google.com/abc-defg-hij" value={link.joinUrl} onChange={(e) => setLink({ ...link, joinUrl: e.target.value })} />
            </Field>
          {linkErr && <ErrorNote id="link-err">{linkErr}</ErrorNote>}
          <div className="flex flex-wrap gap-2">
            <Btn type="submit" tone="go" disabled={linkBusy}>{linkBusy ? 'Saving…' : 'Save class link'}</Btn>
            {meeting && <Btn disabled={linkBusy} onClick={() => { setEditLink(false); setLinkErr('') }}>Cancel</Btn>}
          </div>
        </form>}
      </Card>
    </div>
  )
}
