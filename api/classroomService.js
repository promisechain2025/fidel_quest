/* Classroom rules shared by the routes: seats, device link codes, and the
   "next class" view. Routes stay thin; this is where a child's class data
   is assembled and where it is torn down. */
import crypto from 'node:crypto'
import { practiceStore, sha256 } from './practiceStore.js'
import { classroomStore } from './classroomStore.js'
import { appConfigStore } from './appConfigStore.js'
import { nextAcross, joinWindow, PROVIDER_LABELS } from './schedule.js'

export const LINK_CODE_DAYS = 7
const LINK_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0/O/1/I
const LINK_CODE_LEN = 10 // 32^10 = 2^50 codes, one-time, behind a rate limit

/** The roster name for a child: the same first name, cut to the roster's 16. */
export const rosterName = (name) => String(name || '').slice(0, 16).trim() || 'Student'

export function newLinkCode() {
  const bytes = crypto.randomBytes(LINK_CODE_LEN)
  return Array.from(bytes, (b) => LINK_ALPHABET[b % LINK_ALPHABET.length]).join('')
}
/** Accept the code however a grown-up types it: spaces, dashes, lower case. */
export const normalizeLinkCode = (raw) => String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 32)
export const formatLinkCode = (code) => `${code.slice(0, 5)}-${code.slice(5)}`

/** Issue a fresh one-time device code for a seat. Any earlier unused code
    stops working. Only the hash is stored. */
export async function issueLinkCode(enrollment, now = Date.now()) {
  const code = newLinkCode()
  const expiresAt = new Date(now + LINK_CODE_DAYS * 86400000)
  await classroomStore.setLinkCode(enrollment.id, sha256(code), expiresAt)
  return { linkCode: formatLinkCode(code), linkCodeExpiresAt: expiresAt.toISOString() }
}

export async function removeEnrollment(enrollment) {
  await practiceStore.removeStudent(enrollment.classCode, enrollment.studentId)
  await classroomStore.deleteEnrollment(enrollment.id)
}

export async function removeChildFromClasses(childId) {
  for (const e of await classroomStore.listEnrollmentsForChild(childId)) await removeEnrollment(e)
}

export async function renameChildInClasses(childId, name) {
  for (const e of await classroomStore.listEnrollmentsForChild(childId)) await practiceStore.renameStudent(e.studentId, rosterName(name))
}

/** The next meeting of a class and its link.
    `forKid`: the child's device only ever gets the URL while Join is open,
    so a link can never sit on a kid screen (or in its cache) ahead of class.
    A grown-up (parent dashboard) always gets it. */
export async function nextClassView(classCode, { now = new Date(), forKid = false } = {}) {
  const [sessions, meeting, cfg] = await Promise.all([classroomStore.listSessions(classCode), classroomStore.getMeeting(classCode), appConfigStore.getAll()])
  const nowMs = now.getTime()
  const occ = nextAcross(sessions, nowMs)
  if (!occ) return { session: null, meeting: null }
  const win = joinWindow(occ, { opensMinutesBefore: cfg['join.opensMinutesBefore'], closesAtEnd: cfg['join.closesAtEnd'] })
  const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
  const open = nowMs >= win.opensAt && nowMs < win.closesAt
  return {
    session: { id: occ.session.id, title: occ.session.title, startsAt: iso(occ.startsAt), endsAt: iso(occ.endsAt), timeZone: occ.session.timeZone },
    meeting: meeting ? {
      provider: meeting.provider,
      label: PROVIDER_LABELS[meeting.provider] || PROVIDER_LABELS.other,
      ...(!forKid || open ? { joinUrl: meeting.joinUrl } : {}),
      joinOpensAt: iso(win.opensAt),
      joinClosesAt: iso(win.closesAt),
      requiresGrownUp: true,
    } : null,
  }
}
