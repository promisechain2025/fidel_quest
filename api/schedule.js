/* Class schedule maths: pure, no store, no clock of its own.

   A session is one class meeting, optionally repeating weekly:
     { startsAt, endsAt, timeZone, recurrence: { freq: 'weekly', byWeekday: [0-6], until? } }
   startsAt/endsAt are UTC instants of the FIRST meeting; timeZone is the
   IANA zone the teacher scheduled in. A weekly class keeps its wall-clock
   time in that zone, so "Saturday 11:00 in Chicago" stays 11:00 across a
   daylight-saving change even though its UTC time moves by an hour.
   byWeekday uses 0 = Sunday ... 6 = Saturday. `until` is a YYYY-MM-DD date
   in the session's zone, inclusive. */

const DAY_MS = 86400000
export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

export function isTimeZone(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true } catch { return false }
}

/** Wall-clock parts of an instant in a zone. */
export function zonedParts(ms, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(ms))
  const n = (type) => Number(parts.find((p) => p.type === type)?.value)
  return { y: n('year'), m: n('month'), d: n('day'), h: n('hour'), mi: n('minute'), s: n('second') }
}

/** The UTC instant of a wall-clock time in a zone. A time skipped by a
    spring-forward change resolves to the instant just after the gap. */
export function zonedToUtc({ y, m, d, h, mi }, timeZone) {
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

const stamp = ({ y, m, d }) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`

/** The next meeting of a session that has not ended at `nowMs`, as
    { startsAt, endsAt } in ms, or null when there is none. */
export function nextOccurrence(session, nowMs) {
  const first = Date.parse(session.startsAt)
  const end = Date.parse(session.endsAt)
  if (!Number.isFinite(first) || !Number.isFinite(end) || end <= first) return null
  const length = end - first
  const rec = session.recurrence
  if (!rec || rec.freq !== 'weekly' || !Array.isArray(rec.byWeekday) || !rec.byWeekday.length) {
    return end > nowMs ? { startsAt: first, endsAt: end } : null
  }
  const tz = isTimeZone(session.timeZone) ? session.timeZone : 'UTC'
  const wall = zonedParts(first, tz)
  // Walk local calendar days from the later of "first meeting" and "the day
  // before now" (a late-evening class can still be running after midnight).
  const from = zonedParts(Math.max(first, nowMs - DAY_MS), tz)
  let day = Date.UTC(from.y, from.m - 1, from.d)
  for (let i = 0; i < 16; i++, day += DAY_MS) {
    const date = new Date(day)
    if (!rec.byWeekday.includes(date.getUTCDay())) continue
    const local = { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate() }
    if (DAY_RE.test(rec.until || '') && stamp(local) > rec.until) return null
    const startsAt = zonedToUtc({ ...local, h: wall.h, mi: wall.mi }, tz)
    // Occurrences sit on the whole minute; a first meeting stored with
    // seconds in it (12:00:01) must not make its own first day look early.
    if (startsAt < first - (first % 60000)) continue
    if (startsAt + length > nowMs) return { startsAt, endsAt: startsAt + length }
  }
  return null
}

/** The soonest upcoming (or running) meeting across a class's sessions. */
export function nextAcross(sessions, nowMs) {
  let best = null
  for (const s of sessions) {
    const occ = nextOccurrence(s, nowMs)
    if (occ && (!best || occ.startsAt < best.startsAt)) best = { ...occ, session: s }
  }
  return best
}

/** When Join opens and closes for one meeting. */
export function joinWindow(occ, { opensMinutesBefore = 10, closesAtEnd = true } = {}) {
  return {
    opensAt: occ.startsAt - opensMinutesBefore * 60000,
    // When the academy lets latecomers in after the bell, give 15 minutes.
    closesAt: closesAtEnd ? occ.endsAt : occ.endsAt + 15 * 60000,
  }
}

const PROVIDER_HOSTS = { zoom: ['zoom.us'], meet: ['meet.google.com'] }
export const PROVIDER_LABELS = { zoom: 'Zoom', meet: 'Google Meet', other: 'Online class' }
const hostMatches = (host, allowed) => host === allowed || host.endsWith(`.${allowed}`)

/** Validate a meeting link against the app-config allow-list. Returns
    { provider, joinUrl } or { error }. https only, no credentials in the
    URL, host on the allow-list (sub-domains such as us02web.zoom.us count),
    and a named provider must match its own host. */
export function cleanMeeting({ provider, joinUrl }, allowedHosts) {
  if (!Object.hasOwn(PROVIDER_LABELS, provider)) return { error: 'Choose Zoom, Google Meet or another provider' }
  if (typeof joinUrl !== 'string' || joinUrl.length > 500) return { error: 'The class link is not valid' }
  let url
  try { url = new URL(joinUrl.trim()) } catch { return { error: 'The class link is not valid' } }
  if (url.protocol !== 'https:') return { error: 'The class link must start with https://' }
  if (url.username || url.password) return { error: 'The class link is not valid' }
  const host = url.hostname.toLowerCase()
  if (!allowedHosts.some((a) => hostMatches(host, a))) return { error: 'This meeting provider is not allowed for classes' }
  const own = PROVIDER_HOSTS[provider]
  if (own && !own.some((a) => hostMatches(host, a))) return { error: `That is not a ${PROVIDER_LABELS[provider]} link` }
  return { provider, joinUrl: url.toString() }
}
