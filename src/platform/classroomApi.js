/* ============================================================================
   CLASSROOM API — the class kid's "today's class" data (child side)
   ----------------------------------------------------------------------------
   The eGeez app is a standalone kids' learning app. eGeez Academy is the
   website product. Connecting the two is OPTIONAL and a parent's choice.

   Opt-in and off by default. Nothing here touches the network unless ALL of:
     1. the build has VITE_API_URL,
     2. a grown-up connected THIS child's profile to eGeez Academy with the
        parent's one-time code (fq.academyLink.v1 holds the token that code
        gave; the teacher's class code alone never counts), and
     3. the server says classroom.enabled.
   Every other user of the app gets no request and no change. An unconnected
   profile does not even ask for the classroom flag.

   What arrives: the child's first name, the class name, the next class time
   and - only while Join is open - the meeting link. The link is never
   written to storage and never shown as text; it is opened by the Join
   button after the parental gate.

   fq.classroomCfg.v1 = {enabled, hosts, at}     device-wide flag + allowed class-link hosts
   fq.classToday.v1   = {code, at, offset, data} this child's last answer,
                        for the offline card (data has NO join link)
   fq.academyLink.v1  = {token, previous}       this child is connected to
                        eGeez Academy; token = the seat token the parent code
                        gave, previous = the class-code sharing record (and
                        daily goal) from before, put back on disconnect
   ========================================================================== */
import { apiBase, loadSync, saveLinkedSync, leaveSync, SYNC_KEY } from './practiceSync'
import { loadPractice, setPracticeGoal } from './practice'

export const CFG_KEY = 'fq.classroomCfg.v1'
export const TODAY_KEY = 'fq.classToday.v1'
export const ACADEMY_KEY = 'fq.academyLink.v1'
const CFG_TTL_MS = 10 * 60 * 1000

const readJson = (key) => {
  try { const v = JSON.parse(localStorage.getItem(key)); return v && typeof v === 'object' ? v : null } catch { return null }
}
const writeJson = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* session only */ } }

const cleanHosts = (list) => (Array.isArray(list) ? list.filter((h) => typeof h === 'string' && /^[a-z0-9.-]{3,253}$/.test(h)).slice(0, 20) : [])

/** Is the classroom switched on for this build + server? Resolves false
    without any request when the build has no API. Cached for ten minutes;
    offline it trusts the last answer. The same answer carries the hosts a
    class link may point at (see allowedMeetingHosts). */
export async function classroomEnabled({ fetchImpl = globalThis.fetch, base = apiBase(), now = Date.now() } = {}) {
  if (!base || !fetchImpl) return false
  const cached = readJson(CFG_KEY)
  if (cached && now - cached.at < CFG_TTL_MS && now >= cached.at) return cached.enabled === true
  try {
    const res = await fetchImpl(`${base}/api/classroom/config`)
    if (!res.ok) return cached?.enabled === true
    const body = await res.json()
    const enabled = body?.classroomEnabled === true
    writeJson(CFG_KEY, { enabled, hosts: cleanHosts(body?.meetingHosts), at: now })
    return enabled
  } catch {
    return cached?.enabled === true
  }
}

/** Hosts the server accepts for a class link (from the last config answer).
    Empty when unknown - and then no link is opened at all. */
export const allowedMeetingHosts = () => cleanHosts(readJson(CFG_KEY)?.hosts)

/** Did a grown-up connect THIS child's profile to eGeez Academy with the
    parent's one-time code? True only while the seat token that code gave is
    still the profile's class-sync token: joining with the teacher's class
    code, or "Stop sharing", ends the connection by itself. Reads storage
    only - never the network. */
export function academyConnected() {
  const link = readJson(ACADEMY_KEY)
  const sync = loadSync()
  return Boolean(link && typeof link.token === 'string' && link.token && sync && sync.token === link.token)
}

/** Disconnect this child's profile from eGeez Academy (Grown-ups only).
    The class card and every academy request stop. If the profile shared
    with a class through the teacher's class code before connecting, that
    sharing (and its daily goal) comes back; otherwise the seat the parent
    code set up is removed. Local only - no request. */
export function disconnectAcademy() {
  const link = readJson(ACADEMY_KEY)
  const wasConnected = academyConnected()
  try { localStorage.removeItem(ACADEMY_KEY) } catch { /* ignore */ }
  try { localStorage.removeItem(TODAY_KEY) } catch { /* ignore */ }
  if (!wasConnected) return
  const prev = link?.previous
  if (prev && typeof prev.sync === 'string' && prev.sync) {
    try { localStorage.setItem(SYNC_KEY, prev.sync) } catch { /* ignore */ }
    if (Number.isFinite(prev.goal)) setPracticeGoal(prev.goal)
  } else {
    leaveSync()
  }
}

const isIso = (s) => typeof s === 'string' && Number.isFinite(Date.parse(s))
const text = (s, max) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim() : '')

/** Only a real https link on an allowed host may ever reach the Join
    button. The server already checks this when a teacher saves the link;
    the app checks again so it never opens anything else. A host matches
    when it equals an allowed host or is a subdomain of one. */
export function safeJoinUrl(raw, hosts = allowedMeetingHosts()) {
  if (typeof raw !== 'string' || raw.length > 500) return ''
  try {
    const u = new URL(raw)
    if (u.protocol !== 'https:' || u.username || u.password) return ''
    const host = u.hostname.toLowerCase()
    return hosts.some((h) => host === h || host.endsWith(`.${h}`)) ? u.toString() : ''
  } catch { return '' }
}

/** Shape-check the server answer; anything unexpected is dropped. */
export function cleanToday(body) {
  if (!body || typeof body !== 'object') return null
  const s = body.session
  const m = body.meeting
  const session = s && isIso(s.startsAt) && isIso(s.endsAt) ? { title: text(s.title, 60), startsAt: s.startsAt, endsAt: s.endsAt } : null
  const meeting = session && m && isIso(m.joinOpensAt) && isIso(m.joinClosesAt)
    ? { label: text(m.label, 30), joinOpensAt: m.joinOpensAt, joinClosesAt: m.joinClosesAt, joinUrl: safeJoinUrl(m.joinUrl) }
    : null
  return {
    kidName: text(body.kid?.name, 16), className: text(body.class?.name, 40), session, meeting,
    serverNow: isIso(body.serverNow) ? body.serverNow : null,
  }
}

/** Fetch this child's next class.
    -> {status: 'ok', today, offset}            fresh from the server
       {status: 'offline', today, offset, at}   no connection; last answer (may be null)
       {status: 'error', today, offset, at}     server trouble; last answer (may be null)
       {status: 'none'}                         not a class kid / seat removed
    `offset` = server clock minus device clock in ms, so the Join window
    follows the server even when the device clock is wrong. */
export async function fetchToday({ fetchImpl = globalThis.fetch, base = apiBase(), now = Date.now() } = {}) {
  const sync = loadSync()
  // Only a profile a parent connected to eGeez Academy asks for its class.
  if (!sync || !base || !fetchImpl || !academyConnected()) return { status: 'none' }
  const cached = readJson(TODAY_KEY)
  const mine = cached && cached.code === sync.code ? cached : null
  const fallback = (status) => ({ status, today: mine ? cleanToday(mine.data) : null, offset: mine?.offset || 0, at: mine?.at || null })
  let res
  try {
    res = await fetchImpl(`${base}/api/classroom/me/today`, { headers: { authorization: `Student ${sync.token}` } })
  } catch {
    return fallback('offline')
  }
  // 401/410: the seat or class is gone. 404: the classroom was switched off.
  if (res.status === 401 || res.status === 410 || res.status === 404) {
    try { localStorage.removeItem(TODAY_KEY) } catch { /* ignore */ }
    return { status: 'none' }
  }
  if (!res.ok) return fallback('error')
  const today = cleanToday(await res.json().catch(() => null))
  if (!today) return fallback('error')
  const offset = today.serverNow ? Date.parse(today.serverNow) - now : 0
  // The cached copy never carries the link: offline there is nothing to open.
  const data = { kid: { name: today.kidName }, class: { name: today.className }, session: today.session, meeting: today.meeting && { ...today.meeting, joinUrl: undefined }, serverNow: today.serverNow }
  writeJson(TODAY_KEY, { code: sync.code, at: now, offset, data })
  return { status: 'ok', today, offset }
}

/** Where the card is, for a given moment on the SERVER's clock.
    'none' no class scheduled · 'soon' before Join opens · 'open' Join is
    open · 'nolink' class time but no link set · 'ended'. */
export function joinState(today, serverNowMs) {
  if (!today?.session) return 'none'
  if (serverNowMs >= Date.parse(today.session.endsAt) && !(today.meeting && serverNowMs < Date.parse(today.meeting.joinClosesAt))) return 'ended'
  if (!today.meeting) return 'nolink'
  if (serverNowMs < Date.parse(today.meeting.joinOpensAt)) return 'soon'
  if (serverNowMs < Date.parse(today.meeting.joinClosesAt)) return 'open'
  return 'ended'
}

/** Local 'YYYY-MM-DD' of an instant on this device. */
export function localStamp(ms) {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const normalizeLinkCode = (raw) => String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 32)

/** Connect this child's profile to the seat a parent set up on the website,
    with the one-time code from the parent dashboard. Resolves {ok, error?}. */
export async function linkKidDevice(code, { fetchImpl = globalThis.fetch, base = apiBase() } = {}) {
  const c = normalizeLinkCode(code)
  if (c.length !== 10) return { ok: false, error: 'invalid' }
  if (!base || !fetchImpl) return { ok: false, error: 'offline' }
  try {
    const res = await fetchImpl(`${base}/api/classroom/link`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: c }) })
    const body = await res.json().catch(() => ({}))
    if (res.status === 404 || res.status === 410) return { ok: false, error: 'bad-code' }
    if (res.status === 429) return { ok: false, error: 'slow-down' }
    if (!res.ok || !body.token) return { ok: false, error: 'server' }
    // Remember what was there before (a teacher's class-code sharing, or an
    // earlier academy seat's own "before"), so disconnect can put it back.
    const earlier = readJson(ACADEMY_KEY)
    const before = academyConnected()
      ? (earlier.previous ?? null)
      : (loadSync() ? { sync: localStorage.getItem(SYNC_KEY), goal: loadPractice().goal || 0 } : null)
    const saved = saveLinkedSync({ code: body.classCode, name: body.kid?.name, token: body.token, className: body.className, goalMin: body.goalMin })
    if (!saved) return { ok: false, error: 'server' }
    writeJson(ACADEMY_KEY, { token: body.token, previous: before })
    try { localStorage.removeItem(TODAY_KEY) } catch { /* ignore */ }
    return { ok: true }
  } catch {
    return { ok: false, error: 'offline' }
  }
}
